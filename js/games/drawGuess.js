// Pinturillo: one player draws on the phone, the strokes appear live on the TV,
// and everyone else types guesses on theirs.
import { text, badge, panel, roundRect, sunburst, ease, clamp01, INK, fit } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { DRAW_WORDS, checkGuess, shuffle } from './words.js';
import { clamp } from '../net.js';

const TURN_TIME = 80;
const REVEAL_TIME = 5;
const MAX_POINTS = 30000; // points of ink per drawing, to keep messages small

const safeColor = c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#1d1d2b');
function cleanPts(p) {
  if (!Array.isArray(p)) return [];
  const out = [];
  for (let i = 0; i + 1 < p.length && i < 800; i += 2) out.push(clamp(+p[i] || 0, 0, 1), clamp(+p[i + 1] || 0, 0, 1));
  return out;
}

export default {
  id: 'draw',
  name: 'Pinturillo navideño',
  emoji: '🎨',
  color: '#b46bff',
  desc: 'Uno dibuja en su móvil y los demás adivinan escribiendo. ¡Cuanto antes aciertes, más puntos!',
  controls: 'custom',
  upright: true, // people type here: no turning the phone between screens
  minPlayers: 2,
  snow: false,

  create(api) {
    const ps = api.players.map(p => ({ p, score: 0, guessed: false, last: 0, gone: false, seed: p.seed }));
    const order = shuffle(ps);
    const turns = Math.min(8, order.length * (order.length <= 3 ? 2 : 1));
    const words = shuffle(DRAW_WORDS);
    const fx = new FX();
    let turn = -1, drawer = null, word = '', phase = 'draw', t = 0, total = 0;
    let strokes = [], nPts = 0, feed = [], reveal = [], ended = false, lay = null;

    const guessers = () => ps.filter(s => s !== drawer && !s.gone);

    function startTurn() {
      do { turn++; } while (turn < turns && order[turn % order.length].gone);
      if (turn >= turns || ps.filter(s => !s.gone).length < 2) return end();
      drawer = order[turn % order.length];
      word = words[turn % words.length];
      phase = 'draw'; t = 0; strokes = []; nPts = 0; feed = [];
      for (const s of ps) s.guessed = false;
      reveal = shuffle([...word].map((c, i) => i).filter(i => word[i] !== ' '));
      pushAll();
      sfx.bells();
    }

    function endTurn() {
      if (phase !== 'draw') return;
      phase = 'reveal'; t = 0;
      if (ps.some(s => s.guessed)) { sfx.finish(); if (lay) fx.burst(lay.bx + lay.bw / 2, lay.by + lay.bh / 2, { n: 40, colors: ['#ff5a5f', '#2ecc71', '#ffd34d', '#fff'], speed: 500, size: 10, shape: 'rect', life: 1.2 }); }
      else sfx.fail();
      pushAll();
    }

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].filter(s => !s.gone).sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts` })));
    }

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'draw' && drawer) {
        if (s === drawer) return { t: 'screen', screen: 'draw', word: word.toUpperCase(), time: Math.max(0, Math.round(TURN_TIME - t)) };
        if (s.guessed) return { t: 'screen', screen: 'msg', text: `¡Acertaste! +${s.last}`, sub: `Era «${word}» 🎉` };
        return { t: 'screen', screen: 'guess', prompt: `¿Qué dibuja ${drawer.p.name}?`, hint: 'Mira la tele 📺 y escribe tu respuesta' };
      }
      return { t: 'screen', screen: 'msg', text: `Era «${word}»`, sub: turn + 1 < turns ? 'Siguiente turno…' : '¡Último turno!' };
    }

    function pushAll() {
      for (const s of ps) if (!s.gone) api.sendTo(s.p.id, screenFor(s.p.id));
    }

    function addFeed(s, msg, kind) {
      feed.push({ name: s.p.name, color: s.p.color, msg, kind, t: total });
      if (feed.length > 6) feed.shift();
    }

    startTurn(); // screens are sent when the countdown ends

    return {
      screenFor,

      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || phase !== 'draw') return;
        if (s === drawer) {
          if (msg.k === 'stroke' && nPts < MAX_POINTS) {
            const pts = cleanPts(msg.p);
            strokes.push({ id: msg.id | 0, c: safeColor(msg.c), w: clamp(+msg.w || 0.01, 0.003, 0.08), pts });
            nPts += pts.length;
          } else if (msg.k === 'pts' && nPts < MAX_POINTS) {
            for (let i = strokes.length - 1; i >= 0; i--) {
              if (strokes[i].id === (msg.id | 0)) {
                const pts = cleanPts(msg.p);
                strokes[i].pts.push(...pts);
                nPts += pts.length;
                break;
              }
            }
          } else if (msg.k === 'clear') {
            strokes = []; nPts = 0;
          } else if (msg.k === 'undo') {
            strokes.pop();
          }
          return;
        }
        if (msg.k !== 'guess' || s.guessed) return;
        const guess = String(msg.text || '').trim().slice(0, 40);
        if (!guess) return;
        const r = checkGuess(guess, word);
        if (r === 'yes') {
          s.guessed = true;
          const first = !ps.some(x => x !== s && x.guessed);
          s.last = Math.max(3, Math.round(10 * (1 - t / TURN_TIME))) + (first ? 3 : 0);
          s.score += s.last;
          drawer.score += 2;
          addFeed(s, '¡ha acertado! 🎉', 'ok');
          sfx.correct();
          if (lay) fx.pop(lay.bx + lay.bw / 2, lay.by + lay.bh * 0.4, `¡${s.p.name}!`, { fill: s.p.color, size: 48 });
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
        if (ps.filter(s => !s.gone).length < 2) return end();
        if (s === drawer) endTurn();
        else if (phase === 'draw' && guessers().every(x => x.guessed)) endTurn();
      },

      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'draw' && t >= TURN_TIME) endTurn();
        else if (phase === 'reveal' && t >= REVEAL_TIME) startTurn();
      },

      draw(g, w, h) {
        sunburst(g, w / 2, h / 2, Math.hypot(w, h), 24, '#1f7a4d', '#1b6d44', total * 0.05);

        // board (4:3, like the phone)
        const side = Math.min(320, w * 0.27);
        const bw = Math.min(w - side - 70, (h - 190) * 4 / 3);
        const bh = bw * 3 / 4;
        const bx = 24 + (w - side - 48 - bw) / 2, by = 88;
        lay = { bx, by, bw, bh };
        panel(g, bx - 10, by - 10, bw + 20, bh + 20, 22, '#c98a4b', 8);
        g.fillStyle = '#fff';
        g.fillRect(bx, by, bw, bh);
        g.save();
        g.beginPath();
        g.rect(bx, by, bw, bh);
        g.clip();
        g.lineCap = 'round';
        g.lineJoin = 'round';
        for (const st of strokes) {
          const p = st.pts;
          if (p.length < 2) continue;
          g.strokeStyle = st.c;
          g.fillStyle = st.c;
          g.lineWidth = st.w * bw;
          if (p.length === 2) {
            g.beginPath();
            g.arc(bx + p[0] * bw, by + p[1] * bh, (st.w * bw) / 2, 0, Math.PI * 2);
            g.fill();
            continue;
          }
          g.beginPath();
          g.moveTo(bx + p[0] * bw, by + p[1] * bh);
          for (let i = 2; i < p.length; i += 2) g.lineTo(bx + p[i] * bw, by + p[i + 1] * bh);
          g.stroke();
        }
        g.restore();

        if (phase === 'draw' && !strokes.length && drawer) {
          text(g, `✏️ ${drawer.p.name} está pensando…`, bx + bw / 2, by + bh / 2, 30, { fill: '#b9b9c8', stroke: null });
        }

        // hint under the board
        const shown = phase === 'reveal' ? reveal.length : Math.min(Math.floor(reveal.length * 0.45), t > TURN_TIME * 0.35 ? 1 + Math.floor((t / TURN_TIME - 0.35) / 0.15) : 0);
        const open = new Set(reveal.slice(0, shown));
        const hint = [...word].map((c, i) => (c === ' ' ? '  ' : open.has(i) ? c.toUpperCase() : '_')).join(' ');
        const hs = fit(g, hint, bw, 40);
        text(g, hint, bx + bw / 2, by + bh + 42, hs, { fill: phase === 'reveal' ? '#ffd34d' : '#fff' });
        if (phase === 'draw') text(g, `${word.replace(/ /g, '').length} letras`, bx + bw / 2, by + bh + 74, 16, { fill: '#cfe9da', stroke: null, weight: 600 });

        // reveal card
        if (phase === 'reveal') {
          const k = ease.outBack(clamp01(t / 0.35));
          g.save();
          g.translate(bx + bw / 2, by + bh / 2);
          g.scale(k, k);
          panel(g, -bw * 0.38, -70, bw * 0.76, 140, 28, '#fff', 8);
          text(g, 'La palabra era', 0, -34, 22, { fill: '#7a7a90', stroke: null, weight: 600 });
          text(g, word.toUpperCase(), 0, 16, 52, { fill: '#e8283b', maxW: bw * 0.7 });
          g.restore();
        }

        // side panel: players and guesses
        const sx = w - side - 24, sy = 88;
        const rowH = Math.min(48, (h * 0.5) / Math.max(1, ps.length));
        const listH = 50 + rowH * ps.length;
        panel(g, sx, sy, side, listH, 22, '#fff', 7);
        text(g, 'Jugadores', sx + side / 2, sy + 26, 22, { fill: INK, stroke: null });
        [...ps].sort((a, b) => b.score - a.score).forEach((s, i) => {
          const y = sy + 50 + i * rowH + rowH / 2;
          drawBuddy(g, sx + 30, y + rowH * 0.36, Math.min(16, rowH * 0.32), s.p.color, { t: total, seed: s.seed, style: s.p.style, img: s.p.img, shadow: false, alpha: s.gone ? 0.4 : 1 });
          text(g, s.p.name, sx + 56, y, Math.min(20, rowH * 0.42), { fill: INK, stroke: null, align: 'left', maxW: side - 140 });
          const mark = s === drawer ? '✏️' : s.guessed ? '✅' : '';
          text(g, `${mark} ${s.score}`, sx + side - 16, y, Math.min(20, rowH * 0.42), { fill: INK, stroke: null, align: 'right' });
        });
        const fy = sy + listH + 24;
        feed.forEach((f, i) => {
          const y = fy + i * 44;
          if (y + 40 > h - 10) return;
          const a = clamp01((total - f.t) / 0.2);
          g.globalAlpha = a;
          const fill = f.kind === 'ok' ? '#d8f7e0' : f.kind === 'close' ? '#fff1c7' : '#fff';
          panel(g, sx, y, side, 36, 18, fill, 3);
          text(g, `${f.name}: ${f.msg}`, sx + 14, y + 18, 17, { fill: INK, stroke: null, align: 'left', maxW: side - 28, weight: 600 });
          g.globalAlpha = 1;
        });

        fx.draw(g);

        // HUD
        badge(g, 24, 42, '🎨 Pinturillo', 24);
        if (drawer) {
          const label = `✏️ Dibuja ${drawer.p.name} · turno ${Math.min(turn + 1, turns)}/${turns}`;
          badge(g, bx + bw / 2, 42, label, 22, { align: 'center', fill: drawer.p.color, color: '#fff', stroke: INK });
        }
        const left = phase === 'draw' ? Math.max(0, TURN_TIME - t) : 0;
        badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 26, { align: 'right', fill: left < 15 && phase === 'draw' ? '#ff5a5f' : '#ffd34d' });
      },
    };
  },
};
