// Laberinto a oscuras: a hedge maze on a snowy night, split screen. Everybody is in the same maze, but each
// panel only shows what your torch lights up. Find the gifts before the others (the stars are worth 3).
import { text, roundRect, INK, star } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, readStick, steer, separate, scaled } from './kit.js';
import { splitRects, inPanel, panelFrame } from './split.js';

const COLS = 13, ROWS = 8, CELL = 120, WALL = 14, R = 24;
const W = COLS * CELL, H = ROWS * CELL;
const SPEED = 300, DASH = 640, LIGHT = 250;
const DURATION = 70, GIFTS = 14, STARS = 2;
const STARTS = [[0, 0], [COLS - 1, ROWS - 1], [COLS - 1, 0], [0, ROWS - 1], [6, 0], [6, ROWS - 1], [0, 4], [COLS - 1, 3]];

function makeMaze() {
  const walls = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ({ e: true, s: true })));
  const seen = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const stack = [[0, 0]];
  seen[0][0] = true;
  while (stack.length) {
    const [r, c] = stack[stack.length - 1];
    const next = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([y, x]) => y >= 0 && y < ROWS && x >= 0 && x < COLS && !seen[y][x]);
    if (!next.length) { stack.pop(); continue; }
    const [y, x] = next[Math.floor(Math.random() * next.length)];
    if (y === r) walls[r][Math.min(c, x)].e = false; else walls[Math.min(r, y)][c].s = false;
    seen[y][x] = true;
    stack.push([y, x]);
  }
  // plenty of shortcuts: with several players there must be more than one way round
  for (let k = 0; k < 26; k++) {
    const r = Math.floor(Math.random() * ROWS), c = Math.floor(Math.random() * COLS);
    if (Math.random() < 0.5 && c < COLS - 1) walls[r][c].e = false; else if (r < ROWS - 1) walls[r][c].s = false;
  }
  const T = WALL, rects = [];
  rects.push({ x: -T / 2, y: -T / 2, w: W + T, h: T }, { x: -T / 2, y: H - T / 2, w: W + T, h: T }, { x: -T / 2, y: -T / 2, w: T, h: H + T }, { x: W - T / 2, y: -T / 2, w: T, h: H + T });
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (walls[r][c].e && c < COLS - 1) rects.push({ x: (c + 1) * CELL - T / 2, y: r * CELL - T / 2, w: T, h: CELL + T });
    if (walls[r][c].s && r < ROWS - 1) rects.push({ x: c * CELL - T / 2, y: (r + 1) * CELL - T / 2, w: CELL + T, h: T });
  }
  return { walls, rects };
}

export default {
  id: 'dark',
  name: 'Laberinto a oscuras',
  emoji: '🔦',
  color: '#3b3f8f',
  cat: 'fiesta',
  desc: 'Pantalla dividida: todos en el mismo laberinto de noche, pero cada uno solo ve lo que alumbra su linterna. Busca los regalos antes que nadie; las estrellas valen 3.',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Busca los regalos con tu linterna · 💨 acelerón',

  create(api) {
    const DUR = scaled(DURATION, 25);
    const maze = makeMaze();
    const used = new Set();
    const ps = api.players.map((p, i) => {
      const [c, r] = STARTS[i % STARTS.length];
      used.add(`${c},${r}`);
      return { p, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, vx: 0, vy: 0, ix: 0, iy: 0, dx: 0, dy: 1, dash: 0, cd: 0, walk: 0, seed: p.seed, score: 0, gifts: 0, glow: 0 };
    });
    const gifts = [];
    const cells = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!used.has(`${c},${r}`)) cells.push([c, r]);
    cells.sort(() => Math.random() - 0.5);
    cells.slice(0, GIFTS + STARS).forEach(([c, r], i) => gifts.push({ x: (c + 0.5) * CELL, y: (r + 0.5) * CELL, star: i < STARS, color: ['#e8283b', '#2fa84f', '#3f7fe0', '#b46bff', '#ff8c42'][i % 5], ph: Math.random() * 6 }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, endAt = null;

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.gifts} 🎁` })));
    }
    function collide(s) {
      for (const w of maze.rects) {
        const cx = clamp(s.x, w.x, w.x + w.w), cy = clamp(s.y, w.y, w.y + w.h);
        const dx = s.x - cx, dy = s.y - cy, d = Math.hypot(dx, dy);
        if (d >= R) continue;
        let nx, ny;
        if (d > 0.001) { nx = dx / d; ny = dy / d; } else {
          const l = s.x - w.x, rr = w.x + w.w - s.x, u = s.y - w.y, b = w.y + w.h - s.y, m = Math.min(l, rr, u, b);
          nx = m === l ? -1 : m === rr ? 1 : 0; ny = m === u ? -1 : m === b ? 1 : 0;
        }
        s.x = cx + nx * R; s.y = cy + ny * R;
        const vn = s.vx * nx + s.vy * ny;
        if (vn < 0) { s.vx -= vn * nx; s.vy -= vn * ny; }
      }
    }

    return {
      peek: () => ({ ps, gifts, maze, CELL }), // for the test bots
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0) { s.dash = 0.25; s.cd = 2; sfx.dash(); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
        if (!ps.length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DUR - t;
        if (left <= 0 || (endAt !== null && t >= endAt)) return end();
        hurry(tick, left);
        for (const s of ps) {
          s.dash -= dt; s.cd -= dt; s.glow = Math.max(0, s.glow - dt);
          steer(s, dt, SPEED, { grip: 14, dash: DASH });
          collide(s);
          for (let i = gifts.length - 1; i >= 0; i--) {
            const gi = gifts[i];
            if (Math.hypot(gi.x - s.x, gi.y - s.y) > R + 26) continue;
            gifts.splice(i, 1);
            const v = gi.star ? 3 : 1;
            s.score += v; s.gifts++; s.glow = 0.6;
            if (gi.star) sfx.bigCoin(); else sfx.coin();
            fx.pop(gi.x, gi.y - 40, `+${v}`, { fill: s.p.color, size: 30 });
            fx.burst(gi.x, gi.y, { n: 14, colors: [gi.star ? '#ffd34d' : gi.color, '#fff'], speed: 260, size: 7, life: 0.6 });
            api.sendTo(s.p.id, { t: 'vibrate', ms: gi.star ? 120 : 50 });
            if (!gifts.length && endAt === null) endAt = t + 1.2;
          }
        }
        separate(ps, () => R);
        for (const s of ps) collide(s);
      },
      draw(g, w, h) {
        g.fillStyle = '#0b0d1e'; g.fillRect(0, 0, w, h);
        const rects = splitRects(ps.length, w, h);
        const now = performance.now() / 1000;
        rects.forEach((r, i) => {
          const me = ps[i];
          if (!me) return spare(g, r, gifts.length, now);
          const s = clamp(Math.min(r.w / 620, r.h / 430), 0.45, 1.35);
          const vw = r.w / s, vh = r.h / s;
          const cx = vw >= W + 60 ? (W - vw) / 2 : clamp(me.x - vw / 2, -30, W + 30 - vw);
          const cy = vh >= H + 60 ? (H - vh) / 2 : clamp(me.y - vh / 2, -30, H + 30 - vh);
          inPanel(g, r, () => {
            g.save();
            g.scale(s, s);
            g.translate(-cx, -cy);
            // snowy floor and hedges
            g.fillStyle = '#e4edf8'; g.fillRect(-60, -60, W + 120, H + 120);
            g.fillStyle = '#d6e2f1';
            for (let rr = 0; rr < ROWS; rr++) for (let c = 0; c < COLS; c++) if ((rr + c) % 2) g.fillRect(c * CELL, rr * CELL, CELL, CELL);
            for (const gi of gifts) drawGift(g, gi, t);
            g.fillStyle = '#2f6b3a';
            for (const q of maze.rects) { roundRect(g, q.x, q.y, q.w, q.h, 6); g.fill(); }
            g.fillStyle = '#ffffff';
            for (const q of maze.rects) g.fillRect(q.x + 2, q.y + 2, Math.max(0, q.w - 4), 5);
            for (const o of ps) drawBuddy(g, o.x, o.y + R * 0.9, R, o.p.color, { t, seed: o.seed, style: o.p.style, img: o.p.img, walk: o.walk, lookX: o.dx, lookY: o.dy, mood: o.glow > 0 ? 'win' : 'focus' });
            fx.draw(g);
            g.restore();
            // darkness: only the torch around me is lit
            const px = (me.x - cx) * s, py = (me.y - cy) * s;
            const rad = LIGHT * s * (1 + Math.sin(t * 13) * 0.015 + me.glow * 0.25);
            const dark = g.createRadialGradient(px + me.dx * rad * 0.25, py + me.dy * rad * 0.25, rad * 0.35, px, py, rad);
            dark.addColorStop(0, 'rgba(6,8,24,0)');
            dark.addColorStop(1, 'rgba(6,8,24,.97)');
            g.fillStyle = dark; g.fillRect(0, 0, r.w, r.h);
            // a faint twinkle where the gifts are, to give a hint in the dark
            for (const gi of gifts) {
              const gx = (gi.x - cx) * s, gy = (gi.y - cy) * s;
              if (gx < -20 || gy < -20 || gx > r.w + 20 || gy > r.h + 20) continue;
              const a = 0.18 + 0.18 * Math.sin(t * 3 + gi.ph);
              g.fillStyle = gi.star ? `rgba(255,220,80,${a + 0.1})` : `rgba(255,255,255,${a})`;
              g.beginPath(); g.arc(gx, gy, (gi.star ? 5 : 3.5) * Math.max(0.8, s), 0, Math.PI * 2); g.fill();
            }
          });
          panelFrame(g, r, me.p, `${me.score} pts`);
        });
        scoreStrip(g, ps, '🔦', s => s.score);
        timer(g, w, (endAt ?? DUR) - t);
      },
    };
  },
};

function drawGift(g, gi, t) {
  const bob = Math.sin(t * 3 + gi.ph) * 4;
  if (gi.star) { star(g, gi.x, gi.y + bob, 22, '#ffd34d', t * 0.8); return; }
  const s = 30;
  roundRect(g, gi.x - s / 2, gi.y - s / 2 + bob, s, s, 5); g.fillStyle = gi.color; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#ffd34d'; g.fillRect(gi.x - 3, gi.y - s / 2 + bob, 6, s); g.fillRect(gi.x - s / 2, gi.y - 3 + bob, s, 6);
}

// A spare panel (3, 5 or 7 players): how many gifts are left, under the snow.
function spare(g, r, left, now) {
  inPanel(g, r, () => {
    const grd = g.createLinearGradient(0, 0, 0, r.h);
    grd.addColorStop(0, '#1b2350'); grd.addColorStop(1, '#3b3f8f');
    g.fillStyle = grd; g.fillRect(0, 0, r.w, r.h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(255,255,255,${0.3 + 0.3 * Math.sin(now * 2 + i)})`;
      g.fillRect((i * 97.3) % r.w, ((i * 61.7) + now * 30 * (1 + (i % 3))) % r.h, 3, 3);
    }
    text(g, '🔦', r.w / 2, r.h * 0.36, Math.min(80, r.h * 0.22), { stroke: null });
    text(g, `Quedan ${left} regalo${left === 1 ? '' : 's'}`, r.w / 2, r.h * 0.62, Math.min(34, r.w / 10), { fill: '#ffd34d' });
  });
  roundRect(g, r.x, r.y, r.w, r.h, 16); g.lineWidth = 7; g.strokeStyle = INK; g.stroke();
}
