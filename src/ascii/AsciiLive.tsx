// Prototype: ASCII conversion inside the composition via <HtmlInCanvas>.
// Studio shows the ASCII live. `npx remotion render CumaAscii` writes the ASCII MP4, plus one
// cast line per frame under out/CumaAscii/cast/. Join them: cat out/CumaAscii/cast/*.txt > CumaAscii.cast
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Artifact, Composition, HtmlInCanvas, HtmlInCanvasOnPaint, useCurrentFrame, useVideoConfig } from "remotion";
import atlasUrl from "../../ascii/atlas.png";
import { Cuma } from "../Cuma";
import glyphs from "./glyphs.json";

// ponytail: matching duplicated from ascii/to-cast.mjs; unify once this replaces the two-pass pipeline.
const GLYPHS = [...glyphs.glyphs];
const CW = 8, CH = 16, GX = 3, GY = 4, CONTRAST = 2;

const vec = (get: (x: number, y: number) => number, x0: number, y0: number, w: number, h: number) => {
  const v = new Array(GX * GY).fill(0);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) v[Math.floor((y * GY) / h) * GX + Math.floor((x * GX) / w)] += get(x0 + x, y0 + y);
  return v.map((s) => s / ((w * h) / (GX * GY)));
};

let gvecsP: Promise<number[][]> | null = null;
const loadAtlas = () =>
  (gvecsP ??= (async () => {
    const img = new Image();
    img.src = atlasUrl;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    const d = c.getImageData(0, 0, img.width, img.height).data;
    const gw = img.width / GLYPHS.length;
    const g = GLYPHS.map((_, i) => vec((x, y) => d[(y * img.width + x) * 4] / 255, i * gw, 0, gw, img.height));
    const max = g[0].map((_, k) => Math.max(...g.map((v) => v[k])) || 1);
    return g.map((v) => v.map((a, k) => a / max[k]));
  })());

type Cast = { frame: number; line: string };

const Live: React.FC = () => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const [cast, setCast] = useState<Cast | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;

  const onPaint: HtmlInCanvasOnPaint = async ({ canvas, elementImage }) => {
    const gvecs = await loadAtlas();
    const n = frameRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.reset();
    ctx.drawElementImage(elementImage, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.font = `bold ${CH * 0.85}px monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const lum = (x: number, y: number) => { const i = (y * W + x) * 4; return (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255; };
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
          const l = lum(x, y), i = (y * W + x) * 4; tl += l;
          for (let k = 0; k < 3; k++) c[k] += px[i + k] * l;
        }
        const rgb = c.map((a) => Math.round(a / tl));
        const key = rgb.join(";");
        if (key !== last) { s += `\x1b[38;2;${key}m`; last = key; }
        s += GLYPHS[best];
        ctx.fillStyle = `rgb(${rgb.join(",")})`;
        ctx.fillText(GLYPHS[best], cx + CW / 2, cy + CH / 2);
      }
      s += "\x1b[0m" + (cy + CH * 2 <= H ? "\r\n" : "");
    }
    const header = n === 0 ? JSON.stringify({ version: 2, width: W / CW, height: H / CH, env: { TERM: "xterm-256color" } }) + "\n" : "";
    flushSync(() => setCast({ frame: n, line: header + JSON.stringify([+(n / fps).toFixed(6), "o", s]) + "\n" }));
  };

  return (
    <>
      <HtmlInCanvas width={W} height={H} onPaint={onPaint}>
        <Cuma />
      </HtmlInCanvas>
      {cast?.frame === frame && <Artifact filename={`cast/${String(frame).padStart(6, "0")}.txt`} content={cast.line} />}
    </>
  );
};

export const CumaAsciiComposition = () => <Composition id="CumaAscii" component={Live} width={960} height={960} fps={30} durationInFrames={120} />;
