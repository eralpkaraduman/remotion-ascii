---
name: remotion-ascii
description: ASCII animation from a Remotion composition. Renders an asciicast (.cast) terminal animation and an ASCII MP4. Use for ASCII or terminal animations, .cast files, social media ASCII videos, and intro animations for TUI apps such as ratatui.
---

# remotion-ascii

`<Ascii>` wraps a scene and redraws it as glyphs, inside the composition. Each cell becomes the glyph whose shape matches best. Studio shows the ASCII live. One render writes the ASCII MP4 and the frames of an asciicast v2 `.cast`.

## 1. Setup, once per project

Check for `src/ascii/Ascii.tsx` in the Remotion project. If it is missing, run from the project root:

```
node <this skill>/scripts/setup.mjs .
```

Done when the output says `remotion-ascii installed.` If it lists `MISSING TOOLS`, ask the user to install asciinema. It is the only required tool, and it does not run on Windows. If setup says Remotion is too old, run `npx remotion upgrade`.

## 2. Write the composition

Wrap the scene in `<Ascii>` where it is registered:

```tsx
import { Ascii } from "./ascii/Ascii";
<Composition id="Intro" component={() => <Ascii><Intro /></Ascii>} width={960} height={960} fps={30} durationInFrames={90} />
```

The preset overrides width and height, so the scene must hold up at every aspect ratio. Every scene follows these rules:

- **Size from `useVideoConfig()`**: positions, font sizes and particle sizes come from `width` and `height`.
- **Dark background**: bright pixels become dense glyphs like `@`, so a light background floods the frame.
- **Seamless loop**: drive all motion from `frame / durationInFrames`, so the last frame leads into the first.
- **Big, high-contrast shapes**: a cell is about 8x16 px of the scene, so smaller detail disappears. Put a black plate behind text over a busy background.
- **3D**: `@remotion/three` scenes need `Config.setChromiumOpenGlRenderer("angle")` in `remotion.config.ts`.

Done when the user sees the ASCII look they want in Studio (`npm run dev`). Studio needs Chrome, because `<Ascii>` uses Chrome's HTML-in-canvas.

## 3. Render

```
npm run ascii -- <CompositionId> --preset <name> [--loops N] [--out DIR]
```

Pick the preset from the user's purpose. The list, with sizes and uses, is `PRESETS` in `ascii/render.mjs`. TUI presets write only the `.cast`. Social presets write the `.cast` and an MP4, and `--loops N` adds an `-Nx.mp4` copy. Default `--out` is `out/`.

## 4. Check the result

Done when you have looked at the output yourself:

- MP4: `npx remotion ffmpeg -ss <sec> -i <file.mp4> -frames:v 1 -vf scale=540:-1 frame.png`, then view the PNG.
- `.cast` only: `asciinema convert -f txt <file.cast> -` prints the last screen as text.

## 5. Hand over the preview

Give the user the preview line that the render prints. It checks the window size, then runs `asciinema play --loop <file.cast>` in their own terminal.

Controls: Space pauses, `.` steps one frame while paused, Ctrl+C quits. Drop `--loop` to play once. The terminal needs 24-bit color.

## Reference

- **Fonts**: no font is bundled. In a terminal, the user's terminal font draws the glyphs. The MP4 uses the system's default monospace font. If the user asks about the look of the glyphs, explain this and suggest changing the terminal font.
- **Playing a `.cast` in an app**: for ratatui, follow `examples/ratatui-cast/` (load with `Cast::load`, draw `cast.frame_at(elapsed)`). For the web, use the `asciinema-player` npm package.
- **Glyph set**: `ATLAS` in `src/ascii/Ascii.tsx` holds each glyph with its measured ink coverage. A new glyph needs its 12 coverage numbers measured the same way.
