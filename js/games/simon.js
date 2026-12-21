// Simón dice de los renos: four reindeer light up in order on the TV. Everyone repeats the sequence
// on their phone. One mistake and you are out. The sequence grows each round.
import { text, badge, panel, INK, shade } from './gfx.js';
import { lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';

const PADS = [
  { color: '#e8283b', icon: '🔴', name: 'Rojo' },
  { color: '#3fa7ff', icon: '🔵', name: 'Azul' },
  { color: '#ffcc00', icon: '🟡', name: 'Amarillo' },
  { color: '#2ecc71', icon: '🟢', name: 'Verde' },
];
const MAX_ROUNDS = 15;

export default {
  id: 'simon',
  name: 'Simón de los renos',
  emoji: '🦌',
  color: '#2ecc71',
  cat: 'accion',
  desc: 'Los renos se iluminan en orden: memoriza la secuencia y repítela en el móvil. Si fallas, quedas fuera.',
  controls: 'custom',
  snow: false,

  create(api) {
    const ps = api.players.map(p => ({ p, pos: 0, done: false, out: false, rounds: 0, outAt: 0, seed: p.seed, gone: false, lastHit: -1, hitT: -9 }));
    const seq = [];
    const fx = new FX();
    let round = 0, phase = 'show', t = 0, total = 0, step = 0, lit = -1, litT = 0, ended = false, outCount = 0, W = 1280, deadline = 0;
    const alive = () => ps.filter(s => !s.out && !s.gone);
    const noteTime = () => Math.max(0.32, 0.62 - round * 0.025);

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (s.out) return { t: 'screen', screen: 'msg', text: '❌ ¡Fuera!', sub: `Llegaste a ${s.rounds} ronda${s.rounds === 1 ? '' : 's'}` };
      if (phase === 'show') return { t: 'screen', screen: 'msg', text: '👀 ¡Mira la tele!', sub: `Ronda ${round + 1} · memoriza ${seq.length} reno${seq.length > 1 ? 's' : ''}`, look: true };
      if (phase === 'input' && !s.done) return { t: 'screen', screen: 'pads', title: `Repite la secuencia (${seq.length})`, sub: '', pads: PADS.map(p => ({ label: '', icon: '🦌', color: p.color })) };
      return { t: 'screen', screen: 'msg', text: '✅ ¡Bien!', sub: 'Esperando al resto…' };
    }
    const pushAll = () => { for (const s of ps) if (!s.gone) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function startRound() {
      seq.push(Math.floor(Math.random() * 4));
      phase = 'show'; t = 0; step = 0; lit = -1; litT = 0;
      for (const s of alive()) { s.pos = 0; s.done = false; }
      pushAll();
    }
    function startInput() {
      phase = 'input'; t = 0;
      deadline = 4 + seq.length * 1.3;
      sfx.go();
      pushAll();
    }
    function knockOut(s) {
      s.out = true;
      s.outAt = ++outCount;
      sfx.buzzer();
      fx.shake(8, 0.2);
      api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
      api.sendTo(s.p.id, screenFor(s.p.id));
    }
    function checkRound() {
      if (phase !== 'input') return;
      if (!alive().every(s => s.done)) return;
      for (const s of alive()) s.rounds = round + 1;
      round++;
      const many = ps.filter(s => !s.gone).length > 1;
      if (!alive().length || (many && alive().length <= 1) || round >= MAX_ROUNDS) return end();
      phase = 'between'; t = 0;
      sfx.correct();
      fx.confetti(W, 30);
      pushAll();
    }
    function end() {
      if (ended) return;
      ended = true;
      const rank = [...ps.filter(s => !s.gone)].sort((a, b) => (a.out - b.out) || (b.rounds - a.rounds) || (b.outAt - a.outAt));
      api.finish(rank.map(s => ({ id: s.p.id, score: s.rounds * 100 + (s.out ? s.outAt : 99), label: `${s.rounds} ronda${s.rounds === 1 ? '' : 's'}` })));
    }

    startRound();

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out || s.done || phase !== 'input' || msg.k !== 'pad') return;
        const i = msg.i | 0;
        s.lastHit = i; s.hitT = total;
        if (seq[s.pos] !== i) { knockOut(s); if (alive().length === 0) end(); else checkRound(); return; }
        s.pos++;
        sfx.pad(i);
        if (s.pos >= seq.length) {
          s.done = true;
          api.sendTo(pid, screenFor(pid));
          checkRound();
        }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (!alive().length) return end();
        checkRound();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'show') {
          const nt = noteTime();
          const k = Math.floor((t - 0.8) / (nt * 1.35));
          if (t > 0.8 && k !== step - 1 && k < seq.length && k >= step) { lit = seq[k]; litT = total; sfx.pad(lit); step = k + 1; }
          if (total - litT > nt) lit = -1;
          if (t > 0.8 + seq.length * nt * 1.35 + 0.3) startInput();
        } else if (phase === 'input') {
          if (t >= deadline) {
            for (const s of alive()) if (!s.done) knockOut(s);
            if (!alive().length) end(); else checkRound();
          }
        } else if (phase === 'between' && t > 1.4) startRound();
      },
      draw(g, w, h) {
        W = w;
        g.fillStyle = '#12233f'; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,.6)';
        for (let i = 0; i < 50; i++) g.fillRect((i * 263) % w, (i * 151) % (h * 0.6), 2, 2);
        const size = Math.min(170, (w - 120) / 4 - 30);
        const gap = 30;
        const x0 = w / 2 - (size * 4 + gap * 3) / 2;
        const y0 = h * 0.22;
        PADS.forEach((p, i) => {
          const on = lit === i;
          const x = x0 + i * (size + gap);
          g.save();
          g.translate(x + size / 2, y0 + size / 2);
          const k = on ? 1.12 : 1;
          g.scale(k, k);
          if (on) { g.fillStyle = shade(p.color, 0.3); g.globalAlpha = 0.5; g.beginPath(); g.arc(0, 0, size * 0.8, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
          panel(g, -size / 2, -size / 2, size, size, 30, on ? shade(p.color, 0.35) : shade(p.color, -0.45), on ? 8 : 5);
          // reindeer face
          const r = size * 0.28;
          g.fillStyle = '#8a5a3b';
          g.beginPath(); g.arc(0, 6, r, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.strokeStyle = '#5a3a24'; g.lineWidth = 6; g.lineCap = 'round';
          for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(sd * r * 0.5, -r * 0.7); g.lineTo(sd * r * 1.1, -r * 1.6); g.moveTo(sd * r * 0.85, -r * 1.2); g.lineTo(sd * r * 1.4, -r * 1.25); g.stroke(); }
          g.fillStyle = INK; g.beginPath(); g.arc(-r * 0.35, 0, r * 0.12, 0, Math.PI * 2); g.arc(r * 0.35, 0, r * 0.12, 0, Math.PI * 2); g.fill();
          g.fillStyle = on ? '#ff3b3b' : '#a33'; g.beginPath(); g.arc(0, r * 0.45, r * 0.25, 0, Math.PI * 2); g.fill();
          g.restore();
        });
        let msg = '', col = '#fff';
        if (phase === 'show') { msg = `👀 Ronda ${round + 1}: ¡memoriza!`; col = '#ffd34d'; }
        else if (phase === 'input') msg = `📱 ¡Repetid la secuencia de ${seq.length}!`;
        else msg = '✅ ¡Ronda superada!';
        text(g, msg, w / 2, y0 + size + 70, 40, { fill: col, maxW: w - 60 });
        if (phase === 'input') {
          const left = Math.max(0, deadline - t);
          text(g, `${alive().filter(s => s.done).length}/${alive().length} listos · ⏱ ${Math.ceil(left)}`, w / 2, y0 + size + 120, 24, { fill: '#cfe3ff' });
        }
        lineup(g, w, h, ps.filter(s => !s.gone), total, s => ({
          alpha: s.out ? 0.4 : 1,
          mood: s.out ? 'sad' : s.done ? 'win' : phase === 'input' ? 'focus' : 'happy',
          mark: s.out ? ' ❌' : s.done && phase === 'input' ? ' ✅' : '',
          bubble: phase === 'input' && !s.out && !s.done && total - s.hitT < 0.3 ? PADS[s.lastHit].icon : '',
          score: s.rounds,
        }));
        fx.draw(g);
        badge(g, 24, 42, `🦌 Simón · Ronda ${round + 1}`, 22);
      },
    };
  },
};
