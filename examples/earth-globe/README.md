# Earth globe template

A seamless 5-second loop of a spinning, textured Earth, drawn as ASCII. It makes a CLI intro animation.

![Spinning ASCII Earth](https://github.com/eralpkaraduman/remotion-ascii/releases/download/earth-gif/earth.gif)

To watch the real cast in your terminal (54x27 or larger): `asciinema play --loop earth.cast`.

## Use it

1. Install the dependencies in your Remotion project: `npm i remotion-ascii @remotion/three three @react-three/fiber zod`.
2. Copy `src/Earth.tsx` into your `src/` and `public/earth.jpg` into your `public/`.
3. Register it in your root: render `<EarthComposition />` inside your `<>...</>` of compositions.
4. Preview in Studio. Change `asciiColumns` in the props panel to resize the grid.
5. Render a cast: `npx remotion-ascii Earth --preset square --cols 54`.

From the repo root run `pnpm install`, then in this folder `pnpm run studio`, or `pnpm run gif` for `earth.gif` (needs ffmpeg). The GIF renders the scene at 1080x1080: the converter matches glyph shapes in scene pixels, so a 384 px render picks worse glyphs. CI runs `pnpm run gif` and uploads the result to the `earth-gif` release.

The `square` preset keeps the grid at 2:1 (54x27), so the globe stays round in a terminal. For a standard 80x24 terminal, use `--cols 48`.

## How it stays readable as ASCII

- The material is unlit, so shading never hides the texture's detail.
- The texture's dark tones are lifted when it loads, land more than ocean. Dark cells would otherwise turn blank.
- One loop is one full turn, so the last frame meets the first.
- The north pole tilts toward the camera, so Europe shows.
- A tidally locked Moon orbits once per loop. Its shadow is computed in the Earth shader, so it blanks cells only inside the eclipse.

## Texture

`public/earth.jpg` is `earth_day_4096.jpg` from the three.js examples, scaled to 2048x1024. Check its license before you ship it in a product.

This folder is not in the npm package: `package.json` ships only `dist` and `bin`.
