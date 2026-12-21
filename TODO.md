# TODO

## Stale frames in CLI renders

### Symptom

Some frames in the cast and mp4 were exact copies of a frame about 6 earlier.
Examples from `Intro` at 48 columns: 73 == 67, 107 == 101, 121 == 115, 132 == 126, 140 == 134.
Playback snapped back in time at those frames.

### Root cause

Remotion renders with several tabs. Each tab renders its own frames in order, so a tab's previous frame is about N - concurrency.
For frame N, React commits and `<HtmlInCanvas>` gets a paint event before `<ThreeCanvas>` draws.
R3F draws in a `useEffect` (`ManualFrameRenderer`), so the first capture still shows the tab's previous frame.
`onPaint` takes `delayRender("onPaint")` and awaits our `convert()` and the `<Artifact>` commit.
While it waits, R3F draws frame N and releases "Waiting for R3F to render frame N".
The new paint event hits the `inProgress` check in `HtmlInCanvasContent` (remotion `index.mjs` near line 12843).
It only sets `repaint = true` and returns. It does not hold a delayRender.
The stale `onPaint` then finishes and calls `releasePaint()`, which calls `continueRender`.
Only after that, in `finally`, does it call `requestPaint()` (near line 13051).
The paint event for that request fires on a later rendering update.
In that gap no delayRender is pending, so Remotion saves the screenshot and the stale artifact line.
The line carries frame N's timestamp but frame N - 6's picture.

### Current mitigation (d1614dd)

`RenderAscii` holds a delayRender after every frame change.
It releases it after three `requestAnimationFrame`s and once one paint has been recorded.
Later paints of the same frame overwrite the line.
A re-render of `Intro` had zero out-of-order frames.

Limits:

- It is timing based. It lowers the odds but does not guarantee a fresh capture.
- A scene that draws later than 3 rAFs can still be captured stale. Examples: async textures, `<OffthreadVideo>` frames, fonts, data fetched in an effect.
- The "one paint recorded" condition can be met by the stale paint. If the corrective repaint lands after rAF 3, the stale line is saved.
- Static scenes may get no second paint, which is fine, but they still pay the wait.
- Higher `--concurrency` or a loaded machine stretches the timing and raises the odds again.
- Cost is at least 3 animation frames per video frame (about 50 ms at 60 Hz), on top of the paint itself.

### Deterministic fix to implement

Record a paint only if it was captured after every other delayRender for the frame had cleared.

1. Keep our per-frame delayRender (from d1614dd), but drop the rAF count.
2. In `onPaint`, before `convert()`, read `window.remotion_delayRenderHandles` and `window.remotion_delayRenderTimeouts[h].label`.
   Ignore handles labelled "onPaint", "waiting for nested HtmlInCanvas paint" and our own.
   If any other handle is pending, the capture may be stale. Convert it, but do not release our handle.
3. When the other handles reach zero, request a fresh paint. Watch for that with a short poll or a `requestAnimationFrame` loop.
4. Release our handle only after a paint that started with zero other handles has committed its `<Artifact>`.

This uses Remotion internals. Pin the Remotion version and add a check that fails loudly if those globals are missing.

Also report the upstream bug to Remotion.
`HtmlInCanvasContent` should keep a delayRender held when `painting.repaint` is true, until the repaint's `onPaint` resolves.
That one change would fix it for every `onPaint` user, and we could then delete our workaround.

### Regression test to add

Add a test composition, for example `StaleFrameProbe`, to the test project.
It draws the frame number as a large binary bar code with `<ThreeCanvas>` inside a `useFrame` call, so the draw happens in an effect like the globe.
Optionally add a texture that loads with a delay, to cover late draws.

Render it with the CLI at `--concurrency` 1 and at 8.
A small Node script parses the cast and decodes the bar code from each line.
It fails if any decoded number differs from the line's frame index (timestamp times fps).

As a cheap check for real scenes, also flag any frame that is byte-identical to a frame 2 or more steps back while differing from its neighbours.
Run both in CI on every change to `src/index.tsx` and on every Remotion upgrade.
