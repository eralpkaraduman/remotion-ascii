---
name: remotion-ascii
description: ASCII animation from a Remotion composition. Renders an asciicast (.cast) terminal animation and an ASCII MP4. Use for ASCII or terminal animations, .cast files, social media ASCII videos, and intro animations for TUI apps such as ratatui.
---

# remotion-ascii

The `remotion-ascii` npm package does the work. Its README holds the install line, `ascii()` and `asciiSchema`, the presets and the rules every scene follows: https://github.com/eralpkaraduman/remotion-ascii

1. If `node_modules/remotion-ascii` is missing in the Remotion project, run `npm i github:eralpkaraduman/remotion-ascii`. Then read `node_modules/remotion-ascii/README.md`.
2. Register the scene with `ascii()` and `asciiSchema` and follow the README's scene rules. Done when the user sees the ASCII look they want in Studio.
3. Render with `npx remotion-ascii <CompositionId> --preset <name>`. Pick the preset from the user's purpose.
4. Done when you have looked at the output yourself. For an MP4, grab a frame with `npx remotion ffmpeg -ss <sec> -i <file.mp4> -frames:v 1 frame.png` and view it. For a `.cast`, run `asciinema convert -f txt <file.cast> -`.
5. Give the user the preview line the render prints. They run it in their own terminal.
