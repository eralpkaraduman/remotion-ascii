// Writes docs/cli.md, docs/guide.md and docs/home.md from the CLI --help, README.md and site/home.md.
// Generated files stay in gitignored docs/, so shared text lives once in README.md and never drifts.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const help = execFileSync(process.execPath, ["bin/remotion-ascii.mjs", "--help"], { encoding: "utf8" });
const readme = readFileSync("README.md", "utf8");

const sliceBetween = (text, start, end) => {
  const a = text.match(start), b = text.indexOf(end, a ? a.index + a[0].length : 0);
  if (!a || b < 0) throw new Error(`README.md is missing expected section boundary before "${end}"`);
  return text.slice(a.index + a[0].length, b).trim();
};
const sections = {
  intro: sliceBetween(readme, /^Documentation \(API and CLI\):.*\n+/m, "\n## Install"),
  "install-use": sliceBetween(readme, /(?=\n## Install\n)/, "\n## Studio preview"),
};

const home = readFileSync("site/home.md", "utf8")
  .replace(/<!-- include:README\.md#([^>\s]+) -->/g, (_, key) => {
    if (!sections[key]) throw new Error(`Unknown README include: ${key}`);
    return sections[key];
  })
  .replaceAll("](./posts/", "](../site/posts/")
  .replaceAll("](./casts/", "](../site/casts/")
  .replaceAll("](../docs/", "](./");

if (/<!-- include:/.test(home)) throw new Error("site/home.md has an unrecognized include directive");

mkdirSync("docs", { recursive: true });
writeFileSync("docs/cli.md", `---\ntitle: CLI\ngroup: Guides\n---\n\n# CLI\n\nOutput of \`npx remotion-ascii --help\`:\n\n\`\`\`\n${help.trimEnd()}\n\`\`\`\n`);
// The README doubles as the site's Guide page; GitHub would show front matter as a table, so add it only here.
writeFileSync("docs/guide.md", `---\ntitle: Guide\ngroup: Guides\n---\n\n${readme.replaceAll("](LICENSE)", "](../LICENSE)").replace(/^Documentation \(API and CLI\):.*\n\n/m, "")}`);
writeFileSync("docs/home.md", home);
