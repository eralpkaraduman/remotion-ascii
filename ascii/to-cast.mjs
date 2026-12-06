// Video -> asciicast v2, by shape matching.
//   node ascii/to-cast.mjs <scene.mp4> <out.cast>
// Each 8x16 px cell is split into a 3x4 grid of regions. The cell's brightness per region is compared with
// each glyph's ink coverage per region (measured from ascii/atlas.png), and the nearest glyph wins.
// Glyph color = brightness-weighted mean color of the cell, written only when it changes.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [src, dst] = process.argv.slice(2);
const cfg = JSON.parse(readFileSync("src/ascii/glyphs.json", "utf8"));
if (cfg.glyphs !== cfg.atlasFor) {
  console.error("src/ascii/glyphs.json: 'glyphs' changed but ascii/atlas.png was built for 'atlasFor'.\nRebuild it: node ascii/build-atlas.mjs");
  process.exit(1);
}
const GLYPHS = [...cfg.glyphs];
const CW = 8, CH = 16, GX = 3, GY = 4;
const CONTRAST = 2; // >1 pushes cell regions apart, so edges pick sharper glyphs

const probe = (f, entries) => execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", `stream=${entries}`, "-of", "csv=p=0", f]).toString().trim().split(",");
const decode = (f, fmt) => execFileSync("ffmpeg", ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", fmt, "-"], { maxBuffer: 1 << 30 });

// Mean value per region of a w x h box at (x0,y0).
const vec = (get, x0, y0, w, h) => {
  const v = new Array(GX * GY).fill(0);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) v[Math.floor((y * GY) / h) * GX + Math.floor((x * GX) / w)] += get(x0 + x, y0 + y);
  return v.map((s) => s / ((w * h) / (GX * GY)));
};

// Glyph vectors from the atlas, each component scaled by its max over all glyphs.
const atlasPath = "ascii/atlas.png";
const aw = Number(probe(atlasPath, "width")[0]);
const atlas = decode(atlasPath, "gray");
const gw = aw / GLYPHS.length;
const gvecs = GLYPHS.map((_, i) => vec((x, y) => atlas[y * aw + x] / 255, i * gw, 0, gw, atlas.length / aw));
const gmax = gvecs[0].map((_, k) => Math.max(...gvecs.map((g) => g[k])) || 1);
gvecs.forEach((g) => g.forEach((_, k) => (g[k] /= gmax[k])));

const [w, h, rate] = probe(src, "width,height,r_frame_rate");
const W = Number(w), H = Number(h);
const [num, den] = rate.split("/").map(Number);
const fps = num / (den || 1);
const raw = decode(src, "rgb24");
const fsz = W * H * 3;
const cols = W / CW, rows = H / CH;

const lines = [JSON.stringify({ version: 2, width: cols, height: rows, env: { TERM: "xterm-256color" } })];
for (let o = 0, n = 0; o + fsz <= raw.length; o += fsz, n++) {
  const lum = (x, y) => { const i = o + (y * W + x) * 3; return (0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2]) / 255; };
  let s = n === 0 ? "\x1b[2J\x1b[H" : "\x1b[H";
  for (let cy = 0; cy + CH <= H; cy += CH) {
    let last = "";
    for (let cx = 0; cx + CW <= W; cx += CW) {
      let v = vec(lum, cx, cy, CW, CH);
      const m = Math.max(...v);
      if (m > 0) v = v.map((a) => Math.pow(a / m, CONTRAST) * m);
      let best = 0, bd = Infinity;
      gvecs.forEach((g, i) => { const d = g.reduce((acc, gk, k) => acc + (gk - v[k]) ** 2, 0); if (d < bd) { bd = d; best = i; } });
      if (GLYPHS[best] === " ") { s += " "; continue; }
      const c = [0, 0, 0]; let tl = 0;
      for (let y = cy; y < cy + CH; y++) for (let x = cx; x < cx + CW; x++) {
        const l = lum(x, y), i = o + (y * W + x) * 3; tl += l;
        for (let k = 0; k < 3; k++) c[k] += raw[i + k] * l;
      }
      const rgb = c.map((a) => Math.round(a / tl)).join(";");
      if (rgb !== last) { s += `\x1b[38;2;${rgb}m`; last = rgb; }
      s += GLYPHS[best];
    }
    s += "\x1b[0m" + (cy + CH * 2 <= H ? "\r\n" : "");
  }
  lines.push(JSON.stringify([+(n / fps).toFixed(6), "o", s]));
}
writeFileSync(dst, lines.join("\n") + "\n");
console.log(`${lines.length - 1} frames, ${cols}x${rows} cells, ${fps} fps -> ${dst}`);
