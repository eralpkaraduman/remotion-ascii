// Turns a paragraph that holds only a link to a .cast file into a live asciinema player.
// A player loads when it scrolls into view and pauses when it leaves. Without JavaScript the link stays a download link.
// On the home page a cast under a post title is a preview: it has no controls, and a click opens the post.
(() => {
  const base = new URL(".", document.querySelector('script[src*="custom.js"]').src);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let loading;
  const load = () => (loading ??= new Promise((resolve) => {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("asciinema-player.css", base) });
    const js = Object.assign(document.createElement("script"), { src: new URL("asciinema-player.min.js", base), onload: resolve });
    document.head.append(css, js);
  }));
  const slots = [...document.querySelectorAll(".tsd-typography p")].filter((p) => p.children.length === 1 && p.textContent.trim() === p.firstElementChild.textContent.trim() && p.firstElementChild.matches('a[href$=".cast"]'));
  const seen = new IntersectionObserver((entries) => entries.forEach(async (e) => {
    const slot = e.target;
    if (e.isIntersecting && !slot.player) {
      await load();
      const href = slot.querySelector("a").href;
      const post = slot.previousElementSibling?.previousElementSibling?.matches("h3") && slot.previousElementSibling.previousElementSibling.querySelector("a")?.href;
      slot.classList.add("cast-player");
      if (post) {
        slot.classList.add("cast-preview");
        slot.addEventListener("click", () => (location.href = post));
      }
      // A tall (vertical) cast would run past the fold at full width, so cap its width to fit 80% of the screen height.
      // The player draws a cell about 0.6 em wide and 1.333 em tall, and sizes its font from the width.
      const { width: cols, height: rows } = JSON.parse((await (await fetch(href)).text()).split("\n", 1)[0]);
      slot.style.maxWidth = `min(${getComputedStyle(slot).maxWidth}, ${((innerHeight * 0.8 * cols * 0.6) / (rows * 1.333)).toFixed(0)}px)`;
      slot.replaceChildren();
      slot.player = window.AsciinemaPlayer.create(href, slot, { autoPlay: !still, loop: true, fit: "width", controls: post ? false : "auto", poster: "npt:0:1" });

    } else if (slot.player && !still) e.isIntersecting ? slot.player.play() : slot.player.pause();
  }));
  slots.forEach((s) => seen.observe(s));
  // The home page hero loads in three stages: static still -> fast MP4 -> high-res MP4 (synced on swap).
  // The GIF stays only in the GitHub and npm READMEs; if autoplay is blocked, the static still stays.
  const hero = !still && document.querySelector('.tsd-typography img[src$="media/remotion-ascii-hero.jpg"]');
  if (hero) {
    const makeVideo = (src) => {
      const v = Object.assign(document.createElement("video"), { muted: true, defaultMuted: true, loop: true, playsInline: true, preload: "auto", poster: hero.src, src });
      v.setAttribute("aria-label", hero.alt);
      return v;
    };
    const fast = makeVideo(hero.src.replace(/\.jpg$/, ".mp4"));
    fast.addEventListener("canplay", () => {
      hero.replaceWith(fast);
      fast.play().then(() => {
        const hd = makeVideo(hero.src.replace(/\.jpg$/, "-hd.mp4"));
        hd.addEventListener("canplaythrough", () => {
          hd.currentTime = fast.currentTime;
          fast.replaceWith(hd);
          hd.play().catch(() => hd.replaceWith(fast));
        }, { once: true });
      }, () => fast.replaceWith(hero));
    }, { once: true });
  }
})();
