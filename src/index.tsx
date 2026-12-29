/** The remotion-ascii API.
 * @module API
 */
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

import { type AsciiColors, type AsciiTextItem, castHeader, convert, Converted, fgFor, GLYPHS, palette, quantize } from "./convert.js";
import { createAsciiGl } from "./gl.js";

type Props = { children: React.ReactNode };

// The CLI passes its preset grid. Otherwise the "asciiColumns" prop sets the width in cells, default one per 8 px.
// Cells are twice as tall as wide, like a terminal's, so rows follow from the frame's aspect ratio.
type Rgb = [number, number, number];
type Options = { columns?: number; bg: Rgb; colors: AsciiColors };
const Opts = createContext<Options>({ bg: [0, 0, 0], colors: "truecolor" });
const useGrid = () => {
  const { width: W, height: H } = useVideoConfig();
  const cols = useContext(Opts).columns ?? Math.floor(W / 8);
  return (getInputProps().asciiGrid as [number, number] | undefined) ?? [cols, Math.max(1, Math.round((cols * H) / W / 2))];
};

/** Replace the canvas content with the glyphs. */
const drawGlyphs = (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, { glyph, rgb }: Pick<Converted, "glyph" | "rgb">, W: number, H: number, cols: number, rows: number, bg: Rgb) => {
  const cw = W / cols, ch = H / rows;
  ctx.fillStyle = `rgb(${bg.join(",")})`;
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

const byte = z.number().int().min(0).max(255);
/** Zod schema for Studio's props panel, matching {@link AsciiProps}: the "ascii" checkbox, an optional grid width
 *  in cells (e.g. 80 for a terminal), background and color mode. Extend your own with it: mySchema.extend(asciiSchema.shape). */
export const asciiSchema = z.object({
  ascii: z.boolean(),
  asciiColumns: z.number().int().min(8).max(400).optional(),
  asciiBackground: z.tuple([byte, byte, byte]).optional(),
  asciiColors: z.enum(["truecolor", "256", "16", "none"]).optional(),
});

export type { AsciiColors, AsciiTextItem };

const assertRgb = (name: string, v: unknown) => {
  if (v !== undefined && !(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)))
    throw new TypeError(`${name} must be [r, g, b] numbers 0-255, got ${JSON.stringify(v)}`);
};

/** Props that {@link ascii} adds to the wrapped scene. */
export type AsciiProps = {
  /** Draw the scene as ASCII. False shows the scene unchanged. */
  ascii: boolean;
  /** Grid width in cells, 8 to 400. Defaults to one cell per 8 px of frame width. The CLI's preset grid overrides it. */
  asciiColumns?: number;
  /** Background color of the scene as [r, g, b], each 0 to 255. Default black. Pixels that differ from it become ink,
   *  and the ASCII is drawn on it. Any other form throws a TypeError. The CLI's --bg overrides it. */
  asciiBackground?: [number, number, number];
  /** Terminal color mode for the glyph colors. Default "truecolor". The CLI's --colors overrides it. */
  asciiColors?: AsciiColors;
};

/** The background and color mode a scene is drawn with, from {@link useAsciiOptions}. */
export type AsciiOptions = {
  /** Background color as [r, g, b], each 0 to 255. */
  background: [number, number, number];
  /** Terminal color mode. */
  colors: AsciiColors;
};

/** Reads the background and color mode in use, after CLI overrides, so a scene can pick colors that suit them.
 *  Scenes are never inverted automatically. Call it inside a component wrapped with {@link ascii}; elsewhere it returns the defaults.
 *  @returns The current options. */
export const useAsciiOptions = (): AsciiOptions => {
  const { bg, colors } = useContext(Opts);
  return { background: bg, colors };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- one map holds the wrappers for every scene prop type
const wrapped = new WeakMap<React.ComponentType<any>, React.FC<any>>();
/** Wraps a scene component so it is drawn as ASCII while its "ascii" prop is true. Returns the same wrapper per component.
 *  @param C The scene component to wrap.
 *  @returns The wrapper, which takes the scene's props plus {@link AsciiProps}. */
export const ascii = <P extends object>(C: React.ComponentType<P>): React.FC<P & AsciiProps> => {
  if (!wrapped.has(C)) wrapped.set(C, ({ ascii: on, asciiColumns, asciiBackground, asciiColors, ...props }: AsciiProps) => {
    const input = getInputProps();
    const bg = (input.asciiBackground ?? asciiBackground ?? [0, 0, 0]) as Rgb, colors = (input.asciiColors ?? asciiColors ?? "truecolor") as AsciiColors;
    assertRgb("asciiBackground", bg);
    if (!["truecolor", "256", "16", "none"].includes(colors)) throw new TypeError(`asciiColors must be "truecolor", "256", "16" or "none", got ${JSON.stringify(colors)}`);
    const opts = useMemo(() => ({ columns: asciiColumns, bg, colors }), [asciiColumns, bg.join(), colors]);
    return <Opts.Provider value={opts}><Ascii enabled={on}><C {...(props as P)} /></Ascii></Opts.Provider>;
  });
  return wrapped.get(C)!;
};

// <AsciiText> registers its text here (for the .cast) and portals its DOM into `layer`, above the ASCII canvas.
const Texts = createContext<{ layer: HTMLElement | null; texts: Map<string, AsciiTextItem> } | null>(null);

const Ascii: React.FC<Props & { enabled: boolean }> = ({ children, enabled }) => {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const texts = useRef(new Map<string, AsciiTextItem>()).current;
  const ctx = useMemo(() => ({ layer, texts }), [layer, texts]);
  const { bg } = useContext(Opts);
  if (!enabled) return <>{children}</>;
  // The scene sits on the background, so a transparent scene matches it.
  children = <AbsoluteFill style={{ background: `rgb(${bg.join(",")})` }}>{children}</AbsoluteFill>;
  return (
    <Texts.Provider value={ctx}>
      {HtmlInCanvas.isSupported() ? <HtmlAscii>{children}</HtmlAscii> : <CanvasAscii>{children}</CanvasAscii>}
      <AbsoluteFill ref={setLayer} style={{ overflow: "hidden", pointerEvents: "none" }} />
    </Texts.Provider>
  );
};

/** Text placed on the ASCII grid at cell (x, y), written as real characters into the .cast and drawn on the
 *  background color. Single-width characters only. Without ASCII it renders as plain text at the same place. */
export const AsciiText: React.FC<AsciiTextItem> = ({ x, y, text, color }) => {
  assertRgb("AsciiText color", color);
  const ctx = useContext(Texts);
  const { bg, colors } = useContext(Opts);
  const pal = palette(colors, bg), c = color ?? fgFor(bg), o = pal && quantize(pal, c[0], c[1], c[2]);
  const shown = pal ? [pal[o!], pal[o! + 1], pal[o! + 2]] : c;
  const id = useId();
  const [cols, rows] = useGrid();
  const { width: W, height: H } = useVideoConfig();
  useLayoutEffect(() => { ctx?.texts.set(id, { x, y, text, color }); });
  useLayoutEffect(() => () => { ctx?.texts.delete(id); }, [ctx, id]);
  const cw = W / cols, ch = H / rows;
  const el = (
    <div style={{ position: "absolute", left: Math.round(x) * cw, top: Math.round(y) * ch, height: ch, lineHeight: `${ch}px`, font: `bold ${ch * 0.85}px monospace`, whiteSpace: "pre", color: `rgb(${shown.join(",")})`, background: ctx ? `rgb(${bg.join(",")})` : undefined }}>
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
  const { bg, colors } = useContext(Opts);
  const draw = useRef<ReturnType<typeof createAsciiGl> | null>(null);
  // ponytail: a new grid rebuilds the GPU passes and leaves the old textures to the context; fine for occasional edits.
  useEffect(() => { draw.current = null; }, [cols, rows, bg, colors]);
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
    draw.current ??= createAsciiGl(gl, W, H, cols, rows, bg, palette(colors, bg));
    draw.current(() => gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, elementImage));
  }, [W, H, cols, rows, bg, colors]);
  return (
    <AbsoluteFill style={{ background: `rgb(${bg.join(",")})` }}>
      <HtmlInCanvas width={W} height={H} onPaint={onPaint}>{children}</HtmlInCanvas>
    </AbsoluteFill>
  );
};

const SETTLE = "remotion-ascii: waiting for a fresh paint";
// Handles HtmlInCanvas holds around its own paint, and ours. Any other pending handle means the scene has not drawn yet.
const PAINT_HANDLES = new Set(["onPaint", "waiting for HtmlInCanvas paint", "waiting for nested HtmlInCanvas paint", SETTLE]);
type DelayScope = { remotion_delayRenderHandles?: number[]; remotion_delayRenderTimeouts?: Record<number, { label: string | null }> };
// True while a delayRender other than the paint's own is pending. Reads Remotion internals, checked against remotion 4.0.550.
const sceneBusy = () => {
  const { remotion_delayRenderHandles: hs, remotion_delayRenderTimeouts: ts } = window as unknown as DelayScope;
  if (!Array.isArray(hs) || !ts) throw new Error("remotion-ascii: window.remotion_delayRenderHandles is missing, so this Remotion version is not supported.");
  return hs.some((h) => !PAINT_HANDLES.has(ts[h]?.label ?? ""));
};

const RenderAscii: React.FC<Props> = ({ children }) => {
  const texts = useContext(Texts)!.texts;
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const [cols, rows] = useGrid();
  const { bg, colors } = useContext(Opts);
  const [line, setLine] = useState<{ frame: number; text: string } | null>(null);
  const [repaint, setRepaint] = useState(0);
  const committed = useRef<(() => void) | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  // Resolve onPaint only after the <Artifact> for this frame is in the tree, so the render captures it.
  useEffect(() => { committed.current?.(); committed.current = null; }, [line]);
  // A paint can capture the scene before it has drawn the new frame: <ThreeCanvas> draws in an effect, and textures or
  // fonts load later. Hold the frame until a paint that started with no other delayRender pending has committed its line.
  const hold = useRef({ frame: -1, release: () => {}, retry: () => {} });
  useLayoutEffect(() => {
    const handle = delayRender(SETTLE);
    let done = false, raf = 0;
    const release = () => { if (!done) { done = true; cancelAnimationFrame(raf); continueRender(handle); } };
    // After a stale paint, wait until the scene's own delayRenders clear, then ask for a fresh paint.
    const poll = () => { raf = 0; if (done) return; if (sceneBusy()) raf = requestAnimationFrame(poll); else setRepaint((r) => r + 1); };
    hold.current = { frame, release, retry: () => { if (!done && !raf) raf = requestAnimationFrame(poll); } };
    return release;
  }, [frame]);

  // A new onPaint makes HtmlInCanvas paint again, so `repaint` is a dependency.
  const onPaint: HtmlInCanvasOnPaint = useCallback(async ({ canvas, elementImage }) => {
    const n = frameRef.current;
    const fresh = !sceneBusy();
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.reset();
    ctx.drawElementImage(elementImage, 0, 0);
    const px = ctx.getImageData(0, 0, W, H).data;
    // CLI render: convert synchronously and record the .cast frame.
    const out = convert(px, W, H, cols, rows, texts.values(), { bg, colors });
    drawGlyphs(ctx, out, W, H, cols, rows, bg);
    // No newline after the last row: a terminal exactly as tall as the grid would scroll by one line per frame.
    const s = (n === 0 ? "\x1b[2J\x1b[H" : "\x1b[H") + out.ansi.replace(/\r\n$/, "");
    const header = n === 0 ? castHeader(cols, rows, { bg, colors }) + "\n" : "";
    return new Promise<void>((resolve) => {
      committed.current = () => { resolve(); const h = hold.current; if (h.frame === n) (fresh ? h.release : h.retry)(); };
      setLine({ frame: n, text: header + JSON.stringify([+(n / fps).toFixed(6), "o", s]) + "\n" });
    });
  }, [W, H, cols, rows, bg, colors, fps, texts, repaint]);

  return (
    <AbsoluteFill style={{ background: `rgb(${bg.join(",")})` }}>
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
  const { bg, colors } = useContext(Opts);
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
      ctx.fillStyle = `rgb(${bg.join(",")})`;
      ctx.fillRect(0, 0, W, H);
      // Studio scales the composition with CSS; map each canvas back to composition pixels.
      const k = W / box.width;
      for (const c of sources) {
        const r = c.getBoundingClientRect();
        ctx.drawImage(c, (r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k);
      }
      drawGlyphs(ctx, convert(ctx.getImageData(0, 0, W, H).data, W, H, cols, rows, undefined, { bg, colors }), W, H, cols, rows, bg);
    };
    return () => { cancelAnimationFrame(id); continueRender(handle); };
  }, [frame, W, H, cols, rows, bg, colors]);

  return (
    <AbsoluteFill style={{ background: `rgb(${bg.join(",")})` }}>
      <AbsoluteFill ref={scene}>{children}</AbsoluteFill>
      <canvas ref={out} width={W} height={H} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: hasCanvas ? "block" : "none" }} />
    </AbsoluteFill>
  );
};
