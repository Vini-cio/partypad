// La comba: two snowmen turn a long rope. Tap to jump just as it reaches your feet.
// Too early or too late and you are out. It speeds up; last one jumping wins.
import { text, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { scoreStrip, elimRanking } from './kit.js';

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
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#5fb4ff'); sky.addColorStop(1, '#cfeaff');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const floor = h * 0.8;
        g.fillStyle = '#f4fbff'; g.fillRect(0, floor, w, h - floor);
        g.fillStyle = INK; g.fillRect(0, floor - 3, w, 6);
        const lx = w * 0.12, rx = w * 0.88, handY = floor - 130;
        const th = phase * Math.PI * 2;
        const dy = -Math.cos(th) * 125; // 0 → over the heads, π → at the feet
        const front = Math.sin(th) > 0;
        const drawRope = () => {
          g.strokeStyle = '#e8283b'; g.lineWidth = 8; g.lineCap = 'round';
          g.beginPath(); g.moveTo(lx + 40, handY); g.quadraticCurveTo(w / 2, handY + dy * 2 + 4, rx - 40, handY); g.stroke();
          g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
        };
        if (!front) drawRope();
        // snowmen
        for (const [x, sd] of [[lx, 1], [rx, -1]]) {
          g.fillStyle = '#fff'; g.lineWidth = 5; g.strokeStyle = INK;
          g.beginPath(); g.arc(x, floor - 60, 60, 0, Math.PI * 2); g.fill(); g.stroke();
          g.beginPath(); g.arc(x, floor - 160, 44, 0, Math.PI * 2); g.fill(); g.stroke();
          g.fillStyle = INK; g.beginPath(); g.arc(x - 14, floor - 170, 5, 0, Math.PI * 2); g.arc(x + 14, floor - 170, 5, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#ff8c42'; g.beginPath(); g.moveTo(x, floor - 160); g.lineTo(x + sd * 30, floor - 154); g.lineTo(x, floor - 150); g.fill();
          g.strokeStyle = '#7a4b2a'; g.lineWidth = 6;
          g.beginPath(); g.moveTo(x + sd * 30, floor - 110); g.lineTo(x + sd * 40, handY); g.stroke();
          g.fillStyle = '#e8283b'; g.fillRect(x - 40, floor - 214, 80, 14);
        }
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
