// Diana rápida: baubles pop up all over the screen. Move your crosshair with the stick and shoot
// with A. First to hit one gets it; golden stars are 3 points, coal takes 2 away.
import { text, star, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, scoreStrip, timer, hurry, scaled } from './kit.js';

const W = 1600, H = 900;
const AIM_SPEED = 950, SHOT_CD = 0.28;
const DURATION_BASE = 45;

export default {
  id: 'targets',
  name: 'Diana rápida',
  emoji: '🎯',
  color: '#ef5350',
  cat: 'accion',
  desc: 'Aparecen bolas de Navidad por toda la pantalla: mueve tu mirilla y dispara con 🎯. La estrella vale 3, ¡el carbón resta 2!',
  controls: 'stick',
  aLabel: '🎯',
  hint: 'Mueve la mirilla · 🎯 dispara',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => ({ p, x: W * (i + 1) / (n + 1), y: H * 0.6, ix: 0, iy: 0, cd: 0, score: 0, hits: 0, flash: 0, seed: p.seed }));
    const targets = [];
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, spawnT = 0.5;
    function spawn() {
      const r = Math.random();
      const kind = r < 0.1 ? 'gold' : r < 0.25 ? 'coal' : 'ball';
      const life = Math.max(1.1, 2.6 - t * 0.03);
      targets.push({ x: 90 + Math.random() * (W - 180), y: 120 + Math.random() * (H - 220), kind, life, max: life, c: ['#e8283b', '#3fa7ff', '#2ecc71', '#b46bff', '#ff8c42'][Math.floor(Math.random() * 5)] });
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.hits} 🎯` })));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') { s.ix = clamp(+msg.x || 0, -1, 1); s.iy = clamp(+msg.y || 0, -1, 1); }
        else if (msg.k === 'a' && s.cd <= 0) {
          s.cd = SHOT_CD; s.flash = 0.12;
          sfx.dash();
          // the closest target under the crosshair
          let best = null, bd = 1e9;
          for (const tg of targets) {
            const rad = 30 + 20 * (tg.life / tg.max);
            const d = Math.hypot(tg.x - s.x, tg.y - s.y);
            if (d < rad + 8 && d < bd) { bd = d; best = tg; }
          }
          if (best) {
            targets.splice(targets.indexOf(best), 1);
            const pts = best.kind === 'gold' ? 3 : best.kind === 'coal' ? -2 : 1;
            s.score = Math.max(0, s.score + pts);
            if (pts > 0) s.hits++;
            if (pts > 1) sfx.bigCoin(); else if (pts > 0) sfx.coin(); else sfx.fail();
            fx.burst(best.x, best.y, { n: 16, colors: best.kind === 'coal' ? ['#333', '#666'] : [best.c, '#fff', '#ffd34d'], speed: 340, size: 9, life: 0.5, shape: 'rect' });
            fx.pop(best.x, best.y - 40, pts > 0 ? `+${pts}` : `${pts}`, { fill: pts > 0 ? s.p.color : '#555', size: 32 });
            api.sendTo(pid, { t: 'vibrate', ms: pts > 0 ? 40 : 200 });
          }
        }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        spawnT -= dt;
        if (spawnT <= 0) { spawn(); if (ps.length > 3) spawn(); spawnT = Math.max(0.3, 0.8 - t * 0.008); }
        for (const s of ps) {
          s.cd -= dt; s.flash -= dt;
          s.x = clamp(s.x + s.ix * AIM_SPEED * dt, 10, W - 10);
          s.y = clamp(s.y + s.iy * AIM_SPEED * dt, 10, H - 10);
        }
        for (let i = targets.length - 1; i >= 0; i--) { targets[i].life -= dt; if (targets[i].life <= 0) targets.splice(i, 1); }
      },
      draw(g, w, h) {
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#0b1d3a'); sky.addColorStop(1, '#244a7a');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const { s, ax, ay } = fitWorld(w, h, W, H, 70, 6);
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        g.fillStyle = 'rgba(255,255,255,.6)';
        for (let i = 0; i < 60; i++) g.fillRect((i * 263) % W, (i * 149) % H, 3, 3);
        // the players watch from the bottom
        ps.forEach((pl, i) => drawBuddy(g, W * (i + 1) / (ps.length + 1), H + 30, 34, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, mood: pl.flash > 0 ? 'focus' : 'happy', lookX: (pl.x - W * (i + 1) / (ps.length + 1)) / 400, lookY: -1 }));
        for (const tg of targets) {
          const k = tg.life / tg.max;
          const rad = 30 + 20 * k;
          const pop = Math.min(1, (tg.max - tg.life) / 0.15);
          g.save(); g.translate(tg.x, tg.y); g.scale(pop, pop);
          if (tg.kind === 'gold') star(g, 0, 0, rad, '#ffcc00', t * 2);
          else {
            g.fillStyle = tg.kind === 'coal' ? '#2b2b2b' : tg.c;
            g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            if (tg.kind !== 'coal') {
              g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(-rad * 0.35, -rad * 0.35, rad * 0.25, 0, Math.PI * 2); g.fill();
              g.fillStyle = '#ffd34d'; g.fillRect(-8, -rad - 10, 16, 12); g.strokeRect(-8, -rad - 10, 16, 12);
            } else text(g, '😠', 0, 2, rad, { stroke: null });
          }
          // shrinking timer ring
          g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 4;
          g.beginPath(); g.arc(0, 0, rad + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); g.stroke();
          g.restore();
        }
        for (const pl of ps) {
          const r = pl.flash > 0 ? 34 : 28;
          g.strokeStyle = INK; g.lineWidth = 9;
          g.beginPath(); g.arc(pl.x, pl.y, r, 0, Math.PI * 2); g.stroke();
          g.strokeStyle = pl.p.color; g.lineWidth = 5; g.stroke();
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            g.strokeStyle = INK; g.lineWidth = 8; g.beginPath(); g.moveTo(pl.x + dx * (r - 12), pl.y + dy * (r - 12)); g.lineTo(pl.x + dx * (r + 14), pl.y + dy * (r + 14)); g.stroke();
            g.strokeStyle = pl.p.color; g.lineWidth = 4; g.stroke();
          }
          g.fillStyle = shade(pl.p.color, 0.3); g.beginPath(); g.arc(pl.x, pl.y, 5, 0, Math.PI * 2); g.fill();
          text(g, pl.p.name, pl.x, pl.y - r - 24, 18, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🎯', p => p.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
