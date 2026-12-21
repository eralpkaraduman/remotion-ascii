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
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AbsoluteFill, Artifact, continueRender, delayRender, getInputProps, getRemotionEnvironment, HtmlInCanvas, HtmlInCanvasOnPaint, useCurrentFrame, useVideoConfig } from "remotion";
import { z } from "zod";

import { type AsciiTextItem, convert, Converted, GLYPHS } from "./convert.js";
import { createAsciiGl } from "./gl.js";

type Props = { children: React.ReactNode };

// The CLI passes its preset grid. Otherwise the "asciiColumns" prop sets the width in cells, default one per 8 px.
// Cells are twice as tall as wide, like a terminal's, so rows follow from the frame's aspect ratio.
const Columns = createContext<number | undefined>(undefined);
const useGrid = () => {
  const { width: W, height: H } = useVideoConfig();
  const cols = useContext(Columns) ?? Math.floor(W / 8);
  return (getInputProps().asciiGrid as [number, number] | undefined) ?? [cols, Math.max(1, Math.round((cols * H) / W / 2))];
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

/** Zod schema for Studio's props panel, matching {@link AsciiProps}: the "ascii" checkbox and an optional grid width
 *  in cells (e.g. 80 for a terminal). Extend your own with it: mySchema.extend(asciiSchema.shape). */
export const asciiSchema = z.object({ ascii: z.boolean(), asciiColumns: z.number().int().min(8).max(400).optional() });

export type { AsciiTextItem };

/** Props that {@link ascii} adds to the wrapped scene. */
export type AsciiProps = {
  /** Draw the scene as ASCII. False shows the scene unchanged. */
  ascii: boolean;
  /** Grid width in cells, 8 to 400. Defaults to one cell per 8 px of frame width. The CLI's preset grid overrides it. */
  asciiColumns?: number;
};

const wrapped = new WeakMap<React.ComponentType<any>, React.FC<any>>();
/** Wraps a scene component so it is drawn as ASCII while its "ascii" prop is true. Returns the same wrapper per component.
 *  @param C The scene component to wrap.
 *  @returns The wrapper, which takes the scene's props plus {@link AsciiProps}. */
export const ascii = <P extends object>(C: React.ComponentType<P>): React.FC<P & AsciiProps> => {
  if (!wrapped.has(C)) wrapped.set(C, ({ ascii: on, asciiColumns, ...props }: AsciiProps) => (
    <Columns.Provider value={asciiColumns}><Ascii enabled={on}><C {...(props as P)} /></Ascii></Columns.Provider>
  ));
  return wrapped.get(C)!;
};

// <AsciiText> registers its text here (for the .cast) and portals its DOM into `layer`, above the ASCII canvas.
const Texts = createContext<{ layer: HTMLElement | null; texts: Map<string, AsciiTextItem> } | null>(null);

const Ascii: React.FC<Props & { enabled: boolean }> = ({ children, enabled }) => {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const texts = useRef(new Map<string, AsciiTextItem>()).current;
  const ctx = useMemo(() => ({ layer, texts }), [layer, texts]);
  if (!enabled) return <>{children}</>;
  return (
    <Texts.Provider value={ctx}>
      {HtmlInCanvas.isSupported() ? <HtmlAscii>{children}</HtmlAscii> : <CanvasAscii>{children}</CanvasAscii>}
      <AbsoluteFill ref={setLayer} style={{ overflow: "hidden", pointerEvents: "none" }} />
    </Texts.Provider>
  );
};

/** Text placed on the ASCII grid at cell (x, y), written as real characters into the .cast and drawn on black.
 *  Single-width characters only. Without ASCII it renders as plain text at the same place. */
export const AsciiText: React.FC<AsciiTextItem> = ({ x, y, text, color }) => {
  if (color !== undefined && !(Array.isArray(color) && color.length === 3 && color.every(Number.isFinite)))
    throw new TypeError(`AsciiText color must be [r, g, b] numbers 0-255, got ${JSON.stringify(color)}`);
  const ctx = useContext(Texts);
  const id = useId();
  const [cols, rows] = useGrid();
  const { width: W, height: H } = useVideoConfig();
  useLayoutEffect(() => { ctx?.texts.set(id, { x, y, text, color }); });
  useLayoutEffect(() => () => { ctx?.texts.delete(id); }, [ctx, id]);
  const cw = W / cols, ch = H / rows;
  const el = (
    <div style={{ position: "absolute", left: Math.round(x) * cw, top: Math.round(y) * ch, height: ch, lineHeight: `${ch}px`, font: `bold ${ch * 0.85}px monospace`, whiteSpace: "pre", color: `rgb(${(color ?? [255, 255, 255]).join(",")})`, background: ctx ? "#000" : undefined }}>
      {[...text].map((c, i) => <span key={i} style={{ display: "inline-block", width: cw, textAlign: "center" }}>{c}</span>)}
    </div>
  );
  return ctx ? (ctx.layer ? createPortal(el, ctx.layer) : null) : el;
};

const HtmlAscii: React.FC<Props> = ({ children }) =>
  getRemotionEnvironment().isRendering ? <RenderAscii>{children}</RenderAscii> : <PreviewAscii>{children}</PreviewAscii>;

// Preview: the GPU converts and draws (gl.ts), so pixels never come back to the CPU.
// Renders always use the CPU path below, which writes the .cast.
const PreviewAscii: React.FC<Props> = ({ children }) => {
  const { width: W, height: H } = useVideoConfig();
  const [cols, rows] = useGrid();
  const draw = useRef<ReturnType<typeof createAsciiGl> | null>(null);
  // ponytail: a new grid rebuilds the GPU passes and leaves the old textures to the context; fine for occasional edits.
  useEffect(() => { draw.current = null; }, [cols, rows]);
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
    // Every Chrome with HTML-in-canvas has WebGL2, in software (SwiftShader) when there is no GPU.
    const gl = canvas.getContext("webgl2", { antialias: false, depth: false })!;
    draw.current ??= createAsciiGl(gl, W, H, cols, rows);
    draw.current(() => gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, elementImage));
  }, [W, H, cols, rows]);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <HtmlInCanvas width={W} height={H} onPaint={onPaint}>{children}</HtmlInCanvas>
    </AbsoluteFill>
  );
};

const RenderAscii: React.FC<Props> = ({ children }) => {
  const texts = useContext(Texts)!.texts;
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const [cols, rows] = useGrid();
  const [line, setLine] = useState<{ frame: number; text: string } | null>(null);
  const committed = useRef<(() => void) | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  // Resolve onPaint only after the <Artifact> for this frame is in the tree, so the render captures it.
  useEffect(() => { committed.current?.(); committed.current = null; }, [line]);
  // A paint can capture the scene before it has drawn the new frame (e.g. <ThreeCanvas> draws in an effect), and the
  // screenshot can be taken before the repaint. Hold the frame for three animation frames and until a paint has been
  // recorded; later paints of this frame still replace the line, so the last (settled) one wins.
  const settle = useRef({ painted: false, ready: false, release: () => {} });
  useLayoutEffect(() => {
    const handle = delayRender("remotion-ascii: waiting for the scene to settle");
    let done = false;
    const s = { painted: false, ready: false, release: () => { if (!done && s.painted && s.ready) { done = true; continueRender(handle); } } };
    settle.current = s;
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(() => (id = requestAnimationFrame(() => { s.ready = true; s.release(); })))));
    return () => { cancelAnimationFrame(id); if (!done) { done = true; continueRender(handle); } };
  }, [frame]);

  const onPaint: HtmlInCanvasOnPaint = async ({ canvas, elementImage }) => {
    const n = frameRef.current;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.reset();
    ctx.drawElementImage(elementImage, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data;
    // CLI render: convert synchronously and record the .cast frame.
    const out = convert(px, W, H, cols, rows, texts.values());
    drawGlyphs(ctx, out, W, H, cols, rows);
    // No newline after the last row: a terminal exactly as tall as the grid would scroll by one line per frame.
    const s = (n === 0 ? "\x1b[2J\x1b[H" : "\x1b[H") + out.ansi.replace(/\r\n$/, "");
    const header = n === 0 ? JSON.stringify({ version: 2, width: cols, height: rows, env: { TERM: "xterm-256color" } }) + "\n" : "";
    return new Promise<void>((resolve) => {
      committed.current = () => { resolve(); settle.current.painted = true; settle.current.release(); };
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
