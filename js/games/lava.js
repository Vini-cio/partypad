// ¡Que sube la lava!: jump from platform to platform to stay above the rising lava.
// Touch it and you are out. Last one standing wins (or everyone left when time runs out).
import { text, roundRect, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, elimRanking, scaled } from './kit.js';

const W = 1000;
const MIN_ZOOM = 0.6; // how far the camera may pull back to keep everybody on screen
const R = 24;
const GRAV = 2100, JUMP = -1080, RUN = 430;
const DURATION_BASE = 75;

export default {
  id: 'lava',
  name: '¡Que sube la lava!',
  emoji: '🌋',
  color: '#ff6b2c',
  cat: 'accion',
  desc: 'Salta de plataforma en plataforma hacia arriba: la lava sube y cada vez más rápido. ¡El último en pie gana!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Izquierda/derecha para moverte · ⤴️ salta',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const plats = [{ x: 0, y: 0, w: W, floor: true }];
    let topY = 0;
    function addRow() {
      topY -= 165 + Math.random() * 35;
      const count = Math.random() < 0.5 ? 2 : 3;
      for (let i = 0; i < count; i++) {
        const w = 150 + Math.random() * 90;
        const slot = W / count;
        plats.push({ x: slot * i + Math.random() * (slot - w), y: topY, w, move: Math.random() < 0.2 ? (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 60) : 0 });
      }
    }
    for (let i = 0; i < 12; i++) addRow();
    const ps = api.players.map((p, i) => ({ p, x: W / 2 + (i - (n - 1) / 2) * 70, y: 0, vx: 0, vy: 0, ix: 0, ground: true, jumpBuf: 0, coyote: 0, out: false, outAt: 0, best: 0, walk: 0, seed: p.seed }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, lava = 220, cam = 0, zoom = 1, ended = false, VH = 900, endAt = null;
    const alive = () => ps.filter(s => !s.out);

    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => `${Math.round(s.best / 100)} m${s.out ? '' : ' 👑'}`, s => s.best));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') s.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a') s.jumpBuf = 0.15;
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
        // the lava starts after 6 s and speeds up
        if (t > 6) lava -= (38 + (t - 6) * 2) * dt;
        // The camera frames everybody still alive: it zooms out (down to MIN_ZOOM) when they spread apart,
        // and if they still do not fit it keeps the lowest one and the lava in view (the leader gets an arrow).
        const al = alive();
        const top = (al.length ? Math.min(...al.map(s => s.y)) : lava) - 250;
        const bottom = Math.min((al.length ? Math.max(...al.map(s => s.y)) : lava) + 110, lava + 140);
        zoom += (clamp(VH / Math.max(1, bottom - top), MIN_ZOOM, 1) - zoom) * Math.min(1, dt * 4);
        const viewH = VH / zoom;
        const want = bottom - top <= viewH ? (top + bottom) / 2 - viewH / 2 : bottom - viewH;
        cam += (want - cam) * Math.min(1, dt * 3);
        while (topY > cam - 400) addRow();
        for (const p of plats) if (p.move) { p.x += p.move * dt; if (p.x < 0 || p.x + p.w > W) { p.move *= -1; p.x = clamp(p.x, 0, W - p.w); } }
        for (const s of ps) {
          if (s.out) continue;
          s.jumpBuf -= dt; s.coyote -= dt;
          s.vx += (s.ix * RUN - s.vx) * Math.min(1, dt * 12);
          if (s.jumpBuf > 0 && (s.ground || s.coyote > 0)) { s.vy = JUMP; s.ground = false; s.jumpBuf = 0; s.coyote = 0; sfx.step(); }
          s.vy = Math.min(1400, s.vy + GRAV * dt);
          const oldY = s.y;
          s.x = clamp(s.x + s.vx * dt, R, W - R);
          s.y += s.vy * dt;
          const was = s.ground;
          s.ground = false;
          let on = null;
          if (s.vy >= 0) for (const p of plats) {
            if (s.x > p.x - 8 && s.x < p.x + p.w + 8 && oldY <= p.y + 2 && s.y >= p.y) { s.y = p.y; s.vy = 0; s.ground = true; on = p; break; }
          }
          if (on && on.move) s.x = clamp(s.x + on.move * dt, R, W - R);
          if (was && !s.ground) s.coyote = 0.1;
          s.walk += Math.abs(s.vx) * dt * 0.05;
          s.best = Math.max(s.best, -s.y);
          if (s.y > lava - 6) {
            s.out = true; s.outAt = t;
            sfx.crash();
            fx.burst(s.x, lava, { n: 24, colors: ['#ff6b2c', '#ffd34d', '#ff2d2d'], speed: 420, size: 10, life: 0.8 });
            fx.shake(10, 0.3);
            api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
            api.sendTo(s.p.id, { t: 'toast', text: '🔥 ¡Te pilló la lava!', kind: 'no' });
            const al = alive();
            if ((al.length === 0 || (al.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.2;
          }
        }
        while (plats.length > 6 && plats[1].y > lava + 300) plats.splice(1, 1);
      },
      draw(g, w, h) {
        const s0 = Math.min(h / 900, w / (W + 80));
        VH = h / s0;
        const s = s0 * zoom, viewH = VH / zoom;
        const ox0 = (w / s - W) / 2;
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#2a1640'); bg.addColorStop(1, '#6b2340');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        g.scale(s, s);
        g.translate(ox0, -cam);
        // walls
        g.fillStyle = '#3a2a4a'; g.fillRect(-60, cam - 10, 60, viewH + 20); g.fillRect(W, cam - 10, 60, viewH + 20);
        for (const p of plats) {
          if (p.y < cam - 40 || p.y > cam + viewH + 40) continue;
          roundRect(g, p.floor ? -10 : p.x, p.y, p.floor ? W + 20 : p.w, p.floor ? 400 : 26, 10);
          g.fillStyle = p.move ? '#9b6bd6' : '#7a6a8f'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          if (!p.floor) { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(p.x + 8, p.y + 4, p.w - 16, 5); }
        }
        for (const pl of ps) {
          if (pl.out) continue;
          drawBuddy(g, pl.x, pl.y, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.ground ? pl.walk : 0, lookX: pl.ix, mood: pl.y > lava - 160 ? 'ouch' : 'focus', hat: null });
          text(g, pl.p.name, pl.x, pl.y - R * 2.8, 16, { fill: pl.p.color });
        }
        // lava
        const lg = g.createLinearGradient(0, lava, 0, lava + 300);
        lg.addColorStop(0, '#ffb02e'); lg.addColorStop(0.15, '#ff5a1f'); lg.addColorStop(1, '#a3122a');
        g.fillStyle = lg;
        g.beginPath(); g.moveTo(-80, lava + 400);
        for (let x = -80; x <= W + 80; x += 20) g.lineTo(x, lava + Math.sin(x / 40 + t * 3) * 8);
        g.lineTo(W + 80, lava + 400); g.closePath(); g.fill();
        g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        for (let i = 0; i < 6; i++) { const bx = ((i * 173 + t * 40) % (W + 40)); g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(bx, lava + 30 + (i % 3) * 30, 6 + (i % 2) * 4, 0, Math.PI * 2); g.fill(); }
        fx.draw(g);
        g.restore();
        // whoever is above the screen: an arrow with their name at the top edge
        for (const pl of ps) {
          if (pl.out || pl.y - R * 2 > cam) continue;
          const sx = ox + (pl.x + ox0) * s, sy = 70;
          g.save();
          g.fillStyle = pl.p.color; g.strokeStyle = INK; g.lineWidth = 4;
          g.beginPath(); g.moveTo(sx, sy - 22); g.lineTo(sx + 18, sy); g.lineTo(sx - 18, sy); g.closePath(); g.fill(); g.stroke();
          g.restore();
          text(g, `${pl.p.name} ${Math.round(pl.best / 100)}m`, sx, sy + 18, 15, { fill: pl.p.color });
        }
        scoreStrip(g, ps, '🌋', p => (p.out ? p.outAt : 1e4) + p.best / 1e4, { text: p => (p.out ? '🔥' : `${Math.round(p.best / 100)}m`), dim: p => p.out });
        timer(g, w, DURATION - t);
      },
    };
  },
};
