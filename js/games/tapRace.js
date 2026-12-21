import { text, avatar, initial } from './draw.js';

const GOAL = 60; // taps to reach the finish line
const MAX_TIME = 40; // seconds

export default {
  id: 'tap',
  name: 'Carrera de dedos',
  emoji: '🏃',
  desc: 'Toca tu botón sin parar. El primero en llegar a la meta gana.',
  controls: 'tap',
  tapLabel: '¡CORRE!',

  create(api) {
    const runners = api.players.map(p => ({ p, taps: 0, x: 0, finishedAt: null }));
    const order = [];
    let t = 0;
    let ended = false;

    function end() {
      if (ended) return;
      ended = true;
      const rest = runners.filter(r => r.finishedAt === null).sort((a, b) => b.taps - a.taps);
      api.finish(
        [...order, ...rest].map(r => ({
          id: r.p.id,
          label: r.finishedAt !== null ? `${r.finishedAt.toFixed(2)} s` : `${r.taps} toques`,
        })),
      );
    }

    return {
      input(pid, msg) {
        if (msg.k !== 'tap') return;
        const r = runners.find(r => r.p.id === pid);
        if (!r || r.finishedAt !== null) return;
        r.taps++;
        if (r.taps >= GOAL) {
          r.finishedAt = t;
          order.push(r);
          api.sendTo(pid, { t: 'vibrate', ms: 120 });
          api.sendTo(pid, { t: 'screen', screen: 'msg', text: `¡Meta! ${order.length}º`, sub: 'Espera al resto…' });
          if (runners.every(r => r.finishedAt !== null)) end();
        }
      },

      leave(pid) {
        const i = runners.findIndex(r => r.p.id === pid);
        if (i >= 0) runners.splice(i, 1);
        if (runners.length && runners.every(r => r.finishedAt !== null)) end();
      },

      update(dt) {
        t += dt;
        for (const r of runners) r.x += (r.taps / GOAL - r.x) * Math.min(1, dt * 12);
        if (t >= MAX_TIME) end();
      },

      draw(g, w, h) {
        g.fillStyle = '#1b1e27';
        g.fillRect(0, 0, w, h);
        text(g, '🏃 Carrera de dedos', 32, 44, 34, '#fff', 'left');
        text(g, `${Math.max(0, MAX_TIME - t).toFixed(0)} s`, w - 32, 44, 34, '#ffd34d', 'right');

        const laneH = Math.min(150, (h - 130) / Math.max(1, runners.length));
        const top = 90 + (h - 120 - laneH * runners.length) / 2; // centre the lanes vertically
        const startX = w * 0.2;
        const endX = w * 0.9;

        runners.forEach((r, i) => {
          const y = top + i * laneH + laneH / 2;
          g.fillStyle = i % 2 ? '#232734' : '#272c3b';
          g.fillRect(0, y - laneH / 2, w, laneH);
          text(g, r.p.name, startX - 50, y, Math.min(30, laneH * 0.35), r.p.color, 'right');

          // finish line
          const sq = Math.max(6, laneH / 8);
          for (let k = 0; k * sq < laneH; k++) {
            g.fillStyle = k % 2 ? '#fff' : '#111';
            g.fillRect(endX, y - laneH / 2 + k * sq, sq, sq);
            g.fillStyle = k % 2 ? '#111' : '#fff';
            g.fillRect(endX + sq, y - laneH / 2 + k * sq, sq, sq);
          }

          const x = startX + (endX - startX) * Math.min(1, r.x);
          const rad = Math.min(34, laneH * 0.36);
          g.fillStyle = r.p.color + '55';
          g.fillRect(startX, y - 4, x - startX, 8);
          avatar(g, x, y, rad, r.p.color, initial(r.p.name));
          if (r.finishedAt !== null) {
            const pos = order.indexOf(r) + 1;
            text(g, ['🥇', '🥈', '🥉'][pos - 1] || `${pos}º`, endX + sq * 2 + 40, y, rad * 1.2);
          }
        });
      },
    };
  },
};
