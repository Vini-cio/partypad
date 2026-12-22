// Baldosas de colores: the TV calls a colour. Get onto a tile of that colour before the others
// drop away. Each round is faster. Fall and you are out; last one standing wins.
import { text, roundRect, badge, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, readStick, steer, separate, elimRanking } from './kit.js';
import { arenaBackdrop } from './art.js';

const COLS = 8, ROWS = 5, TW = 200, TH = 180;
const W = COLS * TW, H = ROWS * TH;
const R = 30, SPEED = 430, DASH = 950;
const COLORS = [
  { name: 'ROJO', c: '#e8283b', e: '🟥' }, { name: 'AZUL', c: '#3fa7ff', e: '🟦' },
  { name: 'AMARILLO', c: '#ffcc00', e: '🟨' }, { name: 'VERDE', c: '#2ecc71', e: '🟩' },
  { name: 'MORADO', c: '#b46bff', e: '🟪' },
];
const MAX_ROUNDS = 25;

export default {
  id: 'colorfloor',
  name: 'Baldosas de colores',
  emoji: '🟥',
  color: '#ffb300',
  cat: 'accion',
  desc: 'La tele dice un color: ponte encima de una baldosa de ese color antes de que el resto se caiga. ¡Cada ronda más rápido!',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Muévete · 💨 acelerón',

  create(api) {
    const n = api.players.length;
    const tiles = Array.from({ length: COLS * ROWS }, () => 0);
    const ps = api.players.map((p, i) => ({ p, x: W / 2 + (i - (n - 1) / 2) * 90, y: H / 2 + 40, vx: 0, vy: 0, ix: 0, iy: 0, dx: 0, dy: 1, dash: 0, cd: 0, out: false, outAt: 0, fall: 0, rounds: 0, seed: p.seed }));
    const fx = new FX();
    let t = 0, round = 0, phase = 'calm', pt = 0, target = 0, ended = false, endAt = null, palette = 3;
    const alive = () => ps.filter(s => !s.out);
    const showTime = () => Math.max(1.3, 3.6 - round * 0.16);

    function shuffleTiles() {
      palette = Math.min(COLORS.length, 3 + Math.floor(round / 4));
      for (let i = 0; i < tiles.length; i++) tiles[i] = Math.floor(Math.random() * palette);
      // make sure the called colour appears a few times, but fewer each round
      const want = Math.max(2, 7 - Math.floor(round / 3));
      let have = tiles.filter(c => c === target).length;
      while (have < want) { const i = Math.floor(Math.random() * tiles.length); if (tiles[i] !== target) { tiles[i] = target; have++; } }
    }
    function tileAt(x, y) { const cx = clamp(Math.floor(x / TW), 0, COLS - 1), cy = clamp(Math.floor(y / TH), 0, ROWS - 1); return cy * COLS + cx; }
    function startRound() {
      round++;
      target = Math.floor(Math.random() * Math.min(COLORS.length, 3 + Math.floor(round / 4)));
      shuffleTiles();
      phase = 'show'; pt = 0;
      sfx.bells();
      for (const s of alive()) api.sendTo(s.p.id, { t: 'toast', text: `${COLORS[target].e} ¡${COLORS[target].name}!` });
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => `${s.rounds} ronda${s.rounds === 1 ? '' : 's'}${s.out ? '' : ' 👑'}`, s => s.rounds));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0) { s.dash = 0.18; s.cd = 1.5; sfx.dash(); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
        if (!alive().length) end();
      },
      update(dt) {
        t += dt; pt += dt;
        fx.update(dt);
        if (endAt !== null && t >= endAt) return end();
        for (const s of ps) {
          if (s.out) { s.fall += dt; continue; }
          s.dash -= dt; s.cd -= dt;
          steer(s, dt, SPEED, { dash: DASH });
          s.x = clamp(s.x, R, W - R); s.y = clamp(s.y, R, H - 4);
        }
        separate(alive(), () => R);
        if (phase === 'calm' && pt > 1.4) startRound();
        else if (phase === 'show' && pt >= showTime()) {
          phase = 'drop'; pt = 0;
          sfx.whoosh();
          for (const s of alive()) {
            if (tiles[tileAt(s.x, s.y - 8)] !== target) {
              s.out = true; s.outAt = t; s.fall = 0;
              fx.pop(s.x, s.y - 80, `¡${s.p.name} cae!`, { fill: s.p.color, size: 28 });
              api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
              api.sendTo(s.p.id, { t: 'toast', text: '🕳️ ¡Te caíste!', kind: 'no' });
            } else s.rounds = round;
          }
          if (alive().length < ps.length) sfx.fail(); else sfx.correct();
          const al = alive();
          if ((al.length === 0 || (al.length === 1 && ps.length > 1) || round >= MAX_ROUNDS) && endAt === null) endAt = t + 1.8;
        } else if (phase === 'drop' && pt > 1.4) { phase = 'calm'; pt = 0.6; }
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H, 120, 16);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { indoor: true, wall: '#2c2c5a' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        const dropK = phase === 'drop' ? Math.min(1, pt / 0.5) : 0;
        for (let i = 0; i < tiles.length; i++) {
          const x = (i % COLS) * TW, y = Math.floor(i / COLS) * TH;
          const safe = tiles[i] === target;
          const gone = phase === 'drop' && !safe;
          const blink = phase === 'show' && pt > showTime() - 0.9 && !safe && Math.floor(pt * 10) % 2;
          if (gone) {
            g.globalAlpha = 1 - dropK;
            const k = 1 - dropK * 0.5;
            g.save(); g.translate(x + TW / 2, y + TH / 2 + dropK * 60); g.scale(k, k);
            roundRect(g, -TW / 2 + 6, -TH / 2 + 6, TW - 12, TH - 12, 18); g.fillStyle = COLORS[tiles[i]].c; g.fill();
            g.restore(); g.globalAlpha = 1;
            continue;
          }
          const col = phase === 'calm' && round === 0 ? '#9a9ab0' : COLORS[tiles[i]].c;
          roundRect(g, x + 6, y + 14, TW - 12, TH - 12, 18); g.fillStyle = INK; g.fill();
          roundRect(g, x + 6, y + 6, TW - 12, TH - 12, 18); g.fillStyle = blink ? shade(col, 0.5) : col; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          g.fillStyle = 'rgba(255,255,255,.25)'; roundRect(g, x + 20, y + 16, TW - 40, 18, 9); g.fill();
        }
        for (const pl of [...ps].sort((a, b) => a.y - b.y)) {
          if (pl.out && pl.fall > 1) continue;
          drawBuddy(g, pl.x, pl.y + (pl.out ? pl.fall * 120 : 0), R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, mood: pl.out ? 'ouch' : 'focus', alpha: pl.out ? 1 - pl.fall : 1, shadow: !pl.out });
          if (!pl.out) text(g, pl.p.name, pl.x, pl.y + 22, 18, { fill: '#fff', stroke: INK });
        }
        fx.draw(g);
        g.restore();
        if (phase === 'show' || phase === 'drop') {
          const c = COLORS[target];
          const left = Math.max(0, showTime() - pt);
          const bw = Math.min(520, w * 0.5);
          roundRect(g, w / 2 - bw / 2, 66, bw, 54, 24); g.fillStyle = c.c; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          text(g, phase === 'show' ? `¡${c.name}! ${left.toFixed(1)}` : `¡${c.name}!`, w / 2, 94, 36, { fill: '#fff' });
        }
        scoreStrip(g, ps, '🟥', p => (p.out ? p.outAt : 1e4), { text: p => (p.out ? '🕳️' : '✅'), dim: p => p.out });
        badge(g, w - 24, 42, `Ronda ${round}`, 22, { align: 'right' });
      },
    };
  },
};
