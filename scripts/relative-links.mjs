// Rewrites links to the site's own address into relative links, so the built site works at any host or path.
// TypeDoc writes navigationLinks, sidebarLinks and the footer verbatim, so they start out absolute.
// Canonical links stay absolute: search engines need the full address.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { root } from "../typedoc.config.mjs";

const out = "docs-site";
// TypeDoc hard-codes "Documentation for <name>" as every page's description.
const { description } = JSON.parse(readFileSync("package.json", "utf8"));
const esc = root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
for (const f of readdirSync(out, { recursive: true }).filter((f) => f.endsWith(".html"))) {
  const file = join(out, f);
  const html = readFileSync(file, "utf8").replace(new RegExp(`(?<!rel="canonical" )(href|src)="${esc}([^"#?]*)`, "g"), (_, attr, path) => {
    const rel = relative(dirname(f), path || "index.html") || "index.html";
    return `${attr}="${rel.split("\\").join("/")}`;
  });
  writeFileSync(file, html.replace(/(<meta name="description" content=")[^"]*/, (_, tag) => tag + description.replaceAll('"', "&quot;")));
}
