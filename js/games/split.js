// Split screen for the games where each player needs their own camera. The layout follows how many play:
// 1 full screen, 2 halves, 3-4 quarters, 5-6 a 3×2 grid, 7-8 a 4×2 grid (or one lane each, side by side).
import { roundRect, badge, INK } from './gfx.js';

export const HEAD = 84; // the score strip and the timer stay above the panels

export function gridOf(n) {
  if (n <= 1) return [1, 1];
  if (n === 2) return [2, 1];
  if (n <= 4) return [2, 2];
  if (n <= 6) return [3, 2];
  return [4, 2];
}

// The panels' rectangles on a w×h screen. o.lanes: one column per player instead of a grid.
// There can be more panels than players (3 players → 4 quarters): the game decides what goes in the spare ones.
export function splitRects(n, w, h, o = {}) {
  const head = o.head ?? HEAD, gap = o.gap ?? 8, pad = o.pad ?? 10;
  const [cols, rows] = o.lanes ? [Math.max(1, n), 1] : gridOf(n);
  const pw = (w - pad * 2 - gap * (cols - 1)) / cols;
  const ph = (h - head - pad - gap * (rows - 1)) / rows;
  return Array.from({ length: cols * rows }, (_, i) => ({ x: pad + (i % cols) * (pw + gap), y: head + Math.floor(i / cols) * (ph + gap), w: pw, h: ph }));
}

// Draws fn() clipped to the panel, with (0, 0) at its top-left corner.
export function inPanel(g, r, fn) {
  g.save();
  roundRect(g, r.x, r.y, r.w, r.h, 16);
  g.clip();
  g.translate(r.x, r.y);
  fn();
  g.restore();
}

// The panel's border in the player's colour and their name (plus an optional note) in the corner.
export function panelFrame(g, r, p, note = '') {
  roundRect(g, r.x, r.y, r.w, r.h, 16);
  g.lineWidth = 7; g.strokeStyle = INK; g.stroke();
  roundRect(g, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 14);
  g.lineWidth = 3; g.strokeStyle = p.color; g.stroke();
  const size = r.w < 300 ? 13 : 16;
  badge(g, r.x + 10, r.y + size + 10, `${p.name.slice(0, r.w < 300 ? 7 : 12)}${note ? ' · ' + note : ''}`, size, { fill: p.color, color: '#fff', stroke: INK });
}
