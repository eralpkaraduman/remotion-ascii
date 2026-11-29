---
name: remotion-ascii
description: ASCII animation from a Remotion composition. Renders an asciicast (.cast) terminal animation and an ASCII MP4. Use for ASCII or terminal animations, .cast files, social media ASCII videos, and intro animations for TUI apps such as ratatui.
---

# remotion-ascii

The pipeline renders a composition, turns each 8x16 px cell into the glyph whose shape matches best, and writes asciicast v2. Social presets also draw the `.cast` back into an MP4.

## 1. Setup, once per project

Check for `src/ascii/AsciiCompositions.tsx` in the Remotion project. If it is missing, run from the project root:

```
node <this skill>/scripts/setup.mjs .
```

Done when the output says `remotion-ascii installed.` with no `ACTION NEEDED` block. If it lists `MISSING TOOLS`, ask the user to install them (`brew install asciinema ffmpeg` on macOS). Both are required. asciinema does not run on Windows.

## 2. Write the composition

The preset overrides width and height, so the scene must hold up at every aspect ratio. Every composition follows these rules:

- **Size from `useVideoConfig()`**: positions, font sizes and particle sizes come from `width` and `height`.
- **Dark background**: bright pixels become dense glyphs like `@`, so a light background floods the frame.
- **Seamless loop**: drive all motion from `frame / durationInFrames`, so the last frame leads into the first.
- **Big, high-contrast shapes**: a cell is 8x16 px of the scene, so detail below that disappears. Put a black plate behind text over a busy background.
- **3D**: `@remotion/three` scenes need `Config.setChromiumOpenGlRenderer("angle")` in `remotion.config.ts`.

Register the composition in `src/Root.tsx` like any other.

## 3. Render

```
npm run ascii -- <CompositionId> --preset <name> [--loops N] [--out DIR]
```

Pick the preset from the user's purpose. The list, with sizes and uses, is `PRESETS` in `ascii/render.mjs`. TUI presets write only the `.cast`. Social presets write the `.cast` and an MP4, and `--loops N` adds an `-Nx.mp4` copy. Default `--out` is `out/`.

## 4. Check the result

Done when you have looked at the output yourself:

- MP4: `ffmpeg -ss <sec> -i <file.mp4> -frames:v 1 -vf scale=540:-1 frame.png`, then view the PNG.
- `.cast` only: `asciinema convert -f txt <file.cast> -` prints the last screen as text.

## 5. Hand over the preview

Give the user the preview line that the render prints. They run it in their own terminal:

```
asciinema play --loop <file.cast>
```

Controls: Space pauses, `.` steps one frame while paused, Ctrl+C quits. Drop `--loop` to play once. The terminal needs 24-bit color and at least as many columns and rows as the preset.

## Reference

- **Fonts**: no font is bundled. In a terminal, the user's terminal font draws the glyphs. The MP4 uses the system's default monospace font. If the user asks about the look of the glyphs, explain this and suggest changing the terminal font.
- **Playing a `.cast` in an app**: for ratatui, follow `examples/ratatui-cast/` (load with `Cast::load`, draw `cast.frame_at(elapsed)`). For the web, use the `asciinema-player` npm package.
- **Changing the glyph set** (maintainers): edit `glyphs` in `src/ascii/glyphs.json`, run `node ascii/build-atlas.mjs`, then copy `ascii/atlas.png` and `src/ascii/glyphs.json` back into this skill's `template/`. The atlas font in `glyphs.json` must be installed on that machine. The render stops with an error while `glyphs` and the atlas disagree.
