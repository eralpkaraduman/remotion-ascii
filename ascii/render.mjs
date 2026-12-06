// Render a composition to an ASCII animation (asciicast v2) and, for social presets, an MP4.
//   npm run ascii -- <CompositionId> --preset <name> [--loops N] [--out DIR]
// Run from the Remotion project root. Working files go to .ascii-work/.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

// cols, rows: terminal grid. video: output size, or null for a .cast-only preset.
// The scene renders at cols*8 x rows*16 px, so each cell samples 8x16 px. Video cells keep the 1:2 shape.
const PRESETS = {
  tui: { cols: 80, rows: 24, video: null }, // intro animation in a standard 80x24 terminal
  "tui-small": { cols: 60, rows: 15, video: null }, // banner that leaves room for the app around it
  square: { cols: 120, rows: 60, video: [1080, 1080] }, // feed posts on X, Instagram, LinkedIn
  portrait: { cols: 120, rows: 75, video: [1080, 1350] }, // 4:5 Instagram feed
  vertical: { cols: 90, rows: 80, video: [1080, 1920] }, // 9:16 Reels, TikTok, Shorts, Stories
  landscape: { cols: 160, rows: 45, video: [1920, 1080] }, // 16:9 YouTube, X
};

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    preset: { type: "string", default: "square" },
    loops: { type: "string", default: "1" },
    out: { type: "string", default: "out" },
  },
});
const [id] = positionals;
const p = PRESETS[values.preset];
if (!id || !p) {
  console.error(`usage: npm run ascii -- <CompositionId> --preset ${Object.keys(PRESETS).join("|")} [--loops N] [--out DIR]`);
  process.exit(1);
}
const loops = Math.max(1, parseInt(values.loops, 10) || 1);
const name = `${id}-${values.preset}`;
const work = ".ascii-work";
const run = (cmd, args) => execFileSync(cmd, args.map(String), { stdio: "inherit" });
mkdirSync(work, { recursive: true });
mkdirSync(values.out, { recursive: true });

const scene = join(work, `${name}-scene.mp4`);
const cast = join(values.out, `${name}.cast`);
run("npx", ["remotion", "render", id, scene, "--crf", 1, "--width", p.cols * 8, "--height", p.rows * 16]);
run("node", ["ascii/to-cast.mjs", scene, cast]);
const files = [cast];

if (p.video) {
  const video = join(values.out, `${name}.mp4`);
  const props = join(work, `${name}-props.json`);
  writeFileSync(props, JSON.stringify({ cast: readFileSync(cast, "utf8"), frames: [] }));
  run("npx", ["remotion", "render", "AsciiVideo", video, "--props", props, "--width", p.video[0], "--height", p.video[1], "--image-format", "png", "--crf", 16]);
  files.push(video);
  if (loops > 1) {
    files.push(join(values.out, `${name}-${loops}x.mp4`));
    run("ffmpeg", ["-v", "error", "-y", "-stream_loop", loops - 1, "-i", video, "-c", "copy", files.at(-1)]);
  }
}
console.log(`\nDone:\n${files.map((f) => resolve(f)).join("\n")}`);
console.log(`\nPreview in your own terminal (Ctrl+C quits, Space pauses):\n  asciinema play --loop ${resolve(cast)}`);
