import { ThreeCanvas } from "@remotion/three";
import { useEffect, useState } from "react";
import { Composition, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { SRGBColorSpace, Texture, TextureLoader } from "three";
import { ascii, asciiSchema } from "remotion-ascii";

// CLI intro, a seamless loop: a spinning Earth with a band of light sweeping diagonally across it.
// The frame is square and the globe fills it. In terminal cells (twice as tall as wide) that is 2:1, e.g. 30x15.
// Texture: earth_atmos_2048.jpg from the three.js examples (MIT).
const LOOP = 150; // frames: one full turn, so the last frame meets the first

export const IntroComposition = () => (
  <Composition id="Intro" component={ascii(Intro)} schema={asciiSchema} defaultProps={{
    ascii: true,
    asciiColumns: 30,
  }} durationInFrames={LOOP} fps={30} width={384} height={384} />
);

const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = f / LOOP;
  // The light travels from top left to bottom right and fades in and out, so the wrap back is invisible.
  const glow = Math.sin(Math.PI * t) ** 2;
  const [map, setMap] = useState<Texture | null>(null);
  const [handle] = useState(() => delayRender("earth texture"));
  useEffect(() => {
    new TextureLoader().load(staticFile("earth.jpg"), (tex) => { tex.colorSpace = SRGBColorSpace; setMap(tex); continueRender(handle); });
  }, [handle]);
  return (
    <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 6.4], fov: 45 }} style={{ background: "#000" }}>
      <ambientLight intensity={0.15} />
      <directionalLight position={[2, 3, 5]} intensity={0.4} />
      <pointLight position={[-7 + 14 * t, 3.5 - 7 * t, 4]} intensity={25 * glow} distance={9} decay={2} />
      <mesh rotation={[0.35, t * 2 * Math.PI, 0]}>
        <sphereGeometry args={[2.6, 64, 32]} />
        {/* The map also glows on its own: dark oceans would vanish in ASCII under light alone. */}
        {map && <meshStandardMaterial map={map} emissiveMap={map} emissive="#fff" emissiveIntensity={1.1} roughness={0.8} />}
      </mesh>
    </ThreeCanvas>
  );
};
