// Writes docs/cli.md, docs/guide.md and docs/home.md from the CLI --help, README.md and site/home.md.
// Generated files stay in gitignored docs/, so shared text lives once in README.md and never drifts.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const help = execFileSync(process.execPath, ["bin/remotion-ascii.mjs", "--help"], { encoding: "utf8" });
const readme = readFileSync("README.md", "utf8");

const extractSection = (source, key) => {
  if (key === "intro") {
    const match = source.match(/<!-- intro -->\n([\s\S]*?)\n<!-- \/intro -->/);
    if (!match) throw new Error('README.md is missing "<!-- intro -->" markers');
    return match[1].trim();
  }
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp(`(?:^|\\n)(## ${escaped}\\n[\\s\\S]*?)(?=\\n## |$)`));
  if (!match) throw new Error(`README.md has no "## ${key}" section`);
  return match[1].trim();
};

const home = readFileSync("site/home.md", "utf8")
  .replace(/<!-- include:README\.md#([^>\s]+) -->/g, (_, key) => extractSection(readme, key))
  .replaceAll("](./posts/", "](../site/posts/")
  .replaceAll("](./casts/", "](../site/casts/")
  .replaceAll("](../docs/", "](./");

if (/<!-- include:/.test(home)) throw new Error("site/home.md has an unrecognized include directive");

mkdirSync("docs", { recursive: true });
writeFileSync("docs/cli.md", `---\ntitle: CLI\ngroup: Guides\n---\n\n# CLI\n\nOutput of \`npx remotion-ascii --help\`:\n\n\`\`\`\n${help.trimEnd()}\n\`\`\`\n`);
// The README doubles as the site's Guide page; GitHub would show front matter as a table, so add it only here.
writeFileSync("docs/guide.md", `---\ntitle: Guide\ngroup: Guides\n---\n\n${readme.replaceAll("](LICENSE)", "](../LICENSE)").replace(/^Documentation \(API and CLI\):.*\n\n/m, "")}`);
writeFileSync("docs/home.md", home);
