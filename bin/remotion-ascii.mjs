#!/usr/bin/env node
// Render a composition wrapped with ascii() to an asciicast v2 file and, for social presets, an MP4.
//   npx remotion-ascii <CompositionId> --preset <name> [--cols N] [--loops N] [--bg R,G,B] [--colors MODE] [--out DIR]
//   npx remotion-ascii join <CompositionId> [--out DIR]   (after a Studio render: join its .cast parts)
// Run from the Remotion project root.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

// cols, rows: terminal grid. video: output size, or null for a .cast-only preset (rendered at 8x16 px cells).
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
    cols: { type: "string" },
    out: { type: "string", default: "out" },
    bg: { type: "string" },
    colors: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});
const usage = `Usage:
  npx remotion-ascii <CompositionId> [--preset NAME] [--cols N] [--loops N] [--bg R,G,B] [--colors MODE] [--out DIR]
  npx remotion-ascii join <CompositionId> [--out DIR]

Renders a composition wrapped with ascii() to an asciicast v2 .cast and, for video presets, an MP4.
"join" joins the .cast parts left by a Studio render and ignores --bg and --colors. Run it from the Remotion project root.

Options:
  --preset NAME  Grid and output size (default: square). See Presets.
  --cols N       Scale the preset's grid to N columns, keeping its shape.
  --loops N      Also write an MP4 that repeats the video N times (default: 1).
  --bg R,G,B     Scene background, e.g. 255,255,255. Pixels that differ from it become glyphs (default: 0,0,0).
  --colors MODE  Terminal colors: truecolor, 256, 16 or none (default: truecolor).
  --out DIR      Output directory (default: out).
  -h, --help     Show this help.

Files are named <CompositionId>-<preset>, plus -<cols>, -<colors> and -bg<hex> for the flags you pass.

Presets:
${Object.entries(PRESETS).map(([k, v]) => `  ${k.padEnd(10)} ${v.cols}x${v.rows} cells, ${v.video ? `${v.video.join("x")} MP4 and .cast` : ".cast only"}`).join("\n")}`;
if (values.help) { console.log(usage); process.exit(0); }
const joinOnly = positionals[0] === "join";
const id = positionals[joinOnly ? 1 : 0];
// --cols N scales the preset's grid to N columns and keeps its shape, e.g. --preset tui --cols 50 is 50x15.
const base = Object.hasOwn(PRESETS, values.preset) ? PRESETS[values.preset] : undefined, n = parseInt(values.cols, 10);
const p = base && n > 0 ? { ...base, cols: n, rows: Math.max(1, Math.round((n * base.rows) / base.cols)) } : base;
const fail = (msg) => { console.error(`${msg}\n\n${usage}`); process.exit(1); };
if (!id) fail("Give a composition id.");
if (!p) fail(`--preset must be one of ${Object.keys(PRESETS).join(", ")}. Got "${values.preset}".`);
for (const flag of ["cols", "loops"])
  if (values[flag] !== undefined && !/^[1-9]\d*$/.test(values[flag])) fail(`--${flag} must be a whole number above 0. Got "${values[flag]}".`);
if (values.bg !== undefined && !(/^\d{1,3},\d{1,3},\d{1,3}$/.test(values.bg) && values.bg.split(",").every((v) => +v <= 255)))
  fail(`--bg must be R,G,B with each 0 to 255, e.g. 255,255,255. Got "${values.bg}". Hex and names are not supported, use R,G,B.`);
if (values.colors !== undefined && !["truecolor", "256", "16", "none"].includes(values.colors))
  fail(`--colors must be truecolor, 256, 16 or none. Got "${values.colors}".`);
const loops = parseInt(values.loops, 10);
// A flag that changes the look also changes the name, so modes do not overwrite each other.
const mode = (values.colors ? `-${values.colors}` : "") + (values.bg ? `-bg${values.bg.split(",").map((v) => (+v).toString(16).padStart(2, "0")).join("")}` : "");
const name = joinOnly ? id : `${id}-${values.preset}${n > 0 ? `-${n}` : ""}${mode}`;
const [w, h] = p.video ?? [p.cols * 8, p.rows * 16];
const run = (cmd, args) => execFileSync(cmd, args.map(String), { stdio: "inherit" });
mkdirSync(values.out, { recursive: true });

// Remotion writes artifacts to out/<id>/ regardless of the output path.
const parts = join("out", id, "ascii-cast");
if (!joinOnly) rmSync(parts, { recursive: true, force: true });
const video = joinOnly ? null : p.video ? join(values.out, `${name}.mp4`) : join(mkdtempSync(join(tmpdir(), "ascii-")), "scene.mp4");
const props = JSON.stringify({
  asciiGrid: [p.cols, p.rows],
  ...(values.bg && { asciiBackground: values.bg.split(",").map(Number) }),
  ...(values.colors && { asciiColors: values.colors }),
});
const cast = join(values.out, `${name}.cast`);
const castLines = () => (existsSync(parts) ? readdirSync(parts) : []).sort().map((f) => readFileSync(join(parts, f), "utf8"));
const HOW = `Wrap its component with ascii() and set ascii: true in its defaultProps.`;
if (video) {
  const render = (cmd, out, ...more) => {
    try { run("npx", ["remotion", cmd, id, out, "--width", w, "--height", h, "--props", props, ...more]); }
    catch { console.error(`\nRemotion could not render "${id}", see above. "npx remotion compositions" lists the ids.`); process.exit(1); }
  };
  // One still first: a composition that writes no cast frames fails now, not after the whole video.
  const still = join(mkdtempSync(join(tmpdir(), "ascii-")), "first.png");
  render("still", still, "--frame", 0);
  if (!castLines()[0]?.startsWith('{"version"')) {
    console.error(`"${id}" writes no cast frames. ${HOW}`);
    process.exit(1);
  }
  rmSync(parts, { recursive: true, force: true });
  render("render", video, "--image-format", "png", "--crf", 16);
}

const lines = castLines();
if (!lines[0]?.startsWith('{"version"')) {
  console.error(`No cast frames in ${parts}. ${joinOnly ? "Render in Studio first. " : ""}${HOW}`);
  process.exit(1);
}
// Hold the last frame for one frame time: without an end event, a looping player shows it for 0 s and it looks skipped.
const times = lines.slice(0, 2).map((l) => JSON.parse(l.split("\n").at(-2))[0]);
const end = JSON.parse(lines.at(-1).split("\n").at(-2))[0] + (times[1] - times[0] || 1 / 30);
writeFileSync(cast, lines.join("") + JSON.stringify([+end.toFixed(6), "o", ""]) + "\n");
const { width: cols, height: rows } = JSON.parse(lines[0].split("\n")[0]);
rmSync(parts, { recursive: true });
if (!readdirSync(join("out", id)).length) rmSync(join("out", id), { recursive: true });
const files = [cast];

if (video && p.video) {
  files.push(video);
  if (loops > 1) {
    files.push(join(values.out, `${name}-${loops}x.mp4`));
    run("npx", ["remotion", "ffmpeg", "-v", "error", "-y", "-stream_loop", loops - 1, "-i", video, "-c", "copy", files.at(-1)]);
  }
} else if (video) rmSync(video);

console.log(`\nDone:\n${files.map((f) => resolve(f)).join("\n")}`);
console.log(`\nPreview in your own terminal (Ctrl+C quits, Space pauses):`);
console.log(`  [ $(tput cols) -ge ${cols} ] && [ $(tput lines) -ge ${rows} ] && asciinema play --loop ${resolve(cast)} || echo "Window too small: need ${cols}x${rows}"`);
try { execFileSync("asciinema", ["--version"], { stdio: "ignore" }); } catch { console.log("\nasciinema is not installed. macOS: brew install asciinema. Linux: your package manager or cargo install --locked asciinema"); }
