// Vuelo de renos: tap to flap and fly through the gaps between chimneys. Hitting one knocks you
// back for a moment. Every chimney you pass is a point.
import { text, roundRect, INK, shade } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';

const H = 900;
const PX = 420;          // where the flyers sit on screen (world x)
const GRAV = 1900;
const FLAP = -620;
const GAP = 270;
const R = 26;
const DURATION_BASE = 50;

export default {
  id: 'flap',
  name: 'Vuelo de renos',
  emoji: '🦌',
  color: '#ff8fb8',
  cat: 'accion',
  desc: 'Toca para aletear y cuela entre las chimeneas. Si chocas, pierdes unos segundos. ¡Cada chimenea es un punto!',
  controls: 'tap',
  tapLabel: '🪽 ¡ALETEA!',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const birds = api.players.map((p, i) => ({ p, y: 380 + (i - (n - 1) / 2) * 30, vy: 0, dx: (i - (n - 1) / 2) * 18, stun: 0, safe: 0, score: 0, seed: p.seed, flapT: 0 }));
    const pipes = [];
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, dist = 0, nextPipe = 500, ended = false, W = 1600;
    const speed = () => 300 + t * 4;

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...birds].sort((a, b) => b.score - a.score).map(b => ({ id: b.p.id, score: b.score, label: `${b.score} 🏠` })));
    }

    return {
      input(pid, msg) {
        const b = birds.find(b => b.p.id === pid);
        if (!b || msg.k !== 'tap' || b.stun > 0) return;
        b.vy = FLAP;
        b.flapT = 0.15;
        sfx.step();
      },
      leave(pid) {
        const i = birds.findIndex(b => b.p.id === pid);
        if (i >= 0) birds.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        const v = speed();
        dist += v * dt;
        for (const pp of pipes) pp.x -= v * dt;
        while (pipes.length && pipes[0].x < -200) pipes.shift();
        nextPipe -= v * dt;
        if (nextPipe <= 0) {
          const gap = Math.max(200, GAP - t * 1.2);
          const cy = 220 + Math.random() * (H - 440);
          pipes.push({ x: W + 100, cy, gap, passed: new Set() });
          nextPipe = Math.max(330, 460 - t * 2);
        }
        for (const b of birds) {
          b.stun -= dt; b.safe -= dt; b.flapT -= dt;
          b.vy = Math.min(900, b.vy + GRAV * dt);
          b.y += b.vy * dt;
          if (b.y > H - R) { b.y = H - R; b.vy = b.stun > 0 ? 0 : -300; }
          if (b.y < R) { b.y = R; b.vy = 0; }
          const x = PX + b.dx;
          for (const pp of pipes) {
            const inX = Math.abs(pp.x - x) < 55 + R * 0.8;
            if (inX && b.safe <= 0 && b.stun <= 0 && Math.abs(b.y - pp.cy) > pp.gap / 2 - R * 0.8) {
              b.stun = 1.3; b.safe = 2.4; b.vy = -200;
              sfx.hit();
              fx.burst(x, b.y, { n: 12, colors: ['#fff', '#ffd34d'], speed: 300, size: 9, life: 0.5 });
              fx.pop(x, b.y - 50, '¡PUMBA!', { fill: '#ff5a5f', size: 30 });
              api.sendTo(b.p.id, { t: 'vibrate', ms: 220 });
            }
            if (pp.x < x - 60 && !pp.passed.has(b) && b.stun <= 0) {
              pp.passed.add(b);
              b.score++;
              sfx.coin();
              fx.pop(x, b.y - 46, '+1', { fill: b.p.color, size: 26 });
            } else if (pp.x < x - 60) pp.passed.add(b);
          }
        }
      },
      draw(g, w, h) {
        const s = h / H;
        W = w / s;
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#1b2a5a'); sky.addColorStop(1, '#5b6fb5');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        g.scale(s, s);
        // moon and parallax snowy hills
        g.fillStyle = '#fff6d0'; g.beginPath(); g.arc(W * 0.8, 150, 60, 0, Math.PI * 2); g.fill();
        for (const [k, col, yy] of [[0.2, '#3a4f8f', 760], [0.45, '#e9f3ff', 830]]) {
          g.fillStyle = col;
          g.beginPath(); g.moveTo(0, H);
          for (let x = 0; x <= W + 40; x += 40) g.lineTo(x, yy + Math.sin((x + dist * k) / 140) * 30);
          g.lineTo(W, H); g.closePath(); g.fill();
        }
        // chimneys
        for (const pp of pipes) {
          const top = pp.cy - pp.gap / 2, bot = pp.cy + pp.gap / 2;
          for (const [y0, y1, cap] of [[-20, top, top - 34], [bot, H + 20, bot]]) {
            g.fillStyle = '#b5483a';
            roundRect(g, pp.x - 52, y0, 104, y1 - y0, 6); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
            g.strokeStyle = shade('#b5483a', -0.25); g.lineWidth = 3;
            for (let y = y0 + 20; y < y1; y += 30) { g.beginPath(); g.moveTo(pp.x - 50, y); g.lineTo(pp.x + 50, y); g.stroke(); }
            g.fillStyle = '#8f3528'; roundRect(g, pp.x - 64, cap, 128, 34, 8); g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
            g.fillStyle = '#fff'; roundRect(g, pp.x - 66, cap - 8, 132, 16, 8); g.fill();
          }
        }
        for (const b of birds) {
          const x = PX + b.dx;
          g.globalAlpha = b.safe > 0 && b.stun <= 0 && Math.floor(t * 12) % 2 ? 0.4 : 1;
          // antlers
          g.strokeStyle = '#7a4b2a'; g.lineWidth = 5; g.lineCap = 'round';
          drawBuddy(g, x, b.y + R, R, b.p.color, { t, seed: b.seed, style: b.p.style, img: b.p.img, tilt: Math.max(-0.5, Math.min(0.7, b.vy / 900)), mood: b.stun > 0 ? 'dizzy' : b.flapT > 0 ? 'win' : 'focus', shadow: false, hat: null, sq: b.flapT > 0 ? 0.85 : 1 });
          // little wings
          const wy = b.flapT > 0 ? -14 : 8;
          g.fillStyle = '#fff';
          for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(x + sd * R * 1.05, b.y + wy, 16, 9, sd * 0.6, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); }
          if (b.stun > 0) drawDizzy(g, x, b.y - R * 1.4, R, t);
          g.globalAlpha = 1;
          text(g, b.p.name, x, b.y + R + 22, 18, { fill: b.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, birds, '🦌', b => b.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
