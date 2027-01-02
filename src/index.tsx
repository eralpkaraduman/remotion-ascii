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
// <canvas> and <svg> elements are read instead, and HTML around them is not converted. WebGL scenes must keep their image for
// this, e.g. <ThreeCanvas gl={{ preserveDrawingBuffer: true }}>. A scene without either is shown unchanged.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AbsoluteFill, Artifact, continueRender, delayRender, getInputProps, getRemotionEnvironment, HtmlInCanvas, HtmlInCanvasOnPaint, useCurrentFrame, useVideoConfig } from "remotion";
import { z } from "zod";

import { type AsciiColors, type AsciiTextItem, blend, castHeader, cellAt, convert, Converted, fgFor, GLYPHS, palette, parseRgb, quantize } from "./convert.js";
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
  /** Grid width in cells. */
  columns: number;
  /** Grid height in cells. */
  rows: number;
  /** Cell width in composition pixels. A cell is about twice as tall as wide. */
  cellWidth: number;
  /** Cell height in composition pixels. */
  cellHeight: number;
};

/** Reads the background, color mode and grid in use, after CLI overrides, so a scene can pick colors that suit
 *  them and lay out text by cell.
 *  Scenes are never inverted automatically. Call it inside a component wrapped with {@link ascii}; elsewhere it returns the defaults.
 *  @returns The current options. */
export const useAsciiOptions = (): AsciiOptions => {
  const { bg, colors } = useContext(Opts);
  const [columns, rows] = useGrid();
  const { width: W, height: H } = useVideoConfig();
  return { background: bg, colors, columns, rows, cellWidth: W / columns, cellHeight: H / rows };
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

// <AsciiText> registers its text here (for the .cast) and portals its visible DOM into `layer`, above the ASCII canvas.
// Without x and y, `el` is a hidden copy in the scene, measured at each paint; `origin` is the scene's top element.
// `el` sits in the scene for every AsciiText, so stacking follows document order; only CSS-placed ones are measured.
type TextEntry = { item: AsciiTextItem; el: HTMLElement | null; measured: boolean; overlay: HTMLElement | null };
type TextCtx = { layer: HTMLElement | null; texts: Map<string, TextEntry>; origin: React.RefObject<HTMLDivElement | null> };
const Texts = createContext<TextCtx | null>(null);

const Ascii: React.FC<Props & { enabled: boolean }> = ({ children, enabled }) => {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const texts = useRef(new Map<string, TextEntry>()).current;
  const origin = useRef<HTMLDivElement>(null);
  const ctx = useMemo(() => ({ layer, texts, origin }), [layer, texts]);
  const { bg } = useContext(Opts);
  if (!enabled) return <>{children}</>;
  // The scene sits on the background, so a transparent scene matches it.
  children = <AbsoluteFill ref={origin} showInTimeline={false} style={{ background: `rgb(${bg.join(",")})` }}>{children}</AbsoluteFill>;
  return (
    <Texts.Provider value={ctx}>
      {HtmlInCanvas.isSupported() ? <HtmlAscii>{children}</HtmlAscii> : <CanvasAscii>{children}</CanvasAscii>}
      <AbsoluteFill ref={setLayer} showInTimeline={false} style={{ overflow: "hidden", pointerEvents: "none" }} />
    </Texts.Provider>
  );
};

const shownColor = (c: Rgb, bg: Rgb, colors: AsciiColors): Rgb => {
  const pal = palette(colors, bg), o = pal && quantize(pal, c[0], c[1], c[2]);
  return pal ? [pal[o!], pal[o! + 1], pal[o! + 2]] : c;
};

// Reads each measured <AsciiText>'s cell, color and opacity, and moves its overlay there. Returns the items for convert().
const placeTexts = ({ texts, origin }: TextCtx, W: number, H: number, cols: number, rows: number, bg: Rgb, colors: AsciiColors) => {
  const items: AsciiTextItem[] = [];
  const o = origin.current, box = o?.getBoundingClientRect();
  // Studio scales the composition with CSS; k maps screen pixels back to composition pixels.
  const k = box ? W / box.width : 1, cw = W / cols, ch = H / rows;
  // Later items win in convert(), and they follow document order, so a frame never depends on which element mounted first.
  const order = [...texts.values()].filter((e) => e.el).sort((a, b) => (a.el!.compareDocumentPosition(b.el!) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  for (const [i, e] of order.entries()) {
    const el = e.el!;
    let item: AsciiTextItem | null = e.measured ? null : e.item;
    if (!e.measured) items.push(e.item);
    else if (o && box && el.getClientRects().length && getComputedStyle(el.firstElementChild!).visibility !== "hidden") {
      // The glyph box, not the outer span: a stretched or padded outer box keeps its text where CSS would put it.
      const r = el.firstElementChild!.getBoundingClientRect();
      const lines = e.item.text.split("\n");
      const [x, y] = cellAt(((r.left + r.width / 2 - box.left) * k) / cw, ((r.top + r.height / 2 - box.top) * k) / ch, Math.max(...lines.map((l) => [...l].length)), lines.length);
      const [c, alpha] = parseRgb(getComputedStyle(el).color);
      let a = alpha;
      for (let n: Element | null = el; n && n !== o; n = n.parentElement) a *= +getComputedStyle(n).opacity;
      // Fully transparent text covers nothing; partly transparent text still covers its cells.
      if (a > 0) { item = { ...e.item, x, y, color: blend(c, bg, a) }; items.push(item); }
    }
    const ov = e.overlay;
    if (!ov) continue;
    ov.style.zIndex = `${i + 1}`;
    if (!e.measured) continue;
    ov.style.display = item ? "" : "none";
    if (item) Object.assign(ov.style, { left: `${item.x * cw}px`, top: `${item.y * ch}px`, color: `rgb(${shownColor(item.color!, bg, colors).join(",")})` });
  }
  return items;
};

/** A CSS color string that {@link AsciiText} accepts: rgb() only. Hex, named and hsl() colors from CSS classes
 *  or parents also work at runtime, because browsers report them as rgb(). */
export type RgbString = `rgb(${number}, ${number}, ${number})` | `rgb(${number} ${number} ${number})`;

/** Props of {@link AsciiText}. Give both `x` and `y` to place it at a cell, or neither to place it with CSS.
 *  Giving only one throws a TypeError. */
export type AsciiTextProps = {
  /** The characters to write. Single-width characters only. Each "\n" starts a new row at the same column, so one
   *  element can hold several lines. Spaces cover the scene behind them. */
  text: string;
  /** Text color as [r, g, b], each 0 to 255. Any other form throws a TypeError. It beats a color inherited from a
   *  parent, and `style.color` beats it, as in CSS. */
  color?: [number, number, number];
  /** Column of the first character, counted from 0 at the left. Rounded to a whole cell. */
  x?: number;
  /** Row, counted from 0 at the top. Rounded to a whole cell. */
  y?: number;
  /** CSS for the text, used only without x and y. With x and y, `style`, `className` and parent CSS are ignored. Position, layout, color, opacity and visibility apply, including
   *  a parent's. Size, rotation and skew do not: each character stays one cell. */
  style?: Omit<React.CSSProperties, "color"> & {
    /** Text color. Only rgb() strings type-check. */
    color?: RgbString;
  };
  /** CSS class names, applied like `style`. */
  className?: string;
};

/** Text written as real characters into the .cast, drawn on the background color. Without ASCII it renders as plain text.
 *
 *  With `x` and `y`, it sits at that cell. Its color defaults to white on dark backgrounds and black on light ones.
 *
 *  Without them, it is an inline element in the scene, and CSS places it. It snaps to the grid, centred on its CSS centre, in the row that holds that centre.
 *  Its color follows CSS, so with no color set anywhere it is black. Opacity fades it toward the background.
 *  Characters outside the frame are dropped. CSS colors must be rgb(): oklch(), lab() and color() throw a TypeError. */
export const AsciiText: React.FC<AsciiTextProps> = ({ x, y, text, color, style, className }) => {
  assertRgb("AsciiText color", color);
  if ((x === undefined) !== (y === undefined)) throw new TypeError("AsciiText needs both x and y, or neither");
  const ctx = useContext(Texts);
  const { bg, colors } = useContext(Opts);
  const id = useId();
  const [cols, rows] = useGrid();
  const { width: W, height: H } = useVideoConfig();
  const flow = x === undefined;
  const measure = useRef<HTMLSpanElement>(null), overlay = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { ctx?.texts.set(id, { item: flow ? { x: 0, y: 0, text } : { x: x!, y: y!, text, color }, el: measure.current, measured: flow, overlay: overlay.current }); });
  useLayoutEffect(() => () => { ctx?.texts.delete(id); }, [ctx, id]);
  // Hidden until the first paint measures it.
  useLayoutEffect(() => { if (flow && overlay.current) overlay.current.style.display = "none"; }, [flow, ctx?.layer]);
  const cw = W / cols, ch = H / rows;
  // Each glyph is clipped to its cell, as in the .cast: wide glyphs like █ would bleed into neighbours or past the frame edge.
  const cell = { display: "inline-block", position: "relative", width: cw, height: ch, overflow: "hidden", verticalAlign: "top", textAlign: "center" } as const;
  const font = { display: "inline-flex", flexDirection: "column", lineHeight: `${ch}px`, font: `bold ${ch * 0.85}px monospace`, whiteSpace: "pre" } as const;
  // A full block fills its whole cell; the font draws it shorter than the cell, which leaves stripes between rows.
  const back = ctx ? `rgb(${bg.join(",")})` : undefined;
  const glyphs = text.split("\n").map((line, r) => (
    <span key={r} style={{ display: "flex", height: ch }}>
      {[...line].map((c, i) => (c === "█" ? <span key={i} style={{ ...cell, background: "currentColor" }} /> : (
        <span key={i} style={{ ...cell, background: back }}>{BOX[c] ? boxArms(BOX[c], cw, ch) : LINE_ART.test(c) ? <span style={stretch}>{c}</span> : c}</span>
      )))}
    </span>
  ));
  const shown = shownColor(color ?? fgFor(bg), bg, colors);
  const visible = (
    <div ref={overlay} style={{ position: "absolute", ...font, ...(flow ? {} : { left: Math.round(x!) * cw, top: Math.round(y!) * ch, color: `rgb(${shown.join(",")})` }) }}>
      {glyphs}
    </div>
  );
  if (flow) {
    // In the scene: the user's CSS on the outer span, glyphs at one cell each. In ASCII the glyphs are invisible
    // (opacity 0, so a parent's visibility still shows in their computed style) and the overlay draws them.
    // inline-flex: exactly one row tall, with no line box around it, and a transform on it works.
    const copy = (
      <span ref={measure} className={className} style={{ display: "inline-flex", verticalAlign: "top", color: color && `rgb(${color.join(",")})`, ...style }}>
        <span style={{ ...font, opacity: ctx ? 0 : undefined }}>{glyphs}</span>
      </span>
    );
    return <>{copy}{ctx?.layer && createPortal(visible, ctx.layer)}</>;
  }
  // An empty marker in the scene gives x/y text its place in the stacking order.
  return ctx ? <><span ref={measure} hidden />{ctx.layer && createPortal(visible, ctx.layer)}</> : visible;
};

// Light box-drawing glyphs are drawn as lines from the cell centre to its edges, so they join across cells whatever
// the font. Arms: U(p), D(own), L(eft), R(ight); "r" rounds the corner.
const BOX: Record<string, string> = {
  "─": "LR", "│": "UD", "┌": "RD", "┐": "LD", "└": "UR", "┘": "UL", "├": "UDR", "┤": "UDL", "┬": "LRD", "┴": "LRU", "┼": "UDLR",
  "╭": "RDr", "╮": "LDr", "╰": "URr", "╯": "ULr", "⎿": "UR",
};
const boxArms = (arms: string, cw: number, ch: number) => {
  const t = Math.max(1, Math.round(cw * 0.12)), mx = cw / 2 - t / 2, my = ch / 2 - t / 2;
  const line = (k: string, st: React.CSSProperties) => <span key={k} style={{ position: "absolute", background: "currentColor", ...st }} />;
  if (arms.endsWith("r")) {
    const right = arms.includes("R"), down = arms.includes("D"), b = `${t}px solid currentColor`;
    return <span style={{ position: "absolute", boxSizing: "border-box", left: right ? mx : 0, top: down ? my : 0, width: cw / 2 + t / 2, height: ch / 2 + t / 2,
      [down ? "borderTop" : "borderBottom"]: b, [right ? "borderLeft" : "borderRight"]: b, [`border${down ? "Top" : "Bottom"}${right ? "Left" : "Right"}Radius`]: cw / 2 }} />;
  }
  return [...arms].map((a) => line(a, a === "U" || a === "D" ? { left: mx, width: t, top: a === "U" ? 0 : my, height: ch / 2 + t / 2 } : { top: my, height: t, left: a === "L" ? 0 : mx, width: cw / 2 + t / 2 }));
};
// Other box-drawing and block glyphs are drawn a little larger than their cell and clipped to it, so they meet.
const LINE_ART = /[\u2500-\u259f]/;
const stretch = { display: "inline-block", transform: "scale(1.2, 1.3)" } as const;

/** Line style of {@link AsciiBox}: "round" (╭─╮), "square" (┌─┐) or "double" (╔═╗). */
export type AsciiBorder = "round" | "square" | "double";
const BORDERS: Record<AsciiBorder, string> = { round: "╭╮╰╯─│", square: "┌┐└┘─│", double: "╔╗╚╝═║" };

/** Props of {@link AsciiBox}. */
export type AsciiBoxProps = {
  /** Width in cells, including the border. At least 2. */
  cols: number;
  /** Height in rows, including the border. At least 2. */
  rows: number;
  /** Line style. Default "round". */
  border?: AsciiBorder;
  /** Border color as [r, g, b], each 0 to 255. Without it the color follows CSS, as for {@link AsciiText}. */
  color?: [number, number, number];
  /** Column of the top-left corner. Give both `x` and `y` to place the box at a cell, or neither to place it with CSS. */
  x?: number;
  /** Row of the top-left corner. */
  y?: number;
  /** CSS for the box when placed without x and y. It is a block `cols` cells wide and `rows` rows tall. */
  style?: Omit<React.CSSProperties, "color"> & {
    /** Border color. Only rgb() strings type-check. */
    color?: RgbString;
  };
  /** CSS class names, applied like `style`. */
  className?: string;
  /** Cover the inside with the background color, so busy scenery behind does not show through. Default false. */
  fill?: boolean;
  /** Content inside the border, laid out with CSS in the inner area. With x and y, a parent with a CSS transform
   *  moves the content but not the border, so do not place such a box inside one. */
  children?: React.ReactNode;
};

/** A rectangle drawn with box-drawing characters, written exactly into the .cast. Its inside stays transparent, so the
 *  scene and any children show through, unless `fill` covers it. Use it for frames, panels and terminal windows around {@link AsciiText}. */
export const AsciiBox: React.FC<AsciiBoxProps> = ({ cols, rows, border = "round", color, x, y, style, className, fill, children }) => {
  if (!(cols >= 2 && rows >= 2)) throw new TypeError(`AsciiBox needs cols and rows of at least 2, got ${cols}x${rows}`);
  const [tl, tr, bl, br, h, v] = BORDERS[border];
  const top = tl + h.repeat(cols - 2) + tr, bottom = bl + h.repeat(cols - 2) + br, side = Array(rows - 2).fill(v).join("\n");
  // Spaces cover what is behind them, so a block of spaces is the fill.
  const inside = fill && cols > 2 && side ? Array(rows - 2).fill(" ".repeat(cols - 2)).join("\n") : "";
  const { bg } = useContext(Opts);
  const [gc, gr] = useGrid();
  const { width: W, height: H } = useVideoConfig();
  const cw = W / gc, ch = H / gr;
  if (x !== undefined && y !== undefined) {
    return (
      <>
        {inside && <AsciiText x={x + 1} y={y + 1} text={inside} />}
        <AsciiText x={x} y={y} text={top} color={color} />
        {side && <AsciiText x={x} y={y + 1} text={side} color={color} />}
        {side && <AsciiText x={x + cols - 1} y={y + 1} text={side} color={color} />}
        <AsciiText x={x} y={y + rows - 1} text={bottom} color={color} />
        {/* Fixed, not absolute, so a positioned parent does not move the children away from the border. */}
        {children && (
          <div style={{ position: "fixed", left: (Math.round(x) + 1) * cw, top: (Math.round(y) + 1) * ch, width: (cols - 2) * cw, height: (rows - 2) * ch, color: `rgb(${(color ?? fgFor(bg)).join(",")})` }}>{children}</div>
        )}
      </>
    );
  }
  const edge = (st: React.CSSProperties) => ({ position: "absolute", ...st }) as AsciiTextProps["style"];
  return (
    <div className={className} style={{ position: "relative", display: "inline-block", width: cols * cw, height: rows * ch, color: color && `rgb(${color.join(",")})`, ...style }}>
      {inside && <AsciiText text={inside} style={edge({ left: cw, top: ch })} />}
      <AsciiText text={top} style={edge({ left: 0, top: 0 })} />
      {side && <AsciiText text={side} style={edge({ left: 0, top: ch })} />}
      {side && <AsciiText text={side} style={edge({ right: 0, top: ch })} />}
      <AsciiText text={bottom} style={edge({ left: 0, bottom: 0 })} />
      <div style={{ position: "absolute", inset: `${ch}px ${cw}px` }}>{children}</div>
    </div>
  );
};

const HtmlAscii: React.FC<Props> = ({ children }) =>
  getRemotionEnvironment().isRendering ? <RenderAscii>{children}</RenderAscii> : <PreviewAscii>{children}</PreviewAscii>;

// Preview: the GPU converts and draws (gl.ts), so pixels never come back to the CPU.
// Renders always use the CPU path below, which writes the .cast.
const PreviewAscii: React.FC<Props> = ({ children }) => {
  const texts = useContext(Texts)!;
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
    placeTexts(texts, W, H, cols, rows, bg, colors);
    // Every Chrome with HTML-in-canvas has WebGL2, in software (SwiftShader) when there is no GPU.
    const gl = canvas.getContext("webgl2", { antialias: false, depth: false })!;
    draw.current ??= createAsciiGl(gl, W, H, cols, rows, bg, palette(colors, bg));
    draw.current(() => gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, elementImage));
  }, [W, H, cols, rows, bg, colors, texts]);
  return (
    <AbsoluteFill showInTimeline={false} style={{ background: `rgb(${bg.join(",")})` }}>
      <HtmlInCanvas width={W} height={H} onPaint={onPaint} showInTimeline={false}>{children}</HtmlInCanvas>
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
  const texts = useContext(Texts)!;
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
    const out = convert(px, W, H, cols, rows, placeTexts(texts, W, H, cols, rows, bg, colors), { bg, colors });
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
    <AbsoluteFill showInTimeline={false} style={{ background: `rgb(${bg.join(",")})` }}>
      <HtmlInCanvas width={W} height={H} onPaint={onPaint} showInTimeline={false}>
        {children}
      </HtmlInCanvas>
      {line?.frame === frame && <Artifact filename={`ascii-cast/${String(frame).padStart(6, "0")}.txt`} content={line.text} />}
    </AbsoluteFill>
  );
};

// An <svg> as an image the canvas can draw, sized to where it sits. Only what is inside the <svg> carries over:
// its own attributes and inline styles, not CSS classes or styles set on the elements around it.
const svgImage = async (el: SVGSVGElement, width: number, height: number) => {
  const copy = el.cloneNode(true) as SVGSVGElement;
  if (!copy.hasAttribute("viewBox")) {
    const style = getComputedStyle(el);
    copy.setAttribute("viewBox", `0 0 ${parseFloat(style.width) || width} ${parseFloat(style.height) || height}`);
  }
  // Position, scale and opacity are applied when compositing. Keep inline paint styles like fill and color.
  for (const prop of ["position", "inset", "left", "right", "top", "bottom", "margin", "transform", "opacity"]) copy.style.removeProperty(prop);
  copy.removeAttribute("opacity");
  copy.style.setProperty("width", `${width}px`, "important");
  copy.style.setProperty("height", `${height}px`, "important");
  copy.setAttribute("width", `${width}`);
  copy.setAttribute("height", `${height}`);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await img.decode();
  return img;
};

type PreviewSource = { image: HTMLCanvasElement | HTMLImageElement | null; rect: readonly [number, number, number, number]; alpha: number };
type PreviewGroup = { children: PreviewLayer[]; alpha: number };
type PreviewLayer = PreviewSource | PreviewGroup;

// A wrapper fades its composited children, not each child independently. Reuse one transparent buffer per depth.
const drawPreview = (ctx: CanvasRenderingContext2D, layers: PreviewLayer[], buffers: CanvasRenderingContext2D[]) => {
  const draw = (target: CanvasRenderingContext2D, layer: PreviewLayer, opacity: number, depth: number) => {
    const alpha = opacity * layer.alpha;
    if (!alpha) return;
    if ("image" in layer) {
      if (!layer.image) return;
      target.globalAlpha = alpha;
      target.drawImage(layer.image, ...layer.rect);
      return;
    }
    if (!layer.children.length) return;
    if (layer.children.length === 1) {
      draw(target, layer.children[0], alpha, depth);
      return;
    }
    if (!buffers[depth]) {
      const canvas = document.createElement("canvas");
      canvas.width = ctx.canvas.width;
      canvas.height = ctx.canvas.height;
      buffers[depth] = canvas.getContext("2d")!;
    }
    const buffer = buffers[depth];
    buffer.reset();
    for (const child of layer.children) draw(buffer, child, 1, depth + 1);
    target.globalAlpha = alpha;
    target.drawImage(buffer.canvas, 0, 0);
  };
  for (const layer of layers) draw(ctx, layer, 1, 0);
  ctx.globalAlpha = 1;
};

// Preview in browsers without HTML-in-canvas: convert the pixels of the scene's own canvases and SVGs.
const CanvasAscii: React.FC<Props> = ({ children }) => {
  const texts = useContext(Texts)!;
  const frame = useCurrentFrame();
  const { width: W, height: H } = useVideoConfig();
  const [cols, rows] = useGrid();
  const { bg, colors } = useContext(Opts);
  const scene = useRef<HTMLDivElement>(null);
  const out = useRef<HTMLCanvasElement>(null);
  const [hasSources, setHasSources] = useState(true);
  const requestPaint = useRef<(() => void) | null>(null);

  useEffect(() => {
    let disposed = false;
    let requested = false;
    let handle: number | null = null;
    let id = 0;
    const buffers: CanvasRenderingContext2D[] = [];
    const paint = async () => {
      const root = scene.current;
      if (!root || !out.current) return;
      placeTexts(texts, W, H, cols, rows, bg, colors);
      const box = root.getBoundingClientRect();
      // Canvases and outermost SVGs, in document order, so later ones cover earlier ones.
      const sources = [...root.querySelectorAll<HTMLCanvasElement | SVGSVGElement>("canvas, svg")].filter((el) => !el.parentElement!.closest("svg"));
      setHasSources(sources.length > 0);
      if (!box.width || !sources.length) return;
      // Studio scales the composition with CSS; map each source back to composition pixels.
      const k = W / box.width;
      const hasSvg = sources.some((el) => el instanceof SVGSVGElement);
      const pending: Promise<void>[] = [];
      const tree: PreviewGroup = { alpha: 1, children: [] };
      const groups = new Map<Element, PreviewGroup>([[root, tree]]);
      const groupFor = (el: Element): PreviewGroup => {
        const seen = groups.get(el);
        if (seen) return seen;
        const parent = groupFor(el.parentElement!);
        const alpha = Number(getComputedStyle(el).opacity);
        const group: PreviewGroup = alpha === 1 || parent.alpha === 0 ? parent : { alpha, children: [] };
        if (group !== parent) parent.children.push(group);
        groups.set(el, group);
        return group;
      };
      for (const el of sources) {
        const r = el.getBoundingClientRect();
        const alpha = Number(getComputedStyle(el).opacity);
        if (!r.width || !r.height || !alpha) continue;
        const group = groupFor(el.parentElement!);
        if (!group.alpha) continue;
        const rect = [(r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k] as const;
        const layer: PreviewSource = { image: null, rect, alpha };
        group.children.push(layer);
        if (el instanceof SVGSVGElement) {
          pending.push(svgImage(el, rect[2], rect[3]).then((image) => { layer.image = image; }, () => {}));
        } else if (el.width && el.height) {
          if (!hasSvg) {
            layer.image = el;
            continue;
          }
          // Copy live canvases before awaiting SVGs. They may repaint or lose a WebGL buffer during decoding.
          const image = document.createElement("canvas");
          image.width = el.width;
          image.height = el.height;
          image.getContext("2d")!.drawImage(el, 0, 0);
          layer.image = image;
        }
      }
      if (pending.length) await Promise.all(pending);
      if (disposed || !out.current) return;
      const ctx = out.current.getContext("2d", { willReadFrequently: true })!;
      ctx.reset();
      ctx.fillStyle = `rgb(${bg.join(",")})`;
      ctx.fillRect(0, 0, W, H);
      drawPreview(ctx, tree.children, buffers);
      drawGlyphs(ctx, convert(ctx.getImageData(0, 0, W, H).data, W, H, cols, rows, undefined, { bg, colors }), W, H, cols, rows, bg);
    };
    const release = () => {
      if (handle === null) return;
      continueRender(handle);
      handle = null;
    };
    const schedule = () => {
      requested = true;
      // Let the current capture finish. If Studio advances meanwhile, capture only the newest frame next.
      if (handle !== null) return;
      handle = delayRender("remotion-ascii canvas fallback");
      // Wait two animation frames before reading the scene's canvases.
      id = requestAnimationFrame(() => (id = requestAnimationFrame(async () => {
        requested = false;
        try {
          await paint();
        } finally {
          release();
          if (!disposed && requested) schedule();
        }
      })));
    };
    requestPaint.current = schedule;
    schedule();
    return () => {
      disposed = true;
      requestPaint.current = null;
      cancelAnimationFrame(id);
      release();
    };
  }, [W, H, cols, rows, bg, colors, texts]);
  useEffect(() => requestPaint.current?.(), [frame]);

  return (
    <AbsoluteFill showInTimeline={false} style={{ background: `rgb(${bg.join(",")})` }}>
      <AbsoluteFill ref={scene} showInTimeline={false}>{children}</AbsoluteFill>
      <canvas ref={out} width={W} height={H} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: hasSources ? "block" : "none" }} />
    </AbsoluteFill>
  );
};
