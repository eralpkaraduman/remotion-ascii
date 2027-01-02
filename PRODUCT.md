# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, served equally:

- Social visitors who click a post link from Instagram, YouTube Shorts, TikTok or X. They want to see the animation again, then learn what made it and how to get it.
- Developers who build Remotion videos and want to render scenes as ASCII. They want install steps, the API and CLI docs, and example scene source.

## Product Purpose

remotion-ascii is an npm package. It renders any Remotion scene as ASCII art: live in Remotion Studio, to asciinema `.cast` files that play in a terminal, and to MP4s from a CLI.
The website mirrors the author's social media posts. Each post has its own link, and every page carries the same context: what this is, how to get it, and links.
Success means a social visitor understands the project from any post and can reach the docs or the repo in one click.

## Positioning

The output is real text, not a filter: casts play in a terminal, and `<AsciiText>` puts real characters into the grid. A GPU preview in Studio matches the CPU converter.

## Operating Context

- Posts mirror short vertical and square videos posted to social media.
- Developers come from the README, npm or GitHub, and use the Guide, CLI and API pages on the same site.
- The site is static, built in CI and served by GitHub Pages from the repo.

## Capabilities and Constraints

- TypeDoc builds the whole site in its default theme: the home page (`site/home.md`), posts (`site/posts/*.md`, as project documents), the Guide (from the README), the CLI page and the API. The API must stay generated from the code.
- Every page has a header with Posts, Docs, API and GitHub links; on phones they sit in the menu.
- Shared links live in one object in `typedoc.config.mjs`, feeding the header, the menu and the footer. Social accounts are undecided; likely Instagram, YouTube, TikTok and X.
- Demos autoplay as muted looping MP4 video (pausing out of view) on the home page and their own pages, with the `asciinema play` command and a Terminal toggle that loads the real `.cast` file in the asciinema web player.
- Install: `npm i remotion-ascii` from npmjs.org. Licence: MIT.

## Evidence on Hand

- Demo scenes in `examples/demos`: Earth (`earth.gif` on the `earth-gif` release, `earth.cast`) and Beach.
- No posts, testimonials or usage numbers exist yet. Do not invent them.

## Product Principles

- The animation is the content. Everything else frames it.
- Every page answers "what is this and how do I get it" without a second click.
- One source of truth: shared links and context live in one place.
- Real output over mockups: show actual casts, GIFs and videos.
