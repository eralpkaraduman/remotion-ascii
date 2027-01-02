// Link preview tags on every page (Open Graph), and a link back to the demos on each post.
// A demo's preview is its video and a 1200x630 ASCII still with a play button; other pages show the remotion-ascii still.
import { readdirSync, readFileSync } from "node:fs";
import { JSX } from "typedoc";
import { root } from "../typedoc.config.mjs";

const { description } = JSON.parse(readFileSync("package.json", "utf8"));
// "render:" front matter is unique to a post, so it leads from a built page back to the post's file name.
const slugs = new Map(readdirSync("site/posts").filter((f) => f.endsWith(".md")).map((f) => [readFileSync(`site/posts/${f}`, "utf8").match(/^render: (.+)$/m)?.[1], f.replace(".md", "")]));
const slugOf = (page) => slugs.get(page.model.frontmatter?.render);

const meta = (property, content) => JSX.createElement("meta", { property, content: String(content) });

// The video's size, from the MP4's track header: Facebook wants it beside og:video.
const videoSize = (slug) => {
  const mp4 = readFileSync(`site/media/${slug}-hd.mp4`), box = mp4.indexOf("tkhd") - 4, end = box + mp4.readUInt32BE(box);
  return { width: mp4.readUInt16BE(end - 8), height: mp4.readUInt16BE(end - 4) };
};

export function load(app) {
  app.renderer.hooks.on("head.end", ({ page }) => {
    const slug = slugOf(page);
    const title = page.url === "index.html" ? "remotion-ascii" : page.model.name;
    const video = slug && `${root}media/${slug}-hd.mp4`;
    return JSX.createElement(JSX.Fragment, null,
      meta("og:site_name", "remotion-ascii"),
      meta("og:title", title),
      meta("og:description", page.model.frontmatter?.description ?? description),
      meta("og:url", root + page.url.replace(/^index\.html$/, "")),
      meta("og:image", `${root}media/${slug ? `${slug}-og` : "remotion-ascii-site"}.jpg`),
      meta("og:image:width", 1200),
      meta("og:image:height", 630),
      JSX.createElement("meta", { name: "twitter:card", content: "summary_large_image" }),
      ...(video ? [meta("og:type", "video.other"), meta("og:video", video), meta("og:video:secure_url", video), meta("og:video:type", "video/mp4"), meta("og:video:width", videoSize(slug).width), meta("og:video:height", videoSize(slug).height)] : [meta("og:type", "website")]),
    );
  });
  app.renderer.hooks.on("content.end", ({ page }) =>
    slugOf(page) ? JSX.createElement("p", null, JSX.createElement("a", { href: root }, "See more demos")) : JSX.createElement(JSX.Fragment, null));
}
