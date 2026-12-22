// El impostor: everyone gets the same secret word except the impostor, who only knows the category.
// Players give one-word clues out loud in turns, debate, then vote on their phones.
import { text, badge, panel, sunburst, ease, clamp01, INK } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { IMPOSTOR_WORDS, checkGuess, shuffle } from './words.js';

const SEE_TIME = 25;
const CLUE_TIME = 25;
const CLUE_ROUNDS = 2;
const DEBATE_TIME = 75;
const VOTE_TIME = 35;
const REVEAL_TIME = 5;
const GUESS_TIME = 30;
const RESULT_TIME = 8;
const pick = a => a[Math.floor(Math.random() * a.length)];

export default {
  id: 'impostor',
  name: 'El impostor navideño',
  emoji: '🕵️',
  color: '#ff6fb5',
  desc: 'Todos tienen la misma palabra secreta… menos el impostor. Dad pistas en voz alta y votad quién es.',
  controls: 'custom',
  upright: true, // people type here: no turning the phone between screens
  minPlayers: 3,

  create(api) {
    const ps = api.players.map(p => ({ p, seen: false, ready: false, vote: null, gone: false, seed: p.seed }));
    const imp = pick(ps);
    const set = pick(IMPOSTOR_WORDS);
    const word = pick(set.words);
    const order = shuffle(ps);
    if (order[0] === imp) [order[0], order[1]] = [order[1], order[0]]; // the impostor never opens
    const fx = new FX();
    let phase = 'see', t = 0, total = 0, round = 0, idx = 0;
    let ejected = null, tally = new Map(), outcome = null, impGuess = '', ended = false, flew = false;
    const spots = new Map(); // pid → [x, y] from the last frame, for effects

    const alive = () => ps.filter(s => !s.gone);
    const speaker = () => order[idx];

    function card(s) {
      return s === imp
        ? { label: 'Eres el…', word: '🕵️ IMPOSTOR', sub: `Categoría: ${set.cat}. ¡Disimula!`, color: '#e8283b' }
        : { label: 'Tu palabra secreta', word, sub: `Categoría: ${set.cat}`, color: '#1f9d55' };
    }

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      const c = card(s);
      if (phase === 'see') {
        return { t: 'screen', screen: 'card', title: 'Mira tu carta en secreto 🤫', card: c, button: s.seen ? null : { label: '👍 Ya la he visto', k: 'seen' }, sub: s.seen ? 'Esperando al resto…' : '' };
      }
      if (phase === 'clues') {
        const sp = speaker();
        return sp === s
          ? { t: 'screen', screen: 'card', title: '¡Te toca! Di UNA palabra relacionada en voz alta 🗣️', card: c, button: { label: '✅ Ya he dicho mi pista', k: 'done' } }
          : { t: 'screen', screen: 'card', title: `Turno de ${sp.p.name} 👂`, card: c, sub: 'Escucha su pista' };
      }
      if (phase === 'debate') {
        const n = alive().filter(x => x.ready).length;
        return { t: 'screen', screen: 'card', title: '¡Debatid! ¿Quién es el impostor?', card: c, button: s.ready ? null : { label: '🗳️ Quiero votar ya', k: 'ready' }, sub: `${n}/${alive().length} quieren votar` };
      }
      if (phase === 'vote') {
        if (s.vote) return { t: 'screen', screen: 'msg', text: 'Voto enviado ✅', sub: 'Esperando al resto…' };
        return { t: 'screen', screen: 'vote', title: '¿Quién es el impostor?', options: alive().filter(x => x !== s).map(x => ({ id: x.p.id, name: x.p.name, color: x.p.color })) };
      }
      if (phase === 'reveal') return { t: 'screen', screen: 'msg', text: 'Contando votos… 🥁', sub: 'Mira la tele 📺' };
      if (phase === 'guess') {
        return s === imp
          ? { t: 'screen', screen: 'guess', prompt: '¡Te han pillado! Última oportunidad: ¿cuál era la palabra?', hint: `Categoría: ${set.cat}` }
          : { t: 'screen', screen: 'msg', text: '¡Pillado! 🎯', sub: `${imp.p.name} intenta adivinar la palabra…` };
      }
      const crew = outcome === 'crew';
      const mine = s === imp ? !crew : crew;
      return { t: 'screen', screen: 'msg', text: mine ? '¡Has ganado! 🎉' : 'Has perdido 😅', sub: `Impostor: ${imp.p.name} · palabra: «${word}»` };
    }

    function pushAll() {
      for (const s of ps) if (!s.gone) api.sendTo(s.p.id, screenFor(s.p.id));
    }

    function go(next) {
      phase = next; t = 0;
      pushAll();
    }

    // Ding-dong on the TV and a double buzz on the phone of whoever speaks now.
    function announce() {
      sfx.turn();
      const sp = speaker();
      if (sp) api.sendTo(sp.p.id, { t: 'vibrate', ms: [120, 80, 120] });
    }

    function startClues() {
      go('clues');
      announce();
    }

    function nextClue() {
      do {
        idx++;
        if (idx >= order.length) { idx = 0; round++; }
      } while (round < CLUE_ROUNDS && order[idx].gone);
      if (round >= CLUE_ROUNDS) { sfx.bells(); go('debate'); return; }
      go('clues');
      announce();
    }

    function countVotes() {
      tally = new Map();
      for (const s of alive()) if (s.vote) tally.set(s.vote, (tally.get(s.vote) || 0) + 1);
      const max = Math.max(0, ...tally.values());
      const top = [...tally].filter(([, n]) => n === max).map(([id]) => id);
      ejected = max > 0 && top.length === 1 ? ps.find(s => s.p.id === top[0]) : null;
      sfx.reveal();
      go('reveal');
    }

    function result(o) {
      outcome = o;
      if (o === 'crew') sfx.correct(); else sfx.fail();
      go('result');
    }

    function end() {
      if (ended) return;
      ended = true;
      const votedImp = s => s.vote === imp.p.id;
      const rows = alive().map(s => {
        if (s === imp) {
          const won = outcome === 'impostor';
          return { id: s.p.id, pts: won ? (ejected === imp ? 3 : 4) : 0, label: won ? '🕵️ Impostor · ¡ganó!' : '🕵️ Impostor · pillado' };
        }
        if (outcome === 'crew') return { id: s.p.id, pts: votedImp(s) ? 3 : 2, label: votedImp(s) ? 'Votó al impostor ✅' : 'Grupo ganador' };
        return { id: s.p.id, pts: votedImp(s) ? 1 : 0, label: votedImp(s) ? 'Votó al impostor' : 'Engañado 🙈' };
      });
      api.finish(rows.sort((a, b) => b.pts - a.pts));
    }

    return {
      screenFor,

      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (phase === 'see' && msg.k === 'seen' && !s.seen) {
          s.seen = true;
          api.sendTo(pid, screenFor(pid));
          if (alive().every(x => x.seen)) startClues();
        } else if (phase === 'clues' && msg.k === 'done' && speaker() === s) {
          nextClue();
        } else if (phase === 'debate' && msg.k === 'ready' && !s.ready) {
          s.ready = true;
          sfx.vote();
          if (alive().filter(x => x.ready).length > alive().length / 2) { sfx.bells(); go('vote'); }
          else pushAll();
        } else if (phase === 'vote' && msg.k === 'vote' && !s.vote) {
          const target = alive().find(x => x.p.id === msg.id && x !== s);
          if (!target) return;
          s.vote = target.p.id;
          sfx.vote();
          api.sendTo(pid, screenFor(pid));
          if (alive().every(x => x.vote)) countVotes();
        } else if (phase === 'guess' && msg.k === 'guess' && s === imp) {
          impGuess = String(msg.text || '').trim().slice(0, 40);
          result(checkGuess(impGuess, word) === 'yes' ? 'impostor' : 'crew');
        }
      },

      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (s === imp) { if (!outcome) result('crew'); return; }
        if (alive().length < 3 && !outcome) { result('impostor'); return; }
        if (phase === 'clues' && speaker() === s) nextClue();
        else if (phase === 'see' && alive().every(x => x.seen)) startClues();
        else if (phase === 'vote' && alive().every(x => x.vote)) countVotes();
      },

      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'see' && t >= SEE_TIME) startClues();
        else if (phase === 'clues' && t >= CLUE_TIME) nextClue();
        else if (phase === 'debate' && t >= DEBATE_TIME) { sfx.bells(); go('vote'); }
        else if (phase === 'vote' && t >= VOTE_TIME) countVotes();
        else if (phase === 'reveal' && t >= 2 && ejected && !flew) {
          flew = true;
          sfx.whoosh();
          const at = spots.get(ejected.p.id);
          if (at) fx.burst(at[0], at[1], { n: 24, colors: [ejected.p.color, '#fff'], speed: 420, size: 9 });
        } else if (phase === 'reveal' && t >= REVEAL_TIME) {
          if (ejected === imp) go('guess');
          else result('impostor');
        } else if (phase === 'guess' && t >= GUESS_TIME) result('crew');
        else if (phase === 'result' && t >= RESULT_TIME) end();
      },

      draw(g, w, h) {
        const bad = phase === 'result' && outcome === 'impostor';
        sunburst(g, w / 2, h * 0.34, Math.hypot(w, h), 22, bad ? '#8e1b2b' : '#3b2a6b', bad ? '#7a1424' : '#33245e', total * 0.06);

        // banner
        const bw = Math.min(w * 0.76, 860), bh = Math.min(h * 0.34, 230);
        const cx = w / 2, cy = 90 + bh / 2;
        let title = '', big = '', sub = '', bigColor = INK;
        const left = (lim) => `⏱ ${Math.max(0, Math.ceil(lim - t))}`;
        if (phase === 'see') {
          title = 'Mirad vuestra carta en secreto 🤫';
          big = `${alive().filter(s => s.seen).length}/${alive().length} listos`;
          sub = `Categoría: ${set.cat}`;
        } else if (phase === 'clues') {
          title = `Ronda de pistas ${round + 1}/${CLUE_ROUNDS} · ${left(CLUE_TIME)}`;
          big = `Turno de ${speaker().p.name}`;
          bigColor = speaker().p.color;
          sub = 'Di UNA palabra relacionada con la palabra secreta';
        } else if (phase === 'debate') {
          title = `¡A debatir! · ${left(DEBATE_TIME)}`;
          big = '¿Quién es el impostor?';
          sub = `${alive().filter(s => s.ready).length}/${alive().length} quieren votar ya`;
        } else if (phase === 'vote') {
          title = `¡A votar en el móvil! 🗳️ · ${left(VOTE_TIME)}`;
          big = `${alive().filter(s => s.vote).length}/${alive().length} votos`;
          sub = 'Elige quién crees que es el impostor';
        } else if (phase === 'reveal') {
          title = 'Resultado de la votación';
          if (t < 2) { big = '🥁 …'; sub = 'Contando votos'; }
          else if (ejected) { big = `¡${ejected.p.name} fuera!`; bigColor = ejected.p.color; sub = ejected === imp ? '…y era el impostor 😱' : '…y era inocente 😬'; }
          else { big = '¡Empate!'; sub = 'Nadie sale… el impostor se escapa'; }
        } else if (phase === 'guess') {
          title = `¡${imp.p.name} era el impostor! 🎯 · ${left(GUESS_TIME)}`;
          big = '¿Adivinará la palabra?';
          bigColor = imp.p.color;
          sub = 'Si la acierta, ¡gana igualmente!';
        } else {
          title = `Impostor: ${imp.p.name} · Palabra: «${word}»`;
          big = outcome === 'crew' ? '¡Gana el grupo! 🎉' : '¡Gana el impostor! 😈';
          bigColor = outcome === 'crew' ? '#1f9d55' : '#e8283b';
          sub = impGuess ? `Dijo «${impGuess}»` : '';
        }
        const k = ease.outBack(clamp01(t / 0.35));
        g.save();
        g.translate(cx, cy);
        g.scale(k, k);
        panel(g, -bw / 2, -bh / 2, bw, bh, 32, '#fff', 9);
        text(g, title, 0, -bh * 0.32, Math.min(24, bh * 0.12), { fill: '#6b6b85', stroke: null, maxW: bw - 50, weight: 600 });
        text(g, big, 0, -bh * 0.02, Math.min(64, bh * 0.3), { fill: bigColor, stroke: bigColor === INK ? null : INK, maxW: bw - 60, line: 8 });
        if (sub) text(g, sub, 0, bh * 0.3, Math.min(22, bh * 0.11), { fill: '#6b6b85', stroke: null, maxW: bw - 50, weight: 600 });
        g.restore();

        // floor and players
        const floor = h * 0.88;
        g.fillStyle = '#7a4b2a';
        g.fillRect(0, floor - 8, w, h - floor + 8);
        g.fillStyle = INK;
        g.fillRect(0, floor - 12, w, 6);
        const list = alive();
        const n = Math.max(1, list.length);
        const slot = Math.min(190, (w - 60) / n);
        const r = Math.min(46, slot * 0.28);
        list.forEach((s, i) => {
          const x = w / 2 + (i - (n - 1) / 2) * slot;
          const isSpeaker = phase === 'clues' && speaker() === s;
          const showImp = (phase === 'guess' || phase === 'result') && s === imp;
          let lift = 0, tilt = 0, alpha = 1, mood = 'happy';
          if (isSpeaker) { lift = Math.abs(Math.sin(total * 5)) * r * 0.5; mood = 'focus'; }
          if (phase === 'reveal' && ejected === s && t > 2) {
            const e = (t - 2) / 1.2;
            lift = ease.inOut(clamp01(e)) * h; tilt = e * 8; mood = 'dizzy';
          }
          spots.set(s.p.id, [x, floor - r]);
          if (showImp) mood = outcome === 'impostor' ? 'win' : 'sad';
          if (phase === 'result' && s !== imp) mood = outcome === 'crew' ? 'win' : 'sad';
          if (isSpeaker) {
            g.fillStyle = 'rgba(255,255,220,.25)';
            g.beginPath();
            g.moveTo(x - 20, cy + bh / 2 + 14); g.lineTo(x + 20, cy + bh / 2 + 14); g.lineTo(x + r * 2.2, floor); g.lineTo(x - r * 2.2, floor);
            g.fill();
          }
          if (showImp) {
            g.fillStyle = 'rgba(255,60,80,.35)';
            g.beginPath();
            g.arc(x, floor - r, r * 2, 0, Math.PI * 2);
            g.fill();
          }
          drawBuddy(g, x, floor - 6, r, s.p.color, { t: total, seed: s.seed, style: s.p.style, img: s.p.img, lift, tilt, alpha, mood, crown: phase === 'result' && ((s === imp) === (outcome === 'impostor')) });
          if (mood === 'dizzy' && lift < h * 0.2) drawDizzy(g, x, floor - 6 - lift - r * 2.4, r, total);
          if (isSpeaker) {
            panel(g, x + r * 0.6, floor - r * 3.4 - lift, 56, 44, 18, '#fff', 4);
            text(g, '💬', x + r * 0.6 + 28, floor - r * 3.4 - lift + 22, 26, { stroke: null });
          }
          const mark = (phase === 'see' && s.seen) || (phase === 'debate' && s.ready) || (phase === 'vote' && s.vote) ? ' ✅' : '';
          text(g, s.p.name + mark, x, floor + 30, Math.min(22, slot * 0.15), { fill: s.p.color, maxW: slot - 6 });
          // votes received, shown as the voters' colours
          if ((phase === 'reveal' && t > 1) || phase === 'guess' || phase === 'result') {
            const voters = list.filter(v => v.vote === s.p.id);
            voters.forEach((v, j) => {
              const vx = x - ((voters.length - 1) * 16) / 2 + j * 16;
              g.beginPath();
              g.arc(vx, floor - r * 3.45, 9, 0, Math.PI * 2);
              g.fillStyle = v.p.color;
              g.fill();
              g.lineWidth = 3;
              g.strokeStyle = INK;
              g.stroke();
            });
          }
        });

        fx.draw(g);
        badge(g, 24, 42, '🕵️ El impostor', 24);
      },
    };
  },
};
