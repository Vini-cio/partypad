// Small helpers shared by the action games: fitting a world on screen, the score strip,
// the timer and the ranking of elimination games.
import { badge, INK } from './gfx.js';
import { sfx } from '../audio.js';

// How long the games last, set from the TV's settings: short 0.6, normal 1, long 1.5.
// Each game scales its time (or its number of rounds) with it when it starts.
export const prefs = { length: 1 };
export const scaled = (n, min = 1) => Math.max(min, Math.round(n * prefs.length));

// Scale and offset to draw a W×H world inside the screen below a header strip.
export function fitWorld(w, h, W, H, head = 84, pad = 20) {
  const s = Math.min((w - pad * 2) / W, (h - head - pad) / H);
  return { s, ax: (w - W * s) / 2, ay: head + (h - head - pad - H * s) / 2 };
}

// Emoji badge + one pill per player, best first.
export function scoreStrip(g, list, icon, value, o = {}) {
  let x = 24;
  x += badge(g, x, 42, icon, 24) + 8;
  const sorted = o.sort === false ? list : [...list].sort((a, b) => value(b) - value(a));
  for (const it of sorted.slice(0, 8)) {
    g.globalAlpha = o.dim?.(it) ? 0.45 : 1;
    x += badge(g, x, 42, `${it.p.name.slice(0, 7)} ${o.text ? o.text(it) : value(it)}`, 19, { fill: it.p.color, color: '#fff', stroke: INK }) + 6;
  }
  g.globalAlpha = 1;
}

export function timer(g, w, left, warn = 10) {
  left = Math.max(0, left);
  badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 26, { align: 'right', fill: left < warn ? '#ff5a5f' : '#ffd34d' });
}

// Ticks in the last five seconds. Keep `state = { last: 99 }` in the game.
export function hurry(state, left) {
  if (left <= 5 && left > 0 && Math.ceil(left) !== state.last) { state.last = Math.ceil(left); sfx.hurry(); }
}

// Elimination: survivors first, then whoever lasted longer. Items need { p, out, outAt } plus an optional extra.
export function elimRanking(list, label, extra = () => 0) {
  return [...list]
    .sort((a, b) => (a.out - b.out) || (b.outAt - a.outAt) || (extra(b) - extra(a)))
    .map(it => ({ id: it.p.id, score: (it.out ? it.outAt : 100000) + extra(it) / 1000, label: label(it) }));
}

// ---- top-down movement shared by the arena games
import { clamp as clampN } from '../net.js';

// Reads a stick message into s.ix/s.iy and keeps the last facing direction in s.dx/s.dy.
export function readStick(s, msg) {
  s.ix = clampN(+msg.x || 0, -1, 1);
  s.iy = clampN(+msg.y || 0, -1, 1);
  const l = Math.hypot(s.ix, s.iy);
  if (l > 0.2) { s.dx = s.ix / l; s.dy = s.iy / l; }
}

// Eases the velocity towards the stick (or the dash) and moves. Returns the speed.
export function steer(s, dt, speed, o = {}) {
  let tx = 0, ty = 0;
  if (!(s.stun > 0)) {
    if (s.dash > 0 && o.dash) { tx = s.dx * o.dash; ty = s.dy * o.dash; }
    else { const l = Math.hypot(s.ix, s.iy), m = l > 1 ? 1 / l : 1; tx = s.ix * m * speed; ty = s.iy * m * speed; }
  }
  const k = Math.min(1, dt * (s.dash > 0 ? 30 : o.grip ?? 10));
  s.vx += (tx - s.vx) * k;
  s.vy += (ty - s.vy) * k;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  const sp = Math.hypot(s.vx, s.vy);
  s.walk = (s.walk || 0) + sp * dt * 0.045;
  return sp;
}

// Pushes overlapping circles apart. r(s) gives each radius.
export function separate(list, r) {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
    const min = r(a) + r(b);
    if (d >= min) continue;
    const push = (min - d) / 2, nx = dx / d, ny = dy / d;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
  }
}

// Two teams, alternating so they stay even. Mutates s.team (0 or 1).
export const TEAMS = [{ name: 'Rojos', color: '#e8283b', icon: '🔴' }, { name: 'Azules', color: '#3fa7ff', icon: '🔵' }];
export function makeTeams(list) {
  // team mode: the teams chosen in the lobby, as long as both have someone in this game
  const set = list.map(s => s.p?.team);
  if (set.every(v => v === 0 || v === 1) && set.includes(0) && set.includes(1)) { list.forEach(s => { s.team = s.p.team; }); return list; }
  const order = [...list].sort(() => Math.random() - 0.5);
  order.forEach((s, i) => { s.team = i % 2; });
  return list;
}
// Team games: the winning team first, then each player's own contribution.
export function teamRanking(list, teamScore, own, label) {
  return [...list]
    .sort((a, b) => teamScore[b.team] - teamScore[a.team] || own(b) - own(a))
    .map(s => ({ id: s.p.id, score: teamScore[s.team] * 1000 + own(s), label: label(s) }));
}
