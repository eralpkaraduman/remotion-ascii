# TODO

## Report the stale-paint bug to Remotion

`HtmlInCanvasContent` (remotion 4.0.550, `index.mjs` near line 12843) drops a paint that arrives while `onPaint` runs.
It sets `repaint = true` but holds no delayRender, so the screenshot can be taken before the repaint.
A scene that draws in an effect, like `<ThreeCanvas>`, is then captured one frame late per tab.

remotion-ascii works around it in `RenderAscii`: it holds each frame until a paint that started with no other
delayRender pending has committed. `pnpm run stale-check` renders `examples/demos` StaleProbe and proves it.
Once Remotion keeps a delayRender while `repaint` is pending, the workaround and `sceneBusy()` can go.
