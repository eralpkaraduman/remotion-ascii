import { ThreeCanvas } from "@remotion/three";
import { Composition, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ascii, asciiSchema } from "remotion-ascii";

// CLI intro: a dim spinning sphere. A band of light sweeps diagonally across it and leaves it lit.
// 640x384 is 80x24 terminal cells of 8x16 px. Small compositions preview faster: capture cost follows pixel count.
const SWEEP = 24; // frames for the band to cross
const HOLD = 12;

export const IntroComposition = () => (
  <Composition id="Intro" component={ascii(Intro)} schema={asciiSchema} defaultProps={{
    ascii: true,
    asciiColumns: 80,
  }} durationInFrames={SWEEP + HOLD} fps={30} width={640} height={384} />
);

const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const p = Math.min(1, f / SWEEP);
  // The light travels from top left to bottom right, in front of the sphere.
  const lx = interpolate(p, [0, 1], [-7, 7]);
  const ly = interpolate(p, [0, 1], [3.5, -3.5]);
  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: [0, 0, 8], fov: 45 }}
      style={{ background: "#000" }}
    >
      {/* The unlit sphere sits at low light; the sweep raises it to full. */}
      <ambientLight intensity={interpolate(p, [0, 1], [0.08, 0.5])} />
      <directionalLight position={[2, 3, 5]} intensity={interpolate(p, [0, 1], [0.1, 1.6])} />
      <pointLight position={[lx, ly, 4]} intensity={p < 1 ? 80 : 0} distance={8} decay={2} />
      {/* Low-poly faces make the spin visible in ASCII. */}
      <mesh rotation={[0.35, f * 0.12, 0.2]}>
        <sphereGeometry args={[2.6, 14, 10]} />
        <meshStandardMaterial color="#4ade80" roughness={0.4} flatShading />
      </mesh>
    </ThreeCanvas>
  );
};
