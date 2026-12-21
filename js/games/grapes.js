// Las 12 uvas: first the four "cuartos" (don't eat yet!), then twelve chimes.
// Tap exactly on each chime to eat a grape. The closer to the bell, the more points.
import { text, badge, panel, INK } from './gfx.js';
import { lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';

const QUARTERS = [1.6, 2.5, 3.4, 4.3];
const FIRST_BONG = 6.6;

export default {
  id: 'grapes',
  name: 'Las 12 uvas',
  emoji: '🍇',
  color: '#8e44ad',
  cat: 'accion',
  desc: 'Toca justo en cada campanada para comerte la uva. ¡Ojo con los cuartos, que no cuentan!',
  controls: 'tap',
  tapLabel: '🍇 ¡UVA!',

  create(api) {
    const bongs = [];
    let at = FIRST_BONG;
    for (let i = 0; i < 12; i++) { bongs.push(at); at += 1.5 + Math.random() * 0.9; }
    const endAt = bongs[11] + 2.5;
    const ps = api.players.map(p => ({ p, score: 0, eaten: Array(12).fill(null), last: '', lastT: -9, seed: p.seed, gone: false, choke: 0 }));
    const fx = new FX();
    let t = 0, qi = 0, bi = 0, ended = false, W = 1280, ringT = -9;

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps.filter(s => !s.gone)].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.eaten.filter(e => e !== null).length}/12 🍇 · ${s.score}` })));
    }
    function rate(d) {
      if (d < 0.14) return [100, '¡PERFECTA!', '#ffd34d'];
      if (d < 0.28) return [70, '¡Bien!', '#2ecc71'];
      if (d < 0.45) return [40, 'Justita', '#3fa7ff'];
      return null;
    }

    return {
      input(pid, msg) {
        if (msg.k !== 'tap' || ended) return;
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (t < FIRST_BONG - 0.5) {
          if (t > QUARTERS[0] - 0.3) {
            s.score = Math.max(0, s.score - 50);
            s.last = '¡Eran los cuartos!'; s.lastT = t;
            api.sendTo(pid, { t: 'toast', text: '🙈 ¡Eran los cuartos! -50', kind: 'no' });
            sfx.wrong();
          }
          return;
        }
        // the nearest chime this player has not eaten yet
        let best = -1, bd = 9;
        bongs.forEach((b, i) => { const d = Math.abs(t - b); if (s.eaten[i] === null && d < bd) { bd = d; best = i; } });
        const r = best >= 0 ? rate(bd) : null;
        if (!r) {
          s.score = Math.max(0, s.score - 20);
          s.choke = t;
          s.last = '¡Atragantado!'; s.lastT = t;
          api.sendTo(pid, { t: 'toast', text: '😵 ¡A destiempo! -20', kind: 'no' });
          return;
        }
        s.eaten[best] = r[0];
        s.score += r[0];
        s.last = r[1]; s.lastT = t;
        api.sendTo(pid, { t: 'vibrate', ms: 30 });
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!ps.some(s => !s.gone)) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (qi < 4 && t >= QUARTERS[qi]) { sfx.quarter(qi); qi++; }
        if (bi < 12 && t >= bongs[bi]) { sfx.bong(); ringT = t; bi++; fx.shake(4, 0.15); }
        if (t >= endAt) end();
      },
      draw(g, w, h) {
        W = w;
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#0d1530'); sky.addColorStop(1, '#2a2350');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const [ox, oy] = fx.offset();
        // clock tower
        const cx = w / 2 + ox, cy = h * 0.27 + oy, R = Math.min(120, h * 0.15);
        g.fillStyle = '#c7a57a'; g.fillRect(cx - R * 1.3, cy - R * 1.4, R * 2.6, h);
        g.lineWidth = 5; g.strokeStyle = INK; g.strokeRect(cx - R * 1.3, cy - R * 1.4, R * 2.6, h);
        g.fillStyle = '#9b7b55'; g.beginPath(); g.moveTo(cx - R * 1.5, cy - R * 1.4); g.lineTo(cx, cy - R * 2.3); g.lineTo(cx + R * 1.5, cy - R * 1.4); g.closePath(); g.fill(); g.stroke();
        const glow = Math.max(0, 1 - (t - ringT) / 0.6);
        if (glow > 0) { g.fillStyle = `rgba(255,230,140,${glow * 0.5})`; g.beginPath(); g.arc(cx, cy, R * (1.3 + glow * 0.3), 0, Math.PI * 2); g.fill(); }
        g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = INK;
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.beginPath(); g.arc(cx + Math.sin(a) * R * 0.84, cy - Math.cos(a) * R * 0.84, i % 3 ? 3 : 6, 0, Math.PI * 2); g.fill(); }
        // hands: minute goes to 12 during the countdown
        const minute = Math.min(1, t / FIRST_BONG);
        const ma = -Math.PI / 2 + (minute - 1) * 0.6;
        g.lineCap = 'round';
        g.lineWidth = 8; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - R * 0.5); g.stroke();
        g.lineWidth = 5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(ma) * R * 0.78, cy + Math.sin(ma) * R * 0.78); g.stroke();
        // message
        let msg, col = '#fff';
        if (t < QUARTERS[0]) msg = '¡Preparad las uvas! 🍇';
        else if (t < FIRST_BONG - 0.4) { msg = `🔔 Cuartos… ¡NO comáis! (${Math.min(4, qi)}/4)`; col = '#ff8f8f'; }
        else if (bi < 12 || t < bongs[11] + 0.6) { msg = `🍇 Campanada ${bi}/12`; col = '#ffd34d'; }
        else msg = '🎉 ¡FELIZ AÑO NUEVO! 🎉';
        text(g, msg, w / 2, cy + R + 50, 40, { fill: col, maxW: w - 40 });
        if (t > bongs[11] + 0.4 && Math.random() < 0.3) fx.burst(Math.random() * w, Math.random() * h * 0.4, { n: 14, colors: ['#ffd34d', '#ff5fa2', '#7fd3ff', '#fff'], speed: 300, size: 6, life: 0.9 });
        // grapes row per player
        const list = ps.filter(s => !s.gone);
        const rowH = Math.min(40, (h * 0.3) / Math.max(1, list.length));
        const top = cy + R + 86;
        const gw = Math.min(30, (w * 0.5) / 12);
        list.forEach((s, i) => {
          const y = top + i * rowH;
          const x0 = w / 2 - (12 * gw) / 2;
          panel(g, x0 - 190, y - rowH / 2 + 3, 12 * gw + 290, rowH - 6, 12, 'rgba(255,255,255,.92)', 2);
          text(g, s.p.name, x0 - 100, y + 1, Math.min(20, rowH * 0.5), { fill: s.p.color, maxW: 170 });
          for (let k = 0; k < 12; k++) {
            const e = s.eaten[k];
            g.beginPath(); g.arc(x0 + k * gw + gw / 2, y, gw * 0.36, 0, Math.PI * 2);
            g.fillStyle = e === null ? (k < bi ? '#ddd' : '#c9b6e4') : e >= 100 ? '#ffcc00' : e >= 70 ? '#2ecc71' : '#3fa7ff';
            if (e === null && k >= bi) g.globalAlpha = 0.5;
            g.fill(); g.globalAlpha = 1;
            g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
          }
          text(g, String(s.score), x0 + 12 * gw + 50, y + 1, Math.min(20, rowH * 0.5), { fill: INK, stroke: null });
          if (t - s.lastT < 0.8) text(g, s.last, x0 + 12 * gw + 95, y + 1, Math.min(18, rowH * 0.45), { fill: s.last.startsWith('¡P') ? '#b8860b' : s.last.startsWith('¡E') || s.last.startsWith('¡A') ? '#e8283b' : '#1fa463', stroke: null, align: 'left' });
        });
        fx.draw(g);
        badge(g, 24, 42, '🍇 Las 12 uvas', 22);
      },
    };
  },
};
