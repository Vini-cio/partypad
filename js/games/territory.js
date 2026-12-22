// Territorio: leave your zone to draw a trail and come back to claim everything it encloses.
// If someone runs over your trail, you lose it and go back home. Lose all your land and you are out:
// when only one player still has land the game ends early. Otherwise the biggest territory wins.
import { text, roundRect, INK, shade } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, hurry, readStick, steer, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900, CELL = 25;
const GX = W / CELL, GY = H / CELL;
const R = 26, SPEED = 330, DURATION_BASE = 70;
const HOMES = [[8, 8], [56, 28], [56, 8], [8, 28], [32, 6], [32, 30], [20, 18], [44, 18]];

export default {
  id: 'territory',
  name: 'Territorio',
  emoji: '🗺️',
  color: '#26a69a',
  cat: 'accion',
  desc: 'Sal de tu zona dejando una estela y vuelve para quedarte con todo lo que rodees. Si alguien pisa tu estela, la pierdes, y si te quitan toda la tierra quedas fuera. ¡Gana el territorio más grande!',
  controls: 'stick',
  hint: 'Sal, rodea y vuelve a tu zona · ⚡ acelerón',
  aLabel: '⚡',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const grid = new Uint8Array(GX * GY); // owner idx
    const trail = new Uint8Array(GX * GY); // owner idx of a trail cell
    const ps = api.players.map((p, i) => {
      const [hx, hy] = HOMES[i % HOMES.length];
      return { p, idx: i + 1, hx, hy, x: hx * CELL + CELL / 2, y: hy * CELL + CELL / 2, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, stun: 0, cells: 0, trailN: 0, seed: p.seed, cuts: 0, out: false, outAt: 0 };
    });
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, endAt = null;
    const alive = () => ps.filter(s => !s.out);
    const at = (x, y) => y * GX + x;
    function claimHome(s, r = 2) {
      for (let y = s.hy - r; y <= s.hy + r; y++) for (let x = s.hx - r; x <= s.hx + r; x++) if (x >= 0 && y >= 0 && x < GX && y < GY) grid[at(x, y)] = s.idx;
    }
    for (const s of ps) claimHome(s);
    const recount = () => { for (const s of ps) s.cells = 0; for (let i = 0; i < grid.length; i++) if (grid[i]) { const s = ps.find(p => p.idx === grid[i]); if (s) s.cells++; } };
    recount();

    function clearTrail(s) { for (let i = 0; i < trail.length; i++) if (trail[i] === s.idx) trail[i] = 0; s.trailN = 0; }
    function capture(s) {
      for (let i = 0; i < trail.length; i++) if (trail[i] === s.idx) { trail[i] = 0; grid[i] = s.idx; }
      s.trailN = 0;
      // flood from the border through cells that are not mine: whatever it cannot reach is enclosed
      const seen = new Uint8Array(GX * GY);
      const stack = [];
      for (let x = 0; x < GX; x++) for (const y of [0, GY - 1]) if (grid[at(x, y)] !== s.idx) { seen[at(x, y)] = 1; stack.push(at(x, y)); }
      for (let y = 0; y < GY; y++) for (const x of [0, GX - 1]) if (grid[at(x, y)] !== s.idx && !seen[at(x, y)]) { seen[at(x, y)] = 1; stack.push(at(x, y)); }
      while (stack.length) {
        const i = stack.pop();
        const x = i % GX, y = (i - x) / GX;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          if (nx < 0 || ny < 0 || nx >= GX || ny >= GY) continue;
          const j = at(nx, ny);
          if (!seen[j] && grid[j] !== s.idx) { seen[j] = 1; stack.push(j); }
        }
      }
      let gained = 0;
      for (let i = 0; i < grid.length; i++) if (!seen[i] && grid[i] !== s.idx) { grid[i] = s.idx; trail[i] = 0; gained++; }
      recount();
      return gained;
    }
    function cut(victim, by) {
      clearTrail(victim);
      victim.stun = 1.2;
      victim.x = victim.hx * CELL + CELL / 2; victim.y = victim.hy * CELL + CELL / 2; victim.vx = victim.vy = 0;
      if (by) by.cuts++;
      sfx.hit(); fx.shake(8, 0.2);
      fx.pop(victim.x, victim.y - 60, '¡Cortado!', { fill: victim.p.color, size: 30 });
      api.sendTo(victim.p.id, { t: 'vibrate', ms: 300 });
      api.sendTo(victim.p.id, { t: 'toast', text: '✂️ ¡Te cortaron la estela!', kind: 'no' });
    }
    // whoever has no land left is out; with one player left (in a game of several) it ends in a moment
    function checkOut() {
      for (const s of alive()) {
        if (s.cells > 0) continue;
        s.out = true; s.outAt = t; s.stun = 0; s.vx = s.vy = 0;
        clearTrail(s);
        sfx.fail(); fx.shake(10, 0.3);
        fx.pop(s.x, s.y - 60, '¡Fuera!', { fill: s.p.color, size: 34 });
        api.sendTo(s.p.id, { t: 'vibrate', ms: 450 });
        api.sendTo(s.p.id, { t: 'screen', screen: 'msg', text: '🏳️ ¡Te quitaron toda la tierra!', sub: 'Mira la tele 📺' });
      }
      const al = alive();
      if ((al.length === 0 || (al.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
    }
    function end() {
      if (ended) return;
      ended = true;
      // still in the game first (by land), then the ones out, the last to fall first
      const order = [...ps].sort((a, b) => (a.out - b.out) || (a.out ? b.outAt - a.outAt : b.cells - a.cells));
      api.finish(order.map(s => ({ id: s.p.id, score: s.out ? -1000 + s.outAt : s.cells, label: s.out ? '🏳️ sin tierra' : `${Math.round(s.cells / (GX * GY) * 100)} %${alive().length === 1 && ps.length > 1 ? ' 👑' : ''}` })));
    }

    return {
      peek: () => ({ ps, t }), // for the test bots
      screenFor(pid) {
        const s = ps.find(s => s.p.id === pid);
        return s?.out ? { t: 'screen', screen: 'msg', text: '🏳️ ¡Te quitaron toda la tierra!', sub: 'Mira la tele 📺' } : null;
      },
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && !(s.cd > 0) && !(s.stun > 0)) { s.dash = 0.3; s.cd = 3; sfx.dash(); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i < 0) return;
        const s = ps[i];
        clearTrail(s);
        for (let k = 0; k < grid.length; k++) if (grid[k] === s.idx) grid[k] = 0;
        ps.splice(i, 1);
        recount();
        checkOut();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0 || (endAt !== null && t >= endAt)) return end();
        hurry(tick, left);
        for (const s of ps) {
          if (s.out) continue;
          s.stun -= dt; s.dash = (s.dash || 0) - dt; s.cd = (s.cd || 0) - dt;
          steer(s, dt, SPEED, { grip: 12, dash: 700 });
          s.x = clamp(s.x, 4, W - 4); s.y = clamp(s.y, 4, H - 4);
          if (s.stun > 0) continue;
          const cx = Math.floor(s.x / CELL), cy = Math.floor(s.y / CELL), i = at(cx, cy);
          // stepping on someone's trail cuts it
          if (trail[i] && trail[i] !== s.idx) { const v = ps.find(p => p.idx === trail[i]); if (v) cut(v, s); }
          if (grid[i] === s.idx) {
            if (s.trailN > 0) {
              const gained = capture(s);
              checkOut();
              sfx.coin();
              if (gained > 0) { sfx.bigCoin(); fx.pop(s.x, s.y - 60, `+${gained}`, { fill: s.p.color, size: 34 }); api.sendTo(s.p.id, { t: 'vibrate', ms: 60 }); }
            }
          } else if (trail[i] !== s.idx) {
            trail[i] = s.idx; s.trailN++;
          }
        }
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { mood: 'dusk' });
        g.save();
        const [ox, oy] = fx.offset();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        roundRect(g, -12, -12, W + 24, H + 24, 20); g.fillStyle = '#eef3f2'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.05)'; g.lineWidth = 1;
        for (let x = 0; x <= W; x += CELL) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
        for (let y = 0; y <= H; y += CELL) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
        for (const pl of ps) {
          g.beginPath();
          for (let i = 0; i < grid.length; i++) if (grid[i] === pl.idx) g.rect((i % GX) * CELL, Math.floor(i / GX) * CELL, CELL, CELL);
          g.fillStyle = shade(pl.p.color, 0.25); g.fill();
          g.beginPath();
          for (let i = 0; i < trail.length; i++) if (trail[i] === pl.idx) g.rect((i % GX) * CELL + 5, Math.floor(i / GX) * CELL + 5, CELL - 10, CELL - 10);
          g.fillStyle = pl.p.color; g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 10); g.fill(); g.globalAlpha = 1;
        }
        for (const pl of ps) {
          if (pl.out) continue;
          drawBuddy(g, pl.x, pl.y + R * 0.8, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, mood: pl.stun > 0 ? 'dizzy' : pl.trailN > 0 ? 'focus' : 'happy', hat: null });
          if (pl.stun > 0) drawDizzy(g, pl.x, pl.y - R * 1.6, R, t);
          text(g, pl.p.name, pl.x, pl.y - R * 2.2, 18, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🗺️', p => (p.out ? -1000 + p.outAt : p.cells), { text: p => (p.out ? '🏳️' : `${Math.round(p.cells / (GX * GY) * 100)}%`), dim: p => p.out });
        timer(g, w, DURATION - t);
      },
    };
  },
};
