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
// Ordered so "-hero-hd.mp4"/"-hero.mp4"/"-hero.jpg" match before ".mp4"/".jpg" and "-og.gif" matches before ".gif",
// while keeping the base output keys (".mp4", ".jpg", "-og.gif") in their original order for stamps.json.
const OUTPUTS = {
  "-hero-hd.mp4": { loop: true, args: ["-an", "-c:v", "libx264", "-profile:v", "main", "-level", "4.0", "-preset", "slow", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] },
  "-hero.mp4": { loop: true, args: ["-an", "-vf", "scale='min(600,iw)':-2:flags=lanczos", "-c:v", "libx264", "-profile:v", "main", "-level", "4.0", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] },
  "-hero.jpg": { loop: true, args: ["-frames:v", "1", "-vf", still, "-q:v", "4"] },
  ".mp4": { seek: false, args: ["-an", "-vf", still, "-c:v", "libx264", "-preset", "slow", "-crf", "34", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] },
  ".jpg": { seek: true, args: ["-frames:v", "1", "-vf", still, "-q:v", "4"] },
  "-og.gif": { seek: true, maxBytes: 6e5, args: ["-t", "2.5", "-vf", "fps=8,scale=600:315:force_original_aspect_ratio=decrease:flags=lanczos,pad=600:315:-1:-1:black,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none", "-loop", "0"] },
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
  const render = meta("render"), at = meta("poster") ?? "0", loop = meta("loop-gif"), ogSeconds = meta("og-seconds");
  const scene = text.match(/examples\/demos\/src\/\w+\.tsx/)?.[0];
  if (!render || !scene) throw new Error(`site/posts/${slug}.md needs "render:" front matter and a link to its scene file`);
  const args = render.split(" ");
  const baseOutputs = Object.fromEntries(Object.entries(OUTPUTS).filter(([, v]) => !v.loop));
  const loopOutputs = Object.fromEntries(Object.entries(OUTPUTS).filter(([, v]) => v.loop));
  const hash = createHash("sha256").update(JSON.stringify([render, at, baseOutputs, ...(loop ? [loop, loopOutputs] : []), ...(ogSeconds ? [ogSeconds] : [])]));
  // Dotfiles such as .DS_Store are not in git, and "/" keeps the hash the same on Windows.
  const assets = existsSync("examples/demos/public") ? readdirSync("examples/demos/public", { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => !/(^|\/)\./.test(f)).sort().map((f) => `examples/demos/public/${f}`) : [];
  for (const f of [scene, ...assets]) if (statSync(f).isFile()) hash.update(f).update(readFileSync(f));
  const exts = Object.keys(OUTPUTS).filter((ext) => !OUTPUTS[ext].loop || loop);
  const files = [...exts.map((ext) => join(media, slug + ext)), join(casts, `${slug}.cast`)];
  return { args, loop, at, ogSeconds, files, hash: hash.digest("hex") };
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
  const { args, loop, at, ogSeconds, files, hash } = readPost(slug);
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
      const input = output.loop ? ["-framerate", "30", "-pattern_type", "glob", "-i", join(frames, "*.png")] : [...(output.seek ? ["-ss", at] : []), "-i", source];
      const ffArgs = ogSeconds && file.endsWith("-og.gif") ? ["-t", ogSeconds, ...output.args.slice(2)] : output.args;
      execFileSync("ffmpeg", ["-v", "error", "-y", ...input, ...ffArgs, out], { stdio: "inherit" });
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
