// Pesca en el hielo: everyone fishes through a hole in the ice. Wait for the float to sink (the phone
// buzzes) and tap right then. Tap too early and you scare the fish away. Big fish fight back:
// tap fast to reel them in before they escape.
import { text, badge, INK, roundRect } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';

const DURATION_BASE = 60;
const BITE = 0.75, SCARE = 1.6;
const CATCH = [
  { e: '🐟', name: 'Sardina', pts: 1, w: 42, reel: 0 },
  { e: '🐠', name: 'Pez payaso', pts: 2, w: 28, reel: 0 },
  { e: '🐡', name: 'Pez globo', pts: 3, w: 15, reel: 6 },
  { e: '👢', name: 'Bota vieja', pts: 0, w: 8, reel: 0 },
  { e: '🦑', name: 'Calamar', pts: 4, w: 5, reel: 8 },
  { e: '🐋', name: '¡Ballena!', pts: 6, w: 2, reel: 12 },
];
const TOTAL_W = CATCH.reduce((a, c) => a + c.w, 0);
function roll() {
  let r = Math.random() * TOTAL_W;
  for (const c of CATCH) { r -= c.w; if (r < 0) return c; }
  return CATCH[0];
}
const waitTime = () => 1.6 + Math.random() * 3.6;

export default {
  id: 'fishing',
  name: 'Pesca en el hielo',
  emoji: '🎣',
  color: '#29b6f6',
  cat: 'accion',
  desc: 'Cuando se hunda el flotador (el móvil vibra), ¡toca! Si tocas antes, espantas al pez. Los peces grandes pelean: toca rápido para sacarlos.',
  controls: 'tap',
  tapLabel: '🎣',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = api.players.map(p => ({ p, seed: p.seed, state: 'wait', timer: waitTime(), fish: null, taps: 0, score: 0, fishes: 0, best: null, show: null, showT: 0, gone: false }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, slot = 160, floorY = 500;
    const live = () => ps.filter(s => !s.gone);

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      const label = s.state === 'bite' ? '❗ ¡TIRA!' : s.state === 'reel' ? `🔁 ¡Recoge! ${s.taps}/${s.fish.reel}` : s.state === 'scared' ? '🙊 Espantado…' : '🎣 Espera…';
      return { t: 'screen', screen: 'tap', label };
    }
    const push = s => api.sendTo(s.p.id, screenFor(s.p.id));
    function setState(s, st, time) { s.state = st; s.timer = time; push(s); }
    function land(s, i) {
      const f = s.fish;
      s.score += f.pts; if (f.pts > 0) s.fishes++;
      if (!s.best || f.pts > s.best.pts) s.best = f;
      s.show = f; s.showT = 1.4;
      if (f.pts >= 4) { sfx.bigCoin(); fx.confetti(1600, 30); } else if (f.pts > 0) sfx.coin(); else sfx.fake();
      fx.pop(xOf(i), floorY - 200, f.pts ? `+${f.pts}` : '¡Puaj!', { fill: s.p.color, size: 32 });
      fx.burst(xOf(i), floorY - 20, { n: 12, colors: ['#bfe9ff', '#ffffff'], speed: 220, size: 7, life: 0.5, angle: -Math.PI / 2, spread: 1.4 });
      api.sendTo(s.p.id, { t: 'toast', text: `${f.e} ${f.name}${f.pts ? ` +${f.pts}` : ''}` });
      setState(s, 'wait', waitTime());
    }
    const xOf = i => slotX0 + i * slot;
    let slotX0 = 200;
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...live()].sort((a, b) => b.score - a.score || b.fishes - a.fishes).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.fishes} peces${s.best && s.best.pts >= 4 ? ' ' + s.best.e : ''}` })));
    }

    return {
      screenFor,
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone || msg.k !== 'tap' || ended) return;
        const i = live().indexOf(s);
        if (s.state === 'wait') {
          // too early: the fish swims away
          sfx.wrong();
          api.sendTo(pid, { t: 'vibrate', ms: 200 });
          setState(s, 'scared', SCARE);
        } else if (s.state === 'bite') {
          s.fish = roll();
          if (s.fish.reel) { s.taps = 0; sfx.hit(); setState(s, 'reel', 1.2 + s.fish.reel * 0.22); }
          else land(s, i);
        } else if (s.state === 'reel') {
          s.taps++;
          sfx.step();
          if (s.taps >= s.fish.reel) land(s, i);
          else if (s.taps % 3 === 0) push(s);
        }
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
        live().forEach((s, i) => {
          s.showT -= dt;
          s.timer -= dt;
          if (s.timer > 0) return;
          if (s.state === 'wait') {
            setState(s, 'bite', BITE);
            api.sendTo(s.p.id, { t: 'vibrate', ms: 140 });
            sfx.tick();
          } else if (s.state === 'bite' || s.state === 'scared') {
            if (s.state === 'bite') fx.pop(xOf(i), floorY - 160, '💨', { size: 30 });
            setState(s, 'wait', waitTime());
          } else if (s.state === 'reel') {
            fx.pop(xOf(i), floorY - 160, '¡Se escapó!', { fill: '#ff8a80', size: 24 });
            sfx.fail();
            setState(s, 'wait', waitTime());
          }
        });
      },
      draw(g, w, h) {
        const sky = g.createLinearGradient(0, 0, 0, h * 0.45);
        sky.addColorStop(0, '#1b3b6f'); sky.addColorStop(1, '#8fb8e8');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        // mountains and ice
        g.fillStyle = '#dfeaf7';
        g.beginPath(); g.moveTo(0, h * 0.42);
        for (let i = 0; i <= 8; i++) g.lineTo(i * w / 8, h * (i % 2 ? 0.3 : 0.4));
        g.lineTo(w, h * 0.45); g.lineTo(0, h * 0.45); g.fill();
        const ice = g.createLinearGradient(0, h * 0.45, 0, h);
        ice.addColorStop(0, '#e8f6ff'); ice.addColorStop(1, '#b9dcf5');
        g.fillStyle = ice; g.fillRect(0, h * 0.45, w, h * 0.55);
        g.strokeStyle = 'rgba(120,170,220,.35)'; g.lineWidth = 3;
        for (let i = 0; i < 10; i++) { g.beginPath(); g.moveTo((i * 197) % w, h * 0.5 + (i * 53) % (h * 0.45)); g.lineTo((i * 197) % w + 60, h * 0.52 + (i * 53) % (h * 0.45)); g.stroke(); }
        const list = live();
        const n = Math.max(1, list.length);
        slot = Math.min(260, (w - 80) / n);
        slotX0 = w / 2 - (n - 1) * slot / 2;
        floorY = h * 0.7;
        const r = Math.min(40, slot * 0.22);
        list.forEach((s, i) => {
          const x = xOf(i);
          const hx = x + r * 1.5, hy = floorY + r * 0.9;
          // hole
          g.fillStyle = '#0d47a1'; g.beginPath(); g.ellipse(hx, hy, r * 1.2, r * 0.45, 0, 0, Math.PI * 2); g.fill();
          g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          // float
          const sink = s.state === 'bite' ? 8 + Math.sin(t * 30) * 3 : s.state === 'reel' ? 10 + Math.sin(t * 40) * 6 : Math.sin(t * 2 + i) * 2;
          const fy = hy - 6 + sink;
          // rod and line
          const tipX = x + r * 1.9, tipY = floorY - r * 2.6 + (s.state === 'reel' ? Math.sin(t * 30) * 6 : 0);
          g.strokeStyle = '#6d4c41'; g.lineWidth = 6; g.lineCap = 'round';
          g.beginPath(); g.moveTo(x + r * 0.6, floorY - r * 0.9); g.lineTo(tipX, tipY); g.stroke();
          g.strokeStyle = 'rgba(30,30,40,.7)'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(tipX, tipY); g.lineTo(hx, fy); g.stroke();
          {
            g.fillStyle = '#ff3b3b'; g.beginPath(); g.arc(hx, fy, 7, Math.PI, 0); g.fill();
            g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, fy, 7, 0, Math.PI); g.fill();
            g.lineWidth = 2; g.strokeStyle = INK; g.beginPath(); g.arc(hx, fy, 7, 0, Math.PI * 2); g.stroke();
          }
          if (s.state === 'bite') { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.ellipse(hx, hy, r * 0.6 + (t * 60) % 20, r * 0.2 + (t * 20) % 7, 0, 0, Math.PI * 2); g.stroke(); }
          const mood = s.state === 'bite' ? 'focus' : s.state === 'scared' ? 'sad' : s.state === 'reel' ? 'ouch' : s.showT > 0 ? (s.show.pts ? 'win' : 'sad') : 'happy';
          drawBuddy(g, x, floorY, r, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, mood, lookX: 0.6, lookY: 0.5 });
          if (s.state === 'bite') text(g, '❗', x, floorY - r * 3.1, r * 1.1, { fill: '#ffd34d' });
          if (s.state === 'scared') text(g, '🙊', x, floorY - r * 3.1, r, { stroke: null });
          if (s.state === 'reel') {
            const k = s.taps / s.fish.reel;
            roundRect(g, x - r, floorY - r * 3.4, r * 2, 12, 6); g.fillStyle = '#fff'; g.fill();
            roundRect(g, x - r, floorY - r * 3.4, r * 2 * k, 12, 6); g.fillStyle = '#2ecc71'; g.fill();
            roundRect(g, x - r, floorY - r * 3.4, r * 2, 12, 6); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          }
          if (s.showT > 0 && s.show) {
            const lift = (1.4 - s.showT) * 40;
            text(g, s.show.e, hx, hy - 40 - lift, r * 1.3, { stroke: null });
          }
          text(g, s.p.name, x + r * 0.7, floorY + r * 1.9, Math.min(20, slot * 0.13), { fill: s.p.color, maxW: slot - 8 });
          text(g, `${s.score} pts`, x + r * 0.7, floorY + r * 1.9 + 24, 17, { fill: '#1d3557', stroke: null, shadow: false });
        });
        fx.draw(g);
        scoreStrip(g, list, '🎣', s => s.score);
        timer(g, w, DURATION - t);
        badge(g, w / 2, h - 26, '¡Toca cuando se hunda el flotador! · 🐡🦑🐋 se pelean: toca rápido', 17, { align: 'center' });
      },
    };
  },
};
