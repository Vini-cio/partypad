// El gorro trilero: a present hides under one of the Santa hats, the hats shuffle on the TV and
// everyone guesses on the phone where it ended up. Each round shuffles faster; from round 5 there are four hats.
import { text, INK, shade } from './gfx.js';
import { quickRounds } from './quick.js';
import { sfx } from '../audio.js';
import { scaled } from './kit.js';

const ROUNDS_BASE = 8;
const PAD_COLORS = ['#e8283b', '#3fa7ff', '#ffcc00', '#2ecc71'];
const LIFT = 0.9, DROP = 0.5;

function hat(g, x, y, s) {
  g.save();
  g.translate(x, y);
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-s * 0.62, 0);
  g.quadraticCurveTo(-s * 0.5, -s * 0.9, s * 0.05, -s * 1.05);
  g.quadraticCurveTo(s * 0.55, -s * 1.1, s * 0.7, -s * 0.55);
  g.quadraticCurveTo(s * 0.5, -s * 0.5, s * 0.6, 0);
  g.closePath();
  g.fillStyle = '#e8283b'; g.fill();
  g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
  g.fillStyle = shade('#e8283b', -0.25);
  g.beginPath(); g.moveTo(s * 0.1, -s * 0.95); g.quadraticCurveTo(s * 0.45, -s * 0.8, s * 0.6, -s * 0.15); g.lineTo(s * 0.35, -s * 0.15); g.quadraticCurveTo(s * 0.35, -s * 0.7, s * 0.1, -s * 0.95); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(0, -s * 0.06, s * 0.72, s * 0.16, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.stroke();
  g.beginPath(); g.arc(s * 0.72, -s * 0.55, s * 0.15, 0, Math.PI * 2); g.fill(); g.stroke();
  g.restore();
}

function present(g, x, y, s) {
  g.fillStyle = '#2ecc71'; g.fillRect(x - s / 2, y - s, s, s);
  g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(x - s / 2, y - s, s, s);
  g.fillStyle = '#ffd34d'; g.fillRect(x - s * 0.1, y - s, s * 0.2, s); g.fillRect(x - s / 2, y - s * 0.6, s, s * 0.2);
  text(g, '🎀', x, y - s - 6, s * 0.5, { stroke: null, shadow: false });
}

export default {
  id: 'cups',
  name: 'El gorro trilero',
  emoji: '🎅',
  color: '#c0392b',
  desc: 'El regalo se esconde bajo un gorro de Papá Noel y los gorros se mezclan. Sigue el bueno con la vista y elige en el móvil dónde está.',
  controls: 'custom',
  snow: false,

  create(api) {
    const ROUNDS = scaled(ROUNDS_BASE, 2);
    let n = 3, hats = [], gift = 0, swaps = [], swapDur = 0.5;
    const slotX = (i, w) => w / 2 + (i - (n - 1) / 2) * Math.min(260, w / (n + 0.6));
    return quickRounds(api, {
      rounds: ROUNDS,
      icon: '🎅',
      make(round) {
        n = round >= 4 ? 4 : 3;
        hats = Array.from({ length: n }, (_, i) => ({ slot: i }));
        gift = Math.floor(Math.random() * n);
        swapDur = Math.max(0.2, 0.55 - round * 0.05);
        const count = 4 + round;
        swaps = [];
        for (let k = 0; k < count; k++) {
          const a = Math.floor(Math.random() * n);
          let b = Math.floor(Math.random() * (n - 1)); if (b >= a) b++;
          swaps.push([a, b]);
        }
        // the answer is computed by playing the swaps (by slot) on a copy
        let where = gift;
        for (const [a, b] of swaps) where = where === a ? b : where === b ? a : where;
        return {
          answer: where,
          ask: '¿Dónde está el regalo?',
          pads: Array.from({ length: n }, (_, i) => ({ label: String(i + 1), icon: '🎅', color: PAD_COLORS[i] })),
          show: LIFT + DROP + count * swapDur + 0.4,
          time: 6,
          shuffleFrom: LIFT + DROP,
        };
      },
      update(dt, st) {
        // a click on every new swap
        if (st.phase !== 'show') return;
        const k = Math.floor((st.t - st.cur.shuffleFrom) / swapDur);
        if (k >= 0 && k < swaps.length && k !== st.lastSwap) { st.lastSwap = k; sfx.step(); }
        if (st.t < 0.05) st.lastSwap = -1;
      },
      draw(g, w, h, st) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#174a3a'); bg.addColorStop(1, '#0d2a22');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // table
        const tableY = h * 0.56;
        g.fillStyle = '#8a3b2a'; g.fillRect(0, tableY, w, h * 0.32);
        g.fillStyle = '#a84a35'; g.fillRect(0, tableY, w, 14);
        g.fillStyle = INK; g.fillRect(0, tableY + 14, w, 4);
        const s = Math.min(110, w / (n + 1) * 0.42);
        const c = st.cur;
        // current position of each slot's content
        const pos = Array.from({ length: n }, (_, i) => ({ x: slotX(i, w), y: 0 }));
        let lift = 0;
        if (st.phase === 'show') {
          if (st.t < LIFT) lift = Math.min(1, st.t / 0.25);
          else if (st.t < LIFT + DROP) lift = 1 - (st.t - LIFT) / DROP;
          const k = (st.t - c.shuffleFrom) / swapDur;
          // which hat is in each slot after the swaps done so far
          const order = Array.from({ length: n }, (_, i) => i);
          const done = Math.max(0, Math.min(swaps.length, Math.floor(k)));
          for (let i = 0; i < done; i++) { const [a, b] = swaps[i]; [order[a], order[b]] = [order[b], order[a]]; }
          for (let i = 0; i < n; i++) pos[order[i]] = { x: slotX(i, w), y: 0 };
          if (k >= 0 && done < swaps.length) {
            const [a, b] = swaps[done];
            const f = k - done, e = f * f * (3 - 2 * f);
            const xa = slotX(a, w), xb = slotX(b, w);
            pos[order[a]] = { x: xa + (xb - xa) * e, y: -Math.sin(e * Math.PI) * s * 0.5 };
            pos[order[b]] = { x: xb + (xa - xb) * e, y: Math.sin(e * Math.PI) * s * 0.3 };
          }
        } else if (st.phase === 'reveal') lift = Math.min(1, st.t / 0.3);
        // slots: numbers on the table
        for (let i = 0; i < n; i++) {
          g.fillStyle = PAD_COLORS[i];
          g.beginPath(); g.ellipse(slotX(i, w), tableY + 40, s * 0.55, 18, 0, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          text(g, String(i + 1), slotX(i, w), tableY + 40, 26);
        }
        // hat i started at slot i; the gift travels with hat `gift`
        const giftAt = st.phase === 'reveal' ? { x: slotX(c.answer, w), y: 0 } : pos[gift];
        const show = lift > 0 && (st.phase === 'reveal' || st.t < LIFT + DROP);
        if (show) present(g, giftAt.x, tableY + 6, s * 0.7);
        for (let i = 0; i < n; i++) {
          let p = pos[i];
          if (st.phase !== 'show') {
            // after the shuffle hats rest in their final slots
            p = { x: slotX(finalSlot(i), w), y: 0 };
          }
          hat(g, p.x, tableY + 10 + p.y - lift * s * 1.1, s);
        }
        if (st.phase === 'show') text(g, st.t < c.shuffleFrom ? '🎁 ¡Mira dónde está el regalo!' : '🔀 ¡Síguelo con la vista!', w / 2, 110, 36, { fill: '#ffd34d', maxW: w - 60 });
        if (st.phase === 'pick') text(g, '📱 ¿Bajo qué gorro está?', w / 2, 110, 36, { fill: '#fff' });
        if (st.phase === 'reveal') text(g, `¡Estaba en el ${c.answer + 1}!`, w / 2, 110, 36, { fill: '#7dff9a' });
        function finalSlot(hatIndex) {
          let where = hatIndex;
          for (const [a, b] of swaps) where = where === a ? b : where === b ? a : where;
          return where;
        }
      },
    });
  },
};
