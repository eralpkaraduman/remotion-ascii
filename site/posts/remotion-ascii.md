---
title: remotion-ascii
group: Posts
render: remotion-ascii
poster: 2
---

# remotion-ascii

1 January 2027 · 180 columns · 4.5 seconds, looping

![remotion-ascii: the words turn into ASCII and back](https://github.com/eralpkaraduman/remotion-ascii/releases/download/earth-gif/remotion-ascii.gif)

"remotion" plays as a normal video. Then "-ascii" arrives, and a slanted wipe turns the picture into text. A second wipe turns it back.

Only the right side of each wipe goes through `ascii()`. A CSS `clip-path` shows it next to the unchanged scene.

The scene is one file you can copy: [examples/demos/src/RemotionAscii.tsx](https://github.com/eralpkaraduman/remotion-ascii/blob/main/examples/demos/src/RemotionAscii.tsx). The Remotion logo in it belongs to Remotion.

To render the GIF, run `pnpm run gif` in `examples/demos` (needs ffmpeg).
