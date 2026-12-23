import { config as remotion } from "@remotion/eslint-config-flat";
import tseslint from "typescript-eslint";

// One config for the whole repo. The Remotion rules apply only to the demo scenes, since the library is not a Remotion project.
export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/out/**", "docs-site/**", "src/atlas.ts", "examples/ratatui-cast/**"] },
  { files: ["src/**/*.{ts,tsx}", "test/**/*.ts"], extends: [tseslint.configs.recommended] },
  { files: ["test/**/*.ts"], rules: { "@typescript-eslint/no-explicit-any": "off" } }, // CDP replies and child-process errors are untyped,
  ...remotion.map((c) => ({ ...c, files: ["examples/demos/src/**/*.{ts,tsx}"] })),
);
