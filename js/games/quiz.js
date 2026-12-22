// Quiz navideño: a question on the TV, four coloured answers on every phone. Faster right answers score more.
import { text, badge, panel, ease, clamp01, INK, fit } from './gfx.js';
import { backdrop, lineup, wrap } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { QUIZ } from './content.js';
import { shuffle } from './words.js';
import { scaled } from './kit.js';

const QUESTIONS_BASE = 8;
const ANSWER_TIME = 15;
const REVEAL_TIME = 4;
const PAD_COLORS = ['#e8283b', '#3fa7ff', '#ffcc00', '#2ecc71'];
const PAD_ICONS = ['🔺', '🔷', '⭐', '🟩'];

export default {
  id: 'quiz',
  name: 'Quiz navideño',
  emoji: '🧠',
  color: '#3fa7ff',
  cat: 'social',
  desc: 'Preguntas de Navidad con 4 respuestas. ¡Contesta rápido en el móvil para ganar más puntos!',
  controls: 'custom',

  create(api) {
    const QUESTIONS = scaled(QUESTIONS_BASE, 3);
    const ps = api.players.map(p => ({ p, score: 0, pick: null, at: 0, gain: 0, seed: p.seed, gone: false }));
    const qs = shuffle(QUIZ).slice(0, QUESTIONS).map(([q, ok, ...bad]) => {
      const opts = shuffle([ok, ...bad]);
      return { q, opts, right: opts.indexOf(ok) };
    });
    const fx = new FX();
    let qi = 0, phase = 'ask', t = 0, total = 0, ended = false;
    const alive = () => ps.filter(s => !s.gone);
    const cur = () => qs[qi];

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'ask' && s.pick === null) {
        return { t: 'screen', screen: 'pads', title: `Pregunta ${qi + 1}/${qs.length}`, sub: 'Mira la pregunta en la tele 📺', lock: true,
          pads: cur().opts.map((o, i) => ({ label: o, color: PAD_COLORS[i], icon: PAD_ICONS[i] })) };
      }
      if (phase === 'ask') return { t: 'screen', screen: 'msg', text: 'Respuesta enviada ✅', sub: 'Esperando al resto…' };
      const ok = s.pick === cur().right;
      return { t: 'screen', screen: 'msg', text: ok ? `¡Correcto! +${s.gain}` : s.pick === null ? '⏱ ¡Se acabó el tiempo!' : '❌ ¡Fallaste!', sub: `Era: ${cur().opts[cur().right]}` };
    }
    const pushAll = () => { for (const s of alive()) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function reveal() {
      phase = 'reveal'; t = 0;
      let any = false;
      for (const s of alive()) {
        s.gain = 0;
        if (s.pick === cur().right) {
          s.gain = Math.round(500 + 500 * (1 - s.at / ANSWER_TIME));
          s.score += s.gain;
          any = true;
          api.sendTo(s.p.id, { t: 'vibrate', ms: 80 });
        }
      }
      if (any) sfx.correct(); else sfx.fail();
      pushAll();
    }

    function next() {
      if (qi + 1 >= qs.length) return end();
      qi++;
      phase = 'ask'; t = 0;
      for (const s of ps) s.pick = null;
      sfx.tick();
      pushAll();
    }

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...alive()].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts` })));
    }

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || phase !== 'ask' || msg.k !== 'pad' || s.pick !== null) return;
        const i = msg.i | 0;
        if (i < 0 || i > 3) return;
        s.pick = i; s.at = t;
        sfx.vote();
        api.sendTo(pid, screenFor(pid));
        if (alive().every(x => x.pick !== null)) reveal();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!alive().length) end();
        else if (phase === 'ask' && alive().every(x => x.pick !== null)) reveal();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'ask' && t >= ANSWER_TIME) reveal();
        else if (phase === 'reveal' && t >= REVEAL_TIME) next();
      },
      draw(g, w, h) {
        backdrop(g, w, h, total, '#1e4f8a', '#1a4579');
        const q = cur();
        // question card
        const k = ease.outBack(clamp01(t / 0.35));
        const bw = Math.min(w * 0.86, 1000), bh = 150;
        g.save();
        g.translate(w / 2, 84 + bh / 2);
        if (phase === 'ask') g.scale(k, k);
        panel(g, -bw / 2, -bh / 2, bw, bh, 28, '#fff', 8);
        const lines = wrap(g, q.q, bw - 80, 34);
        const size = lines.length > 2 ? 28 : 34;
        const ls = wrap(g, q.q, bw - 80, size);
        ls.forEach((l, i) => text(g, l, 0, (i - (ls.length - 1) / 2) * size * 1.2, size, { fill: INK, stroke: null }));
        g.restore();
        // answers 2x2
        const aw = Math.min((w - 80) / 2, 470), ah = 66, top = 84 + bh + 24;
        q.opts.forEach((o, i) => {
          const x = w / 2 + (i % 2 ? 10 : -10 - aw), y = top + Math.floor(i / 2) * (ah + 14);
          const right = phase === 'reveal' && i === q.right;
          const dim = phase === 'reveal' && !right;
          g.globalAlpha = dim ? 0.35 : 1;
          const grow = right ? 1 + Math.sin(total * 8) * 0.03 : 1;
          g.save();
          g.translate(x + aw / 2, y + ah / 2);
          g.scale(grow, grow);
          panel(g, -aw / 2, -ah / 2, aw, ah, 20, PAD_COLORS[i], 6);
          text(g, PAD_ICONS[i], -aw / 2 + 34, 2, 26, { stroke: null });
          text(g, o, 14, 2, fit(g, o, aw - 100, 28), { fill: '#fff' });
          if (right) text(g, '✅', aw / 2 - 30, 2, 28, { stroke: null });
          // who picked it
          if (phase === 'reveal') {
            const who = alive().filter(s => s.pick === i);
            who.forEach((s, j) => {
              g.beginPath();
              g.arc(-aw / 2 + 70 + j * 22, ah / 2 - 2, 9, 0, Math.PI * 2);
              g.fillStyle = s.p.color;
              g.fill();
              g.lineWidth = 3;
              g.strokeStyle = INK;
              g.stroke();
            });
          }
          g.restore();
          g.globalAlpha = 1;
        });
        // players
        lineup(g, w, h, alive(), total, s => ({
          mark: phase === 'ask' && s.pick !== null ? ' ✅' : '',
          lift: phase === 'reveal' && s.pick === q.right ? Math.abs(Math.sin(total * 6)) * 24 : 0,
          mood: phase === 'reveal' ? (s.pick === q.right ? 'win' : 'sad') : 'focus',
          score: s.score,
        }));
        fx.draw(g);
        badge(g, 24, 42, `🧠 Pregunta ${qi + 1}/${qs.length}`, 24);
        if (phase === 'ask') {
          const left = Math.max(0, ANSWER_TIME - t);
          badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 26, { align: 'right', fill: left < 5 ? '#ff5a5f' : '#ffd34d' });
        }
      },
    };
  },
};
