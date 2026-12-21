import { text, badge, cloud, shade, rng, INK, panel } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { XMAS } from '../theme.js';

// Winter colours at Christmas
const C = XMAS
  ? { sky: ['#8fc9f2', '#e6f4ff'], hills: [['#f4f9ff', 26, 0.006, 0], ['#dcecf9', 18, 0.011, 60]], track: '#eef6fd', lanes: ['#e4f0fa', '#f4f9fe'], line: 'rgba(120,160,200,.6)', start: '#e8283b' }
  : { sky: ['#6fd0ff', '#d4f4ff'], hills: [['#8be08f', 26, 0.006, 0], ['#5cc46a', 18, 0.011, 60]], track: '#e9a25b', lanes: ['#e3964b', '#eaa863'], line: 'rgba(255,255,255,.7)', start: '#fff' };

const GOAL = 60; // taps to reach the finish line
const MAX_TIME = 40; // seconds

export default {
  id: 'tap',
  name: 'Carrera de dedos',
  emoji: '🏃',
  color: '#ff8c42',
  desc: 'Toca tu botón sin parar. ¡El primero en llegar a la meta gana!',
  controls: 'tap',
  tapLabel: '¡CORRE!',

  create(api) {
    const runners = api.players.map(p => ({
      p, taps: 0, x: 0, finishedAt: null, lift: 0, vl: 0, sq: 1, walk: 0, recent: [], seed: p.seed,
    }));
    const order = [];
    const fx = new FX();
    const rand = rng(7);
    const clouds = Array.from({ length: 6 }, () => ({ x: rand(), y: 0.05 + rand() * 0.18, s: 0.6 + rand() * 0.8, v: 0.008 + rand() * 0.012 }));
    let t = 0;
    let ended = false;
    let endT = null;
    let lay = null; // layout from the last draw, used to place particles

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

    function pos(r, i) {
      if (!lay) return [0, 0];
      return [lay.startX + (lay.endX - lay.startX) * Math.min(1, r.x), lay.top + i * lay.laneH + lay.laneH * 0.78];
    }

    return {
      input(pid, msg) {
        if (msg.k !== 'tap' || ended) return;
        const i = runners.findIndex(r => r.p.id === pid);
        const r = runners[i];
        if (!r || r.finishedAt !== null) return;
        r.taps++;
        r.recent.push(t);
        if (r.lift < 3) { r.vl = 300; r.sq = 1.18; }
        sfx.step();
        const [x, y] = pos(r, i);
        fx.dust(x - 20, y, Math.PI, 3);
        if (r.taps >= GOAL) {
          r.finishedAt = t;
          order.push(r);
          sfx.finish();
          fx.burst(lay ? lay.endX : x, y - 40, { n: 30, colors: [r.p.color, '#fff', '#ffd34d'], speed: 420, size: 9, shape: 'rect', life: 1.1 });
          fx.pop(x, y - 110, order.length === 1 ? '¡1º!' : `${order.length}º`, { fill: r.p.color, size: 52 });
          api.sendTo(pid, { t: 'vibrate', ms: 150 });
          api.sendTo(pid, { t: 'screen', screen: 'msg', text: `¡Meta! ${order.length}º`, sub: 'Espera al resto…' });
          if (runners.every(r => r.finishedAt !== null)) endT = t + 1.2;
        }
      },

      leave(pid) {
        const i = runners.findIndex(r => r.p.id === pid);
        if (i >= 0) runners.splice(i, 1);
        if (runners.length && runners.every(r => r.finishedAt !== null) && endT === null) endT = t + 1;
      },

      update(dt) {
        t += dt;
        fx.update(dt);
        for (const c of clouds) { c.x += c.v * dt; if (c.x > 1.15) c.x = -0.15; }
        for (const r of runners) {
          const before = r.x;
          r.x += (r.taps / GOAL - r.x) * Math.min(1, dt * 10);
          r.walk += (r.x - before) * 260;
          r.vl -= 2200 * dt;
          r.lift += r.vl * dt;
          if (r.lift <= 0) {
            if (r.vl < -150) r.sq = 0.78;
            r.lift = 0; r.vl = 0;
          }
          r.sq += (1 - r.sq) * Math.min(1, dt * 14);
          while (r.recent.length && r.recent[0] < t - 1) r.recent.shift();
        }
        if (endT !== null && t >= endT) end();
        if (t >= MAX_TIME) end();
      },

      draw(g, w, h) {
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);

        // sky, sun, clouds
        const sky = g.createLinearGradient(0, 0, 0, h * 0.5);
        sky.addColorStop(0, C.sky[0]);
        sky.addColorStop(1, C.sky[1]);
        g.fillStyle = sky;
        g.fillRect(-20, -20, w + 40, h + 40);
        const sx = w * 0.82, sy = h * 0.13;
        g.save();
        g.translate(sx, sy);
        g.rotate(t * 0.3);
        g.fillStyle = 'rgba(255,230,120,.45)';
        for (let i = 0; i < 12; i++) {
          g.rotate(Math.PI / 6);
          g.beginPath();
          g.moveTo(0, -50); g.lineTo(14, -95); g.lineTo(-14, -95);
          g.fill();
        }
        g.restore();
        g.beginPath();
        g.arc(sx, sy, 44, 0, Math.PI * 2);
        g.fillStyle = '#ffe066';
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.stroke();
        for (const c of clouds) cloud(g, c.x * w, c.y * h + 40, c.s);

        // hills (two layers)
        const hillY = h * 0.34;
        for (const [col, amp, f, off] of C.hills) {
          g.beginPath();
          g.moveTo(-20, h);
          for (let x = -20; x <= w + 20; x += 20) g.lineTo(x, hillY + off * 0.4 - Math.sin(x * f + off) * amp - 10);
          g.lineTo(w + 20, h);
          g.closePath();
          g.fillStyle = col;
          g.fill();
          g.lineWidth = 4;
          g.strokeStyle = shade(col, -0.35);
          g.stroke();
        }
        if (XMAS) { // a row of pine trees on the hills
          for (let k = 0; k < 14; k++) {
            const x = (k / 13) * w + Math.sin(k * 7) * 30, y = hillY + 34 - Math.sin(x * 0.011 + 60) * 18;
            const s = 0.8 + ((k * 13) % 5) / 10;
            g.fillStyle = '#2f8a57';
            g.strokeStyle = INK;
            g.lineWidth = 3;
            for (let l = 0; l < 3; l++) {
              g.beginPath();
              g.moveTo(x - (26 - l * 6) * s, y - l * 18 * s);
              g.lineTo(x, y - (34 + l * 18) * s);
              g.lineTo(x + (26 - l * 6) * s, y - l * 18 * s);
              g.closePath();
              g.fill();
              g.stroke();
            }
            g.fillStyle = '#fff';
            g.beginPath(); g.arc(x, y - 70 * s, 5 * s, 0, Math.PI * 2); g.fill();
          }
        }

        // track
        const n = Math.max(1, runners.length);
        const trackTop = h * 0.4;
        const laneH = Math.min(140, (h - trackTop - 24) / n);
        const top = trackTop + (h - trackTop - 24 - laneH * n) / 2;
        const startX = w * 0.17, endX = w * 0.9;
        lay = { top, laneH, startX, endX };
        panel(g, 12, top - 10, w - 24, laneH * n + 20, 26, C.track, 6);
        runners.forEach((r, i) => {
          const y0 = top + i * laneH;
          g.fillStyle = C.lanes[i % 2];
          g.fillRect(16, y0 + 2, w - 32, laneH - 4);
          if (i > 0) {
            g.setLineDash([24, 18]);
            g.strokeStyle = C.line;
            g.lineWidth = 4;
            g.beginPath(); g.moveTo(20, y0); g.lineTo(w - 20, y0); g.stroke();
            g.setLineDash([]);
          }
        });
        // start and finish lines
        g.fillStyle = C.start;
        g.fillRect(startX - 3, top, 6, laneH * n);
        const sq = Math.max(8, Math.min(16, laneH / 6));
        for (let k = 0; k * sq < laneH * n; k++) {
          for (let c = 0; c < 2; c++) {
            g.fillStyle = (k + c) % 2 ? '#fff' : INK;
            g.fillRect(endX + c * sq, top + k * sq, sq, Math.min(sq, laneH * n - k * sq));
          }
        }
        // finish banner
        g.fillStyle = INK;
        g.fillRect(endX - 6, top - 70, 6, 70);
        g.fillRect(endX + sq * 2, top - 70, 6, 70);
        const wave = Math.sin(t * 3) * 3;
        panel(g, endX - 50, top - 96 + wave, sq * 2 + 100, 44, 12, '#ff5a5f', 4);
        text(g, 'META', endX + sq, top - 73 + wave, 26);

        // runners
        runners.forEach((r, i) => {
          const y0 = top + i * laneH;
          const [x, y] = pos(r, i);
          const rad = Math.min(38, laneH * 0.3);
          text(g, r.p.name, 30, y0 + laneH * 0.5, Math.min(26, laneH * 0.26), { align: 'left', fill: r.p.color, maxW: startX - 50 });
          const fast = r.recent.length >= 6 && r.finishedAt === null;
          if (fast) {
            g.strokeStyle = 'rgba(255,255,255,.85)';
            g.lineWidth = 4;
            for (let k = 0; k < 3; k++) {
              const ly = y - rad * (0.6 + k * 0.55);
              const lx = x - rad * 1.3 - ((t * 600 + k * 40) % 50);
              g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx - 40 - k * 10, ly); g.stroke();
            }
          }
          const done = r.finishedAt !== null;
          const place = order.indexOf(r) + 1;
          drawBuddy(g, x, y, rad, r.p.color, {
            t, seed: r.seed, style: r.p.style, img: r.p.img, lift: done ? Math.abs(Math.sin(t * 6 + i)) * rad * 0.6 : r.lift,
            sq: r.sq, walk: done ? 0 : r.walk, lookX: 1, mood: done ? 'win' : fast ? 'focus' : 'happy', tilt: fast ? 0.12 : 0,
            crown: place === 1,
          });
          if (done) text(g, ['🥇', '🥈', '🥉'][place - 1] || `${place}º`, endX + sq * 2 + 40, y - rad, rad * 1.1, { stroke: null });
        });

        fx.draw(g);
        g.restore();

        // HUD
        badge(g, 24, 40, '🏃 Carrera de dedos', 26);
        const left = Math.max(0, MAX_TIME - t);
        badge(g, w - 24, 40, `⏱ ${left.toFixed(0)}`, 28, { align: 'right', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
        fx.drawFlash(g, w, h);
      },
    };
  },
};
