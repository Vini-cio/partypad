// Carrera de plataformas: run and jump over the gaps to reach the flag. Falling sends you back
// to the last platform you stood on. The camera follows the leader and pulls the rest along.
import { text, roundRect, star, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';

const H = 900;
const R = 28;
const GRAV = 2300, JUMP = -960, RUN = 420;
const GOAL = 7200;
const DURATION_BASE = 80;

function makeLevel() {
  const plats = [{ x: -400, y: 760, w: 1100 }];
  let x = 700;
  while (x < GOAL + 200) {
    const gap = 110 + Math.random() * 130;
    x += gap;
    const prev = plats[plats.length - 1];
    const y = clamp(prev.y + (Math.random() - 0.5) * 260, 430, 800);
    const w = 200 + Math.random() * 260;
    plats.push({ x, y, w });
    // sometimes a small floating step with a star
    if (Math.random() < 0.35) plats.push({ x: x + w * 0.3, y: y - 190, w: 120, small: true });
    x += w;
  }
  plats.push({ x: GOAL - 100, y: 700, w: 700, goal: true });
  return plats.sort((a, b) => a.x - b.x);
}

export default {
  id: 'platform',
  name: 'Carrera de plataformas',
  emoji: '🏃',
  color: '#ffcc00',
  cat: 'accion',
  desc: 'Corre con el joystick y salta los huecos con ⤴️. Si caes, vuelves a la última plataforma. ¡Llega primero a la meta!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Izquierda/derecha para correr · ⤴️ salta',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const plats = makeLevel();
    const stars = plats.filter(p => p.small).map(p => ({ x: p.x + p.w / 2, y: p.y - 50, taken: false }));
    const runners = api.players.map((p, i) => ({ p, x: 100 + i * 50, y: 760, vx: 0, vy: 0, ix: 0, ground: true, coyote: 0, jumpBuf: 0, safe: { x: 100, y: 760 }, dead: 0, done: null, best: 0, walk: 0, seed: p.seed, face: 1 }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, cam = 0, ended = false, finishers = 0, endAt = null, VW = 1600;

    function end() {
      if (ended) return;
      ended = true;
      const rank = [...runners].sort((a, b) => (a.done === null) - (b.done === null) || (a.done ?? 0) - (b.done ?? 0) || b.best - a.best);
      api.finish(rank.map(r => ({ id: r.p.id, score: r.done !== null ? 1e6 - r.done : r.best, label: r.done !== null ? `${r.done.toFixed(1)} s` : `${Math.round(r.best / GOAL * 100)} %` })));
    }

    return {
      input(pid, msg) {
        const r = runners.find(r => r.p.id === pid);
        if (!r) return;
        if (msg.k === 'stick') r.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a') r.jumpBuf = 0.15;
      },
      leave(pid) {
        const i = runners.findIndex(r => r.p.id === pid);
        if (i >= 0) runners.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0 || (endAt !== null && t >= endAt)) return end();
        hurry(tick, left);
        const lead = Math.max(...runners.map(r => r.x), 0);
        cam += (Math.max(0, lead - VW * 0.55) - cam) * Math.min(1, dt * 3);
        for (const r of runners) {
          r.jumpBuf -= dt; r.coyote -= dt;
          if (r.dead > 0) {
            r.dead -= dt;
            if (r.dead <= 0) {
              // back on the last safe platform, or the first one still on screen
              let pl = plats.find(p => !p.small && r.safe.x >= p.x && r.safe.x <= p.x + p.w && p.x + p.w > cam + 80);
              if (!pl) pl = plats.find(p => !p.small && p.x + p.w > cam + 120);
              r.x = clamp(Math.max(r.safe.x, cam + 80), pl.x + 20, pl.x + pl.w - 20);
              r.y = pl.y - 160; r.vx = r.vy = 0;
            }
            continue;
          }
          if (r.done !== null) { r.vx *= 0.9; }
          else r.vx += (r.ix * RUN - r.vx) * Math.min(1, dt * 12);
          if (Math.abs(r.ix) > 0.2) r.face = Math.sign(r.ix);
          if (r.jumpBuf > 0 && (r.ground || r.coyote > 0)) { r.vy = JUMP; r.ground = false; r.coyote = 0; r.jumpBuf = 0; sfx.step(); fx.dust(r.x, r.y, -Math.PI / 2, 4); }
          r.vy = Math.min(1400, r.vy + GRAV * dt);
          const oldY = r.y;
          r.x += r.vx * dt;
          r.y += r.vy * dt;
          // keep up with the camera
          if (r.x < cam + 30) { r.x = cam + 30; }
          const was = r.ground;
          r.ground = false;
          if (r.vy >= 0) for (const p of plats) {
            if (r.x > p.x - 10 && r.x < p.x + p.w + 10 && oldY <= p.y + 2 && r.y >= p.y) {
              r.y = p.y; r.vy = 0; r.ground = true;
              if (!p.small) r.safe = { x: clamp(r.x, p.x + 30, p.x + p.w - 30), y: p.y };
              if (!was) fx.dust(r.x, r.y, 0, 3);
              break;
            }
          }
          if (was && !r.ground) r.coyote = 0.1;
          r.walk += Math.abs(r.vx) * dt * 0.05;
          r.best = Math.max(r.best, r.x);
          for (const st of stars) {
            if (!st.taken && Math.hypot(st.x - r.x, st.y - (r.y - R)) < 50) {
              st.taken = true; sfx.coin();
              fx.sparkle(st.x, st.y, '#ffe066', 12);
              // a star gives a little speed boost forward
              r.x += 60;
              fx.pop(st.x, st.y - 30, '¡Impulso!', { fill: r.p.color, size: 24 });
            }
          }
          if (r.y > H + 120) {
            r.dead = 0.9;
            sfx.fail();
            api.sendTo(r.p.id, { t: 'vibrate', ms: 200 });
          }
          if (r.done === null && r.x >= GOAL) {
            r.done = t; finishers++;
            sfx.finish(); fx.confetti(VW, 60);
            api.sendTo(r.p.id, { t: 'vibrate', ms: 200 });
            if (finishers === runners.length) endAt = t + 1.5;
            else if (finishers === 1) endAt = Math.min(DURATION, t + 12);
          }
        }
      },
      draw(g, w, h) {
        const s = h / H;
        VW = w / s;
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#7fc8ff'); sky.addColorStop(1, '#d9f0ff');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        g.scale(s, s);
        // far hills
        g.fillStyle = '#b8e0c8';
        g.beginPath(); g.moveTo(0, H);
        for (let x = 0; x <= VW + 60; x += 60) g.lineTo(x, 640 + Math.sin((x + cam * 0.3) / 200) * 60);
        g.lineTo(VW, H); g.closePath(); g.fill();
        g.translate(-cam, 0);
        for (const p of plats) {
          if (p.x > cam + VW + 50 || p.x + p.w < cam - 50) continue;
          const dep = p.small ? 30 : H - p.y + 40;
          roundRect(g, p.x, p.y, p.w, dep, 14);
          g.fillStyle = p.small ? '#c98a4b' : '#8d5a33'; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
          roundRect(g, p.x - 4, p.y - 6, p.w + 8, 26, 12);
          g.fillStyle = p.goal ? '#ffd34d' : '#5cc35f'; g.fill(); g.stroke();
          if (!p.small) { g.fillStyle = '#fff'; g.fillRect(p.x + 10, p.y - 4, p.w - 20, 6); }
        }
        // goal flag
        g.fillStyle = INK; g.fillRect(GOAL - 4, 500, 8, 200);
        for (let k = 0; k < 4; k++) for (let m = 0; m < 3; m++) { g.fillStyle = (k + m) % 2 ? INK : '#fff'; g.fillRect(GOAL + 4 + k * 22, 500 + m * 20, 22, 20); }
        for (const st of stars) if (!st.taken) star(g, st.x, st.y + Math.sin(t * 4 + st.x) * 6, 22, '#ffcc00', t);
        for (const r of runners) {
          if (r.dead > 0) continue;
          drawBuddy(g, r.x, r.y, R, r.p.color, { t, seed: r.seed, style: r.p.style, img: r.p.img, walk: r.ground ? r.walk : 0, lookX: r.face, mood: r.done !== null ? 'win' : r.ground ? 'happy' : 'focus', sq: r.ground ? 1 : 1.08 });
          text(g, r.p.name, r.x, r.y - R * 2.9, 18, { fill: r.p.color });
        }
        fx.draw(g);
        g.restore();
        // progress bar
        const bw = Math.min(600, w * 0.45), bx = w / 2 - bw / 2, by = h - 30;
        roundRect(g, bx, by - 8, bw, 16, 8); g.fillStyle = 'rgba(255,255,255,.8)'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
        for (const r of runners) { g.beginPath(); g.arc(bx + clamp(r.best / GOAL, 0, 1) * bw, by, 10, 0, Math.PI * 2); g.fillStyle = r.p.color; g.fill(); g.stroke(); }
        text(g, '🏁', bx + bw + 20, by, 22, { stroke: null });
        scoreStrip(g, runners, '🏃', r => (r.done !== null ? 1e6 - r.done : r.best), { text: r => (r.done !== null ? '🏁' : `${Math.round(clamp(r.best / GOAL, 0, 1) * 100)}%`) });
        timer(g, w, (endAt ?? DURATION) - t);
      },
    };
  },
};
