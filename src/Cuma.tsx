import { ThreeCanvas } from "@remotion/three";
import { useLoader } from "@react-three/fiber";
import { AbsoluteFill, Composition, random, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { Word } from "./Composition";
import { Ascii } from "remotion-ascii";
import { z } from "zod";

const schema = z.object({ ascii: z.boolean() });

const WORDS = ["HAYIRLI", "CUMALAR", "ÇİÇEXLERİM"];
const WORD_FRAMES = 40;
const HEARTS = 8;
const FLOWER_RADIUS = 2.4; // fits the height; shrinks on tall presets so it fits the width too

// Size is a default; npm run ascii overrides it per preset.
export const CumaComposition = () => (
  <Composition id="Cuma" schema={schema} component={({ ascii }: z.infer<typeof schema>) => <Ascii enabled={ascii}><Cuma /></Ascii>} defaultProps={{
    ascii: true,
  }} durationInFrames={WORDS.length * WORD_FRAMES} fps={30} width={960} height={960} />
);

const Cuma: React.FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const p = f / durationInFrames; // 0..1 over one loop; everything below repeats on it
  const spin = p * Math.PI * 2;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ position: [0, 0, 6], fov: 50 }}
      >
        <ambientLight intensity={0.6} />
        <directionalLight position={[2, 3, 5]} intensity={2} />
        <group rotation={[Math.sin(spin) * 0.35, Math.cos(spin) * 0.35, -spin]}>
          <Flower radius={FLOWER_RADIUS * Math.min(1, width / height)} />
        </group>
      </ThreeCanvas>
      {/* Hearts drift up and sway. Each makes whole trips per loop, so the loop has no jump. */}
      {Array.from({ length: HEARTS }, (_, i) => {
        const trips = 1 + Math.floor(random(`t${i}`) * 2);
        const y = 1 - ((p * trips + random(`o${i}`)) % 1); // 1 = bottom, 0 = top
        const x = random(`x${i}`) * 0.9 + 0.05 + Math.sin((p * trips + random(`o${i}`)) * Math.PI * 4) * 0.04;
        const size = (0.115 + random(`s${i}`) * 0.07) * Math.min(width, height); // scales with the preset
        return (
          <div
            key={i}
            style={{ position: "absolute", left: x * width - size / 2, top: y * (height + size) - size, fontSize: size, lineHeight: 1, color: "#ff3b6b" }}
          >
            ♥
          </div>
        );
      })}
      {WORDS.map((w, i) => (
        <Sequence key={w} from={i * WORD_FRAMES} durationInFrames={WORD_FRAMES}>
          <Word text={w} seed={i} burst={false} plate />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

// Photo of the flower head, cropped from the CC0 texture of Poly Haven's "Flower Gazania".
// A circle card hides the texture's corners.
const Flower: React.FC<{ radius: number }> = ({ radius }) => {
  const map = useLoader(THREE.TextureLoader, staticFile("gazania-head.png"));
  return (
    <mesh>
      <circleGeometry args={[radius, 64]} />
      <meshStandardMaterial map={map} side={THREE.DoubleSide} roughness={0.8} />
    </mesh>
  );
};
