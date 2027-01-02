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
// The rewrites below match TypeDoc's own markup, so fail the build when an upgrade changes it.
const must = (html, pattern, replacement) => {
  const found = typeof pattern === "string" ? html.includes(pattern) : pattern.test(html);
  if (!found) throw new Error(`relative-links: ${pattern} no longer matches TypeDoc's output`);
  return html.replace(pattern, replacement);
};
const shaped = new Set();
// A demo page's player box has the terminal player's shape, known before any script runs: the player draws
// cols + 2 by rows + 1 cells of 0.6 by 1.333 em. Each cast's first line holds cols and rows.
const ratio = (slug) => {
  const { width: cols, height: rows } = JSON.parse(readFileSync(`site/casts/${slug}.cast`, "utf8").split("\n", 1)[0]);
  shaped.add(slug);
  return (((rows + 1) * 1.333) / ((cols + 2) * 0.6)).toFixed(4);
};
for (const f of readdirSync(out, { recursive: true }).filter((f) => f.endsWith(".html"))) {
  const file = join(out, f);
  let html = readFileSync(file, "utf8")
    .replace(new RegExp(`(?<!rel="canonical" )(href|src)="${esc}([^"#?]*)`, "g"), (_, attr, path) => {
      const rel = relative(dirname(f), path || "index.html") || "index.html";
      return `${attr}="${rel.split("\\").join("/")}`;
    })
    .replace(/(<meta name="description" content=")[^"]*/, (_, tag) => tag + description.replaceAll('"', "&quot;"));
  // TypeDoc hides the entire body for up to 500ms while navigation.js loads, making the page look blank.
  html = must(html, /document\.body\.style\.display="none";setTimeout\([^<]+(?=<\/script>)/, "");
  // The theme follows the OS, so the sidebar has no Settings panel. A theme stored by an earlier visit is ignored.
  html = must(html, 'localStorage.getItem("tsd-theme") || "os"', '"os"');
  html = must(html, /<div class="tsd-navigation settings">[\s\S]*?<\/details>\s*<\/div>/, "");
  if (f === "index.html") {
    html = must(html, "</head>", '<link rel="preload" as="image" href="media/remotion-ascii-hero.jpg" fetchpriority="high"/></head>');
    html = must(html, '<img src="media/remotion-ascii-hero.jpg"', '<img src="media/remotion-ascii-hero.jpg" width="1200" height="800" fetchpriority="high" decoding="sync"');
  }
  if (f.startsWith("documents") && /^<p><a href="[^"]*\.cast">/m.test(html)) {
    html = html.replace(/^<p>(?=<a href="[^"]*?([\w-]+)\.cast">)/gm, (_, slug) => `<p style="--ratio:${ratio(slug)}">`);
  }
  writeFileSync(file, html);
}
const unshaped = readdirSync("site/casts").filter((f) => f.endsWith(".cast") && !shaped.has(f.slice(0, -5)));
if (unshaped.length) throw new Error(`relative-links: no player box shape set for ${unshaped.join(", ")}`);
