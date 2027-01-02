// Renders examples/demos' StaleProbe and fails if any cast frame shows another frame's picture.
// Also renders BoxProbe and fails if an <AsciiBox> does not show its children on the right cells.
// Usage: node scripts/stale-check.mjs [concurrency...]   (default: 1 and 100%, one tab and one per core)
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = join(import.meta.dirname, "..", "examples", "demos");
const parts = join(cwd, "out", "StaleProbe", "ascii-cast");
let failed = false;
for (const c of process.argv.slice(2).length ? process.argv.slice(2) : ["1", "100%"]) {
  rmSync(parts, { recursive: true, force: true });
  const video = join(mkdtempSync(join(tmpdir(), "probe-")), "probe.mp4");
  execFileSync("npx", ["remotion", "render", "StaleProbe", video, `--concurrency=${c}`, "--log=error"], { cwd, stdio: "inherit" });
  const files = readdirSync(parts).sort();
  const bad = [];
  for (const f of files) {
    const frame = parseInt(f, 10);
    const [, , s] = JSON.parse(readFileSync(join(parts, f), "utf8").trim().split("\n").at(-1));
    const rows = s.replace(/^\x1b\[(2J\x1b\[)?H/, "").split("\r\n");
    const row = rows[rows.length >> 1];
    let shown = 0;
    for (let i = 0; i < 8; i++) shown = (shown << 1) | (row[i * 4 + 2] !== " " ? 1 : 0);
    if (shown !== frame % 256) bad.push(`${frame} showed ${shown}`);
  }
  console.log(`concurrency ${c}: ${files.length} frames, ${bad.length} stale${bad.length ? `: ${bad.slice(0, 10).join(", ")}` : ""}`);
  if (bad.length || files.length !== 240) failed = true;
}
rmSync(join(cwd, "out", "StaleProbe"), { recursive: true, force: true });

const boxes = join(cwd, "out", "BoxProbe");
rmSync(boxes, { recursive: true, force: true });
execFileSync("npx", ["remotion", "still", "BoxProbe", join(mkdtempSync(join(tmpdir(), "probe-")), "boxes.png"), "--log=error"], { cwd, stdio: "inherit" });
const [, , screen] = JSON.parse(readFileSync(join(boxes, "ascii-cast", "000000.txt"), "utf8").trim().split("\n").at(-1));
const lines = screen.replace(/^\x1b\[(2J\x1b\[)?H/, "").split("\r\n");
for (const [row, text] of [[1, "AT-CELL"], [5, "AT-FILL"], [9, "BY-CSS"]]) {
  const plain = lines[row].replace(/\x1b\[[0-9;]*m/g, ""), white = !lines[row].includes("38;2;0;0;0m");
  if (!plain.startsWith(`\u2502${text}`) || !white) failed = true;
  console.log(`box on row ${row}: ${plain.startsWith(`\u2502${text}`) && white ? "ok" : `expected white ${text}, got ${JSON.stringify(plain)}`}`);
}
rmSync(boxes, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
