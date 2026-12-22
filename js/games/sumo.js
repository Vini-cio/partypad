// Sumo en el hielo: everybody on a round ice floe that keeps shrinking. It is slippery:
// ram the others with A to push them into the water. Last one on the ice wins.
import { text, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, readStick, steer, elimRanking } from './kit.js';

const W = 1600, H = 900, R = 36;
const CX = 800, CY = 470;
const SPEED = 340, DASH = 720, DASH_T = 0.18, DASH_CD = 1.3;
const R0 = 400, R_MIN = 150, SHRINK_FROM = 12, DURATION = 75;

export default {
  id: 'sumo',
  name: 'Sumo en el hielo',
  emoji: '🥋',
  color: '#4fc3f7',
  cat: 'accion',
  desc: 'Empuja a los demás fuera del témpano embistiendo con 💥. El hielo resbala y cada vez es más pequeño. ¡El último en pie gana!',
  controls: 'stick',
  aLabel: '💥',
  hint: 'Muévete · 💥 embiste',

  create(api) {
    const n = api.players.length;
    const ps = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return { p, x: CX + Math.cos(a) * 220, y: CY + Math.sin(a) * 220 / 1.25, vx: 0, vy: 0, ix: 0, iy: 0, dx: -Math.cos(a), dy: -Math.sin(a), dash: 0, cd: 0, stun: 0, out: false, outAt: 0, fall: 0, hits: 0, seed: p.seed };
    });
    const fx = new FX();
    let t = 0, ended = false, endAt = null, radius = R0;
    const alive = () => ps.filter(s => !s.out);

    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => (s.out ? `${s.outAt.toFixed(1)} s` : '¡Campeón! 👑'), s => s.hits));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0 && s.stun <= 0) { s.dash = DASH_T; s.cd = DASH_CD; sfx.dash(); fx.dust(s.x, s.y, Math.atan2(-s.dy, -s.dx), 6); }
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
        if (t > SHRINK_FROM) radius = Math.max(R_MIN, R0 - (t - SHRINK_FROM) * 6);
        for (const s of ps) {
          if (s.out) { s.fall += dt; continue; }
          s.dash -= dt; s.cd -= dt; s.stun -= dt;
          steer(s, dt, SPEED, { dash: DASH, grip: 3.4 });
        }
        // collisions: the faster one shoves the other
        const al = alive();
        for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
          const a = al[i], b = al[j];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
          if (d >= R * 2) continue;
          const nx = dx / d, ny = dy / d;
          const push = (R * 2 - d) / 2;
          a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
          const va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
          const rel = va - vb;
          if (rel > 0) {
            const boostA = a.dash > 0 ? 1.8 : 1, boostB = b.dash > 0 ? 1.8 : 1;
            const imp = rel * 1.1;
            b.vx += nx * imp * boostA; b.vy += ny * imp * boostA;
            a.vx -= nx * imp * 0.5 * boostB; a.vy -= ny * imp * 0.5 * boostB;
            if (rel > 500) {
              (a.dash > 0 ? a : b).hits++;
              sfx.hit(); fx.shake(9, 0.2);
              fx.burst((a.x + b.x) / 2, (a.y + b.y) / 2 - R, { n: 10, colors: ['#fff', '#bfe6ff'], speed: 320, size: 8, life: 0.4 });
              api.sendTo(b.p.id, { t: 'vibrate', ms: 120 }); api.sendTo(a.p.id, { t: 'vibrate', ms: 60 });
            }
          }
        }
        for (const s of al) {
          if (Math.hypot(s.x - CX, (s.y - CY) * 1.25) > radius) {
            s.out = true; s.outAt = t; s.fall = 0;
            sfx.splat(); sfx.fail();
            fx.burst(s.x, s.y, { n: 24, colors: ['#4fc3f7', '#fff', '#2a8fd4'], speed: 420, size: 10, life: 0.7 });
            fx.pop(s.x, s.y - 80, '¡AL AGUA!', { fill: s.p.color, size: 32 });
            api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
            api.sendTo(s.p.id, { t: 'toast', text: '🌊 ¡Al agua!', kind: 'no' });
          }
        }
        const left = alive();
        if ((left.length === 0 || (left.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
      },
      draw(g, w, h) {
        g.fillStyle = '#1f6fb0'; g.fillRect(0, 0, w, h);
        const { s, ax, ay } = fitWorld(w, h, W, H, 70, 0);
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        // waves
        g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 4;
        for (let i = 0; i < 14; i++) { const y = (i * 70 + t * 20) % (H + 60) - 30; g.beginPath(); for (let x = -20; x < W + 40; x += 40) g.lineTo(x, y + Math.sin(x / 60 + t * 2 + i) * 8); g.stroke(); }
        // sinking players behind the floe
        for (const pl of ps) if (pl.out && pl.fall < 1.2) drawBuddy(g, pl.x, pl.y + pl.fall * 60, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, mood: 'ouch', alpha: 1 - pl.fall / 1.2, shadow: false });
        // floe
        g.fillStyle = '#9fd9f5'; g.beginPath(); g.ellipse(CX, CY + 22, radius, radius / 1.25, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#eaf8ff'; g.beginPath(); g.ellipse(CX, CY, radius, radius / 1.25, 0, 0, Math.PI * 2); g.fill();
        g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = 'rgba(120,190,230,.6)'; g.lineWidth = 4;
        g.beginPath(); g.ellipse(CX, CY, radius * 0.55, radius * 0.55 / 1.25, 0, 0, Math.PI * 2); g.stroke();
        if (radius < R0 && radius > R_MIN) { g.strokeStyle = `rgba(232,40,59,${0.4 + 0.3 * Math.sin(t * 8)})`; g.lineWidth = 5; g.setLineDash([14, 10]); g.beginPath(); g.ellipse(CX, CY, radius - 6, (radius - 6) / 1.25, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
        for (const pl of alive().sort((a, b) => a.y - b.y)) {
          drawBuddy(g, pl.x, pl.y, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, mood: pl.dash > 0 ? 'focus' : Math.hypot(pl.x - CX, (pl.y - CY) * 1.25) > radius - 60 ? 'ouch' : 'happy', sq: pl.dash > 0 ? 0.85 : 1 });
          text(g, pl.p.name, pl.x, pl.y + 24, 20, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🥋', p => (p.out ? p.outAt : 1e4), { text: p => (p.out ? '🌊' : '💪'), dim: p => p.out });
        timer(g, w, DURATION - t);
      },
    };
  },
};
