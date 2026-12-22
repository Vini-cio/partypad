// Petardos: a maze of pillars and gift boxes. Drop a firecracker with A: it bursts in a cross,
// breaking boxes (some hide extras) and knocking out anyone caught. Last one standing wins.
import { text, roundRect, star, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, elimRanking, scaled } from './kit.js';
import { clamp } from '../net.js';
import { arenaBackdrop } from './art.js';

const COLS = 15, ROWS = 9, C = 100;
const W = COLS * C, H = ROWS * C;
const SPEED = 3.6; // cells per second
const FUSE = 2.2, FLAME = 0.5;
const DURATION_BASE = 150;
const SPAWNS = [[0, 0], [14, 8], [14, 0], [0, 8], [7, 0], [7, 8], [0, 4], [14, 4]];

export default {
  id: 'bomber', minPlayers: 2,
  name: 'Petardos',
  emoji: '🧨',
  color: '#ff7043',
  cat: 'accion',
  desc: 'Pon petardos con 🧨: explotan en cruz, rompen cajas (algunas esconden mejoras) y eliminan a quien pillen. ¡El último en pie gana!',
  controls: 'stick',
  aLabel: '🧨',
  hint: 'Muévete por el laberinto · 🧨 petardo',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    // 0 empty, 1 pillar, 2 box
    const grid = Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => (x % 2 === 1 && y % 2 === 1 ? 1 : Math.random() < 0.6 ? 2 : 0)));
    const extras = new Map(); // "x,y" -> 'fire' | 'bomb' | 'speed'
    const ps = api.players.map((p, i) => {
      const [sx, sy] = SPAWNS[i % SPAWNS.length];
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const x = sx + dx, y = sy + dy;
        if (x >= 0 && y >= 0 && x < COLS && y < ROWS && grid[y][x] === 2 && (Math.abs(dx) + Math.abs(dy) <= 1 || Math.random() < 0.5)) grid[y][x] = 0;
      }
      return { p, x: sx, y: sy, ix: 0, iy: 0, face: 1, range: 2, maxBombs: 1, speed: SPEED, out: false, outAt: 0, seed: p.seed, walk: 0, fall: 0 };
    });
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (grid[y][x] === 2 && Math.random() < 0.28) extras.set(`${x},${y}`, ['fire', 'bomb', 'speed'][Math.floor(Math.random() * 3)]);
    const bombs = []; // { x, y, t, owner, range, passable: Set }
    const flames = []; // { x, y, t }
    const items = new Map(); // "x,y" -> type (revealed)
    const fx = new FX();
    let t = 0, ended = false, endAt = null;
    const alive = () => ps.filter(s => !s.out);
    const bombAt = (x, y) => bombs.find(b => b.x === x && b.y === y);
    const solid = (x, y, who) => {
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return true;
      if (grid[y][x]) return true;
      const b = bombAt(x, y);
      return !!b && !b.passable.has(who);
    };

    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => (s.out ? `${s.outAt.toFixed(0)} s` : '¡Superviviente! 👑')));
    }
    function explode(b) {
      const i = bombs.indexOf(b);
      if (i < 0) return;
      bombs.splice(i, 1);
      sfx.crash();
      fx.shake(10, 0.25);
      const cells = [[b.x, b.y]];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let k = 1; k <= b.range; k++) {
          const x = b.x + dx * k, y = b.y + dy * k;
          if (x < 0 || y < 0 || x >= COLS || y >= ROWS || grid[y][x] === 1) break;
          cells.push([x, y]);
          if (grid[y][x] === 2) {
            grid[y][x] = 0;
            fx.burst(x * C + C / 2, y * C + C / 2, { n: 12, colors: ['#e8283b', '#ffd34d', '#fff'], speed: 300, size: 9, life: 0.5, shape: 'rect' });
            const ex = extras.get(`${x},${y}`);
            if (ex) items.set(`${x},${y}`, ex);
            break;
          }
          items.delete(`${x},${y}`);
        }
      }
      for (const [x, y] of cells) {
        flames.push({ x, y, t: FLAME });
        const other = bombAt(x, y);
        if (other) other.t = Math.min(other.t, 0.08);
      }
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') { s.ix = clamp(+msg.x || 0, -1, 1); s.iy = clamp(+msg.y || 0, -1, 1); }
        else if (msg.k === 'a') {
          const cx = Math.round(s.x), cy = Math.round(s.y);
          if (bombs.filter(b => b.owner === s).length >= s.maxBombs || bombAt(cx, cy)) return;
          bombs.push({ x: cx, y: cy, t: FUSE, owner: s, range: s.range, passable: new Set(alive().filter(o => Math.abs(o.x - cx) < 0.9 && Math.abs(o.y - cy) < 0.9)) });
          sfx.step();
        }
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
        for (const s of ps) {
          if (s.out) { s.fall += dt; continue; }
          // grid movement: go along the dominant axis and slide into the lane
          const ax = Math.abs(s.ix), ay = Math.abs(s.iy);
          if (Math.max(ax, ay) > 0.3) {
            const horiz = ax >= ay;
            const step = s.speed * dt;
            if (horiz) {
              const dir = Math.sign(s.ix); s.face = dir;
              const ry = Math.round(s.y);
              if (Math.abs(s.y - ry) > 0.05) { s.y += Math.sign(ry - s.y) * Math.min(step, Math.abs(ry - s.y)); }
              else {
                s.y = ry;
                const next = Math.round(s.x) + dir;
                const limit = solid(next, ry, s) ? Math.round(s.x) : s.x + dir;
                s.x = dir > 0 ? Math.min(s.x + step, Math.max(limit, s.x)) : Math.max(s.x - step, Math.min(limit, s.x));
              }
            } else {
              const dir = Math.sign(s.iy);
              const rx = Math.round(s.x);
              if (Math.abs(s.x - rx) > 0.05) { s.x += Math.sign(rx - s.x) * Math.min(step, Math.abs(rx - s.x)); }
              else {
                s.x = rx;
                const next = Math.round(s.y) + dir;
                const limit = solid(rx, next, s) ? Math.round(s.y) : s.y + dir;
                s.y = dir > 0 ? Math.min(s.y + step, Math.max(limit, s.y)) : Math.max(s.y - step, Math.min(limit, s.y));
              }
            }
            s.walk += dt * 10;
          }
          const key = `${Math.round(s.x)},${Math.round(s.y)}`;
          const it = items.get(key);
          if (it) {
            items.delete(key);
            if (it === 'fire') s.range++; else if (it === 'bomb') s.maxBombs++; else s.speed = Math.min(5.5, s.speed + 0.6);
            sfx.coin();
            fx.pop(Math.round(s.x) * C + C / 2, Math.round(s.y) * C, it === 'fire' ? '🔥 +1' : it === 'bomb' ? '🧨 +1' : '👟 +1', { fill: s.p.color, size: 28 });
          }
        }
        // a bomb stops being walk-through once its owner (and anyone on it) steps off
        for (const b of bombs) for (const o of [...b.passable]) if (o.out || Math.abs(o.x - b.x) >= 0.9 || Math.abs(o.y - b.y) >= 0.9) b.passable.delete(o);
        for (const b of [...bombs]) { b.t -= dt; if (b.t <= 0) explode(b); }
        for (let i = flames.length - 1; i >= 0; i--) {
          const f = flames[i];
          f.t -= dt;
          for (const s of alive()) {
            if (Math.abs(s.x - f.x) < 0.6 && Math.abs(s.y - f.y) < 0.6) {
              s.out = true; s.outAt = t; s.fall = 0;
              sfx.fail();
              fx.pop(s.x * C + C / 2, s.y * C, `¡${s.p.name} fuera!`, { fill: s.p.color, size: 30 });
              api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
              api.sendTo(s.p.id, { t: 'toast', text: '🧨 ¡Te pilló un petardo!', kind: 'no' });
            }
          }
          if (f.t <= 0) flames.splice(i, 1);
        }
        const al = alive();
        if ((al.length === 0 || (al.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H, 80, 14);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { mood: 'day' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        roundRect(g, -14, -14, W + 28, H + 28, 20); g.fillStyle = '#7a4b2a'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
          g.fillStyle = (x + y) % 2 ? '#e9f5ec' : '#dcefe0'; g.fillRect(x * C, y * C, C, C);
        }
        for (const [k, type] of items) {
          const [x, y] = k.split(',').map(Number);
          const bob = Math.sin(t * 5 + x) * 4;
          roundRect(g, x * C + 22, y * C + 22 + bob, C - 44, C - 44, 14); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          text(g, type === 'fire' ? '🔥' : type === 'bomb' ? '🧨' : '👟', x * C + C / 2, y * C + C / 2 + bob, 30, { stroke: null });
        }
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
          const v = grid[y][x];
          if (v === 1) {
            roundRect(g, x * C + 4, y * C + 10, C - 8, C - 8, 12); g.fillStyle = INK; g.fill();
            roundRect(g, x * C + 4, y * C + 4, C - 8, C - 8, 12); g.fillStyle = '#8a8fa3'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.fillStyle = '#fff'; g.fillRect(x * C + 10, y * C + 6, C - 20, 10);
          } else if (v === 2) {
            const col = ['#e8283b', '#1fa463', '#3fa7ff', '#b46bff'][(x * 7 + y * 3) % 4];
            roundRect(g, x * C + 10, y * C + 12, C - 20, C - 20, 10); g.fillStyle = col; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.fillStyle = '#ffd34d'; g.fillRect(x * C + C / 2 - 7, y * C + 12, 14, C - 20); g.fillRect(x * C + 10, y * C + C / 2 - 3, C - 20, 12);
          }
        }
        for (const b of bombs) {
          const k = 1 + Math.sin((FUSE - b.t) * (6 + (FUSE - b.t) * 6)) * 0.08;
          const cx = b.x * C + C / 2, cy = b.y * C + C / 2;
          g.save(); g.translate(cx, cy); g.scale(k, k);
          roundRect(g, -16, -32, 32, 60, 10); g.fillStyle = '#e8283b'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.fillStyle = '#fff'; g.fillRect(-16, -8, 32, 10);
          g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -32); g.quadraticCurveTo(10, -44, 4, -52); g.stroke();
          star(g, 4, -54, 9 + Math.random() * 4, '#ffd34d', t * 10, false);
          g.restore();
        }
        for (const f of flames) {
          const k = f.t / FLAME;
          g.fillStyle = `rgba(255,${120 + 100 * k},40,${0.5 + 0.5 * k})`;
          roundRect(g, f.x * C + 6, f.y * C + 6, C - 12, C - 12, 30); g.fill();
          g.fillStyle = `rgba(255,240,160,${k})`; g.beginPath(); g.arc(f.x * C + C / 2, f.y * C + C / 2, 26 * k + 8, 0, Math.PI * 2); g.fill();
        }
        for (const pl of [...ps].sort((a, b) => a.y - b.y)) {
          if (pl.out && pl.fall > 1) continue;
          const px = pl.x * C + C / 2, py = pl.y * C + C - 14;
          drawBuddy(g, px, py, 30, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.face, mood: pl.out ? 'ouch' : 'focus', alpha: pl.out ? 1 - pl.fall : 1, lift: pl.out ? pl.fall * 80 : 0, tilt: pl.out ? pl.fall * 4 : 0 });
          if (!pl.out) text(g, pl.p.name, px, py - 82, 18, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🧨', p => (p.out ? p.outAt : 1e4), { text: p => (p.out ? '💥' : `🔥${p.range}`), dim: p => p.out });
        timer(g, w, DURATION - t, 20);
      },
    };
  },
};
