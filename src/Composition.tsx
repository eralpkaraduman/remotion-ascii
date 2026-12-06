import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, Composition, interpolate, random, Sequence, useCurrentFrame, useVideoConfig } from "remotion";

const WORDS = ["REMOTION", "RENDERS", "TO", "ASCII"];
const WORD_FRAMES = 30; // 1 s per word, enough to read

// Size is a default; npm run ascii overrides it per preset.
export const MyComposition = () => (
  <>
    <Composition id="MyComp" component={MyComponent} durationInFrames={WORDS.length * WORD_FRAMES} fps={30} width={960} height={960} />
  </>
);

export const MyComponent: React.FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames, width, height } = useVideoConfig();
  const t = (f / durationInFrames) * Math.PI * 2; // one full turn per loop, so the last frame meets the first
  return (
    <AbsoluteFill style={{ background: "#000" }}>
    <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 6], fov: 50 }}>
      <ambientLight intensity={0.15} />
      <directionalLight position={[3, 4, 5]} intensity={1.2} />
      <mesh rotation={[t, t * 2, 0]}>
        <torusKnotGeometry args={[1.1, 0.35, 160, 24]} />
        <meshStandardMaterial color={`hsl(${(f / durationInFrames) * 360}, 80%, 60%)`} roughness={0.4} />
      </mesh>
    </ThreeCanvas>
      {WORDS.map((w, i) => (
        <Sequence key={w} from={i * WORD_FRAMES} durationInFrames={WORD_FRAMES}>
          <Word text={w} seed={i} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

// Flips in from behind (3D rotateX), holds, then flies toward the camera. Particles burst out on entry.
// Lasts as long as its <Sequence>. Long words shrink to fit the width.
export const Word: React.FC<{ text: string; seed: number; burst?: boolean; color?: string; plate?: boolean }> = ({ text, seed, burst = true, color = "#fff", plate = false }) => {
  const f = useCurrentFrame();
  const { durationInFrames: d, width } = useVideoConfig();
  const flip = interpolate(f, [0, 8], [-90, 0], { extrapolateRight: "clamp" });
  const out = interpolate(f, [d - 5, d], [1, 2.5], { extrapolateLeft: "clamp" });
  const opacity = interpolate(f, [d - 5, d], [1, 0], { extrapolateLeft: "clamp" });
  const fontSize = Math.min(160, (width * 0.8) / (text.length * 0.6)); // Menlo glyph width is 0.6 em
  return (
    <AbsoluteFill style={{ perspective: 600, alignItems: "center", justifyContent: "center" }}>
      {burst && Array.from({ length: 24 }, (_, p) => {
        const a = random(`a${seed}-${p}`) * Math.PI * 2;
        const d = f * (9 + random(`s${seed}-${p}`) * 20);
        return (
          <div
            key={p}
            style={{
              position: "absolute",
              width: 14,
              height: 14,
              background: "#ffd24a",
              transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d * 0.6}px)`,
              opacity: interpolate(f, [0, 20], [1, 0], { extrapolateRight: "clamp" }),
            }}
          />
        );
      })}
      <div
        style={{
          font: `900 ${fontSize}px/1 Menlo`,
          color,
          ...(plate && { background: "#000", padding: "24px 32px", borderRadius: 24 }), // dark plate keeps text readable on busy backgrounds
          transform: `rotateX(${flip}deg) scale(${out})`,
          opacity,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};
