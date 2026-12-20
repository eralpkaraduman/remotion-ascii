// remotion-ascii. Use <Ascii.Composition> in place of <Composition> to draw a scene as ASCII:
//   import * as Ascii from "remotion-ascii";
//   <Ascii.Composition id="Intro" component={Intro} defaultProps={{ ascii: true }} width={1280} height={768} fps={30} durationInFrames={36} />
// Studio previews the ASCII live. A CLI render writes the ASCII video, plus one asciicast v2 line per
// frame as artifacts under out/<composition-id>/ascii-cast/, which the remotion-ascii CLI joins into a .cast.
// Glyphs are drawn in the system monospace font; no font is bundled.
//
// Chrome: the scene is captured with HTML-in-canvas, so any HTML works. Other browsers (preview only): the scene's
// <canvas> elements are read instead, and HTML around them is not converted. WebGL scenes must keep their image for
// this, e.g. <ThreeCanvas gl={{ preserveDrawingBuffer: true }}>. A scene without a canvas is shown unchanged.
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, Artifact, Composition as RemotionComposition, CompositionProps, continueRender, delayRender, getInputProps, getRemotionEnvironment, HtmlInCanvas, HtmlInCanvasOnPaint, Internals, useCurrentFrame, useVideoConfig } from "remotion";

import { z } from "zod";

import { convert, Converted, GLYPHS } from "./convert.js";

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

// Preview only: convert() in a worker keeps the main thread free for Studio. One request per paint, answered in order.
let worker: Worker | null = null;
// Last preview glyphs. Redrawn while the worker runs, so the raw scene never shows on screen.
let last: Pick<Converted, "glyph" | "rgb"> | null = null;
const pending: ((r: Pick<Converted, "glyph" | "rgb">) => void)[] = [];
const convertInWorker = (px: Uint8ClampedArray, W: number, H: number, cols: number, rows: number) => {
  if (!worker) {
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => pending.shift()?.(e.data);
  }
  return new Promise<Pick<Converted, "glyph" | "rgb">>((resolve) => {
    pending.push(resolve);
    worker!.postMessage({ px, W, H, cols, rows }, [px.buffer]);
  });
};

const asciiSchema = z.object({ ascii: z.boolean() });

/**
 * A <Composition> drawn as ASCII. Studio shows an "ascii" checkbox in its props panel to turn the ASCII off.
 * Use it as <Ascii.Composition> (import * as Ascii from "remotion-ascii"), with defaultProps written inline,
 * so Studio can save prop changes. A schema you pass is extended with the checkbox.
 */
export const Composition = <S extends z.ZodObject>({ component: C, schema, defaultProps, ...rest }: Omit<CompositionProps<S, z.infer<S>>, "lazyComponent" | "component" | "schema" | "defaultProps"> & { component: React.ComponentType<z.infer<S>>; schema?: S; defaultProps: z.infer<S> & { ascii?: boolean } }) => (
  <RemotionComposition
    {...(rest as any)}
    schema={schema ? schema.extend(asciiSchema.shape) : asciiSchema}
    defaultProps={{ ascii: true, ...defaultProps }}
    component={({ ascii, ...props }: { ascii: boolean }) => <Ascii enabled={ascii}><C {...(props as any)} /></Ascii>}
  />
);

// Studio finds a composition's file from where its JSX was written, so it can save prop changes there.
// Remotion records that for its own <Composition>; this asks it to record ours too, passed on via ...rest.
// ponytail: Internals is not public API; if it goes away, Studio's "save default props" fails, nothing else.
Internals.addSequenceStackTraces(Composition);

const Ascii: React.FC<Props & { enabled: boolean }> = ({ children, enabled }) =>
  !enabled ? <>{children}</> : HtmlInCanvas.isSupported() ? <HtmlAscii>{children}</HtmlAscii> : <CanvasAscii>{children}</CanvasAscii>;

const HtmlAscii: React.FC<Props> = ({ children }) => {
  const recording = getRemotionEnvironment().isRendering;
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
    if (!recording) {
      if (last?.glyph.length === cols * rows) drawGlyphs(ctx, last, W, H, cols, rows);
      last = await convertInWorker(px, W, H, cols, rows);
      return drawGlyphs(ctx, last, W, H, cols, rows);
    }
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
