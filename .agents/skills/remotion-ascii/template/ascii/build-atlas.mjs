// Maintainer-only: rebuild ascii/atlas.png after editing "glyphs" in src/ascii/glyphs.json.
//   node ascii/build-atlas.mjs
// Then copy ascii/atlas.png and src/ascii/glyphs.json back into the skill's template/ folder.
// The atlas font is "font" in glyphs.json; it must be installed on the machine that builds the atlas.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

execFileSync("npx", ["remotion", "still", "GlyphAtlas", "ascii/atlas.png"], { stdio: "inherit" });
const path = "src/ascii/glyphs.json";
const cfg = JSON.parse(readFileSync(path, "utf8"));
writeFileSync(path, JSON.stringify({ ...cfg, atlasFor: cfg.glyphs }, null, 2) + "\n");
console.log("atlas rebuilt for:", cfg.glyphs);
