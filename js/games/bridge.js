// Puente de hielo: a bridge of ice panels over a freezing lake, two panels per row and only one holds.
// Everyone crosses at once choosing up or down. A wrong panel cracks, you fall in and start again,
// but the hole stays for everyone to see. First to the other side wins.
import { text, badge, INK, roundRect } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { fitWorld, timer, hurry, scoreStrip, scaled } from './kit.js';

const ROWS = 10;
const W = 1600, H = 820;
const X0 = 230, STEP = 118, LANE = [300, 520];
const HOP = 0.3, FALL = 1.3;
const DURATION_BASE = 75;

export default {
  id: 'bridge',
  name: 'Puente de hielo',
  emoji: '🧊',
  color: '#4fc3ff',
  cat: 'accion',
  desc: 'Cruza el lago saltando por placas de hielo: en cada fila solo una aguanta. Si te caes vuelves al principio, ¡pero el agujero queda a la vista!',
  controls: 'custom',
  snow: false,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const safe = Array.from({ length: ROWS }, () => (Math.random() < 0.5 ? 0 : 1));
    const broken = Array.from({ length: ROWS }, () => [false, false]);
    const ps = api.players.map((p, i) => ({ p, seed: p.seed, row: -1, side: i % 2, best: -1, hop: 0, from: null, to: null, fall: 0, falls: 0, done: false, doneAt: 0, place: 0, gone: false }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, places = 0;
    const live = () => ps.filter(s => !s.gone);
    const spot = (row, side) => row < 0 ? { x: 120, y: (LANE[0] + LANE[1]) / 2 } : row >= ROWS ? { x: X0 + ROWS * STEP + STEP * 0.6, y: (LANE[0] + LANE[1]) / 2 } : { x: X0 + row * STEP, y: LANE[side] };

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (s.done) return { t: 'screen', screen: 'msg', text: `🏁 ¡Cruzaste! (${s.place}º)`, sub: 'Mira cómo lo intentan los demás' };
      if (s.fall > 0) return { t: 'screen', screen: 'msg', text: '💦 ¡Al agua!', sub: 'Vuelves al principio…' };
      return { t: 'screen', screen: 'pads', title: '¿Qué placa pisas?', sub: 'Fíjate en la tele', row: true, pads: [{ label: 'Arriba', icon: '⬆️', color: '#3fa7ff' }, { label: 'Abajo', icon: '⬇️', color: '#2ecc71' }] };
    }
    function end() {
      if (ended) return;
      ended = true;
      const rank = [...live()].sort((a, b) => (b.done - a.done) || (a.done ? a.place - b.place : b.best - a.best || a.falls - b.falls));
      api.finish(rank.map(s => ({ id: s.p.id, score: s.done ? 1000 - s.place : s.best * 10 - s.falls * 0.01, label: s.done ? `🏁 ${s.doneAt.toFixed(1)} s · ${s.falls} 💦` : `Fila ${s.best + 1}/${ROWS} · ${s.falls} 💦` })));
    }

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone || s.done || s.fall > 0 || s.hop > 0 || msg.k !== 'pad' || ended) return;
        const side = msg.i ? 1 : 0;
        s.from = spot(s.row, s.side);
        s.row++; s.side = side;
        s.to = spot(s.row, side);
        s.hop = HOP;
        sfx.step();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!live().length || live().every(s => s.done)) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        for (const s of live()) {
          if (s.fall > 0) {
            s.fall -= dt;
            if (s.fall <= 0) { s.row = -1; api.sendTo(s.p.id, screenFor(s.p.id)); }
            continue;
          }
          if (s.hop <= 0) continue;
          s.hop -= dt;
          if (s.hop > 0) continue;
          s.hop = 0;
          const p = spot(s.row, s.side);
          if (s.row >= ROWS - 1 && safe[s.row] === s.side) {
            s.done = true; s.doneAt = t; s.place = ++places; s.best = ROWS - 1;
            s.from = p; s.to = spot(ROWS, 0); s.hop = 0;
            sfx.finish(); fx.confetti(W, 60);
            api.sendTo(s.p.id, { t: 'vibrate', ms: 120 });
            api.sendTo(s.p.id, screenFor(s.p.id));
            if (live().every(s => s.done)) return end();
          } else if (safe[s.row] === s.side) {
            s.best = Math.max(s.best, s.row);
            fx.dust(p.x, p.y + 20, -Math.PI / 2, 4);
          } else {
            if (!broken[s.row][s.side]) { broken[s.row][s.side] = true; sfx.crash(); fx.burst(p.x, p.y, { n: 22, colors: ['#e9fbff', '#9fe3ff', '#fff'], speed: 380, size: 10, life: 0.7, shape: 'rect' }); fx.shake(9, 0.25); }
            else sfx.splat();
            fx.burst(p.x, p.y + 30, { n: 14, colors: ['#4fc3ff', '#d6f4ff'], speed: 260, size: 8, life: 0.6, gravity: 700, angle: -Math.PI / 2, spread: 1.6 });
            s.fall = FALL; s.falls++;
            api.sendTo(s.p.id, { t: 'vibrate', ms: 350 });
            api.sendTo(s.p.id, screenFor(s.p.id));
          }
        }
      },
      draw(g, w, h) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0a2a4a'); bg.addColorStop(1, '#06182c');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        const { s: sc, ax, ay } = fitWorld(w, h, W, H, 84, 10);
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(sc, sc);
        // water with ripples
        g.fillStyle = '#0f4c7a'; roundRect(g, 60, 150, W - 120, 520, 40); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 4;
        for (let i = 0; i < 14; i++) { const y = 190 + (i * 37) % 460, x = 120 + (i * 331) % (W - 300); g.beginPath(); g.ellipse(x + Math.sin(t + i) * 10, y, 40, 8, 0, 0, Math.PI * 2); g.stroke(); }
        // shores
        for (const [x, label] of [[40, 'SALIDA'], [X0 + ROWS * STEP + 10, 'META']]) {
          g.fillStyle = '#eef8ff'; roundRect(g, x, 160, 170, 500, 30); g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
          text(g, label, x + 85, 140, 28, { fill: label === 'META' ? '#ffd34d' : '#fff' });
        }
        text(g, '🎄', X0 + ROWS * STEP + 95, 260, 70, { stroke: null });
        // panels
        for (let r = 0; r < ROWS; r++) for (let side = 0; side < 2; side++) {
          const x = X0 + r * STEP, y = LANE[side];
          if (broken[r][side]) {
            g.strokeStyle = 'rgba(200,240,255,.5)'; g.lineWidth = 4;
            roundRect(g, x - 48, y - 62, 96, 124, 12); g.stroke();
            g.fillStyle = 'rgba(220,245,255,.7)';
            for (const [dx, dy] of [[-40, -55], [30, -50], [-35, 45], [35, 50]]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx * 0.6, y + dy * 0.7); g.lineTo(x + dx * 1.1, y + dy * 0.55); g.fill(); }
            continue;
          }
          g.fillStyle = 'rgba(200,240,255,.85)';
          roundRect(g, x - 48, y - 62, 96, 124, 12); g.fill();
          g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5;
          g.beginPath(); g.moveTo(x - 30, y - 40); g.lineTo(x - 10, y - 50); g.moveTo(x - 32, y - 22); g.lineTo(x + 6, y - 42); g.stroke();
          text(g, String(r + 1), x, y + 40, 20, { fill: '#5aa9d6', stroke: null, shadow: false });
        }
        // players: side by side on the same spot
        const groups = new Map();
        for (const s of live()) {
          let p = spot(s.row, s.side), lift = 0, alpha = 1, sink = 0;
          if (s.done) p = spot(ROWS, 0);
          else if (s.hop > 0) { const k = 1 - s.hop / HOP; p = { x: s.from.x + (s.to.x - s.from.x) * k, y: s.from.y + (s.to.y - s.from.y) * k }; lift = Math.sin(k * Math.PI) * 50; }
          else if (s.fall > 0) { sink = Math.min(1, (FALL - s.fall) / 0.4); alpha = 1 - sink * 0.45; }
          const key = `${Math.round(p.x)},${Math.round(p.y)}`;
          const k = groups.get(key) || 0; groups.set(key, k + 1);
          const dx = ((k % 3) - 1) * 24, dy = Math.floor(k / 3) * 34 - 10;
          drawBuddy(g, p.x + dx, p.y + 40 + dy + sink * 30, 30, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, lift, alpha, mood: s.fall > 0 ? 'ouch' : s.done ? 'win' : 'focus' });
          if (s.fall > 0) text(g, '💦', p.x + dx, p.y + 10 + dy, 34, { stroke: null });
          text(g, s.p.name, p.x + dx, p.y - 40 + dy - lift, 18, { fill: s.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, live(), '🧊', s => s.done ? ROWS + 1 : s.best + 1, { text: s => s.done ? `🏁${s.place}º` : `${s.best + 1}/${ROWS}` });
        timer(g, w, DURATION - t);
        badge(g, w / 2, h - 30, '⬆️ / ⬇️ en el móvil · ¡recuerda qué placas aguantan!', 18, { align: 'center' });
      },
    };
  },
};
