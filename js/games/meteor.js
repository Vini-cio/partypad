// Lluvia de meteoritos: a warning circle marks where each meteor will land. Get out of the way
// with the stick (💨 dashes). Get hit and you are out. Last one standing wins.
import { text, roundRect, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, hurry, elimRanking, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900;
const R = 32;
const SPEED = 420, DASH = 1100, DASH_T = 0.2, DASH_CD = 1.6;
const WARN = 1.3;
const DURATION_BASE = 70;

export default {
  id: 'meteor',
  name: 'Lluvia de meteoritos',
  emoji: '☄️',
  color: '#8e7cff',
  cat: 'accion',
  desc: 'Caen meteoritos donde ves el círculo rojo: ¡apártate! Usa 💨 para esquivar en el último momento. El último en pie gana.',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Muévete · 💨 esquiva',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return { p, x: W / 2 + Math.cos(a) * 250, y: H / 2 + Math.sin(a) * 180, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, dash: 0, cd: 0, out: false, outAt: 0, walk: 0, seed: p.seed };
    });
    const rocks = []; // { x, y, r, t }
    const craters = [];
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, spawnT = 1.5, ended = false, endAt = null;
    const alive = () => ps.filter(s => !s.out);

    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => (s.out ? `${s.outAt.toFixed(1)} s` : '¡Superviviente! 👑')));
    }
    function spawn() {
      // aim near a random living player so nobody can just hide in a corner
      const al = alive();
      const target = al[Math.floor(Math.random() * al.length)];
      const r = 70 + Math.random() * 60 + Math.min(60, t * 1.2);
      const x = clamp((target ? target.x : W / 2) + (Math.random() - 0.5) * 360, 40, W - 40);
      const y = clamp((target ? target.y : H / 2) + (Math.random() - 0.5) * 260, 40, H - 40);
      rocks.push({ x, y, r, t: 0 });
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') {
          s.ix = clamp(+msg.x || 0, -1, 1); s.iy = clamp(+msg.y || 0, -1, 1);
          const l = Math.hypot(s.ix, s.iy);
          if (l > 0.2) { s.dx = s.ix / l; s.dy = s.iy / l; }
        } else if (msg.k === 'a' && s.cd <= 0) { s.dash = DASH_T; s.cd = DASH_CD; sfx.dash(); fx.dust(s.x, s.y, Math.atan2(-s.dy, -s.dx), 6); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
        if (!alive().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0 || (endAt !== null && t >= endAt)) return end();
        hurry(tick, left);
        spawnT -= dt;
        if (spawnT <= 0) {
          const k = 1 + Math.floor(t / 15);
          for (let i = 0; i < k; i++) spawn();
          spawnT = Math.max(0.45, 1.3 - t * 0.012);
        }
        for (const s of ps) {
          if (s.out) continue;
          s.dash -= dt; s.cd -= dt;
          let tx, ty;
          if (s.dash > 0) { tx = s.dx * DASH; ty = s.dy * DASH; }
          else { const l = Math.hypot(s.ix, s.iy), m = l > 1 ? 1 / l : 1; tx = s.ix * m * SPEED; ty = s.iy * m * SPEED; }
          const k = Math.min(1, dt * (s.dash > 0 ? 30 : 10));
          s.vx += (tx - s.vx) * k; s.vy += (ty - s.vy) * k;
          s.x = clamp(s.x + s.vx * dt, R, W - R); s.y = clamp(s.y + s.vy * dt, R * 2, H - 8);
          s.walk += Math.hypot(s.vx, s.vy) * dt * 0.045;
        }
        for (let i = rocks.length - 1; i >= 0; i--) {
          const rk = rocks[i];
          rk.t += dt;
          if (rk.t >= WARN) {
            rocks.splice(i, 1);
            craters.push({ x: rk.x, y: rk.y, r: rk.r, life: 3 });
            sfx.crash();
            fx.shake(8, 0.2);
            fx.burst(rk.x, rk.y, { n: 20, colors: ['#ff8c42', '#ffd34d', '#8a7a6a'], speed: 460, size: 11, life: 0.7 });
            for (const s of alive()) {
              if (Math.hypot(s.x - rk.x, s.y - R * 0.6 - rk.y) < rk.r + R * 0.4) {
                s.out = true; s.outAt = t;
                fx.pop(s.x, s.y - 80, `¡${s.p.name} fuera!`, { fill: s.p.color, size: 30 });
                api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
                api.sendTo(s.p.id, { t: 'toast', text: '☄️ ¡Te dio un meteorito!', kind: 'no' });
              }
            }
            const al = alive();
            if ((al.length === 0 || (al.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
          }
        }
        for (const c of craters) c.life -= dt;
        while (craters.length && craters[0].life <= 0) craters.shift();
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { mood: 'night' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        roundRect(g, -16, -16, W + 32, H + 32, 40);
        g.fillStyle = '#c9b8a0'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        g.fillStyle = '#bba78d';
        for (let i = 0; i < 30; i++) { g.beginPath(); g.ellipse((i * 431) % W, (i * 271) % H, 40 + (i % 3) * 20, 16, 0, 0, Math.PI * 2); g.fill(); }
        for (const c of craters) {
          g.globalAlpha = Math.min(1, c.life);
          g.fillStyle = '#6b5a48'; g.beginPath(); g.ellipse(c.x, c.y, c.r * 0.8, c.r * 0.5, 0, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1;
        }
        for (const rk of rocks) {
          const k = rk.t / WARN;
          g.fillStyle = `rgba(255,40,40,${0.15 + 0.25 * k})`;
          g.beginPath(); g.ellipse(rk.x, rk.y, rk.r, rk.r * 0.62, 0, 0, Math.PI * 2); g.fill();
          g.lineWidth = 4; g.strokeStyle = `rgba(255,40,40,${0.5 + 0.5 * Math.sin(t * 20)})`; g.stroke();
          g.beginPath(); g.ellipse(rk.x, rk.y, rk.r * k, rk.r * 0.62 * k, 0, 0, Math.PI * 2); g.stroke();
        }
        for (const pl of [...ps].filter(p => !p.out).sort((a, b) => a.y - b.y)) {
          drawBuddy(g, pl.x, pl.y, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, mood: rocks.some(rk => Math.hypot(pl.x - rk.x, pl.y - rk.y) < rk.r + R) ? 'ouch' : 'focus', hat: null });
          text(g, pl.p.name, pl.x, pl.y + 22, 20, { fill: pl.p.color });
        }
        // falling meteors (drawn on top)
        for (const rk of rocks) {
          const k = rk.t / WARN;
          const my = rk.y - (1 - k) * 900, mx = rk.x + (1 - k) * 300;
          g.strokeStyle = 'rgba(255,200,80,.5)'; g.lineWidth = 18 * k + 4;
          g.beginPath(); g.moveTo(mx + 120, my - 360); g.lineTo(mx, my); g.stroke();
          g.fillStyle = '#7a5a3a'; g.beginPath(); g.arc(mx, my, 18 + rk.r * 0.25, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '☄️', p => (p.out ? p.outAt : 1e4), { text: p => (p.out ? '💥' : '❤️'), dim: p => p.out });
        timer(g, w, DURATION - t);
      },
    };
  },
};
