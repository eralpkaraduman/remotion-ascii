// Writes docs/cli.md from the CLI's own --help, so the CLI page cannot drift from the code.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const help = execFileSync(process.execPath, ["bin/remotion-ascii.mjs", "--help"], { encoding: "utf8" });
mkdirSync("docs", { recursive: true });
writeFileSync("docs/cli.md", `---\ntitle: CLI\ngroup: Guides\n---\n\n# CLI\n\nOutput of \`npx remotion-ascii --help\`:\n\n\`\`\`\n${help.trimEnd()}\n\`\`\`\n`);
// The README doubles as the site's Guide page; GitHub would show front matter as a table, so add it only here.
writeFileSync("docs/guide.md", `---\ntitle: Guide\ngroup: Guides\n---\n\n${readFileSync("README.md", "utf8").replaceAll("](LICENSE)", "](../LICENSE)").replace(/^Documentation \(API and CLI\):.*\n\n/m, "")}`);
