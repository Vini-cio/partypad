// Cuenta luces: some lights on the tree flash for a moment. How many were there? From round 5 they
// come in two colours and you only count one of them.
import { text, star, INK } from './gfx.js';
import { quickRounds } from './quick.js';
import { scaled } from './kit.js';

const ROUNDS_BASE = 10;
const PAD_COLORS = ['#e8283b', '#3fa7ff', '#ffcc00', '#2ecc71'];
const BULB = [{ c: '#ff3b3b', name: 'ROJAS' }, { c: '#4fc3ff', name: 'AZULES' }, { c: '#ffd34d', name: 'AMARILLAS' }];

// Fixed spots on the tree in a 0..1 box (x from the middle, y from the top).
// The tree has three tiers; each spot row stays inside the widest tier at its height.
const TIERS = [0, 1, 2].map(k => ({ y0: 0.04 + k * 0.26, y1: 0.42 + k * 0.26, half: 0.22 + k * 0.14 }));
const widthAt = y => Math.max(0, ...TIERS.filter(t => y >= t.y0 && y <= t.y1).map(t => t.half * (y - t.y0) / (t.y1 - t.y0)));
const SPOTS = [];
for (let row = 0; row < 7; row++) {
  const y = 0.16 + row * 0.12;
  const half = widthAt(y) * 0.78;
  const count = 2 + row;
  for (let i = 0; i < count; i++) SPOTS.push({ x: -half + (2 * half * (i + 0.5)) / count + (row % 2 ? 0.02 : -0.02), y });
}

export default {
  id: 'lights',
  name: 'Cuenta luces',
  emoji: '💡',
  color: '#1fa463',
  desc: 'Las luces del árbol se encienden un instante. ¿Cuántas había? Más adelante salen de dos colores y solo cuenta uno.',
  controls: 'custom',
  snow: false,

  create(api) {
    const ROUNDS = scaled(ROUNDS_BASE, 2);
    return quickRounds(api, {
      rounds: ROUNDS,
      icon: '💡',
      make(round) {
        const total = Math.min(SPOTS.length, 4 + round + Math.floor(Math.random() * 3));
        const spots = [...SPOTS.keys()].sort(() => Math.random() - 0.5).slice(0, total);
        const two = round >= 4;
        const main = Math.floor(Math.random() * BULB.length);
        const other = (main + 1 + Math.floor(Math.random() * 2)) % BULB.length;
        const count = two ? Math.max(2, Math.round(total * (0.4 + Math.random() * 0.3))) : total;
        const lit = spots.map((s, i) => ({ s, c: i < count ? main : other }));
        // four choices around the right one, all different and above zero
        const opts = new Set([count]);
        const deltas = [-2, -1, 1, 2, 3].sort(() => Math.random() - 0.5);
        for (const d of deltas) { if (opts.size >= 4) break; if (count + d > 0) opts.add(count + d); }
        const nums = [...opts].sort((a, b) => a - b);
        return {
          lit, two, main, flash: Math.max(0.45, 1.3 - round * 0.09),
          answer: nums.indexOf(count),
          ask: two ? `¿Cuántas ${BULB[main].name}?` : '¿Cuántas luces?',
          pads: nums.map((v, i) => ({ label: String(v), icon: '💡', color: PAD_COLORS[i] })),
          show: 1.4 + Math.max(0.45, 1.3 - round * 0.09) + 0.3,
          time: 6,
        };
      },
      draw(g, w, h, st) {
        g.fillStyle = '#0c1630'; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.5)';
        for (let i = 0; i < 40; i++) g.fillRect((i * 263) % w, (i * 151) % (h * 0.7), 2, 2);
        const c = st.cur;
        const top = 120, bottom = h * 0.88 - 120;
        const th = bottom - top, tw = th * 0.9;
        const cx = w / 2;
        // tree
        g.fillStyle = '#6b3f23'; g.fillRect(cx - th * 0.05, bottom - th * 0.06, th * 0.1, th * 0.08);
        g.lineJoin = 'round';
        for (const tier of TIERS) {
          const k = TIERS.indexOf(tier);
          const y0 = top + th * tier.y0, y1 = top + th * tier.y1;
          const half = tw * tier.half;
          g.beginPath(); g.moveTo(cx, y0); g.lineTo(cx + half, y1); g.lineTo(cx - half, y1); g.closePath();
          g.fillStyle = k % 2 ? '#1a8a4a' : '#1fa463'; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        }
        star(g, cx, top + th * 0.03, th * 0.06, '#ffd34d', st.total);
        const on = st.phase === 'show' && st.t >= 1.4 && st.t < 1.4 + c.flash;
        const reveal = st.phase === 'reveal';
        // dark bulbs everywhere, so you cannot count the empty ones
        for (const sp of SPOTS) {
          g.fillStyle = '#26323f';
          g.beginPath(); g.arc(cx + sp.x * tw, top + sp.y * th, th * 0.018, 0, Math.PI * 2); g.fill();
        }
        if (on || reveal) for (const l of c.lit) {
          const sp = SPOTS[l.s];
          const x = cx + sp.x * tw, y = top + sp.y * th, r = th * 0.026;
          const dim = reveal && c.two && l.c !== c.main;
          g.globalAlpha = dim ? 0.25 : 1;
          g.fillStyle = BULB[l.c].c + '55';
          g.beginPath(); g.arc(x, y, r * 2.2, 0, Math.PI * 2); g.fill();
          g.fillStyle = BULB[l.c].c;
          g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          g.globalAlpha = 1;
        }
        let msg = '';
        if (st.phase === 'show') msg = st.t < 1.4 ? (c.two ? `👀 Cuenta solo las ${BULB[c.main].name}` : '👀 ¡Cuenta las luces!') : '';
        else if (st.phase === 'pick') msg = c.two ? `📱 ¿Cuántas ${BULB[c.main].name}?` : '📱 ¿Cuántas había?';
        else msg = `¡Eran ${c.pads[c.answer].label}!`;
        if (msg) text(g, msg, cx, 100, 34, { fill: c.two && st.phase !== 'reveal' ? BULB[c.main].c : st.phase === 'reveal' ? '#7dff9a' : '#ffd34d', maxW: w - 60 });
        if (st.phase === 'show' && st.t < 1.4) text(g, String(Math.ceil(1.4 - st.t)), cx, top + th * 0.5, 80, { fill: '#fff' });
      },
    });
  },
};
