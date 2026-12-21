// Shared TV scene pieces for the turn-based games: backdrop, a big banner and the row of players on a stage.
import { text, panel, sunburst, ease, clamp01, INK } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';

export function backdrop(g, w, h, t, a = '#3b2a6b', b = '#33245e') {
  sunburst(g, w / 2, h * 0.34, Math.hypot(w, h), 22, a, b, t * 0.06);
}

// A white card with a small title, a big line and a sub line. k animates its entrance (seconds since it changed).
export function banner(g, w, h, { title = '', big = '', sub = '', color = INK, since = 1, top = 84, height = 0, width = 0 } = {}) {
  const bw = width || Math.min(w * 0.8, 920);
  const bh = height || Math.min(h * 0.34, 230);
  const cx = w / 2, cy = top + bh / 2;
  const k = ease.outBack(clamp01(since / 0.35));
  g.save();
  g.translate(cx, cy);
  g.scale(k, k);
  panel(g, -bw / 2, -bh / 2, bw, bh, 32, '#fff', 9);
  if (title) text(g, title, 0, -bh * 0.32, Math.min(24, bh * 0.12), { fill: '#6b6b85', stroke: null, maxW: bw - 50, weight: 600 });
  if (big) text(g, big, 0, title ? -bh * 0.02 : -bh * 0.06, Math.min(60, bh * 0.28), { fill: color, stroke: color === INK ? null : INK, maxW: bw - 60, line: 8 });
  if (sub) text(g, sub, 0, bh * 0.3, Math.min(22, bh * 0.11), { fill: '#6b6b85', stroke: null, maxW: bw - 50, weight: 600 });
  g.restore();
  return { cx, cy, bw, bh, bottom: cy + bh / 2 };
}

// Wraps text into lines that fit maxW at the given font.
export function wrap(g, str, maxW, size, weight = 700) {
  g.font = `${weight} ${size}px Fredoka, ui-rounded, system-ui, sans-serif`;
  const words = String(str).split(/\s+/);
  const lines = [];
  let line = '';
  for (const wd of words) {
    const test = line ? `${line} ${wd}` : wd;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = wd; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The players standing on a wooden stage at the bottom. opts(s, i) may return
 * { lift, mood, mark, crown, alpha, glow, tilt, dizzy, bubble }.
 * Returns the x of each player and the floor y.
 */
export function lineup(g, w, h, list, t, opts = () => ({})) {
  const floor = h * 0.88;
  g.fillStyle = '#7a4b2a';
  g.fillRect(0, floor - 8, w, h - floor + 8);
  g.fillStyle = INK;
  g.fillRect(0, floor - 12, w, 6);
  const n = Math.max(1, list.length);
  const slot = Math.min(180, (w - 40) / n);
  const r = Math.min(44, slot * 0.27);
  const xs = [];
  list.forEach((s, i) => {
    const x = w / 2 + (i - (n - 1) / 2) * slot;
    xs.push(x);
    const o = opts(s, i) || {};
    if (o.glow) {
      g.fillStyle = o.glow;
      g.beginPath();
      g.arc(x, floor - r, r * 1.9, 0, Math.PI * 2);
      g.fill();
    }
    drawBuddy(g, x, floor - 6, r, s.p.color, {
      t, seed: s.seed ?? s.p.seed, style: s.p.style, img: s.p.img, lift: o.lift || 0, tilt: o.tilt || 0,
      mood: o.mood || 'happy', alpha: o.alpha ?? 1, crown: !!o.crown,
    });
    if (o.dizzy) drawDizzy(g, x, floor - 6 - (o.lift || 0) - r * 2.4, r, t);
    if (o.bubble) {
      panel(g, x + r * 0.5, floor - r * 3.5 - (o.lift || 0), 60, 44, 18, '#fff', 4);
      text(g, o.bubble, x + r * 0.5 + 30, floor - r * 3.5 - (o.lift || 0) + 22, 24, { stroke: null });
    }
    text(g, s.p.name + (o.mark || ''), x, floor + 30, Math.min(22, slot * 0.15), { fill: s.p.color, maxW: slot - 6 });
    if (o.score !== undefined) text(g, String(o.score), x, floor + 58, 18, { fill: '#fff' });
  });
  return { xs, floor, r };
}
