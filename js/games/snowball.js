// Guerra de bolas de nieve: move with the stick, throw with A towards where you are facing.
// Snow forts block the balls. Every hit is a point and freezes the victim for a moment.
import { text, badge, roundRect, rng, INK } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { arenaBackdrop } from './art.js';
import { scaled } from './kit.js';

const W = 1600, H = 900;
const R = 34;
const SPEED = 400;
const BALL_SPEED = 1100;
const BALL_LIFE = 0.9;
const RELOAD = 0.55;
const STUN = 1.1;
const DURATION_BASE = 50;

export default {
  id: 'snowball', minPlayers: 2,
  name: 'Guerra de bolas de nieve',
  emoji: '☃️',
  color: '#7fd3ff',
  cat: 'accion',
  desc: 'Muévete con el joystick y lanza bolas de nieve con ❄️. Escóndete tras los fuertes. ¡Cada impacto es un punto!',
  controls: 'stick',
  aLabel: '❄️',
  hint: 'Muévete · ❄️ lanza hacia donde miras',
  snow: true,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const kids = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.4;
      return { p, x: W / 2 + Math.cos(a) * 620, y: H / 2 + Math.sin(a) * 330, vx: 0, vy: 0, ix: 0, iy: 0, dx: -Math.cos(a), dy: -Math.sin(a), score: 0, hits: 0, cd: 0, stun: 0, walk: 0, throwT: 0, seed: p.seed };
    });
    const rand = rng(7);
    const forts = [
      { x: W / 2, y: H / 2, r: 80 }, { x: W * 0.27, y: H * 0.3, r: 62 }, { x: W * 0.73, y: H * 0.3, r: 62 },
      { x: W * 0.27, y: H * 0.72, r: 62 }, { x: W * 0.73, y: H * 0.72, r: 62 }, { x: W * 0.5, y: H * 0.12, r: 46 }, { x: W * 0.5, y: H * 0.9, r: 46 },
    ];
    const pines = Array.from({ length: 10 }, (_, i) => ({ x: i < 5 ? 30 + rand() * 40 : W - 30 - rand() * 40, y: 80 + (i % 5) * 180 + rand() * 40 }));
    const balls = [];
    const splats = [];
    const fx = new FX();
    let t = 0, lastTick = 99, ended = false;

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...kids].sort((a, b) => b.score - a.score).map(k => ({ id: k.p.id, score: k.score, label: `${k.score} ❄️` })));
    }
    const blocked = (x, y, rad) => forts.find(f => Math.hypot(f.x - x, f.y - y) < f.r + rad);

    return {
      input(pid, msg) {
        const k = kids.find(k => k.p.id === pid);
        if (!k) return;
        if (msg.k === 'stick') {
          k.ix = clamp(+msg.x || 0, -1, 1);
          k.iy = clamp(+msg.y || 0, -1, 1);
          const len = Math.hypot(k.ix, k.iy);
          if (len > 0.2) { k.dx = k.ix / len; k.dy = k.iy / len; }
        } else if (msg.k === 'a' && k.cd <= 0 && k.stun <= 0) {
          k.cd = RELOAD;
          k.throwT = 0.2;
          balls.push({ o: k, x: k.x + k.dx * R, y: k.y - R + k.dy * R, vx: k.dx * BALL_SPEED, vy: k.dy * BALL_SPEED, life: BALL_LIFE });
          sfx.throw();
        }
      },
      leave(pid) {
        const i = kids.findIndex(k => k.p.id === pid);
        if (i >= 0) kids.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        if (left <= 5 && Math.ceil(left) !== lastTick) { lastTick = Math.ceil(left); sfx.hurry(); }
        for (const k of kids) {
          k.cd -= dt; k.stun -= dt; k.throwT -= dt;
          let tx = 0, ty = 0;
          if (k.stun <= 0) {
            const len = Math.hypot(k.ix, k.iy), m = len > 1 ? 1 / len : 1;
            tx = k.ix * m * SPEED; ty = k.iy * m * SPEED;
          }
          const s = Math.min(1, dt * 10);
          k.vx += (tx - k.vx) * s; k.vy += (ty - k.vy) * s;
          let nx = clamp(k.x + k.vx * dt, R, W - R), ny = clamp(k.y + k.vy * dt, R * 2, H - 10);
          const f = blocked(nx, ny - R * 0.4, R * 0.8);
          if (f) {
            // slide around the fort
            const ax = nx - f.x, ay = ny - R * 0.4 - f.y, d = Math.hypot(ax, ay) || 1;
            nx = f.x + (ax / d) * (f.r + R * 0.8);
            ny = f.y + (ay / d) * (f.r + R * 0.8) + R * 0.4;
          }
          k.x = nx; k.y = ny;
          k.walk += Math.hypot(k.vx, k.vy) * dt * 0.045;
        }
        for (let i = balls.length - 1; i >= 0; i--) {
          const b = balls[i];
          b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
          let gone = b.life <= 0 || b.x < 0 || b.x > W || b.y < 0 || b.y > H;
          if (!gone && blocked(b.x, b.y, 8)) { gone = true; fx.burst(b.x, b.y, { n: 8, colors: ['#fff', '#dff3ff'], speed: 200, size: 7, life: 0.4 }); sfx.splat(); }
          if (!gone) {
            const v = kids.find(k => k !== b.o && Math.hypot(k.x - b.x, k.y - R - b.y) < R + 10);
            if (v) {
              gone = true;
              if (v.stun <= 0) {
                b.o.score++;
                v.hits++;
                v.stun = STUN;
                v.vx = b.vx * 0.4; v.vy = b.vy * 0.4;
                fx.pop(v.x, v.y - R * 2.8, '¡PLAF!', { fill: '#7fd3ff', size: 36 });
                fx.pop(b.o.x, b.o.y - R * 2.8, '+1', { fill: b.o.p.color, size: 30 });
                api.sendTo(v.p.id, { t: 'vibrate', ms: 200 });
                api.sendTo(b.o.p.id, { t: 'vibrate', ms: 40 });
              }
              fx.burst(b.x, b.y, { n: 16, colors: ['#fff', '#dff3ff', '#bfe6ff'], speed: 320, size: 9, life: 0.5 });
              fx.shake(6, 0.15);
              sfx.splat();
              splats.push({ x: v.x, y: v.y, t });
            }
          }
          if (gone) balls.splice(i, 1);
        }
        while (splats.length > 30) splats.shift();
      },
      draw(g, w, h) {
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        const head = 84;
        const s = Math.min((w - 40) / W, (h - head - 24) / H);
        const ax = (w - W * s) / 2, ay = head + (h - head - 24 - H * s) / 2;
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: W * s, h: H * s }, { mood: 'day' });
        g.save();
        g.translate(ax, ay);
        g.scale(s, s);
        roundRect(g, -20, -8, W + 40, H + 40, 50);
        g.fillStyle = INK; g.fill();
        roundRect(g, -20, -20, W + 40, H + 40, 50);
        g.fillStyle = '#f4fbff'; g.fill();
        g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        // snow texture
        g.fillStyle = '#e3f2fb';
        for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse((i * 397) % W, (i * 233) % H, 60, 18, 0, 0, Math.PI * 2); g.fill(); }
        for (const p of pines) {
          g.fillStyle = '#1f6b45';
          g.beginPath(); g.moveTo(p.x, p.y - 60); g.lineTo(p.x + 34, p.y + 10); g.lineTo(p.x - 34, p.y + 10); g.closePath(); g.fill();
          g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.fillStyle = '#fff'; g.beginPath(); g.moveTo(p.x, p.y - 60); g.lineTo(p.x + 12, p.y - 36); g.lineTo(p.x - 12, p.y - 36); g.fill();
        }
        // things sorted by y so the drawing overlaps correctly
        const items = [
          ...forts.map(f => ({ y: f.y + f.r * 0.4, draw: () => {
            g.fillStyle = 'rgba(40,80,120,.18)';
            g.beginPath(); g.ellipse(f.x, f.y + f.r * 0.45, f.r * 1.05, f.r * 0.35, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#fff';
            g.beginPath(); g.ellipse(f.x, f.y, f.r, f.r * 0.7, 0, Math.PI, 0); g.lineTo(f.x + f.r, f.y + f.r * 0.4); g.ellipse(f.x, f.y + f.r * 0.4, f.r, f.r * 0.3, 0, 0, Math.PI); g.closePath(); g.fill();
            g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
            g.strokeStyle = '#c9e4f3'; g.lineWidth = 3;
            for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(f.x - f.r * 0.8, f.y + i * f.r * 0.2); g.lineTo(f.x + f.r * 0.8, f.y + i * f.r * 0.2); g.stroke(); }
          } })),
          ...kids.map(k => ({ y: k.y, draw: () => {
            drawBuddy(g, k.x, k.y, R, k.p.color, { t, seed: k.seed, style: k.p.style, img: k.p.img, walk: k.walk, lookX: k.dx, lookY: k.dy, mood: k.stun > 0 ? 'ouch' : k.throwT > 0 ? 'focus' : 'happy', tilt: k.stun > 0 ? Math.sin(t * 20) * 0.12 : 0 });
            if (k.stun > 0) { drawDizzy(g, k.x, k.y - R * 2.4, R, t); g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(k.x + R * 0.3, k.y - R * 1.3, R * 0.4, 0, Math.PI * 2); g.fill(); }
            // aim arrow
            if (k.stun <= 0) {
              const a = Math.atan2(k.dy, k.dx);
              g.save(); g.translate(k.x + k.dx * R * 1.5, k.y - R + k.dy * R * 1.5); g.rotate(a);
              g.fillStyle = k.cd > 0 ? 'rgba(29,29,43,.25)' : k.p.color;
              g.beginPath(); g.moveTo(14, 0); g.lineTo(-6, -10); g.lineTo(-6, 10); g.closePath(); g.fill();
              g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
              g.restore();
            }
            text(g, k.p.name, k.x, k.y + 24, 22, { fill: k.p.color });
          } })),
        ].sort((a, b) => a.y - b.y);
        for (const it of items) it.draw();
        for (const b of balls) {
          g.fillStyle = 'rgba(40,80,120,.2)';
          g.beginPath(); g.ellipse(b.x, b.y + R, 9, 4, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff';
          g.beginPath(); g.arc(b.x, b.y, 11, 0, Math.PI * 2); g.fill();
          g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
        }
        fx.draw(g);
        g.restore();
        g.restore();
        // scores
        const sorted = [...kids].sort((a, b) => b.score - a.score);
        let x = 24;
        badge(g, x, 42, '☃️', 24);
        x += 70;
        for (const k of sorted.slice(0, 8)) x += badge(g, x, 42, `${k.p.name.slice(0, 8)} ${k.score}`, 20, { fill: k.p.color, color: '#fff', stroke: INK }) + 8;
        const left = Math.max(0, DURATION - t);
        badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 26, { align: 'right', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
      },
    };
  },
};
