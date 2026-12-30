// The GPU preview path (src/gl.ts) in headless Chrome: it must pick the same glyphs as convert() and stay fast.
// Needs a Chrome or chrome-headless-shell binary in CHROME_BIN; skipped without one.
// ANGLE picks the GL backend: metal on macOS by default, swiftshader (CPU) elsewhere, e.g. CI without a GPU.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { convert } from "../src/convert.ts";

const W = 960, H = 960, COLS = 120, ROWS = 60;
const AGREEMENT = 0.995; // 2256 of 2257 cells match on metal; float rounding can flip a near-tie
// Timing is enforced only in CI (CI=true there); local runs just print it.
const BUDGET_MS = Number(process.env.GL_BUDGET_MS ?? 2); // M-series Mac with metal: about 0.5 ms

const bin = process.env.CHROME_BIN;
const angle = process.env.ANGLE ?? (process.platform === "darwin" ? "metal" : "swiftshader");

test("GPU preview matches convert() and stays within budget", { skip: !bin && "set CHROME_BIN to run" }, async () => {
  const chrome = spawn(bin!, ["--headless", "--remote-debugging-port=0", "--use-gl=angle", `--use-angle=${angle}`, "--enable-unsafe-swiftshader", "--no-sandbox", "about:blank"]);
  try {
    const url = await new Promise<string>((res, rej) => {
      chrome.stderr.on("data", (d) => { const m = String(d).match(/ws:\/\/\S+/); if (m) res(m[0]); });
      chrome.on("exit", (c) => rej(new Error(`chrome exited ${c}`)));
    });
    const ws = new WebSocket(url);
    await new Promise((r) => (ws.onopen = r));
    let id = 0;
    const waits = new Map<number, (m: any) => void>();
    ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); waits.get(m.id)?.(m); };
    const send = (method: string, params = {}, sessionId?: string) =>
      new Promise<any>((r) => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
    const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank" });
    const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });

    // The built modules, as one script: dist/atlas.js then dist/gl.js, without import/export.
    const strip = (f: string) => readFileSync(new URL(`../dist/${f}`, import.meta.url), "utf8").replace(/^import .*$/gm, "").replace(/^export /gm, "");
    const px = gunzipSync(readFileSync(new URL("./cuma-960x960.rgba.gz", import.meta.url)));
    const run = async (bg: number[]) => {
    const expression = `(() => {
      ${strip("atlas.js")}
      ${strip("gl.js")}
      const px = Uint8Array.from(atob("${px.toString("base64")}"), (c) => c.charCodeAt(0));
      const gl = new OffscreenCanvas(${W}, ${H}).getContext("webgl2");
      if (!gl) return { error: "no webgl2" };
      const draw = createAsciiGl(gl, ${W}, ${H}, ${COLS}, ${ROWS}, ${JSON.stringify(bg)});
      const upload = () => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ${W}, ${H}, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < 5; i++) { draw(upload); gl.finish(); }
      const t = [];
      for (let i = 0; i < 30; i++) { const s = performance.now(); draw(upload); gl.finish(); t.push(performance.now() - s); }
      return { median: t.sort((a, b) => a - b)[15], glyphs: Array.from(draw.cellGlyphs()), renderer: gl.getParameter(gl.RENDERER) };
    })()`;
    const { result } = await send("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
    const r = result.result.value ?? assert.fail(JSON.stringify(result.exceptionDetails ?? result));
    assert.ok(!r.error, r.error);

    const cpu = convert(new Uint8Array(px), W, H, COLS, ROWS, undefined, { bg: bg as [number, number, number] }).glyph;
    let ink = 0, same = 0;
    for (let i = 0; i < cpu.length; i++) if (cpu[i] || r.glyphs[i]) { ink++; if (cpu[i] === r.glyphs[i]) same++; }
    console.log(`GPU (${r.renderer}) bg ${bg}: median ${r.median.toFixed(2)} ms incl. upload, ${same}/${ink} non-blank cells match convert()`);
    assert.ok(same / ink >= AGREEMENT, `agreement ${(same / ink).toFixed(3)} < ${AGREEMENT}`);
    return r;
    };
    const r = await run([0, 0, 0]);
    if (process.env.CI) assert.ok(r.median <= BUDGET_MS, `${r.median.toFixed(2)} ms > budget ${BUDGET_MS} ms`);
    await run([255, 255, 255]);
  } finally {
    chrome.kill();
  }
});
