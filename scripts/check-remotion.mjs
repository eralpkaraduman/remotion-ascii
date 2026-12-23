// Fails when any Remotion package is not the pinned version. `npm audit fix --force` downgrades them.
import { readFileSync } from "node:fs";
const PIN = "4.0.550";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const bad = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })
  .filter(([n]) => n === "remotion" || n.startsWith("@remotion/"))
  .flatMap(([n, spec]) => {
    const got = JSON.parse(readFileSync(`node_modules/${n}/package.json`, "utf8")).version;
    return spec === PIN && got === PIN ? [] : [`${n}: package.json ${spec}, installed ${got}`];
  });
if (bad.length) {
  console.error(`Remotion packages must be ${PIN}:\n  ${bad.join("\n  ")}`);
  process.exit(1);
}
