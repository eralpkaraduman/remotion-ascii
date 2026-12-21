import { ThreeCanvas } from "@remotion/three";
import { useEffect, useState } from "react";
import { Composition, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CanvasTexture, SRGBColorSpace, Texture, TextureLoader, Vector3 } from "three";
import type { WebGLProgramParametersWithUniforms } from "three";
import { ascii, asciiSchema } from "remotion-ascii";

// CLI intro, a seamless loop: a spinning Earth, unlit so the texture keeps its full detail.
// The frame is square and the globe fills it. In terminal cells (twice as tall as wide) that is 2:1, e.g. 54x27.
// Texture: earth_day_4096.jpg from the three.js examples, scaled to 2048x1024.
const LOOP = 150; // frames: one full turn, so the last frame meets the first
const MOON_R = 0.42;
const ORBIT_R = 3.6;
const LIGHT = new Vector3(0.5, 0.3, 1).normalize(); // toward the sun, from behind the camera so the eclipse lands on the visible face

// Moon position at loop phase t: one orbit per loop, so t=1 equals t=0. Tilted orbit, so it crosses in front of the disk.
const moonAt = (t: number) => {
  const a = t * 2 * Math.PI;
  // y is 0 in front (it crosses the middle of the view) and 4.3 behind, so the Moon peeks over the top on the far side.
  return new Vector3(ORBIT_R * Math.cos(a), 2.15 - 2.15 * Math.sin(a), ORBIT_R * Math.sin(a));
};

// Analytic eclipse on the unlit Earth: darken fragments whose ray toward the sun passes through the Moon.
const shadowUniforms = { uMoon: { value: new Vector3() }, uMoonR: { value: MOON_R }, uLight: { value: LIGHT } };
const addMoonShadow = (sh: WebGLProgramParametersWithUniforms) => {
  Object.assign(sh.uniforms, shadowUniforms);
  sh.vertexShader = "varying vec3 vWPos;\n" + sh.vertexShader.replace("#include <project_vertex>",
    "#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
  sh.fragmentShader = "varying vec3 vWPos;\nuniform vec3 uMoon, uLight;\nuniform float uMoonR;\n" + sh.fragmentShader.replace("#include <map_fragment>",
    `#include <map_fragment>
    vec3 toMoon = uMoon - vWPos;
    float along = dot(toMoon, uLight);
    float miss = length(toMoon - along * uLight);
    float shade = along > 0.0 ? 1.0 - smoothstep(uMoonR * 0.8, uMoonR * 1.3, miss) : 0.0;
    diffuseColor.rgb *= 1.0 - 0.92 * shade;`);
};

export const EarthComposition = () => (
  <Composition id="Earth" component={ascii(Earth)} schema={asciiSchema} defaultProps={{
    ascii: true,
    asciiColors: "truecolor",
    asciiColumns: 54,
  }} durationInFrames={LOOP} fps={30} width={384} height={384} />
);

const Earth: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = f / LOOP;
  const [map, setMap] = useState<Texture | null>(null);
  const [handle] = useState(() => delayRender("earth texture"));
  const [moonMap, setMoonMap] = useState<Texture | null>(null);
  const [moonHandle] = useState(() => delayRender("moon texture"));
  useEffect(() => {
    new TextureLoader().load(staticFile("moon.jpg"), (tex) => {
      tex.colorSpace = SRGBColorSpace;
      setMoonMap(tex);
      continueRender(moonHandle);
    });
  }, [moonHandle]);
  const moon = moonAt(t);
  shadowUniforms.uMoon.value.copy(moon);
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
        {map && <meshBasicMaterial map={map} onBeforeCompile={addMoonShadow} />}
      </mesh>
      <ambientLight intensity={0.5} />
      <directionalLight position={LIGHT.clone().multiplyScalar(10)} intensity={2.5} />
      {/* Tidally locked: the texture's near side (u=0.5, +x at rest) is turned to face the Earth, one spin per orbit. */}
      <mesh position={moon} rotation={[0, Math.PI - t * 2 * Math.PI, 0]}>
        <sphereGeometry args={[MOON_R, 32, 16]} />
        {/* Lit, so it reads as a sphere. The Earth's basic material ignores these lights. */}
        {moonMap && <meshLambertMaterial map={moonMap} />}
      </mesh>
    </ThreeCanvas>
  );
};
