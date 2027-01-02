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
  let html = readFileSync(file, "utf8")
    .replace(new RegExp(`(?<!rel="canonical" )(href|src)="${esc}([^"#?]*)`, "g"), (_, attr, path) => {
      const rel = relative(dirname(f), path || "index.html") || "index.html";
      return `${attr}="${rel.split("\\").join("/")}`;
    })
    .replace(/(<meta name="description" content=")[^"]*/, (_, tag) => tag + description.replaceAll('"', "&quot;"))
    // TypeDoc hides the entire body for up to 500ms while navigation.js loads, making the page look blank.
    .replace(/document\.body\.style\.display="none";setTimeout\([^<]+(?=<\/script>)/, "")
    // The theme follows the OS, so the sidebar has no Settings panel. A theme stored by an earlier visit is ignored.
    .replace('localStorage.getItem("tsd-theme") || "os"', '"os"')
    .replace(/<div class="tsd-navigation settings">[\s\S]*?<\/details>\s*<\/div>/, "");
  if (f === "index.html") {
    html = html
      .replace("</head>", '<link rel="preload" as="image" href="media/remotion-ascii-hero.jpg" fetchpriority="high"/></head>')
      .replace('<img src="media/remotion-ascii-hero.jpg"', '<img src="media/remotion-ascii-hero.jpg" width="1200" height="800" fetchpriority="high" decoding="sync"');
  }
  writeFileSync(file, html);
}
