// Results scene on the TV: podium with the top three, confetti and the running scoreboard.
import { text, panel, sunburst, ease, clamp01, INK } from './games/gfx.js';
import { drawBuddy } from './games/buddy.js';
import { FX } from './games/fx.js';

const BLOCKS = [
  { fill: '#ffd34d', h: 0.3, delay: 0.75 }, // 1st
  { fill: '#dfe6f0', h: 0.21, delay: 0.45 }, // 2nd
  { fill: '#f0a560', h: 0.16, delay: 0.2 }, // 3rd
];

export function createResults({ def, results, players }) {
  const fx = new FX();
  const snap = p => ({ name: p.name, color: p.color, style: p.style, seed: p.seed, score: p.score, img: p.img });
  const entries = results.map(r => ({ ...r, p: snap(players.get(r.id)) }));
  const totals = [...players.values()]
    .map(p => ({ ...snap(p), gain: results.find(r => r.id === p.pid)?.pts || 0 }))
    .sort((a, b) => b.score - a.score);
  let t = 0;
  let confetti = false;

  return {
    update(dt) {
      t += dt;
      fx.update(dt);
    },

    draw(g, w, h) {
      if (!confetti && t > 0.8) {
        confetti = true;
        fx.confetti(w, 160);
      }
      const wide = w > 900;
      const pw = wide ? w * 0.62 : w;
      sunburst(g, pw / 2, h * 0.62, Math.hypot(w, h), 24, '#ffb347', '#ffa62b', t * 0.2);

      // title
      const tk = ease.outBack(clamp01(t / 0.4));
      g.save();
      g.translate(w / 2, 62);
      g.scale(tk, tk);
      panel(g, -260, -42, 520, 84, 28, '#fff', 7);
      text(g, '🏆 ¡Resultados!', 0, -8, 38, { fill: INK, stroke: null });
      text(g, `${def.emoji} ${def.name}`, 0, 24, 20, { fill: '#7a7a90', stroke: null, weight: 600 });
      g.restore();

      // podium: 2nd, 1st, 3rd
      const base = h * 0.9;
      const bw = Math.min(200, pw * 0.25);
      const r = Math.min(52, bw * 0.28);
      [[1, -1], [0, 0], [2, 1]].forEach(([idx, col]) => {
        const e = entries[idx];
        const b = BLOCKS[idx];
        const k = ease.outBack(clamp01((t - b.delay) / 0.5));
        const bh = h * b.h * k;
        const x = pw / 2 + col * bw * 1.08;
        if (bh > 1) {
          panel(g, x - bw / 2, base - bh, bw, bh, 16, e ? b.fill : 'rgba(255,255,255,.35)', 0);
          text(g, String(idx + 1), x, base - bh + bh * 0.3, Math.min(60, bh * 0.36), { fill: '#fff' });
        }
        if (!e || k < 0.6) return;
        const drop = 1 - ease.outCubic(clamp01((t - b.delay - 0.3) / 0.4));
        const jump = idx === 0 ? Math.abs(Math.sin(t * 5)) * r * 0.9 : Math.abs(Math.sin(t * 3 + idx)) * r * 0.15;
        drawBuddy(g, x, base - bh, r, e.p.color, {
          t, seed: e.p.seed, style: e.p.style, img: e.p.img, lift: jump + drop * h * 0.5, mood: idx === 0 ? 'win' : 'happy',
          crown: idx === 0, sq: idx === 0 ? 1 + Math.sin(t * 10) * 0.05 : 1,
        });
        text(g, e.p.name, x, base - bh - r * 2.7 - (idx === 0 ? r * 0.9 : 0), Math.min(30, bw * 0.17), { fill: e.p.color, maxW: bw + 30 });
        text(g, e.label, x, base - bh * 0.38, Math.min(18, bh * 0.16), { fill: INK, stroke: null, weight: 600, maxW: bw - 16 });
        text(g, `+${e.pts}`, x, base - bh * 0.15, Math.min(26, bh * 0.2), { fill: '#fff' });
      });
      // the rest of the field stands next to the podium
      entries.slice(3).forEach((e, i) => {
        const x = pw / 2 + (i % 2 ? 1 : -1) * (bw * 1.75 + Math.floor(i / 2) * r * 2.4);
        drawBuddy(g, x, base, r * 0.7, e.p.color, { t, seed: e.p.seed, style: e.p.style, img: e.p.img, mood: 'sad' });
        text(g, `${e.rank}º ${e.p.name}`, x, base - r * 2.1, 18, { fill: e.p.color });
      });

      // scoreboard
      if (wide) {
        const sx = w * 0.65, sw = w * 0.32;
        const rowH = Math.min(58, (h - 230) / Math.max(1, totals.length));
        const sh = 70 + rowH * totals.length;
        const sy = Math.max(130, (h - sh) / 2 + 40);
        const sk = ease.outBack(clamp01((t - 0.3) / 0.4));
        g.save();
        g.translate(sx + sw / 2, sy);
        g.scale(sk, sk);
        g.translate(-(sx + sw / 2), -sy);
        panel(g, sx, sy, sw, sh, 24, '#fff', 7);
        text(g, 'Marcador total', sx + sw / 2, sy + 34, 26, { fill: INK, stroke: null });
        const grow = ease.outCubic(clamp01((t - 1.4) / 0.8));
        totals.forEach((p, i) => {
          const y = sy + 70 + i * rowH + rowH / 2;
          if (i % 2 === 0) {
            g.fillStyle = '#f3f1fa';
            g.fillRect(sx + 6, y - rowH / 2, sw - 12, rowH);
          }
          text(g, `${i + 1}`, sx + 26, y, 20, { fill: '#9a9ab0', stroke: null });
          drawBuddy(g, sx + 62, y + rowH * 0.32, Math.min(17, rowH * 0.3), p.color, { t, seed: p.seed, style: p.style, img: p.img, shadow: false });
          text(g, p.name, sx + 92, y, Math.min(24, rowH * 0.42), { fill: INK, stroke: null, align: 'left', maxW: sw - 200 });
          const shown = Math.round(p.score - p.gain + p.gain * grow);
          text(g, String(shown), sx + sw - 24, y, Math.min(28, rowH * 0.5), { fill: INK, stroke: null, align: 'right' });
          if (p.gain && grow < 1) text(g, `+${p.gain}`, sx + sw - 78, y - 6 - grow * 10, 20, { fill: '#2ecc71', align: 'right' });
        });
        g.restore();
      }

      fx.draw(g);
    },
  };
}
