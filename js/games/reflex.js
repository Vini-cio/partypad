import { text, badge, panel, sunburst, ease, clamp01, INK } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { scaled } from './kit.js';

const ROUNDS_BASE = 5;
// Fake-outs that start like "¡TOCA!": tapping on them counts as too early.
const FAKES = ['¡TOMATE!', '¡TORTUGA!', '¡TOSTADA!', '¡TOBOGÁN!', '¡TOPO!'];

export default {
  id: 'reflex',
  name: 'Reflejos',
  emoji: '⚡',
  color: '#ff5a5f',
  desc: 'Cuando la tele diga ¡TOCA! en verde, toca. ¡Cuidado con las trampas!',
  controls: 'tap',
  tapLabel: '¡YA!',

  create(api) {
    const ROUNDS = scaled(ROUNDS_BASE, 2);
    const st = api.players.map(p => ({ p, wins: 0, times: [], foul: false, rt: null, lift: 0, vl: 0, sq: 1, seed: p.seed }));
    const fx = new FX();
    const winners = []; // colour of each round's winner (or null)
    let round = 0;
    let phase = 'wait'; // wait → go → show
    let t = 0, goAt = 0, showT = 0, phaseT = 0, total = 0;
    let fakeAt = -1, fakeWord = '', fakePlayed = false;
    let winner = null;
    let ended = false;
    let lay = null;

    function newRound() {
      round++;
      phase = 'wait';
      t = 0; phaseT = 0;
      goAt = 2 + Math.random() * 3;
      fakeAt = goAt > 2.8 && Math.random() < 0.6 ? 0.8 + Math.random() * (goAt - 2) : -1;
      fakeWord = FAKES[(Math.random() * FAKES.length) | 0];
      fakePlayed = false;
      winner = null;
      for (const s of st) { s.foul = false; s.rt = null; }
    }

    function toShow() {
      phase = 'show'; showT = 0; phaseT = 0;
      if (winner) {
        winners.push(winner.p.color);
        sfx.bigCoin();
        const i = st.indexOf(winner);
        if (lay) fx.sparkle(lay.xs[i], lay.floor - 80, winner.p.color, 18);
      } else {
        winners.push(null);
      }
    }

    function end() {
      if (ended) return;
      ended = true;
      const avg = s => (s.times.length ? s.times.reduce((a, b) => a + b, 0) / s.times.length : Infinity);
      const ranked = [...st].sort((a, b) => b.wins - a.wins || avg(a) - avg(b));
      api.finish(ranked.map(s => ({
        id: s.p.id,
        label: `${s.wins} ronda${s.wins === 1 ? '' : 's'}` + (s.times.length ? ` · ${Math.round(avg(s) * 1000)} ms` : ''),
      })));
    }

    const inFake = () => phase === 'wait' && fakeAt > 0 && t >= fakeAt && t < fakeAt + 0.7;

    newRound();

    return {
      input(pid, msg) {
        if (msg.k !== 'tap') return;
        const i = st.findIndex(s => s.p.id === pid);
        const s = st[i];
        if (!s) return;
        if (phase === 'wait') {
          if (!s.foul) {
            s.foul = true;
            s.vl = 200;
            sfx.fail();
            api.sendTo(pid, { t: 'vibrate', ms: 250 });
            if (lay) fx.pop(lay.xs[i], lay.floor - lay.r * 3.2, '¡Uy!', { fill: '#ff8a80', size: 34 });
          }
        } else if (phase === 'go') {
          if (s.foul || s.rt !== null) return;
          s.rt = t - goAt;
          s.times.push(s.rt);
          s.vl = 420; s.sq = 1.25;
          sfx.step();
          if (lay) fx.pop(lay.xs[i], lay.floor - lay.r * 3.2, `${Math.round(s.rt * 1000)} ms`, { fill: s.p.color, size: 30 });
          if (!winner) { winner = s; s.wins++; api.sendTo(pid, { t: 'vibrate', ms: 80 }); }
          if (st.every(x => x.foul || x.rt !== null)) toShow();
        }
      },

      leave(pid) {
        const i = st.findIndex(s => s.p.id === pid);
        if (i >= 0) st.splice(i, 1);
      },

      update(dt) {
        t += dt; phaseT += dt; total += dt;
        fx.update(dt);
        for (const s of st) {
          s.vl -= 2000 * dt;
          s.lift += s.vl * dt;
          if (s.lift <= 0) { if (s.vl < -200) s.sq = 0.8; s.lift = 0; s.vl = 0; }
          s.sq += (1 - s.sq) * Math.min(1, dt * 12);
        }
        if (phase === 'wait') {
          if (inFake() && !fakePlayed) { fakePlayed = true; sfx.fake(); }
          if (t >= goAt) {
            if (st.every(s => s.foul)) toShow();
            else { phase = 'go'; phaseT = 0; sfx.go(); fx.flash('#fff', 0.2); fx.shake(8, 0.25); }
          }
        } else if (phase === 'go' && t - goAt > 2) {
          toShow();
        } else if (phase === 'show') {
          showT += dt;
          if (showT > 2.4) {
            if (round >= ROUNDS) end();
            else newRound();
          }
        }
      },

      draw(g, w, h) {
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        const fake = inFake();
        const [a, b, speed] = phase === 'go' ? ['#2ecc71', '#27b863', 1.6] : fake ? ['#ffd34d', '#ffc21a', 0.6] : phase === 'wait' ? ['#ff5a5f', '#f04a50', 0.15] : ['#7b6cff', '#6a5af0', 0.3];
        const cx = w / 2, cy = h * 0.36;
        sunburst(g, cx, cy, Math.hypot(w, h), 20, a, b, total * speed);

        // sign
        const sw = Math.min(w * 0.7, 760), sh = Math.min(h * 0.28, 210);
        let sScale = 1, sRot = 0, label = '', sub = '', fill = '#fff', textCol = INK;
        if (phase === 'wait' && !fake) {
          label = 'Espera…'; sub = 'No toques todavía';
          sRot = Math.sin(total * 2) * 0.02;
          sScale = 1 + Math.sin(total * 4) * 0.015;
        } else if (fake) {
          label = fakeWord; sub = '¡Eso no es TOCA!';
          sScale = ease.outBack(clamp01((t - fakeAt) / 0.25));
          fill = '#fff6d6';
        } else if (phase === 'go') {
          label = '¡TOCA!'; textCol = '#1f9d55';
          sScale = ease.outBack(clamp01(phaseT / 0.25)) * (1 + Math.sin(total * 18) * 0.03);
        } else if (winner) {
          label = `¡${winner.p.name}!`; sub = `${Math.round(winner.rt * 1000)} ms · gana la ronda`;
          textCol = winner.p.color;
          sScale = ease.outBack(clamp01(phaseT / 0.3));
        } else {
          label = 'Todos se adelantaron 🙈'; sub = 'Nadie gana esta ronda';
          sScale = ease.outBack(clamp01(phaseT / 0.3));
        }
        g.save();
        g.translate(cx, cy);
        g.rotate(sRot);
        g.scale(sScale, sScale);
        panel(g, -sw / 2, -sh / 2, sw, sh, 36, fill, 10);
        text(g, label, 0, sub ? -sh * 0.12 : 0, sh * 0.42, { fill: textCol, stroke: textCol === INK ? null : INK, maxW: sw - 60, line: 10 });
        if (sub) text(g, sub, 0, sh * 0.27, sh * 0.13, { fill: '#6b6b80', stroke: null, weight: 600, maxW: sw - 60 });
        g.restore();

        // stage floor
        const floor = h * 0.86;
        g.fillStyle = '#c98a4b';
        g.fillRect(-20, floor - 10, w + 40, h - floor + 40);
        g.fillStyle = '#b77a3f';
        for (let x = -20; x < w + 20; x += 90) g.fillRect(x, floor - 10, 4, h - floor + 40);
        g.fillStyle = INK;
        g.fillRect(-20, floor - 14, w + 40, 6);

        // players
        const n = Math.max(1, st.length);
        const slot = Math.min(200, (w - 60) / n);
        const r = Math.min(44, slot * 0.28);
        const xs = st.map((_, i) => w / 2 + (i - (n - 1) / 2) * slot);
        lay = { xs, floor, r };
        st.forEach((s, i) => {
          const x = xs[i];
          const isWin = phase === 'show' && winner === s;
          if (isWin) {
            g.fillStyle = 'rgba(255,255,220,.35)';
            g.beginPath();
            const y0 = cy + sh / 2 + 16; // start under the sign
            g.moveTo(x - 24, y0); g.lineTo(x + 24, y0); g.lineTo(x + r * 2.2, floor); g.lineTo(x - r * 2.2, floor);
            g.fill();
          }
          const shake = phase === 'wait' && !s.foul ? Math.sin(total * 40 + i) * 1.2 : 0;
          drawBuddy(g, x + shake, floor - 6, r, s.p.color, {
            t: total, seed: s.seed, style: s.p.style, img: s.p.img, lift: s.lift + (isWin ? Math.abs(Math.sin(total * 7)) * r * 0.5 : 0), sq: s.sq,
            mood: s.foul ? 'dizzy' : isWin ? 'win' : s.rt !== null ? 'happy' : 'focus', alpha: s.foul ? 0.65 : 1, crown: isWin,
          });
          if (s.foul) drawDizzy(g, x, floor - 6 - r * 2.3, r, total);
          text(g, s.p.name, x, floor + 34, Math.min(24, slot * 0.16), { fill: s.p.color, maxW: slot - 10 });
          text(g, '🏆'.repeat(s.wins), x, floor + 62, 16, { stroke: null });
        });

        fx.draw(g);
        g.restore();

        // HUD: round dots
        badge(g, 24, 40, '⚡ Reflejos', 26);
        const dotsW = ROUNDS * 34;
        panel(g, w / 2 - dotsW / 2 - 14, 18, dotsW + 28, 44, 22, '#fff', 5);
        for (let i = 0; i < ROUNDS; i++) {
          const x = w / 2 - dotsW / 2 + 17 + i * 34;
          g.beginPath();
          g.arc(x, 40, 11, 0, Math.PI * 2);
          g.fillStyle = winners[i] || (i === round - 1 ? '#ffe9a8' : '#e4e4ee');
          g.fill();
          g.lineWidth = 3;
          g.strokeStyle = INK;
          g.stroke();
        }
        badge(g, w - 24, 40, `Ronda ${round}/${ROUNDS}`, 24, { align: 'right', fill: '#ffd34d' });
        fx.drawFlash(g, w, h);
      },
    };
  },
};
