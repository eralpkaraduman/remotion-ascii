import { useEffect, useRef } from "react";
import { Composition, useCurrentFrame, useVideoConfig } from "remotion";
import { ascii, asciiSchema } from "remotion-ascii";

// Beach day cycle, a seamless loop: sunset, night with moon and stars, sunrise, day.
// Every time input is a function of 2*pi*t with integer multiples, so frame LOOP equals frame 0.
const LOOP = 300;
const W = 768, H = 432; // 16:9, matches the landscape preset grid shape

export const BeachComposition = () => (
  <Composition id="Beach" component={ascii(Beach)} schema={asciiSchema} defaultProps={{
    ascii: true,
    asciiColumns: 96,
  }} durationInFrames={LOOP} fps={30} width={W} height={H} />
);

const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
const rgb = (c: number[], a = 1) => `rgba(${c.map(Math.round).join(",")},${a})`;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
// Sky top/bottom colors keyed by sun elevation e in [-1, 1].
const DAY = [[30, 80, 160], [100, 150, 200]], DUSK = [[80, 50, 130], [230, 100, 40]], NIGHT = [[45, 55, 130], [75, 95, 170]];
const sky = (e: number) => (e > 0.25 ? DAY : e > 0 ? DAY.map((c, i) => mix(DUSK[i], c, e / 0.25)) : e > -0.3 ? DUSK.map((c, i) => mix(c, NIGHT[i], -e / 0.3)) : NIGHT);

// Fixed star field (deterministic pseudo-random).
const STARS = Array.from({ length: 70 }, (_, i) => ({ x: ((i * 9301 + 49297) % 233280) / 233280, y: ((i * 4637 + 1237) % 1000) / 1000, p: i % 7 }));

const Beach: React.FC = () => {
  const f = useCurrentFrame();
  const { width: w, height: h } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    const T = (2 * Math.PI * f) / LOOP;
    const hz = h * 0.55; // horizon line
    // Sun orbit centered on the horizon. Starts high on the right, sets, comes back up on the left.
    const a = T + Math.PI / 3;
    const R = h * 0.45;
    const sun = { x: w / 2 + w * 0.42 * Math.cos(a), y: hz - R * Math.sin(a) };
    const e = Math.sin(a);
    // Moon is opposite the sun, on a pivot raised above the horizon so it crosses the middle of the view.
    const moon = { x: w / 2 - w * 0.42 * Math.cos(a), y: hz - h * 0.08 + h * 0.38 * Math.sin(a) };
    const [top, bot] = sky(e);
    const g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, hz);

    // Stars fade in when the sun is below the horizon, with a gentle twinkle.
    const dark = clamp(-e * 3 - 0.2);
    for (const s of STARS) {
      if (s.y * hz > hz - 20) continue;
      ctx.fillStyle = rgb([255, 255, 230], dark * (0.7 + 0.3 * Math.sin(T * (s.p + 1) + s.p)));
      ctx.fillRect(s.x * w, s.y * (hz - 20), 8, 8);
    }

    // Glow + disc helper.
    const body = (p: { x: number; y: number }, r: number, core: number[], glow: number[], ga: number) => {
      const rg = ctx.createRadialGradient(p.x, p.y, r * 0.5, p.x, p.y, r * 5);
      rg.addColorStop(0, rgb(glow, ga)); rg.addColorStop(1, rgb(glow, 0));
      ctx.fillStyle = rg; ctx.fillRect(p.x - r * 5, p.y - r * 5, r * 10, r * 10);
      ctx.fillStyle = rgb(core); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    };
    const warm = clamp(1 - e * 3); // redder near the horizon
    body(sun, 22, mix([255, 250, 200], [255, 140, 40], warm), [255, 170, 60], 0.6);
    body(moon, 16, [235, 235, 255], [180, 200, 255], 0.25 + 0.3 * dark);

    // Sea: base color follows the sky, then horizontal wave lines that drift and loop.
    ctx.fillStyle = rgb(mix(bot, [10, 30, 70], 0.55)); ctx.fillRect(0, hz, w, h - hz);
    const sandTop = h * 0.85;
    for (let i = 0; i < 12; i++) {
      const y0 = hz + 4 + ((sandTop - hz) * i * i) / 140;
      ctx.strokeStyle = rgb(mix(bot, [200, 220, 255], 0.3), 0.5); ctx.lineWidth = 1 + i * 0.3;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y0 + (1 + i * 0.4) * Math.sin(x / (30 + i * 6) + T * (2 + (i % 3)) + i));
      ctx.stroke();
    }

    // Reflection streaks under any body above the horizon.
    const streak = (p: { x: number; y: number }, c: number[], k: number) => {
      if (p.y > hz || k <= 0) return;
      for (let y = hz + 2; y < sandTop; y += 6) {
        const d = (y - hz) / (sandTop - hz);
        const wob = Math.sin(y * 0.3 + T * 6) * (6 + d * 20);
        const len = (20 + d * 50) * (0.6 + 0.4 * Math.sin(y * 0.7 - T * 8));
        ctx.fillStyle = rgb(c, k * (1 - d * 0.5)); ctx.fillRect(p.x - len / 2 + wob, y, len, 4);
      }
    };
    streak(sun, mix([255, 240, 180], [255, 120, 40], warm), clamp(e * 4 + 0.6));
    streak(moon, [235, 240, 255], 1 * clamp((hz - moon.y) / 40));

    // Sand with a wash edge that runs up and back three times per loop.
    const wash = sandTop + 6 * Math.sin(3 * T);
    ctx.fillStyle = rgb(mix([190, 160, 100], [90, 80, 100], clamp(-e * 2)));
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, wash + 4 * Math.sin(x / 50 + 2 * T));
    ctx.lineTo(w, h); ctx.fill();
    ctx.strokeStyle = rgb([255, 255, 255], 0.35 + 0.4 * clamp(e + 0.6)); ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, wash + 4 * Math.sin(x / 50 + 2 * T));
    ctx.stroke();
  }, [f, w, h]);
  return <canvas ref={ref} width={w} height={h} style={{ width: "100%", height: "100%" }} />;
};
