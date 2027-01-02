// Safari and Firefox lack HTML-in-canvas, so there Studio previews the scene's canvases and SVGs. This opens the
// SvgProbe scene in Playwright's builds of both and fails if the ASCII preview does not show its layers.
// Usage: node scripts/preview-check.mjs [firefox|webkit...]   (first: npx playwright install firefox webkit)
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as playwright from "playwright";

const site = mkdtempSync(join(tmpdir(), "preview-"));
execFileSync("npx", ["remotion", "bundle", "src/index.tsx", "--out-dir", site, "--log=error"], { cwd: join(import.meta.dirname, "..", "examples", "demos"), stdio: "inherit" });
// Studio is a single page: any path that is not a file gets index.html.
const server = createServer((req, res) => {
  let file = join(site, new URL(req.url, "http://x").pathname);
  if (!existsSync(file) || !statSync(file).isFile()) file = join(site, "index.html");
  res.setHeader("content-type", { js: "text/javascript", html: "text/html", css: "text/css" }[file.split(".").pop()] ?? "application/octet-stream");
  res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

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
  const result = { red: mean(0, 0, 160, 96), gap: mean(160, 0, 80, 96), green: mean(240, 0, 80, 96), faded: mean(0, 96, 160, 96), white: mean(160, 96, 160, 96) };
  return result.white[0] ? result : null;
};

let failed = false;
for (const name of process.argv.slice(2).length ? process.argv.slice(2) : ["firefox", "webkit"]) {
  const browser = await playwright[name].launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/?/SvgProbe`); // a bundled Studio reads the composition from the query
  const got = await page.waitForFunction(areas, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
  const ok = got && got.red[0] > 5 && got.red[1] < 2 && got.green[1] > 20 && got.green[0] < 2 && got.gap.every((v) => v < 2) && got.faded[0] > 0 && got.faded[0] < got.white[0] * 0.7;
  console.log(`${name} ${browser.version()}: ${ok ? "ok" : "FAILED"} ${JSON.stringify(got)}`);
  failed ||= !ok;
  await browser.close();
}
server.close();
rmSync(site, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
