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

test("--preset, --cols and --loops reject bad values before rendering", () => {
  const bin = fileURLToPath(new URL("../bin/remotion-ascii.mjs", import.meta.url));
  for (const [args, msg] of [[["--preset", "bogus"], /--preset must be one of tui.*Got "bogus"/], [["--preset", "toString"], /--preset must be one of/], [["--cols", "abc"], /--cols must be/], [["--cols", "0"], /--cols must be/], [["--loops", "x"], /--loops must be/]] as const) {
    try { execFileSync(process.execPath, [bin, "X", ...args], { encoding: "utf8", stdio: "pipe" }); assert.fail("should exit 1"); }
    catch (e: any) { assert.equal(e.status, 1); assert.match(e.stderr, msg); }
  }
});

test("--bg and --colors reject bad values before rendering", () => {
  const bin = fileURLToPath(new URL("../bin/remotion-ascii.mjs", import.meta.url));
  for (const [args, msg] of [[["--bg", "#ffffff"], /use R,G,B/], [["--bg", "256,0,0"], /R,G,B/], [["--colors", "8"], /truecolor, 256, 16 or none/]] as const) {
    try { execFileSync(process.execPath, [bin, "X", ...args], { encoding: "utf8", stdio: "pipe" }); assert.fail("should exit 1"); }
    catch (e: any) { assert.equal(e.status, 1); assert.match(e.stderr, msg); }
  }
});
