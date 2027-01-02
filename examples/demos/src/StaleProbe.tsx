import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, Composition, useCurrentFrame, useVideoConfig } from "remotion";
import { ascii, AsciiBox, asciiSchema, AsciiText } from "remotion-ascii";

// Test scene for scripts/stale-check.mjs, not a demo. It draws the frame number as 8 bars, one per bit, with
// <ThreeCanvas>, which draws in an effect after React commits, like the Earth. A stale capture shows a wrong number.
const W = 512, H = 128, BITS = 8;

const Probe: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <ThreeCanvas width={width} height={height} orthographic camera={{ zoom: width / W, position: [0, 0, 10] }}>
        {Array.from({ length: BITS }, (_, i) => (f >> (BITS - 1 - i)) & 1 && (
          <mesh key={i} position={[-W / 2 + (i + 0.5) * (W / BITS), 0, 0]}>
            <planeGeometry args={[W / BITS - 8, H]} />
            <meshBasicMaterial color="#fff" />
          </mesh>
        ))}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};

export const StaleProbeComposition = () => (
  <Composition id="StaleProbe" component={ascii(Probe)} schema={asciiSchema} defaultProps={{ ascii: true, asciiColumns: 32, asciiColors: "none" }}
    durationInFrames={240} fps={30} width={W} height={H} />
);

// Boxes placed by x and y and by CSS must show their children. stale-check reads them from the .cast.
const Boxes: React.FC = () => (
  <AbsoluteFill>
    <AsciiBox x={0} y={0} cols={16} rows={3}><AsciiText text="AT-CELL" /></AsciiBox>
    <div style={{ position: "absolute", left: 160, top: 0 }}>
      <AsciiBox x={0} y={4} cols={16} rows={3} fill><AsciiText text="AT-FILL" /></AsciiBox>
    </div>
    <div style={{ position: "absolute", left: 0, top: 128 }}>
      <AsciiBox cols={16} rows={3} style={{ color: "rgb(255, 255, 255)" }}><AsciiText text="BY-CSS" /></AsciiBox>
    </div>
  </AbsoluteFill>
);
export const BoxProbeComposition = () => (
  <Composition id="BoxProbe" component={ascii(Boxes)} schema={asciiSchema} defaultProps={{ ascii: true }} width={256} height={192} fps={30} durationInFrames={1} />
);

// Layers for scripts/preview-check.mjs: SVG paint and layout, a canvas partly covered by SVG, and an empty gap.
const Svg: React.FC<{ fill: string; children?: React.ReactNode }> = ({ fill, children }) => (
  <svg width={160} height={96} viewBox="0 0 160 96" style={{ position: "absolute" }}>
    <rect width={160} height={96} fill={fill} />
    {children}
  </svg>
);
const paintCanvas = (color: string) => (el: HTMLCanvasElement | null) => {
  if (!el) return;
  const ctx = el.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, el.width, el.height);
};
const Layers: React.FC = () => {
  const marker = Math.floor(useCurrentFrame() / 6) % 2 === 0 ? "cyan" : "yellow";
  return (
    <AbsoluteFill>
      <Svg fill="url(#red)">
        <defs><linearGradient id="red"><stop offset="0" stopColor="rgb(255,0,0)" /><stop offset="1" stopColor="rgb(230,0,0)" /></linearGradient></defs>
      </Svg>
      <canvas width={80} height={96} style={{ position: "absolute", left: 200, top: 0 }} ref={paintCanvas(marker)} />
      <svg style={{ position: "absolute", left: 240, top: 0, width: "25%", height: 96, fill: "lime" }}>
        <rect width={80} height={96} />
      </svg>
      <div style={{ position: "absolute", left: 0, top: 96, opacity: 0.35 }}>
        <Svg fill="white" />
        <canvas width={80} height={96} style={{ position: "absolute", left: 80 }} ref={paintCanvas("red")} />
        <div style={{ position: "absolute", left: 80, top: 0 }}>
          <svg width={80} height={96}><rect width={80} height={96} fill="lime" /></svg>
        </div>
      </div>
      <div style={{ position: "absolute", left: 160, top: 96 }}>
        <Svg fill="white"><rect x={120} width={40} height={96} fill={marker} /></Svg>
      </div>
    </AbsoluteFill>
  );
};
export const SvgProbeComposition = () => (
  <Composition id="SvgProbe" component={ascii(Layers)} schema={asciiSchema} defaultProps={{ ascii: true }} width={320} height={192} fps={30} durationInFrames={180} />
);
