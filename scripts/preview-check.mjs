// Safari and Firefox lack HTML-in-canvas, so there Studio previews the scene's canvases and SVGs. This opens the
// SvgProbe scene in Playwright's builds of both and fails if the ASCII preview does not show its layers.
// Usage: pnpm run preview-check [firefox|webkit...]   (first: pnpm exec playwright install firefox webkit)
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as playwright from "playwright";

// The average color of each area of the preview's canvas, or null while it has not drawn.
const areas = () => {
  const canvas = [...document.querySelectorAll("canvas")].filter((c) => c.width === 320 && c.height === 192 && c.offsetParent).at(-1);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  const mean = (x, y, w, h) => {
    const px = ctx.getImageData(x, y, w, h).data, sum = [0, 0, 0];
    for (let i = 0; i < px.length; i++) if (i % 4 < 3) sum[i % 4] += px[i];
    return sum.map((v) => Math.round(v / (w * h)));
  };
  const whitePixels = ctx.getImageData(180, 110, 40, 40).data;
  const glyphs = whitePixels.some((v, i) => i % 4 === 0 && v === 0) && whitePixels.some((v, i) => i % 4 === 0 && v > 200);
  const result = {
    red: mean(0, 0, 160, 96), gap: mean(160, 0, 40, 96), cyan: mean(200, 0, 40, 96),
    green: mean(240, 0, 40, 96), faded: mean(0, 96, 80, 96), white: mean(160, 96, 120, 96), glyphs,
    overlap: mean(90, 106, 60, 76),
  };
  return result.cyan[1] || result.white[0] ? result : null;
};

// Sample the displayed canvas during playback. Both markers alternate between cyan and yellow together.
const playback = async () => {
  const canvas = [...document.querySelectorAll("canvas")].find((c) => c.width === 320 && c.height === 192 && c.offsetParent);
  const ctx = canvas.getContext("2d");
  const marker = (x, y) => {
    const px = ctx.getImageData(x, y, 24, 32).data;
    let delta = 0;
    for (let i = 0; i < px.length; i += 4) delta += px[i] - px[i + 2];
    return Math.sign(delta);
  };
  let changes = 0, mismatches = 0, last = marker(208, 32);
  const end = performance.now() + 3000;
  while (performance.now() < end) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const current = marker(208, 32);
    if (current !== marker(288, 128)) mismatches++;
    if (current && current !== last) changes++;
    last = current;
  }
  return { changes, mismatches };
};

const check = async (browser, url) => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  // Model a decode that takes longer than one video frame, without slowing Studio's clock.
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this);
      if (this.src.startsWith("data:image/svg+xml")) await new Promise((resolve) => setTimeout(resolve, 125));
    };
  });
  await page.goto(url);
  const got = await page.waitForFunction(areas, null, { timeout: 30000 }).then((h) => h.jsonValue());
  const { red, gap, cyan, green, faded, white, glyphs, overlap } = got;
  const staticOk = red[0] > 5 && red[1] < 2 && red[2] < 2 && gap.every((v) => v < 2) &&
    cyan[0] < 2 && cyan[1] > 20 && cyan[2] > 20 && green[0] < 2 && green[1] > 20 && green[2] < 2 &&
    faded[0] > 0 && faded[0] < white[0] * 0.7 && glyphs &&
    overlap[0] < 2 && overlap[1] > 5 && overlap[2] < 2;
  // Use Studio's muted clock. Headless Firefox may have no audio device to drive its audio clock.
  await page.getByRole("button", { name: "Mute video", exact: true }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).waitFor({ timeout: 5000 });
  const motion = await page.evaluate(playback);
  const ok = staticOk && motion.changes >= 2 && motion.mismatches === 0;
  console.log(`${browser.browserType().name()} ${browser.version()}: ${ok ? "ok" : "FAILED"} ${JSON.stringify({ ...got, ...motion })}`);
  if (!ok) process.exitCode = 1;
};

const site = mkdtempSync(join(tmpdir(), "preview-"));
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const file = join(site, path === "/" ? "index.html" : path);
  if (!existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  res.setHeader("content-type", { js: "text/javascript", html: "text/html", css: "text/css" }[file.split(".").pop()] ?? "application/octet-stream");
  res.end(readFileSync(file));
});
try {
  execFileSync("pnpm", ["exec", "remotion", "bundle", "src/index.tsx", "--out-dir", site, "--log=error"], { cwd: join(import.meta.dirname, "..", "examples", "demos"), stdio: "inherit" });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/?/SvgProbe`; // bundled Studio reads the composition from the query
  const names = process.argv.slice(2);
  for (const name of names.length ? names : ["firefox", "webkit"]) {
    try {
      const browser = await playwright[name].launch();
      try { await check(browser, url); } finally { await browser.close(); }
    } catch (error) {
      console.error(`${name}: ${error.message}`);
      process.exitCode = 1;
    }
  }
} finally {
  server.close();
  rmSync(site, { recursive: true, force: true });
}
