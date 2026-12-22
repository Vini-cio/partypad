// Catapulta de regalos: aim with the stick (direction is the angle, how far you push is the power)
// and launch presents at the targets. Everyone sees their own dotted arc on the TV.
import { text, roundRect, star, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';

const W = 1600, GROUND = 820, GRAV = 900;
const MIN_V = 380, MAX_V = 1150, CD = 1.1;
const DURATION_BASE = 60;

export default {
  id: 'catapult',
  name: 'Catapulta de regalos',
  emoji: '🏰',
  color: '#8d6e63',
  cat: 'accion',
  desc: 'Apunta con el joystick (cuanto más lo empujes, más fuerte) y lanza regalos con 🎁 a las dianas. Verás tu parábola en la tele.',
  controls: 'stick',
  aLabel: '🎁',
  hint: 'Apunta: dirección y fuerza · 🎁 lanza',
  snow: false,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => ({ p, x: 90 + i * (420 / Math.max(1, n - 1 || 1)), y: GROUND, ang: -0.7, pow: 0.6, cd: 0, score: 0, hits: 0, seed: p.seed, fireT: 0 }));
    if (n === 1) ps[0].x = 250;
    const shots = [];
    const targets = [];
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, spawnT = 0;

    function spawnTarget() {
      const gold = Math.random() < 0.15;
      const air = Math.random() < 0.4;
      targets.push({
        x: 820 + Math.random() * 700, y: air ? 260 + Math.random() * 320 : GROUND - 40, r: gold ? 30 : 42,
        vx: air ? (Math.random() - 0.5) * 160 : 0, gold, life: 9 + Math.random() * 5, hit: 0,
      });
    }
    for (let i = 0; i < 4; i++) spawnTarget();
    const launchV = s => { const v = MIN_V + (MAX_V - MIN_V) * s.pow; return { vx: Math.cos(s.ang) * v, vy: Math.sin(s.ang) * v }; };

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.hits} 🎯` })));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') {
          const x = clamp(+msg.x || 0, -1, 1), y = clamp(+msg.y || 0, -1, 1);
          const l = Math.hypot(x, y);
          if (l > 0.2) {
            // only forwards and upwards
            s.ang = clamp(Math.atan2(y, Math.max(0.05, x)), -1.45, 0.1);
            s.pow = clamp((l - 0.2) / 0.8, 0, 1);
          }
        } else if (msg.k === 'a' && s.cd <= 0) {
          s.cd = CD; s.fireT = 0.25;
          const v = launchV(s);
          shots.push({ x: s.x + 20, y: s.y - 70, vx: v.vx, vy: v.vy, owner: s, rot: 0 });
          sfx.throw();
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
        if (spawnT <= 0 && targets.length < 6) { spawnTarget(); spawnT = 1.2; }
        for (const s of ps) { s.cd -= dt; s.fireT -= dt; }
        for (let i = targets.length - 1; i >= 0; i--) {
          const tg = targets[i];
          tg.life -= dt;
          if (tg.hit > 0) { tg.hit -= dt; if (tg.hit <= 0) targets.splice(i, 1); continue; }
          tg.x += tg.vx * dt;
          if (tg.x < 760 || tg.x > W - 40) tg.vx *= -1;
          if (tg.life <= 0) targets.splice(i, 1);
        }
        for (let i = shots.length - 1; i >= 0; i--) {
          const sh = shots[i];
          sh.vy += GRAV * dt;
          sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.rot += dt * 8;
          let gone = false;
          for (const tg of targets) {
            if (tg.hit > 0) continue;
            if (Math.hypot(sh.x - tg.x, sh.y - tg.y) < tg.r + 14) {
              const pts = tg.gold ? 3 : 1;
              sh.owner.score += pts; sh.owner.hits++;
              tg.hit = 0.4;
              gone = true;
              if (tg.gold) sfx.bigCoin(); else sfx.coin();
              fx.burst(tg.x, tg.y, { n: 18, colors: [sh.owner.p.color, '#ffd34d', '#fff'], speed: 340, size: 9, life: 0.6 });
              fx.pop(tg.x, tg.y - 50, `+${pts}`, { fill: sh.owner.p.color, size: 34 });
              api.sendTo(sh.owner.p.id, { t: 'vibrate', ms: 60 });
              break;
            }
          }
          if (!gone && (sh.y > GROUND || sh.x > W + 60)) {
            gone = true;
            if (sh.y > GROUND) { fx.burst(sh.x, GROUND, { n: 8, colors: ['#fff', '#ddd'], speed: 160, size: 6, life: 0.4 }); sfx.splat(); }
          }
          if (gone) shots.splice(i, 1);
        }
      },
      draw(g, w, h) {
        const s = Math.min(w / W, h / 900);
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#87cefa'); sky.addColorStop(1, '#e0f4ff');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        const [ox, oy] = fx.offset();
        g.save();
        g.translate((w - W * s) / 2 + ox, (h - 900 * s) / 2 + oy);
        g.scale(s, s);
        g.fillStyle = '#f7fbff'; g.fillRect(-300, GROUND, W + 600, 200);
        g.fillStyle = INK; g.fillRect(-300, GROUND - 3, W + 600, 6);
        // aim arcs
        for (const pl of ps) {
          const v = launchV(pl);
          g.fillStyle = pl.p.color;
          let x = pl.x + 20, y = pl.y - 70, vx = v.vx, vy = v.vy;
          for (let k = 0; k < 22; k++) {
            for (let m = 0; m < 4; m++) { vy += GRAV * 0.012; x += vx * 0.012; y += vy * 0.012; }
            if (y > GROUND) break;
            g.globalAlpha = 0.85 - k * 0.035;
            g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
          }
          g.globalAlpha = 1;
        }
        for (const tg of targets) {
          const k = tg.hit > 0 ? 1 + (0.4 - tg.hit) * 2 : 1;
          g.save(); g.translate(tg.x, tg.y); g.scale(k, k); g.globalAlpha = tg.hit > 0 ? tg.hit / 0.4 : Math.min(1, tg.life);
          if (tg.gold) star(g, 0, 0, tg.r, '#ffcc00', t);
          else {
            for (const [r, c] of [[1, '#e8283b'], [0.7, '#fff'], [0.4, '#e8283b'], [0.15, '#fff']]) { g.fillStyle = c; g.beginPath(); g.arc(0, 0, tg.r * r, 0, Math.PI * 2); g.fill(); }
            g.lineWidth = 4; g.strokeStyle = INK; g.beginPath(); g.arc(0, 0, tg.r, 0, Math.PI * 2); g.stroke();
          }
          g.restore(); g.globalAlpha = 1;
          if (tg.y > GROUND - 60 && tg.hit <= 0) { g.fillStyle = '#7a4b2a'; g.fillRect(tg.x - 4, tg.y + tg.r - 4, 8, GROUND - tg.y - tg.r + 4); }
        }
        for (const pl of ps) {
          // catapult
          g.fillStyle = '#8d5a33'; roundRect(g, pl.x - 40, pl.y - 26, 80, 22, 6); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.fillStyle = INK; for (const wx of [-26, 26]) { g.beginPath(); g.arc(pl.x + wx, pl.y - 4, 9, 0, Math.PI * 2); g.fill(); }
          g.save(); g.translate(pl.x, pl.y - 26); g.rotate(pl.fireT > 0 ? pl.ang * 0.5 : -0.4);
          g.fillStyle = '#a0522d'; g.fillRect(-4, -70, 8, 70); g.strokeRect(-4, -70, 8, 70);
          g.restore();
          drawBuddy(g, pl.x - 46, pl.y, 24, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, mood: pl.fireT > 0 ? 'win' : 'focus', lookX: 1, lookY: -0.5 });
          text(g, pl.p.name, pl.x - 10, pl.y + 30, 17, { fill: pl.p.color });
          if (pl.cd <= 0) { g.fillStyle = '#e8283b'; roundRect(g, pl.x - 10, pl.y - 100, 20, 18, 4); g.fill(); g.fillStyle = '#ffd34d'; g.fillRect(pl.x - 2, pl.y - 100, 4, 18); }
        }
        for (const sh of shots) {
          g.save(); g.translate(sh.x, sh.y); g.rotate(sh.rot);
          roundRect(g, -13, -13, 26, 26, 5); g.fillStyle = sh.owner.p.color; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          g.fillStyle = '#ffd34d'; g.fillRect(-3, -13, 6, 26);
          g.restore();
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🏰', p => p.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
