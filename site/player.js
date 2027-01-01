// Replaces a lone .cast link with an autoplaying video preview on the home page, or an autoplaying video player
// with a Terminal (asciinema) toggle on demo pages. Players pause when they leave the viewport.
// Without JavaScript the original .cast link stays a download link.
(() => {
  const base = new URL(".", document.querySelector('script[src*="custom.js"]').src);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The home page hero loads in three seamless stacked stages: static still -> fast MP4 -> high-res MP4.
  // Videos mount inside the hero link (hidden until playing) so Safari loads them eagerly and never flashes blank.
  const hero = !still && document.querySelector('.tsd-typography img[src$="media/remotion-ascii-hero.jpg"]');
  if (hero) {
    const box = hero.parentElement;
    const makeVideo = (src, onReady) => {
      const v = Object.assign(document.createElement("video"), { className: "hero-hidden", muted: true, defaultMuted: true, loop: true, playsInline: true, preload: "auto" });
      v.setAttribute("muted", "");
      v.setAttribute("playsinline", "");
      v.setAttribute("webkit-playsinline", "");
      v.setAttribute("aria-label", hero.alt);
      v.addEventListener("canplay", onReady, { once: true });
      v.src = src;
      box.append(v);
      return v;
    };
    const fast = makeVideo(hero.src.replace(/\.jpg$/, ".mp4"), () => {
      fast.play().then(() => {
        fast.classList.remove("hero-hidden");
        const hd = makeVideo(hero.src.replace(/\.jpg$/, "-hd.mp4"), () => {
          const reveal = () => hd.play().then(() => {
            hd.classList.remove("hero-hidden");
            fast.remove();
            hero.remove();
          }, () => hd.remove());
          const target = fast.currentTime;
          if (target > 0.05) {
            hd.addEventListener("seeked", reveal, { once: true });
            hd.currentTime = target;
          } else {
            reveal();
          }
        });
      }, () => fast.remove());
    });
  }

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
  const viewport = new IntersectionObserver((entries) => {
    for (const e of entries) e.target._onView?.(e.isIntersecting);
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
      const img = el("img", { src: posterUrl, alt, loading: "lazy" });
      slot.replaceChildren(el("a", { href: postHref }, img));
      if (!still) {
        let video = null, inView = false;
        slot._onView = (visible) => {
          inView = visible;
          if (visible && !video) {
            video = el("video", { muted: true, defaultMuted: true, loop: true, playsInline: true, poster: posterUrl, src: mp4Url });
            video.setAttribute("aria-label", alt);
            video.addEventListener("canplay", () => {
              img.replaceWith(video);
              if (inView) video.play().catch(() => { video.replaceWith(img); video = null; });
            }, { once: true });
          } else if (video?.isConnected) {
            visible ? video.play().catch(() => {}) : video.pause();
          }
        };
        viewport.observe(slot);
      }
      continue;
    }

    let mode = "video", video = null, term = null, copyTimer, userPaused = false, autoPausing = false;
    const videoBtn = el("button", { type: "button", className: "cast-btn", textContent: "Video" });
    const termBtn = el("button", { type: "button", className: "cast-btn", textContent: "Terminal (asciinema)" });
    const cmdBtn = el("button", { type: "button", className: "cast-btn", textContent: "Run in terminal" });
    const note = el("span", { className: "cast-note", hidden: true, textContent: "Runs a real terminal emulator (avt) in WASM." });
    const bar = el("div", { className: "cast-bar" }, videoBtn, termBtn, cmdBtn, note);
    const playCmd = `asciinema play --loop ${castHref}`;
    const copyBtn = el("button", { type: "button", textContent: "Copy" });
    const dlLink = el("a", { className: "cast-dl", href: castHref, download: "", textContent: `Download ${castHref.split("/").pop()}` });
    const cmdPanel = el("div", { className: "cast-cmd-panel" }, el("pre", { className: "cast-cmd" }, el("code", { textContent: playCmd }), copyBtn), dlLink);

    const setMode = (next) => {
      mode = next;
      videoBtn.setAttribute("aria-pressed", String(mode === "video"));
      termBtn.setAttribute("aria-pressed", String(mode === "terminal"));
      cmdBtn.setAttribute("aria-pressed", String(mode === "cmd"));
      note.hidden = mode !== "terminal";
    };
    const ctrl = {
      inView: true,
      pause() {
        autoPausing = true;
        video?.pause();
        autoPausing = false;
        term?.pause?.();
        if (active === ctrl) active = null;
      },
    };
    const mountVideo = (autoplay) => {
      term?.dispose?.();
      term = null;
      userPaused = false;
      setMode("video");
      slot.style.maxWidth = "";
      slot.style.minHeight = "";
      video = el("video", { muted: true, defaultMuted: true, loop: true, playsInline: true, controls: true, poster: posterUrl, src: mp4Url });
      video.setAttribute("aria-label", alt);
      video.addEventListener("play", () => { userPaused = false; activate(ctrl); });
      video.addEventListener("pause", () => { if (!autoPausing) userPaused = true; });
      slot.replaceChildren(video);
      if (autoplay) video.play().catch(() => {});
    };
    const playVideo = () => {
      if (mode === "video" && video) { video.play().catch(() => {}); return; }
      mountVideo(true);
    };
    const showCmd = () => {
      if (mode === "cmd") return;
      const h = slot.getBoundingClientRect().height;
      ctrl.pause();
      term?.dispose?.();
      term = null;
      video = null;
      setMode("cmd");
      slot.style.maxWidth = "";
      if (h > 0) slot.style.minHeight = `${Math.round(h)}px`;
      slot.replaceChildren(cmdPanel);
    };
    const playTerminal = async () => {
      activate(ctrl);
      if (mode === "terminal") { term?.play(); return; }
      autoPausing = true;
      video?.pause();
      autoPausing = false;
      video = null;
      setMode("terminal");
      slot.style.minHeight = "";
      slot.replaceChildren(el("img", { src: posterUrl, alt }));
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
        mountVideo(false);
      }
    };

    videoBtn.addEventListener("click", playVideo);
    termBtn.addEventListener("click", playTerminal);
    cmdBtn.addEventListener("click", showCmd);
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(playCmd).then(() => {
        copyBtn.textContent = "Copied!";
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
      }, () => {});
    });

    slot._onView = (visible) => {
      ctrl.inView = visible;
      if (!visible) ctrl.pause();
      else if (!still && !userPaused && mode === "video") video?.play().catch(() => {});
    };
    mountVideo(false);
    slot.after(bar);
    viewport.observe(slot);
  }
})();
