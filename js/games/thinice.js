// Hielo fino: the frozen lake cracks under your feet and breaks if you stand still too long.
// Keep moving and hop over the holes with A. Fall in and you are out. Last one on the ice wins.
import { text, roundRect, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, readStick, steer, separate, elimRanking, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const COLS = 16, ROWS = 9, C = 100;
const W = COLS * C, H = ROWS * C;
const R = 30, SPEED = 360, HOP = 0.5, HOP_CD = 0.9;
const CRACK_TIME = 0.8; // seconds of standing per crack level
const GRACE = 3;        // no cracking at the very start
const DURATION_BASE = 90;

export default {
  id: 'thinice',
  name: 'Hielo fino',
  emoji: '🧊',
  color: '#80deea',
  cat: 'accion',
  desc: 'El hielo se agrieta bajo tus pies y se rompe si te quedas quieto. Muévete y salta los agujeros con ⤴️. ¡El último sobre el hielo gana!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'No te quedes quieto · ⤴️ salta agujeros',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ice = Array.from({ length: COLS * ROWS }, () => ({ crack: 0, hole: false, holeT: 0 }));
    const ps = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return { p, x: W / 2 + Math.cos(a) * 380, y: H / 2 + Math.sin(a) * 230, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, hop: 0, cd: 0, out: false, outAt: 0, fall: 0, seed: p.seed };
    });
    const fx = new FX();
    let t = 0, ended = false, endAt = null, randomT = 8;
    const alive = () => ps.filter(s => !s.out);
    const cellAt = (x, y) => clamp(Math.floor(y / C), 0, ROWS - 1) * COLS + clamp(Math.floor(x / C), 0, COLS - 1);

    function crack(i, amount) {
      const c = ice[i];
      if (c.hole) return;
      const before = Math.floor(c.crack);
      c.crack += amount;
      if (Math.floor(c.crack) > before && c.crack < 3) sfx.tick();
      if (c.crack >= 3) {
        c.hole = true; c.holeT = 0;
        sfx.crash();
        fx.burst((i % COLS) * C + C / 2, Math.floor(i / COLS) * C + C / 2, { n: 14, colors: ['#e0f7fa', '#fff', '#4dd0e1'], speed: 300, size: 9, life: 0.6, shape: 'rect' });
      }
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => (s.out ? `${s.outAt.toFixed(1)} s` : '¡Superviviente! 👑')));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0 && s.hop <= 0) { s.hop = HOP; s.cd = HOP_CD; sfx.step(); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
        if (!alive().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (t >= DURATION || (endAt !== null && t >= endAt)) return end();
        for (const c of ice) if (c.hole) c.holeT += dt;
        // after a while the lake starts cracking by itself
        randomT -= dt;
        if (randomT <= 0) { randomT = Math.max(0.15, 0.9 - t * 0.012); crack(Math.floor(Math.random() * ice.length), 1); }
        for (const s of ps) {
          if (s.out) { s.fall += dt; continue; }
          s.hop -= dt; s.cd -= dt;
          steer(s, dt, SPEED, { grip: 5 });
          s.x = clamp(s.x, R, W - R); s.y = clamp(s.y, R, H - 6);
          if (s.hop > 0) continue;
          const i = cellAt(s.x, s.y - 6);
          if (ice[i].hole) {
            s.out = true; s.outAt = t; s.fall = 0;
            sfx.splat(); sfx.fail();
            fx.burst(s.x, s.y, { n: 20, colors: ['#4dd0e1', '#fff'], speed: 360, size: 9, life: 0.6 });
            api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
            api.sendTo(s.p.id, { t: 'toast', text: '🧊 ¡Plof! Al agua', kind: 'no' });
          } else {
            const slow = Math.hypot(s.vx, s.vy) < 120 ? 1.6 : 1;
            if (t > GRACE) crack(i, (dt / CRACK_TIME) * slow);
          }
        }
        separate(alive(), () => R);
        const al = alive();
        if ((al.length === 0 || (al.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { mood: 'day' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        roundRect(g, -14, -14, W + 28, H + 28, 30); g.fillStyle = '#e8f5e9'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        for (let i = 0; i < ice.length; i++) {
          const x = (i % COLS) * C, y = Math.floor(i / COLS) * C, c = ice[i];
          if (c.hole) {
            g.fillStyle = '#145a86'; roundRect(g, x + 4, y + 4, C - 8, C - 8, 16); g.fill();
            g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 3;
            g.beginPath(); g.arc(x + C / 2, y + C / 2, 10 + (c.holeT * 30) % 40, 0, Math.PI * 2); g.stroke();
            continue;
          }
          const k = c.crack / 3;
          g.fillStyle = `rgb(${200 - k * 40},${238 - k * 30},${250 - k * 10})`;
          roundRect(g, x + 3, y + 3, C - 6, C - 6, 12); g.fill();
          g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + 14, y + 12, 26, 6);
          if (c.crack >= 1) {
            g.strokeStyle = INK; g.lineWidth = 2 + Math.floor(c.crack);
            g.beginPath();
            const cx = x + C / 2, cy = y + C / 2;
            for (let r = 0; r < Math.floor(c.crack) * 2 + 1; r++) {
              const a = (r * 2.4 + i) % (Math.PI * 2);
              g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
            }
            g.stroke();
          }
        }
        for (const pl of [...ps].sort((a, b) => a.y - b.y)) {
          if (pl.out && pl.fall > 1.2) continue;
          const lift = pl.hop > 0 ? Math.sin((1 - pl.hop / HOP) * Math.PI) * 50 : 0;
          drawBuddy(g, pl.x, pl.y + (pl.out ? pl.fall * 40 : 0), R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, lift, mood: pl.out ? 'ouch' : ice[cellAt(pl.x, pl.y - 6)].crack > 1.5 ? 'ouch' : 'focus', alpha: pl.out ? 1 - pl.fall / 1.2 : 1, shadow: !pl.out });
          if (!pl.out) text(g, pl.p.name, pl.x, pl.y + 22, 18, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🧊', p => (p.out ? p.outAt : 1e4), { text: p => (p.out ? '🌊' : '⛸️'), dim: p => p.out });
        timer(g, w, DURATION - t, 15);
      },
    };
  },
};
