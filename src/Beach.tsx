import { useEffect, useRef } from "react";
import { AbsoluteFill, Composition, useCurrentFrame, useVideoConfig } from "remotion";
import { ascii, AsciiText, asciiSchema, useAsciiOptions } from "remotion-ascii";

// Beach cycle, a seamless loop. First half: the sun rises from the horizon center, peaks, sets.
// Second half: the crescent moon rises from the same point, peaks, sets. Everything is a function of t = frame/LOOP.
const LOOP = 420;
const W = 768, H = 432; // 16:9, matches the landscape preset grid shape

export const BeachComposition = () => (
  <Composition id="Beach" component={ascii(Beach)} schema={asciiSchema} defaultProps={{
    ascii: true,
    asciiColors: "truecolor",
    asciiColumns: 96,
  }} durationInFrames={LOOP} fps={30} width={W} height={H} />
);

const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
const rgb = (c: number[], a = 1) => `rgba(${c.map(Math.round).join(",")},${a})`;
const clamp = (x: number) => Math.max(0, Math.min(1, x));

// Palettes: [skyTop, skyBottom, sea, sand]. Dusk sits at the horizon moments, day and night at the peaks.
const DUSK = [[70, 40, 110], [170, 60, 40], [90, 45, 60], [150, 95, 70]];
const DAY = [[20, 70, 200], [80, 150, 240], [20, 80, 190], [110, 150, 210]];
const NIGHT = [[0, 0, 0], [0, 0, 0], [2, 4, 14], [8, 8, 14]];

const STARS = Array.from({ length: 60 }, (_, i) => ({ x: ((i * 9301 + 49297) % 233280) / 233280, y: ((i * 4637 + 1237) % 1000) / 1000, p: i % 5 }));

// Clock: t=0 is sunrise 06:00, sun peak 12:00, sunset 18:00, moon peak 00:00. Shown in 10-minute ticks.
const clock = (f: number) => {
  const m = Math.floor(((6 * 60 + (f / LOOP) * 24 * 60) % 1440) / 10) * 10, hr = Math.floor(m / 60);
  const label = hr < 1 ? "midnight" : hr < 6 ? "night" : hr < 7 ? "sunrise" : hr < 11 ? "morning" : hr < 14 ? "noon" : hr < 18 ? "afternoon" : hr < 19 ? "sunset" : hr < 23 ? "evening" : "midnight";
  return ` ${String(hr).padStart(2, "0")}:${String(m % 60).padStart(2, "0")} ${label} `;
};

const Beach: React.FC = () => {
  const f = useCurrentFrame();
  const { width: w, height: h } = useVideoConfig();
  const { background } = useAsciiOptions();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    const t = f / LOOP, T = 2 * Math.PI * t;
    const isSun = t < 0.5;
    const s = (t % 0.5) * 2; // phase inside the current half
    const k = Math.sin(Math.PI * s) ** 4; // height 0..1, flat near the horizon so rise and set are long
    const hz = h * 0.58, cx = w / 2;
    const r = isSun ? h * 0.2 : h * 0.19;
    const lift = Math.sin(Math.PI * s) ** 2;
    const by = hz + r * 1.05 - lift * (hz + r * 1.05 - h * 0.27); // starts fully below the horizon
    const pal = (isSun ? DAY : NIGHT).map((c, i) => mix(DUSK[i], c, k ** 0.6));
    const [top, bot, sea, sand] = pal;

    const g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, hz);

    // Stars: large bright squares so they survive the cell downsample.
    const night = isSun ? 0 : clamp(k * 1.6 - 0.2);
    for (const st of STARS) {
      ctx.fillStyle = rgb([255, 255, 235], night * (0.75 + 0.25 * Math.sin(T * (st.p + 2) + st.p)));
      ctx.fillRect(st.x * w, st.y * (hz - 30), 12, 12);
    }

    // Body: glow, then a sun disc or a crescent moon.
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, hz); ctx.clip();
    const glow = isSun ? mix([255, 120, 30], [255, 240, 200], k) : [170, 190, 255];
    const rg = ctx.createRadialGradient(cx, by, r * 0.8, cx, by, r * 2.6);
    rg.addColorStop(0, rgb(glow, isSun ? 0.6 : 0.3)); rg.addColorStop(1, rgb(glow, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, hz);
    ctx.beginPath();
    if (isSun) {
      ctx.fillStyle = rgb(mix([255, 200, 80], [255, 250, 210], k));
      ctx.arc(cx, by, r, 0, 2 * Math.PI);
    } else {
      // Crescent: outer circle minus a same-size circle shifted right by d.
      const d = r * 0.75, a = Math.atan2(Math.sqrt(r * r - (d * d) / 4), d / 2);
      ctx.fillStyle = rgb([240, 240, 255]);
      ctx.arc(cx, by, r, a, 2 * Math.PI - a);
      ctx.arc(cx + d, by, r, Math.PI + a, Math.PI - a, true);
    }
    ctx.fill(); ctx.restore();

    // Sea with big rolling swells: crest bands that move toward the shore.
    const sandTop = h * 0.86;
    ctx.fillStyle = rgb(sea); ctx.fillRect(0, hz, w, h - hz);
    const crest = mix(sea, [255, 255, 255], isSun ? 0.35 + 0.25 * k : 0.3 * (1 - k) + 0.12);
    for (let i = 0; i < 7; i++) {
      const u = (i + 2 * t * 7) % 7 / 7; // each band travels from horizon to shore, 2 laps per loop
      const y0 = hz + (sandTop - hz) * u * u;
      const amp = 3 + u * 16;
      ctx.strokeStyle = rgb(crest, 0.4 + 0.5 * u); ctx.lineWidth = 2 + u * 8;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y0 + amp * Math.sin(x / (40 + u * 60) + 3 * T + i));
      ctx.stroke();
    }

    // Reflection column under the body while it is above the horizon.
    const vis = clamp((hz - by + r) / r);
    const rc = isSun ? mix([255, 120, 30], [255, 245, 200], k) : [230, 235, 255];
    for (let y = hz + 2; y < sandTop; y += 7) {
      const dd = (y - hz) / (sandTop - hz);
      const wob = Math.sin(y * 0.15 + 4 * T) * (8 + dd * 30);
      const len = r * (0.8 + dd * 1.2) * (0.6 + 0.4 * Math.sin(y * 0.5 - 6 * T));
      ctx.fillStyle = rgb(rc, vis * (0.9 - dd * 0.4)); ctx.fillRect(cx - len / 2 + wob, y, len, 5);
    }

    // Sand with a large shore wash running up and back four times per loop.
    const edge = (x: number) => sandTop + 18 * Math.sin(4 * T) + 7 * Math.sin(x / 60 + 2 * T);
    ctx.fillStyle = rgb(sand);
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, edge(x));
    ctx.lineTo(w, h); ctx.fill();
    ctx.strokeStyle = rgb(mix(sea, [255, 255, 255], 0.6), isSun ? 0.9 : 0.5 + 0.3 * (1 - k)); ctx.lineWidth = 8;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, edge(x));
    ctx.stroke();
  }, [f, w, h]);
  return (
    <AbsoluteFill>
      <canvas ref={ref} width={w} height={h} style={{ width: "100%", height: "100%" }} />
      <AsciiText x={1} y={1} text={clock(f)} color={background[1] < 128 ? [255, 220, 120] : [170, 80, 0]} />
    </AbsoluteFill>
  );
};
