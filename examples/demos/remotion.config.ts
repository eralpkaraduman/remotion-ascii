import path from "node:path";
import { Config } from "@remotion/cli/config";

Config.setEntryPoint("src/index.tsx");
// WebGL for the 3D scene. CI machines have no GPU: swangle is ANGLE on SwiftShader, in software.
Config.setChromiumOpenGlRenderer(process.env.CI ? "swangle" : "angle");
// remotion-ascii is linked from the repo root. Make it use this project's remotion, react and zod, so there is one copy of each.
const dedupe = Object.fromEntries(["remotion", "react", "react-dom", "zod"].map((m) => [m, path.dirname(require.resolve(`${m}/package.json`))]));
Config.overrideBundlerConfig((c) => ({ ...c, resolve: { ...c.resolve, alias: { ...c.resolve?.alias, ...dedupe } } }));
