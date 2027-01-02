// Each post's cast, video, poster and link preview GIF. Run it on your machine and commit the output; CI only checks it.
//   pnpm run post-media                  posts whose inputs changed or whose files are missing
//   pnpm run post-media <slug...>        these posts, changed or not (--all: every post)
//   node scripts/post-media.mjs --check  renders nothing, fails on stale, missing or oversized files
// Post front matter: "render: <CompositionId> [--preset NAME --cols N]" (without --preset the composition keeps its
// own size and columns), "poster: SECONDS" for the poster and first GIF frame, which should be an ASCII frame, and
// optionally "loop-gif: <CompositionId>" for a <slug>.gif of that composition. Rendering needs ffmpeg.
// The input hash leaves out the library, so a change there needs --all.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

const still = "scale='min(720,iw)':-2:flags=lanczos";
// Scales the longer side to at most n px, never up.
const within = (n) => `scale='if(gt(iw,ih),min(${n},iw),-2)':'if(gt(iw,ih),-2,min(${n},ih))':flags=lanczos`;
const h264 = (vf, crf) => ["-an", "-vf", vf, "-c:v", "libx264", "-profile:v", "main", "-preset", "slow", "-crf", crf, "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
// A card for a demo page: the ASCII frame with a play button drawn in the middle.
const OG = "scale=1200:630:force_original_aspect_ratio=decrease:flags=lanczos,pad=1200:630:-1:-1:black";
const TRIANGLE = "between(X,575,648)*lte(abs(Y-315),(648-X)*0.575)";
const RING = "between(hypot(X-600,Y-315),86,96)";
const WHITE = `'255*max(${TRIANGLE},${RING})'`;
const PLAY = `${OG}[card];color=black:s=1200x630,format=rgba,geq=r=${WHITE}:g=${WHITE}:b=${WHITE}:a='if(max(${TRIANGLE},${RING}),255,if(lte(hypot(X-600,Y-315),86),215,0))'[button];[card][button]overlay`;
// Ordered so a longer suffix matches before the shorter one it ends with.
// "-low.mp4" shows first; the page then swaps in "-hd.mp4", which gets the best quality that fits in 2.5 MB.
const OUTPUTS = {
  "-hero-hd.mp4": { loop: true, args: ["-an", "-c:v", "libx264", "-profile:v", "main", "-level", "4.0", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] },
  "-hero.mp4": { loop: true, args: ["-an", "-vf", "scale='min(600,iw)':-2:flags=lanczos", "-c:v", "libx264", "-profile:v", "main", "-level", "4.0", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] },
  "-hero.jpg": { loop: true, args: ["-frames:v", "1", "-vf", still, "-q:v", "4"] },
  // The loop post's plain card, for the home page and every page that is not a demo.
  "-site.jpg": { loop: true, fromVideo: true, seek: true, maxBytes: 6e5, args: ["-frames:v", "1", "-vf", OG, "-q:v", "2"] },
  "-og.jpg": { seek: true, maxBytes: 6e5, args: ["-frames:v", "1", "-filter_complex", PLAY, "-q:v", "2"] },
  "-low.mp4": { args: h264(within(480), "32") },
  "-hd.mp4": { fit: 2.5e6, args: h264(within(1280), "23") },
  ".jpg": { seek: true, args: ["-frames:v", "1", "-vf", still, "-q:v", "4"] },
  ".gif": { loop: true, args: ["-vf", "fps=8,scale=600:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:reserve_transparent=1[p];[b][p]paletteuse=dither=none:alpha_threshold=128", "-loop", "0"] },
};
const media = resolve("site/media"), casts = resolve("site/casts"), stampFile = join(media, "stamps.json");
const stamps = existsSync(stampFile) ? JSON.parse(readFileSync(stampFile, "utf8")) : {};
const all = readdirSync("site/posts").filter((f) => f.endsWith(".md")).map((f) => basename(f, ".md"));
const outputOf = (file) => OUTPUTS[Object.keys(OUTPUTS).find((ext) => file.endsWith(ext))];
// Link previews (WhatsApp) skip images over 600 KB, so the GIF has a lower cap than the rest.
const sizeProblem = (file, name = basename(file)) => {
  const { size } = statSync(file), max = outputOf(name)?.maxBytes ?? 3e6;
  return size === 0 ? `${name} is empty` : size > max ? `${name} is over ${max / 1e6} MB` : undefined;
};
// Posts that were rendered once and have since been renamed or deleted.
const orphans = Object.keys(stamps).filter((slug) => !all.includes(slug));

const readPost = (slug) => {
  const text = readFileSync(`site/posts/${slug}.md`, "utf8");
  const meta = (key) => text.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1];
  const render = meta("render"), at = meta("poster") ?? "0", loop = meta("loop-gif");
  const scene = text.match(/examples\/demos\/src\/\w+\.tsx/)?.[0];
  if (!render || !scene) throw new Error(`site/posts/${slug}.md needs "render:" front matter and a link to its scene file`);
  const args = render.split(" ");
  const baseOutputs = Object.fromEntries(Object.entries(OUTPUTS).filter(([, v]) => !v.loop));
  const loopOutputs = Object.fromEntries(Object.entries(OUTPUTS).filter(([, v]) => v.loop));
  const hash = createHash("sha256").update(JSON.stringify([render, at, baseOutputs, ...(loop ? [loop, loopOutputs] : [])]));
  // Dotfiles such as .DS_Store are not in git, and "/" keeps the hash the same on Windows.
  const assets = existsSync("examples/demos/public") ? readdirSync("examples/demos/public", { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => !/(^|\/)\./.test(f)).sort().map((f) => `examples/demos/public/${f}`) : [];
  for (const f of [scene, ...assets]) if (statSync(f).isFile()) hash.update(f).update(readFileSync(f));
  const exts = Object.keys(OUTPUTS).filter((ext) => !OUTPUTS[ext].loop || loop);
  const files = [...exts.map((ext) => join(media, slug + ext)), join(casts, `${slug}.cast`)];
  return { args, loop, at, files, hash: hash.digest("hex") };
};
const problems = (slug) => {
  const { files, hash } = readPost(slug);
  return [
    ...(stamps[slug] === hash ? [] : ["inputs changed"]),
    ...files.filter((f) => !existsSync(f)).map((f) => `missing ${basename(f)}`),
    ...files.filter((f) => !f.endsWith(".cast") && existsSync(f)).map((f) => sizeProblem(f)).filter(Boolean),
  ];
};

const argv = process.argv.slice(2);
if (argv.includes("--check")) {
  const bad = [...all.flatMap((slug) => problems(slug).map((p) => `${slug}: ${p}`)), ...orphans.map((slug) => `${slug}: its post is gone, but its media is still here`)];
  if (bad.length) console.error(`${bad.join("\n")}\nRun "pnpm run post-media" and commit the output.`);
  process.exit(bad.length ? 1 : 0);
}

const run = (cmd, args) => execFileSync(cmd, args, { cwd: "examples/demos", stdio: "inherit" });
const named = argv.filter((a) => a !== "--all");
const todo = named.length ? named : all.filter((slug) => argv.includes("--all") || problems(slug).length);
mkdirSync(media, { recursive: true });
console.log(`post-media: ${todo.join(", ") || "nothing to do"}`);
const writeStamps = () => writeFileSync(stampFile, JSON.stringify(stamps, Object.keys(stamps).sort(), 2) + "\n");
for (const slug of orphans) {
  for (const ext of Object.keys(OUTPUTS)) rmSync(join(media, slug + ext), { force: true });
  rmSync(join(casts, `${slug}.cast`), { force: true });
  delete stamps[slug];
  writeStamps();
  console.log(`post-media: removed ${slug}, its post is gone`);
}
for (const slug of todo) {
  const { args, loop, at, files, hash } = readPost(slug);
  const tmp = mkdtempSync(join(tmpdir(), "post-media-"));
  const render = () => {
    if (args.includes("--preset")) return run("node", [resolve("bin/remotion-ascii.mjs"), ...args, "--out", tmp]);
    // A plain render leaves the .cast parts behind for "join". Old parts would end up in the new cast.
    rmSync(`examples/demos/out/${args[0]}/ascii-cast`, { recursive: true, force: true });
    run("npx", ["remotion", "render", ...args, join(tmp, "video.mp4")]);
    run("node", [resolve("bin/remotion-ascii.mjs"), "join", args[0], "--out", tmp]);
  };
  try { render(); } catch { console.warn(`post-media: ${slug} failed, retrying once`); render(); }
  const frames = join(tmp, "frames");
  if (loop) run("npx", ["remotion", "render", loop, frames, "--sequence", "--image-format", "png"]);
  const rendered = (ext) => join(tmp, readdirSync(tmp).find((f) => f.endsWith(ext)));
  const source = rendered(".mp4");
  const made = files.map((file) => {
    const out = join(tmp, `out-${basename(file)}`);
    const output = outputOf(file);
    if (file.endsWith(".cast")) copyFileSync(rendered(".cast"), out);
    else {
      // Every loop composition is 30 fps so far.
      // "fit" caps the bitrate so a long or busy clip stays under the size limit.
      const seconds = output.fit && Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source], { encoding: "utf8" }));
      const rate = output.fit ? ["-maxrate", String(Math.floor((output.fit * 8) / seconds)), "-bufsize", String(Math.floor((output.fit * 8) / seconds))] : [];
      const input = output.loop && !output.fromVideo ? ["-framerate", "30", "-pattern_type", "glob", "-i", join(frames, "*.png")] : [...(output.seek ? ["-ss", at] : []), "-i", source];
      execFileSync("ffmpeg", ["-v", "error", "-y", ...input, ...output.args, ...rate, out], { stdio: "inherit" });
      console.log(`${basename(file)} ${(statSync(out).size / 1e6).toFixed(2)} MB`);
      const problem = sizeProblem(out, basename(file));
      if (problem) throw new Error(problem);
    }
    return [out, file];
  });
  for (const [out, file] of made) copyFileSync(out, file);
  stamps[slug] = hash;
  writeStamps();
  rmSync(tmp, { recursive: true });
}
