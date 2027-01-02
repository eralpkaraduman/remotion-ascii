// Replaces a lone .cast link, on the home page and on demo pages, with an autoplaying video player that has a
// Terminal (asciinema) toggle and the play command under it. Players pause when they leave the viewport.
// Without JavaScript the original .cast link stays a download link.
(() => {
  const base = new URL(".", document.querySelector('script[src*="custom.js"]').src);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // play() is what makes iOS Safari load a video, so nothing here waits for "canplay" first.
  const mutedVideo = (src, label) => {
    const v = Object.assign(document.createElement("video"), { muted: true, defaultMuted: true, loop: true, playsInline: true, src });
    v.setAttribute("aria-label", label);
    return v;
  };

  // Downloads the whole sharp file while the small one plays, then swaps them at the same moment of the loop,
  // so it cannot stall. A failed download keeps the small video.
  const sharpen = async (low, url, onSwap) => {
    const file = await fetch(url).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
    const fullscreen = () => document.fullscreenElement === low || low.webkitDisplayingFullscreen;
    if (!file || !low.isConnected || fullscreen()) return;
    const sharp = mutedVideo(URL.createObjectURL(file), low.getAttribute("aria-label"));
    sharp.className = "staged-hidden";
    low.after(sharp);
    sharp.play().then(() => {
      sharp.addEventListener("seeked", () => {
        if (!low.isConnected || fullscreen()) return sharp.remove();
        if (low.paused) sharp.pause();
        sharp.className = "";
        low.remove();
        onSwap(sharp);
      }, { once: true });
      sharp.currentTime = low.currentTime;
    }, () => sharp.remove());
  };

  // The home page hero shows three stacked stages: still, fast MP4, high-res MP4. Each stays until the next one plays.
  const hero = !still && document.querySelector('.tsd-typography img[src$="media/remotion-ascii-hero.jpg"]');
  if (hero) {
    const fast = mutedVideo(hero.src.replace(/\.jpg$/, ".mp4"), hero.alt);
    fast.className = "staged-hidden";
    hero.parentElement.append(fast);
    fast.play().then(() => {
      fast.className = "";
      sharpen(fast, hero.src.replace(/\.jpg$/, "-hd.mp4"), () => hero.remove());
    }, () => fast.remove());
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
    const videoUrl = (size) => castHref.replace(/\.cast$/, `-${size}.mp4`);
    slot.classList.add("cast-player", "cast-box");

    let mode = "video", video = null, term = null, copyTimer, inView = false, userPaused = false, autoPaused = false;
    const videoBtn = el("button", { type: "button", className: "cast-btn", textContent: "Video" });
    const termBtn = el("button", { type: "button", className: "cast-btn", textContent: "Terminal (asciinema)" });
    const bar = el("div", { className: "cast-bar" }, videoBtn, termBtn);
    const playCmd = `asciinema play --loop ${castHref}`;
    const copyBtn = el("button", { type: "button", textContent: "Copy" });
    const cmd = el("pre", { className: "cast-cmd" }, el("code", { textContent: playCmd }), copyBtn);
    const dlLink = el("a", { className: "cast-dl", href: castHref, download: "", textContent: `Download ${castHref.split("/").pop()}` });

    const setMode = (next) => {
      mode = next;
      videoBtn.setAttribute("aria-pressed", String(mode === "video"));
      termBtn.setAttribute("aria-pressed", String(mode === "terminal"));
    };
    const pause = () => {
      // The "pause" event arrives later, so remember that this pause was ours and not the visitor's.
      if (video && !video.paused) { autoPaused = true; video.pause(); }
      term?.pause();
    };
    // Remembers whether the visitor paused, across both videos.
    const watch = (v) => {
      v.addEventListener("play", () => { userPaused = false; });
      v.addEventListener("pause", () => { if (v.isConnected) { userPaused = !autoPaused; autoPaused = false; } });
    };
    const mountVideo = (autoplay) => {
      term?.dispose?.();
      term = null;
      userPaused = false;
      setMode("video");
      video = el("video", { muted: true, defaultMuted: true, loop: true, playsInline: true, controls: true, preload: "none", poster: posterUrl, src: videoUrl("low") });
      video.setAttribute("aria-label", alt);
      watch(video);
      // Only a video that plays fetches its sharp version.
      video.addEventListener("playing", () => sharpen(video, videoUrl("hd"), (sharp) => {
        sharp.controls = true;
        // A swap of a paused video pauses the new one. That event must not count as a new choice by the visitor.
        if (sharp.paused) autoPaused = !userPaused;
        watch(sharp);
        video = sharp;
      }), { once: true });
      slot.replaceChildren(video);
      if (autoplay) video.play().catch(() => {});
    };
    const playVideo = () => {
      if (mode === "video" && video) { video.play().catch(() => {}); return; }
      mountVideo(true);
    };
    const playTerminal = async () => {
      if (mode === "terminal") { term?.play(); return; }
      pause();
      video = null;
      setMode("terminal");
      slot.replaceChildren(el("img", { src: posterUrl, alt }));
      try {
        const [, text] = await Promise.all([
          loadAsciinema(),
          fetch(castHref).then((r) => { if (!r.ok) throw new Error(r.statusText); return r.text(); }),
        ]);
        if (mode !== "terminal") return;
        slot.replaceChildren();
        term = window.AsciinemaPlayer.create({ data: text }, slot, { autoPlay: inView, loop: true, fit: "both", controls: "auto", poster: "npt:0:1" });
      } catch {
        if (mode !== "terminal") return;
        mountVideo(false);
      }
    };

    videoBtn.addEventListener("click", playVideo);
    termBtn.addEventListener("click", playTerminal);
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(playCmd).then(() => {
        copyBtn.textContent = "Copied!";
        clearTimeout(copyTimer);
        copyTimer = setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
      }, () => {});
    });

    slot._onView = (visible) => {
      inView = visible;
      if (!visible) pause();
      else if (!still && !userPaused && mode === "video") video?.play().catch(() => {});
    };
    mountVideo(false);
    slot.after(bar, cmd, dlLink);
    viewport.observe(slot);
  }
})();
