// Globo navideño: everyone pumps up their own balloon. The bigger it is when you stop, the more points…
// but each balloon bursts at a secret size. Three rounds; the balloon shakes more as it gets close.
import { text, badge, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { winterScene } from './art.js';
import { scoreStrip, timer, scaled } from './kit.js';

const ROUNDS_BASE = 3, ROUND_TIME = 16, PAUSE = 3;
const PUMP_CD = 0.12;

export default {
  id: 'balloon',
  name: 'Globo navideño',
  emoji: '🎈',
  color: '#ff5a8a',
  cat: 'fiesta',
  desc: 'Infla tu globo y plántate a tiempo: cuanto más grande, más puntos. Pero cada globo revienta en un tamaño secreto… ¡y entonces no sumas nada!',
  controls: 'custom',
  snow: false,

  create(api) {
    const ROUNDS = scaled(ROUNDS_BASE, 2);
    const ps = api.players.map(p => ({ p, seed: p.seed, size: 0, limit: 0, state: 'pump', score: 0, best: 0, pops: 0, cd: 0, shake: 0, gone: false }));
    const fx = new FX();
    let round = 0, t = 0, total = 0, phase = 'play', ended = false;
    const live = () => ps.filter(s => !s.gone);

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'pause') return { t: 'screen', screen: 'msg', text: `Ronda ${round + 1} terminada`, sub: `Llevas ${s.score} pts` };
      if (s.state === 'popped') return { t: 'screen', screen: 'msg', text: '💥 ¡Reventó!', sub: 'Esta ronda no sumas… mira a los demás' };
      if (s.state === 'stop') return { t: 'screen', screen: 'msg', text: `✋ Te plantaste: ${s.size}`, sub: 'Esperando al resto…' };
      return { t: 'screen', screen: 'pads', title: `Ronda ${round + 1}/${ROUNDS}`, sub: '', row: true, pads: [{ label: 'Inflar', icon: '🎈', color: '#ff5a8a' }, { label: 'Plantarse', icon: '✋', color: '#2ecc71' }] };
    }
    const push = s => api.sendTo(s.p.id, screenFor(s.p.id));
    function start() {
      phase = 'play'; t = 0;
      for (const s of ps) { s.size = 0; s.state = 'pump'; s.limit = 8 + Math.floor(Math.random() * 18); s.shake = 0; }
      for (const s of live()) push(s);
    }
    function endRound() {
      phase = 'pause'; t = 0;
      for (const s of live()) {
        if (s.state === 'pump') s.state = 'stop'; // time up counts as stopping
        if (s.state === 'stop') { s.score += s.size; s.best = Math.max(s.best, s.size); }
      }
      sfx.finish();
      for (const s of live()) push(s);
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...live()].sort((a, b) => b.score - a.score || b.best - a.best).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.pops} 💥` })));
    }
    start();

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone || phase !== 'play' || s.state !== 'pump' || msg.k !== 'pad') return;
        if (msg.i === 1) { s.state = 'stop'; sfx.coin(); push(s); }
        else if (s.cd <= 0) {
          s.cd = PUMP_CD;
          s.size++;
          s.shake = 0.15;
          sfx.pad(Math.min(3, Math.floor(s.size / 7)));
          if (s.size >= s.limit) {
            s.state = 'popped'; s.pops++;
            sfx.crash(); fx.shake(8, 0.2);
            fx.burst(s.bx ?? 640, s.by ?? 300, { n: 26, colors: [s.p.color, '#fff', '#ffd34d'], speed: 420, size: 9, life: 0.7, shape: 'rect' });
            fx.pop(s.bx ?? 640, (s.by ?? 300) - 40, '¡PUM!', { size: 40, fill: '#ff5a5f' });
            api.sendTo(pid, { t: 'vibrate', ms: 400 });
            push(s);
          }
        }
        if (live().every(s => s.state !== 'pump')) endRound();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!live().length) end();
        else if (phase === 'play' && live().every(s => s.state !== 'pump')) endRound();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        for (const s of ps) { s.cd -= dt; s.shake -= dt; }
        if (phase === 'play' && t >= ROUND_TIME) endRound();
        else if (phase === 'pause' && t >= PAUSE) { round++; if (round >= ROUNDS) end(); else start(); }
      },
      draw(g, w, h) {
        winterScene(g, w, h, total, { mood: 'day', groundY: h * 0.8 });
        const list = live();
        const n = Math.max(1, list.length);
        const slot = Math.min(260, (w - 60) / n);
        list.forEach((s, i) => {
          const x = w / 2 + (i - (n - 1) / 2) * slot;
          const floor = h * 0.8;
          // the balloon grows; how close it is to bursting makes it tremble (a hint, not the answer)
          const k = s.size / 26;
          const r = Math.min(slot * 0.42, 22 + k * 120);
          const near = s.state === 'pump' ? Math.max(0, (s.size - s.limit + 6) / 6) : 0;
          const jit = near * 5 * Math.sin(total * 50 + i);
          const bx = x + jit, by = floor - 120 - r - Math.sin(total * 2 + i) * 4;
          s.bx = bx; s.by = by;
          if (s.state !== 'popped') {
            g.strokeStyle = INK; g.lineWidth = 2;
            g.beginPath(); g.moveTo(bx, by + r); g.quadraticCurveTo(x + 10, floor - 100, x + 18, floor - 70); g.stroke();
            const grd = g.createRadialGradient(bx - r * 0.35, by - r * 0.4, r * 0.1, bx, by, r);
            grd.addColorStop(0, shade(s.p.color, 0.5)); grd.addColorStop(1, s.p.color);
            g.fillStyle = grd;
            g.beginPath(); g.ellipse(bx, by, r * 0.92, r, 0, 0, Math.PI * 2); g.fill();
            g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(bx - r * 0.35, by - r * 0.4, r * 0.18, r * 0.28, -0.5, 0, Math.PI * 2); g.fill();
            g.fillStyle = s.p.color; g.beginPath(); g.moveTo(bx - 7, by + r + 8); g.lineTo(bx + 7, by + r + 8); g.lineTo(bx, by + r - 2); g.fill(); g.stroke();
            if (s.size) text(g, String(s.size), bx, by, Math.max(18, r * 0.5), { fill: '#fff' });
          } else text(g, '💥', x, floor - 200, 60, { stroke: null });
          const mood = s.state === 'popped' ? 'ouch' : s.state === 'stop' ? 'win' : near > 0.5 ? 'ouch' : 'focus';
          drawBuddy(g, x + 18, floor, Math.min(36, slot * 0.18), s.p.color, { t: total, seed: s.seed, style: s.p.style, img: s.p.img, mood, sq: s.shake > 0 ? 0.9 : 1 });
          text(g, s.p.name + (s.state === 'stop' ? ' ✋' : ''), x + 18, floor + 34, 20, { fill: s.p.color, maxW: slot - 6 });
          text(g, `${s.score} pts`, x + 18, floor + 60, 17, { fill: '#1d3557', stroke: null, shadow: false });
        });
        fx.draw(g);
        scoreStrip(g, list, '🎈', s => s.score);
        if (phase === 'play') timer(g, w, ROUND_TIME - t, 5);
        badge(g, w / 2, h - 26, `Ronda ${round + 1}/${ROUNDS} · 🎈 inflar · ✋ plantarse`, 18, { align: 'center' });
        if (phase === 'pause') text(g, round + 1 >= ROUNDS ? '¡Última ronda terminada!' : `¡Ronda ${round + 2}!`, w / 2, h * 0.3, 50, { fill: '#ffd34d' });
      },
    };
  },
};
