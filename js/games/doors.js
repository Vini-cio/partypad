// Puertas de la suerte: a row of Advent-calendar doors, and behind one of them is a lump of coal.
// Everyone picks a door at the same time; whoever picked the coal is out (if everybody did, they are all saved).
// Last one standing wins.
import { text, panel, roundRect, INK, shade } from './gfx.js';
import { lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { elimRanking } from './kit.js';

const COLORS = ['#e8283b', '#3fa7ff', '#ffcc00', '#2ecc71', '#b46bff'];
const PICK = 9, REVEAL = 3.2, MAX_ROUNDS = 10;

export default {
  id: 'doors',
  name: 'Puertas de la suerte',
  emoji: '🚪',
  cat: 'fiesta',
  color: '#a1887f',
  desc: 'Elige una puerta del calendario de Adviento. Detrás de una hay carbón: quien la elija, queda fuera. ¡Gana el que más aguante!',
  controls: 'custom',
  snow: false,

  create(api) {
    const ps = api.players.map(p => ({ p, seed: p.seed, pick: -1, out: false, outAt: 0, rounds: 0, gone: false }));
    const fx = new FX();
    let round = 0, phase = 'pick', t = 0, total = 0, doors = 3, coal = 0, outs = 0, ended = false, saved = false;
    const alive = () => ps.filter(s => !s.out && !s.gone);
    const many = ps.length > 1;

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (s.out) return { t: 'screen', screen: 'msg', text: '🪨 ¡Carbón!', sub: `Aguantaste ${s.rounds} ronda${s.rounds === 1 ? '' : 's'}` };
      if (phase === 'pick' && s.pick < 0) return { t: 'screen', screen: 'pads', title: `Ronda ${round + 1}: elige puerta`, sub: 'Detrás de una hay carbón…', lock: true, pads: Array.from({ length: doors }, (_, i) => ({ label: String(i + 1), icon: '🚪', color: COLORS[i] })) };
      if (phase === 'pick') return { t: 'screen', screen: 'msg', text: `🚪 Puerta ${s.pick + 1}`, sub: 'Cruza los dedos… 🤞' };
      return { t: 'screen', screen: 'msg', text: s.pick === coal ? '😬 …' : '🎁 ¡Te salvas!', sub: 'Mira la tele', look: true };
    }
    const pushAll = () => { for (const s of ps) if (!s.gone) api.sendTo(s.p.id, screenFor(s.p.id)); };
    function start() {
      phase = 'pick'; t = 0; saved = false;
      doors = alive().length >= 5 ? 5 : alive().length >= 3 ? 4 : 3;
      coal = Math.floor(Math.random() * doors);
      for (const s of alive()) s.pick = -1;
      pushAll();
    }
    function reveal() {
      phase = 'reveal'; t = 0;
      for (const s of alive()) if (s.pick < 0) s.pick = Math.floor(Math.random() * doors); // too slow: a random door
      const hit = alive().filter(s => s.pick === coal);
      if (many && hit.length === alive().length) { saved = true; sfx.bells?.(); }
      else {
        if (hit.length) { sfx.buzzer(); fx.shake(8, 0.3); } else sfx.correct();
        for (const s of hit) { s.out = true; s.outAt = ++outs; api.sendTo(s.p.id, { t: 'vibrate', ms: 400 }); }
      }
      for (const s of alive()) s.rounds = round + 1;
      pushAll();
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps.filter(s => !s.gone), s => (s.out ? `${s.rounds} ronda${s.rounds === 1 ? '' : 's'}` : '🏆 ¡Sin carbón!'), s => s.rounds));
    }
    start();

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out || s.gone || phase !== 'pick' || s.pick >= 0 || msg.k !== 'pad') return;
        const i = msg.i | 0;
        if (i < 0 || i >= doors) return;
        s.pick = i;
        sfx.pad(i % 4);
        api.sendTo(pid, screenFor(pid));
        if (alive().every(s => s.pick >= 0)) reveal();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (!alive().length) return end();
        if (phase === 'pick' && alive().every(s => s.pick >= 0)) reveal();
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        if (phase === 'pick' && t >= PICK) reveal();
        else if (phase === 'reveal' && t >= REVEAL) {
          round++;
          const left = alive().length;
          if (!left || (many && left <= 1) || round >= MAX_ROUNDS) end(); else start();
        }
      },
      draw(g, w, h) {
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#3b1f2b'); bg.addColorStop(1, '#5a2d3c');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        // the Advent-calendar house
        const top = 96, dh = Math.min(h * 0.4, 260), dw = Math.min(170, (w - 120) / doors - 24);
        const totalW = doors * dw + (doors - 1) * 24;
        const x0 = w / 2 - totalW / 2;
        panel(g, x0 - 40, top - 20, totalW + 80, dh + 60, 26, '#7a3b2a', 7);
        g.fillStyle = '#5a2a1e'; for (let x = x0 - 30; x < x0 + totalW + 40; x += 40) g.fillRect(x, top - 14, 4, dh + 46);
        for (let i = 0; i < doors; i++) {
          const x = x0 + i * (dw + 24), y = top;
          const open = phase === 'reveal' ? Math.min(1, t / 0.6) : 0;
          // what is behind
          roundRect(g, x, y, dw, dh, 16); g.fillStyle = '#2a1410'; g.fill();
          if (open > 0) text(g, i === coal ? '🪨' : '🎁', x + dw / 2, y + dh / 2, dw * 0.5, { stroke: null });
          // the door swings open (narrower as it opens)
          const ow = dw * (1 - open * 0.85);
          roundRect(g, x, y, ow, dh, 16);
          const grd = g.createLinearGradient(x, y, x + ow, y + dh);
          grd.addColorStop(0, shade(COLORS[i], 0.15)); grd.addColorStop(1, shade(COLORS[i], -0.2));
          g.fillStyle = grd; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          if (open < 0.7) {
            text(g, String(i + 1), x + ow / 2, y + dh * 0.4, Math.min(64, ow * 0.5), { fill: '#fff' });
            g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(x + ow - 18, y + dh * 0.55, 7, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.stroke();
          }
          // who picked this door
          const who = alive().concat(ps.filter(s => s.out && s.rounds === round + 1 && phase === 'reveal')).filter(s => s.pick === i && phase === 'reveal');
          who.forEach((s, k) => text(g, s.p.name, x + dw / 2, y + dh + 22 + k * 22, 18, { fill: s.p.color, maxW: dw }));
        }
        let msg = '';
        if (phase === 'pick') msg = `📱 Ronda ${round + 1}: ¡elegid puerta! ⏱ ${Math.ceil(PICK - t)}`;
        else if (saved) msg = '😅 ¡Todos elegisteis el carbón! Os salváis…';
        else msg = `🪨 El carbón estaba en la ${coal + 1}`;
        text(g, msg, w / 2, 46, 30, { fill: '#ffd34d', maxW: w * 0.7 });
        lineup(g, w, h, ps.filter(s => !s.gone), total, s => ({
          alpha: s.out ? 0.4 : 1,
          mood: s.out ? 'sad' : phase === 'reveal' ? 'win' : s.pick >= 0 ? 'focus' : 'happy',
          mark: s.out ? ' 🪨' : phase === 'pick' && s.pick >= 0 ? ' ✋' : '',
          score: s.rounds,
        }));
        fx.draw(g);
      },
    };
  },
};
