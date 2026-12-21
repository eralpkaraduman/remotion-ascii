// Writes docs/cli.md from the CLI's own --help, so the CLI page cannot drift from the code.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const help = execFileSync(process.execPath, ["bin/remotion-ascii.mjs", "--help"], { encoding: "utf8" });
mkdirSync("docs", { recursive: true });
writeFileSync("docs/cli.md", `---\ntitle: CLI\n---\n\n# CLI\n\nOutput of \`npx remotion-ascii --help\`:\n\n\`\`\`\n${help.trimEnd()}\n\`\`\`\n`);
