import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, Composition, useCurrentFrame, useVideoConfig } from "remotion";
import { ascii, asciiSchema } from "remotion-ascii";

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
