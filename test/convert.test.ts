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
