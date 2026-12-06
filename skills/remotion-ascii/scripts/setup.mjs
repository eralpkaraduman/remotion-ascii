// Install the ASCII pipeline into a Remotion project. Safe to re-run: it overwrites the pipeline files.
//   node <skill>/scripts/setup.mjs [project-dir=.]
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const proj = process.argv[2] ?? ".";
const tpl = join(dirname(fileURLToPath(import.meta.url)), "..", "template");
const pkgPath = join(proj, "package.json");
const fail = (msg) => { console.error(msg); process.exit(1); };

if (!existsSync(pkgPath)) fail(`${pkgPath} not found. Run this in a Remotion project.`);
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const v = (pkg.dependencies?.remotion ?? pkg.devDependencies?.remotion ?? "").replace(/^[^\d]*/, "");
if (!v) fail("package.json has no remotion dependency.");
const [maj, , patch] = v.split(".").map(Number);
if (maj < 4 || (maj === 4 && patch < 534)) fail(`remotion ${v} is too old. <Ascii> needs 4.0.534 or later: npx remotion upgrade`);

cpSync(join(tpl, "ascii"), join(proj, "ascii"), { recursive: true });
cpSync(join(tpl, "src-ascii"), join(proj, "src", "ascii"), { recursive: true });
execFileSync("npm", ["pkg", "set", "scripts.ascii=node ascii/render.mjs"], { cwd: proj });

let hasAsciinema = true;
try { execFileSync("asciinema", ["--version"], { stdio: "ignore" }); } catch { hasAsciinema = false; }

console.log("remotion-ascii installed.");
if (!hasAsciinema) console.log("\nMISSING TOOLS: asciinema\n  macOS: brew install asciinema\n  Linux: use your package manager, or: cargo install --locked asciinema");
