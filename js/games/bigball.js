// Bola de nieve gigante: roll your snowball over fresh snow to make it grow. When two balls bump,
// the bigger one takes snow from the smaller. Biggest ball at the end wins.
import { text, roundRect, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, hurry, readStick, steer, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900;
const R0 = 34, R_MAX = 150;
const DURATION_BASE = 50;

export default {
  id: 'bigball', minPlayers: 2,
  name: 'Bola de nieve gigante',
  emoji: '⛄',
  color: '#90caf9',
  cat: 'accion',
  desc: 'Rueda tu bola por la nieve blanda para que crezca. Al chocar, la más grande le roba nieve a la pequeña. ¡Gana la bola más gorda!',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Rueda por la nieve · 💨 acelerón',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return { p, x: W / 2 + Math.cos(a) * 450, y: H / 2 + Math.sin(a) * 260, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, r: R0, dash: 0, cd: 0, roll: 0, bumpCd: 0, seed: p.seed };
    });
    const patches = [];
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, spawnT = 0;
    const size = s => Math.round(s.r * 2);
    function spawnPatch() { patches.push({ x: 60 + Math.random() * (W - 120), y: 60 + Math.random() * (H - 120), r: 40 + Math.random() * 40, snow: 1 }); }
    for (let i = 0; i < 12; i++) spawnPatch();

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.r - a.r).map(s => ({ id: s.p.id, score: size(s), label: `${size(s)} cm` })));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0) { s.dash = 0.25; s.cd = 2; sfx.dash(); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        spawnT -= dt;
        if (spawnT <= 0 && patches.length < 14) { spawnPatch(); spawnT = 1.1; }
        for (const s of ps) {
          s.dash -= dt; s.cd -= dt; s.bumpCd -= dt;
          const speed = 430 - (s.r - R0) * 1.6;
          steer(s, dt, speed, { dash: speed * 2.2, grip: 4 });
          s.x = clamp(s.x, s.r, W - s.r); s.y = clamp(s.y, s.r, H - s.r);
          s.roll += Math.hypot(s.vx, s.vy) * dt / s.r;
          const moving = Math.hypot(s.vx, s.vy) > 60;
          for (const pa of patches) {
            if (!moving || pa.snow <= 0) continue;
            if (Math.hypot(pa.x - s.x, pa.y - s.y) < pa.r + s.r * 0.6) {
              const take = Math.min(pa.snow, dt * 1.2);
              pa.snow -= take;
              s.r = Math.min(R_MAX, s.r + take * 15 * (R0 / s.r) ** 0.5);
            }
          }
        }
        for (let i = patches.length - 1; i >= 0; i--) if (patches[i].snow <= 0) patches.splice(i, 1);
        for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
          const a = ps[i], b = ps[j];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
          if (d >= a.r + b.r) continue;
          const nx = dx / d, ny = dy / d;
          const big = a.r >= b.r ? a : b, small = big === a ? b : a;
          const push = a.r + b.r - d;
          const share = small.r / (a.r + b.r);
          // the small ball gets pushed more
          const sgn = small === b ? 1 : -1;
          small.x += nx * sgn * push * (1 - share); small.y += ny * sgn * push * (1 - share);
          big.x -= nx * sgn * push * share; big.y -= ny * sgn * push * share;
          if (a.bumpCd <= 0 && b.bumpCd <= 0 && Math.abs(big.r - small.r) > 3) {
            const steal = Math.min(small.r - R0 * 0.7, small.r * 0.12);
            if (steal > 1) {
              small.r -= steal; big.r = Math.min(R_MAX, big.r + steal * 0.5);
              small.vx = nx * sgn * 700; small.vy = ny * sgn * 700;
              a.bumpCd = b.bumpCd = 1;
              sfx.splat(); fx.shake(6, 0.15);
              fx.burst(small.x, small.y, { n: 14, colors: ['#fff', '#e3f2fd'], speed: 320, size: 9, life: 0.5 });
              fx.pop(big.x, big.y - big.r - 30, `+${Math.round(steal)}`, { fill: big.p.color, size: 28 });
              api.sendTo(small.p.id, { t: 'vibrate', ms: 160 });
            }
          }
        }
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { mood: 'day' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        roundRect(g, -14, -14, W + 28, H + 28, 40); g.fillStyle = '#c9dbe8'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        for (const pa of patches) {
          g.globalAlpha = 0.4 + 0.6 * pa.snow;
          g.fillStyle = '#fff';
          g.beginPath(); g.ellipse(pa.x, pa.y, pa.r * (0.6 + 0.4 * pa.snow), pa.r * 0.7 * (0.6 + 0.4 * pa.snow), 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#eef6fb'; g.beginPath(); g.ellipse(pa.x - pa.r * 0.3, pa.y - pa.r * 0.2, pa.r * 0.35, pa.r * 0.2, 0, 0, Math.PI * 2); g.fill();
          g.globalAlpha = 1;
        }
        for (const pl of [...ps].sort((a, b) => a.y - b.y)) {
          g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(pl.x, pl.y + pl.r * 0.9, pl.r * 0.9, pl.r * 0.25, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(pl.x, pl.y, pl.r, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          // rolling stripe in the player's colour
          g.save(); g.beginPath(); g.arc(pl.x, pl.y, pl.r - 3, 0, Math.PI * 2); g.clip();
          g.strokeStyle = pl.p.color; g.lineWidth = pl.r * 0.22;
          const off = Math.sin(pl.roll) * pl.r;
          g.beginPath(); g.ellipse(pl.x, pl.y, pl.r, Math.abs(off) + 4, Math.atan2(pl.dy, pl.dx) + Math.PI / 2, 0, Math.PI * 2); g.stroke();
          g.restore();
          drawBuddy(g, pl.x, pl.y - pl.r * 0.75, 20 + pl.r * 0.08, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, mood: 'happy', shadow: false });
          text(g, `${pl.p.name} · ${size(pl)}`, pl.x, pl.y + pl.r + 22, 18, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '⛄', p => p.r, { text: p => `${size(p)}` });
        timer(g, w, DURATION - t);
      },
    };
  },
};
