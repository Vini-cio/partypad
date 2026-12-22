// Mímica navideña: one player acts out what their phone says, without speaking. The rest type their guesses.
import { text, badge, panel, INK } from './gfx.js';
import { backdrop, banner, lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { MIME } from './content.js';
import { checkGuess, normalize, shuffle } from './words.js';

const TURN_TIME = 60;
const REVEAL_TIME = 5;

function matches(guess, card) {
  const g = normalize(guess);
  if (!g) return 'no';
  let close = false;
  for (const k of [card.t, ...card.k]) {
    const nk = normalize(k);
    if (g === nk || (nk.length >= 4 && g.includes(nk))) return 'yes';
    const r = checkGuess(guess, k);
    if (r === 'yes') return 'yes';
    if (r === 'close') close = true;
  }
  return close ? 'close' : 'no';
}

export default {
  id: 'mime',
  name: 'Mímica navideña',
  emoji: '🎭',
  color: '#ff5fa2',
  cat: 'social',
  desc: 'A uno le sale algo en el móvil y lo representa sin hablar. Los demás escriben qué es. ¡Nada de sonidos!',
  controls: 'custom',
  upright: true, // people type here: no turning the phone between screens
  minPlayers: 2,

  create(api) {
    const ps = api.players.map(p => ({ p, score: 0, guessed: false, last: 0, seed: p.seed, gone: false }));
    const order = shuffle(ps);
    const turns = Math.min(8, order.length * (order.length <= 3 ? 2 : 1));
    const cards = shuffle(MIME);
    const fx = new FX();
    let turn = -1, actor = null, card = null, phase = 'act', t = 0, total = 0, feed = [], ended = false, W = 1280, skips = 0;
    const alive = () => ps.filter(s => !s.gone);
    const guessers = () => alive().filter(s => s !== actor);

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'act') {
        if (s === actor) return {
          t: 'screen', screen: 'card', open: true, title: '¡Te toca actuar! 🎭',
          card: { label: 'Representa sin hablar:', word: card.t, color: '#ff5fa2' },
          sub: 'Nada de sonidos ni de señalar cosas 🤐',
          buttons: skips < 1 ? [{ label: '🔄 Cambiar (1)', k: 'skip', color: '#9a9ab0' }] : null,
        };
        if (s.guessed) return { t: 'screen', screen: 'msg', text: `¡Acertaste! +${s.last}`, sub: `Era «${card.t}» 🎉` };
        return { t: 'screen', screen: 'guess', prompt: `¿Qué representa ${actor.p.name}?`, hint: 'Mira a tu amigo 👀 y escribe' };
      }
      return { t: 'screen', screen: 'msg', text: `Era «${card.t}»`, sub: turn + 1 < turns ? 'Siguiente turno…' : '¡Último turno!' };
    }
    const pushAll = () => { for (const s of alive()) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function startTurn() {
      do { turn++; } while (turn < turns && order[turn % order.length].gone);
      if (turn >= turns || alive().length < 2) return end();
      actor = order[turn % order.length];
      card = cards[turn % cards.length];
      phase = 'act'; t = 0; feed = []; skips = 0;
      for (const s of ps) s.guessed = false;
      sfx.bells();
      pushAll();
    }
    function endTurn() {
      if (phase !== 'act') return;
      phase = 'reveal'; t = 0;
      if (ps.some(s => s.guessed)) { sfx.finish(); fx.confetti(W, 60); } else sfx.fail();
      pushAll();
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...alive()].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts` })));
    }
    function addFeed(s, msg, kind) {
      feed.push({ name: s.p.name, color: s.p.color, msg, kind });
      if (feed.length > 3) feed.shift();
    }

    startTurn();

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || phase !== 'act') return;
        if (s === actor) {
          if (msg.k === 'skip' && skips < 1) {
            skips++;
            card = cards[(turn + turns + skips * 7) % cards.length];
            sfx.whoosh();
            api.sendTo(pid, screenFor(pid));
          }
          return;
        }
        if (msg.k !== 'guess' || s.guessed) return;
        const guess = String(msg.text || '').trim().slice(0, 40);
        if (!guess) return;
        const r = matches(guess, card);
        if (r === 'yes') {
          s.guessed = true;
          const first = !ps.some(x => x !== s && x.guessed);
          s.last = Math.max(3, Math.round(10 * (1 - t / TURN_TIME))) + (first ? 3 : 0);
          s.score += s.last;
          actor.score += 2;
          addFeed(s, '¡ha acertado! 🎉', 'ok');
          sfx.correct();
          fx.pop(W / 2, 330, `¡${s.p.name}!`, { fill: s.p.color, size: 48 });
          api.sendTo(pid, { t: 'vibrate', ms: 120 });
          api.sendTo(pid, screenFor(pid));
          if (guessers().every(x => x.guessed)) endTurn();
        } else if (r === 'close') {
          api.sendTo(pid, { t: 'toast', text: `«${guess}»: ¡casi! 🔥`, kind: 'close' });
          addFeed(s, 'está muy cerca… 🔥', 'close');
        } else {
          api.sendTo(pid, { t: 'toast', text: `«${guess}» no es`, kind: 'no' });
          addFeed(s, guess, 'no');
          sfx.wrong();
        }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (alive().length < 2) return end();
        if (s === actor) endTurn();
        else if (phase === 'act' && guessers().every(x => x.guessed)) endTurn();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'act' && t >= TURN_TIME) endTurn();
        else if (phase === 'reveal' && t >= REVEAL_TIME) startTurn();
      },
      draw(g, w, h) {
        W = w;
        backdrop(g, w, h, total, '#8a1f5a', '#7a1b50');
        if (phase === 'act') {
          banner(g, w, h, {
            title: `Turno ${turn + 1}/${turns}`, big: `🎭 ${actor.p.name} actúa`, color: actor.p.color,
            sub: `${guessers().filter(s => s.guessed).length}/${guessers().length} lo han adivinado · ¡escribid en el móvil!`, since: t, height: 190,
          });
        } else {
          banner(g, w, h, { title: '¡Era…!', big: card.t, sub: ps.some(s => s.guessed) ? '¡Bien actuado! 👏' : 'Nadie lo adivinó 😅', since: t, height: 190, color: '#ff5fa2' });
        }
        // guess feed
        feed.forEach((f, i) => {
          const y = 292 + i * 42;
          const str = `${f.name}: ${f.msg}`;
          g.globalAlpha = 0.5 + (i + 1) / feed.length * 0.5;
          const bw = Math.min(520, w * 0.5);
          panel(g, w / 2 - bw / 2, y, bw, 36, 14, f.kind === 'ok' ? '#d8ffe0' : f.kind === 'close' ? '#fff1c7' : '#fff', 3);
          text(g, str, w / 2, y + 19, 19, { fill: INK, stroke: null, maxW: bw - 24, weight: 600 });
          g.globalAlpha = 1;
        });
        lineup(g, w, h, alive(), total, s => {
          if (s === actor) return { glow: 'rgba(255,255,200,.35)', lift: phase === 'act' ? Math.abs(Math.sin(total * 4)) * 30 : 0, tilt: phase === 'act' ? Math.sin(total * 3) * 0.25 : 0, mood: 'focus', mark: ' 🎭', score: s.score };
          return { mood: s.guessed ? 'win' : 'focus', mark: s.guessed ? ' ✅' : '', bubble: phase === 'act' && !s.guessed ? '🤔' : '', score: s.score };
        });
        fx.draw(g);
        badge(g, 24, 38, '🎭 Mímica', 22);
        if (phase === 'act') {
          const left = TURN_TIME - t;
          badge(g, w - 24, 38, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
        }
      },
    };
  },
};
