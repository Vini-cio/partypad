// Palabra prohibida: two teams. One player describes a word out loud without saying the forbidden ones,
// their team shouts guesses. The other team watches the card and buzzes if a forbidden word slips out.
import { text, badge, panel, INK } from './gfx.js';
import { backdrop, lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { TABOO } from './content.js';
import { shuffle } from './words.js';

const TURN_TIME = 60;
const BREAK_TIME = 6;
const TEAMS = [{ name: 'Equipo Turrón', color: '#e8283b', icon: '🍬' }, { name: 'Equipo Polvorón', color: '#1fa463', icon: '🍪' }];

export default {
  id: 'taboo',
  name: 'Palabra prohibida',
  emoji: '🤐',
  color: '#ffcc00',
  cat: 'social',
  desc: 'Por equipos: describe la palabra sin decir las prohibidas. El otro equipo vigila y pulsa 🚨 si se te escapa.',
  controls: 'custom',
  minPlayers: 4,

  create(api) {
    const ps = shuffle(api.players.map(p => ({ p, team: 0, seed: p.seed, gone: false })));
    ps.forEach((s, i) => { s.team = i % 2; });
    const teamScore = [0, 0];
    const queues = [ps.filter(s => s.team === 0), ps.filter(s => s.team === 1)];
    const rounds = Math.max(2, Math.min(3, Math.ceil(Math.max(queues[0].length, queues[1].length) / 1)));
    const turns = rounds * 2;
    const deck = shuffle(TABOO);
    const fx = new FX();
    let turn = -1, team = 0, giver = null, card = null, ci = 0, phase = 'break', t = 0, total = 0, ended = false, W = 1280;
    let flash = null, log = [];
    const alive = () => ps.filter(s => !s.gone);

    function drawCard() { card = deck[ci++ % deck.length]; }

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      const tm = TEAMS[s.team];
      if (phase === 'break') {
        if (s === giver) return { t: 'screen', screen: 'msg', text: '¡Te toca describir! 🎤', sub: 'Prepárate… sin decir las palabras prohibidas' };
        return { t: 'screen', screen: 'msg', text: `${tm.icon} ${tm.name}`, sub: s.team === team ? `Describe ${giver.p.name}: ¡adivinad gritando!` : `Vigilad a ${giver.p.name} 👀` };
      }
      const c = { label: 'Describe:', word: card[0], list: card.slice(1), color: TEAMS[team].color };
      if (s === giver) return { t: 'screen', screen: 'card', open: true, title: '🎤 ¡Describe en voz alta!', card: c, buttons: [{ label: '✅ ¡Acertada!', k: 'ok', color: '#2ecc71' }, { label: '⏭️ Pasar', k: 'pass', color: '#9a9ab0' }] };
      if (s.team === team) return { t: 'screen', screen: 'msg', text: `¡Adivina lo que describe ${giver.p.name}!`, sub: 'Grita tus respuestas 🗣️' };
      return { t: 'screen', screen: 'card', open: true, title: `👀 Vigila a ${giver.p.name}`, card: c, buttons: [{ label: '🚨 ¡Ha dicho una prohibida!', k: 'buzz', color: '#e8283b' }] };
    }
    const pushAll = () => { for (const s of alive()) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function nextTurn() {
      turn++;
      if (turn >= turns) return end();
      team = turn % 2;
      const q = queues[team].filter(s => !s.gone);
      if (!q.length) return end();
      giver = q[Math.floor(turn / 2) % q.length];
      phase = 'break'; t = 0; log = [];
      sfx.turn();
      api.sendTo(giver.p.id, { t: 'vibrate', ms: [120, 80, 120] });
      pushAll();
    }
    function startPlay() {
      phase = 'play'; t = 0;
      drawCard();
      sfx.go();
      pushAll();
    }
    function result(kind, by) {
      const word = card[0];
      if (kind === 'ok') { teamScore[team]++; sfx.correct(); fx.pop(W / 2, 250, '+1', { fill: '#2ecc71', size: 70 }); }
      else if (kind === 'buzz') { teamScore[team] = Math.max(0, teamScore[team] - 1); sfx.buzzer(); fx.shake(14, 0.4); flash = { by, t: total }; }
      else sfx.whoosh();
      log.push({ word, kind });
      if (log.length > 3) log.shift();
      drawCard();
      pushAll();
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...alive()].sort((a, b) => teamScore[b.team] - teamScore[a.team]).map(s => ({
        id: s.p.id, score: teamScore[s.team], label: `${TEAMS[s.team].icon} ${teamScore[s.team]} pal.`,
      })));
    }

    nextTurn();

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone || phase !== 'play') return;
        if (s === giver && (msg.k === 'ok' || msg.k === 'pass')) result(msg.k);
        else if (msg.k === 'buzz' && s.team !== team) result('buzz', s);
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (!queues[0].some(x => !x.gone) || !queues[1].some(x => !x.gone)) return end();
        if (s === giver) nextTurn();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'break' && t >= BREAK_TIME) startPlay();
        else if (phase === 'play' && t >= TURN_TIME) { sfx.buzzer(); nextTurn(); }
      },
      draw(g, w, h) {
        W = w;
        backdrop(g, w, h, total, TEAMS[team].color === '#e8283b' ? '#7a2330' : '#1f6b45', TEAMS[team].color === '#e8283b' ? '#6c1f2a' : '#1b5f3d');
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        // scoreboard
        TEAMS.forEach((tm, i) => {
          const x = i ? w - 24 - 300 : 24, y = 70;
          panel(g, x, y, 300, 90, 22, i === team ? '#fff' : '#ececf4', i === team ? 7 : 4);
          text(g, `${tm.icon} ${tm.name}`, x + 150, y + 28, 22, { fill: tm.color, maxW: 280 });
          text(g, String(teamScore[i]), x + 150, y + 64, 36, { fill: INK, stroke: null });
        });
        const cx = w / 2;
        if (phase === 'break') {
          text(g, `Turno ${turn + 1}/${turns}`, cx, 100, 24, { fill: '#fff' });
          text(g, `${TEAMS[team].icon} Describe ${giver.p.name}`, cx, 240, 56, { fill: giver.p.color, maxW: w - 80 });
          text(g, `Adivina ${TEAMS[team].name} · Vigila ${TEAMS[1 - team].name}`, cx, 310, 26, { fill: '#fff', maxW: w - 80 });
          text(g, String(Math.ceil(BREAK_TIME - t)), cx, 400, 70, { fill: '#ffd34d' });
        } else {
          text(g, `🎤 ${giver.p.name} describe · ¡${TEAMS[team].name}, adivinad!`, cx, 200, 30, { fill: '#fff', maxW: w - 660 > 300 ? w - 660 : w - 80 });
          // the word stays hidden on the TV: the guessing team is looking at it
          const bw = Math.min(560, w * 0.5);
          panel(g, cx - bw / 2, 240, bw, 120, 26, '#fff', 8);
          text(g, '🤐 La palabra está en los móviles', cx, 280, 24, { fill: INK, stroke: null, maxW: bw - 30 });
          text(g, `del equipo ${TEAMS[1 - team].name.replace('Equipo ', '')}`, cx, 322, 22, { fill: '#6b6b85', stroke: null });
          log.forEach((l, i) => {
            const str = `${l.kind === 'ok' ? '✅' : l.kind === 'buzz' ? '🚨' : '⏭️'} ${l.word}`;
            badge(g, cx, 392 + i * 38, str, 19, { align: 'center', fill: l.kind === 'ok' ? '#d8ffe0' : l.kind === 'buzz' ? '#ffd6d6' : '#fff' });
          });
          if (flash && total - flash.t < 1.6) {
            g.fillStyle = `rgba(232,40,59,${0.35 * (1 - (total - flash.t) / 1.6)})`;
            g.fillRect(0, 0, w, h);
            text(g, '🚨 ¡PROHIBIDA!', cx, h * 0.42, 80, { fill: '#ff5a5f' });
            if (flash.by) text(g, `cazado por ${flash.by.p.name}`, cx, h * 0.42 + 64, 28, { fill: '#fff' });
          }
        }
        lineup(g, w, h, alive(), total, s => ({
          glow: s === giver ? 'rgba(255,255,200,.35)' : '',
          mark: ` ${TEAMS[s.team].icon}`,
          mood: s === giver ? 'focus' : s.team === team ? 'happy' : 'focus',
          lift: s === giver && phase === 'play' ? Math.abs(Math.sin(total * 5)) * 14 : 0,
          bubble: s === giver && phase === 'play' ? '🗣️' : '',
        }));
        g.restore();
        fx.draw(g);
        badge(g, 24, 38, '🤐 Palabra prohibida', 22);
        if (phase === 'play') {
          const left = TURN_TIME - t;
          badge(g, w - 24, 38, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
        }
      },
    };
  },
};
