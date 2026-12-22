// Small helpers shared by the action games: fitting a world on screen, the score strip,
// the timer and the ranking of elimination games.
import { badge, INK } from './gfx.js';
import { sfx } from '../audio.js';

// Scale and offset to draw a W×H world inside the screen below a header strip.
export function fitWorld(w, h, W, H, head = 84, pad = 20) {
  const s = Math.min((w - pad * 2) / W, (h - head - pad) / H);
  return { s, ax: (w - W * s) / 2, ay: head + (h - head - pad - H * s) / 2 };
}

// Emoji badge + one pill per player, best first.
export function scoreStrip(g, list, icon, value, o = {}) {
  let x = 24;
  x += badge(g, x, 42, icon, 24) + 8;
  const sorted = o.sort === false ? list : [...list].sort((a, b) => value(b) - value(a));
  for (const it of sorted.slice(0, 8)) {
    g.globalAlpha = o.dim?.(it) ? 0.45 : 1;
    x += badge(g, x, 42, `${it.p.name.slice(0, 7)} ${o.text ? o.text(it) : value(it)}`, 19, { fill: it.p.color, color: '#fff', stroke: INK }) + 6;
  }
  g.globalAlpha = 1;
}

export function timer(g, w, left, warn = 10) {
  left = Math.max(0, left);
  badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 26, { align: 'right', fill: left < warn ? '#ff5a5f' : '#ffd34d' });
}

// Ticks in the last five seconds. Keep `state = { last: 99 }` in the game.
export function hurry(state, left) {
  if (left <= 5 && left > 0 && Math.ceil(left) !== state.last) { state.last = Math.ceil(left); sfx.hurry(); }
}

// Elimination: survivors first, then whoever lasted longer. Items need { p, out, outAt } plus an optional extra.
export function elimRanking(list, label, extra = () => 0) {
  return [...list]
    .sort((a, b) => (a.out - b.out) || (b.outAt - a.outAt) || (extra(b) - extra(a)))
    .map(it => ({ id: it.p.id, score: (it.out ? it.outAt : 100000) + extra(it) / 1000, label: label(it) }));
}
