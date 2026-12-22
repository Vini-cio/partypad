// La comba: two snowmen turn a long rope. Tap to jump just as it reaches your feet.
// Too early or too late and you are out. It speeds up; last one jumping wins.
import { text, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { scoreStrip, elimRanking } from './kit.js';
import { winterScene, drawSnowman } from './art.js';

const AIR = 0.52;
const MAX_TIME = 90;

export default {
  id: 'rope',
  name: 'La comba',
  emoji: '🪢',
  color: '#00d1c1',
  cat: 'accion',
  desc: 'Dos muñecos de nieve dan a la comba: toca para saltar justo cuando llega a tus pies. ¡Cada vez más rápido!',
  controls: 'tap',
  tapLabel: '⤴️ ¡SALTA!',

  create(api) {
    const ps = api.players.map(p => ({ p, air: 0, out: false, outAt: 0, jumps: 0, seed: p.seed, fall: 0 }));
    const fx = new FX();
    let t = 0, phase = 0.1, period = 1.8, ended = false, endAt = null, started = 1.2, W = 1280, passes = 0;
    const alive = () => ps.filter(s => !s.out);

    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => `${s.jumps} saltos${s.out ? '' : ' 👑'}`, s => s.jumps));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out || msg.k !== 'tap' || s.air > 0) return;
        s.air = AIR;
        sfx.step();
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
        if (!alive().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (t >= MAX_TIME || (endAt !== null && t >= endAt)) return end();
        for (const s of ps) { s.air = Math.max(0, s.air - dt); s.fall += dt; }
        if (t < started) return;
        const before = phase;
        phase += dt / period;
        // the rope passes under the feet at phase .5 of each turn
        if (Math.floor(phase - 0.5) > Math.floor(before - 0.5)) {
          passes++;
          sfx.tick();
          for (const s of alive()) {
            // airborne in the middle of the jump counts; at the very start or end of it, not
            if (s.air > 0.06 && s.air < AIR - 0.04) {
              s.jumps++;
            } else {
              s.out = true; s.outAt = t; s.fall = 0;
              sfx.fail();
              fx.pop(W / 2, 200, `¡${s.p.name} tropezó!`, { fill: s.p.color, size: 34 });
              api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
              api.sendTo(s.p.id, { t: 'toast', text: '🪢 ¡Tropezaste!', kind: 'no' });
            }
          }
          period = Math.max(0.72, period * 0.965);
          const al = alive();
          if ((al.length === 0 || (al.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
        }
      },
      draw(g, w, h) {
        W = w;
        const floor = h * 0.8;
        winterScene(g, w, h, t, { mood: 'day', groundY: floor, pines: true });
        const lx = w * 0.12, rx = w * 0.88, handY = floor - 120;
        const th = phase * Math.PI * 2;
        const dy = -Math.cos(th) * 125; // 0 → over the heads, π → at the feet
        const front = Math.sin(th) > 0;
        const sc = Math.min(1, h / 820);
        // the hands turn little circles with the rope
        const hand = sd => ({ x: (sd > 0 ? lx : rx) + sd * 92 * sc + sd * Math.sin(th) * 6, y: handY - Math.cos(th) * 14 });
        const hl = hand(1), hr = hand(-1);
        // shadow of the rope on the snow, darker when it is low
        const low = (1 + Math.cos(th + Math.PI)) / 2;
        g.fillStyle = `rgba(40,70,120,${0.08 + low * 0.18})`;
        g.beginPath(); g.ellipse(w / 2, floor + 4, (hr.x - hl.x) / 2, 8 + low * 6, 0, 0, Math.PI * 2); g.fill();
        const drawRope = () => {
          const cy = (hl.y + hr.y) / 2 + dy * 2 + 4;
          g.lineCap = 'round';
          g.strokeStyle = INK; g.lineWidth = 13;
          g.beginPath(); g.moveTo(hl.x, hl.y); g.quadraticCurveTo(w / 2, cy, hr.x, hr.y); g.stroke();
          g.strokeStyle = '#e8283b'; g.lineWidth = 7; g.stroke();
          g.strokeStyle = '#fff'; g.lineWidth = 3; g.setLineDash([10, 14]); g.lineDashOffset = -t * 60; g.stroke(); g.setLineDash([]);
        };
        if (!front) drawRope();
        drawSnowman(g, lx, floor, sc * 0.9, { t, side: 1, hand: hl });
        drawSnowman(g, rx, floor, sc * 0.9, { t: t + 1.7, side: -1, hand: hr });
        const list = ps;
        const slot = Math.min(110, (rx - lx - 200) / Math.max(1, list.length));
        list.forEach((s, i) => {
          const x = w / 2 + (i - (list.length - 1) / 2) * slot;
          if (s.out) {
            const k = Math.min(1, s.fall * 3);
            drawBuddy(g, x, floor + 6, 30, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, tilt: 1.2 * k, mood: 'dizzy', alpha: 0.6 });
          } else {
            const lift = s.air > 0 ? Math.sin((1 - s.air / AIR) * Math.PI) * 110 : 0;
            drawBuddy(g, x, floor, 30, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, lift, mood: lift > 20 ? 'win' : 'focus', sq: lift > 0 ? 1.05 : 1 });
          }
          text(g, s.p.name, x, floor + 34, 18, { fill: s.p.color, maxW: slot - 4 });
          text(g, String(s.jumps), x, floor + 58, 16, { fill: '#fff' });
        });
        if (front) drawRope();
        fx.draw(g);
        scoreStrip(g, ps, '🪢', s => (s.out ? s.outAt : 1e4) + s.jumps / 1e3, { text: s => (s.out ? '💥' : String(s.jumps)), dim: s => s.out });
        text(g, t < started ? '¡Preparados!' : `Velocidad ×${(1.8 / period).toFixed(1)}`, w - 140, 42, 22, { fill: '#fff' });
      },
    };
  },
};
