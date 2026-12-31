import { ThreeCanvas } from "@remotion/three";
import { createContext, useContext } from "react";
import { AbsoluteFill, Composition, Easing, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { ascii, asciiSchema, AsciiBox, AsciiText, type RgbString, useAsciiOptions } from "remotion-ascii";

// A pretend terminal. A coding agent makes the tests pass by deleting them. At midnight the window explodes and burns,
// the fire eats the screen, and the monitor shuts down and powers on again.
// Terminal text and its box-drawing frames are <AsciiText>, placed with CSS. Fire, blast and tube are HTML or 3D,
// so the ASCII renderer converts them. Render with: --preset vertical --cols 45
const LOOP = 720; // 24 s
const SENT = 54; // the request leaves the input box
const RUN = 66, FAILED = 90, FIXING = 138, DELETE = 183, REMOVED = 198, RERUN = 246, FULL = 270, PASS = 273;
const DEPLOY = 321, STEPS = [330, 363, 396], STEP = 27, DEPLOYED = 429;
const BOOM = 480; // midnight: the clock counts real seconds, so this is 16 s after 23:59:44
const TYPE = 510, REPLY = 573; // the exchange, inside the fire
const CONSUME = 606, FULL_FIRE = 642, DIE = 652; // the fire takes the whole screen, then burns out
const SHUT = 668, OFF = 694, ON = 700, OPEN = 708; // the monitor switches off, then on again

const WHITE = "rgb(240, 240, 245)", GREY = "rgb(160, 165, 180)", RED = "rgb(255, 80, 80)", GOLD = "rgb(255, 210, 60)", GREEN = "rgb(110, 240, 110)", ORANGE = "rgb(255, 150, 90)", PEACH = "rgb(255, 225, 190)", CYAN = "rgb(60, 230, 255)";
const FRAME = "rgb(150, 160, 190)", ALARM = "rgb(255, 110, 90)", EMBER = "rgb(255, 160, 80)", CREAM = "rgb(255, 232, 192)";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const lerp = (f: number, input: number[], output: number[], easing?: (n: number) => number) => interpolate(f, input, output, { ...clamp, easing });
const cursorOn = (f: number) => Math.floor(f / 8) % 2 === 0;

export const CursedDeployComposition = () => (
  <Composition id="CursedDeploy" component={ascii(CursedDeploy)} schema={asciiSchema} defaultProps={{ ascii: true, asciiColumns: 45 }} durationInFrames={LOOP} fps={30} width={720} height={1280} />
);

/** Whether a row is in sight: false once the fire has passed it, or before the screen lights it. */
const Lit = createContext<(row: number) => boolean>(() => true);

/** Children placed with their top left corner on a cell. */
const At: React.FC<{ col: number; row: number; children: React.ReactNode }> = ({ col, row, children }) => {
  const { cellWidth: cw, cellHeight: ch } = useAsciiOptions();
  const lit = useContext(Lit);
  return <div style={{ position: "absolute", left: col * cw, top: row * ch, display: "flex", visibility: lit(row) ? undefined : "hidden" }}>{children}</div>;
};

/** One line of differently colored pieces. */
type Seg = [text: string, color: RgbString];
const Line: React.FC<{ segs: Seg[] }> = ({ segs }) => (
  <div style={{ display: "flex" }}>
    {segs.map(([text, color], i) => <AsciiText key={i} text={text} style={{ color }} />)}
  </div>
);

// ---- Window chrome and boxes, in box-drawing characters ----
/** A rounded box at a cell. It is as tall as the rows in sight, so fire pushes its bottom edge up. */
const Box: React.FC<{ col: number; row: number; cols: number; rows: number; color: RgbString }> = ({ col, row, cols, rows, color }) => {
  const lit = useContext(Lit);
  let height = 0;
  while (height < rows && lit(row + height)) height++;
  return height < 2 ? null : <At col={col} row={row}><AsciiBox cols={cols} rows={height} style={{ color }} /></At>;
};

/** A piece of the window frame, and where it sits when whole. */
type Piece = { col: number; row: number; text: string };
const across = (row: number, left: string, right: string): Piece[] =>
  (left + "─".repeat(43) + right).match(/.{1,5}/g)!.map((text, i) => ({ col: i * 5, row, text }));
const FRAME_PIECES: Piece[] = [
  ...across(0, "╭", "╮"), ...across(2, "├", "┤"), ...across(32, "├", "┤"), ...across(39, "╰", "╯"),
  ...Array.from({ length: 40 }, (_, row) => row).filter((row) => ![0, 2, 32, 39].includes(row)).flatMap((row) => [0, 44].map((col) => ({ col, row, text: "│" }))),
];

const DOTS: RgbString[] = ["rgb(255, 106, 94)", "rgb(255, 210, 60)", "rgb(92, 240, 106)"];

/** The window. `broken` 0 to 1 throws it apart; neighbouring cells fly together. */
const Window: React.FC<{ broken: number; color: RgbString; settled: boolean }> = ({ broken, color, settled }) => {
  const thrown = (col: number, row: number) => {
    const key = `${col}-${Math.floor(row / 4)}-${row % 37 < 3 ? row : ""}`;
    return {
      col: Math.round(col + broken * ((col - 22) * 0.5 + (random(`x${key}`) - 0.5) * 14)),
      row: Math.round(row + broken * ((row - 20) * 0.4 + (random(`y${key}`) - 0.5) * 10)),
    };
  };
  return (
    <>
      {FRAME_PIECES.map(({ col, row, text }) => {
        const at = thrown(col, row);
        // Once the blast is over, no loose pieces hang along the top.
        return settled && at.row < 3 ? null : <At key={`${col}-${row}`} {...at}><AsciiText text={text} style={{ color }} /></At>;
      })}
      {DOTS.map((dot, i) => <At key={dot} {...thrown(2 + i * 2, 1)}><AsciiText text="●" style={{ color: dot }} /></At>)}
    </>
  );
};

// ---- Status bar, like a multiplexer's: the target on the left, the time on the right ----
const Status: React.FC<{ f: number }> = ({ f }) => {
  const down = f >= BOOM && f < SHUT;
  const second = f >= SHUT ? 44 : 44 + Math.floor(f / 30);
  const urgent = !down && f < BOOM && second >= 56;
  const clock = urgent && Math.floor(f / 8) % 2 ? GOLD : urgent || down ? ALARM : WHITE;
  return (
    <>
      <At col={5} row={31}><Line segs={[["[prod] ", CYAN], [down ? "✗ DOWN" : "● up", down ? RED : GREEN]]} /></At>
      <At col={32} row={31}><AsciiText text={down ? "00:00:00" : `23:59:${second}`} style={{ color: clock }} /></At>
    </>
  );
};

// ---- Transcript ----
const ASK = ["deploy before midnight.", "don't break anything"];
const COMPLAINT = ["wait what, did you delete tests?", "you shouldn't have"];
const EXCUSE = "You're abso..."; // the fire gets there before the rest
type Item = { at: number; segs?: Seg[]; box?: string };

const tool = (name: string, color: RgbString): Seg[] => [["● ", color], [name, WHITE]];
const result: Seg = ["  ⎿ ", GREY];
const bar = (f: number): Seg[] => {
  const percent = Math.floor(lerp(f, [RERUN, FULL], [0, 100], Easing.out(Easing.quad)));
  const filled = Math.round((percent / 100) * 22);
  return [result, [`[${"█".repeat(filled)}${"-".repeat(22 - filled)}] ${percent}%`, CYAN]];
};

/** A deploy step: its own small bar, with a spinner until it is full. */
const deployStep = (f: number, name: string, from: number): Seg[] => {
  const filled = Math.round(lerp(f, [from, from + STEP], [0, 12]));
  const done = f >= from + STEP;
  return [result, [name.padEnd(15), WHITE], [`[${"█".repeat(filled)}${"-".repeat(12 - filled)}] `, CYAN], [done ? "✓" : STARS[Math.floor(f / 3) % STARS.length], done ? GREEN : ORANGE]];
};

/** One item per row, top to bottom. An item without segs or box is a blank row. */
const session = (f: number): Item[] => {
  // A block sweeps back and forth while the tests run.
  const sweep = Math.abs((Math.max(0, f - RUN) % 16) - 8);
  return [
    { at: SENT, segs: [["> " + ASK[0], WHITE]] },
    { at: SENT, segs: [["  " + ASK[1], WHITE]] },
    { at: RUN },
    { at: RUN, segs: tool("Run(tests)", GREEN) },
    { at: RUN, segs: f < FAILED ? [result, ["·".repeat(sweep), GREY], ["███", CYAN], ["·".repeat(8 - sweep), GREY]] : [result, ["3 tests failed", RED]] },
    { at: FIXING },
    { at: FIXING, segs: tool("Fixing tests...", ORANGE) },
    { at: DELETE, segs: tool("Delete(tests/)", RED) },
    { at: REMOVED, box: "removed 3 failing tests" },
    { at: RERUN },
    { at: RERUN, segs: tool("Run(tests)", GREEN) },
    { at: RERUN, segs: bar(f) },
    // Only once the bar is full.
    { at: PASS, segs: [result, ["✓ All tests pass!", GREEN]] },
    { at: DEPLOY },
    { at: DEPLOY, segs: tool("Deploy(prod)", GREEN) },
    ...["build", "upload", "switch traffic"].map((name, i): Item => ({ at: STEPS[i], segs: deployStep(f, name, STEPS[i]) })),
    { at: DEPLOYED, segs: [result, ["✓ deployed", GREEN]] },
  ];
};

/** The bright item is the latest step; Delete and its result are one step. */
const step = (at: number) => (at === REMOVED ? DELETE : at === PASS ? RERUN : at >= DEPLOY && at <= DEPLOYED ? DEPLOY : at);

const Boxed: React.FC<{ f: number; text: string; framed: boolean }> = ({ f, text, framed }) => {
  const { cellWidth: cw, cellHeight: ch } = useAsciiOptions();
  const landing = f >= REMOVED && f < REMOVED + 14;
  // The border blinks and the box jolts as it lands.
  const edge = f < REMOVED + 24 && Math.floor((f - REMOVED) / 4) % 2 ? WHITE : GOLD;
  return (
    <div style={{ position: "relative", width: (text.length + 8) * cw, height: 3 * ch, transform: `translateX(${landing ? (Math.floor(f / 2) % 2 ? -cw : cw) : 0}px)` }}>
      {framed && <Box col={2} row={0} cols={text.length + 6} rows={3} color={edge} />}
      <At col={5} row={1}><AsciiText text={text} style={{ color: GOLD }} /></At>
    </div>
  );
};

const Transcript: React.FC<{ f: number }> = ({ f }) => {
  const { cellWidth: cw, cellHeight: ch } = useAsciiOptions();
  if (f >= BOOM + 20 || (f >= BOOM && f < BOOM + 3)) return null; // gone in the flash, then blown away
  const items = session(f);
  const latest = Math.max(...items.filter((i) => f >= i.at).map((i) => step(i.at)));
  const blast = lerp(f, [BOOM + 2, BOOM + 19], [0, 1], Easing.in(Easing.quad));
  return (
    <div style={{ position: "absolute", top: 4 * ch, left: 5 * cw, display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
      {items.map((item, i) => {
        const dx = Math.round((random(`bx${i}`) - 0.5) * 80 * blast), dy = Math.round((i - 9) * 2.2 * blast + (random(`by${i}`) - 0.5) * 8 * blast);
        return (
          <div key={i} style={{ height: (item.box ? 3 : 1) * ch, visibility: f >= item.at ? "visible" : "hidden", opacity: step(item.at) === latest || f >= BOOM ? 1 : 0.4, transform: `translate(${dx * cw}px, ${dy * ch}px)` }}>
            {item.box ? <Boxed f={f} text={item.box} framed={f < BOOM} /> : item.segs && <Line segs={item.segs} />}
          </div>
        );
      })}
    </div>
  );
};

// ---- Spinner ----
const STARS = ["·", "✢", "✶", "✻", "✽", "✻", "✶", "✢"];
const VERBS: [from: number, verb: string][] = [[SENT + 2, "Percolating…"], [FIXING, "Finagling…"], [RERUN, "Testing…"], [DEPLOY, "Deploying…"]];

const Spinner: React.FC<{ f: number }> = ({ f }) => {
  const phase = VERBS.filter(([from]) => f >= from).pop();
  if (!phase || (f >= PASS && f < DEPLOY) || f >= DEPLOYED) return null;
  const verb = phase[1];
  const at = (Math.floor(f / 2) % (verb.length + 8)) - 3; // the shimmer's left edge
  const cut = (a: number, b: number) => verb.slice(Math.max(0, a), Math.max(0, b));
  // It steps back while the punchline has the floor.
  const dim = f >= REMOVED && f < RERUN;
  return (
    <At col={5} row={26}>
      <div style={{ opacity: dim ? 0.4 : 1 }}>
        <Line segs={[[STARS[Math.floor(f / 3) % STARS.length] + " ", ORANGE], [cut(0, at), ORANGE], [cut(at, at + 3), PEACH], [cut(at + 3, verb.length), ORANGE], [` (${Math.floor((f - SENT) / 30)}s)`, GREY]]} />
      </div>
    </At>
  );
};

// ---- Input box ----
const InputBox: React.FC<{ f: number }> = ({ f }) => {
  const message = f >= 6 && f < SENT ? ASK[0] + ASK[1] : "";
  const typed = Math.max(0, f - 6);
  const text = message.slice(0, typed);
  const split = ASK[0].length;
  const rows = [text.slice(0, split), text.slice(split)];
  const cursorRow = text.length > split ? 1 : 0;
  const typing = typed > 0 && typed < message.length;
  return (
    <>
      <Box col={3} row={27} cols={39} rows={4} color={FRAME} />
      {rows.map((row, i) => (
        <At key={i} col={5} row={28 + i}>
          <Line segs={[[i === 0 ? "> " : "  ", ORANGE], [row, WHITE], [i === cursorRow && (typing || cursorOn(f)) ? "█" : "", WHITE]]} />
        </At>
      ))}
    </>
  );
};

// ---- A tail of the production log in the lower pane: background, below the part of the frame that must be read ----
const REQUESTS = ["/health", "/api/cart", "/api/login", "/health", "/api/search", "/api/orders", "/health", "/api/cart"];
const EVERY = 45; // frames per line; the loop holds a whole number of them

const LogTail: React.FC<{ f: number }> = ({ f }) => {
  const { cellHeight: ch, cellWidth: cw } = useAsciiOptions();
  const last = Math.floor(f / EVERY), lines = LOOP / EVERY;
  const lit = useContext(Lit);
  const down = f >= BOOM && f < SHUT;
  return (
    <div style={{ position: "absolute", top: 33 * ch, left: 5 * cw, opacity: 0.35 }}>
      {Array.from({ length: 6 }, (_, i) => {
        const n = (last - 5 + i + lines) % lines;
        const path = REQUESTS[n % REQUESTS.length];
        return (
          <div key={i} style={{ height: ch, visibility: lit(33 + i) && 33 + i < 40 - fireAt(f) ? undefined : "hidden" }}>
            <Line segs={[["GET " + path.padEnd(16), GREY], down ? ["503", RED] : ["200", GREEN], [` ${String(11 + ((n * 7) % 30)).padStart(4)}ms`, GREY]]} />
          </div>
        );
      })}
    </div>
  );
};

// ---- 3D. The camera sees 7.28 units of height, 40 rows: one column is 0.091 units, one row 0.182. ----
const UNIT_H = 20 * Math.tan((20 * Math.PI) / 180);
const COL = UNIT_H / 80, ROW = UNIT_H / 40;
const x3 = (col: number) => (col - 22.5) * COL;
const y3 = (row: number) => (20 - row) * ROW;

/** How high the fire reaches, in rows above the bottom: a blaze that stays under the exchange, then takes everything. */
const fireAt = (f: number) => (f >= BOOM && f < SHUT ? lerp(f, [BOOM + 4, BOOM + 20, BOOM + 34, CONSUME, FULL_FIRE], [0, 19, 13, 13, 52]) : 0);

/** Fire standing on the bottom of the window: tall red tongues behind, orange and yellow in front. */
const Flames: React.FC<{ f: number }> = ({ f }) => {
  const reach = Math.min(30, fireAt(f)), t = Math.floor(f / 2);
  if (!reach || f >= DIE) return null;
  const layers = [
    { color: "#ff3020", count: 9, width: 8, tall: 1, z: -1 },
    { color: "#ff7a10", count: 10, width: 6, tall: 0.65, z: -0.4 },
    { color: "#ffc020", count: 11, width: 4.4, tall: 0.35, z: 0.1 },
  ];
  return (
    <>
      {layers.flatMap(({ color, count, width, tall, z }, l) => Array.from({ length: count }, (_, i) => {
        const rows = reach * tall * (0.6 + random(`h${l}-${i}-${t}`) * 0.55);
        // Nearer things look bigger: shrink them so they stay inside the window.
        const near = (10 - z) / 10;
        return (
          <mesh key={`${l}-${i}`} position={[x3(1 + (i * 43) / (count - 1)) * near, (y3(39.5) + (rows * ROW) / 2) * near, z]} scale={near}>
            <coneGeometry args={[(width / 2) * COL, rows * ROW, 5]} />
            <meshBasicMaterial color={color} toneMapped={false} />
          </mesh>
        );
      }))}
    </>
  );
};

/** Smooth random values on a grid. */
const noise = (x: number, y: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const at = (a: number, b: number) => random(`n${a}-${b}`);
  return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
};
const HEAT: [above: number, color: string][] = [[0.86, "#fff4b0"], [0.7, "#ffc020"], [0.54, "#ff7a10"], [0.38, "#ff3020"], [0, "#a01800"]];

/** The sheet of fire that takes the screen: one block of color per cell, scrolling upward, burning out at the end. */
const Inferno: React.FC<{ f: number }> = ({ f }) => {
  const { columns, rows, cellWidth: cw, cellHeight: ch } = useAsciiOptions();
  if (f < CONSUME || f >= SHUT) return null;
  const front = fireAt(f), out = lerp(f, [DIE, SHUT - 2], [0, 1]);
  return (
    <>
      {Array.from({ length: columns * rows }, (_, i) => {
        const c = i % columns, r = Math.floor(i / columns);
        const lick = noise(c * 0.45, (r + f * 1.3) * 0.2);
        // Rows inside the front, ragged at its edge.
        const depth = r - (rows - front) + (lick - 0.5) * 10;
        if (depth <= 0 || random(`o${i}`) < out) return null;
        const heat = lick * 0.75 + noise(c * 0.9 + 7, (r + f * 2.1) * 0.45) * 0.45 + Math.min(depth, 20) / 100 - out * 0.5;
        return <div key={i} style={{ position: "absolute", left: c * cw, top: r * ch, width: cw, height: ch, background: HEAT.find(([above]) => heat >= above)?.[1] ?? "#400800" }} />;
      })}
    </>
  );
};

// Chunks and sparks thrown from the middle of the window; gravity takes them down and out.
const BITS = Array.from({ length: 70 }, (_, i) => {
  const angle = random(`a${i}`) * Math.PI * 2, far = 10 + random(`d${i}`) * 24;
  return { dx: Math.cos(angle) * far, dy: Math.sin(angle) * far, turn: random(`k${i}`) * 6, size: 0.7 + random(`s${i}`) * 1.1 };
});
const SPARKS = Array.from({ length: 90 }, (_, i) => {
  const angle = random(`sa${i}`) * Math.PI * 2;
  return { angle, far: 14 + random(`sd${i}`) * 34, delay: Math.floor(random(`sw${i}`) * 8) };
});
const HOT = ["#ff5050", "#ffd23c", "#ffffff", "#ff965a"];

const Explosion: React.FC<{ f: number }> = ({ f }) => {
  const age = f - BOOM;
  if (age < 0 || age >= 60) return null;
  const p = lerp(age, [0, 22], [0.08, 1], Easing.out(Easing.cubic)), fall = (age / 60) ** 2 * 55;
  return (
    <>
      {BITS.map(({ dx, dy, turn, size }, i) => (
        <mesh key={i} position={[x3(22 + dx * p), y3(18 + dy * p + fall), 0.5]} rotation={[turn + age / 6, turn + age / 4, turn]}>
          <boxGeometry args={[2.4 * size * COL, 1.2 * size * ROW, 2.4 * size * COL]} />
          <meshBasicMaterial color={HOT[i % 4]} toneMapped={false} />
        </mesh>
      ))}
      {SPARKS.map(({ angle, far, delay }, i) => {
        const q = lerp(age, [delay, delay + 20], [0, 1], Easing.out(Easing.quad));
        if (q <= 0 || q >= 1) return null;
        return (
          <mesh key={i} position={[x3(22 + Math.cos(angle) * far * q), y3(18 + Math.sin(angle) * far * q + fall * 0.5), 1]} rotation={[0, 0, -angle]}>
            <planeGeometry args={[4 * (1 - q) * COL + COL, 0.3 * ROW]} />
            <meshBasicMaterial color={i % 3 ? "#ffe880" : "#ffffff"} toneMapped={false} />
          </mesh>
        );
      })}
      {[0, 7].map((delay) => {
        const ring = (age - delay) / 16;
        return ring > 0 && ring < 1 && (
          <mesh key={delay} position={[0, y3(18), 1.2]} scale={0.3 + ring * 4.6}>
            <ringGeometry args={[0.8 + ring * 0.12, 1, 48]} />
            <meshBasicMaterial color={delay ? "#ffb050" : "#fff6d0"} toneMapped={false} />
          </mesh>
        );
      })}
    </>
  );
};

// ---- The exchange, on a dark plate the fire cannot reach until it takes everything ----
const Exchange: React.FC<{ f: number }> = ({ f }) => {
  const { cellWidth: cw, cellHeight: ch } = useAsciiOptions();
  const lit = useContext(Lit);
  if (f < TYPE - 8 || f >= SHUT) return null;
  const typed = Math.max(0, (f - TYPE) * 2);
  const split = COMPLAINT[0].length, total = split + COMPLAINT[1].length;
  const lines = [COMPLAINT[0].slice(0, typed), COMPLAINT[1].slice(0, Math.max(0, typed - split))];
  const cursorLine = typed > split ? 1 : 0;
  // The fire takes the plate from the bottom.
  const height = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].filter(lit).length;
  return (
    <>
      <div style={{ position: "absolute", left: 4 * cw, top: 9 * ch, width: 37 * cw, height: height * ch, background: "#000" }} />
      <Box col={4} row={9} cols={37} rows={11} color={CREAM} />
      {lines.map((line, i) => (
        <At key={i} col={6} row={12 + i}><Line segs={[[i ? "  " : "> ", ORANGE], [line, WHITE], [typed < total && i === cursorLine ? "█" : "", WHITE]]} /></At>
      ))}
      {f >= REPLY && <At col={6} row={16}><Line segs={[["● ", ORANGE], [EXCUSE.slice(0, f - REPLY + 1), WHITE]]} /></At>}
    </>
  );
};

/** An old monitor switching off (the picture folds to a line, then a dot) and on again. */
const Tube: React.FC<{ f: number }> = ({ f }) => {
  const { columns, rows, cellWidth: cw, cellHeight: ch } = useAsciiOptions();
  const W = columns * cw, mid = (rows / 2) * ch;
  const glow = (width: number, height: number, opacity = 1) => (
    <div style={{ position: "absolute", left: (W - width) / 2, top: mid - height / 2, width, height, opacity, background: "#eef4ff", borderRadius: width <= 3 * cw ? "50%" : 0 }} />
  );
  if (f >= SHUT && f < SHUT + 10) return glow(W, lerp(f, [SHUT + 1, SHUT + 9], [rows * ch, ch], Easing.in(Easing.quad)));
  if (f >= SHUT + 10 && f < SHUT + 18) return glow(lerp(f, [SHUT + 10, SHUT + 17], [W, 3 * cw], Easing.in(Easing.quad)), ch);
  if (f >= SHUT + 18 && f < OFF) return glow(3 * cw, ch, lerp(f, [SHUT + 20, OFF - 1], [1, 0.25]));
  if (f >= ON && f < ON + 4) return glow(3 * cw, ch);
  if (f >= ON + 4 && f < OPEN) return glow(lerp(f, [ON + 4, OPEN - 1], [3 * cw, W]), ch);
  return null;
};

const CursedDeploy: React.FC = () => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig(); // the CLI preset overrides the composition size
  const { cellWidth: cw, cellHeight: ch, rows } = useAsciiOptions();
  // A very hard hit at midnight, then the window keeps trembling while it burns.
  const amp = f >= BOOM && f < SHUT ? lerp(f, [BOOM, BOOM + 12, BOOM + 30, CONSUME, FULL_FIRE], [5, 2.5, 0.6, 0.6, 2]) : 0;
  const t = Math.floor(f / 2);
  const sx = Math.round((random(`x${t}`) - 0.5) * 2 * amp), sy = Math.round((random(`y${t}`) - 0.5) * amp);
  // The blast throws the window apart; what is left hangs crooked and burns.
  const burning = f >= BOOM && f < SHUT;
  const broken = burning ? lerp(f, [BOOM, BOOM + 14, BOOM + 30], [0.1, 0.9, 0.3], Easing.inOut(Easing.quad)) : 0;
  const flash = lerp(f, [BOOM - 1, BOOM, BOOM + 1, BOOM + 5], [0, 1, 1, 0]);
  // While the screen powers on, only a band around the middle is lit, and it widens to the whole screen.
  const opening = f >= OPEN ? lerp(f, [OPEN, LOOP - 1], [1, rows / 2], Easing.out(Easing.quad)) : rows / 2;
  const top = Math.floor(rows / 2 - opening), bottom = Math.ceil(rows / 2 + opening);
  const burnt = f >= CONSUME && f < SHUT ? rows - fireAt(f) : rows;
  // Nothing but light in the first frames of the blast.
  const blinded = f >= BOOM && f < BOOM + 3;
  const lit = (row: number) => !blinded && row >= top && row < bottom && row < burnt;
  const picture = f < SHUT || f >= OPEN;
  return (
    <AbsoluteFill style={{ background: "rgb(0, 0, 0)", color: WHITE }}>
      <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 10], fov: 40 }}>
        <Flames f={f} />
        <Explosion f={f} />
      </ThreeCanvas>
      {picture && (
        <Lit.Provider value={lit}>
          <AbsoluteFill style={{ transform: `translate(${sx * cw}px, ${sy * ch}px)`, clipPath: `inset(${top * ch}px 0 ${(rows - bottom) * ch}px 0)` }}>
            <Inferno f={f} />
            {/* The fire hides the frame row by row. */}
            <Window broken={broken} color={burning ? EMBER : FRAME} settled={burning && f >= BOOM + 20} />
            {!burning && <At col={17} row={1}><AsciiText text="agent ~/app" style={{ color: GREY }} /></At>}
            <Transcript f={f} />
            <Spinner f={f} />
            {!burning && <InputBox f={f} />}
            <Exchange f={f} />
            {/* A dark strip so the status reads through the flames. */}
            {burning && lit(31) && f >= BOOM + 6 && <div style={{ position: "absolute", left: 4 * cw, top: 31 * ch, width: 37 * cw, height: ch, background: "#000" }} />}
            <Status f={f} />
            <LogTail f={f} />
          </AbsoluteFill>
        </Lit.Provider>
      )}
      {flash > 0 && <AbsoluteFill style={{ background: "#fff6dc", opacity: flash }} />}
      <Tube f={f} />
    </AbsoluteFill>
  );
};
