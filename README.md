# remotion-ascii

![remotion-ascii: the words turn into ASCII and back](https://remotion-ascii.eralp.dev/media/remotion-ascii.gif)

Documentation (API and CLI): https://remotion-ascii.eralp.dev/

Render any Remotion composition as ASCII. `ascii()` redraws a scene as glyphs, picking for each cell the glyph whose shape matches best.

- Remotion Studio shows the ASCII live while you edit.
- One CLI command writes an asciicast v2 `.cast` file for terminals and TUI apps.
- Social presets also write an ASCII MP4.

## Install

```
npm i remotion-ascii
```

It needs Remotion 4.0.550 or a later 4.0 release, and zod 4 (`npx remotion add zod`). Playing a `.cast` needs asciinema (`brew install asciinema`), which does not run on Windows.

## Use

Wrap the scene with `ascii()` and add `asciiSchema` where the composition is registered:

```tsx
import { Composition } from "remotion";
import { ascii, asciiSchema } from "remotion-ascii";

<Composition id="Intro" component={ascii(Intro)} schema={asciiSchema} defaultProps={{ ascii: true, asciiColors: "truecolor" }} width={1280} height={768} fps={30} durationInFrames={90} />
```

With your own schema, use `mySchema.extend(asciiSchema.shape)`.

Open Remotion Studio to see the ASCII live. Then render from the project root:

```
npx remotion-ascii <CompositionId> --preset <name>
```

## Agent prompt

Open a coding agent in an empty directory and paste this. It sets up a Remotion project with an ASCII demo scene and starts Remotion Studio. You need Node.js.

```text
Set up a new remotion-ascii project in this directory and start Remotion Studio.

1. This directory must be empty. If it is not, stop and ask me.
2. Scaffold Remotion here: npx create-video@latest --yes --blank .
3. Add the packages: npm i remotion-ascii, then npx remotion add zod
4. Add a placeholder scene: download https://raw.githubusercontent.com/eralpkaraduman/remotion-ascii/v0.2.1/examples/demos/src/Beach.tsx to src/Beach.tsx. In src/Root.tsx, render <BeachComposition /> from "./Beach" instead of the blank composition, and delete src/Composition.tsx.
5. Run npx tsc --noEmit and fix any error.
6. Start Studio so it keeps running in the background: npx remotion studio
7. Tell me the server is running, give me its local URL, and ask me what I want to build. Do not render anything.

When I answer, read node_modules/remotion-ascii/README.md and follow its scene rules.
```

For Remotion's own agent skills, see the [Remotion AI skills docs](https://www.remotion.dev/docs/ai/skills).

## Studio preview

![Remotion Studio playing a scene: the ascii checkbox is turned off and on, then asciiColumns changes](https://remotion-ascii.eralp.dev/media/studio.gif)

Studio shows an `ascii` checkbox in the props panel. Untick it to see the scene without ASCII. `asciiColumns`, `asciiBackground` and `asciiColors` are props too. Their `<undefined>` checkbox means the prop is not set and the default applies. Untick it to type a value. Write `defaultProps` inline so Studio can save changes to them.

`asciiColumns: 80` sets the grid width in cells, and Studio shows it as a number field. Rows follow from the frame's shape, with cells twice as tall as wide. Without it, each cell is 8x16 px. The CLI ignores it, because its presets set the grid.

Keep compositions small for a fast preview. Capture cost grows with the pixel count, and the ASCII grid needs only 8x16 px per cell. For an 80x24 terminal intro, use 640x384.

The Studio preview converts and draws on the GPU (WebGL2). Renders convert on the CPU, so the `.cast` output never depends on the GPU.

### Browsers

In a current Chrome (tested with 159), remotion-ascii captures the scene with HTML-in-canvas, so any HTML works. CLI renders always use Chrome.

Safari and Firefox preview the scene's `<canvas>` and `<svg>` elements as ASCII, including `@remotion/shapes`. Other HTML is not converted. Keep gradients and styles inside the `<svg>` that uses them. CSS classes and wrapper rotations are not carried over. Wrapper opacity applies to each source separately, so overlapping sources may look different. WebGL scenes need to keep their image for this, for example `<ThreeCanvas gl={{ preserveDrawingBuffer: true }}>`. A scene without a canvas or SVG shows unchanged.

## Export options

```
npx remotion-ascii <CompositionId> [--preset NAME] [--cols N] [--loops N] [--bg R,G,B] [--colors MODE] [--out DIR]
```

The command writes an asciicast v2 `.cast` file, and an MP4 for the social presets. The composition needs `ascii: true` in its `defaultProps`. Without it, the command stops after one test frame.

The preset sets the grid, so the CLI ignores the `asciiColumns` prop. Use `--cols` to change it. Casts grow with the grid and the length: the 14 second [Beach demo](https://remotion-ascii.eralp.dev/documents/Beach.html) is about 9 MB at `tui` and 32 MB at `square`.

| Preset | Grid | Output |
| --- | --- | --- |
| `tui` | 80x24 | `.cast` only |
| `tui-small` | 60x15 | `.cast` only |
| `square` (default) | 120x60 | `.cast` and 1080x1080 MP4 |
| `portrait` | 120x75 | `.cast` and 1080x1350 MP4 |
| `vertical` | 90x80 | `.cast` and 1080x1920 MP4 |
| `landscape` | 160x45 | `.cast` and 1920x1080 MP4 |

| Option | Effect | Prop in Studio |
| --- | --- | --- |
| `--cols N` | Scales the preset's grid to N columns and keeps its shape. The MP4 size stays the same. | `asciiColumns` |
| `--loops N` | Also writes an `-Nx.mp4` that repeats the video, for platforms that play it once. The `.cast` does not change. The `tui` presets write no MP4, so it has no effect there. | none |
| `--bg R,G,B` | Sets the scene background. | `asciiBackground` |
| `--colors MODE` | Sets the color mode: `truecolor`, `256`, `16` or `none`. | `asciiColors` |
| `--out DIR` | Sets the output directory, default `out/`. | none |

`--bg` and `--colors` override the props. Without them, the composition's props apply, then black and `truecolor`.

Files are named `<CompositionId>-<preset>`, plus a suffix for each of `--cols`, `--colors` and `--bg` that you pass. For example, `Intro-square-16-bgffffff.cast`.

The command prints a preview line that checks the window size and runs `asciinema play --loop <file.cast>`. In the player, Space pauses, `.` steps a frame and Ctrl+C quits. If your terminal is too small for the grid, `asciinema convert -f txt <file.cast> -` prints the final screen as text (asciinema 3+).

### Colors

![One frame in four color modes: truecolor and 256 on top, 16 and none below](https://remotion-ascii.eralp.dev/media/colors.png)

`truecolor` and `256` keep the scene's colors closest. `16` is a compatibility mode for limited terminals, and muted colors turn grey in it. `none` writes no color escapes.

### Background

![The same frame on a black and on a white background](https://remotion-ascii.eralp.dev/media/background.png)

Pixels that differ from the background become glyphs, so pale shapes disappear on white. This scene also picks a darker clock color on white, as [Background and colors](#background-and-colors) shows.

## Video (MP4)

The social presets write the MP4 at the size in the table above. The system's default monospace font draws the glyphs, so the video can look different between machines.

Studio's render button also works. It renders an ASCII video at the composition's own size, with its own `asciiColumns`. To get the `.cast` too, run:

```
npx remotion-ascii join <CompositionId> [--out DIR]
```

It writes `<CompositionId>.cast` from the frames in `out/<CompositionId>/ascii-cast/`, then deletes them. It ignores the other options.

## Text

`<AsciiText>` puts real text on the grid, such as a clock or a label. It is written into the `.cast` as characters, not converted from pixels.

```tsx
import { AsciiText } from "remotion-ascii";
<AsciiText x={1} y={1} text=" 06:00 sunrise " color={[255, 220, 120]} />
```

`x` and `y` are in cells, not pixels. Use single-width characters only. The text sits on the background color and covers the scene under it. Without `color`, the text is white on a dark background and black on a light one. Without ASCII it shows as plain text at the same place.

Leave out `x` and `y` to place the text with CSS instead. It then works like an inline element in the scene. Use it inside a scene wrapped with `ascii()`. In this example, `frame` comes from `useCurrentFrame()`.

```tsx
<div style={{ display: "flex", justifyContent: "center", transform: `translateY(${frame}px)`, opacity: frame / 30 }}>
  <AsciiText text="HAPPY NEW YEAR" style={{ color: "rgb(255, 200, 0)" }} />
</div>
```

- Position, layout, color, opacity and visibility apply, including a parent's. The text snaps to the grid. It centres on its CSS centre, in the row that holds that centre.
- Size, rotation and skew do not apply. Each character stays one cell.
- Opacity, and the alpha of an `rgba()` color, fade the color toward the background. `display: none` and `visibility: hidden` remove the text.
- Color follows CSS: `style.color` first, then the `color` prop and class rules, then the parent. With no color set anywhere, the text is black.
- The `color` prop takes `[r, g, b]`. In `style`, TypeScript accepts only `rgb()` strings with spaces, such as `"rgb(255, 80, 80)"`. Put hex, named or `hsl()` colors in a CSS class. `oklch()`, `lab()` and `color()` throw a TypeError.
- With `asciiColors` set to `"256"` or `"16"`, the color snaps to that palette.
- `<AsciiText>` is for letter-by-letter text, such as labels, captions, dialogue and terminal output. Draw shapes and large type in the scene itself, and let the ASCII conversion render them.
- Each `\n` in `text` starts a new row at the same column. Light box-drawing lines such as `─ │ ╭ ┼` join across cells in the video, for terminal-style frames.
- Where texts overlap, the one later in the scene's DOM covers the earlier one, with or without `x` and `y`. `zIndex` does not apply.
- `overflow: hidden` on a parent does not clip the text. Slice `text` or unmount the element instead.
- Spaces in `text` cover the scene too. Each element has one color.
- Text with opacity 0 covers nothing. Partly transparent text still covers its cells, because a cell cannot be see-through.
- Each `<AsciiText>` is an inline-flex box exactly as tall as its rows, so stacked lines need no wrappers, and a `transform` on it works. Its text sits where CSS puts the glyphs, so a stretched flex item stays left-aligned.
- Text moves in whole cells. For text at computed cells, `x` and `y` are simpler and skip measuring.
- TypeScript widens an `rgb()` string to `string` inside a plain object. Annotate it, for example `const RED: RgbString = "rgb(255, 80, 80)"`.
- `useAsciiOptions()` returns the grid size and cell size, for laying out text by cell.
- Characters that leave the frame are dropped.

### Boxes

`<AsciiBox>` draws a rectangle with box-drawing characters, written exactly into the `.cast`. Use it for frames, panels and terminal windows around text.

```tsx
import { AsciiBox, AsciiText } from "remotion-ascii";
<AsciiBox cols={30} rows={8} border="round" style={{ color: "rgb(150, 160, 190)" }}>
  <AsciiText text="$ npm test" />
</AsciiBox>
```

`cols` and `rows` set the size in cells, border included. With `x` and `y`, a parent with a CSS transform moves the content but not the border. `border` is `"round"` (default), `"square"` or `"double"`. The inside stays transparent, so the scene shows through. Add `fill` to cover it with the background color, for text over busy scenery. Children are laid out with CSS inside the border. Like `<AsciiText>`, it takes `style` and `className`, or `x` and `y` for a fixed cell. Draw other shapes in the scene itself.

## Background and colors

`asciiBackground: [255, 255, 255]` in `defaultProps` sets the scene's background, default black. Pixels that differ from it become glyphs, and the ASCII is drawn on it. `asciiColors` picks the terminal color mode, default `"truecolor"`. The modes `"256"` and `"16"` snap each cell to the nearest xterm color and skip colors too close to the background. `"none"` writes only black or white text, by background. The `.cast` header carries the background as an asciicast theme, so players draw it.

Scenes are not inverted for a light background. Read the options in the scene and pick colors that suit them:

```tsx
const { background, colors } = useAsciiOptions();
const label: [number, number, number] = background[1] < 128 ? [255, 220, 120] : [170, 80, 0];
```

## Rules for scenes

The preset overrides width and height, so a scene must hold up at every aspect ratio.

- Take positions, font sizes and particle sizes from `width` and `height` in `useVideoConfig()`.
- Give the scene the same background as `asciiBackground` (default black). Anything that differs from it becomes ink.
- Drive all motion from `frame / durationInFrames`. The last frame then leads into the first, and the loop is invisible.
- Use big, high-contrast shapes. A cell covers about 8x16 px of the scene, so smaller detail disappears.
- For large converted text, use wide letter spacing (1 to 2 cells between letters) and avoid tilting letters, so glyphs stay distinct and letter holes stay open.
- For brighter, clearer glyphs on video, use fewer columns (bigger cells) rather than pixel-dilation filters like `feMorphology`, which smear glyphs together at normal sizes and have no effect on `.cast` files.
- Glyph weight follows brightness, so a dark or saturated fill such as pure red draws as thin glyphs. Use bright colors for shapes that should read as solid.
- Put a plate in the background color behind text that sits over a busy background.
- For `@remotion/three` scenes, add `Config.setChromiumOpenGlRenderer("angle")` to `remotion.config.ts`.

## Fonts

No font is bundled. The terminal font draws the glyphs of a `.cast`.

## Playing a `.cast` in an app

For ratatui, see the example at https://github.com/eralpkaraduman/remotion-ascii/tree/main/examples/ratatui-cast. It loads the file with `Cast::load` and draws `cast.frame_at(elapsed)`. For the web, use the `asciinema-player` npm package.

To parse a `.cast` file directly in your own app:

- Read the file line by line as NDJSON. Line 1 is a JSON header object with `width` and `height`.
- Each remaining line is an asciicast v2 output event `[time, "o", data]`, where `time` is cumulative seconds from the start, and `data` redraws the full screen. Frame 0 starts with `\x1b[2J\x1b[H`, and later frames start with `\x1b[H`. Strip whichever prefix is present.
- Rows are separated by `\r\n`. Each row ends with `\x1b[0m`, except in `--colors none`.
- The last event has empty `data` (`""`). Use its timestamp as the loop duration, and skip drawing it.

To keep embedded `.cast` files small, use a `tui` preset (`tui` or `tui-small`), pass fewer `--cols`, or render with `--colors 256`.

## License

MIT. See [LICENSE](LICENSE). Remotion has its own [license](https://www.remotion.dev/docs/license), and some companies need a paid one.
