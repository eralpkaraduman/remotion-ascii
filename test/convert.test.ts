// node --test: correctness and speed of convert() on a real 960x960 Cuma frame (120x60 cells, the Studio default).
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { convert } from "../src/convert.ts";

const W = 960, H = 960, COLS = 120, ROWS = 60;
const px = new Uint8ClampedArray(gunzipSync(readFileSync(new URL("cuma-960x960.rgba.gz", import.meta.url))));

// Output of the reference implementation. Any change to the matching must keep this, or update it on purpose.
const GOLDEN = "933262ea6ab77d92";
// Per-frame budget in ms. Studio runs convert() once per previewed frame.
const BUDGET_MS = Number(process.env.CONVERT_BUDGET_MS ?? 4.5); // M-series Mac: 8.9 ms at first, 4.15 ms with the DejaVu atlas, about 3.5 ms now

const hash = (o: ReturnType<typeof convert>) =>
  createHash("sha256").update(o.ansi).update(o.glyph).update(o.rgb).digest("hex").slice(0, 16);

test("output matches the reference", () => {
  const out = convert(px, W, H, COLS, ROWS);
  assert.equal(out.glyph.length, COLS * ROWS);
  assert.equal(out.ansi.split("\r\n").length, ROWS);
  assert.ok(out.glyph.some((g) => g > 0), "frame has glyphs");
  assert.equal(hash(out), GOLDEN);
});

test("converts a frame within budget", () => {
  for (let i = 0; i < 5; i++) convert(px, W, H, COLS, ROWS); // warm up the JIT
  const times = Array.from({ length: 30 }, () => { const t = performance.now(); convert(px, W, H, COLS, ROWS); return performance.now() - t; });
  const median = times.sort((a, b) => a - b)[15];
  console.log(`convert median: ${median.toFixed(2)} ms`);
  assert.ok(median <= BUDGET_MS, `${median.toFixed(2)} ms > budget ${BUDGET_MS} ms`);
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
