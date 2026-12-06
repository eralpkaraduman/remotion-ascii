// Installed by the remotion-ascii skill. Registers two helper compositions:
//   AsciiVideo  draws an asciicast v2 file as video, each glyph in its exact grid cell
//   GlyphAtlas  maintainer-only, draws GLYPHS so ascii/build-atlas.mjs can rebuild ascii/atlas.png
import { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, CalculateMetadataFunction, Composition, Still, useCurrentFrame, useVideoConfig } from "remotion";
import glyphs from "./glyphs.json";

type Cell = [string, string]; // [glyph, css color]
type Props = { cast: string; frames: Cell[][][] };

// Each output event redraws the whole screen: "\x1b[H" then rows split by "\r\n".
const parse = (cast: string): { fps: number; frames: Cell[][][] } => {
  if (!cast.trim()) return { fps: 30, frames: [] }; // no file passed (e.g. listing compositions)
  const [, ...events] = cast.trim().split("\n").map((l) => JSON.parse(l));
  const fps = events.length > 1 ? Math.round(1 / (events[1][0] - events[0][0])) : 30;
  const frames = events.map(([, , data]: [number, string, string]) =>
    data
      .replace(/\x1b\[2J|\x1b\[H/g, "")
      .split("\r\n")
      .filter(Boolean)
      .map((line) => {
        const row: Cell[] = [];
        let color = "#fff";
        for (const [, esc, ch] of line.matchAll(/(\x1b\[[0-9;]*m)|([^\x1b])/g) as unknown as [string, string?, string?][]) {
          const rgb = esc?.match(/38;2;(\d+);(\d+);(\d+)/);
          if (rgb) color = `rgb(${rgb[1]},${rgb[2]},${rgb[3]})`;
          if (ch) row.push([ch, color]);
        }
        return row;
      }),
  );
  return { fps, frames };
};

const calculateMetadata: CalculateMetadataFunction<Props> = ({ props }) => {
  const { fps, frames } = parse(props.cast);
  return { fps, durationInFrames: Math.max(1, frames.length), props: { cast: "", frames } };
};

const AsciiFrame: React.FC<Props> = ({ frames }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const rows = frames[useCurrentFrame()] ?? [];
  const { width, height } = useVideoConfig();
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    if (!rows.length) return;
    const cw = width / rows[0].length, ch = height / rows.length;
    ctx.font = `bold ${ch * 0.85}px monospace`; // system monospace; no font is bundled
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    rows.forEach((row, y) =>
      row.forEach(([g, c], x) => {
        if (g === " ") return;
        ctx.fillStyle = c;
        ctx.fillText(g, (x + 0.5) * cw, (y + 0.5) * ch);
      }),
    );
  }, [rows, width, height]);
  return <canvas ref={ref} width={width} height={height} />;
};

const [CW, CH] = glyphs.cell;
const GlyphAtlas: React.FC = () => (
  <AbsoluteFill style={{ background: "black", flexDirection: "row" }}>
    {[...glyphs.glyphs].map((g, i) => (
      <div key={i} style={{ width: CW, height: CH, color: "white", font: `${Math.round(CH * 0.83)}px/${CH}px ${glyphs.font}`, textAlign: "center" }}>
        {g}
      </div>
    ))}
  </AbsoluteFill>
);

export const AsciiCompositions: React.FC = () => (
  <>
    <Composition
      id="AsciiVideo"
      component={AsciiFrame}
      fps={30}
      width={1080}
      height={1080}
      durationInFrames={1}
      defaultProps={{ cast: "", frames: [] }}
      calculateMetadata={calculateMetadata}
    />
    <Still id="GlyphAtlas" component={GlyphAtlas} width={[...glyphs.glyphs].length * CW} height={CH} />
  </>
);
