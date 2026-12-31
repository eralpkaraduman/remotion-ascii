# remotion-ascii

Documentation (API and CLI): https://eralpkaraduman.github.io/remotion-ascii/

![Spinning ASCII Earth](https://github.com/eralpkaraduman/remotion-ascii/releases/download/earth-gif/earth.gif)

CI renders this loop from the [Earth demo](https://github.com/eralpkaraduman/remotion-ascii/tree/main/examples/demos).

Render any Remotion composition as ASCII. `ascii()` redraws a scene as glyphs, picking for each cell the glyph whose shape matches best.

- Remotion Studio shows the ASCII live while you edit.
- One CLI command writes an asciicast v2 `.cast` file for terminals and TUI apps.
- Social presets also write an ASCII MP4.

## Install

```
npm i github:eralpkaraduman/remotion-ascii
```

Releases are also on the GitHub npm registry. GitHub asks for a token with `read:packages` there, even for public packages. Add this to the project's `.npmrc`:

```
@eralpkaraduman:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

Then install it under its short name, so imports and `npx remotion-ascii` stay the same:

```sh
npm i remotion-ascii@npm:@eralpkaraduman/remotion-ascii
```

It needs Remotion 4.0.550 or a later 4.0 release, and zod 4 (`npx remotion add zod`). Playing a `.cast` needs asciinema (`brew install asciinema`), which does not run on Windows.

## Use

Wrap the scene with `ascii()` and add `asciiSchema` where the composition is registered:

```tsx
import { Composition } from "remotion";
import { ascii, asciiSchema } from "remotion-ascii";

<Composition id="Intro" component={ascii(Intro)} schema={asciiSchema} defaultProps={{ ascii: true, asciiColors: "truecolor" }} width={1280} height={768} fps={30} durationInFrames={90} />
```

Studio shows an `ascii` checkbox in the props panel. Untick it to see the scene without ASCII. With your own schema, use `mySchema.extend(asciiSchema.shape)`. Write `defaultProps` inline so Studio can save changes to it. Add `asciiColumns: 80` to `defaultProps` to set the grid width in cells. Studio then shows it as a number field. Rows follow from the frame's shape, with cells twice as tall as wide. Without it, each cell is 8x16 px. The CLI presets set their own grid.

Keep compositions small for a fast preview. Capture cost grows with the pixel count, and the ASCII grid needs only 8x16 px per cell. For an 80x24 terminal intro, use 640x384.

The Studio preview converts and draws on the GPU (WebGL2). Renders convert on the CPU, so the `.cast` output never depends on the GPU.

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
- The `color` prop takes `[r, g, b]`. In CSS, use `rgb()`, hex, named or `hsl()` colors. `oklch()`, `lab()` and `color()` throw a TypeError.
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

`cols` and `rows` set the size in cells, border included. `border` is `"round"` (default), `"square"` or `"double"`. The inside stays transparent, so the scene shows through. Add `fill` to cover it with the background color, for text over busy scenery. Children are laid out with CSS inside the border. Like `<AsciiText>`, it takes `style` and `className`, or `x` and `y` for a fixed cell. Draw other shapes in the scene itself.

## Background and colors

`asciiBackground: [255, 255, 255]` in `defaultProps` sets the scene's background, default black. Pixels that differ from it become glyphs, and the ASCII is drawn on it. `asciiColors` picks the terminal color mode: `"truecolor"` (default), `"256"`, `"16"` or `"none"`. The modes `256` and `16` snap each cell to the nearest xterm color and skip colors too close to the background. `none` writes no color escapes, only black or white text by background.

The CLI flags `--bg 255,255,255` and `--colors 16` override both. The `.cast` header carries the background as an asciicast theme, so players draw it. Each flag also adds a suffix to the file name, for example `Intro-square-16-bgffffff.cast`.

`16` is a compatibility mode for limited terminals. Muted colors turn grey in it, so prefer `truecolor` or `256`.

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
- Glyph weight follows brightness, so a dark or saturated fill such as pure red draws as thin glyphs. Use bright colors for shapes that should read as solid.
- Put a plate in the background color behind text that sits over a busy background.
- For `@remotion/three` scenes, add `Config.setChromiumOpenGlRenderer("angle")` to `remotion.config.ts`.

## Browsers

In Chrome, remotion-ascii captures the scene with HTML-in-canvas, so any HTML works. CLI renders always use Chrome.

Other browsers preview the scene's `<canvas>` elements as ASCII, and the HTML around them is not converted. WebGL scenes need to keep their image for this, for example `<ThreeCanvas gl={{ preserveDrawingBuffer: true }}>`. A scene without a canvas shows unchanged.

## Fonts

No font is bundled. The terminal font draws the glyphs of a `.cast`. The MP4 uses the system's default monospace font.

## Playing a `.cast` in an app

For ratatui, see the example at https://github.com/eralpkaraduman/remotion-ascii/tree/main/examples/ratatui-cast. It loads the file with `Cast::load` and draws `cast.frame_at(elapsed)`. For the web, use the `asciinema-player` npm package.

## License

MIT. See [LICENSE](LICENSE).
