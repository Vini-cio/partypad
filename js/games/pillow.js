// Pelea de almohadas: a bedroom arena. Swing your pillow with A at whoever is in front of you:
// a hit is a point and sends them flying for a moment. Feathers everywhere.
import { text, roundRect, INK, shade } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, hurry, readStick, steer, separate, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900, R = 34;
const SPEED = 400, REACH = 95, SWING_CD = 0.5, STUN = 0.9;
const DURATION_BASE = 50;

export default {
  id: 'pillow', minPlayers: 2,
  name: 'Pelea de almohadas',
  emoji: '🛏️',
  color: '#b39ddb',
  cat: 'accion',
  desc: 'Muévete y golpea con la almohada (🛏️) a quien tengas delante. Cada golpe es un punto. ¡Que vuelen las plumas!',
  controls: 'stick',
  aLabel: '🛏️',
  hint: 'Muévete · 🛏️ almohadazo',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return { p, x: W / 2 + Math.cos(a) * 420, y: H / 2 + Math.sin(a) * 260, vx: 0, vy: 0, ix: 0, iy: 0, dx: -Math.cos(a), dy: -Math.sin(a), cd: 0, swing: 0, stun: 0, score: 0, seed: p.seed };
    });
    const beds = [{ x: 330, y: 230 }, { x: 1270, y: 230 }, { x: 330, y: 690 }, { x: 1270, y: 690 }];
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false;

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} 🪶` })));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0 && s.stun <= 0) {
          s.cd = SWING_CD; s.swing = 0.25;
          sfx.whoosh();
          const hx = s.x + s.dx * REACH * 0.6, hy = s.y - R + s.dy * REACH * 0.6;
          for (const o of ps) {
            if (o === s || o.stun > 0) continue;
            if (Math.hypot(o.x - hx, o.y - R - hy) < REACH * 0.75) {
              s.score++;
              o.stun = STUN;
              o.vx = s.dx * 900; o.vy = s.dy * 900;
              sfx.splat();
              fx.shake(8, 0.2);
              fx.burst(o.x, o.y - R, { n: 18, colors: ['#fff', '#f3eefc', '#e0d6f5'], speed: 380, size: 10, life: 1.4, shape: 'rect' });
              fx.pop(o.x, o.y - R * 2.8, '¡PAF!', { fill: '#b39ddb', size: 36 });
              api.sendTo(o.p.id, { t: 'vibrate', ms: 180 });
              api.sendTo(s.p.id, { t: 'vibrate', ms: 40 });
            }
          }
        }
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
        for (const s of ps) {
          s.cd -= dt; s.stun -= dt; s.swing -= dt;
          steer(s, dt, SPEED, { grip: s.stun > 0 ? 3 : 10 });
          s.x = clamp(s.x, R, W - R); s.y = clamp(s.y, R * 2, H - 8);
          // beds are soft obstacles
          for (const b of beds) if (Math.abs(s.x - b.x) < 150 + R * 0.5 && Math.abs(s.y - R * 0.5 - b.y) < 70 + R * 0.5) {
            const ox = (150 + R * 0.5) - Math.abs(s.x - b.x), oy = (70 + R * 0.5) - Math.abs(s.y - R * 0.5 - b.y);
            if (ox < oy) s.x += Math.sign(s.x - b.x) * ox; else s.y += Math.sign(s.y - R * 0.5 - b.y) * oy;
          }
        }
        separate(ps, () => R);
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { indoor: true });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        roundRect(g, -16, -16, W + 32, H + 32, 30);
        g.fillStyle = '#c99a6b'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = shade('#c99a6b', -0.12); g.lineWidth = 3;
        for (let y = 60; y < H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        // rug
        g.fillStyle = '#e8746e'; g.beginPath(); g.ellipse(W / 2, H / 2, 300, 170, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = '#ffd34d'; g.lineWidth = 6; g.beginPath(); g.ellipse(W / 2, H / 2, 250, 130, 0, 0, Math.PI * 2); g.stroke();
        for (const b of beds) {
          roundRect(g, b.x - 150, b.y - 70, 300, 140, 20); g.fillStyle = '#6b8dd6'; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          roundRect(g, b.x - 140, b.y - 60, 80, 120, 16); g.fillStyle = '#fff'; g.fill(); g.stroke();
          g.fillStyle = 'rgba(255,255,255,.3)'; for (let k = 0; k < 4; k++) g.fillRect(b.x - 40 + k * 45, b.y - 70, 14, 140);
        }
        for (const pl of [...ps].sort((a, b) => a.y - b.y)) {
          drawBuddy(g, pl.x, pl.y, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, mood: pl.stun > 0 ? 'dizzy' : pl.swing > 0 ? 'focus' : 'happy', tilt: pl.stun > 0 ? Math.sin(t * 18) * 0.2 : 0 });
          if (pl.stun > 0) drawDizzy(g, pl.x, pl.y - R * 2.4, R, t);
          // pillow
          const ang = Math.atan2(pl.dy, pl.dx) + (pl.swing > 0 ? (pl.swing / 0.25 - 0.5) * 2.4 : 0.9);
          const px = pl.x + Math.cos(ang) * R * 1.4, py = pl.y - R + Math.sin(ang) * R * 1.4;
          g.save(); g.translate(px, py); g.rotate(ang);
          roundRect(g, -14, -24, 28, 48, 12); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.restore();
          text(g, pl.p.name, pl.x, pl.y + 24, 20, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🛏️', p => p.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
