import { ThreeCanvas } from "@remotion/three";
import { useMemo } from "react";
import { AbsoluteFill, Composition, Easing, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { ascii, asciiSchema, AsciiText, type RgbString, useAsciiOptions } from "remotion-ascii";
import { DoubleSide, Shape } from "three";

// Launch loop: rubble on the ground flies back together into a launch crane and a rocket while a terminal checklist
// ticks along. The rocket ignites, climbs a little, shudders and blows up, taking the crane with it, and the log fails.
// The same pieces fall, bounce and rest, then get rebuilt on the retry, so the loop has no cut.
// Everything large is 3D. <AsciiText> only writes the checklist. Render with: --preset vertical --cols 54
const LOOP = 348;
const COUNT = 194; // the countdown starts typing
const IGNITE = 226;
const LIFT = 248;
const BOOM = 282;
const FLIGHT = 26; // frames a piece takes to fly back

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const lerp = (f: number, input: number[], output: number[], easing?: (n: number) => number) => interpolate(f, input, output, { ...clamp, easing });
const mixN = (a: number, b: number, t: number) => a + (b - a) * t;

export const MidnightLaunchComposition = () => (
  <Composition id="MidnightLaunch" component={ascii(MidnightLaunch)} schema={asciiSchema} defaultProps={{ ascii: true, asciiColumns: 54 }} durationInFrames={LOOP} fps={30} width={720} height={1280} />
);

// ---- The grid is 54 by 48 cells. An orthographic camera maps UNIT_H world units to the frame's height, ----
// ---- so shapes measured in rows and columns land exactly on cells. The rocket stands on row 43.        ----
const UNIT_H = 7.28;
const ROW = UNIT_H / 48, COL = (UNIT_H * 9) / 16 / 54;
const GROUND = UNIT_H / 2 - 43 * ROW;
const TOWER_X = -21.5 * COL;

// ---- What gets built. `lock` is the frame the part clicks into place. ----
const PARTS = [
  { name: "crane", lock: 36 },
  { name: "main engine", lock: 62 },
  { name: "fuel tank", lock: 88 },
  { name: "side boosters", lock: 116 },
  { name: "capsule", lock: 142 },
  { name: "fins", lock: 166 },
  { name: "nose cone", lock: 188 },
];

type Kind = "box" | "truss" | "ring" | "cone" | "capsule" | "finL" | "finR";
/** One solid piece. x and y are its assembled centre (y from the ground), w and h its size. For rings,
 *  `top` is the upper width. The same pieces make the rocket, the rubble and the rebuild. */
type Piece = { part: number; kind: Kind; x: number; y: number; w: number; h: number; top?: number; color: string; arm?: boolean };

/** A piece given in cells: columns from the centre line, rows from the ground. */
const cells = (part: number, kind: Kind, col: number, row: number, w: number, h: number, color: string, more: { top?: number; arm?: boolean } = {}): Piece => ({
  part, kind, color, x: col * COL, y: row * ROW, w: w * COL, h: h * ROW, arm: more.arm, top: more.top === undefined ? undefined : more.top * COL,
});

const RED = "#ff6a58", WHITE3 = "#f4f7ff", STEEL = "#96782e", GREY3 = "#a9b2d0", SHADE = "#74767e";
// One solid rocket: neighbours overlap a little, and colour tells them apart. The boosters are strapped to the tank.
const PIECES: Piece[] = [
  // A dim tower crane at the left edge: a lattice mast, one jib and its hook. The jib stops short of the rocket.
  ...[0, 1, 2, 3, 4].map((i) => cells(0, "truss", -21.5, 2.6 + i * 5.2, 5, 5.2, STEEL)),
  cells(0, "box", -16.5, 23.5, 15, 1.2, STEEL, { arm: true }),
  cells(0, "box", -10, 21.4, 1, 3, STEEL, { arm: true }),
  cells(0, "box", -10, 19.4, 3, 1.2, STEEL, { arm: true }),
  cells(1, "ring", 0, 1.6, 10, 3.2, GREY3, { top: 7 }),
  cells(2, "ring", 0, 6, 12, 6.2, WHITE3),
  cells(2, "ring", 0, 11, 12, 4.2, WHITE3),
  cells(2, "ring", 0, 14, 12.4, 2.2, RED),
  // Short, chunky boosters: flared nozzle, grey body, red band, blunt cap. A darker grey sets them off the tank.
  ...[-1, 1].flatMap((side) => [
    cells(3, "ring", side * 8.7, 1.1, 6.6, 2.2, GREY3, { top: 3 }),
    cells(3, "ring", side * 8.7, 4.3, 5.6, 4.6, SHADE),
    cells(3, "ring", side * 8.7, 5.2, 5.8, 1.6, RED),
    cells(3, "ring", side * 8.7, 7.3, 5.6, 1.6, SHADE, { top: 2.4 }),
  ]),
  cells(4, "capsule", 0, 17.6, 12, 5.2, WHITE3),
  cells(5, "finL", -12.8, 2.8, 3.4, 3.4, RED),
  cells(5, "finR", 12.8, 2.8, 3.4, 3.4, RED),
  cells(6, "ring", 0, 21.6, 12, 3, RED, { top: 7 }),
  cells(6, "cone", 0, 24.5, 7, 3, RED),
];

/** A thrown object under gravity that bounces twice and rests at height `rest`. Returns its height and how far along
 *  its sideways travel it is (0 to 1), `t` frames after the throw. */
const G = 0.018, BOUNCE = 0.35; // heavy enough that every piece rests before the rebuild lifts it
const fall = (t: number, y0: number, vy: number, rest: number) => {
  const v1 = Math.sqrt(Math.max(0, vy * vy + 2 * G * (y0 - rest)));
  const t1 = (vy + v1) / G, t2 = (2 * v1 * BOUNCE) / G, t3 = t2 * BOUNCE;
  const at = (s: number, v: number) => rest + v * s - (G * s * s) / 2;
  const y = t < t1 ? y0 + vy * t - (G * t * t) / 2 : t < t1 + t2 ? at(t - t1, v1 * BOUNCE) : t < t1 + t2 + t3 ? at(t - t1 - t2, v1 * BOUNCE * BOUNCE) : rest;
  const part = (from: number, length: number) => Math.min(length, Math.max(0, t - from));
  const along = (part(0, t1) + 0.4 * part(t1, t2) + 0.2 * part(t1 + t2, t3)) / (t1 + 0.4 * t2 + 0.2 * t3);
  return { y, along };
};

/** How far the rocket has climbed. */
const rise = (f: number) => lerp(f, [LIFT - 10, BOOM - 6], [0, 3 * ROW], Easing.inOut(Easing.quad));

/** Where a piece sits once built, including the climbing rocket and the arms swinging back. */
const built = (p: Piece, f: number) => ({
  x: p.x + (p.arm ? -0.3 * lerp(f, [IGNITE, IGNITE + 14], [0, 1]) : 0),
  y: GROUND + p.y + (p.part > 0 ? rise(f) : 0),
});

// Where each piece comes to rest: left pieces fall left, right pieces right.
const ORDER = PIECES.map((p, i) => [p.x + (random(`o${i}`) - 0.5) * 1.6, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
const RUBBLE = PIECES.map((p, i) => {
  const tall = p.h > p.w || p.arm === false;
  const angle = (tall ? (random(`q${i}`) < 0.5 ? -1 : 1) * (Math.PI / 2) : 0) + (random(`g${i}`) - 0.5) * 0.4;
  const rest = GROUND + (Math.abs(Math.sin(angle)) * p.w + Math.abs(Math.cos(angle)) * p.h) / 2;
  return {
    // Spread across the floor, each kept inside the video by its own size.
    x: (1.88 - Math.max(p.w, p.h) / 2) * ((2 * (ORDER.indexOf(i) + 0.5)) / PIECES.length - 1),
    z: (random(`z${i}`) - 0.5) * 0.2,
    angle,
    rest,
    spin: (random(`s${i}`) < 0.5 ? -1 : 1) * 2 * Math.PI,
    vy: 0.07 + random(`v${i}`) * 0.15,
    delay: Math.round(Math.hypot(p.x, p.y - 2) * 2),
  };
});

const squashAt = (f: number, at: number) => (f < at ? 1 : lerp(f, [at, at + 3, at + 7, at + 11], [1, 0.74, 1.1, 1]));

/** The pose of piece i at frame f: falling or resting after the blast, flying back, or built. */
const pose = (i: number, f: number) => {
  const p = PIECES[i], r = RUBBLE[i];
  const lock = PARTS[p.part].lock, start = lock - FLIGHT - 6 + (i % 4) * 2;
  if (f >= start && f < BOOM + r.delay) {
    const home = built(p, f);
    if (f >= lock) {
      // The whole part squashes about its lowest point.
      const s = squashAt(f, lock), foot = GROUND + [0, 0, 3, 0, 15, 0, 20][p.part] * ROW, cx = p.part ? 0 : TOWER_X;
      return { x: cx + (home.x - cx) * (2 - s), y: foot + (home.y - foot) * s, z: 0, angle: 0, sx: 2 - s, sy: s };
    }
    // Lift off the ground, swing to just above the place, then slam down.
    const move = lerp(f, [start, lock - 7], [0, 1], Easing.inOut(Easing.cubic));
    const drop = lerp(f, [lock - 5, lock], [0, 1], Easing.in(Easing.quad));
    return {
      x: mixN(r.x, home.x, move),
      y: mixN(r.rest, home.y + 0.32, move) + Math.sin(Math.PI * move) * 0.35 - 0.32 * drop,
      z: r.z * (1 - move),
      angle: r.angle * (1 - move),
      sx: 1, sy: 1,
    };
  }
  const t = f >= BOOM + r.delay ? f - BOOM - r.delay : f + LOOP - BOOM - r.delay;
  const from = built(p, BOOM);
  const { y, along } = fall(t, from.y, r.vy, r.rest);
  // Rubble hops on the spot just before it is picked up.
  const wait = (start - f + LOOP) % LOOP;
  const hop = wait <= 16 ? (1 - wait / 16) * 0.14 * Math.abs(Math.sin(wait * 1.3 + i)) : 0;
  return { x: mixN(from.x, r.x, along), y: y + hop, z: r.z * along, angle: (r.angle + r.spin) * along + hop * (i % 2 ? 1 : -1), sx: 1, sy: 1 };
};

const Glow: React.FC<{ color: string; k?: number }> = ({ color, k = 0.45 }) => <meshLambertMaterial color={color} emissive={color} emissiveIntensity={k} side={DoubleSide} />;

/** A swept fin filling its w by h box. `side` is -1 for the left one. */
const fin = (side: number, w: number, h: number) => {
  const s = new Shape();
  s.moveTo((-side * w) / 2, h / 2);
  s.lineTo((side * w) / 2, -h / 8);
  s.lineTo((side * w) / 2, -h / 2);
  s.lineTo((-side * w) / 2, -h / 4);
  return s;
};

/** One section of lattice mast: two rails, a rung and a diagonal that zigzags from section to section. */
const Truss: React.FC<{ p: Piece }> = ({ p }) => {
  const rail = COL, lean = Math.round(p.y / p.h - 0.5) % 2 ? -1 : 1;
  const bars = [
    { x: -(p.w - rail) / 2, y: 0, w: rail, h: p.h, turn: 0 },
    { x: (p.w - rail) / 2, y: 0, w: rail, h: p.h, turn: 0 },
    { x: 0, y: -(p.h - ROW * 0.7) / 2, w: p.w, h: ROW * 0.7, turn: 0 },
    { x: 0, y: 0, w: Math.hypot(p.w - rail, p.h), h: rail * 1.5, turn: lean * Math.atan2(p.h, p.w - rail) },
  ];
  return (
    <>
      {bars.map((b, i) => (
        <mesh key={i} position={[b.x, b.y, 0]} rotation={[0, 0, b.turn]}>
          <boxGeometry args={[b.w, b.h, 0.1]} />
          <Glow color={p.color} k={0.25} />
        </mesh>
      ))}
    </>
  );
};

const PieceShape: React.FC<{ p: Piece }> = ({ p }) => {
  const shape = useMemo(() => (p.kind === "finL" ? fin(-1, p.w, p.h) : p.kind === "finR" ? fin(1, p.w, p.h) : null), [p]);
  if (p.kind === "truss") return <Truss p={p} />;
  if (shape) return (
    <mesh position={[0, 0, 0.5]}>
      <shapeGeometry args={[shape]} />
      <meshBasicMaterial color={p.color} side={DoubleSide} toneMapped={false} />
    </mesh>
  );
  if (p.kind === "capsule") return (
    <>
      <mesh>
        <cylinderGeometry args={[p.w / 2, p.w / 2, p.h, 32]} />
        <Glow color={p.color} />
      </mesh>
      {/* A small porthole set into the capsule: a dark ring and cyan glass. */}
      <mesh position={[0, 0, p.w / 2 + 0.02]}>
        <circleGeometry args={[1 * ROW, 32]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      <mesh position={[0, 0, p.w / 2 + 0.04]}>
        <circleGeometry args={[0.6 * ROW, 32]} />
        <meshBasicMaterial color="#00c8ff" toneMapped={false} />
      </mesh>
    </>
  );
  return (
    <mesh>
      {p.kind === "box" ? <boxGeometry args={[p.w, p.h, 0.36]} /> : p.kind === "cone" ? <coneGeometry args={[p.w / 2, p.h, 32]} /> : <cylinderGeometry args={[(p.top ?? p.w) / 2, p.w / 2, p.h, 32]} />}
      {/* Red is flat and fully bright, or it thins out to faint glyphs. The rest keeps some shading to look round. */}
      {p.color === RED ? <meshBasicMaterial color={p.color} side={DoubleSide} toneMapped={false} /> : <Glow color={p.color} k={p.color === STEEL ? 0.25 : p.color === WHITE3 ? 0.35 : 0.6} />}
    </mesh>
  );
};

const Pieces: React.FC<{ f: number }> = ({ f }) => {
  const shudder = f >= IGNITE && f < BOOM ? lerp(f, [IGNITE, LIFT, BOOM], [0.03, 0.05, 0.2]) * (random(`j${f}`) - 0.5) : 0;
  return (
    <>
      {PIECES.map((p, i) => {
        const { x, y, z, angle, sx, sy } = pose(i, f);
        return (
          <group key={i} position={[x + (p.part ? shudder : 0), y, z]} rotation={[0, 0, angle]} scale={[sx, sy, 1]}>
            <PieceShape p={p} />
          </group>
        );
      })}
    </>
  );
};

// ---- Effects. Everything thrown falls back to the ground. ----
const Ball: React.FC<{ x: number; y: number; z?: number; r: number; color: string }> = ({ x, y, z = 0.6, r, color }) => (
  <mesh position={[x, y, z]} scale={r}>
    <sphereGeometry args={[1, 10, 10]} />
    <meshBasicMaterial color={color} toneMapped={false} />
  </mesh>
);

/** Puffs that roll out along the ground from x and shrink away. */
const Dust: React.FC<{ f: number; at: number; x: number; count: number; spread: number; size: number; life: number }> = ({ f, at, x, count, spread, size, life }) => {
  const t = (f - at) / life;
  if (t < 0 || t >= 1) return null;
  const out = 1 - (1 - t) ** 3;
  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const side = i % 2 ? 1 : -1, seed = `${at}-${i}`;
        const radius = size * (0.5 + random(`ds${seed}`)) * (1 - t * t);
        return <Ball key={i} x={x + side * out * spread * (0.2 + random(`dx${seed}`))} y={GROUND + radius * 0.6 + Math.sin(Math.PI * out) * random(`dy${seed}`) * 0.35 * (1 - t)} z={0.9} r={radius} color={i % 3 ? "#cfd6f0" : "#98a2c8"} />;
      })}
    </>
  );
};

/** Sparks thrown from a point. They fall, bounce, rest and burn out. */
const Sparks: React.FC<{ f: number; at: number; x: number; y: number; count: number; power: number; life: number }> = ({ f, at, x, y, count, power, life }) => {
  const t = f - at;
  if (t < 0 || t >= life) return null;
  return (
    <>
      {Array.from({ length: count }, (_, i) => {
        const seed = `${at}-${i}`;
        const vx = (random(`sx${seed}`) - 0.5) * 2 * power, vy = random(`sy${seed}`) * power * 2;
        const color = ["#ffe45c", "#ff9a1f", "#ff5c4d", "#fff6d0"][i % 4];
        // A short tail while it flies fast.
        return (t < 22 ? [0, 1.2, 2.4] : [0]).map((back, k) => {
          const s = Math.max(0, t - back);
          const fly = fall(s, y, vy, GROUND + 0.04);
          const px = Math.max(-1.95, Math.min(1.95, x + vx * Math.min(s, (vy + Math.sqrt(vy * vy + 2 * G * (y - GROUND))) / G)));
          return <Ball key={`${i}-${k}`} x={px} y={fly.y} r={(0.05 - k * 0.01) * (1 - lerp(t, [life * 0.6, life], [0, 1]))} color={color} />;
        });
      })}
    </>
  );
};

const Fireball: React.FC<{ f: number; y: number }> = ({ f, y }) => {
  const t = (f - BOOM) / 24;
  if (t < 0 || t >= 1) return null;
  const out = 1 - (1 - t) ** 3;
  return (
    <>
      {Array.from({ length: 16 }, (_, i) => {
        const a = random(`fa${i}`) * 2 * Math.PI, d = i ? 0.3 + random(`fd${i}`) * 0.9 : 0;
        const radius = (i ? 0.22 + random(`fr${i}`) * 0.25 : 0.75) * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.15));
        return <Ball key={i} x={Math.cos(a) * d * out} y={y + Math.sin(a) * d * out * 1.3} z={0.5 + i * 0.01} r={radius} color={["#fff6d0", "#ffe45c", "#ff9a1f", "#ff5c4d"][i % 4]} />;
      })}
      <mesh position={[0, y, 1.3]} scale={0.4 + out * 2}>
        <ringGeometry args={[0.7 + t * 0.25, 1, 48]} />
        <meshBasicMaterial color="#fff2c0" transparent opacity={1 - t} toneMapped={false} />
      </mesh>
    </>
  );
};

const Exhaust: React.FC<{ f: number }> = ({ f }) => {
  if (f < IGNITE || f >= BOOM) return null;
  const flame = lerp(f, [IGNITE, LIFT], [0.35, 1]) * (1 + random(`fl${f}`) * 0.45);
  return (
    <>
      {[["#ff6a10", 0.52, 1.5], ["#ffe45c", 0.3, 0.95]].flatMap(([color, radius, len], i) => {
        // The flame stops at the ground; what does not fit splashes out sideways along it.
        const full = Number(len) * flame, down = Math.min(full, rise(f) + 0.12), splash = full * 1.05;
        return [
          { key: `down${i}`, x: 0, y: GROUND + rise(f) + 0.04 - down / 2, turn: Math.PI, r: Number(radius), h: down },
          ...[-1, 1].map((side) => ({ key: `side${side}${i}`, x: side * (0.3 + splash / 2), y: GROUND + Number(radius) * 0.55, turn: (-side * Math.PI) / 2, r: Number(radius) * 0.85, h: splash })),
        ].map(({ key, x, y, turn, r, h }) => (
          <mesh key={key} position={[x, y, 0.72 + i * 0.1]} rotation={[0, 0, turn]}>
            <coneGeometry args={[r, h, 16]} />
            <meshBasicMaterial color={String(color)} toneMapped={false} />
          </mesh>
        ));
      })}
      {/* Flames boiling on the ground around the nozzle. */}
      {Array.from({ length: 14 }, (_, i) => {
        const seed = `b${i}-${Math.floor(f / 2)}`, reach = lerp(f, [IGNITE, LIFT], [0.4, 1.5]);
        return <Ball key={i} x={(random(`x${seed}`) - 0.5) * 2 * reach} y={GROUND + random(`y${seed}`) * 0.28} z={0.85} r={0.07 + random(`r${seed}`) * 0.13} color={["#ff6a10", "#ffe45c", "#ff9a1f"][i % 3]} />;
      })}
      {[0, 10, 20, 30, 40].map((late) => <Dust key={late} f={f} at={IGNITE + late} x={0} count={14} spread={1.7} size={0.2} life={28} />)}
    </>
  );
};

const Scene: React.FC<{ f: number }> = ({ f }) => {
  const bump = (at: number, power: number) => (f >= at && f < at + 9 ? power * (1 - (f - at) / 9) * Math.cos((f - at) * 2.2) : 0);
  const shake = PARTS.reduce((sum, p) => sum + bump(p.lock, 0.09), bump(BOOM, 0.3));
  const blastY = GROUND + 2 + rise(BOOM);
  return (
    <group position={[0, shake, 0]}>
      <ambientLight intensity={1.2} />
      <directionalLight position={[-4, 3, 5]} intensity={2.2} />
      <Pieces f={f} />
      <Exhaust f={f} />
      {PARTS.map(({ name, lock }, i) => (
        <group key={name}>
          <Dust f={f} at={lock} x={i ? 0 : TOWER_X} count={8} spread={1.1} size={0.14} life={16} />
          <Sparks f={f} at={lock} x={i ? 0 : TOWER_X} y={GROUND + [1, 1, 3, 4, 15, 3, 21][i] * ROW} count={8} power={0.07} life={26} />
        </group>
      ))}
      <Fireball f={f} y={blastY} />
      <Sparks f={f} at={BOOM} x={0} y={blastY} count={60} power={0.13} life={62} />
      <Dust f={f} at={BOOM + 14} x={0} count={26} spread={2} size={0.22} life={40} />
    </group>
  );
};

// ---- The terminal panel. ----
const WHITE: RgbString = "rgb(255, 255, 255)", GREY: RgbString = "rgb(150, 160, 190)", GREEN: RgbString = "rgb(110, 255, 120)", RED_TEXT: RgbString = "rgb(255, 80, 80)";
const YELLOW: RgbString = "rgb(255, 214, 60)", CYAN: RgbString = "rgb(70, 225, 255)", ORANGE: RgbString = "rgb(255, 140, 40)";
const SPIN = "|/-\\";
const BAR = 20;
const RETRY = LOOP - 2; // the errors give way to "retrying...", which stays up across the loop seam

const Panel: React.FC<{ f: number }> = ({ f }) => {
  const { cellWidth, cellHeight } = useAsciiOptions();
  const spin = SPIN[Math.floor(f / 3) % 4];
  const typed = (text: string, at: number) => text.slice(0, Math.max(0, Math.floor((f - at) * 3)));
  // Failed lines flip from the nose down to the crane.
  const failedAt = (i: number) => BOOM + 2 + (PARTS.length - 1 - i) * 3;
  const done = f >= BOOM ? lerp(f, [BOOM, BOOM + 18], [1, 0]) : PARTS.reduce((n, p) => n + lerp(f, [p.lock - 20, p.lock], [0, 1]), 0) / PARTS.length;
  const filled = Math.floor(done * BAR + 1e-6);
  const barColor = f >= BOOM || f < 14 ? RED_TEXT : filled === BAR ? GREEN : YELLOW;

  let status = "", statusColor = WHITE, second = "";
  if (f >= RETRY || f < 48) [status, statusColor] = [`retrying... ${spin}`, YELLOW];
  else if (f >= BOOM + 3) [status, statusColor, second] = [typed("engine fault!", BOOM + 3), RED_TEXT, typed("launch failed, rocket lost", BOOM + 8)];
  else if (f >= IGNITE) [status, statusColor] = [typed("ignition", IGNITE), ORANGE];
  else if (f >= COUNT) status = "launch in" + [3, 2, 1].map((n, i) => (f >= COUNT + 6 + i * 10 ? ` ${n}..` : "")).join("");

  return (
    <>
      {/* While debris flies, a black HTML plate behind the log keeps the errors readable. */}
      {f >= BOOM && f < BOOM + 50 && <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 16 * cellHeight, background: "#000" }} />}
      <div style={{ position: "absolute", left: 4 * cellWidth, top: 4 * cellHeight, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
        <AsciiText text="$ build rocket" style={{ color: CYAN }} />
        {PARTS.map((p, i) => {
          const failed = f >= failedAt(i) || f < p.lock - 24;
          const locked = !failed && f >= p.lock;
          return (
            <div key={p.name} style={{ display: "flex" }}>
              <AsciiText text={failed ? "[✗] " : locked ? "[x] " : `[${spin}] `} style={{ color: failed ? RED_TEXT : locked ? GREEN : YELLOW }} />
              <AsciiText text={p.name} style={{ color: failed ? RED_TEXT : locked ? WHITE : GREY }} />
            </div>
          );
        })}
        <AsciiText text={`[${"#".repeat(filled)}${".".repeat(BAR - filled)}] ${String(Math.round(done * 100)).padStart(3)}%`} style={{ color: barColor }} />
        {[[status, statusColor], [second, RED_TEXT]].map(([text, color], i) => (
          <div key={i} style={{ display: "flex", height: cellHeight }}>
            {text && <AsciiText text={text} style={{ color: color as RgbString }} />}
          </div>
        ))}
      </div>
    </>
  );
};

const MidnightLaunch: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig(); // the CLI preset overrides the composition size
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <ThreeCanvas width={width} height={height} orthographic camera={{ position: [0, 0, 10], zoom: height / UNIT_H }}>
        <Scene f={f} />
      </ThreeCanvas>
      <Panel f={f} />
    </AbsoluteFill>
  );
};
