// remotion-ascii. Wrap a scene in <Ascii> to draw it as ASCII:
//   <Ascii><MyScene /></Ascii>
// Studio previews the ASCII live. A CLI render writes the ASCII video, plus one asciicast v2 line per
// frame as artifacts under out/<composition-id>/ascii-cast/, which the remotion-ascii CLI joins into a .cast.
// Glyphs are drawn in the system monospace font; no font is bundled.
import { useEffect, useRef, useState } from "react";
import { AbsoluteFill, Artifact, getInputProps, HtmlInCanvas, HtmlInCanvasOnPaint, useCurrentFrame, useVideoConfig } from "remotion";

import { convert, GLYPHS } from "./convert.js";

const FONT = (h: number) => `bold ${h * 0.85}px monospace`;

export const Ascii: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  // The render script passes the preset grid. Without it (Studio), cells are 8x16 px.
  const [cols, rows] = (getInputProps().asciiGrid as [number, number] | undefined) ?? [Math.floor(W / 8), Math.floor(H / 16)];
  const cw = W / cols, ch = H / rows;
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
    const px = ctx.getImageData(0, 0, W, H).data;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.font = FONT(ch);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    const { glyph, rgb, ansi } = convert(px, W, H, cols, rows);
    for (let i = 0; i < glyph.length; i++) {
      if (!glyph[i]) continue;
      ctx.fillStyle = `rgb(${rgb[i * 3]},${rgb[i * 3 + 1]},${rgb[i * 3 + 2]})`;
      ctx.fillText(GLYPHS[glyph[i]], ((i % cols) + 0.5) * cw, (Math.floor(i / cols) + 0.5) * ch);
    }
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
