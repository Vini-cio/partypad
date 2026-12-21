// Small canvas helpers shared by the games.

export function text(g, str, x, y, size, color = '#fff', align = 'center', weight = 800) {
  g.font = `${weight} ${size}px ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(str, x, y);
}

export function avatar(g, x, y, r, color, label = '', alpha = 1) {
  g.save();
  g.globalAlpha = alpha;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = Math.max(2, r * 0.12);
  g.strokeStyle = '#0d0f14';
  g.stroke();
  if (label) text(g, label, x, y + 1, r * 0.95, '#0d0f14');
  g.restore();
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function star(g, x, y, r, color = '#ffd34d') {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = '#0d0f14';
  g.stroke();
}

export const initial = name => (name || '?').trim().charAt(0).toUpperCase();
