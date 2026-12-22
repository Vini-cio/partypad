// Petardo caliente: a giant firework with a burning fuse. Whoever holds it passes it on by touching
// someone else. When the fuse runs out it goes off and the holder is out. Last one standing wins.
import { text, INK } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { arenaBackdrop } from './art.js';
import { fitWorld, readStick, steer, separate, scoreStrip, elimRanking } from './kit.js';

const W = 1500, H = 840, R = 34;
const SPEED = 380, CARRY = 410, DASH = 860, DASH_T = 0.18, DASH_CD = 2.6;
const PASS_CD = 0.7, PAUSE = 2.2;

export default {
  id: 'hotbomb',
  name: 'Petardo caliente',
  emoji: '🧨',
  color: '#ff7043',
  cat: 'fiesta',
  minPlayers: 2,
  desc: 'Quien lleva el petardo lo pasa tocando a otro. Cuando se acaba la mecha… ¡PUM! y queda fuera. Gana el último que quede.',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Corre · 💨 acelerón',

  create(api) {
    const n = api.players.length;
    const ps = api.players.map((p, i) => {
      const a = (i / n) * Math.PI * 2;
      return { p, seed: p.seed, x: W / 2 + Math.cos(a) * 420, y: H / 2 + Math.sin(a) * 260, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, dash: 0, cd: 0, out: false, outAt: 0, held: 0, immune: 0, gone: false, soot: 0 };
    });
    const fx = new FX();
    let t = 0, fuse = 0, fuseMax = 1, holder = null, pause = 1.5, outs = 0, ended = false, lastTick = 0;
    const alive = () => ps.filter(s => !s.out && !s.gone);

    function newRound() {
      const list = alive();
      holder = list[Math.floor(Math.random() * list.length)];
      fuseMax = fuse = 7 + Math.random() * 7;
      holder.immune = 0;
      sfx.go();
      for (const s of list) api.sendTo(s.p.id, { t: 'toast', text: s === holder ? '🧨 ¡Tienes el petardo! Pásalo' : '🏃 ¡Que no te lo pasen!', kind: s === holder ? 'no' : 'ok' });
    }
    function boom() {
      const s = holder;
      holder = null;
      s.out = true; s.outAt = ++outs; s.soot = 1;
      sfx.crash(); fx.shake(14, 0.4); fx.flash('#ffdd88', 0.25);
      fx.burst(s.x, s.y - 30, { n: 50, colors: ['#ff5a1f', '#ffd34d', '#fff', '#e8283b'], speed: 520, size: 10, life: 0.9, shape: 'star' });
      api.sendTo(s.p.id, { t: 'vibrate', ms: 600 });
      api.sendTo(s.p.id, { t: 'toast', text: '💥 ¡PUM! Estás fuera', kind: 'no' });
      if (alive().length <= 1) return end();
      pause = PAUSE;
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps.filter(s => !s.gone), s => (s.out ? `Fuera (${s.held.toFixed(0)} s con el petardo)` : '🏆 ¡Sobrevivió!'), s => -s.held));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out || s.gone) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0) { s.dash = DASH_T; s.cd = DASH_CD; sfx.dash(); fx.dust(s.x, s.y, Math.atan2(-s.dy, -s.dx), 6); }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (alive().length <= 1) return end();
        if (holder === s) { holder = null; pause = 1; }
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (ended) return;
        if (!holder) { pause -= dt; if (pause <= 0) newRound(); }
        else {
          fuse -= dt;
          holder.held += dt;
          // ticking that speeds up as the fuse gets short
          const every = Math.max(0.12, fuse / fuseMax * 0.8);
          if (t - lastTick > every) { lastTick = t; sfx.tick(); }
          if (fuse <= 0) boom();
        }
        for (const s of alive()) {
          s.cd -= dt; s.dash -= dt; s.immune -= dt;
          steer(s, dt, s === holder ? CARRY : SPEED, { dash: DASH, grip: 8 });
          s.x = clamp(s.x, R, W - R); s.y = clamp(s.y, R + 30, H - R);
        }
        separate(alive(), () => R);
        // passing the firework on
        if (holder && holder.immune <= 0) {
          for (const o of alive()) {
            if (o === holder || o.immune > 0) continue;
            if (Math.hypot(o.x - holder.x, o.y - holder.y) < R * 2.15) {
              holder.immune = PASS_CD; // the one who gave it cannot get it straight back
              o.immune = 0;
              const from = holder;
              holder = o;
              holder.immune = 0.25;
              from.immune = PASS_CD;
              sfx.throw();
              fx.pop(o.x, o.y - 100, '🧨', { size: 40 });
              api.sendTo(o.p.id, { t: 'vibrate', ms: 120 });
              break;
            }
          }
        }
        for (const s of ps) s.soot = Math.max(0, s.soot - dt * 0.2);
      },
      draw(g, w, h) {
        const { s: sc, ax, ay } = fitWorld(w, h, W, H, 84, 14);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: W * sc, h: H * sc }, { mood: 'dusk' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(sc, sc);
        // a frozen pond with a red ring around it
        const ice = g.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.6);
        ice.addColorStop(0, '#f4fbff'); ice.addColorStop(1, '#bfe3f7');
        g.fillStyle = ice;
        g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, H, 60) : g.rect(0, 0, W, H); g.fill();
        g.lineWidth = 8; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = 'rgba(232,40,59,.35)'; g.lineWidth = 6; g.setLineDash([24, 18]);
        g.beginPath(); g.ellipse(W / 2, H / 2, W * 0.36, H * 0.32, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
        for (const s of [...ps].filter(s => !s.gone).sort((a, b) => a.y - b.y)) {
          if (s.out) {
            drawBuddy(g, s.x, s.y, R, '#555', { t, seed: s.seed, style: s.p.style, mood: 'dizzy', alpha: 0.55, tilt: 0.3 });
            drawDizzy(g, s.x, s.y - R * 2.6, R, t);
            continue;
          }
          const has = s === holder;
          const blink = s.immune > 0 && !has && Math.floor(t * 12) % 2;
          drawBuddy(g, s.x, s.y, R, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, walk: s.walk || 0, lookX: s.dx * 0.6, lookY: s.dy * 0.6, mood: has ? 'ouch' : 'focus', alpha: blink ? 0.5 : 1 });
          text(g, s.p.name, s.x, s.y - R * 3.2, 18, { fill: s.p.color });
          if (has) {
            // the firework above the holder's head with a shrinking fuse and sparks
            const fx0 = s.x + R * 0.9, fy0 = s.y - R * 2.4;
            const k = Math.max(0, fuse / fuseMax);
            g.save(); g.translate(fx0, fy0); g.rotate(0.3 + Math.sin(t * 20) * 0.08 * (1 - k));
            g.fillStyle = '#e8283b'; g.fillRect(-12, -36, 24, 50); g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(-12, -36, 24, 50);
            g.fillStyle = '#fff'; g.fillRect(-12, -18, 24, 8);
            g.strokeStyle = '#6b4a2a'; g.lineWidth = 4;
            g.beginPath(); g.moveTo(0, -36); g.quadraticCurveTo(10, -36 - 30 * k, 4, -40 - 36 * k); g.stroke();
            g.restore();
            if (Math.random() < 0.6) fx.burst(fx0 + 10, fy0 - 40 - 30 * k, { n: 2, colors: ['#ffd34d', '#ff8a1f'], speed: 120, size: 5, life: 0.3, gravity: 200 });
            if (k < 0.3) text(g, '‼️', s.x - R, s.y - R * 3.2, 28, { stroke: null });
          }
        }
        fx.draw(g);
        g.restore();
        fx.drawFlash?.(g, w, h);
        scoreStrip(g, ps.filter(s => !s.gone), '🧨', s => (s.out ? s.outAt : 1e4), { text: s => (s.out ? '💥' : s === holder ? '🧨' : '💪'), dim: s => s.out });
        if (!holder && !ended) text(g, alive().length === ps.filter(s => !s.gone).length ? '¡Preparados!' : '¡Siguiente ronda!', w / 2, 120, 40, { fill: '#ffd34d' });
      },
    };
  },
};
