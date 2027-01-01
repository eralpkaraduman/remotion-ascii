// Each post's cast, video, poster and link preview GIF. Run it on your machine and commit the output; CI only checks it.
//   pnpm run post-media                  posts whose inputs changed or whose files are missing
//   pnpm run post-media <slug...>        these posts, changed or not (--all: every post)
//   node scripts/post-media.mjs --check  renders nothing, fails on stale, missing or oversized files
// Post front matter: "render: <CompositionId> [--preset NAME --cols N]" (without --preset there is no cast), and
// "poster: SECONDS" for the poster and first GIF frame, which should be an ASCII frame. Rendering needs ffmpeg.
// The input hash leaves out the library, so a change there needs --all.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

const still = "scale='min(720,iw)':-2:flags=lanczos";
const OUTPUTS = {
  ".mp4": { seek: false, args: ["-an", "-vf", still, "-c:v", "libx264", "-preset", "slow", "-crf", "34", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] },
  ".jpg": { seek: true, args: ["-frames:v", "1", "-vf", still, "-q:v", "4"] },
  "-og.gif": { seek: true, args: ["-t", "4", "-vf", "fps=8,scale=600:315:force_original_aspect_ratio=decrease:flags=lanczos,pad=600:315:-1:-1:black,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none", "-loop", "0"] },
};
const media = resolve("site/media"), casts = resolve("site/casts"), stampFile = join(media, "stamps.json");
const stamps = existsSync(stampFile) ? JSON.parse(readFileSync(stampFile, "utf8")) : {};
const all = readdirSync("site/posts").map((f) => basename(f, ".md"));

const readPost = (slug) => {
  const text = readFileSync(`site/posts/${slug}.md`, "utf8");
  const meta = (key) => text.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1];
  const render = meta("render"), at = meta("poster") ?? "0";
  const scene = text.match(/examples\/demos\/src\/\w+\.tsx/)?.[0];
  if (!render || !scene) throw new Error(`site/posts/${slug}.md needs "render:" front matter and a link to its scene file`);
  const hash = createHash("sha256").update(JSON.stringify([render, at, OUTPUTS]));
  const assets = existsSync("examples/demos/public") ? readdirSync("examples/demos/public", { recursive: true }).sort().map((f) => join("examples/demos/public", f)) : [];
  for (const f of [scene, ...assets]) if (statSync(f).isFile()) hash.update(f).update(readFileSync(f));
  const args = render.split(" ");
  const files = Object.keys(OUTPUTS).map((ext) => join(media, slug + ext));
  if (args.includes("--preset")) files.push(join(casts, `${slug}.cast`));
  return { args, at, files, hash: hash.digest("hex") };
};
const problems = (slug) => {
  const { files, hash } = readPost(slug);
  return [
    ...(stamps[slug] === hash ? [] : ["inputs changed"]),
    ...files.filter((f) => !existsSync(f)).map((f) => `missing ${basename(f)}`),
    ...files.filter((f) => !f.endsWith(".cast") && existsSync(f) && statSync(f).size > 3e6).map((f) => `${basename(f)} is over 3 MB`),
  ];
};

const argv = process.argv.slice(2);
if (argv.includes("--check")) {
  const bad = all.flatMap((slug) => problems(slug).map((p) => `${slug}: ${p}`));
  if (bad.length) console.error(`${bad.join("\n")}\nRun "pnpm run post-media" and commit the output.`);
  process.exit(bad.length ? 1 : 0);
}

const run = (cmd, args) => execFileSync(cmd, args, { cwd: "examples/demos", stdio: "inherit" });
const named = argv.filter((a) => a !== "--all");
const todo = named.length ? named : all.filter((slug) => argv.includes("--all") || problems(slug).length);
mkdirSync(media, { recursive: true });
console.log(`post-media: ${todo.join(", ") || "nothing to do"}`);
for (const slug of todo) {
  const { args, at, files, hash } = readPost(slug);
  const tmp = mkdtempSync(join(tmpdir(), "post-media-"));
  const render = () => args.includes("--preset")
    ? run("node", [resolve("bin/remotion-ascii.mjs"), ...args, "--out", tmp])
    : run("npx", ["remotion", "render", ...args, join(tmp, "video.mp4")]);
  try { render(); } catch { console.warn(`post-media: ${slug} failed, retrying once`); render(); }
  const rendered = (ext) => join(tmp, readdirSync(tmp).find((f) => f.endsWith(ext)));
  const source = rendered(".mp4");
  const made = files.map((file) => {
    const out = join(tmp, `out-${basename(file)}`);
    const output = OUTPUTS[Object.keys(OUTPUTS).find((ext) => file.endsWith(ext))];
    if (!output) copyFileSync(rendered(".cast"), out);
    else {
      execFileSync("ffmpeg", ["-v", "error", "-y", ...(output.seek ? ["-ss", at] : []), "-i", source, ...output.args, out], { stdio: "inherit" });
      const mb = statSync(out).size / 1e6;
      console.log(`${basename(file)} ${mb.toFixed(2)} MB`);
      if (mb > 3) throw new Error(`${basename(file)} is over 3 MB`);
    }
    return [out, file];
  });
  for (const [out, file] of made) copyFileSync(out, file);
  stamps[slug] = hash;
  writeFileSync(stampFile, JSON.stringify(stamps, Object.keys(stamps).sort(), 2) + "\n");
  rmSync(tmp, { recursive: true });
}
