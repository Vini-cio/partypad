// Laberinto de bolas: everyone rolls a Christmas bauble through the same maze to the tree. The stick
// pushes your bauble, it keeps rolling and bounces off the walls; holes send you back to the start.
// Three mazes; the first ones to arrive score the most.
import { text, badge, INK, roundRect, star } from './gfx.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, readStick, separate, scoreStrip, timer, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const COLS = 11, ROWS = 6, CELL = 130, WALL = 16, R = 20;
const W = COLS * CELL, H = ROWS * CELL;
const ACC = 1500, FRICTION = 1.6, MAX = 560;
const ROUNDS_BASE = 3, ROUND_TIME = 40, PAUSE = 2.6;
const POINTS = [5, 3, 2, 1];

function makeMaze() {
  // walls[r][c] = { e, s } (east and south walls); a random depth-first maze plus a few shortcuts
  const walls = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => ({ e: true, s: true })));
  const seen = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  const stack = [[Math.floor(ROWS / 2), 0]];
  seen[stack[0][0]][0] = true;
  while (stack.length) {
    const [r, c] = stack[stack.length - 1];
    const next = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([y, x]) => y >= 0 && y < ROWS && x >= 0 && x < COLS && !seen[y][x]);
    if (!next.length) { stack.pop(); continue; }
    const [y, x] = next[Math.floor(Math.random() * next.length)];
    if (y === r) walls[r][Math.min(c, x)].e = false; else walls[Math.min(r, y)][c].s = false;
    seen[y][x] = true;
    stack.push([y, x]);
  }
  for (let k = 0; k < 14; k++) {
    const r = Math.floor(Math.random() * ROWS), c = Math.floor(Math.random() * COLS);
    if (Math.random() < 0.5 && c < COLS - 1) walls[r][c].e = false; else if (r < ROWS - 1) walls[r][c].s = false;
  }
  const rects = [];
  const T = WALL;
  rects.push({ x: -T / 2, y: -T / 2, w: W + T, h: T }, { x: -T / 2, y: H - T / 2, w: W + T, h: T }, { x: -T / 2, y: -T / 2, w: T, h: H + T }, { x: W - T / 2, y: -T / 2, w: T, h: H + T });
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (walls[r][c].e && c < COLS - 1) rects.push({ x: (c + 1) * CELL - T / 2, y: r * CELL - T / 2, w: T, h: CELL + T });
    if (walls[r][c].s && r < ROWS - 1) rects.push({ x: c * CELL - T / 2, y: (r + 1) * CELL - T / 2, w: CELL + T, h: T });
  }
  const start = { r: Math.floor(ROWS / 2), c: 0 };
  const goal = { r: Math.floor(Math.random() * ROWS), c: COLS - 1 };
  // holes only at the end of dead ends, so they never block the way to the tree
  const open = (r, c) => [r > 0 && !walls[r - 1][c].s, r < ROWS - 1 && !walls[r][c].s, c > 0 && !walls[r][c - 1].e, c < COLS - 1 && !walls[r][c].e];
  const holes = [];
  const ends = [];
  for (let r = 0; r < ROWS; r++) for (let c = 2; c < COLS; c++) {
    if (r === goal.r && c === goal.c) continue;
    if (open(r, c).filter(Boolean).length === 1) ends.push({ r, c });
  }
  ends.sort(() => Math.random() - 0.5);
  for (const { r, c } of ends.slice(0, 6)) holes.push({ r, c, x: (c + 0.5) * CELL, y: (r + 0.5) * CELL });
  return { walls, rects, start, goal, holes };
}

export default {
  id: 'maze',
  name: 'Laberinto de bolas',
  emoji: '🌀',
  color: '#7e57c2',
  cat: 'accion',
  desc: 'Haz rodar tu bola de Navidad por el laberinto hasta el árbol. Rueda y rebota: ¡cuidado con los agujeros! Tres laberintos.',
  controls: 'stick',
  aLabel: '✋',
  hint: 'Empuja tu bola · ✋ frena',

  create(api) {
    const ROUNDS = scaled(ROUNDS_BASE, 2);
    const ps = api.players.map(p => ({ p, seed: p.seed, x: 0, y: 0, vx: 0, vy: 0, ix: 0, iy: 0, score: 0, wins: 0, done: false, fall: 0, spin: 0, gone: false }));
    const fx = new FX();
    let maze = makeMaze();
    let round = 0, t = 0, total = 0, phase = 'play', arrived = 0, ended = false;
    const live = () => ps.filter(s => !s.gone);
    const startPos = (i) => ({ x: (maze.start.c + 0.5) * CELL + ((i % 3) - 1) * 26, y: (maze.start.r + 0.5) * CELL + (Math.floor(i / 3) - 1) * 26 });
    function place() { ps.forEach((s, i) => { Object.assign(s, startPos(i), { vx: 0, vy: 0, done: false, fall: 0 }); }); }
    place();

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...live()].sort((a, b) => b.score - a.score || b.wins - a.wins).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.wins} 🏁` })));
    }
    function nextRound() {
      round++;
      if (round >= ROUNDS) return end();
      maze = makeMaze();
      place();
      phase = 'play'; t = 0; arrived = 0;
      sfx.go();
    }
    function collide(s) {
      for (const w of maze.rects) {
        const cx = clamp(s.x, w.x, w.x + w.w), cy = clamp(s.y, w.y, w.y + w.h);
        const dx = s.x - cx, dy = s.y - cy, d = Math.hypot(dx, dy);
        if (d >= R) continue;
        let nx, ny;
        if (d > 0.001) { nx = dx / d; ny = dy / d; }
        else { // centre inside the wall: leave by the closest side
          const l = s.x - w.x, r = w.x + w.w - s.x, u = s.y - w.y, b = w.y + w.h - s.y, m = Math.min(l, r, u, b);
          nx = m === l ? -1 : m === r ? 1 : 0; ny = m === u ? -1 : m === b ? 1 : 0;
        }
        s.x = cx + nx * R; s.y = cy + ny * R;
        const vn = s.vx * nx + s.vy * ny;
        if (vn < 0) { s.vx -= 1.45 * vn * nx; s.vy -= 1.45 * vn * ny; if (vn < -220) sfx.step(); }
      }
    }

    return {
      peek: () => ({ maze, ps, CELL }), // for the test bots
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a') { s.vx *= 0.25; s.vy *= 0.25; }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!live().length) end();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'pause') { if (t >= PAUSE) nextRound(); return; }
        if (t >= ROUND_TIME || live().every(s => s.done)) { phase = 'pause'; t = 0; sfx.finish(); return; }
        const gx = (maze.goal.c + 0.5) * CELL, gy = (maze.goal.r + 0.5) * CELL;
        for (const s of live()) {
          if (s.done) continue;
          if (s.fall > 0) {
            s.fall -= dt;
            if (s.fall <= 0) Object.assign(s, startPos(ps.indexOf(s)), { vx: 0, vy: 0 });
            continue;
          }
          s.vx += s.ix * ACC * dt; s.vy += s.iy * ACC * dt;
          const f = Math.exp(-FRICTION * dt);
          s.vx *= f; s.vy *= f;
          const sp = Math.hypot(s.vx, s.vy);
          if (sp > MAX) { s.vx *= MAX / sp; s.vy *= MAX / sp; }
          // move in small steps so fast baubles do not pass through walls
          const steps = Math.ceil(sp * dt / (R * 0.5)) || 1;
          for (let k = 0; k < steps; k++) { s.x += s.vx * dt / steps; s.y += s.vy * dt / steps; collide(s); }
          s.spin += sp * dt / R;
          for (const hole of maze.holes) if (Math.hypot(s.x - hole.x, s.y - hole.y) < 24) {
            s.fall = 0.9; s.hx = hole.x; s.hy = hole.y;
            sfx.fail();
            api.sendTo(s.p.id, { t: 'vibrate', ms: 250 });
            break;
          }
          if (Math.hypot(s.x - gx, s.y - gy) < 42) {
            s.done = true;
            const pts = POINTS[arrived] ?? 1;
            if (arrived === 0) s.wins++;
            arrived++;
            s.score += pts;
            sfx.coin();
            fx.sparkle(gx, gy, '#ffd34d', 14);
            fx.pop(gx, gy - 60, `+${pts}`, { fill: s.p.color });
            api.sendTo(s.p.id, { t: 'vibrate', ms: 80 });
          }
        }
        separate(live().filter(s => !s.done && s.fall <= 0), () => R);
      },
      draw(g, w, h) {
        const { s: sc, ax, ay } = fitWorld(w, h, W + 40, H + 40, 84, 12);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W + 40) * sc, h: (H + 40) * sc }, { indoor: true, wall: '#3a2a6a' });
        g.save();
        g.translate(ax + 20 * sc, ay + 20 * sc);
        g.scale(sc, sc);
        // board
        g.fillStyle = '#e9f4ff'; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(120,160,220,.12)';
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if ((r + c) % 2) g.fillRect(c * CELL, r * CELL, CELL, CELL);
        // start and goal
        g.fillStyle = '#c8f7c5'; g.fillRect(maze.start.c * CELL, maze.start.r * CELL, CELL, CELL);
        const gx = (maze.goal.c + 0.5) * CELL, gy = (maze.goal.r + 0.5) * CELL;
        g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(gx, gy, 52, 0, Math.PI * 2); g.fill();
        text(g, '🎄', gx, gy + 4, 64, { stroke: null });
        star(g, gx, gy - 46, 14, '#ffd34d', total);
        // holes
        for (const hole of maze.holes) {
          g.fillStyle = INK; g.beginPath(); g.arc(hole.x, hole.y, 27, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#000'; g.beginPath(); g.arc(hole.x + 3, hole.y + 3, 20, 0, Math.PI * 2); g.fill();
        }
        // walls
        g.fillStyle = '#5d4037';
        for (const r of maze.rects) { roundRect(g, r.x, r.y, r.w, r.h, 6); g.fill(); }
        g.fillStyle = '#8d6e63';
        for (const r of maze.rects) g.fillRect(r.x + 3, r.y + 3, Math.max(0, r.w - 6), Math.max(0, Math.min(r.h, WALL) / 2 - 2));
        // baubles
        for (const s of live()) {
          let x = s.x, y = s.y, k = 1;
          if (s.fall > 0) { const f = Math.min(1, (0.9 - s.fall) / 0.4); x = s.x + (s.hx - s.x) * f; y = s.y + (s.hy - s.y) * f; k = 1 - f * 0.8; }
          if (s.done) { const i = ps.indexOf(s); const a = total * 1.5 + i * 1.3; x = gx + Math.cos(a) * 58; y = gy + Math.sin(a) * 58; k = 0.7; }
          const r = R * k;
          g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x + 4, y + r * 0.8, r, r * 0.35, 0, 0, Math.PI * 2); g.fill();
          const img = s.p.img && s.p.img.complete && s.p.img.naturalWidth ? s.p.img : null;
          g.save();
          g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
          g.fillStyle = s.p.color; g.fill();
          if (img) { g.clip(); g.drawImage(img, x - r, y - r, r * 2, r * 2); }
          else {
            g.clip();
            g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 4;
            g.beginPath(); g.moveTo(x - r, y + Math.sin(s.spin) * r * 0.6); g.lineTo(x + r, y + Math.sin(s.spin) * r * 0.6); g.stroke();
          }
          g.restore();
          g.lineWidth = 4; g.strokeStyle = INK; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
          g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#ffd34d'; g.fillRect(x - 5, y - r - 7, 10, 8);
          if (!s.done && s.fall <= 0) text(g, s.p.name, x, y - r - 18, 16, { fill: s.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, live(), '🌀', s => s.score);
        if (phase === 'play') timer(g, w, ROUND_TIME - t, 8);
        badge(g, 150, h - 28, `Laberinto ${round + 1}/${ROUNDS}`, 18);
        if (phase === 'pause') {
          const last = round + 1 >= ROUNDS;
          text(g, last ? '🏁 ¡Último laberinto terminado!' : '🏁 ¡Siguiente laberinto!', w / 2, h / 2, 48, { fill: '#ffd34d', maxW: w - 60 });
        }
      },
    };
  },
};
