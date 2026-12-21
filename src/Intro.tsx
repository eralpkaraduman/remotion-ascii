import { ThreeCanvas } from "@remotion/three";
import { useEffect, useState } from "react";
import { Composition, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CanvasTexture, SRGBColorSpace, Texture } from "three";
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
    // Lift the dark tones (gamma 0.5): the oceans are near black, and dark cells become blank in ASCII.
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height);
      const lut = Array.from({ length: 256 }, (_, i) => Math.round(255 * Math.sqrt(i / 255)));
      for (let i = 0; i < d.data.length; i++) if (i % 4 !== 3) d.data[i] = lut[d.data[i]];
      ctx.putImageData(d, 0, 0);
      const tex = new CanvasTexture(c);
      tex.colorSpace = SRGBColorSpace;
      setMap(tex);
      continueRender(handle);
    };
    img.src = staticFile("earth.jpg");
  }, [handle]);
  return (
    <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 6.4], fov: 45 }} style={{ background: "#000" }}>
      <ambientLight intensity={0.05} />
      <directionalLight position={[2, 3, 5]} intensity={0.25} />
      <pointLight position={[-7 + 14 * t, 3.5 - 7 * t, 4]} intensity={12 * glow} distance={9} decay={2} />
      <mesh rotation={[0.35, t * 2 * Math.PI, 0]}>
        <sphereGeometry args={[2.6, 64, 32]} />
        {/* The map also glows on its own: dark oceans would vanish in ASCII under light alone. */}
        {map && <meshStandardMaterial map={map} emissiveMap={map} emissive="#fff" emissiveIntensity={0.5} roughness={0.8} />}
      </mesh>
    </ThreeCanvas>
  );
};
