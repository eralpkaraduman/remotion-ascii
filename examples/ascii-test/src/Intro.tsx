import { ThreeCanvas } from "@remotion/three";
import { useEffect, useState } from "react";
import { Composition, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CanvasTexture, SRGBColorSpace, Texture } from "three";
import { ascii, asciiSchema } from "remotion-ascii";

// CLI intro, a seamless loop: a spinning Earth, unlit so the texture keeps its full detail.
// The frame is square and the globe fills it. In terminal cells (twice as tall as wide) that is 2:1, e.g. 54x27.
// Texture: earth_day_4096.jpg from the three.js examples, scaled to 2048x1024.
const LOOP = 150; // frames: one full turn, so the last frame meets the first

export const IntroComposition = () => (
  <Composition id="Intro" component={ascii(Intro)} schema={asciiSchema} defaultProps={{
    ascii: true,
    asciiColors: "truecolor",
    asciiColumns: 54,
  }} durationInFrames={LOOP} fps={30} width={384} height={384} />
);

const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = f / LOOP;
  const [map, setMap] = useState<Texture | null>(null);
  const [handle] = useState(() => delayRender("earth texture"));
  useEffect(() => {
    // Lift the dark tones: dark cells become blank in ASCII.
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height);
      // Land gets a stronger lift than ocean, so it draws with denser glyphs than the sea around it.
      const lift = (g: number) => Array.from({ length: 256 }, (_, i) => Math.round(255 * (i / 255) ** g));
      const land = lift(0.5), sea = lift(0.8);
      const px = d.data;
      for (let i = 0; i < px.length; i += 4) {
        const lut = px[i + 2] > px[i + 1] + 15 && px[i + 2] > px[i] + 30 ? sea : land; // blue-dominant = ocean
        px[i] = lut[px[i]]; px[i + 1] = lut[px[i + 1]]; px[i + 2] = lut[px[i + 2]];
      }
      ctx.putImageData(d, 0, 0);
      const tex = new CanvasTexture(c);
      tex.colorSpace = SRGBColorSpace;
      setMap(tex);
      continueRender(handle);
    };
    img.src = staticFile("earth.jpg");
  }, [handle]);
  return (
    <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 7.4], fov: 45 }} style={{ background: "#000" }}>
      <mesh rotation={[0.65, t * 2 * Math.PI, 0]}>
        <sphereGeometry args={[2.6, 64, 32]} />
        {/* Unlit: shading darkens half the globe and hides the texture's color contrast in ASCII. */}
        {map && <meshBasicMaterial map={map} />}
      </mesh>
    </ThreeCanvas>
  );
};
