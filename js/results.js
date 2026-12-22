// Results scene on the TV: podium with the top three, confetti and the running scoreboard.
import { text, panel, sunburst, ease, clamp01, INK } from './games/gfx.js';
import { drawBuddy } from './games/buddy.js';
import { FX } from './games/fx.js';

const BLOCKS = [
  { fill: '#ffd34d', h: 0.3, delay: 0.75 }, // 1st
  { fill: '#dfe6f0', h: 0.21, delay: 0.45 }, // 2nd
  { fill: '#f0a560', h: 0.16, delay: 0.2 }, // 3rd
];

export function createResults({ def, results, players, team = null }) {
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
      if (team) teamBanner(g, w / 2, 140, team, t, false);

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

// Final podium of the night: the overall top three, fireworks, the rest of the field and the awards.
// ranks: [{ p, rank }] best first (p is the host's player); awards: [{ icon, title, who: [p], detail }].
// Team mode: who took this round (or the whole night) and the trophy count.
function teamBanner(g, x, y, team, t, final) {
  const k = ease.outBack(clamp01((t - 0.5) / 0.4));
  if (k <= 0) return;
  const [a, b] = team.names;
  const score = `🏆 ${a.icon} ${team.wins[0]} – ${team.wins[1]} ${b.icon}`;
  const head = team.winner < 0 ? (final ? '🤝 ¡Empate entre equipos!' : '🤝 Ronda empatada') : final ? `¡Ganan los ${team.names[team.winner].name}!` : `${team.names[team.winner].icon} Ronda para los ${team.names[team.winner].name}`;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  panel(g, -250, -30, 500, 60, 22, team.winner < 0 ? '#fff' : team.names[team.winner].color, 6);
  text(g, head, 0, -6, 24, { fill: team.winner < 0 ? INK : '#fff', stroke: null, maxW: 470 });
  text(g, score, 0, 18, 17, { fill: team.winner < 0 ? '#7a7a90' : '#fff', stroke: null, weight: 600 });
  g.restore();
}

export function createFinal({ ranks, awards, games, team = null }) {
  const fx = new FX();
  const snap = p => ({ name: p.name, color: p.color, style: p.style, seed: p.seed, score: p.score, img: p.img });
  const list = ranks.map(r => ({ rank: r.rank, p: snap(r.p) }));
  const prize = awards.map(a => ({ ...a, names: a.who.map(p => p.name) }));
  let t = 0, nextBoom = 1.2, confetti = false;
  return {
    update(dt) { t += dt; fx.update(dt); },
    draw(g, w, h) {
      // night sky with rays
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#1a1145'); sky.addColorStop(1, '#4a2a7a');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      const wide = w > 900;
      const pw = wide ? w * 0.6 : w;
      sunburst(g, pw / 2, h * 0.62, Math.hypot(w, h), 24, 'rgba(255,211,77,.10)', 'rgba(255,211,77,0)', t * 0.15);
      // fireworks
      if (t > nextBoom) {
        nextBoom = t + 0.5 + Math.random() * 0.7;
        const x = w * (0.1 + Math.random() * 0.8), y = h * (0.12 + Math.random() * 0.3);
        const c = ['#ff5a5f', '#ffd34d', '#3fa7ff', '#2ecc71', '#b46bff', '#ff6fb5'][Math.floor(Math.random() * 6)];
        fx.burst(x, y, { n: 46, colors: [c, '#fff'], speed: 380, size: 7, life: 1.2, gravity: 140, drag: 1.2 });
      }
      if (!confetti && t > 0.8) { confetti = true; fx.confetti(w, 200); }
      // title
      const tk = ease.outBack(clamp01(t / 0.5));
      g.save();
      g.translate(w / 2, 64);
      g.scale(tk, tk);
      panel(g, -300, -44, 600, 88, 30, '#fff', 7);
      text(g, '🏆 ¡Gran final de la noche!', 0, -8, 38, { fill: INK, stroke: null });
      text(g, `${games} juego${games === 1 ? '' : 's'} · puntos totales`, 0, 26, 20, { fill: '#7a7a90', stroke: null, weight: 600 });
      if (team) { g.restore(); g.save(); teamBanner(g, w / 2, 140, team, t, true); }
      g.restore();
      // podium by overall place (ties share the block)
      const base = h * 0.9;
      const bw = Math.min(210, pw * 0.26);
      const r = Math.min(56, bw * 0.28);
      const byPlace = [0, 1, 2].map(i => list[i]);
      [[1, -1], [0, 0], [2, 1]].forEach(([idx, col]) => {
        const e = byPlace[idx];
        const b = BLOCKS[Math.min(2, (e?.rank || idx + 1) - 1)];
        const k = ease.outBack(clamp01((t - 0.4 - (2 - idx) * 0.35) / 0.5));
        const bh = h * BLOCKS[idx].h * 1.05 * k;
        const x = pw / 2 + col * bw * 1.08;
        if (bh > 1) {
          panel(g, x - bw / 2, base - bh, bw, bh, 16, e ? b.fill : 'rgba(255,255,255,.25)', 0);
          text(g, e ? `${e.rank}º` : '', x, base - bh * 0.62, Math.min(56, bh * 0.34), { fill: '#fff' });
          if (e) text(g, `${e.p.score} pts`, x, base - bh * 0.25, Math.min(26, bh * 0.2), { fill: INK, stroke: null });
        }
        if (!e || k < 0.6) return;
        const drop = 1 - ease.outCubic(clamp01((t - 1.4 - (2 - idx) * 0.35) / 0.4));
        const win = e.rank === 1;
        const jump = win ? Math.abs(Math.sin(t * 5)) * r * 0.9 : Math.abs(Math.sin(t * 3 + idx)) * r * 0.2;
        drawBuddy(g, x, base - bh, r, e.p.color, { t, seed: e.p.seed, style: e.p.style, img: e.p.img, lift: jump + drop * h * 0.6, mood: win ? 'win' : 'happy', crown: win, sq: win ? 1 + Math.sin(t * 10) * 0.05 : 1 });
        text(g, e.p.name, x, base - bh - r * 2.7 - (win ? r * 0.9 : 0), Math.min(30, bw * 0.17), { fill: e.p.color, maxW: bw + 30 });
      });
      list.slice(3).forEach((e, i) => {
        const x = pw / 2 + (i % 2 ? 1 : -1) * (bw * 1.75 + Math.floor(i / 2) * r * 2.2);
        drawBuddy(g, x, base, r * 0.65, e.p.color, { t, seed: e.p.seed, style: e.p.style, img: e.p.img, mood: 'happy' });
        text(g, `${e.rank}º ${e.p.name}`, x, base - r * 2, 17, { fill: e.p.color });
        text(g, `${e.p.score} pts`, x, base + 22, 15, { fill: '#fff' });
      });
      // awards
      if (wide && prize.length) {
        const sx = w * 0.63, sw = w * 0.34;
        const rowH = Math.min(92, (h - 250) / prize.length);
        const sh = 64 + rowH * prize.length;
        const sy = Math.max(130, (h - sh) / 2 + 40);
        const sk = ease.outBack(clamp01((t - 2) / 0.5));
        g.save();
        g.translate(sx + sw / 2, sy); g.scale(sk, sk); g.translate(-(sx + sw / 2), -sy);
        panel(g, sx, sy, sw, sh, 24, '#fff', 7);
        text(g, '🎖️ Premios de la noche', sx + sw / 2, sy + 34, 26, { fill: INK, stroke: null });
        prize.forEach((a, i) => {
          const y = sy + 64 + i * rowH;
          const show = clamp01((t - 2.4 - i * 0.5) / 0.4);
          if (!show) return;
          g.globalAlpha = show;
          if (i % 2 === 0) { g.fillStyle = '#f6f3ff'; g.fillRect(sx + 6, y, sw - 12, rowH); }
          text(g, a.icon, sx + 40, y + rowH / 2, Math.min(40, rowH * 0.5), { stroke: null });
          text(g, a.title, sx + 74, y + rowH * 0.32, Math.min(22, rowH * 0.26), { fill: INK, stroke: null, align: 'left', maxW: sw - 90 });
          text(g, a.names.join(', '), sx + 74, y + rowH * 0.6, Math.min(22, rowH * 0.26), { fill: '#b46bff', stroke: null, align: 'left', maxW: sw - 90 });
          text(g, a.detail, sx + 74, y + rowH * 0.84, Math.min(15, rowH * 0.18), { fill: '#8a8aa0', stroke: null, align: 'left', weight: 600, maxW: sw - 90 });
          g.globalAlpha = 1;
        });
        g.restore();
      }
      fx.draw(g);
    },
  };
}
