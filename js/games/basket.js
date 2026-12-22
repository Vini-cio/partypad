// Canasta navideña: everyone shoots at their own hoop. The power bar goes up and down: tap when it
// is in the green zone. The hoop starts to move after a while. Most points wins.
import { text, roundRect, panel, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const DURATION_BASE = 45;
const FLIGHT = 0.8;

export default {
  id: 'basket',
  name: 'Canasta navideña',
  emoji: '🏀',
  color: '#ff7f27',
  cat: 'accion',
  desc: 'La barra de fuerza sube y baja: toca cuando esté en la zona verde para encestar. ¡En el centro es un triple! La canasta acaba moviéndose.',
  controls: 'tap',
  tapLabel: '🏀 ¡TIRA!',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = api.players.map((p, i) => ({ p, score: 0, made: 0, phase: Math.random() * 6, shot: null, hoop: 0.5, hoopV: 0, streak: 0, msg: '', msgT: 0, seed: p.seed }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, lay = [];
    const power = s => 0.5 - 0.5 * Math.cos(s.phase);
    const need = s => 0.3 + s.hoop * 0.55; // farther hoop needs more power
    const tol = () => Math.max(0.05, 0.1 - t * 0.0012);

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.made} 🏀` })));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || msg.k !== 'tap' || s.shot) return;
        const p = power(s), diff = Math.abs(p - need(s));
        const kind = diff < 0.025 ? 'swish' : diff < tol() ? 'in' : diff < tol() * 1.8 ? 'rim' : 'miss';
        s.shot = { t: 0, p, kind, hoopAt: s.hoop };
        sfx.throw();
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        for (const [i, s] of ps.entries()) {
          s.phase += dt * (Math.PI * 2 / Math.max(0.8, 1.5 - t * 0.012));
          s.msgT -= dt;
          // the hoop wanders after 15 s
          if (t > 15) {
            if (Math.random() < dt * 0.7) s.hoopV = (Math.random() - 0.5) * (0.4 + t * 0.012);
            s.hoop = Math.max(0, Math.min(1, s.hoop + s.hoopV * dt));
            if (s.hoop <= 0 || s.hoop >= 1) s.hoopV *= -1;
          }
          if (s.shot) {
            s.shot.t += dt / FLIGHT;
            if (s.shot.t >= 1) {
              const k = s.shot.kind;
              const L = lay[i];
              if (k === 'swish' || k === 'in') {
                const pts = k === 'swish' ? 3 : 2;
                s.streak++;
                const bonus = s.streak >= 3 ? 1 : 0;
                s.score += pts + bonus; s.made++;
                s.msg = k === 'swish' ? '¡TRIPLE!' : bonus ? '¡En racha! +1' : '¡Canasta!'; s.msgT = 0.9;
                if (k === 'swish') sfx.bigCoin(); else sfx.coin();
                if (L) fx.burst(L.hx, L.hy, { n: 14, colors: ['#ffd34d', '#fff', s.p.color], speed: 260, size: 8, life: 0.6 });
                api.sendTo(s.p.id, { t: 'vibrate', ms: 50 });
              } else {
                s.streak = 0;
                s.msg = k === 'rim' ? '¡Al aro!' : '¡Fallo!'; s.msgT = 0.9;
                sfx.wrong();
              }
              s.shot = null;
            }
          }
        }
      },
      draw(g, w, h) {
        arenaBackdrop(g, w, h, { x: 12, y: 84, w: w - 24, h: h - 96 }, { indoor: true, wall: '#2f4f7a' });
        const n = Math.max(1, ps.length);
        const cols = n <= 2 ? n : n <= 4 ? 2 : 4;
        const rows = Math.ceil(n / cols);
        const top = 84, pad = 12;
        const pw = (w - pad * (cols + 1)) / cols, ph = (h - top - pad * (rows + 1)) / rows;
        lay = [];
        ps.forEach((s, i) => {
          const x = pad + (i % cols) * (pw + pad), y = top + pad + Math.floor(i / cols) * (ph + pad);
          panel(g, x, y, pw, ph, 18, '#d9a066', 5);
          g.save();
          g.beginPath(); g.rect(x + 3, y + 3, pw - 6, ph - 6); g.clip();
          // wooden floor lines and court
          g.strokeStyle = shade('#d9a066', -0.1); g.lineWidth = 2;
          for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(x, y + ph * k / 8); g.lineTo(x + pw, y + ph * k / 8); g.stroke(); }
          const floor = y + ph - 16;
          const px = x + pw * 0.16;
          const hx = x + pw * (0.5 + s.hoop * 0.38), hy = y + ph * 0.32;
          lay[i] = { hx, hy };
          // hoop: board + ring
          g.fillStyle = '#fff'; g.fillRect(hx + 22, hy - 50, 10, 70); g.lineWidth = 3; g.strokeStyle = INK; g.strokeRect(hx + 22, hy - 50, 10, 70);
          g.fillStyle = INK; g.fillRect(hx + 30, hy, 4, floor - hy);
          g.strokeStyle = '#e8283b'; g.lineWidth = 6; g.beginPath(); g.ellipse(hx, hy, 24, 7, 0, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2;
          for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(hx + k * 10, hy + 4); g.lineTo(hx + k * 6, hy + 30); g.stroke(); }
          drawBuddy(g, px, floor, Math.min(30, ph * 0.12), s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, mood: s.msgT > 0 ? (s.msg.startsWith('¡F') || s.msg.startsWith('¡Al') ? 'sad' : 'win') : 'focus', lift: s.shot && s.shot.t < 0.2 ? 14 : 0 });
          // ball
          if (s.shot) {
            const k = s.shot.t;
            // where it lands depends on the power: aim error shifts it short or long
            const err = (s.shot.p - need(s)) * pw * 0.9;
            const ex = (s.shot.kind === 'swish' || s.shot.kind === 'in') ? hx : hx + err + (s.shot.kind === 'rim' ? Math.sign(err) * 4 : 0);
            const sx0 = px + 20, sy0 = floor - 60;
            const bx = sx0 + (ex - sx0) * k, by = sy0 + (hy - sy0) * k - Math.sin(k * Math.PI) * ph * 0.35;
            g.fillStyle = '#ff7f27'; g.beginPath(); g.arc(bx, by, 11, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          } else {
            g.fillStyle = '#ff7f27'; g.beginPath(); g.arc(px + 22, floor - 62, 11, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          }
          // power meter
          const mx = x + 12, my = y + 16, mh = ph - 40, mw = 18;
          roundRect(g, mx, my, mw, mh, 8); g.fillStyle = '#fff'; g.fill();
          const c = need(s), tl = tol();
          g.fillStyle = '#7ee08a'; g.fillRect(mx, my + mh * (1 - c - tl), mw, mh * tl * 2);
          g.fillStyle = '#2ecc71'; g.fillRect(mx, my + mh * (1 - c - 0.025), mw, mh * 0.05);
          g.lineWidth = 3; g.strokeStyle = INK; roundRect(g, mx, my, mw, mh, 8); g.stroke();
          const p = s.shot ? s.shot.p : power(s);
          g.fillStyle = INK; g.fillRect(mx - 5, my + mh * (1 - p) - 3, mw + 10, 6);
          text(g, `${s.p.name} · ${s.score}`, x + pw / 2, y + 22, Math.min(22, ph * 0.1), { fill: s.p.color });
          if (s.msgT > 0) text(g, s.msg, hx, hy - 70, Math.min(26, ph * 0.12), { fill: s.msg.startsWith('¡F') || s.msg.startsWith('¡Al') ? '#ff5a5f' : '#ffd34d' });
          g.restore();
        });
        fx.draw(g);
        scoreStrip(g, ps, '🏀', s => s.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
