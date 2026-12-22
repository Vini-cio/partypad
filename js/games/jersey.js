// Jersey gemelo: the TV shows a Christmas jumper and four look-alikes. Only one is identical:
// press its colour on the phone before anyone else. From round 6 the model hides after a moment.
import { text, panel, roundRect, INK, shade } from './gfx.js';
import { quickRounds } from './quick.js';
import { scaled } from './kit.js';

const BODY = ['#e8283b', '#1fa463', '#3fa7ff', '#b46bff', '#ff8c42', '#f2f2f2'];
const STRIPE = ['#ffffff', '#ffd34d', '#1d1d2b', '#ff6fb5', '#2ecc71'];
const ICON = ['❄️', '🦌', '🎄', '⭐', '🔔', '⛄', '🍪'];
const SLOTS = [
  { color: '#e8283b', label: 'A' }, { color: '#3fa7ff', label: 'B' },
  { color: '#ffcc00', label: 'C' }, { color: '#2ecc71', label: 'D' },
];
const ROUNDS_BASE = 10;
const pickOne = a => a[Math.floor(Math.random() * a.length)];

function jumper(g, x, y, s, j) {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.lineJoin = 'round';
  // sleeves and body
  g.beginPath();
  g.moveTo(-30, -48); g.lineTo(-62, -36); g.lineTo(-80, 18); g.lineTo(-58, 26); g.lineTo(-44, -6);
  g.lineTo(-42, 52); g.lineTo(42, 52); g.lineTo(44, -6); g.lineTo(58, 26); g.lineTo(80, 18); g.lineTo(62, -36); g.lineTo(30, -48);
  g.quadraticCurveTo(0, -30, -30, -48);
  g.closePath();
  g.fillStyle = j.body; g.fill();
  g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
  // stripe band with zig-zag
  g.save(); g.clip();
  g.fillStyle = j.stripe; g.fillRect(-90, 14, 180, 18);
  g.fillStyle = shade(j.body, -0.25);
  for (let i = -4; i < 5; i++) { g.beginPath(); g.moveTo(i * 20, 14); g.lineTo(i * 20 + 10, 23); g.lineTo(i * 20 + 20, 14); g.fill(); }
  // cuffs and hem
  g.fillStyle = j.stripe; g.fillRect(-90, 44, 180, 10);
  g.restore();
  // dots: one, two or three
  g.fillStyle = j.stripe;
  for (let i = 0; i < j.dots; i++) { g.beginPath(); g.arc((i - (j.dots - 1) / 2) * 19, 38, 6.5, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.stroke(); }
  text(g, j.icon, 0, -10, 34, { stroke: null, shadow: false });
  g.restore();
}

export default {
  id: 'jersey',
  name: 'Jersey gemelo',
  emoji: '🧶',
  color: '#e8283b',
  cat: 'accion',
  desc: 'Arriba está el jersey modelo y abajo cuatro casi iguales. Solo uno es idéntico: pulsa su color antes que nadie.',
  controls: 'custom',
  snow: false,

  create(api) {
    const ROUNDS = scaled(ROUNDS_BASE, 2);
    return quickRounds(api, {
      rounds: ROUNDS,
      icon: '🧶',
      make(round) {
        const model = { body: pickOne(BODY), stripe: pickOne(STRIPE), icon: pickOne(ICON), dots: 1 + Math.floor(Math.random() * 3) };
        if (model.stripe === model.body) model.stripe = INK;
        // three different look-alikes, each changes one detail
        const keys = ['body', 'stripe', 'icon', 'dots'];
        const fakes = [];
        const seen = new Set();
        const key = j => `${j.body}${j.stripe}${j.icon}${j.dots}`;
        seen.add(key(model));
        let guard = 0;
        while (fakes.length < 3 && guard++ < 200) {
          const k = keys[Math.floor(Math.random() * keys.length)];
          const f = { ...model };
          if (k === 'body') f.body = pickOne(BODY.filter(c => c !== model.body && c !== model.stripe));
          if (k === 'stripe') f.stripe = pickOne(STRIPE.filter(c => c !== model.stripe && c !== model.body));
          if (k === 'icon') f.icon = pickOne(ICON.filter(c => c !== model.icon));
          if (k === 'dots') f.dots = 1 + ((model.dots + (Math.random() < 0.5 ? 0 : 1)) % 3);
          if (seen.has(key(f))) continue;
          seen.add(key(f));
          fakes.push(f);
        }
        const answer = Math.floor(Math.random() * 4);
        const options = [...fakes];
        options.splice(answer, 0, model);
        return {
          answer, model, options,
          hide: round >= 5 ? Math.max(1.2, 3 - (round - 5) * 0.4) : 99,
          ask: '¿Cuál es idéntico?',
          pads: SLOTS.map(sl => ({ label: sl.label, icon: '🧶', color: sl.color })),
          show: 1.2,
          time: Math.max(4, 8 - round * 0.4),
        };
      },
      draw(g, w, h, st) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#5b1a2a'); bg.addColorStop(1, '#2a1030');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.06)';
        for (let i = 0; i < 14; i++) for (let k = 0; k < 8; k++) if ((i + k) % 2) g.fillRect(i * w / 14, k * h / 8, w / 14, h / 8);
        const c = st.cur;
        const top = 84, area = h * 0.88 - 130 - top;
        const big = Math.min(150, area * 0.42);
        // the model, on a hanger
        const modelOn = st.phase === 'show' || st.t < c.hide || st.phase === 'reveal';
        panel(g, w / 2 - big * 0.95, top, big * 1.9, big * 1.25, 24, '#fff3d6', 5);
        text(g, 'MODELO', w / 2, top + 18, 18, { fill: '#c0392b', stroke: null, shadow: false });
        if (modelOn) jumper(g, w / 2, top + big * 0.7, big, c.model);
        else text(g, '❓', w / 2, top + big * 0.68, big * 0.5, { stroke: null });
        if (st.phase === 'show') { text(g, '👀 ¡Fíjate bien!', w / 2, top + big * 1.25 + 40, 34, { fill: '#ffd34d' }); return; }
        const small = Math.min(130, (w - 100) / 4 * 0.62, area * 0.36);
        const gap = Math.min(w / 4.4, small * 1.75);
        const y = top + big * 1.25 + 18 + small * 0.75;
        c.options.forEach((j, i) => {
          const x = w / 2 + (i - 1.5) * gap;
          const reveal = st.phase === 'reveal';
          const right = i === c.answer;
          g.globalAlpha = reveal && !right ? 0.35 : 1;
          roundRect(g, x - small * 0.8, y - small * 0.7, small * 1.6, small * 1.4, 20);
          g.fillStyle = reveal && right ? '#fff7b0' : 'rgba(255,255,255,.92)'; g.fill();
          g.lineWidth = reveal && right ? 10 : 7; g.strokeStyle = SLOTS[i].color; g.stroke();
          jumper(g, x, y, small * 0.95, j);
          text(g, SLOTS[i].label, x - small * 0.62, y - small * 0.52, 26, { fill: SLOTS[i].color });
          g.globalAlpha = 1;
          if (reveal && right) text(g, '✅', x + small * 0.6, y - small * 0.55, 34, { stroke: null });
        });
      },
    });
  },
};
