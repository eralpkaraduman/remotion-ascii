# ascii-test

Test scenes for remotion-ascii. It uses the library from the repo root through the pnpm workspace.

- `Intro` is a spinning globe.
- `Beach` is a looping sunset, night and sunrise with a clock in the corner.

From the repo root run `pnpm install`. Then, in this folder:

```console
pnpm run dev                                        # Remotion Studio
pnpm run ascii -- Beach --preset landscape --cols 56  # .cast and MP4 in out/
pnpm run lint                                       # Remotion version check, eslint and tsc
```
