// Canvas helpers shared by the TV scenes: cartoon "sticker" text and panels, shapes, easing.

export const FONT = 'Fredoka, ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif';
export const INK = '#1d1d2b';

export const ease = {
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outBack: t => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: t => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};

export const clamp01 = v => Math.max(0, Math.min(1, v));

// Lighten (amt > 0) or darken (amt < 0) a hex colour.
export function shade(hex, amt) {
  let c = hex.replace('#', '');
  if (c.length === 3) c = [...c].map(x => x + x).join('');
  const n = parseInt(c, 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round((t - r) * p + r);
  g = Math.round((t - g) * p + g);
  b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}

export function font(size, weight = 700) {
  return `${weight} ${size}px ${FONT}`;
}

// Shrinks the size until the text fits maxW.
export function fit(g, str, maxW, size, weight = 700) {
  g.font = font(size, weight);
  const w = g.measureText(str).width;
  return w > maxW ? Math.max(8, Math.floor((size * maxW) / w)) : size;
}

// Cartoon text: thick dark outline plus a drop shadow. Pass stroke: null for plain text (emoji).
export function text(g, str, x, y, size, o = {}) {
  const { fill = '#fff', stroke = INK, align = 'center', weight = 700, line = size * 0.18, shadow = true, baseline = 'middle', maxW = 0 } = o;
  if (maxW) size = fit(g, str, maxW, size, weight);
  g.font = font(size, weight);
  g.textAlign = align;
  g.textBaseline = baseline;
  g.lineJoin = 'round';
  if (stroke) {
    g.lineWidth = line;
    g.strokeStyle = stroke;
    if (shadow) g.strokeText(str, x, y + size * 0.08);
    g.strokeText(str, x, y);
  }
  g.fillStyle = fill;
  g.fillText(str, x, y);
}

export function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// A sticker: fill, thick outline and a solid shadow under it.
export function panel(g, x, y, w, h, r, fill = '#fff', depth = 6) {
  roundRect(g, x, y + depth, w, h, r);
  g.fillStyle = INK;
  g.fill();
  roundRect(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.stroke();
}

// A pill with text whose width follows the text. align: where x anchors the pill.
export function badge(g, x, y, str, size, o = {}) {
  const { fill = '#fff', color = INK, align = 'left', stroke = null, pad = size * 0.6 } = o;
  g.font = font(size);
  const w = g.measureText(str).width + pad * 2;
  const h = size * 1.6;
  const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  panel(g, left, y - h / 2, w, h, h / 2, fill, 5);
  text(g, str, left + w / 2, y + 1, size, { fill: color, stroke, shadow: false });
  return w;
}

export function star(g, x, y, r, color = '#ffd34d', rot = 0, outline = true) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.48 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
  if (outline) {
    g.lineJoin = 'round';
    g.lineWidth = Math.max(2, r * 0.14);
    g.strokeStyle = INK;
    g.stroke();
  }
}

// Rotating rays behind a scene, the classic "party" background.
export function sunburst(g, cx, cy, radius, rays, a, b, rot) {
  g.fillStyle = a;
  g.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  g.fillStyle = b;
  const step = (Math.PI * 2) / rays;
  for (let i = 0; i < rays; i += 2) {
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, radius, rot + i * step, rot + (i + 1) * step);
    g.closePath();
    g.fill();
  }
}

export function cloud(g, x, y, s, color = '#fff') {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, 28 * s, 0, Math.PI * 2);
  g.arc(x + 32 * s, y - 14 * s, 34 * s, 0, Math.PI * 2);
  g.arc(x + 70 * s, y, 28 * s, 0, Math.PI * 2);
  g.rect(x, y - 4 * s, 70 * s, 32 * s);
  g.fill();
}

// Deterministic pseudo-random numbers, so decorations stay put between frames.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function seedOf(str) {
  let h = 2166136261;
  for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 1000;
}
