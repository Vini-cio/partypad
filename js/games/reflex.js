import { text, avatar, initial, roundRect } from './draw.js';

const ROUNDS = 5;

export default {
  id: 'reflex',
  name: 'Reflejos',
  emoji: '⚡',
  desc: 'Mira la tele: cuando se ponga verde, toca. Si tocas antes de tiempo, pierdes la ronda.',
  controls: 'tap',
  tapLabel: '¡YA!',

  create(api) {
    const st = api.players.map(p => ({ p, wins: 0, times: [], foul: false, rt: null }));
    let round = 0;
    let phase = 'wait'; // wait → go → show
    let t = 0;
    let goAt = 0;
    let showT = 0;
    let winner = null;
    let ended = false;

    function newRound() {
      round++;
      phase = 'wait';
      t = 0;
      goAt = 1.5 + Math.random() * 3;
      winner = null;
      for (const s of st) { s.foul = false; s.rt = null; }
    }

    function toShow() { phase = 'show'; showT = 0; }

    function end() {
      if (ended) return;
      ended = true;
      const avg = s => (s.times.length ? s.times.reduce((a, b) => a + b, 0) / s.times.length : Infinity);
      const ranked = [...st].sort((a, b) => b.wins - a.wins || avg(a) - avg(b));
      api.finish(
        ranked.map(s => ({
          id: s.p.id,
          label: `${s.wins} ronda${s.wins === 1 ? '' : 's'}` + (s.times.length ? ` · media ${Math.round(avg(s) * 1000)} ms` : ''),
        })),
      );
    }

    newRound();

    return {
      input(pid, msg) {
        if (msg.k !== 'tap') return;
        const s = st.find(s => s.p.id === pid);
        if (!s) return;
        if (phase === 'wait') {
          if (!s.foul) {
            s.foul = true;
            api.sendTo(pid, { t: 'vibrate', ms: 250 });
          }
        } else if (phase === 'go') {
          if (s.foul || s.rt !== null) return;
          s.rt = t - goAt;
          s.times.push(s.rt);
          if (!winner) { winner = s; s.wins++; api.sendTo(pid, { t: 'vibrate', ms: 80 }); }
          if (st.every(x => x.foul || x.rt !== null)) toShow();
        }
      },

      leave(pid) {
        const i = st.findIndex(s => s.p.id === pid);
        if (i >= 0) st.splice(i, 1);
      },

      update(dt) {
        t += dt;
        if (phase === 'wait' && t >= goAt) {
          if (st.every(s => s.foul)) toShow();
          else phase = 'go';
        } else if (phase === 'go' && t - goAt > 2) {
          toShow();
        } else if (phase === 'show') {
          showT += dt;
          if (showT > 2.2) {
            if (round >= ROUNDS) end();
            else newRound();
          }
        }
      },

      draw(g, w, h) {
        const bg = phase === 'wait' ? '#c0392b' : phase === 'go' ? '#1fa463' : '#1b1e27';
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        text(g, `⚡ Reflejos · Ronda ${round}/${ROUNDS}`, 32, 44, 34, '#fff', 'left');

        const cy = h * 0.38;
        if (phase === 'wait') {
          text(g, 'Espera…', w / 2, cy, Math.min(160, w / 7));
          text(g, 'No toques todavía', w / 2, cy + 110, 36, '#ffd9d4');
        } else if (phase === 'go') {
          text(g, '¡TOCA!', w / 2, cy, Math.min(200, w / 5.5));
        } else if (winner) {
          text(g, `Gana ${winner.p.name}`, w / 2, cy - 30, Math.min(110, w / 10), winner.p.color);
          text(g, `${Math.round(winner.rt * 1000)} ms`, w / 2, cy + 70, 56);
        } else {
          text(g, 'Todos se adelantaron 🙈', w / 2, cy, Math.min(90, w / 14));
        }

        // player chips
        const n = st.length;
        const cw = Math.min(220, (w - 40) / Math.max(1, n));
        const y = h * 0.78;
        st.forEach((s, i) => {
          const x = w / 2 + (i - (n - 1) / 2) * cw;
          g.fillStyle = 'rgba(0,0,0,.25)';
          roundRect(g, x - cw / 2 + 8, y - 70, cw - 16, 170, 18);
          g.fill();
          avatar(g, x, y - 20, 30, s.p.color, initial(s.p.name), s.foul ? 0.4 : 1);
          text(g, s.p.name, x, y + 28, 24, '#fff');
          const status = s.foul ? '¡Antes de tiempo!' : s.rt !== null ? `${Math.round(s.rt * 1000)} ms` : '';
          text(g, status, x, y + 58, 20, s.foul ? '#ffb3a7' : '#e8ffe9', 'center', 700);
          text(g, '🏆'.repeat(s.wins) || '·', x, y + 86, 18);
        });
      },
    };
  },
};
