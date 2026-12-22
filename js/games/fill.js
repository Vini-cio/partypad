// Completa la frase: everyone writes the funniest ending, then votes for the best one without knowing whose it is.
import { text, badge, panel, ease, clamp01, INK, fit } from './gfx.js';
import { backdrop, banner, lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { PROMPTS } from './content.js';
import { shuffle } from './words.js';

const WRITE_TIME = 70;
const VOTE_TIME = 35;
const REVEAL_TIME = 7;

export default {
  id: 'fill',
  name: 'Completa la frase',
  emoji: '✍️',
  color: '#ff8c42',
  cat: 'social',
  desc: 'Sale una frase navideña con un hueco: escribe lo más gracioso y votad la mejor sin saber de quién es.',
  controls: 'custom',
  upright: true, // people type here: no turning the phone between screens
  minPlayers: 3,

  create(api) {
    const ps = api.players.map(p => ({ p, score: 0, answer: null, vote: null, got: 0, seed: p.seed, gone: false }));
    const rounds = ps.length >= 7 ? 2 : 3;
    const prompts = shuffle(PROMPTS).slice(0, rounds);
    const fx = new FX();
    let round = 0, phase = 'write', t = 0, total = 0, order = [], ended = false;
    const alive = () => ps.filter(s => !s.gone);
    const prompt = () => prompts[round];
    const withAnswer = () => order.filter(s => !s.gone && s.answer);

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'write') {
        if (s.answer) return { t: 'screen', screen: 'msg', text: '¡Enviada! ✍️', sub: 'Esperando al resto…' };
        return { t: 'screen', screen: 'guess', prompt: prompt(), hint: 'Escribe lo más gracioso que se te ocurra', placeholder: 'Tu respuesta', button: 'Enviar' };
      }
      if (phase === 'vote') {
        const opts = withAnswer().filter(x => x !== s);
        if (s.vote || !opts.length) return { t: 'screen', screen: 'msg', text: s.vote ? 'Voto enviado ✅' : 'Esta vez no votas', sub: 'Esperando al resto…' };
        return { t: 'screen', screen: 'vote', title: '¿Cuál es la más graciosa?', cols: 1, options: opts.map(x => ({ id: x.p.id, name: x.answer, color: '#ffd34d' })) };
      }
      return { t: 'screen', screen: 'msg', text: s.got ? `¡${s.got} voto${s.got > 1 ? 's' : ''}! +${s.got * 100}` : 'Sin votos esta vez 😅', sub: 'Mira la tele 📺' };
    }
    const pushAll = () => { for (const s of alive()) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function toVote() {
      order = shuffle(alive().filter(s => s.answer));
      if (order.length < 2) return toReveal();
      phase = 'vote'; t = 0;
      sfx.bells();
      pushAll();
    }

    function toReveal() {
      phase = 'reveal'; t = 0;
      for (const s of ps) s.got = 0;
      for (const s of alive()) if (s.vote) { const a = ps.find(x => x.p.id === s.vote); if (a) a.got++; }
      for (const s of ps) s.score += s.got * 100;
      const best = Math.max(0, ...ps.map(s => s.got));
      if (best > 0) { sfx.correct(); fx.confetti(1280, 60); } else sfx.fail();
      pushAll();
    }

    function nextRound() {
      round++;
      if (round >= prompts.length) return end();
      phase = 'write'; t = 0;
      for (const s of ps) { s.answer = null; s.vote = null; }
      order = [];
      sfx.tick();
      pushAll();
    }

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...alive()].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score / 100} votos` })));
    }

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (phase === 'write' && msg.k === 'guess' && !s.answer) {
          const a = String(msg.text || '').trim().slice(0, 80);
          if (!a) return;
          s.answer = a;
          sfx.vote();
          api.sendTo(pid, screenFor(pid));
          if (alive().every(x => x.answer)) toVote();
        } else if (phase === 'vote' && msg.k === 'vote' && !s.vote) {
          const target = withAnswer().find(x => x.p.id === msg.id && x !== s);
          if (!target) return;
          s.vote = target.p.id;
          sfx.vote();
          api.sendTo(pid, screenFor(pid));
          const voters = alive().filter(x => withAnswer().some(a => a !== x));
          if (voters.every(x => x.vote)) toReveal();
        }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (alive().length < 2) end();
        else if (phase === 'write' && alive().every(x => x.answer)) toVote();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'write' && t >= WRITE_TIME) toVote();
        else if (phase === 'vote' && t >= VOTE_TIME) toReveal();
        else if (phase === 'reveal' && t >= REVEAL_TIME) nextRound();
      },
      draw(g, w, h) {
        backdrop(g, w, h, total, '#8a3b1e', '#7a3319');
        const left = phase === 'write' ? WRITE_TIME - t : phase === 'vote' ? VOTE_TIME - t : 0;
        const title = phase === 'write' ? `Ronda ${round + 1}/${prompts.length} · ¡Escribid en el móvil!` : phase === 'vote' ? '¡Votad la más graciosa en el móvil!' : 'Resultados de la ronda';
        const sub = phase === 'write' ? `${alive().filter(s => s.answer).length}/${alive().length} han escrito` : phase === 'vote' ? `${alive().filter(s => s.vote).length} votos` : '';
        const ban = banner(g, w, h, { title, big: prompt(), sub, since: t, height: phase === 'write' ? 220 : 150, top: 76 });

        if (phase !== 'write') {
          const list = order;
          const cols = list.length > 4 ? 2 : 1;
          const cw = cols === 2 ? Math.min((w - 60) / 2, 560) : Math.min(w - 80, 820);
          const rows = Math.ceil(list.length / cols);
          const avail = h * 0.66 - ban.bottom - 10;
          const ch = Math.min(64, avail / rows - 10);
          list.forEach((s, i) => {
            const col = cols === 2 ? i % 2 : 0, row = cols === 2 ? Math.floor(i / 2) : i;
            const x = cols === 2 ? w / 2 + (col ? 8 : -8 - cw) : w / 2 - cw / 2;
            const y = ban.bottom + 16 + row * (ch + 10);
            const k = ease.outBack(clamp01((t - i * 0.08) / 0.3));
            g.save();
            g.translate(x + cw / 2, y + ch / 2);
            g.scale(k, k);
            const revealNow = phase === 'reveal';
            const best = revealNow && s.got > 0 && s.got === Math.max(...list.map(x => x.got));
            panel(g, -cw / 2, -ch / 2, cw, ch, 18, best ? '#fff1c7' : '#fff', 5);
            const label = String.fromCharCode(65 + i);
            text(g, revealNow ? '' : label, -cw / 2 + 26, 1, 24, { fill: '#9a9ab0', stroke: null });
            const txt = `«${s.answer}»`;
            text(g, txt, revealNow ? -cw / 2 + 18 : -cw / 2 + 52, 1, fit(g, txt, cw - (revealNow ? 200 : 80), 22, 600), { fill: INK, stroke: null, align: 'left', weight: 600 });
            if (revealNow) {
              text(g, s.p.name, cw / 2 - 60, -ch * 0.18, 18, { fill: s.p.color, maxW: 110 });
              text(g, `${'🗳️'.repeat(Math.min(s.got, 5))}${s.got ? '' : '—'}`, cw / 2 - 60, ch * 0.22, 15, { stroke: null });
            }
            g.restore();
          });
        }

        lineup(g, w, h, alive(), total, s => ({
          mark: (phase === 'write' && s.answer) || (phase === 'vote' && s.vote) ? ' ✅' : '',
          lift: phase === 'reveal' && s.got ? Math.abs(Math.sin(total * 6)) * 10 * s.got : 0,
          mood: phase === 'reveal' ? (s.got ? 'win' : 'happy') : phase === 'write' && !s.answer ? 'focus' : 'happy',
          bubble: phase === 'write' && !s.answer ? '✍️' : '',
          score: s.score,
        }));
        fx.draw(g);
        badge(g, 24, 38, '✍️ Completa la frase', 22);
        if (left > 0) badge(g, w - 24, 38, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
      },
    };
  },
};
