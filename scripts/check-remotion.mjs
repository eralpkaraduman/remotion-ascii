// Fails when a Remotion package drifts from the catalog pin in pnpm-workspace.yaml.
// `npm audit fix --force` and `pnpm audit --fix` would otherwise downgrade Remotion without notice.
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(f, "utf8");
const pin = read("pnpm-workspace.yaml").match(/^  remotion: (\S+)$/m)[1];
const bad = [];
for (const dir of [".", ...read("pnpm-workspace.yaml").matchAll(/^  - (\S+)$/gm).map((m) => m[1])]) {
  const pkg = JSON.parse(read(`${dir}/package.json`));
  for (const [n, spec] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    if (n !== "remotion" && !n.startsWith("@remotion/")) continue;
    const got = JSON.parse(read(`${dir}/node_modules/${n}/package.json`)).version;
    if (spec !== "catalog:" || got !== pin) bad.push(`${dir}: ${n} is "${spec}", installed ${got}`);
  }
}
if (bad.length) {
  console.error(`Remotion packages must use "catalog:" and be ${pin}:\n  ${bad.join("\n  ")}`);
  process.exit(1);
}
