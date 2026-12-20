// remotion-ascii. Wrap a scene in <Ascii> to draw it as ASCII:
//   <Ascii><MyScene /></Ascii>
// Studio previews the ASCII live. A CLI render writes the ASCII video, plus one asciicast v2 line per
// frame as artifacts under out/<composition-id>/ascii-cast/, which the remotion-ascii CLI joins into a .cast.
// Glyphs are drawn in the system monospace font; no font is bundled.
//
// Chrome: the scene is captured with HTML-in-canvas, so any HTML works. Other browsers (preview only): the scene's
// <canvas> elements are read instead, and HTML around them is not converted. WebGL scenes must keep their image for
// this, e.g. <ThreeCanvas gl={{ preserveDrawingBuffer: true }}>. A scene without a canvas is shown unchanged.
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, Artifact, continueRender, delayRender, getInputProps, HtmlInCanvas, HtmlInCanvasOnPaint, useCurrentFrame, useVideoConfig } from "remotion";

import { convert, GLYPHS } from "./convert.js";

type Props = { children: React.ReactNode };

// The render script passes the preset grid. Without it (Studio), cells are 8x16 px.
const useGrid = () => {
  const { width: W, height: H } = useVideoConfig();
  return (getInputProps().asciiGrid as [number, number] | undefined) ?? [Math.floor(W / 8), Math.floor(H / 16)];
};

/** Replace the canvas content with the ASCII version of its pixels. Returns the frame as ANSI text. */
const drawAscii = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, px: Uint8ClampedArray, W: number, H: number, cols: number, rows: number) => {
  const cw = W / cols, ch = H / rows;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.font = `bold ${ch * 0.85}px monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const { glyph, rgb, ansi } = convert(px, W, H, cols, rows);
  for (let i = 0; i < glyph.length; i++) {
    if (!glyph[i]) continue;
    ctx.fillStyle = `rgb(${rgb[i * 3]},${rgb[i * 3 + 1]},${rgb[i * 3 + 2]})`;
    ctx.fillText(GLYPHS[glyph[i]], ((i % cols) + 0.5) * cw, (Math.floor(i / cols) + 0.5) * ch);
  }
  return ansi;
};

export const Ascii: React.FC<Props> = ({ children }) =>
  HtmlInCanvas.isSupported() ? <HtmlAscii>{children}</HtmlAscii> : <CanvasAscii>{children}</CanvasAscii>;

const HtmlAscii: React.FC<Props> = ({ children }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const [cols, rows] = useGrid();
  const [line, setLine] = useState<{ frame: number; text: string } | null>(null);
  const committed = useRef<(() => void) | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  // Resolve onPaint only after the <Artifact> for this frame is in the tree, so the render captures it.
  useEffect(() => { committed.current?.(); committed.current = null; }, [line]);

  const onPaint: HtmlInCanvasOnPaint = ({ canvas, elementImage }) => {
    const n = frameRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.reset();
    ctx.drawElementImage(elementImage, 0, 0);
    const ansi = drawAscii(ctx, ctx.getImageData(0, 0, W, H).data, W, H, cols, rows);
    const s = (n === 0 ? "\x1b[2J\x1b[H" : "\x1b[H") + ansi;
    const header = n === 0 ? JSON.stringify({ version: 2, width: cols, height: rows, env: { TERM: "xterm-256color" } }) + "\n" : "";
    return new Promise<void>((resolve) => {
      committed.current = resolve;
      setLine({ frame: n, text: header + JSON.stringify([+(n / fps).toFixed(6), "o", s]) + "\n" });
    });
  };

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <HtmlInCanvas width={W} height={H} onPaint={onPaint}>
        {children}
      </HtmlInCanvas>
      {line?.frame === frame && <Artifact filename={`ascii-cast/${String(frame).padStart(6, "0")}.txt`} content={line.text} />}
    </AbsoluteFill>
  );
};

// Preview in browsers without HTML-in-canvas: convert the pixels of the scene's own canvases.
const CanvasAscii: React.FC<Props> = ({ children }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H } = useVideoConfig();
  const [cols, rows] = useGrid();
  const scene = useRef<HTMLDivElement>(null);
  const out = useRef<HTMLCanvasElement>(null);
  const [hasCanvas, setHasCanvas] = useState(true);

  useEffect(() => {
    // Read two animation frames later, after the scene's canvases have drawn this frame. Renders wait for it.
    const handle = delayRender("remotion-ascii canvas fallback");
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(paint)));
    const paint = () => {
      continueRender(handle);
      const box = scene.current!.getBoundingClientRect();
      const sources = [...scene.current!.querySelectorAll("canvas")];
      setHasCanvas(sources.length > 0);
      if (!sources.length) return;
      const ctx = out.current!.getContext("2d", { willReadFrequently: true })!;
      ctx.reset();
      // Studio scales the composition with CSS; map each canvas back to composition pixels.
      const k = W / box.width;
      for (const c of sources) {
        const r = c.getBoundingClientRect();
        ctx.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k);
      }
      drawAscii(ctx, ctx.getImageData(0, 0, W, H).data, W, H, cols, rows);
    };
    return () => { cancelAnimationFrame(id); continueRender(handle); };
  }, [frame, W, H, cols, rows]);

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill ref={scene}>{children}</AbsoluteFill>
      <canvas ref={out} width={W} height={H} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: hasCanvas ? "block" : "none" }} />
    </AbsoluteFill>
  );
};
