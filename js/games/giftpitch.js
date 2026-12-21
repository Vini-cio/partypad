// Amigo invisible de mentira: everyone gets an absurd gift in secret and, in turns, sells it out loud
// as the best present ever. Then everybody votes for the best pitch.
import { text, badge, panel, INK } from './gfx.js';
import { backdrop, banner, lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { SILLY_GIFTS } from './content.js';
import { shuffle } from './words.js';

const READ_TIME = 15;
const PITCH_TIME = 30;
const VOTE_TIME = 30;
const REVEAL_TIME = 8;

export default {
  id: 'giftpitch',
  name: 'Amigo invisible de mentira',
  emoji: '🎁',
  color: '#e8283b',
  cat: 'social',
  desc: 'Te toca un regalo absurdo en secreto. Véndelo en voz alta como el mejor regalo del mundo. ¡Votad al mejor vendedor!',
  controls: 'custom',
  minPlayers: 3,

  create(api) {
    const gifts = shuffle(SILLY_GIFTS);
    const ps = api.players.map((p, i) => ({ p, gift: gifts[i % gifts.length], score: 0, vote: null, got: 0, seed: p.seed, gone: false }));
    const order = shuffle(ps);
    const fx = new FX();
    let phase = 'read', t = 0, total = 0, turn = -1, ended = false, W = 1280;
    const alive = () => ps.filter(s => !s.gone);
    const speaker = () => order[turn];

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      const card = { label: 'Tu regalo es:', word: s.gift, color: '#e8283b' };
      if (phase === 'read') return { t: 'screen', screen: 'card', title: '🤫 Tu regalo secreto', card, sub: 'Piensa cómo venderlo como el mejor regalo del mundo' };
      if (phase === 'pitch') {
        if (s === speaker()) return { t: 'screen', screen: 'card', open: true, title: '🎤 ¡Te toca!', card, sub: 'Véndelo en voz alta. ¡Exagera!', buttons: [{ label: '✅ He terminado', k: 'done', color: '#2ecc71' }] };
        return { t: 'screen', screen: 'card', title: `🎤 Habla ${speaker().p.name}`, card, sub: 'Escucha… y prepara tu discurso' };
      }
      if (phase === 'vote') {
        if (s.vote) return { t: 'screen', screen: 'msg', text: 'Voto enviado ✅', sub: 'Esperando al resto…' };
        return { t: 'screen', screen: 'vote', title: '¿Quién vendió mejor su regalo?', cols: 1, options: alive().filter(x => x !== s).map(x => ({ id: x.p.id, name: `${x.p.name}: ${x.gift}`, color: x.p.color })) };
      }
      return { t: 'screen', screen: 'msg', text: s.got ? `¡${s.got} voto${s.got > 1 ? 's' : ''}! 🎉` : 'Sin votos 😅', sub: 'Mira la tele 📺' };
    }
    const pushAll = () => { for (const s of alive()) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function nextSpeaker() {
      do { turn++; } while (turn < order.length && order[turn].gone);
      if (turn >= order.length) return toVote();
      phase = 'pitch'; t = 0;
      sfx.turn();
      api.sendTo(speaker().p.id, { t: 'vibrate', ms: [120, 80, 120] });
      pushAll();
    }
    function toVote() {
      phase = 'vote'; t = 0;
      sfx.bells();
      pushAll();
    }
    function toReveal() {
      phase = 'reveal'; t = 0;
      for (const s of ps) s.got = 0;
      for (const s of alive()) if (s.vote) { const a = ps.find(x => x.p.id === s.vote); if (a) a.got++; }
      for (const s of ps) s.score = s.got;
      sfx.fanfare();
      fx.confetti(W, 120);
      pushAll();
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...alive()].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} voto${s.score === 1 ? '' : 's'}` })));
    }

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (phase === 'pitch' && msg.k === 'done' && s === speaker() && t > 3) nextSpeaker();
        else if (phase === 'vote' && msg.k === 'vote' && !s.vote) {
          const target = alive().find(x => x.p.id === msg.id && x !== s);
          if (!target) return;
          s.vote = target.p.id;
          sfx.vote();
          api.sendTo(pid, screenFor(pid));
          if (alive().every(x => x.vote)) toReveal();
        }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (alive().length < 2) return end();
        if (phase === 'pitch' && s === speaker()) nextSpeaker();
        else if (phase === 'vote' && alive().every(x => x.vote)) toReveal();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'read' && t >= READ_TIME) nextSpeaker();
        else if (phase === 'pitch' && t >= PITCH_TIME) nextSpeaker();
        else if (phase === 'vote' && t >= VOTE_TIME) toReveal();
        else if (phase === 'reveal' && t >= REVEAL_TIME) end();
      },
      draw(g, w, h) {
        W = w;
        backdrop(g, w, h, total, '#8a1f2a', '#7a1b25');
        let left = 0;
        if (phase === 'read') {
          left = READ_TIME - t;
          banner(g, w, h, { title: 'Mirad vuestro regalo en el móvil 🤫', big: '🎁 Amigo invisible de mentira', sub: 'Luego cada uno lo venderá en voz alta como el mejor regalo del mundo', since: t });
        } else if (phase === 'pitch') {
          left = PITCH_TIME - t;
          const s = speaker();
          banner(g, w, h, { title: `Turno ${turn + 1}/${order.length} · ¡en voz alta!`, big: `🎤 ${s.p.name}`, color: s.p.color, sub: `presenta: «${s.gift}»`, since: t });
        } else if (phase === 'vote') {
          left = VOTE_TIME - t;
          banner(g, w, h, { title: '¡A votar en el móvil!', big: '¿Quién lo vendió mejor?', sub: `${alive().filter(s => s.vote).length}/${alive().length} votos`, since: t });
        } else {
          const best = Math.max(...alive().map(s => s.got));
          const win = alive().filter(s => s.got === best);
          banner(g, w, h, { title: '🏆 Mejor vendedor', big: win.map(s => s.p.name).join(' y '), color: win[0]?.p.color || INK, sub: win.map(s => `«${s.gift}»`).join(' · '), since: t });
        }
        lineup(g, w, h, alive(), total, s => {
          if (phase === 'pitch' && s === speaker()) return { glow: 'rgba(255,255,200,.35)', lift: Math.abs(Math.sin(total * 5)) * 18, mood: 'win', bubble: '🎤' };
          if (phase === 'reveal') return { mood: s.got ? 'win' : 'happy', score: s.got, lift: s.got ? Math.abs(Math.sin(total * 6)) * 8 * s.got : 0 };
          if (phase === 'vote') return { mark: s.vote ? ' ✅' : '' };
          return { mood: 'happy', bubble: phase === 'read' ? '🎁' : '' };
        });
        fx.draw(g);
        badge(g, 24, 38, '🎁 Amigo invisible', 22);
        if (left > 0) badge(g, w - 24, 38, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 8 ? '#ff5a5f' : '#ffd34d' });
      },
    };
  },
};
