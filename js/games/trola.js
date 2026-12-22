// ¿Verdad o trola?: each player writes a Christmas anecdote, true or made up. Then the stories appear
// one by one without names and everybody votes whether it is true. Fooling people scores.
import { text, badge, panel, INK } from './gfx.js';
import { backdrop, banner, lineup, wrap } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { shuffle } from './words.js';

const WRITE_TIME = 90;
const VOTE_TIME = 25;
const REVEAL_TIME = 6;

export default {
  id: 'trola',
  name: '¿Verdad o trola?',
  emoji: '🤥',
  color: '#00b8a9',
  cat: 'social',
  desc: 'Cada uno escribe una anécdota navideña, verdadera o inventada. Los demás votan si es verdad. ¡Engaña para ganar!',
  controls: 'custom',
  upright: true, // people type here: no turning the phone between screens
  minPlayers: 3,

  create(api) {
    const ps = api.players.map(p => ({ p, score: 0, story: null, truth: null, vote: null, seed: p.seed, gone: false }));
    const fx = new FX();
    let phase = 'write', t = 0, total = 0, queue = [], si = 0, ended = false;
    const alive = () => ps.filter(s => !s.gone);
    const cur = () => queue[si];

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'write') {
        if (!s.story) return { t: 'screen', screen: 'guess', prompt: 'Cuenta algo que te pasó en unas Navidades… ¡o invéntatelo!', hint: 'Una frase corta. Luego dirás si es verdad o trola.', placeholder: 'Una vez en Nochebuena…', button: 'Siguiente', long: true };
        if (s.truth === null) return { t: 'screen', screen: 'pads', title: '¿Lo que has escrito es…?', sub: `«${s.story}»`, lock: true, pads: [{ label: 'Verdad', color: '#2ecc71', icon: '✅' }, { label: 'Trola', color: '#e8283b', icon: '🤥' }] };
        return { t: 'screen', screen: 'msg', text: '¡Listo! 🤫', sub: 'Esperando al resto…' };
      }
      const c = cur();
      if (phase === 'vote') {
        if (c === s) return { t: 'screen', screen: 'msg', text: '¡Es tu historia! 😏', sub: 'Pon cara de póker…' };
        if (s.vote !== null) return { t: 'screen', screen: 'msg', text: 'Voto enviado ✅', sub: 'Esperando al resto…' };
        return { t: 'screen', screen: 'pads', title: '¿Verdad o trola?', sub: `«${c.story}»`, lock: true, pads: [{ label: 'Verdad', color: '#2ecc71', icon: '✅' }, { label: 'Trola', color: '#e8283b', icon: '🤥' }] };
      }
      if (c === s) {
        const fooled = alive().filter(x => x !== c && x.vote !== null && x.vote !== c.truth).length;
        return { t: 'screen', screen: 'msg', text: fooled ? `¡Engañaste a ${fooled}! 😈` : 'No engañaste a nadie 😅', sub: `+${fooled * 100}` };
      }
      const ok = s.vote === c.truth;
      return { t: 'screen', screen: 'msg', text: s.vote === null ? '⏱ No votaste' : ok ? '¡Acertaste! +100' : '¡Te la colaron! 🙈', sub: `Era ${c.truth ? 'VERDAD' : 'TROLA'} · de ${c.p.name}` };
    }
    const pushAll = () => { for (const s of alive()) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function startVoting() {
      queue = shuffle(alive().filter(s => s.story && s.truth !== null));
      if (queue.length < 1) return end();
      si = 0;
      openStory();
    }

    function openStory() {
      phase = 'vote'; t = 0;
      for (const s of ps) s.vote = null;
      sfx.drum();
      pushAll();
    }

    function revealStory() {
      phase = 'reveal'; t = 0;
      const c = cur();
      let fooled = 0;
      for (const s of alive()) {
        if (s === c || s.vote === null) continue;
        if (s.vote === c.truth) s.score += 100;
        else fooled++;
      }
      c.score += fooled * 100;
      sfx.reveal();
      if (c.truth) fx.confetti(1280, 40);
      pushAll();
    }

    function nextStory() {
      si++;
      while (si < queue.length && queue[si].gone) si++;
      if (si >= queue.length) return end();
      openStory();
    }

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...alive()].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts` })));
    }

    const voters = () => alive().filter(s => s !== cur());

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (phase === 'write') {
          if (msg.k === 'guess' && !s.story) {
            const a = String(msg.text || '').trim().slice(0, 140);
            if (!a) return;
            s.story = a;
          } else if (msg.k === 'pad' && s.story && s.truth === null) {
            s.truth = (msg.i | 0) === 0;
            sfx.vote();
          } else return;
          api.sendTo(pid, screenFor(pid));
          if (alive().every(x => x.truth !== null)) startVoting();
        } else if (phase === 'vote' && msg.k === 'pad' && s !== cur() && s.vote === null) {
          s.vote = (msg.i | 0) === 0;
          sfx.vote();
          api.sendTo(pid, screenFor(pid));
          if (voters().every(x => x.vote !== null)) revealStory();
        }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (alive().length < 2) return end();
        if (phase === 'write' && alive().every(x => x.truth !== null)) startVoting();
        else if (phase === 'vote' && cur() === s) nextStory();
        else if (phase === 'vote' && voters().every(x => x.vote !== null)) revealStory();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'write' && t >= WRITE_TIME) startVoting();
        else if (phase === 'vote' && t >= VOTE_TIME) revealStory();
        else if (phase === 'reveal' && t >= REVEAL_TIME) nextStory();
      },
      draw(g, w, h) {
        backdrop(g, w, h, total, '#1f6f6a', '#1b625e');
        const c = cur();
        let left = 0;
        if (phase === 'write') {
          left = WRITE_TIME - t;
          banner(g, w, h, { title: '¡Escribid en el móvil!', big: 'Una anécdota navideña…', sub: `…verdadera o inventada · ${alive().filter(s => s.truth !== null).length}/${alive().length} listos`, since: t });
        } else {
          left = phase === 'vote' ? VOTE_TIME - t : 0;
          const bw = Math.min(w * 0.84, 980), bh = 230, top = 76;
          panel(g, w / 2 - bw / 2, top, bw, bh, 30, '#fff', 9);
          text(g, `Historia ${si + 1}/${queue.length}`, w / 2, top + 30, 20, { fill: '#6b6b85', stroke: null, weight: 600 });
          const size = c.story.length > 90 ? 28 : 34;
          const lines = wrap(g, `«${c.story}»`, bw - 80, size).slice(0, 4);
          lines.forEach((l, i) => text(g, l, w / 2, top + bh / 2 + 6 + (i - (lines.length - 1) / 2) * size * 1.2, size, { fill: INK, stroke: null }));
          if (phase === 'reveal') {
            const isTrue = c.truth;
            g.save();
            g.translate(w / 2 + bw / 2 - 90, top + bh - 10);
            g.rotate(-0.15);
            panel(g, -95, -32, 190, 64, 16, isTrue ? '#2ecc71' : '#e8283b', 6);
            text(g, isTrue ? '¡VERDAD!' : '¡TROLA!', 0, 2, 32);
            g.restore();
            text(g, `Lo escribió ${c.p.name}`, w / 2, top + bh + 36, 26, { fill: c.p.color });
          } else {
            text(g, `${voters().filter(s => s.vote !== null).length}/${voters().length} han votado`, w / 2, top + bh + 36, 22, { fill: '#fff' });
          }
        }
        lineup(g, w, h, alive(), total, s => {
          if (phase === 'write') return { mark: s.truth !== null ? ' ✅' : '', bubble: s.truth === null ? '✍️' : '', mood: 'focus', score: s.score };
          if (phase === 'vote') return { mark: s !== c && s.vote !== null ? ' ✅' : '', mood: s === c ? 'happy' : 'focus', score: s.score };
          if (s === c) return { mood: 'win', glow: 'rgba(255,255,200,.3)', lift: Math.abs(Math.sin(total * 5)) * 14, score: s.score };
          const ok = s.vote === c.truth;
          return { mood: s.vote === null ? 'happy' : ok ? 'win' : 'dizzy', bubble: s.vote === null ? '' : s.vote ? '✅' : '🤥', dizzy: s.vote !== null && !ok, score: s.score };
        });
        fx.draw(g);
        badge(g, 24, 38, '🤥 ¿Verdad o trola?', 22);
        if (left > 0) badge(g, w - 24, 38, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
      },
    };
  },
};
