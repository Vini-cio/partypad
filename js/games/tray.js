// Bandeja de leche: carry glasses of milk to Santa's armchair on a tray. Speeding up or braking hard
// makes the glasses slide; past the edge they fall and you go back to the kitchen. Every delivery
// adds one more glass to the next trip, and taller stacks wobble more.
import { text, INK, roundRect } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { readStick, scoreStrip, timer, hurry, scaled } from './kit.js';

const W = 1600;
const START = 150, END = 1430;
const SPEED = 430, GRIP = 4.5;
const PUSH = 0.0032, DAMP = 2.6;
const MAX_STACK = 4;
const DURATION_BASE = 60;
const SETTLE_CD = 2.5;
const ZONE = 50, SLOW = 140, CRASH = 230;

export default {
  id: 'tray',
  name: 'Bandeja de leche',
  emoji: '🥛',
  color: '#90caf9',
  cat: 'accion',
  desc: 'Lleva vasos de leche a Papá Noel sin que se caigan: si aceleras o frenas de golpe, resbalan, y hay que llegar despacio al sillón. Cada entrega suma un vaso más.',
  controls: 'stick',
  aLabel: '⚖️',
  hint: 'Avanza suave y frena junto a Papá Noel · ⚖️ endereza',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = api.players.map(p => ({ p, seed: p.seed, x: START, v: 0, o: 0, ov: 0, ix: 0, iy: 0, stack: 1, score: 0, trips: 0, spills: 0, back: 0, cd: 0, walk: 0, gone: false, mood: 'happy', moodT: 0 }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, laneH = 140, top = 90, sx = 0.8;
    const live = () => ps.filter(s => !s.gone);
    const laneY = i => top + laneH * (i + 0.78);

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...live()].sort((a, b) => b.score - a.score || a.spills - b.spills).map(s => ({ id: s.p.id, score: s.score * 100 - s.spills, label: `${s.score} 🥛 · ${s.spills} derrames` })));
    }
    function spill(s, i) {
      s.spills++;
      s.back = 1.1;
      s.mood = 'ouch'; s.moodT = 1;
      sfx.crash();
      const y = laneY(i);
      fx.burst(s.x * sx + s.o * 40, y - 110, { n: 16, colors: ['#ffffff', '#e3f2fd', '#bbdefb'], speed: 320, size: 9, life: 0.6, gravity: 900 });
      fx.pop(s.x * sx, y - 140, '💥', { size: 36 });
      api.sendTo(s.p.id, { t: 'vibrate', ms: 300 });
      s.stack = Math.max(1, s.stack - 1);
    }

    return {
      peek: () => ps, // for the test bots
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0 && s.back <= 0) {
          s.cd = SETTLE_CD;
          s.ov *= 0.55;
          s.o *= 0.8;
          sfx.pad(2);
        }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!live().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        live().forEach((s, i) => {
          s.cd -= dt; s.moodT -= dt;
          if (s.moodT <= 0) s.mood = 'focus';
          if (s.back > 0) {
            // sliding back to the kitchen with a fresh tray
            s.back -= dt;
            s.x += (START - s.x) * Math.min(1, dt * 6);
            s.v = 0; s.o = 0; s.ov = 0;
            return;
          }
          const target = clamp(s.ix, -1, 1) * SPEED;
          const before = s.v;
          s.v += (target - s.v) * Math.min(1, dt * GRIP);
          const acc = (s.v - before) / dt;
          s.x = clamp(s.x + s.v * dt, START - 40, END);
          // bumping into Santa's armchair too fast knocks the glasses over
          if (s.x >= END && s.v > CRASH) { s.v = 0; return spill(s, i); }
          if (s.x >= END) s.v = Math.min(s.v, 0);
          s.walk += Math.abs(s.v) * dt * 0.045;
          // the glasses slide against the acceleration; one glass sits in a little dip, tall stacks tip over
          const tip = 1.6 - s.stack * 0.75;
          s.ov += (-acc * PUSH * (0.8 + s.stack * 0.2) - s.o * tip - s.ov * DAMP) * dt;
          s.o += s.ov * dt;
          if (Math.abs(s.o) > 1) return spill(s, i);
          if (s.x >= END - ZONE && Math.abs(s.v) < SLOW) {
            s.score += s.stack; s.trips++;
            sfx.coin(); if (s.stack >= 3) sfx.bigCoin();
            fx.pop(s.x * sx, laneY(i) - 140, `+${s.stack} 🥛`, { fill: s.p.color, size: 30 });
            fx.sparkle((END + 60) * sx, laneY(i) - 60, '#ffd34d', 8);
            s.mood = 'win'; s.moodT = 0.9;
            s.stack = Math.min(MAX_STACK, s.stack + 1);
            s.back = 0.9;
            api.sendTo(s.p.id, { t: 'vibrate', ms: 60 });
          }
        });
      },
      draw(g, w, h) {
        g.fillStyle = '#5b2f2a'; g.fillRect(0, 0, w, h);
        const list = live();
        top = 84;
        laneH = Math.min(170, (h - top - 40) / Math.max(1, list.length));
        sx = w / W;
        const X = x => x * sx;
        list.forEach((s, i) => {
          const y = laneY(i);
          // wallpaper and floor of this lane
          g.fillStyle = i % 2 ? '#7a3b33' : '#6d342d'; g.fillRect(0, y - laneH * 0.78, w, laneH);
          g.fillStyle = '#c98b4f'; g.fillRect(0, y - 4, w, laneH * 0.22 + 4);
          g.fillStyle = INK; g.fillRect(0, y - 6, w, 4);
          const r = Math.min(30, laneH * 0.2);
          // kitchen and armchair
          text(g, '🥛', X(70), y - r * 1.2, r * 1.6, { stroke: null });
          g.fillStyle = '#c0392b'; roundRect(g, X(END + 40), y - r * 2.6, r * 3.2, r * 2.6, r * 0.5); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          text(g, '🎅', X(END + 40) + r * 1.6, y - r * 2.2, r * 1.9, { stroke: null });
          text(g, '🍪', X(END + 40) + r * 3.4, y - r * 0.6, r, { stroke: null });
          // the waiter
          const x = X(s.x);
          drawBuddy(g, x, y, r, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, walk: s.walk, mood: s.mood, alpha: s.back > 0 ? 0.6 : 1, lookX: Math.sign(s.v) * 0.5 });
          // the tray tilts with the slide
          const ty = y - r * 2.9;
          g.save();
          g.translate(x, ty);
          g.rotate(s.o * 0.25);
          g.fillStyle = '#b0bec5'; roundRect(g, -r * 1.6, -4, r * 3.2, 8, 4); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          if (s.back <= 0) for (let k = 0; k < s.stack; k++) {
            // glasses stacked in a little pyramid that slides with the wobble
            const gx = s.o * r * 1.1 + (k === 0 ? 0 : (k % 2 ? 1 : -1) * r * 0.12 * k);
            const gy = -4 - r * 0.95 * (k + 1);
            g.fillStyle = '#d6ecff'; roundRect(g, gx - r * 0.34, gy, r * 0.68, r * 0.95, 4); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
            g.fillStyle = '#ffffff'; g.fillRect(gx - r * 0.26, gy + r * 0.3, r * 0.52, r * 0.58);
          }
          g.restore();
          // wobble meter
          const k = Math.min(1, Math.abs(s.o));
          if (s.back <= 0 && k > 0.45) text(g, k > 0.75 ? '😱' : '😬', x + r * 1.8, ty - r, r, { stroke: null });
          text(g, `${s.p.name} · ${s.stack}🥛`, x, y + laneH * 0.12, Math.min(18, laneH * 0.14), { fill: s.p.color });
        });
        fx.draw(g);
        scoreStrip(g, list, '🥛', s => s.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
