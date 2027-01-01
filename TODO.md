# TODO

## Report the stale-paint bug to Remotion

`HtmlInCanvasContent` (remotion 4.0.550, `index.mjs` near line 12843) drops a paint that arrives while `onPaint` runs.
It sets `repaint = true` but holds no delayRender, so the screenshot can be taken before the repaint.
A scene that draws in an effect, like `<ThreeCanvas>`, is then captured one frame late per tab.

remotion-ascii works around it in `RenderAscii`: it holds each frame until a paint that started with no other
delayRender pending has committed. `pnpm run stale-check` renders `examples/demos` StaleProbe and proves it.
Once Remotion keeps a delayRender while `repaint` is pending, the workaround and `sceneBusy()` can go.

## Remotion's ws pin (remotion-dev/remotion#15140)

`@remotion/renderer` pins `ws` at exactly 8.23.0, which has 4 DoS advisories. We opened #15140 on 2026-12-31 and override `ws: 8.23.4` in `pnpm-workspace.yaml`.

- On 2026-12-31, suryaaswaththan asked on the issue to take it and open the pull request. No PR existed on 2027-01-01.
- Give them until about 2027-01-07. If no PR exists by then, ask on the issue whether they still plan to, then offer our own PR: bump `ws` to 8.23.4 in `packages/renderer/package.json` and the lockfile, following Remotion's CONTRIBUTING.md.
- When a Remotion release ships the fix, raise the remotion peer range if needed, and remove the `ws` override.

## Site and docs plan (planned 2027-01-01)

This replaces the raw ideas list. Eleven ideas became seven work items. Items 8 to 13 were added after review. Do them in the order below.
Sizes: S is under an hour, M is a few hours, L is a day or more.

Coordination: another session owns `examples/demos/src`, `site/posts` and `site/casts`. Items 3, 4, 6 and 7 touch or depend on those paths. Agree the change with that session before editing there.

How the site is built today, so the plan makes sense: TypeDoc builds every page (`typedoc.config.mjs`). `site/player.js` turns a lone `.cast` link into an asciinema player. `scripts/relative-links.mjs` makes links to the site itself relative. `docs/guide.md` is generated from `README.md`, so the README is the Guide.

### Open questions for the maintainer

Answer these first. Each has a recommendation, so work can start on the recommendation if there is no answer.

1. Decided 2027-01-01: `remotion-ascii.eralp.dev`. `eralp.dev` is on Cloudflare; the CNAME record exists (added 2027-01-01 through the Cloudflare API). Rejected `remotion-ascii.com` (cost, uses Remotion's brand as a domain).
2. Decided 2027-01-01: post media lives in the repo, in `site/media/`, next to the posts. Keep each web video under 3 MB. GitHub Pages keeps deploying from main through the Docs workflow.
3. Decided 2027-01-01: see item 5. Download, copy play command and scene source; no raw viewer.
4. Decided 2027-01-01: Open Graph video tags (`og:video` with the post's web MP4), so Discord and others that support it play inline. For sites that show only the image, use a short looping GIF as `og:image` (keep it under 3 MB; X rejects images over 5 MB). Unverified: which of X, LinkedIn, Slack and Bluesky animate a GIF `og:image`; several may show only its first frame. Test each with a real share or the platform's card checker, and fall back to a PNG poster where a GIF fails. The post page itself shows the same video through the player component (item 5).
5. Decided 2027-01-01: "video export extension" means the export outputs remotion-ascii adds to Remotion (the `.cast`, plus the MP4) and their options, such as the background. Item 2 now covers them.
6. Decided 2027-01-01: the animation is called "remotion-ascii" (composition id `remotion-ascii`, `examples/demos/src/RemotionAscii.tsx`, post `site/posts/remotion-ascii.md`, `remotion-ascii.gif` on the earth-gif release). The fork session builds it with the maintainer.

### 1. Custom domain (S)

Status 2027-01-01: live at https://remotion-ascii.eralp.dev with HTTPS enforced. DNS CNAME and the GitHub verification TXT are in Cloudflare; `eralp.dev` is verified; old github.io links 301 to the same path; repo website field updated; `typedoc.config.mjs` root, `hostedBaseUrl` and `package.json` homepage updated. TypeDoc writes a canonical link only on the home page.

Decided: yes (question 1). Items 4 and 5 write absolute URLs, so do this first.

Tools: wrangler has no DNS commands, so add the records through the Cloudflare API (the `cloudflare-api` MCP tools) on the `eralp.dev` zone. Set the Pages domain with `gh api -X PUT repos/eralpkaraduman/remotion-ascii/pages -f cname=remotion-ascii.eralp.dev`, then `-F https_enforced=true` once the certificate exists. The account domain verification needs a TXT record that GitHub shows on the settings page.

Steps:

- Add a DNS `CNAME` record: `remotion-ascii.eralp.dev` points to `eralpkaraduman.github.io`, without the repo name. If the DNS is on Cloudflare, turn the proxy off for this record, so GitHub can issue the certificate.
- In the repo, open Settings, Pages, and set the custom domain. Wait for the certificate, then tick "Enforce HTTPS". `.dev` only works over HTTPS.
- Verify `eralp.dev` in the GitHub account settings (Pages, verified domains). This stops someone else claiming the subdomain.
- No `CNAME` file is needed. The site deploys from a GitHub Actions workflow, and GitHub ignores the file in that case (checked in the GitHub docs).
- Change the address in four places: `root` in `typedoc.config.mjs`, `homepage` in `package.json`, line 3 of `README.md`, and the API link in `site/home.md`. Also set the website field on the GitHub repo page.
- Add `hostedBaseUrl: root` to `typedoc.config.mjs`. TypeDoc then writes a canonical link on each page and a `sitemap.xml`.
- Check after the switch: open an old `https://eralpkaraduman.github.io/remotion-ascii/...` link. GitHub redirects these to the custom domain in practice, but the docs page read for this plan does not promise it.
- npm shows the new homepage only after the next release. Do not release for this alone.

### 2. Document the Studio preview and the MP4 export (M)

No dependencies. It can run in parallel with everything else. It merges two ideas: "document and demo the ASCII preview" and "document the video export and the Studio preview".

The README already explains both, but the facts are spread through the "Use" section. Build this:

- A "Studio preview" section in `README.md`. Gather what is already written: the `ascii` checkbox, `asciiColumns`, `asciiBackground` and `asciiColors` in the props panel, the GPU preview against the CPU render, small compositions for speed, and the "Browsers" section. Move text, do not write it twice.
- A "Video (MP4)" section in `README.md`. State which presets write an MP4 and at what size, that `--loops N` adds a repeated copy, how files are named, and that the system monospace font draws the glyphs. Say what a render from Studio's render button gives and what `remotion-ascii join` adds. Check each claim against `bin/remotion-ascii.mjs` before writing it.
- One screen recording of Studio, about 10 seconds: tick `ascii`, change `asciiColumns`, scrub the timeline. Save it as a GIF under 3 MB at `site/media/studio.gif` and show it at the top of the "Studio preview" section. The README needs the absolute site URL for it, which is why item 1 comes first. The maintainer records it, or an agent records Studio with the browser tools.
- Run `pnpm run docs` to confirm the Guide page builds with the new sections.

- An "Export options" section: each output (`.cast`, MP4, `join`) and each option (`--preset`, `--cols`, `--loops`, `--bg`, `--colors`, and the matching `asciiColumns`, `asciiBackground`, `asciiColors` props). Show what each option changes with a small side-by-side example, for instance one scene in truecolor, 256, 16 and none, or on a black and a white background. `docs/cli.md` stays the generated reference; this section explains and shows.

Cut: a separate demo post about the Studio preview. The recording in the Guide is the demo.

### 3. Post media: a web video, a poster and an OG image per post (M)

Items 4 and 5 both need these files. It merges "posts structure may carry gif, video and .cast" into one convention.

Convention: a post with the slug `earth` has `site/casts/earth.cast` (exists), `site/media/earth.mp4`, `site/media/earth.jpg` and `site/media/earth-og.jpg`. The file name is the only link between them. No new front matter, no manifest.

- Write `scripts/post-media.mjs <slug> <source.mp4> [--at SECONDS]`. It runs `npx remotion ffmpeg`, as `bin/remotion-ascii.mjs` already does, three times:
  - `<slug>.mp4`: H.264, at most 720 px wide, no audio, `yuv420p`, `+faststart`. Raise the CRF until the file is under 3 MB.
  - `<slug>.jpg`: one frame at `--at`, at the video's own shape. This is the poster in the player.
  - `<slug>-og.jpg`: the same frame, scaled to 630 px high and padded to 1200x630 with the scene background. Link previews crop tall images, so vertical posts need the padding.
- The script fails if an output is missing or the MP4 is over the budget. That is its check.
- Extend the `docs` script in `package.json` to copy `site/media/*` into `docs-site/media/`. TypeDoc already copies the casts there, so the player can find a post's video next to its cast. Verify the cast keeps its name in `docs-site/media/` (it does today).
- Run the script for the five existing posts. The source MP4s are in `examples/demos/out/`, which git ignores. Earth and Beach have square and landscape renders, the other three are vertical. Ask the session that owns the demos which render matches each post.

Cut: a GIF per post. The MP4 and the poster cover every use on the site. Only the README needs a GIF, and CI already makes that one.

### 4. Open Graph tags and the "See more demos" link (M)

Needs item 1 for the address and item 3 for the images. It merges "OG wherever possible", "playing OG videos" and "link back to the posts index".

TypeDoc has no OG option, but it has render hooks (checked in typedoc 0.28.20: `head.end` and `content.end`). Build one small plugin, `site/plugin.mjs`, and list it under `plugin` in `typedoc.config.mjs`.

- On every page, at `head.end`, write `og:site_name`, `og:title`, `og:description`, `og:url`, `og:image` and `twitter:card` set to `summary_large_image`. Build the URLs from `root` and the page's own URL. The title is the page title. The description is the one-line pitch from `package.json`.
- On post pages, also write `og:type` set to `video.other`, `og:video`, `og:video:secure_url` and `og:video:type` set to `video/mp4`. Use `<slug>-og.jpg` as `og:image`. Use the post's `description` front matter as the description when it has one.
- On post pages, at `content.end`, write a "See more demos" link to the home page. This needs no edit to the post files.
- On all other pages, `og:image` is the Earth OG image until the remotion-ascii animation exists (item 7).
- The plugin throws when a post has no `<slug>.mp4` or `<slug>-og.jpg`. The `docs` job in CI then fails, which is the check.
- `scripts/relative-links.mjs` only rewrites `href` and `src`, so it leaves the `content` attributes absolute. OG needs absolute URLs. Confirm this in the built HTML.
- Two things to verify while building: TypeDoc keeps unknown front matter keys without a warning (warnings fail the build here), and the document's front matter is readable from the hook. If either fails, insert the tags in `scripts/relative-links.mjs` before `</head>` instead. That script already visits every HTML file.
- Adding `description` to the five posts is an edit in `site/posts`, so coordinate it. The plugin works without it.

What to expect, so nobody chases a bug that is not one: most apps show only the image. Discord plays the MP4 inline when `og:type` is a video type and `og:image` is set (checked in the Discord docs). X needs a player card with an embed page, and its public docs for that are old. Test by pasting a post link into Discord, Slack, iMessage, WhatsApp and X once the site is live.

Cut: the X player card and the embed page it needs. Add it only if a pasted link on X matters and the image card is not enough. Also cut: per-post card images with text overlays.

### 5. Player: video first, terminal on request, starts on click (L)

Needs item 3. It merges "player component", "view and copy the cast" and the post-page half of "playing videos". All of it goes in `site/player.js` and `site/custom.css`. It stays plain JavaScript, one function per slot, with no framework and no new dependency.

Behaviour:

- A slot starts as the poster image with a play button on it. Nothing else loads. Today the home page fetches five casts, about 20 MB. After this it fetches five JPEGs.
- A click on the button swaps in a `<video>` with `muted`, `loop`, `playsinline` and `controls`, and plays it. The poster is a plain `<img>` under a real `<button>`, so keyboard and screen readers work.
- Two buttons under the player switch between "Video" and "Terminal". "Terminal" loads the asciinema player as the page does today (lazy script, `fit: "width"`, looping). Video is the default.
- Only one player plays at a time. Starting one pauses the others. A player also pauses when it scrolls out of view. The existing `IntersectionObserver` already does that part.
- Nothing autoplays, so `prefers-reduced-motion` needs no special case any more.
- Under the player: a "Download .cast" link, a "Copy play command" button and a "Copy .cast text" button. The command is `asciinema play --loop <cast URL>`. Check that the installed asciinema plays from a URL before shipping that button. The text button fetches the cast and calls `navigator.clipboard.writeText`.
- On the home page the preview keeps its current rule: a click opens the post. It shows only the poster and the play mark.
- Without JavaScript the slot stays a download link, as today.
- The asciinema player cannot use an image as its poster. Its `poster` option takes only a time or text (checked in its docs). That is why the poster is our own `<img>`, outside the asciinema player.
- Keep the existing width cap for tall casts, and apply the same cap to tall videos.

Check: load the built site from `python3 -m http.server 8000 --bind 127.0.0.1 -d docs-site` and confirm in the network panel that no `.cast` and no `.mp4` loads before a click.

Afterwards update `PRODUCT.md`: it says "No video fallback" and that posts play casts with the asciinema player.

Cut: an in-page viewer for the raw cast, autoplay on scroll, a React or web component, and a speed or size menu. The browser's video controls and the asciinema controls cover playback.

Decided in review, 2027-01-01:

- One common player with three modes: "Video" (default, works on phones), "Terminal" (asciinema-player, whose core `avt` is a real terminal emulator in WASM; say so on the site), and later "Live" (`@remotion/player`).
- Poster with a play button; nothing plays until clicked. It pauses off screen, and only one player plays at a time.
- Actions under the player: "Download .cast", "Copy play command", "Scene source". No raw cast viewer, no "copy cast text".
- Home page: posters only, no autoplay. A preview plays on hover or keyboard focus and stops on leave. Load a cast or video only on first hover. On phones, a tap opens the post. Today the home page autoplays every visible preview and downloads each full cast (2.6 to 5.5 MB), so this is the first fix; an interim version in `site/player.js` can ship before the posters exist.
- Live mode, a later phase: bundle one scene with esbuild and run it through `@remotion/player`, loaded only when selected. Prototype on the remotion-ascii animation first, and check that `ascii()` and its GPU preview work inside `@remotion/player`. It can show a few props (columns, palette) that change the output live. If the DOM output looks wrong, try drawing the converted frames into `xterm.js`. Scene bundles come from `examples/demos`, so coordinate with the demos session.

### 6. Playback examples for TUI apps (M each, L in total)

No dependency on the site work. It extends `examples/ratatui-cast`, which already works.

The fact that makes this cheap: every output event in a remotion-ascii cast redraws the whole screen. It starts with `ESC[2J ESC[H` and its rows are split by `\r\n`. So a player in any language is short: read the file line by line, parse each line as JSON, strip the two prefixes and the `\r`, and show frame N at its time. The last event is empty and only marks the end, so skip it.

- Write that recipe once, in the README section "Playing a `.cast` in an app". Include the skipped last event and the loop length. Point to the examples from there.
- `examples/node-cast`: one file, no dependency. It reads a cast and writes frames to stdout with a timer. This is also the base for any Node framework.
- `examples/ink-cast`: an Ink component that puts the current frame in a `<Text>`. Check first that Ink redraws a truecolor frame 30 times a second without flicker. If it cannot, document the plain Node player as the Node answer and drop this example.
- `examples/bubbletea-cast`: a Bubble Tea model. `Init` starts a tick, `Update` advances the frame, `View` returns the frame string. It needs only the standard library and Bubble Tea.
- Each example gets the same smoke test as the ratatui one: load a real cast, assert more than one frame, and assert each frame has the declared rows.
- Add one line on size: a cast is several MB, so for a binary use the `tui` presets, fewer columns or `--colors 256`.

Cut until someone asks: Textual (Python), OpenTUI, blessed and other frameworks. The recipe covers them. Also cut: publishing these as packages on npm, crates.io or Go modules, and adding Rust or Go toolchains to CI. The ratatui example has no CI today either.

Added 2027-01-01: build the ratatui example so it also compiles with Ratzilla (a ratatui backend that draws in the browser through WASM, by a ratatui maintainer). Embed that build on the site, so visitors see a real TUI app playing an exported cast. Check first: redraw speed at animation frame rates, and the WASM size.

### 7. The remotion-ascii animation that replaces the globe (M to L)

Needs question 6 answered. The scene file belongs in `examples/demos/src`, so the session that owns the demos builds it.

- Build one looping scene, `remotion-ascii` (`RemotionAscii.tsx`), that still reads at 54 columns. Follow the "Rules for scenes" in the README.
- Replace the globe in four places: the GIF at the top of `README.md` (change the `gif` script in `examples/demos/package.json` and the upload in `.github/workflows/earth-gif.yml`), the default `og:image` from item 4, the site favicon (TypeDoc has a `favicon` option, so use one still frame), and the top of `site/home.md`.
- Run `scripts/post-media.mjs` from item 3 for it, so it has a video, a poster and an OG image like any post.
- Earth stays as a post and as a demo.

Cut: renaming the `earth-gif` workflow and release. Upload the new GIF to the same release under a new file name and change the README link.

### 8. Agent prompt to copy and paste (S)

A short prompt on the site and in the README that any coding agent can follow. It installs remotion-ascii into a Remotion project, wraps a scene with `ascii()`, and renders a cast. Add a copy button. It replaces a starter template repo. For Remotion's own agent skills, link to Remotion's docs instead of shipping our own.

### 9. Use cases on the site (S)

A short section on `site/home.md` naming real uses: CLI intros, README banners, TUI splash screens and terminal-style social posts. Link each to a post that shows it.

### 10. GitHub social preview image (S)

Set the repo's social preview in GitHub settings (Settings, General, Social preview). Sites that show it display a still image, so use a still frame from the remotion-ascii animation (item 7). Use the remotion-ascii GIF in the README.

### 11. Setup demo: from empty folder to playing animation (M to L)

Needs items 7 and 8. One cast or video for the README top and the launch. On one side, a terminal goes from an empty folder to a playing animation: create the Remotion project, `npm i remotion-ascii`, paste the agent prompt from item 8, render, then `asciinema play` the result. On the other side, the remotion-ascii text logo plays. Script the terminal part so it replays the same way each time. The scene lives in `examples/demos/src`, so coordinate with the session that owns the demos.

### 12. Upload casts to asciinema.org (S)

Upload the remotion-ascii cast and the best posts to asciinema.org, with a link back to the site. Do this after item 5, so each upload links to a finished page.

### 13. Launch plan (M)

Do it last, after items 5, 7 and 11. Plan where to post and what each post says. Candidates: Show HN, the Remotion Discord, r/commandline, r/remotion if active, X and Bluesky. For each channel, write the post, pick the demo, and pick a day. Post in one round, a few hours apart, and stay online to answer.

### Later: ask Remotion to list the project

After the launch and a few more posts, ask to be listed in Remotion's docs or community resources.

### Not planned

- Moving the site off TypeDoc or adding a site generator. The plugin in item 4 and the script in item 3 keep the current build.
- A schema for posts. The slug convention in item 3 is enough for five posts.
