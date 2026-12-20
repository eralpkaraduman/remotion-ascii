# remotion-ascii

Render any Remotion composition as ASCII. `<Ascii.Composition>` redraws a scene as glyphs, picking for each cell the glyph whose shape matches best.

- Remotion Studio shows the ASCII live while you edit.
- One CLI command writes an asciicast v2 `.cast` file for terminals and TUI apps.
- Social presets also write an ASCII MP4.

## Install

```
npm i github:eralpkaraduman/remotion-ascii
```

It needs Remotion 4.0.550 or later and zod 4 (`npx remotion add zod`). Playing a `.cast` needs asciinema (`brew install asciinema`), which does not run on Windows.

## Use

Use `<Ascii.Composition>` in place of `<Composition>`. It takes the same props:

```tsx
import * as Ascii from "remotion-ascii";

<Ascii.Composition id="Intro" component={Intro} defaultProps={{ ascii: true }} width={1280} height={768} fps={30} durationInFrames={90} />
```

Keep the `Ascii.` prefix and write `defaultProps` inline. Studio needs both to find the composition and save prop changes.

Studio shows an `ascii` checkbox in the props panel. Untick it to see the scene without ASCII. A `schema` you pass gets the checkbox added.

Render from the project root:

```
npx remotion-ascii <CompositionId> --preset <name> [--loops N] [--out DIR]
```

After a render from Studio's render button, run `npx remotion-ascii join <CompositionId>` to join its frames into `out/<CompositionId>.cast`.

| Preset | Grid | Output |
| --- | --- | --- |
| `tui` | 80x24 | `.cast` only |
| `tui-small` | 60x15 | `.cast` only |
| `square` | 120x60 | `.cast` and 1080x1080 MP4 |
| `portrait` | 120x75 | `.cast` and 1080x1350 MP4 |
| `vertical` | 90x80 | `.cast` and 1080x1920 MP4 |
| `landscape` | 160x45 | `.cast` and 1920x1080 MP4 |

`--loops N` adds an `-Nx.mp4` copy for platforms that play a video once. Default `--out` is `out/`. The command prints a preview line that checks the window size and runs `asciinema play --loop <file.cast>`. In the player, Space pauses, `.` steps a frame and Ctrl+C quits.

## Rules for scenes

The preset overrides width and height, so a scene must hold up at every aspect ratio.

- Take positions, font sizes and particle sizes from `width` and `height` in `useVideoConfig()`.
- Use a dark background. Bright pixels become dense glyphs like `@`, so a light background floods the frame.
- Drive all motion from `frame / durationInFrames`. The last frame then leads into the first, and the loop is invisible.
- Use big, high-contrast shapes. A cell covers about 8x16 px of the scene, so smaller detail disappears.
- Put a black plate behind text that sits over a busy background.
- For `@remotion/three` scenes, add `Config.setChromiumOpenGlRenderer("angle")` to `remotion.config.ts`.

## Browsers

In Chrome, remotion-ascii captures the scene with HTML-in-canvas, so any HTML works. CLI renders always use Chrome.

Other browsers preview the scene's `<canvas>` elements as ASCII, and the HTML around them is not converted. WebGL scenes need to keep their image for this, for example `<ThreeCanvas gl={{ preserveDrawingBuffer: true }}>`. A scene without a canvas shows unchanged.

## Fonts

No font is bundled. The terminal font draws the glyphs of a `.cast`. The MP4 uses the system's default monospace font.

## Playing a `.cast` in an app

For ratatui, see the example at https://github.com/eralpkaraduman/remotion-ascii/tree/main/examples/ratatui-cast. It loads the file with `Cast::load` and draws `cast.frame_at(elapsed)`. For the web, use the `asciinema-player` npm package.
