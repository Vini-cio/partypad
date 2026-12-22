// Guerra de pintura: you paint the floor in your colour as you walk; A throws a paint bomb ahead.
// Paint over the others' colour too. Whoever covers the most floor when time runs out wins.
import { text, roundRect, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, hurry, readStick, steer, separate, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900, CELL = 20;
const GX = W / CELL, GY = H / CELL;
const R = 32, SPEED = 380, BOMB_CD = 2.5, DURATION_BASE = 50;

export default {
  id: 'paint',
  name: 'Guerra de pintura',
  emoji: '🎨',
  color: '#ec407a',
  cat: 'accion',
  desc: 'Pinta el suelo de tu color al moverte y lanza bombas de pintura con 💦. Al final gana quien haya pintado más.',
  controls: 'stick',
  aLabel: '💦',
  hint: 'Muévete para pintar · 💦 bomba de pintura',
  snow: false,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return { p, idx: i + 1, x: W / 2 + Math.cos(a) * 520, y: H / 2 + Math.sin(a) * 300, vx: 0, vy: 0, ix: 0, iy: 0, dx: -Math.cos(a), dy: -Math.sin(a), cd: 0, cells: 0, seed: p.seed };
    });
    const grid = new Uint8Array(GX * GY);
    const blobs = []; // flying paint bombs { x, y, tx, ty, t, owner }
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false;

    function paint(cx, cy, rad, owner) {
      const gx = Math.floor(cx / CELL), gy = Math.floor(cy / CELL);
      const r = Math.ceil(rad / CELL);
      for (let y = gy - r; y <= gy + r; y++) for (let x = gx - r; x <= gx + r; x++) {
        if (x < 0 || y < 0 || x >= GX || y >= GY) continue;
        if ((x - gx) ** 2 + (y - gy) ** 2 > r * r) continue;
        const i = y * GX + x;
        if (grid[i] === owner.idx) continue;
        if (grid[i]) { const prev = ps.find(s => s.idx === grid[i]); if (prev) prev.cells--; }
        grid[i] = owner.idx;
        owner.cells++;
      }
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.cells - a.cells).map(s => ({ id: s.p.id, score: s.cells, label: `${Math.round(s.cells / (GX * GY) * 100)} %` })));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0) {
          s.cd = BOMB_CD;
          blobs.push({ x: s.x, y: s.y - R, tx: clamp(s.x + s.dx * 320, 30, W - 30), ty: clamp(s.y + s.dy * 320, 30, H - 30), t: 0, owner: s });
          sfx.throw();
        }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) { const s = ps[i]; for (let k = 0; k < grid.length; k++) if (grid[k] === s.idx) grid[k] = 0; ps.splice(i, 1); }
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        for (const s of ps) {
          s.cd -= dt;
          steer(s, dt, SPEED);
          s.x = clamp(s.x, R, W - R); s.y = clamp(s.y, R, H - 6);
          paint(s.x, s.y - 6, 46, s);
        }
        separate(ps, () => R);
        for (let i = blobs.length - 1; i >= 0; i--) {
          const b = blobs[i];
          b.t += dt / 0.55;
          if (b.t >= 1) {
            blobs.splice(i, 1);
            paint(b.tx, b.ty, 130, b.owner);
            sfx.splat();
            fx.burst(b.tx, b.ty, { n: 22, colors: [b.owner.p.color, shade(b.owner.p.color, 0.3)], speed: 380, size: 11, life: 0.6 });
            // a direct hit slows the victim down
            for (const o of ps) if (o !== b.owner && Math.hypot(o.x - b.tx, o.y - b.ty) < 110) { o.vx *= 0.2; o.vy *= 0.2; api.sendTo(o.p.id, { t: 'vibrate', ms: 100 }); }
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
        roundRect(g, -14, -14, W + 28, H + 28, 26); g.fillStyle = '#f4f1ea'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        // paint, one path per colour
        for (const pl of ps) {
          g.beginPath();
          for (let i = 0; i < grid.length; i++) if (grid[i] === pl.idx) g.rect((i % GX) * CELL - 1, Math.floor(i / GX) * CELL - 1, CELL + 2, CELL + 2);
          g.fillStyle = pl.p.color; g.fill();
        }
        for (const b of blobs) {
          const x = b.x + (b.tx - b.x) * b.t, y = b.y + (b.ty - b.y) * b.t - Math.sin(b.t * Math.PI) * 160;
          g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(b.x + (b.tx - b.x) * b.t, b.ty * b.t + b.y * (1 - b.t) + 30, 18, 7, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = b.owner.p.color; g.beginPath(); g.arc(x, y, 18, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
        }
        for (const pl of [...ps].sort((a, b) => a.y - b.y)) {
          drawBuddy(g, pl.x, pl.y, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, mood: 'happy', hat: null });
          // roller
          g.fillStyle = shade(pl.p.color, -0.2);
          roundRect(g, pl.x + pl.dx * R * 1.1 - 22, pl.y + pl.dy * R * 0.6 - 8, 44, 16, 8); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          text(g, pl.p.name, pl.x, pl.y - R * 2.8, 18, { fill: '#fff', stroke: INK });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🎨', p => p.cells, { text: p => `${Math.round(p.cells / (GX * GY) * 100)}%` });
        timer(g, w, DURATION - t);
      },
    };
  },
};
