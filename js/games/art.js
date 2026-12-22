// Shared scenery for the winter games: sky, mountains, snowy pines, snowy ground and a proper snowman.
// Everything follows the same cartoon style as the buddies: soft gradients, thick dark outline.
import { INK, shade } from './gfx.js';

const SKIES = {
  day: ['#4aa8ff', '#bfe6ff'],
  dusk: ['#5b4b9a', '#ffb27a'],
  night: ['#0b1a3a', '#2c4a80'],
};

// Sky gradient with the sun or the moon, a few soft clouds and, at night, twinkling stars.
export function sky(g, w, h, t = 0, mood = 'day', o = {}) {
  const [a, b] = SKIES[mood] || SKIES.day;
  const grd = g.createLinearGradient(0, 0, 0, h * (o.to ?? 0.8));
  grd.addColorStop(0, a); grd.addColorStop(1, b);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  const sx = w * (o.sunX ?? 0.82), sy = h * (o.sunY ?? 0.2);
  if (mood === 'night') {
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(t * 2 + i * 1.7)})`;
      const x = (i * 263.3) % w, y = (i * 151.7) % (h * 0.55);
      g.fillRect(x, y, i % 5 ? 2 : 3, i % 5 ? 2 : 3);
    }
    halo(g, sx, sy, 46, 'rgba(255,250,220,.25)');
    g.fillStyle = '#fff6d6'; g.beginPath(); g.arc(sx, sy, 34, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(200,190,150,.45)';
    for (const [dx, dy, r] of [[-10, -8, 7], [9, 6, 5], [-4, 12, 4]]) { g.beginPath(); g.arc(sx + dx, sy + dy, r, 0, Math.PI * 2); g.fill(); }
  } else {
    halo(g, sx, sy, 70, mood === 'dusk' ? 'rgba(255,200,120,.35)' : 'rgba(255,255,210,.35)');
    g.fillStyle = mood === 'dusk' ? '#ffcf6b' : '#fff3a8'; g.beginPath(); g.arc(sx, sy, 42, 0, Math.PI * 2); g.fill();
  }
  if (o.clouds !== false) {
    const c = mood === 'night' ? 'rgba(180,200,240,.18)' : mood === 'dusk' ? 'rgba(255,220,230,.55)' : 'rgba(255,255,255,.8)';
    for (let i = 0; i < 4; i++) {
      const x = ((i * 0.29 + t * 0.006 * (1 + i * 0.3)) % 1.3 - 0.15) * w, y = h * (0.1 + (i % 3) * 0.08);
      puff(g, x, y, 34 + (i % 2) * 14, c);
    }
  }
}

function halo(g, x, y, r, c) {
  const grd = g.createRadialGradient(x, y, r * 0.4, x, y, r * 2.4);
  grd.addColorStop(0, c); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(x, y, r * 2.4, 0, Math.PI * 2); g.fill();
}
function puff(g, x, y, s, c) {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, s, 0, Math.PI * 2); g.arc(x + s, y + s * 0.2, s * 0.8, 0, Math.PI * 2); g.arc(x - s, y + s * 0.25, s * 0.7, 0, Math.PI * 2);
  g.fill();
}

// Two ranges of mountains with snow caps, the near one darker. baseY is where they meet the ground.
export function mountains(g, w, baseY, o = {}) {
  const night = o.mood === 'night';
  const layers = [
    { h: o.height ?? 230, step: 260, col: night ? '#2b3f6e' : o.mood === 'dusk' ? '#8e7ab8' : '#9cc3e6', off: 40 },
    { h: (o.height ?? 230) * 0.62, step: 190, col: night ? '#1f3158' : o.mood === 'dusk' ? '#6f5d9e' : '#7aa9d6', off: 130 },
  ];
  for (const L of layers) {
    const peaks = [];
    for (let x = -L.step + (L.off % L.step); x < w + L.step; x += L.step) peaks.push([x, baseY - L.h * (0.7 + 0.3 * Math.abs(Math.sin(x * 0.013 + L.off)))]);
    g.fillStyle = L.col;
    g.beginPath(); g.moveTo(-10, baseY);
    for (let i = 0; i < peaks.length; i++) {
      const [px, py] = peaks[i];
      g.lineTo(px - L.step / 2, baseY - L.h * 0.25);
      g.lineTo(px, py);
    }
    g.lineTo(w + 10, baseY - L.h * 0.25); g.lineTo(w + 10, baseY); g.closePath(); g.fill();
    // snow caps
    g.fillStyle = night ? '#c8d6f0' : '#ffffff';
    for (const [px, py] of peaks) {
      const d = L.h * 0.22;
      g.beginPath(); g.moveTo(px, py);
      g.lineTo(px + d * 0.9, py + d); g.lineTo(px + d * 0.4, py + d * 0.8); g.lineTo(px, py + d * 1.1);
      g.lineTo(px - d * 0.45, py + d * 0.8); g.lineTo(px - d * 0.9, py + d); g.closePath(); g.fill();
    }
  }
}

// A pine with snow on each tier. (x, y) is the foot of the trunk; s is the height in pixels.
export function pine(g, x, y, s, o = {}) {
  const dark = o.dark ? -0.35 : 0;
  g.save();
  g.translate(x, y);
  g.lineJoin = 'round';
  g.fillStyle = '#6b3f23'; g.fillRect(-s * 0.05, -s * 0.12, s * 0.1, s * 0.12);
  for (let k = 0; k < 3; k++) {
    const top = -s * (1 - k * 0.24), bot = -s * (0.5 - k * 0.17), half = s * (0.2 + k * 0.08);
    g.beginPath(); g.moveTo(0, top); g.lineTo(half, bot); g.lineTo(-half, bot); g.closePath();
    g.fillStyle = shade(k % 2 ? '#1a8a4a' : '#1fa463', dark); g.fill();
    if (o.outline !== false) { g.lineWidth = Math.max(2, s * 0.03); g.strokeStyle = INK; g.stroke(); }
    // snow resting on the tier
    g.fillStyle = '#f4fbff';
    g.beginPath(); g.moveTo(0, top); g.lineTo(half * 0.45, top + (bot - top) * 0.45);
    g.quadraticCurveTo(0, top + (bot - top) * 0.6, -half * 0.45, top + (bot - top) * 0.45); g.closePath(); g.fill();
    g.beginPath(); g.ellipse(0, bot - s * 0.01, half * 0.8, s * 0.03, 0, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

// Snowy ground from y down, with soft bumps, a blue shadow at the bottom and sparkles.
export function snowGround(g, w, y, h, t = 0, o = {}) {
  const grd = g.createLinearGradient(0, y, 0, y + h);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(1, o.deep || '#cfe5f7');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(-10, y + h);
  for (let x = -10; x <= w + 40; x += 40) g.lineTo(x, y + Math.sin(x * 0.012 + (o.phase || 0)) * (o.bump ?? 6));
  g.lineTo(w + 10, y + h); g.closePath(); g.fill();
  if (o.outline !== false) { g.lineWidth = 5; g.strokeStyle = INK; g.stroke(); }
  for (let i = 0; i < 24; i++) {
    const a = 0.25 + 0.5 * Math.max(0, Math.sin(t * 3 + i * 2.3));
    g.fillStyle = `rgba(160,200,240,${a})`;
    g.fillRect((i * 197.3) % w, y + 14 + (i * 53.1) % Math.max(10, h - 20), 3, 3);
  }
}

// Sky, mountains, a few pines and snowy ground. Returns nothing; the ground starts at groundY.
export function winterScene(g, w, h, t, o = {}) {
  const groundY = o.groundY ?? h * 0.78;
  sky(g, w, h, t, o.mood || 'day', o);
  mountains(g, w, groundY, { mood: o.mood, height: o.mountains ?? h * 0.3 });
  if (o.pines !== false) {
    for (let i = 0; i < 7; i++) {
      const x = ((i * 0.153 + 0.04) % 1) * w, s = h * (0.1 + (i % 3) * 0.035);
      pine(g, x, groundY + 4, s, { dark: o.mood === 'night', outline: false });
    }
  }
  snowGround(g, w, groundY, h - groundY, t, { outline: o.outline });
}

// A snowman standing at (x, y) (the bottom of the lower ball). s = 1 is about 270 px tall.
// o.hand: { x, y } in screen space where the stick hand on the side o.side (-1 left / 1 right) should end.
export function drawSnowman(g, x, y, s = 1, o = {}) {
  const t = o.t || 0, side = o.side || 1, look = o.look ?? side;
  const balls = [[0, -62, 62], [0, -160, 46], [0, -236, 36]];
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineJoin = 'round'; g.lineCap = 'round';
  // shadow on the snow
  g.fillStyle = 'rgba(40,70,120,.22)';
  g.beginPath(); g.ellipse(6, 2, 76, 16, 0, 0, Math.PI * 2); g.fill();
  // arms behind the body
  const shoulder = (sd) => [sd * 38, -172];
  const arm = (sd, hx, hy) => {
    const [sx, sy] = shoulder(sd);
    const ex = hx ?? sd * 96, ey = hy ?? -206 + Math.sin(t * 2 + sd) * 6;
    g.strokeStyle = INK; g.lineWidth = 13;
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
    g.strokeStyle = '#8a5a3b'; g.lineWidth = 7; g.stroke();
    // two twigs near the hand
    const dx = ex - sx, dy = ey - sy, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    for (const [k, a] of [[0.75, 0.7], [0.88, -0.7]]) {
      const bx = sx + dx * k, by = sy + dy * k;
      const tx = bx + (ux * Math.cos(a) - uy * Math.sin(a)) * 22, ty = by + (ux * Math.sin(a) + uy * Math.cos(a)) * 22;
      g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      g.strokeStyle = '#8a5a3b'; g.lineWidth = 4; g.stroke();
    }
  };
  const local = o.hand ? [(o.hand.x - x) / s, (o.hand.y - y) / s] : [undefined, undefined];
  arm(side, local[0], local[1]);
  arm(-side);
  // the three balls with a soft blue shading
  for (const [bx, by, r] of balls) {
    const grd = g.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.15, bx, by, r * 1.05);
    grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.65, '#f1f7ff'); grd.addColorStop(1, '#bcd6ee');
    g.fillStyle = grd;
    g.beginPath(); g.arc(bx, by, r, 0, Math.PI * 2); g.fill();
    g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
  }
  // coal buttons
  g.fillStyle = INK;
  for (const by of [-176, -152, -128]) { g.beginPath(); g.arc(look * 4, by, 5.5, 0, Math.PI * 2); g.fill(); }
  // scarf with stripes and a tail that flaps
  const flap = Math.sin(t * 5) * 6;
  g.fillStyle = '#e8283b';
  g.beginPath(); g.ellipse(0, -204, 40, 12, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.stroke();
  g.beginPath();
  g.moveTo(-side * 18, -200); g.lineTo(-side * 30 - flap * side, -150); g.lineTo(-side * 12 - flap * side, -146); g.lineTo(-side * 4, -198); g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#fff';
  for (const k of [-24, -8, 8, 24]) g.fillRect(k - 3, -212, 6, 16);
  g.fillRect(-side * 22 - flap * side * 0.6 - 7, -168, 14, 5);
  // face looking to `look`
  const fx = look * 8;
  const blink = Math.sin(t * 1.3 + x * 0.01) > 0.97;
  g.fillStyle = INK;
  for (const ex of [-12, 12]) {
    if (blink) { g.fillRect(fx + ex - 6, -244, 12, 3); continue; }
    g.beginPath(); g.ellipse(fx + ex, -244, 5, 6.5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(fx + ex - 1.5, -246.5, 1.8, 0, Math.PI * 2); g.fill(); g.fillStyle = INK;
  }
  g.fillStyle = 'rgba(255,110,140,.45)';
  for (const ex of [-22, 22]) { g.beginPath(); g.ellipse(fx + ex, -230, 6, 4, 0, 0, Math.PI * 2); g.fill(); }
  // carrot nose
  const grd = g.createLinearGradient(fx, -236, fx + look * 34, -232);
  grd.addColorStop(0, '#ff8c1a'); grd.addColorStop(1, '#ffb347');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(fx - look * 2, -242); g.lineTo(fx + look * 34, -233); g.lineTo(fx - look * 2, -228); g.closePath(); g.fill();
  g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  g.strokeStyle = 'rgba(160,70,0,.6)'; g.lineWidth = 2;
  for (const k of [8, 18]) { g.beginPath(); g.moveTo(fx + look * k, -238 + k * 0.2); g.lineTo(fx + look * (k + 3), -232); g.stroke(); }
  // coal smile
  g.fillStyle = INK;
  for (let i = 0; i < 5; i++) { const a = Math.PI * (0.25 + i * 0.125); g.beginPath(); g.arc(fx + Math.cos(a) * 16, -232 + Math.sin(a) * 12, 2.6, 0, Math.PI * 2); g.fill(); }
  // top hat with a holly sprig
  g.save();
  g.translate(0, -266); g.rotate(-look * 0.12);
  g.fillStyle = '#2a2a3a';
  g.beginPath(); g.ellipse(0, 0, 40, 9, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.rect(-24, -46, 48, 46); g.fill(); g.stroke();
  g.fillStyle = '#c0392b'; g.fillRect(-24, -14, 48, 10);
  g.fillStyle = '#4a4a60'; g.fillRect(-18, -42, 6, 26);
  g.fillStyle = '#1fa463';
  for (const a of [-0.6, 0.4]) { g.beginPath(); g.ellipse(14 + Math.cos(a) * 9, -9 + Math.sin(a) * 6, 9, 4.5, a, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#e8283b';
  for (const [bx, by] of [[12, -10], [17, -6]]) { g.beginPath(); g.arc(bx, by, 3.6, 0, Math.PI * 2); g.fill(); }
  g.restore();
  g.restore();
  return { x: x + (local[0] ?? side * 96) * s, y: y + (local[1] ?? -206) * s };
}

// Background around a top-down arena. r = the arena on screen { x, y, w, h }.
// Outdoors: sky, mountains peeking behind, snowy ground, pines in the margins and a shadow under the arena.
// o.indoor: a cosy room instead (wallpaper, a garland of lights and a wooden floor).
export function arenaBackdrop(g, w, h, r, o = {}) {
  const t = performance.now() / 1000;
  if (o.indoor) {
    const wall = g.createLinearGradient(0, 0, 0, h);
    wall.addColorStop(0, o.wall || '#7a2e3a'); wall.addColorStop(1, shade(o.wall || '#7a2e3a', -0.35));
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.05)';
    for (let x = 0; x < w; x += 56) g.fillRect(x, 0, 24, h);
    const floorY = r.y + r.h * 0.35;
    const wood = g.createLinearGradient(0, floorY, 0, h);
    wood.addColorStop(0, '#a8703f'); wood.addColorStop(1, '#6b4223');
    g.fillStyle = wood; g.fillRect(0, floorY, w, h - floorY);
    g.strokeStyle = 'rgba(60,30,10,.35)'; g.lineWidth = 2;
    for (let y = floorY + 30; y < h; y += 34) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    // garland with blinking bulbs along the top
    g.strokeStyle = '#1a6b3a'; g.lineWidth = 8;
    g.beginPath(); for (let x = 0; x <= w; x += 20) g.lineTo(x, 70 + Math.sin(x / 90) * 10); g.stroke();
    const cols = ['#ff3b3b', '#ffd34d', '#4fc3ff', '#2ecc71', '#ff6fb5'];
    for (let i = 0, x = 30; x < w; x += 70, i++) {
      const on = Math.sin(t * 3 + i * 1.7) > -0.3;
      g.fillStyle = on ? cols[i % cols.length] : shade(cols[i % cols.length], -0.5);
      g.beginPath(); g.ellipse(x, 84 + Math.sin(x / 90) * 10, 7, 10, 0, 0, Math.PI * 2); g.fill();
    }
  } else {
    sky(g, w, h, t, o.mood || 'day', { clouds: o.mood !== 'night', to: 0.5, sunX: 0.9, sunY: 0.12 });
    const groundY = Math.min(h * 0.45, r.y + 60);
    mountains(g, w, groundY, { mood: o.mood, height: Math.max(80, groundY - 30) * 0.8 });
    snowGround(g, w, groundY, h - groundY, t, { outline: false, bump: 4, deep: o.mood === 'night' ? '#9fb6d6' : '#cfe5f7' });
    if (o.mood === 'night') { g.fillStyle = 'rgba(10,20,60,.35)'; g.fillRect(0, groundY, w, h - groundY); }
    // pines in the side margins when there is room
    const left = r.x, right = w - (r.x + r.w);
    for (const [x0, room] of [[0, left], [r.x + r.w, right]]) {
      if (room < 50) continue;
      for (let k = 0; k < 4; k++) {
        const s = Math.min(room * 0.9, 120) * (0.7 + (k % 2) * 0.3);
        pine(g, x0 + room * (k % 2 ? 0.65 : 0.35), groundY + 40 + k * (h - groundY - 40) / 4 + s * 0.6, s, { dark: o.mood === 'night' });
      }
    }
  }
  // soft shadow under the arena
  if (o.shadow === false) return;
  g.fillStyle = 'rgba(10,20,50,.28)';
  g.beginPath();
  const R = 30;
  g.moveTo(r.x + R + 10, r.y + 16); g.arcTo(r.x + r.w + 18, r.y + 16, r.x + r.w + 18, r.y + r.h + 22, R);
  g.arcTo(r.x + r.w + 18, r.y + r.h + 22, r.x + 10, r.y + r.h + 22, R); g.arcTo(r.x + 10, r.y + r.h + 22, r.x + 10, r.y + 16, R);
  g.arcTo(r.x + 10, r.y + 16, r.x + r.w + 18, r.y + 16, R); g.fill();
}
