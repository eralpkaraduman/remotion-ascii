/**
 * Note: When using the Node.JS APIs, the config file
 * doesn't apply. Instead, pass options directly to the APIs.
 *
 * All configuration options: https://remotion.dev/docs/config
 */

import path from "node:path";
import { Config } from "@remotion/cli/config";

Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);
Config.setChromiumOpenGlRenderer("angle"); // needed for the 3D scene
// remotion-ascii is linked from ../remotion-ascii. Follow the link so edits there rebuild, and make the
// package use this project's remotion and react, so there is one copy of each.
const dedupe = Object.fromEntries(["remotion", "react", "react-dom", "zod"].map((m) => [m, path.dirname(require.resolve(`${m}/package.json`))]));
Config.overrideBundlerConfig((c) => ({ ...c, resolve: { ...c.resolve, alias: { ...c.resolve?.alias, ...dedupe } } }));
