// Replaces a lone .cast link with a poster link on the home page, or a click-to-play video player with a Terminal (asciinema) toggle on post pages.
// Nothing fetches .mp4 or .cast until the visitor clicks. Only one player plays at a time, and an active player pauses when it leaves the viewport.
// Without JavaScript the original .cast link stays a download link.
(() => {
  const base = new URL(".", document.querySelector('script[src*="custom.js"]').src);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let loading;
  const loadAsciinema = () => (loading ??= new Promise((resolve, reject) => {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("asciinema-player.css", base) });
    const js = Object.assign(document.createElement("script"), {
      src: new URL("asciinema-player.min.js", base),
      onload: resolve,
      onerror: () => { loading = null; css.remove(); js.remove(); reject(new Error("asciinema-player failed to load")); },
    });
    document.head.append(css, js);
  }));
  const el = (tag, props, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };
  let active;
  const activate = (ctrl) => {
    if (active && active !== ctrl) active.pause();
    active = ctrl;
  };
  const pauseOut = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const ctrl = e.target._castCtrl;
      if (!ctrl) continue;
      ctrl.inView = e.isIntersecting;
      if (!e.isIntersecting) ctrl.pause();
    }
  });

  const slots = [...document.querySelectorAll(".tsd-typography p")].filter(
    (p) => p.children.length === 1 && p.textContent.trim() === p.firstElementChild.textContent.trim() && p.firstElementChild.matches('a[href$=".cast"]'),
  );
  for (const slot of slots) {
    const link = slot.firstElementChild;
    const castHref = link.href;
    const alt = link.textContent.trim();
    const posterUrl = castHref.replace(/\.cast$/, ".jpg");
    const mp4Url = castHref.replace(/\.cast$/, ".mp4");
    const postHref = slot.previousElementSibling?.previousElementSibling?.matches("h3") && slot.previousElementSibling.previousElementSibling.querySelector("a")?.href;

    slot.classList.add("cast-player");
    if (postHref) {
      slot.classList.add("cast-preview");
      slot.replaceChildren(el("a", { href: postHref }, el("img", { src: posterUrl, alt, loading: "lazy" })));
      continue;
    }

    let mode = "poster", video = null, term = null, copyTimer;
    const playBtn = el("button", { type: "button", className: "cast-poster", ariaLabel: "Play video" }, el("img", { src: posterUrl, alt }), el("span", { className: "cast-play", ariaHidden: "true" }));

    const videoBtn = el("button", { type: "button", className: "cast-btn", textContent: "Video" });
    const termBtn = el("button", { type: "button", className: "cast-btn", textContent: "Terminal" });
    const dlLink = el("a", { className: "cast-btn", href: castHref, download: "", textContent: "Download .cast" });
    const copyBtn = el("button", { type: "button", className: "cast-btn", textContent: "Copy play command" });
    const note = el("span", { className: "cast-note", hidden: true, textContent: "Runs a real terminal emulator (avt) in WASM." });
    const bar = el("div", { className: "cast-bar" }, videoBtn, termBtn, dlLink, copyBtn, note);

    const syncButtons = () => {
      videoBtn.ariaPressed = String(mode === "video");
      termBtn.ariaPressed = String(mode === "terminal");
      note.hidden = mode !== "terminal";
    };
    const ctrl = {
      inView: true,
      pause() {
        video?.pause();
        term?.pause?.();
        if (active === ctrl) active = null;
      },
    };
    const playVideo = () => {
      activate(ctrl);
      if (mode === "video" && video) { video.play().catch(() => {}); return; }
      term?.dispose?.();
      term = null;
      mode = "video";
      syncButtons();
      slot.style.maxWidth = "";
      video = el("video", { muted: true, defaultMuted: true, loop: true, playsInline: true, controls: true, poster: posterUrl, src: mp4Url });
      video.addEventListener("play", () => activate(ctrl));
      slot.replaceChildren(video);
      video.focus();
      video.play().catch(() => {});
    };
    const playTerminal = async () => {
      activate(ctrl);
      if (mode === "terminal") { term?.play(); return; }
      video?.pause();
      video = null;
      mode = "terminal";
      syncButtons();
      slot.replaceChildren(playBtn);
      try {
        const [, text] = await Promise.all([
          loadAsciinema(),
          fetch(castHref).then((r) => { if (!r.ok) throw new Error(r.statusText); return r.text(); }),
        ]);
        if (mode !== "terminal") return;
        // A tall (vertical) cast would run past the fold at full width, so cap its width to fit 80% of the screen height.
        // The player draws a cell about 0.6 em wide and 1.333 em tall, and sizes its font from the width.
        const { width: cols, height: rows } = JSON.parse(text.slice(0, text.indexOf("\n")));
        slot.style.maxWidth = `min(720px, ${((innerHeight * 0.8 * cols * 0.6) / (rows * 1.333)).toFixed(0)}px)`;
        slot.replaceChildren();
        term = window.AsciinemaPlayer.create({ data: text }, slot, { autoPlay: ctrl.inView, loop: true, fit: "width", controls: "auto", poster: "npt:0:1" });
        term.addEventListener("play", () => activate(ctrl));
        if (!ctrl.inView && active === ctrl) active = null;
      } catch {
        if (mode !== "terminal") return;
        mode = "poster";
        syncButtons();
        slot.replaceChildren(playBtn);
        if (active === ctrl) active = null;
      }
    };

    playBtn.addEventListener("click", playVideo);
    videoBtn.addEventListener("click", playVideo);
    termBtn.addEventListener("click", playTerminal);
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(`asciinema play --loop ${castHref}`).then(() => {
        copyBtn.textContent = "Copied";
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copyBtn.textContent = "Copy play command"; }, 1500);
      }, () => {});
    });

    syncButtons();
    slot._castCtrl = ctrl;
    slot.replaceChildren(playBtn);
    slot.after(bar);
    pauseOut.observe(slot);
  }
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
