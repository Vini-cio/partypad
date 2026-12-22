// Clava el tiempo: the TV asks for a number of seconds and starts counting… then hides the count.
// Tap to stop your clock as close as you can to the target. Closest each round scores the most.
import { text, panel, badge, INK } from './gfx.js';
import { lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';

const TARGETS = [5, 8, 10, 7];
const READY = 2, VISIBLE = 2.5, REVEAL = 3.8;

export default {
  id: 'clock',
  name: 'Clava el tiempo',
  emoji: '⏱️',
  color: '#26a69a',
  cat: 'fiesta',
  desc: 'La tele pide unos segundos y empieza a contar… hasta que el contador se esconde. Toca para parar tu reloj lo más cerca posible.',
  controls: 'tap',
  tapLabel: '✋ ¡PARA!',

  create(api) {
    const ps = api.players.map(p => ({ p, seed: p.seed, time: null, score: 0, wins: 0, gain: 0, gone: false, err: 0, errs: [] }));
    const fx = new FX();
    let round = 0, phase = 'ready', t = 0, total = 0, ended = false, lastSec = -1;
    const live = () => ps.filter(s => !s.gone);
    const target = () => TARGETS[round];

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'ready') return { t: 'screen', screen: 'msg', text: `⏱️ Para en ${target()} segundos`, sub: 'Toca cuando creas que ha pasado ese tiempo', look: true };
      if (phase === 'run' && s.time === null) return { t: 'screen', screen: 'tap', label: '✋ ¡PARA!' };
      if (phase === 'run') return { t: 'screen', screen: 'msg', text: `⏱️ ${s.time.toFixed(2)} s`, sub: 'Esperando al resto…' };
      return { t: 'screen', screen: 'msg', text: s.time === null ? '⌛ No paraste' : `⏱️ ${s.time.toFixed(2)} s`, sub: s.gain ? `¡+${s.gain} pts!` : `Objetivo: ${target()} s` };
    }
    const pushAll = () => { for (const s of live()) api.sendTo(s.p.id, screenFor(s.p.id)); };
    function start() { phase = 'ready'; t = 0; lastSec = -1; for (const s of ps) { s.time = null; s.gain = 0; } pushAll(); }
    function run() { phase = 'run'; t = 0; sfx.go(); pushAll(); }
    function reveal() {
      phase = 'reveal'; t = 0;
      const T = target();
      const done = live().filter(s => s.time !== null).sort((a, b) => Math.abs(a.time - T) - Math.abs(b.time - T));
      // 3, 2, 1 points; equal distances share
      let prevErr = null, prevPts = 0;
      done.forEach((s, i) => {
        const e = Math.round(Math.abs(s.time - T) * 100);
        const pts = e === prevErr ? prevPts : Math.max(0, 3 - i);
        s.gain = pts; s.score += pts; prevErr = e; prevPts = pts;
        if (i === 0 || e === Math.round(Math.abs(done[0].time - T) * 100)) s.wins++;
      });
      for (const s of live()) s.errs.push(s.time === null ? 9 : Math.abs(s.time - T));
      if (done.length) { sfx.correct(); fx.confetti(1600, 40); } else sfx.wrong();
      pushAll();
    }
    function end() {
      if (ended) return;
      ended = true;
      const avg = s => s.errs.reduce((a, b) => a + b, 0) / Math.max(1, s.errs.length);
      api.finish([...live()].sort((a, b) => b.score - a.score || avg(a) - avg(b)).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ±${avg(s).toFixed(2)} s de media` })));
    }
    start();

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone || phase !== 'run' || s.time !== null || msg.k !== 'tap') return;
        s.time = t;
        sfx.coin();
        api.sendTo(pid, screenFor(pid));
        if (live().every(s => s.time !== null)) reveal();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!live().length) return end();
        if (phase === 'run' && live().every(s => s.time !== null)) reveal();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'ready' && t >= READY) run();
        else if (phase === 'run') {
          const sec = Math.floor(t);
          if (t < VISIBLE && sec !== lastSec) { lastSec = sec; sfx.tick(); }
          if (t >= target() + 5) reveal();
        } else if (phase === 'reveal' && t >= REVEAL) { round++; if (round >= TARGETS.length) end(); else start(); }
      },
      draw(g, w, h) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#0f3d3a'); bg.addColorStop(1, '#1d6b5f');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // a big wall clock
        const cx = w / 2, cy = h * 0.36, R = Math.min(h * 0.24, 180);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(cx + 8, cy + 10, R + 18, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#c0392b'; g.beginPath(); g.arc(cx, cy, R + 18, 0, Math.PI * 2); g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill(); g.lineWidth = 5; g.stroke();
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.lineWidth = i % 3 ? 3 : 6; g.beginPath(); g.moveTo(cx + Math.sin(a) * R * 0.82, cy - Math.cos(a) * R * 0.82); g.lineTo(cx + Math.sin(a) * R * 0.94, cy - Math.cos(a) * R * 0.94); g.stroke(); }
        // holly on top
        text(g, '🎀', cx, cy - R - 20, 40, { stroke: null });
        const T = target();
        const shown = phase === 'run' ? t : phase === 'reveal' ? T : 0;
        const hidden = phase === 'run' && t >= VISIBLE;
        if (!hidden) {
          const a = (shown % 10) / 10 * Math.PI * 2;
          g.strokeStyle = '#e8283b'; g.lineWidth = 7; g.lineCap = 'round';
          g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(a) * R * 0.78, cy - Math.cos(a) * R * 0.78); g.stroke();
          text(g, phase === 'reveal' ? `${T}.00` : shown.toFixed(1), cx, cy + R * 0.45, R * 0.28, { fill: INK, stroke: null });
        } else {
          g.fillStyle = 'rgba(29,29,43,.85)'; g.beginPath(); g.arc(cx, cy, R * 0.96, 0, Math.PI * 2); g.fill();
          text(g, '❓', cx, cy, R * 0.7, { stroke: null });
        }
        g.fillStyle = INK; g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
        const msg = phase === 'ready' ? `⏱️ ¡Para en ${T} segundos!` : phase === 'run' ? (hidden ? '🤫 Cuenta tú solo…' : `⏱️ Objetivo: ${T} s`) : `Objetivo: ${T} s`;
        text(g, msg, cx, 46, 34, { fill: '#ffd34d', maxW: w * 0.6 });
        lineup(g, w, h, live(), total, s => ({
          mood: phase === 'reveal' ? (s.gain === 3 ? 'win' : s.gain ? 'happy' : 'sad') : s.time !== null ? 'happy' : 'focus',
          mark: phase === 'run' && s.time !== null ? ' ✋' : '',
          bubble: phase === 'reveal' && s.time !== null ? s.time.toFixed(1) : '',
          lift: phase === 'reveal' && s.gain === 3 ? Math.abs(Math.sin(total * 8)) * 14 : 0,
          score: phase === 'reveal' && s.gain ? `${s.score} (+${s.gain})` : s.score,
        }));
        fx.draw(g);
        badge(g, 24, 42, `⏱️ ${round + 1}/${TARGETS.length}`, 22);
        if (phase === 'reveal') {
          const best = live().filter(s => s.gain === 3);
          if (best.length) { panel(g, w / 2 - 230, h * 0.62, 460, 50, 20, '#fff', 5); text(g, `🎯 ${best.map(s => s.p.name).join(', ')}: ${best[0].time.toFixed(2)} s`, w / 2, h * 0.62 + 25, 24, { fill: INK, stroke: null, maxW: 440 }); }
        }
      },
    };
  },
};
