import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, Composition, Easing, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { AdditiveBlending, DoubleSide, Euler, Quaternion, Vector3 } from "three";
import { ascii, asciiSchema } from "remotion-ascii";

// New Year loop: 3, 2, 1 slam onto a mirror ball, which bursts into "HAPPY NEW YEAR" and fireworks.
// Then tiles, confetti and letters spiral back into the ball for the next countdown. Everything is a
// function of the frame number, and every effect is at rest at both ends, so the loop is seamless.
const LOOP = 210;
const R = 1.4; // ball radius, in scene units (the frame is about 4.1 wide and 7.3 tall)
const HANG = 1.3; // height of the ball at the start of the countdown
const BANDS = 8;
const TURN = 2 * Math.PI;

// Frames where something lands.
const COUNT = [
  { at: 4, text: "3", color: "#ffd23c" },
  { at: 20, text: "2", color: "#3ce6ff" },
  { at: 36, text: "1", color: "#ff96e0" },
];
const BURST = 50;
const VORTEX = 166; // everything starts spiralling back
const REBORN = 194; // the ball is whole again and pops
const HITS = [...COUNT.map((c) => c.at), BURST];

export const MirrorBallComposition = () => (
  <Composition id="MirrorBall" component={ascii(MirrorBall)} schema={asciiSchema} defaultProps={{
    ascii: true,
    asciiColors: "truecolor",
    asciiColumns: 90,
  }} durationInFrames={LOOP} fps={30} width={720} height={1280} />
);

// Tiles in latitude bands, and where each one flies to when the ball bursts: a ring around the text.
const TILES = Array.from({ length: BANDS }, (_, band) => {
  const theta = ((band + 0.5) / BANDS) * Math.PI;
  const count = Math.round(2 * BANDS * Math.sin(theta));
  return Array.from({ length: count }, (__, i) => ({ theta, phi: ((i + (band % 2) / 2) / count) * TURN, w: (TURN * R * Math.sin(theta)) / count }));
}).flat().map((tile, i) => {
  const a = i * 2.39996; // golden angle: spreads the targets evenly
  const reach = 1 + 0.35 * random(`reach${i}`);
  return {
    ...tile,
    target: new Vector3(Math.cos(a) * 2.4 * reach, Math.sin(a) * 2.7 * reach, -1 + random(`z${i}`) * 1.5),
    tumble: new Vector3(random(`rx${i}`) - 0.5, random(`ry${i}`) - 0.5, random(`rz${i}`) - 0.5).multiplyScalar(7),
  };
});

// Colored lights that the tiles "reflect". Unlit materials plus this give hard, high-contrast facets.
const LIGHTS = [
  { dir: new Vector3(-0.6, 0.5, 0.6).normalize(), color: [255, 200, 60] },
  { dir: new Vector3(0.8, 0.1, 0.55).normalize(), color: [40, 220, 255] },
  { dir: new Vector3(0.1, -0.8, 0.55).normalize(), color: [255, 60, 190] },
];
const shade = (n: Vector3, twinkle: number, dim: number) => {
  const c = [60, 75, 110]; // floor, so no tile disappears into the background
  for (const { dir, color } of LIGHTS) {
    const k = Math.max(0, n.dot(dir)) ** 3;
    color.forEach((v, j) => (c[j] += v * k));
  }
  return `rgb(${c.map((v) => Math.round(Math.min(255, v + 255 * twinkle) * dim)).join(",")})`;
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const Z = new Vector3(0, 0, 1);
const lerp = (f: number, input: number[], output: number[], easing?: (n: number) => number) => interpolate(f, input, output, { ...clamp, easing });
// A damped wobble after an impact: 0 before it, and back to 0 after 16 frames.
const boing = (f: number, at: number) => (f < at || f > at + 16 ? 0 : Math.exp(-(f - at) / 5) * Math.sin((f - at) * 0.9) * (1 - (f - at) / 16));
// The ball drops one step on each countdown hit, and sits at HANG again after the vortex.
const ballY = (f: number) => lerp(f, [4, 9, 20, 25, 36, 41, 46, BURST, VORTEX, REBORN], [HANG, HANG - 0.45, HANG - 0.45, HANG - 0.9, HANG - 0.9, HANG - 1.3, HANG - 1, 0, 0, HANG], Easing.inOut(Easing.quad));
const vortexAt = (f: number) => lerp(f, [VORTEX, REBORN], [0, 1], Easing.in(Easing.quad));

// Fireworks around the text: start frame, position, color.
const FIREWORKS = [
  { at: BURST + 10, x: -1, y: 2.5, color: "#ffd23c" },
  { at: BURST + 28, x: 1, y: -2.3, color: "#3ce6ff" },
  { at: BURST + 46, x: 0.9, y: 2.3, color: "#ff5ac8" },
  { at: BURST + 64, x: -0.9, y: -2.6, color: "#7dff6a" },
  { at: BURST + 82, x: -0.3, y: 2.6, color: "#3ce6ff" },
  { at: BURST + 92, x: 0.7, y: -2.4, color: "#ffd23c" },
];
const SPARKS = 26;

const Firework: React.FC<(typeof FIREWORKS)[number] & { f: number }> = ({ at, x, y, color, f }) => {
  const p = (f - at) / 30; // 0 to 1 over the life of the burst
  if (p <= 0 || p >= 1) return null;
  const out = Easing.out(Easing.cubic)(p);
  return (
    <group position={[x, y - p * p * 0.5, 0.8]}>
      {Array.from({ length: SPARKS }, (_, i) => {
        const a = (i / SPARKS) * TURN * 2 + at;
        const r = (i % 2 ? 1.2 : 0.65) * out;
        return (
          <mesh key={i} position={[Math.cos(a) * r, Math.sin(a) * r, 0]} scale={1 - p ** 3}>
            <sphereGeometry args={[i % 2 ? 0.14 : 0.1, 8, 6]} />
            <meshBasicMaterial color={p < 0.12 ? "#ffffff" : color} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
};

const CONFETTI = Array.from({ length: 46 }, (_, i) => ({
  a: random(`ca${i}`) * TURN,
  speed: 1 + random(`cs${i}`) * 2.2,
  flip: 0.2 + random(`cf${i}`) * 0.3,
  color: ["#ffd23c", "#3ce6ff", "#ff5ac8", "#7dff6a", "#ffffff"][i % 5],
}));

const Confetti: React.FC<{ f: number }> = ({ f }) => {
  const age = f - BURST;
  if (age < 0 || age > 75) return null;
  const out = lerp(age, [0, 30], [0, 1], Easing.out(Easing.cubic));
  return (
    <>
      {CONFETTI.map(({ a, speed, flip, color }, i) => (
        <mesh key={i} position={[Math.cos(a) * speed * out, Math.sin(a) * speed * out * 1.6 - (age / 45) ** 2, 1.2]} rotation={[age * flip, age * flip * 0.7, a]} scale={lerp(age, [55, 75], [1, 0])}>
          <boxGeometry args={[0.13, 0.24, 0.04]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
};

// A ring that shoots outward from an impact.
const Ring: React.FC<{ f: number; at: number; y: number; size: number; color: string }> = ({ f, at, y, size, color }) => {
  const p = (f - at) / 14;
  if (p <= 0 || p >= 1) return null;
  return (
    <mesh position={[0, y, 0.6]} scale={0.3 + Easing.out(Easing.quad)(p) * size}>
      <ringGeometry args={[0.8, 1, 48]} />
      <meshBasicMaterial color={color} transparent opacity={1 - p} toneMapped={false} />
    </mesh>
  );
};

const Scene: React.FC<{ f: number }> = ({ f }) => {
  const t = f / LOOP;
  const vortex = vortexAt(f);
  // 0 = whole ball, 1 = burst apart. Each countdown hit also puffs the tiles out a little.
  const puff = COUNT.reduce((sum, { at }) => sum + 0.07 * Math.abs(boing(f, at)), 0);
  const e = lerp(f, [BURST, BURST + 24], [0, 1], Easing.out(Easing.cubic)) * (1 - lerp(f, [VORTEX, REBORN], [0, 1], Easing.inOut(Easing.cubic)));
  const loose = Math.min(1, e + puff);
  const y = ballY(f);
  // Two slow turns, plus a kick of a quarter turn on each hit, so the loop still ends where it began.
  const spin = t * TURN * 2 + HITS.reduce((sum, at) => sum + lerp(f, [at, at + 10], [0, TURN / 4], Easing.out(Easing.cubic)), 0);
  const squash = [...COUNT.map((c) => c.at), REBORN].reduce((sum, at) => sum + boing(f, at), 0) * 0.3;
  const windup = lerp(f, [41, BURST - 1, BURST + 4], [0, 1, 0]);
  const sx = R * (1 + squash + 0.3 * windup), sy = R * (1 - squash + 0.3 * windup);
  const swirl = new Quaternion().setFromAxisAngle(Z, t * TURN * 0.6 + vortex * 4);
  const shake = (lerp(f, [BURST - 1, BURST, BURST + 16], [0, 0.3, 0]) + HITS.slice(0, 3).reduce((sum, at) => sum + lerp(f, [at - 1, at, at + 7], [0, 0.1, 0]), 0)) * Math.sin(f * 2.3);
  const flare = 1 + [...HITS, REBORN].reduce((sum, at) => sum + lerp(f, [at - 1, at, at + 12], [0, 0.5, 0]), 0);
  const dim = 1 - 0.55 * e - 0.55 * lerp(f, [0, 4, BURST - 1, BURST], [0, 1, 1, 0]); // the ball steps back behind the numbers
  return (
    <group position={[shake, shake * 0.6, 0]}>
      {/* Beams: wide wedges behind the ball. 6 of them in two colors, one turn per loop. */}
      <group position={[0, y, -2]} rotation={[0, 0, t * TURN + vortex * (TURN / 3)]}>
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} rotation={[0, 0, (i / 6) * TURN]}>
            <circleGeometry args={[9, 3, 0, 0.3]} />
            <meshBasicMaterial color={i % 2 ? "#1c8cff" : "#c03cff"} transparent opacity={(0.65 - 0.35 * e - 0.25 * lerp(f, [0, 4, BURST - 1, BURST], [0, 1, 1, 0])) * flare} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        ))}
      </group>
      {/* Black core: hides the far side of the ball through the gaps between tiles. */}
      <mesh position={[0, y, 0]} scale={[sx, sy, sx].map((v) => Math.max(0.001, v * 0.96 * (1 - e * 6))) as [number, number, number]}>
        <sphereGeometry args={[1, 32, 16]} />
        <meshBasicMaterial color="#000" />
      </mesh>
      {TILES.map(({ theta, phi, w, target, tumble }, i) => {
        const n = new Vector3(Math.sin(theta) * Math.sin(phi + spin), Math.cos(theta), Math.sin(theta) * Math.cos(phi + spin));
        const home = new Vector3(n.x * sx * (1 + puff), y + n.y * sy * (1 + puff), n.z * sx);
        const pos = home.lerp(target.clone().applyQuaternion(swirl), e);
        const q = new Quaternion().setFromUnitVectors(Z, n)
          .multiply(new Quaternion().setFromEuler(new Euler(tumble.x * e, tumble.y * e, tumble.z * e)));
        const facing = Z.clone().applyQuaternion(q);
        if (facing.z < 0 && e > 0) facing.negate(); // a loose tile shows light from either side
        const twinkle = Math.max(0, Math.sin(t * TURN * 8 + i * 1.7)) ** 12;
        const flash = lerp(f, [REBORN - 2, REBORN, REBORN + 8], [0, 1, 0]);
        return (
          <mesh key={i} position={pos} quaternion={q} scale={[1 - 0.15 * loose, 1 - 0.15 * loose, 0.01 + loose]}>
            <boxGeometry args={[w * 0.82, ((Math.PI * R) / BANDS) * 0.82, 0.3]} />
            <meshBasicMaterial color={shade(facing, Math.max(twinkle * 0.8, flash), Math.max(dim, flash))} side={DoubleSide} toneMapped={false} />
          </mesh>
        );
      })}
      {COUNT.map(({ at, color }) => <Ring key={at} f={f} at={at} y={ballY(at + 5)} size={3} color={color} />)}
      <Ring f={f} at={BURST} y={0} size={5} color="#fff2c0" />
      <Ring f={f} at={BURST + 4} y={0} size={4} color="#ff5ac8" />
      <Ring f={f} at={REBORN} y={HANG} size={3.5} color="#ffffff" />
      <Confetti f={f} />
      {FIREWORKS.map((fw) => <Firework key={fw.at} {...fw} f={f} />)}
    </group>
  );
};

const WORDS = [
  { text: "HAPPY", color: "#ffd23c" },
  { text: "NEW", color: "#3ce6ff" },
  { text: "YEAR", color: "#ff96e0" },
];

const MirrorBall: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const size = Math.min(width * 0.2, height * 0.12);
  const unit = height / (20 * Math.tan((20 * Math.PI) / 180)); // pixels per scene unit at the camera's distance
  const vortex = vortexAt(f);
  // The text thumps with each firework.
  const beat = 1 + Math.max(0, ...FIREWORKS.map(({ at }) => lerp(f, [at - 1, at, at + 9], [0, 0.07, 0])));
  const outline = (w: number): React.CSSProperties => ({ WebkitTextStroke: `${w}px #000`, paintOrder: "stroke fill" });
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Arial Black, Arial, sans-serif", fontWeight: 900 }}>
      <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 10], fov: 40 }}>
        <Scene f={f} />
      </ThreeCanvas>
      {/* Countdown: each number falls from the viewer onto the ball, squashes, and is knocked away by the next. */}
      {COUNT.map(({ at, text, color }, i) => {
        const next = i < 2 ? COUNT[i + 1].at - 4 : BURST - 3;
        if (f <= at - 4 || f >= next + 3) return null;
        const scale = lerp(f, [at - 4, at], [3, 1], Easing.in(Easing.quad)) * lerp(f, [next, next + 3], [1, 0]);
        const w = boing(f, at) * 0.45;
        return (
          <AbsoluteFill key={text} style={{ alignItems: "center", justifyContent: "center", color, fontSize: height * 0.34, transform: `translateY(${-ballY(f) * unit}px) scale(${scale * (1 + w) * (text === "1" ? 1.35 : 1)}, ${scale * (1 - w)}) rotate(${lerp(f, [at - 4, at], [i % 2 ? 25 : -25, 0])}deg)`, ...outline(size * 0.65) }}>
            {text}
          </AbsoluteFill>
        );
      })}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontSize: size, lineHeight: 1.15, letterSpacing: size * 0.06, transform: `scale(${beat})` }}>
        {WORDS.map(({ text, color }, i) => (
          <div key={text} style={{ display: "flex" }}>
            {[...text].map((letter, j) => {
              // Letters pop in one by one and ride a wave. In the vortex they spiral into the ball.
              const start = BURST + 3 + i * 8 + j * 2;
              const pop = lerp(f, [start, start + 12], [0, 1], Easing.out(Easing.back(3)));
              const wave = Math.sin((f / LOOP) * TURN * 7 - (i * 3 + j) * 0.8) * size * 0.09 * (1 - vortex);
              // Offset from this letter to the ball, turned as it closes in.
              const dx = -(j - (text.length - 1) / 2) * size * 0.83, dy = -(i - 1) * size * 1.15 - HANG * unit;
              const turn = (1 - vortex) * 3;
              const x = vortex * (dx * Math.cos(turn) - dy * Math.sin(turn)), y = vortex * (dx * Math.sin(turn) + dy * Math.cos(turn));
              // The black outline is a plate that keeps passing tiles off the letters.
              return <span key={j} style={{ color, display: "inline-block", transform: `translate(${x}px, ${y + wave}px) rotate(${vortex * 500}deg) scale(${pop * (1 - vortex)})`, ...outline(size * 0.14) }}>{letter}</span>;
            })}
          </div>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
