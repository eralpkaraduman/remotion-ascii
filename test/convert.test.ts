// node --test: correctness and speed of convert() on a real 960x960 Cuma frame (120x60 cells, the Studio default).
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { castHeader, convert } from "../src/convert.ts";

const W = 960, H = 960, COLS = 120, ROWS = 60;
const px = new Uint8ClampedArray(gunzipSync(readFileSync(new URL("cuma-960x960.rgba.gz", import.meta.url))));

// Output of the reference implementation. Any change to the matching must keep this, or update it on purpose.
const GOLDEN = "933262ea6ab77d92";
// Per-frame budget in ms. Studio runs convert() once per previewed frame.
// Timing is enforced only in CI (CI=true there); local runs just print it.
const BUDGET_MS = Number(process.env.CONVERT_BUDGET_MS ?? 4.5); // M-series Mac: 8.9 ms at first, 4.15 ms with the DejaVu atlas, about 3.5 ms now

const hash = (o: ReturnType<typeof convert>) =>
  createHash("sha256").update(o.ansi).update(o.glyph).update(o.rgb).digest("hex").slice(0, 16);

test("output matches the reference", () => {
  const out = convert(px, W, H, COLS, ROWS);
  assert.equal(out.glyph.length, COLS * ROWS);
  assert.equal(out.ansi.split("\r\n").length, ROWS);
  assert.ok(out.glyph.some((g) => g > 0), "frame has glyphs");
  assert.equal(hash(out), GOLDEN);
  assert.equal(hash(convert(px, W, H, COLS, ROWS, undefined, { bg: [0, 0, 0], colors: "truecolor" })), GOLDEN);
});

test("converts a frame within budget", () => {
  for (let i = 0; i < 5; i++) convert(px, W, H, COLS, ROWS); // warm up the JIT
  const times = Array.from({ length: 30 }, () => { const t = performance.now(); convert(px, W, H, COLS, ROWS); return performance.now() - t; });
  const median = times.sort((a, b) => a - b)[15];
  console.log(`convert median: ${median.toFixed(2)} ms`);
  if (process.env.CI) assert.ok(median <= BUDGET_MS, `${median.toFixed(2)} ms > budget ${BUDGET_MS} ms`);
});

const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").split("\r\n");

test("text overlay is written verbatim", () => {
  const base = strip(convert(px, W, H, COLS, ROWS).ansi);
  const out = convert(px, W, H, COLS, ROWS, [{ x: 2, y: 1, text: "07:30 morning", color: [255, 200, 0] }]);
  const rows = strip(out.ansi);
  assert.equal(rows[1].slice(2, 15), "07:30 morning");
  assert.equal(rows[1].slice(0, 2) + rows[1].slice(15), base[1].slice(0, 2) + base[1].slice(15));
  rows.forEach((r, i) => i !== 1 && assert.equal(r, base[i]));
  assert.ok(out.ansi.includes("\x1b[38;2;255;200;0m0"));
  for (let c = 2; c < 15; c++) assert.equal(out.glyph[COLS + c], 0);
});

test("text overlay clips and sanitises", () => {
  const out = convert(px, W, H, COLS, ROWS, [
    { x: -3, y: 0, text: "abcdef" }, { x: COLS - 2, y: 2, text: "xyz" }, { x: 0, y: -1, text: "no" },
    { x: 0, y: ROWS, text: "no" }, { x: 2.6, y: 3, text: "a\x1bb" },
  ]);
  const rows = strip(out.ansi);
  assert.equal(rows.length, ROWS);
  rows.forEach((r) => assert.equal([...r].length, COLS));
  assert.ok(!/\x1b(?!\[)/.test(out.ansi));
  assert.equal(rows[0].slice(0, 3), "def");
  assert.equal(rows[2].slice(-2), "xy");
  assert.equal(rows[3].slice(3, 6), "a b");
});

const SGR = /\x1b\[([0-9;]*)m/g;
const codes = (s: string) => [...s.matchAll(SGR)].map((m) => m[1]);

test("a white background inverts the ink", () => {
  const inv = px.map((v, i) => (i % 4 === 3 ? v : 255 - v));
  assert.deepEqual(convert(inv, W, H, COLS, ROWS, undefined, { bg: [255, 255, 255] }).glyph, convert(px, W, H, COLS, ROWS).glyph);
  // Tiny: a black square on white is ink, white is space.
  const t = new Uint8Array(16 * 16 * 4).fill(255);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) t.fill(0, (y * 16 + x) * 4, (y * 16 + x) * 4 + 3);
  const o = convert(t, 16, 16, 2, 1, undefined, { bg: [255, 255, 255] });
  assert.ok(o.glyph[0] > 0); assert.equal(o.glyph[1], 0);
});

test("color modes", () => {
  const tc = convert(px, W, H, COLS, ROWS);
  const none = convert(px, W, H, COLS, ROWS, undefined, { colors: "none" });
  assert.ok(!none.ansi.includes("\x1b"));
  assert.equal(none.ansi, tc.ansi.replace(SGR, ""));
  const c256 = convert(px, W, H, COLS, ROWS, undefined, { colors: "256" });
  assert.deepEqual(c256.glyph, tc.glyph);
  for (const c of codes(c256.ansi)) assert.ok(c === "0" || (/^38;5;\d+$/.test(c) && +c.split(";")[2] >= 16 && +c.split(";")[2] <= 255), c);
  const c16 = convert(px, W, H, COLS, ROWS, undefined, { colors: "16" });
  for (const c of codes(c16.ansi)) assert.match(c, /^(0|3[0-7]|9[0-7])$/);
  for (const o of [c16, c256]) for (let i = 0; i < o.glyph.length; i++)
    if (o.glyph[i]) assert.ok([0, 1, 2].some((k) => o.rgb[i * 3 + k] >= 96), `cell ${i} too close to black`);
});

test("text default color follows the background", () => {
  const t = [{ x: 0, y: 0, text: "hi" }];
  assert.ok(convert(px, W, H, COLS, ROWS, t, { bg: [255, 255, 255] }).ansi.includes("\x1b[38;2;0;0;0mhi"));
  assert.ok(convert(px, W, H, COLS, ROWS, t, { colors: "none" }).ansi.startsWith("hi"));
});

test("cast header carries a theme", () => {
  for (const [colors, term] of [["truecolor", "xterm-256color"], ["256", "xterm-256color"], ["16", "xterm"], ["none", "xterm"]] as const) {
    const h = JSON.parse(castHeader(56, 16, { bg: [255, 255, 255], colors }));
    assert.equal(h.width, 56); assert.equal(h.height, 16);
    assert.equal(h.theme.bg, "#ffffff"); assert.equal(h.theme.fg, "#000000");
    assert.equal(h.theme.palette.split(":").length, 16);
    assert.equal(h.env.TERM, term);
    assert.equal(h.env.COLORTERM, colors === "truecolor" ? "truecolor" : undefined);
  }
});

test("AsciiText placement helpers", async () => {
  const { cellAt, blend, parseRgb } = await import("../src/convert.ts");
  // Centre of a 4-char word at x 10.0 starts at 8; float noise at a half-cell must not flip it.
  assert.deepEqual(cellAt(10, 5.5, 4), [8, 5]);
  assert.deepEqual(cellAt(10.5 - 1e-9, 5.5, 3), [9, 5]);
  assert.deepEqual(cellAt(10.5 + 1e-9, 5.5, 3), [9, 5]);
  assert.deepEqual(cellAt(10, 6, 4, 3), [8, 5]); // 3 rows centred on row boundary 6 start at row 5

  assert.deepEqual(blend([255, 255, 255], [0, 0, 0], 0.5), [128, 128, 128]);
  assert.deepEqual(blend([200, 0, 0], [0, 0, 100], 1), [200, 0, 0]);
  assert.deepEqual(parseRgb("rgb(1, 2, 3)"), [[1, 2, 3], 1]);
  assert.deepEqual(parseRgb("rgba(1, 2, 3, 0.25)"), [[1, 2, 3], 0.25]);
  assert.deepEqual(parseRgb("rgb(1 2 3 / 50%)"), [[1, 2, 3], 0.5]);
  assert.throws(() => parseRgb("oklch(0.5 0.1 20)"), TypeError);
});
