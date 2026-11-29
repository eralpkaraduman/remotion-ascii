// Install the ASCII pipeline into a Remotion project. Safe to re-run: it overwrites the pipeline files.
//   node <skill>/scripts/setup.mjs [project-dir=.]
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const proj = process.argv[2] ?? ".";
const tpl = join(dirname(fileURLToPath(import.meta.url)), "..", "template");
const pkgPath = join(proj, "package.json");
const fail = (msg) => { console.error(msg); process.exit(1); };

if (!existsSync(pkgPath)) fail(`${pkgPath} not found. Run this in a Remotion project.`);
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
if (!pkg.dependencies?.remotion && !pkg.devDependencies?.remotion) fail("package.json has no remotion dependency.");

cpSync(join(tpl, "ascii"), join(proj, "ascii"), { recursive: true });
cpSync(join(tpl, "src-ascii"), join(proj, "src", "ascii"), { recursive: true });
execFileSync("npm", ["pkg", "set", "scripts.ascii=node ascii/render.mjs"], { cwd: proj });

const gi = join(proj, ".gitignore");
if (!existsSync(gi) || !readFileSync(gi, "utf8").includes(".ascii-work")) appendFileSync(gi, "\n# remotion-ascii working files\n.ascii-work\n");

// Register <AsciiCompositions /> in the root component.
const root = join(proj, "src", "Root.tsx");
let manual = "";
if (!existsSync(root)) manual = "src/Root.tsx not found.";
else {
  let s = readFileSync(root, "utf8");
  if (!s.includes("AsciiCompositions")) {
    const lastImport = [...s.matchAll(/^import .*;$/gm)].at(-1);
    const close = s.lastIndexOf("</>");
    if (!lastImport || close < 0) manual = "Could not find the imports or the closing </> in src/Root.tsx.";
    else {
      s = s.slice(0, close) + "  <AsciiCompositions />\n    " + s.slice(close);
      const at = lastImport.index + lastImport[0].length;
      s = s.slice(0, at) + '\nimport { AsciiCompositions } from "./ascii/AsciiCompositions";' + s.slice(at);
      writeFileSync(root, s);
    }
  }
}

// The JSON import in AsciiCompositions.tsx needs resolveJsonModule for tsc.
const tsc = join(proj, "tsconfig.json");
if (existsSync(tsc)) {
  const t = readFileSync(tsc, "utf8");
  if (!t.includes("resolveJsonModule")) writeFileSync(tsc, t.replace(/"compilerOptions"\s*:\s*{/, '"compilerOptions": {\n    "resolveJsonModule": true,'));
}

const has = (cmd) => { try { execFileSync(cmd, [cmd === "ffmpeg" ? "-version" : "--version"], { stdio: "ignore" }); return true; } catch { return false; } };
const missing = ["ffmpeg", "asciinema"].filter((c) => !has(c));

console.log("remotion-ascii installed.");
if (manual) console.log(`\nACTION NEEDED: ${manual}\nAdd this import and render <AsciiCompositions /> inside your root fragment:\n  import { AsciiCompositions } from "./ascii/AsciiCompositions";`);
if (missing.length) console.log(`\nMISSING TOOLS: ${missing.join(", ")}\n  macOS: brew install ${missing.join(" ")}\n  Linux: use your package manager (asciinema also installs with: cargo install --locked asciinema)`);
