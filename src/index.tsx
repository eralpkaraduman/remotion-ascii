// remotion-ascii. Draw a scene as ASCII, with an "ascii" checkbox in Studio's props panel:
//   import { ascii, asciiSchema } from "remotion-ascii";
//   <Composition id="Intro" component={ascii(Intro)} schema={asciiSchema} defaultProps={{ ascii: true }} ... />
// Use Remotion's own <Composition> with defaultProps written inline: Studio saves prop changes only for that.
// Studio previews the ASCII live. A CLI render writes the ASCII video, plus one asciicast v2 line per
// frame as artifacts under out/<composition-id>/ascii-cast/, which the remotion-ascii CLI joins into a .cast.
// Glyphs are drawn in the system monospace font; no font is bundled.
//
// Chrome: the scene is captured with HTML-in-canvas, so any HTML works. Other browsers (preview only): the scene's
// <canvas> elements are read instead, and HTML around them is not converted. WebGL scenes must keep their image for
// this, e.g. <ThreeCanvas gl={{ preserveDrawingBuffer: true }}>. A scene without a canvas is shown unchanged.
import { useCallback, useEffect, useRef, useState } from "react";
import { AbsoluteFill, Artifact, continueRender, delayRender, getInputProps, getRemotionEnvironment, HtmlInCanvas, HtmlInCanvasOnPaint, useCurrentFrame, useVideoConfig } from "remotion";

import { z } from "zod";

import { convert, Converted, GLYPHS } from "./convert.js";
import { createAsciiGl } from "./gl.js";


type Props = { children: React.ReactNode };

// The render script passes the preset grid. Without it (Studio), cells are 8x16 px.
const useGrid = () => {
  const { width: W, height: H } = useVideoConfig();
  return (getInputProps().asciiGrid as [number, number] | undefined) ?? [Math.floor(W / 8), Math.floor(H / 16)];
};

/** Replace the canvas content with the glyphs. */
const drawGlyphs = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, { glyph, rgb }: Pick<Converted, "glyph" | "rgb">, W: number, H: number, cols: number, rows: number) => {
  const cw = W / cols, ch = H / rows;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.font = `bold ${ch * 0.85}px monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < glyph.length; i++) {
    if (!glyph[i]) continue;
    ctx.fillStyle = `rgb(${rgb[i * 3]},${rgb[i * 3 + 1]},${rgb[i * 3 + 2]})`;
    ctx.fillText(GLYPHS[glyph[i]], ((i % cols) + 0.5) * cw, (Math.floor(i / cols) + 0.5) * ch);
  }
};

/** Schema for the "ascii" checkbox in Studio's props panel. Extend your own with it: mySchema.extend(asciiSchema.shape). */
export const asciiSchema = z.object({ ascii: z.boolean() });

const wrapped = new WeakMap<React.ComponentType<any>, React.FC<any>>();
/** Wraps a scene component so it is drawn as ASCII while its "ascii" prop is true. Returns the same wrapper per component. */
export const ascii = <P extends object>(C: React.ComponentType<P>): React.FC<P & { ascii: boolean }> => {
  if (!wrapped.has(C)) wrapped.set(C, ({ ascii: on, ...props }: { ascii: boolean }) => <Ascii enabled={on}><C {...(props as P)} /></Ascii>);
  return wrapped.get(C)!;
};

const Ascii: React.FC<Props & { enabled: boolean }> = ({ children, enabled }) =>
  !enabled ? <>{children}</> : HtmlInCanvas.isSupported() ? <HtmlAscii>{children}</HtmlAscii> : <CanvasAscii>{children}</CanvasAscii>;

const HtmlAscii: React.FC<Props> = ({ children }) =>
  getRemotionEnvironment().isRendering ? <RenderAscii>{children}</RenderAscii> : <PreviewAscii>{children}</PreviewAscii>;

// Preview: the GPU converts and draws (gl.ts), so pixels never come back to the CPU. Without WebGL2, the CPU converts
// a capture scaled to 2 px per region. Renders always use the CPU path below, which writes the .cast.
const PreviewAscii: React.FC<Props> = ({ children }) => {
  const { width: W, height: H } = useVideoConfig();
  const [cols, rows] = useGrid();
  const draw = useRef<ReturnType<typeof createAsciiGl> | null>(null);
  // Scenes like <ThreeCanvas> redraw on every display refresh, which repaints an unchanged frame. Skip a repaint
  // of the same frame and React render that comes within 50 ms; a later one still paints (e.g. a texture loaded).
  const frame = useCurrentFrame();
  const version = useRef({ frame, renders: 0 });
  version.current = { frame, renders: version.current.renders + 1 };
  const painted = useRef({ key: "", t: 0 });
  // Stable identity: Remotion repaints whenever onPaint changes.
  const onPaint: HtmlInCanvasOnPaint = useCallback(({ canvas, elementImage }) => {
    const key = `${version.current.frame}:${version.current.renders}`, now = performance.now();
    if (key === painted.current.key && now - painted.current.t < 50) return;
    painted.current = { key, t: now };
    const gl = canvas.getContext("webgl2", { antialias: false, depth: false });
    if (gl) {
      draw.current ??= createAsciiGl(gl, W, H, cols, rows);
      return draw.current(() => gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, elementImage));
    }
    const ctx = canvas.getContext("2d")!;
    const w = cols * 6, h = rows * 8;
    ctx.drawElementImage(elementImage, 0, 0, w, h);
    drawGlyphs(ctx, convert(ctx.getImageData(0, 0, w, h).data, w, h, cols, rows), W, H, cols, rows);
  }, [W, H, cols, rows]);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <HtmlInCanvas width={W} height={H} onPaint={onPaint}>{children}</HtmlInCanvas>
    </AbsoluteFill>
  );
};

const RenderAscii: React.FC<Props> = ({ children }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const [cols, rows] = useGrid();
  const [line, setLine] = useState<{ frame: number; text: string } | null>(null);
  const committed = useRef<(() => void) | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  // Resolve onPaint only after the <Artifact> for this frame is in the tree, so the render captures it.
  useEffect(() => { committed.current?.(); committed.current = null; }, [line]);

  const onPaint: HtmlInCanvasOnPaint = async ({ canvas, elementImage }) => {
    const n = frameRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.reset();
    ctx.drawElementImage(elementImage, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data;
    // CLI render: convert synchronously and record the .cast frame.
    const out = convert(px, W, H, cols, rows);
    drawGlyphs(ctx, out, W, H, cols, rows);
    const ansi = out.ansi;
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
      drawGlyphs(ctx, convert(ctx.getImageData(0, 0, W, H).data, W, H, cols, rows), W, H, cols, rows);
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
