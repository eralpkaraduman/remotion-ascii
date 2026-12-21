import { fileURLToPath } from "node:url";
// node --test: every flag the CLI parses must appear in its --help, so the generated CLI docs stay complete.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("--help lists every parsed flag", () => {
  const bin = new URL("../bin/remotion-ascii.mjs", import.meta.url);
  const options = readFileSync(bin, "utf8").match(/options: \{([\s\S]*?)\n  \},/)![1];
  const flags = [...options.matchAll(/^\s+"?([\w-]+)"?: \{/gm)].map((m) => m[1]);
  assert.ok(flags.length > 0, "found the parseArgs options");
  const help = execFileSync(process.execPath, [fileURLToPath(bin), "--help"], { encoding: "utf8" });
  for (const f of flags) assert.match(help, new RegExp(`--${f}\\b`), `--${f} missing from --help`);
});
