// Aplasta duendes: nine chimneys on the TV, the same 3×3 grid on the phone. Cheeky elves pop out:
// tap their chimney before anyone else. Golden elves are worth 3… but leave Santa alone (−2).
// Tapping an empty chimney makes you wait a moment, so mashing does not pay.
import { text, roundRect, INK, shade } from './gfx.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { sky, snowGround } from './art.js';
import { lineup } from './scene.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';

const DURATION_BASE = 45, MISS_WAIT = 0.6;
const ROW_COLORS = ['#e8283b', '#2ecc71', '#3fa7ff'];

export default {
  id: 'elves',
  name: 'Aplasta duendes',
  emoji: '🧝',
  color: '#43a047',
  cat: 'fiesta',
  desc: 'Los duendes asoman por las chimeneas: toca la misma casilla en tu móvil antes que nadie. El dorado vale 3… ¡y a Papá Noel ni lo toques!',
  controls: 'custom',
  snow: false,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = api.players.map(p => ({ p, seed: p.seed, score: 0, hits: 0, wait: 0, flash: 0, gone: false }));
    const holes = Array.from({ length: 9 }, () => null); // { kind, life, max, by }
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, spawnT = 1.2, ended = false, lay = null;
    const live = () => ps.filter(s => !s.gone);
    const PADS = Array.from({ length: 9 }, (_, i) => ({ label: '', icon: '🏠', color: ROW_COLORS[Math.floor(i / 3)] }));

    function screenFor(pid) {
      return ps.find(s => s.p.id === pid) ? { t: 'screen', screen: 'pads', title: '¡Aplasta los duendes!', sub: '', cols: 3, pads: PADS } : null;
    }
    function spawn() {
      const free = holes.map((h, i) => (h ? -1 : i)).filter(i => i >= 0);
      if (!free.length) return;
      const i = free[Math.floor(Math.random() * free.length)];
      const r = Math.random();
      const kind = r < 0.1 ? 'gold' : r < 0.25 ? 'santa' : 'elf';
      const life = Math.max(0.75, 1.35 - t * 0.012);
      holes[i] = { kind, life, max: life };
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...live()].sort((a, b) => b.score - a.score || b.hits - a.hits).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.hits} 🧝` })));
    }
    const center = i => (lay ? { x: lay.x0 + (i % 3 + 0.5) * lay.cw, y: lay.y0 + (Math.floor(i / 3) + 0.5) * lay.ch } : { x: 640, y: 360 });

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone || msg.k !== 'pad' || s.wait > 0 || ended) return;
        const i = msg.i | 0;
        if (i < 0 || i > 8) return;
        const hole = holes[i];
        const c = center(i);
        if (!hole || hole.life < 0.08) {
          s.wait = MISS_WAIT;
          sfx.fail();
          api.sendTo(pid, { t: 'vibrate', ms: 120 });
          return;
        }
        holes[i] = null;
        const pts = hole.kind === 'gold' ? 3 : hole.kind === 'santa' ? -2 : 1;
        s.score = Math.max(0, s.score + pts);
        if (pts > 0) s.hits++;
        s.flash = 0.3;
        if (pts > 1) sfx.bigCoin(); else if (pts > 0) sfx.hit(); else sfx.buzzer();
        fx.burst(c.x, c.y - 20, { n: 14, colors: pts > 0 ? [s.p.color, '#fff', '#ffd34d'] : ['#e8283b', '#fff'], speed: 300, size: 8, life: 0.5, shape: 'star' });
        fx.pop(c.x, c.y - 70, `${pts > 0 ? '+' : ''}${pts} ${s.p.name}`, { fill: pts > 0 ? s.p.color : '#ff5a5f', size: 26 });
        api.sendTo(pid, { t: 'vibrate', ms: pts > 0 ? 40 : 300 });
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!live().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        for (const s of ps) { s.wait -= dt; s.flash -= dt; }
        spawnT -= dt;
        if (spawnT <= 0) { spawn(); if (live().length > 3 && Math.random() < 0.5) spawn(); spawnT = Math.max(0.35, 0.85 - t * 0.01); }
        for (let i = 0; i < 9; i++) if (holes[i]) { holes[i].life -= dt; if (holes[i].life <= 0) holes[i] = null; }
      },
      draw(g, w, h) {
        sky(g, w, h, t, 'night', { sunX: 0.9, sunY: 0.14 });
        snowGround(g, w, h * 0.2, h * 0.8, t, { outline: false });
        // three rows of rooftops, each with three chimneys
        const gw = Math.min(w * 0.62, (h * 0.62) * 1.5), gh = h * 0.58;
        lay = { x0: w / 2 - gw / 2, y0: 96, cw: gw / 3, ch: gh / 3 };
        for (let row = 0; row < 3; row++) {
          const y = lay.y0 + row * lay.ch;
          // roof strip
          g.fillStyle = shade('#8d3b2a', -row * 0.08);
          roundRect(g, lay.x0 - 20, y + lay.ch * 0.62, gw + 40, lay.ch * 0.42, 12); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.fillStyle = '#fff'; roundRect(g, lay.x0 - 24, y + lay.ch * 0.58, gw + 48, 12, 6); g.fill(); g.stroke();
          for (let col = 0; col < 3; col++) {
            const i = row * 3 + col;
            const cx = lay.x0 + (col + 0.5) * lay.cw, base = y + lay.ch * 0.66;
            const cwid = lay.cw * 0.42, chh = lay.ch * 0.36;
            const hole = holes[i];
            // the elf rises out of the chimney
            if (hole) {
              const k = hole.life / hole.max;
              const up = Math.min(1, (hole.max - hole.life) / 0.15) * Math.min(1, hole.life / 0.15);
              const ey = base - chh - up * lay.ch * 0.38;
              g.save();
              g.beginPath(); g.rect(cx - cwid, ey - lay.ch, cwid * 2, base - chh - ey + lay.ch); g.clip();
              const face = hole.kind === 'santa' ? '🎅' : '🧝';
              if (hole.kind === 'gold') { g.fillStyle = 'rgba(255,211,77,.6)'; g.beginPath(); g.arc(cx, ey + 4, lay.ch * 0.26, 0, Math.PI * 2); g.fill(); }
              text(g, face, cx, ey + 6, lay.ch * 0.36, { stroke: null });
              g.restore();
              g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3;
              g.beginPath(); g.arc(cx, base - chh - lay.ch * 0.2, lay.ch * 0.3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); g.stroke();
            }
            // chimney
            g.fillStyle = '#b5523b'; g.fillRect(cx - cwid / 2, base - chh, cwid, chh); g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(cx - cwid / 2, base - chh, cwid, chh);
            g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2;
            for (let k = 1; k < 3; k++) { g.beginPath(); g.moveTo(cx - cwid / 2, base - chh + k * chh / 3); g.lineTo(cx + cwid / 2, base - chh + k * chh / 3); g.stroke(); }
            g.fillStyle = '#fff'; roundRect(g, cx - cwid * 0.62, base - chh - 10, cwid * 1.24, 16, 8); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
            g.fillStyle = ROW_COLORS[row]; g.beginPath(); g.arc(cx + cwid * 0.62, base - chh - 2, 6, 0, Math.PI * 2); g.fill(); g.stroke();
          }
        }
        lineup(g, w, h, live(), t, s => ({ mood: s.flash > 0 ? 'win' : s.wait > 0 ? 'dizzy' : 'focus', score: s.score, mark: s.wait > 0 ? ' 💫' : '' }));
        fx.draw(g);
        scoreStrip(g, live(), '🧝', s => s.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
