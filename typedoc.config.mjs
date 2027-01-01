// TypeDoc builds the whole site: the home page and posts (site/), the Guide and CLI pages, and the API.
export const root = "https://remotion-ascii.eralp.dev/";
// Every page shows these in the header, the mobile menu and the footer. Add a social account here and every page gets it.
const links = {
  Home: root,
  Demos: `${root}#demos`,
  Docs: `${root}documents/Guide.html`,
  API: `${root}modules/API.html`,
  GitHub: "https://github.com/eralpkaraduman/remotion-ascii",
};

/** @type {Partial<import("typedoc").TypeDocOptions>} */
export default {
  hostedBaseUrl: root, // canonical links and sitemap.xml
  navigationLinks: links,
  sidebarLinks: links,
  hideGenerator: true,
  customFooterHtml:
    "remotion-ascii renders Remotion scenes as ASCII text, for terminals and social video. " +
    "Install with <code>npm i remotion-ascii</code>. " +
    Object.entries(links).map(([name, href]) => `<a href="${href}">${name}</a>`).join(" · ") +
    " · MIT licence.",

  "entryPoints": [
    "src/index.tsx"
  ],
  "out": "docs-site",
  "plugin": ["./site/plugin.mjs"],
  "name": "remotion-ascii",
  "readme": "docs/home.md",
  "projectDocuments": [
    "docs/guide.md",
    "docs/cli.md",
    "site/posts/*.md"
  ],
  "treatWarningsAsErrors": true,
  "validation": {
    "notExported": true,
    "invalidLink": true,
    "notDocumented": true
  },
  "requiredToBeDocumented": [
    "Function",
    "Variable",
    "TypeAlias",
    "Interface",
    "Property",
    "Parameter"
  ],
  "intentionallyNotDocumented": [
    "API.asciiSchema.__type.ascii",
    "API.asciiSchema.__type.asciiColumns",
    "API.asciiSchema.__type.asciiBackground",
    "API.asciiSchema.__type.asciiColors",
    "API.asciiSchema.__type.asciiColors.__type.truecolor",
    "API.asciiSchema.__type.asciiColors.__type.256",
    "API.asciiSchema.__type.asciiColors.__type.16",
    "API.asciiSchema.__type.asciiColors.__type.none"
  ],
  "customJs": "site/player.js",
  "customCss": "site/custom.css",
  "navigation": {
    "includeGroups": true
  }
};
