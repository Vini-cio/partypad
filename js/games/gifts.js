// Lluvia de regalos: a sleigh flies over the village dropping presents.
// Catch gifts (+1) and golden stars (+3), dodge the coal (-2 and you get stunned).
import { text, badge, star, rng, panel, INK, ease, clamp01, shade, roundRect } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX, Snow } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scaled } from './kit.js';

const W = 1600;
const H = 900;
const GROUND = H - 90;
const R = 46;
const SPEED = 760;
const DURATION_BASE = 40;
const GIFT_COLORS = ['#e8283b', '#2ecc71', '#3fa7ff', '#b46bff', '#ff8c42', '#ff6fb5'];

export default {
  id: 'gifts',
  name: 'Lluvia de regalos',
  emoji: '🎁',
  color: '#00b8a9',
  desc: 'Atrapa los regalos que caen del trineo. La estrella dorada vale 3… ¡y esquiva el carbón!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Muévete a los lados · ⤴️ salta',
  snow: false,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const buds = api.players.map((p, i) => ({
      p, x: ((i + 1) / (n + 1)) * W, vx: 0, ix: 0, lift: 0, vl: 0, sq: 1, dir: 1, walk: 0, stun: 0, score: 0, seed: p.seed,
    }));
    const items = [];
    const fx = new FX();
    const snow = new Snow(80, 0.8);
    const rand = rng(99);
    const stars = Array.from({ length: 60 }, () => ({ x: rand() * W, y: rand() * H * 0.5, r: 1 + rand() * 2, ph: rand() * 6 }));
    const houses = Array.from({ length: 9 }, (_, i) => ({ x: i * 190 + rand() * 60, w: 110 + rand() * 50, h: 80 + rand() * 60, c: ['#6b3a4a', '#3d4f7a', '#5a4a7a', '#7a4a3a'][(rand() * 4) | 0], win: rand() }));
    let t = 0, spawnT = 1, ended = false, lastTick = 99;
    const sleigh = { x: -300, dir: 1 };

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...buds].sort((a, b) => b.score - a.score).map(b => ({ id: b.p.id, score: b.score, label: `${b.score} 🎁` })));
    }

    function drop() {
      const k = t / DURATION;
      const roll = Math.random();
      const kind = roll < 0.07 ? 'gold' : roll < 0.07 + 0.16 + 0.12 * k ? 'coal' : 'gift';
      items.push({
        x: clamp(sleigh.x + (Math.random() - 0.5) * 120, 60, W - 60), y: 150, vy: 160 + 260 * k + Math.random() * 90,
        kind, color: GIFT_COLORS[(Math.random() * GIFT_COLORS.length) | 0], rot: (Math.random() - 0.5) * 0.6, vr: (Math.random() - 0.5) * 3, size: 30 + Math.random() * 10,
      });
    }

    return {
      input(pid, msg) {
        const b = buds.find(b => b.p.id === pid);
        if (!b) return;
        if (msg.k === 'stick') b.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a' && b.lift <= 0 && b.stun <= 0) { b.vl = 1050; b.sq = 1.25; sfx.step(); }
      },

      leave(pid) {
        const i = buds.findIndex(b => b.p.id === pid);
        if (i >= 0) buds.splice(i, 1);
      },

      update(dt) {
        t += dt;
        fx.update(dt);
        snow.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        if (left <= 5 && Math.ceil(left) !== lastTick) { lastTick = Math.ceil(left); sfx.hurry(); }

        // sleigh flies back and forth
        sleigh.x += sleigh.dir * (360 + 160 * (t / DURATION)) * dt;
        if (sleigh.x > W + 300) { sleigh.dir = -1; sfx.bells(); }
        if (sleigh.x < -300) { sleigh.dir = 1; sfx.bells(); }
        spawnT -= dt;
        if (spawnT <= 0 && sleigh.x > 40 && sleigh.x < W - 40) {
          drop();
          spawnT = (0.6 - 0.33 * (t / DURATION)) / (0.7 + 0.12 * Math.max(1, buds.length));
        }

        for (const b of buds) {
          b.stun -= dt;
          const target = b.stun > 0 ? 0 : b.ix * SPEED;
          b.vx += (target - b.vx) * Math.min(1, dt * 12);
          b.x = clamp(b.x + b.vx * dt, R, W - R);
          if (Math.abs(b.vx) > 30) b.dir = Math.sign(b.vx);
          b.walk += Math.abs(b.vx) * dt * 0.04;
          b.vl -= 2600 * dt;
          b.lift += b.vl * dt;
          if (b.lift <= 0) { if (b.vl < -400) { b.sq = 0.75; fx.dust(b.x, GROUND, -Math.PI / 2, 4); } b.lift = 0; b.vl = 0; }
          b.sq += (1 - b.sq) * Math.min(1, dt * 12);
        }

        for (let i = items.length - 1; i >= 0; i--) {
          const it = items[i];
          it.y += it.vy * dt;
          it.rot += it.vr * dt;
          const hit = buds.find(b => b.stun <= 0 && Math.abs(b.x - it.x) < R + it.size * 0.4 && it.y > GROUND - b.lift - R * 2.3 && it.y < GROUND - b.lift + 10);
          if (hit) {
            items.splice(i, 1);
            if (it.kind === 'coal') {
              hit.score = Math.max(0, hit.score - 2);
              hit.stun = 1.1;
              sfx.hit();
              fx.shake(10, 0.3);
              fx.burst(it.x, it.y, { n: 16, colors: ['#333', '#555', '#222'], speed: 320, size: 8 });
              fx.pop(hit.x, GROUND - R * 3.2, '¡Carbón! -2', { fill: '#9aa0b5', size: 34 });
              api.sendTo(hit.p.id, { t: 'vibrate', ms: 250 });
            } else {
              const v = it.kind === 'gold' ? 3 : 1;
              hit.score += v;
              if (v === 3) { sfx.bigCoin(); fx.flash('#fff3b0', 0.2); } else sfx.coin();
              fx.sparkle(it.x, it.y, it.kind === 'gold' ? '#ffb300' : it.color, v === 3 ? 22 : 10);
              fx.pop(hit.x, GROUND - R * 3.2 - hit.lift, `+${v}`, { fill: hit.p.color, size: v === 3 ? 46 : 34 });
              api.sendTo(hit.p.id, { t: 'vibrate', ms: v === 3 ? 90 : 25 });
            }
          } else if (it.y > GROUND + 10) {
            items.splice(i, 1);
            fx.burst(it.x, GROUND + 6, { n: 6, colors: ['#ffffff', '#dfeefa'], speed: 140, size: 7, life: 0.5 });
          }
        }
      },

      draw(g, w, h) {
        const [ox, oy] = fx.offset();
        const s = Math.min(w / W, h / H);
        const ax = (w - W * s) / 2, ay = (h - H * s) / 2;
        g.fillStyle = '#0b1640';
        g.fillRect(0, 0, w, h);
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);

        // night sky, moon, village
        const sky = g.createLinearGradient(0, 0, 0, GROUND);
        sky.addColorStop(0, '#0b1640');
        sky.addColorStop(1, '#34509e');
        g.fillStyle = sky;
        g.fillRect(-200, -200, W + 400, GROUND + 200);
        for (const st of stars) {
          g.globalAlpha = 0.5 + Math.sin(t * 2 + st.ph) * 0.4;
          g.fillStyle = '#fff';
          g.beginPath(); g.arc(st.x, st.y, st.r, 0, Math.PI * 2); g.fill();
        }
        g.globalAlpha = 1;
        g.fillStyle = '#fff6d0';
        g.beginPath(); g.arc(1360, 120, 60, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#e9dfb6';
        g.beginPath(); g.arc(1340, 105, 12, 0, Math.PI * 2); g.arc(1385, 140, 9, 0, Math.PI * 2); g.fill();

        g.fillStyle = '#dfeefa';
        g.beginPath();
        g.moveTo(-200, GROUND);
        for (let x = -200; x <= W + 200; x += 40) g.lineTo(x, GROUND - 120 - Math.sin(x * 0.004) * 30);
        g.lineTo(W + 200, GROUND);
        g.fill();
        for (const hs of houses) {
          const base = GROUND - 100 - Math.sin(hs.x * 0.004) * 30;
          g.fillStyle = hs.c;
          g.fillRect(hs.x, base - hs.h, hs.w, hs.h + 40);
          g.beginPath();
          g.moveTo(hs.x - 12, base - hs.h); g.lineTo(hs.x + hs.w / 2, base - hs.h - 50); g.lineTo(hs.x + hs.w + 12, base - hs.h);
          g.fillStyle = '#fff';
          g.fill();
          for (let k = 0; k < 2; k++) {
            g.fillStyle = (Math.sin(t * 0.7 + hs.win * 9 + k) > -0.6) ? '#ffd56b' : '#3a3550';
            g.fillRect(hs.x + 18 + k * (hs.w - 56), base - hs.h + 22, 20, 22);
          }
        }

        // sleigh
        const sy = 100 + Math.sin(t * 2) * 18;
        g.save();
        g.translate(sleigh.x, sy);
        g.scale(sleigh.dir, 1);
        g.strokeStyle = '#c9a227';
        g.lineWidth = 3;
        g.beginPath(); g.moveTo(40, 0); g.lineTo(150, -6); g.stroke();
        for (const rx of [150, 230]) { // reindeer
          g.fillStyle = '#8b5a2b';
          g.beginPath(); g.ellipse(rx, 0, 34, 16, 0, 0, Math.PI * 2); g.fill();
          g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          g.beginPath(); g.arc(rx + 34, -16, 12, 0, Math.PI * 2); g.fill(); g.stroke();
          g.strokeStyle = '#5a3a1a';
          g.beginPath(); g.moveTo(rx + 30, -26); g.lineTo(rx + 24, -44); g.moveTo(rx + 27, -36); g.lineTo(rx + 16, -40); g.stroke();
          g.fillStyle = rx === 230 ? '#ff3b3b' : INK;
          g.beginPath(); g.arc(rx + 46, -14, 4, 0, Math.PI * 2); g.fill();
          g.strokeStyle = INK;
          const leg = Math.sin(t * 12 + rx) * 8;
          g.beginPath(); g.moveTo(rx - 18, 12); g.lineTo(rx - 22 + leg, 30); g.moveTo(rx + 18, 12); g.lineTo(rx + 22 - leg, 30); g.stroke();
        }
        g.fillStyle = '#8b5a2b'; // sack
        g.beginPath(); g.ellipse(-30, -30, 34, 30, 0, 0, Math.PI * 2); g.fill();
        g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
        roundRect(g, -70, -20, 120, 44, 16);
        g.fillStyle = '#e8283b'; g.fill(); g.stroke();
        g.strokeStyle = '#ffd34d'; g.lineWidth = 5;
        g.beginPath(); g.moveTo(-80, 34); g.quadraticCurveTo(0, 44, 70, 30); g.stroke();
        g.restore();

        // ground
        g.fillStyle = '#f5fbff';
        g.fillRect(-200, GROUND - 4, W + 400, H - GROUND + 200);
        g.fillStyle = INK;
        g.fillRect(-200, GROUND - 8, W + 400, 5);

        // falling items
        for (const it of items) {
          g.save();
          g.translate(it.x, it.y);
          g.rotate(it.rot);
          const z = it.size;
          if (it.kind === 'gift') {
            roundRect(g, -z / 2, -z / 2, z, z, 6);
            g.fillStyle = it.color; g.fill();
            g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
            g.fillStyle = '#ffd34d';
            g.fillRect(-4, -z / 2, 8, z);
            g.fillRect(-z / 2, -4, z, 8);
            g.beginPath(); g.ellipse(-8, -z / 2 - 4, 9, 6, -0.5, 0, Math.PI * 2); g.ellipse(8, -z / 2 - 4, 9, 6, 0.5, 0, Math.PI * 2);
            g.fill(); g.stroke();
          } else if (it.kind === 'gold') {
            g.fillStyle = 'rgba(255,220,80,.35)';
            g.beginPath(); g.arc(0, 0, z * 1.3, 0, Math.PI * 2); g.fill();
            star(g, 0, 0, z * 0.85, '#ffb300', t * 3);
          } else {
            g.beginPath();
            for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2, rr = z * (0.42 + ((k * 37) % 10) / 60); g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
            g.closePath();
            g.fillStyle = '#2b2b33'; g.fill();
            g.lineWidth = 3; g.strokeStyle = '#000'; g.stroke();
            g.fillStyle = '#5a5a66';
            g.beginPath(); g.arc(-z * 0.12, -z * 0.12, z * 0.1, 0, Math.PI * 2); g.fill();
          }
          g.restore();
        }

        // players
        const leader = Math.max(1, ...buds.map(b => b.score));
        for (const b of buds) {
          drawBuddy(g, b.x, GROUND, R, b.p.color, {
            t, seed: b.seed, style: b.p.style, img: b.p.img, lift: b.lift, sq: b.sq, walk: Math.abs(b.vx) > 30 ? b.walk : 0,
            lookX: b.dir, lookY: -0.6, mood: b.stun > 0 ? 'dizzy' : b.lift > 0 ? 'win' : 'happy', crown: b.score === leader && b.score > 0,
          });
          if (b.stun > 0) drawDizzy(g, b.x, GROUND - b.lift - R * 2.6, R, t);
          text(g, `${b.p.name} · ${b.score}`, clamp(b.x, 90, W - 90), GROUND + 40, 26, { fill: b.p.color });
        }
        fx.draw(g);
        g.restore();
        snow.draw(g, w, h);

        badge(g, 24, 42, '🎁 Lluvia de regalos', 24);
        const left = Math.max(0, DURATION - t);
        badge(g, w / 2, 42, `⏱ 0:${String(Math.ceil(left)).padStart(2, '0')}`, 30, { align: 'center', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
      },
    };
  },
};
