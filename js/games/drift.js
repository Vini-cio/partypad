// Derrape: little cars on an oval track seen from above. They speed up by themselves: steer with
// the stick and use the turbo. Four laps; first to finish wins.
import { text, roundRect, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, hurry, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900;
const CX = 800, CY = 450, L = 360, RAD = 270, HALF = 120; // straights half-length, curve radius, half track width
const P = 4 * L + 2 * Math.PI * RAD;
const LAPS = 4;
const MAX = 560, TURBO = 860, TURN = 2.8; // turn rate, radians per second
const ASSIST = 1.6; // how fast the car turns by itself when the stick is let go
const DURATION_BASE = 90;

// Distance from the centre line and position along it (clockwise from the start of the top straight).
function track(x, y) {
  const dx = x - CX, dy = y - CY;
  const cx = clamp(dx, -L, L);
  const d = Math.hypot(dx - cx, dy);
  let s;
  if (dx >= -L && dx <= L) s = dy < 0 ? dx + L : 2 * L + Math.PI * RAD + (L - dx);
  else if (dx > L) s = 2 * L + RAD * (Math.atan2(dy, dx - L) + Math.PI / 2);
  else { let a = Math.atan2(dy, dx + L); if (a < 0) a += 2 * Math.PI; s = 4 * L + Math.PI * RAD + RAD * (a - Math.PI / 2); }
  return { off: d - RAD, s, nx: (dx - cx) / (d || 1), ny: dy / (d || 1) };
}

export default {
  id: 'drift',
  name: 'Derrape',
  emoji: '🏎️',
  color: '#ff5a5f',
  cat: 'accion',
  desc: 'Coches en un circuito ovalado que aceleran solos: apunta el joystick hacia donde quieras ir (si lo sueltas, el coche sigue la pista) y usa 🔥 turbo. ¡Cuatro vueltas!',
  controls: 'stick',
  aLabel: '🔥',
  hint: 'Apunta hacia donde quieras ir · 🔥 turbo',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const cars = api.players.map((p, i) => {
      const row = Math.floor(i / 2), lane = i % 2;
      return { p, x: CX - 40 - row * 90, y: CY - RAD + (lane ? 50 : -50), a: 0, v: 0, ix: 0, iy: 0, turbo: 0, cd: 0, prog: -(row * 90 + 40), lastS: 0, done: null, seed: p.seed, bump: 0 };
    });
    for (const c of cars) c.lastS = track(c.x, c.y).s;
    const fx = new FX();
    const skids = [];
    const tick = { last: 99 };
    let t = 0, ended = false, finishers = 0, endAt = null;

    function end() {
      if (ended) return;
      ended = true;
      const rank = [...cars].sort((a, b) => (a.done === null) - (b.done === null) || (a.done ?? 0) - (b.done ?? 0) || b.prog - a.prog);
      api.finish(rank.map(c => ({ id: c.p.id, score: c.done !== null ? 1e6 - c.done : c.prog, label: c.done !== null ? `${c.done.toFixed(1)} s` : `vuelta ${Math.min(LAPS, Math.floor(Math.max(0, c.prog) / P) + 1)}` })));
    }

    return {
      peek: () => ({ cars }), // for the test bots
      input(pid, msg) {
        const c = cars.find(c => c.p.id === pid);
        if (!c) return;
        if (msg.k === 'stick') { c.ix = clamp(+msg.x || 0, -1, 1); c.iy = clamp(+msg.y || 0, -1, 1); }
        else if (msg.k === 'a' && c.cd <= 0) { c.turbo = 1.1; c.cd = 4; sfx.dash(); }
      },
      leave(pid) {
        const i = cars.findIndex(c => c.p.id === pid);
        if (i >= 0) cars.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0 || (endAt !== null && t >= endAt)) return end();
        hurry(tick, left);
        for (const c of cars) {
          c.turbo -= dt; c.cd -= dt; c.bump -= dt;
          if (c.done !== null) { c.v *= 1 - dt * 2; }
          else {
            const top = c.turbo > 0 ? TURBO : MAX;
            c.v += (top - c.v) * Math.min(1, dt * (c.turbo > 0 ? 3 : 1.2));
            // The car turns towards where the stick points (not left/right of the car, which is confusing when
            // it drives down or to the left). Let go and it follows the track by itself.
            const tr0 = track(c.x, c.y);
            let want;
            if (Math.hypot(c.ix, c.iy) > 0.35) want = Math.atan2(c.iy, c.ix);
            else want = Math.atan2(tr0.nx, -tr0.ny) + clamp(tr0.off / 300, -0.5, 0.5); // along the track, back to the middle
            let diff = want - c.a;
            diff = Math.atan2(Math.sin(diff), Math.cos(diff));
            const assist = Math.hypot(c.ix, c.iy) <= 0.35;
            // the assist turns more gently than you can: in the curves it drifts wide, so steering pays
            c.steer = clamp(diff * 5, assist ? -ASSIST : -TURN, assist ? ASSIST : TURN);
            c.a += c.steer * dt * Math.min(1, c.v / 300);
          }
          const vx = Math.cos(c.a) * c.v, vy = Math.sin(c.a) * c.v;
          c.x += vx * dt; c.y += vy * dt;
          if (Math.abs(c.steer || 0) > 2 && c.v > 400 && Math.random() < 0.5) skids.push({ x: c.x, y: c.y, life: 1.2 });
          const tr = track(c.x, c.y);
          if (Math.abs(tr.off) > HALF - 18) {
            const sgn = Math.sign(tr.off);
            const push = Math.abs(tr.off) - (HALF - 18);
            c.x -= tr.nx * push * sgn; c.y -= tr.ny * push * sgn;
            if (c.bump <= 0) { c.v *= 0.55; c.bump = 0.3; sfx.hit(); fx.burst(c.x, c.y, { n: 6, colors: ['#fff', '#ccc'], speed: 200, size: 6, life: 0.4 }); api.sendTo(c.p.id, { t: 'vibrate', ms: 60 }); }
          }
          let ds = tr.s - c.lastS;
          if (ds < -P / 2) ds += P; else if (ds > P / 2) ds -= P;
          c.lastS = tr.s;
          if (c.done === null) {
            const lapBefore = Math.floor(c.prog / P);
            c.prog += ds;
            const lap = Math.floor(c.prog / P);
            if (lap > lapBefore && lap > 0 && lap < LAPS) { sfx.bells(); fx.pop(c.x, c.y - 40, `Vuelta ${lap + 1}`, { fill: c.p.color, size: 30 }); }
            if (c.prog >= LAPS * P) {
              c.done = t; finishers++;
              sfx.finish(); fx.confetti(W, 40);
              api.sendTo(c.p.id, { t: 'vibrate', ms: 200 });
              if (finishers === cars.length) endAt = t + 1.5;
              else if (finishers === 1) endAt = Math.min(DURATION, t + 15);
            }
          }
        }
        // bumps between cars
        for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
          const a = cars[i], b = cars[j];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
          if (d < 44) { const pu = (44 - d) / 2; a.x -= dx / d * pu; a.y -= dy / d * pu; b.x += dx / d * pu; b.y += dy / d * pu; }
        }
        for (const sk of skids) sk.life -= dt;
        while (skids.length && skids[0].life <= 0) skids.shift();
        if (skids.length > 400) skids.splice(0, skids.length - 400);
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H, 80, 10);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { mood: 'day' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        const capsule = r => { g.beginPath(); g.arc(CX + L, CY, r, -Math.PI / 2, Math.PI / 2); g.arc(CX - L, CY, r, Math.PI / 2, Math.PI * 1.5); g.closePath(); };
        // kerbs, tarmac, grass island
        g.lineWidth = 10; g.strokeStyle = INK;
        capsule(RAD + HALF + 14); g.fillStyle = '#fff'; g.fill(); g.stroke();
        g.save(); capsule(RAD + HALF + 14); g.clip();
        for (let a = 0; a < 80; a++) { g.fillStyle = a % 2 ? '#e8283b' : '#fff'; g.fillRect(a * 40 - 100, 0, 20, H); }
        g.restore();
        capsule(RAD + HALF); g.fillStyle = '#4a4a5a'; g.fill();
        capsule(RAD - HALF); g.fillStyle = '#5cbf5f'; g.fill(); g.lineWidth = 8; g.stroke();
        // dashed centre line
        g.setLineDash([30, 26]); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 5; capsule(RAD); g.stroke(); g.setLineDash([]);
        // start line (chequered) in the middle of the top straight, just ahead of the grid
        for (let k = 0; k < 12; k++) for (let m = 0; m < 2; m++) { g.fillStyle = (k + m) % 2 ? INK : '#fff'; g.fillRect(CX + m * 14 - 14, CY - RAD - HALF + k * (HALF * 2 / 12), 14, HALF * 2 / 12); }
        // trees in the middle
        for (const [tx, ty] of [[CX - 200, CY], [CX, CY - 40], [CX + 200, CY], [CX - 100, CY + 60], [CX + 100, CY + 50]]) {
          g.fillStyle = '#1f6b45'; g.beginPath(); g.arc(tx, ty, 38, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.fillStyle = '#2f8f5a'; g.beginPath(); g.arc(tx - 10, ty - 10, 16, 0, Math.PI * 2); g.fill();
        }
        for (const sk of skids) { g.fillStyle = `rgba(20,20,30,${0.25 * sk.life})`; g.fillRect(sk.x - 4, sk.y - 4, 8, 8); }
        for (const c of cars) {
          g.save();
          g.translate(c.x, c.y);
          g.rotate(c.a);
          if (c.turbo > 0) { g.fillStyle = '#ffb300'; g.beginPath(); g.moveTo(-34, -8); g.lineTo(-58 - Math.random() * 20, 0); g.lineTo(-34, 8); g.fill(); }
          g.fillStyle = INK;
          for (const [wx, wy] of [[-18, -22], [18, -22], [-18, 22], [18, 22]]) roundRect(g, wx - 9, wy - 6, 18, 12, 4), g.fill();
          roundRect(g, -34, -20, 68, 40, 12);
          g.fillStyle = c.p.color; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.fillStyle = shade(c.p.color, 0.4); roundRect(g, 6, -14, 22, 28, 8); g.fill();
          g.restore();
          drawBuddy(g, c.x, c.y + 12, 16, c.p.color, { t, seed: c.seed, style: c.p.style, img: c.p.img, shadow: false, mood: c.done !== null ? 'win' : c.turbo > 0 ? 'win' : 'focus', hat: null });
          const lap = Math.min(LAPS, Math.floor(Math.max(0, c.prog) / P) + 1);
          text(g, c.done !== null ? `${c.p.name} 🏁` : `${c.p.name} · ${lap}/${LAPS}`, c.x, c.y - 42, 18, { fill: c.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, cars, '🏎️', c => (c.done !== null ? 1e6 - c.done : c.prog), { text: c => (c.done !== null ? '🏁' : `${Math.min(LAPS, Math.floor(Math.max(0, c.prog) / P) + 1)}/${LAPS}`) });
        timer(g, w, (endAt ?? DURATION) - t);
      },
    };
  },
};
