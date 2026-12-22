// Pingüinos cuesta arriba: two big buttons, left and right. Alternate them to waddle up the icy
// slope; pressing the same foot twice makes you slip back down. First to the top wins.
import { text, roundRect, INK, shade } from './gfx.js';
import { sky, mountains, pine } from './art.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { timer, hurry, scaled } from './kit.js';

const GOAL = 50;
const SLIP = 3;
const DURATION_BASE = 60;

export default {
  id: 'waddle',
  name: 'Pingüinos cuesta arriba',
  emoji: '🐧',
  color: '#3fa7ff',
  cat: 'accion',
  desc: 'Pulsa izquierda y derecha alternando para subir la cuesta helada. ¡Si repites pie, resbalas!',
  controls: 'custom',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = api.players.map(p => ({ p, steps: 0, shown: 0, foot: -1, slip: 0, done: null, seed: p.seed, wob: 0 }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, finishers = 0, endAt = null, lay = null;
    const screen = { t: 'screen', screen: 'pads', title: '¡Alterna los pies!', sub: 'Izquierda, derecha, izquierda…', row: true, pads: [{ label: 'Izquierda', icon: '🦶', color: '#3fa7ff' }, { label: 'Derecha', icon: '🦶', color: '#ff8c42' }] };

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (s.done !== null) return { t: 'screen', screen: 'msg', text: '🏔️ ¡Has llegado!', sub: `${s.done.toFixed(1)} s` };
      return screen;
    }
    function end() {
      if (ended) return;
      ended = true;
      const rank = [...ps].sort((a, b) => (a.done === null) - (b.done === null) || (a.done ?? 0) - (b.done ?? 0) || b.steps - a.steps);
      api.finish(rank.map(s => ({ id: s.p.id, score: s.done !== null ? 1e6 - s.done : s.steps, label: s.done !== null ? `${s.done.toFixed(1)} s` : `${Math.round(s.steps / GOAL * 100)} %` })));
    }

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || msg.k !== 'pad' || s.done !== null || s.slip > 0) return;
        const f = msg.i ? 1 : 0;
        if (f === s.foot) {
          s.steps = Math.max(0, s.steps - SLIP);
          s.slip = 0.6;
          s.foot = -1;
          sfx.fail();
          api.sendTo(pid, { t: 'vibrate', ms: 250 });
          api.sendTo(pid, { t: 'toast', text: '🧊 ¡Resbalón! Alterna los pies', kind: 'no' });
          if (lay) fx.pop(lay.x(s), lay.y(s) - 70, '¡Resbalón!', { fill: '#7fd3ff', size: 26 });
          return;
        }
        s.foot = f;
        s.steps++;
        s.wob = 1;
        sfx.step();
        if (s.steps >= GOAL) {
          s.done = t; finishers++;
          sfx.finish();
          fx.confetti(1600, 40);
          api.sendTo(pid, { t: 'vibrate', ms: 200 });
          api.sendTo(pid, screenFor(pid));
          if (finishers === ps.length) endAt = t + 1.5;
          else if (finishers === 1) endAt = Math.min(DURATION, t + 10);
        }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0 || (endAt !== null && t >= endAt)) return end();
        hurry(tick, left);
        for (const s of ps) {
          s.slip -= dt;
          s.wob = Math.max(0, s.wob - dt * 5);
          s.shown += (s.steps - s.shown) * Math.min(1, dt * 10);
        }
      },
      draw(g, w, h) {
        sky(g, w, h, t, 'day', { sunX: 0.12, sunY: 0.16 });
        mountains(g, w, h * 0.62, { height: h * 0.34 });
        const n = Math.max(1, ps.length);
        const laneH = Math.min(80, (h * 0.4) / n);
        const spread = ((n - 1) / 2) * laneH;
        const x0 = 90 + spread * 1.4, x1 = w - 150 - spread * 0.2, yb = h - 30 - spread, yt = 150 + spread;
        // mountain slope
        const slope = g.createLinearGradient(0, yt, 0, h);
        slope.addColorStop(0, '#ffffff'); slope.addColorStop(1, '#c9e1f5');
        g.fillStyle = slope;
        g.beginPath(); g.moveTo(0, h); g.lineTo(0, yb - spread - 40); g.lineTo(x1 + 40 - spread * 1.4, yt - spread - 40); g.lineTo(w, yt - spread - 40); g.lineTo(w, h); g.closePath(); g.fill();
        g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        // pines along the edge of the slope and a few snow bumps on it
        const ex0 = 0, ey0 = yb - spread - 40, ex1 = x1 + 40 - spread * 1.4, ey1 = yt - spread - 40;
        for (let k = 0; k < 6; k++) { const f = 0.08 + k * 0.17; pine(g, ex0 + (ex1 - ex0) * f - 10, ey0 + (ey1 - ey0) * f + 4, 46 + (k % 3) * 16); }
        g.fillStyle = 'rgba(150,190,230,.35)';
        for (let k = 0; k < 10; k++) { const f = (k * 0.137 + 0.05) % 1; g.beginPath(); g.ellipse(ex0 + (ex1 - ex0) * f + 120, ey0 + (ey1 - ey0) * f + 90 + (k % 3) * 70, 40, 8, Math.atan2(ey1 - ey0, ex1 - ex0), 0, Math.PI * 2); g.fill(); }
        // summit flag
        g.fillStyle = INK; g.fillRect(x1 + 70, yt - spread - 160, 6, 120);
        g.fillStyle = '#e8283b'; g.beginPath(); g.moveTo(x1 + 76, yt - spread - 160); g.lineTo(x1 + 136, yt - spread - 140); g.lineTo(x1 + 76, yt - spread - 120); g.closePath(); g.fill(); g.lineWidth = 3; g.stroke();
        const pos = s => s.shown / GOAL;
        lay = {
          x: s => x0 + (x1 - x0) * pos(s) - (ps.indexOf(s) - (n - 1) / 2) * laneH * 1.4,
          y: s => yb + (yt - yb) * pos(s) - (ps.indexOf(s) - (n - 1) / 2) * laneH,
        };
        // lanes (ice strips)
        ps.forEach((s, i) => {
          const off = (i - (n - 1) / 2) * laneH;
          g.strokeStyle = shade(s.p.color, 0.6); g.lineWidth = 6; g.setLineDash([16, 14]);
          g.beginPath(); g.moveTo(x0 - off * 1.4, yb - off + 6); g.lineTo(x1 - off * 1.4, yt - off + 6); g.stroke(); g.setLineDash([]);
        });
        for (const s of [...ps].sort((a, b) => lay.y(a) - lay.y(b))) {
          const x = lay.x(s), y = lay.y(s);
          const tilt = s.slip > 0 ? Math.sin(t * 30) * 0.4 : (s.foot === 0 ? -0.18 : s.foot === 1 ? 0.18 : 0) * (0.4 + s.wob);
          // penguin body under the buddy: black back and orange feet
          g.fillStyle = '#ff9f1a';
          for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(x + sd * 12, y + 2, 11, 6, 0, 0, Math.PI * 2); g.fill(); }
          drawBuddy(g, x, y, 26, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, tilt, mood: s.done !== null ? 'win' : s.slip > 0 ? 'dizzy' : 'focus', lift: s.wob * 6 });
          if (s.slip > 0) drawDizzy(g, x, y - 66, 26, t);
          text(g, s.p.name, x, y - 80, 18, { fill: s.p.color });
        }
        fx.draw(g);
        // ranking list
        const sorted = [...ps].sort((a, b) => (a.done ?? 1e9) - (b.done ?? 1e9) || b.steps - a.steps);
        sorted.forEach((s, i) => {
          const y = 90 + i * 34;
          roundRect(g, 24, y - 14, 220, 28, 12); g.fillStyle = 'rgba(255,255,255,.9)'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          text(g, `${i + 1}. ${s.p.name}`, 36, y, 16, { fill: s.p.color, align: 'left', maxW: 130 });
          text(g, s.done !== null ? '🏁' : `${Math.round(s.steps / GOAL * 100)}%`, 220, y, 16, { fill: INK, stroke: null });
        });
        text(g, '🐧 Pingüinos cuesta arriba', w / 2, 40, 30, { fill: '#fff' });
        timer(g, w, (endAt ?? DURATION) - t);
      },
    };
  },
};
