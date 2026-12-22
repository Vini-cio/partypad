import { text, badge, roundRect, star, rng, panel, INK, ease, clamp01 } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { XMAS } from '../theme.js';
import { arenaBackdrop } from './art.js';
import { scaled } from './kit.js';

const W = 1600; // arena size in world units
const H = 900;
const R = 36; // player radius
const STAR_R = 24;
const SPEED = 430;
const DASH_SPEED = 1150;
const DASH_TIME = 0.22;
const DASH_COOLDOWN = 1.2;
const DURATION_BASE = 45;
const MAX_STARS = 7;
const GOLD_EVERY = 11; // seconds between golden stars (worth 3)

export default {
  id: 'stars',
  name: 'Caza estrellas',
  emoji: '⭐',
  color: '#2ecc71',
  desc: 'Recoge estrellas con el joystick. Embiste con 💨 para robarlas. ¡La dorada vale 3!',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Arrastra para moverte · 💨 embiste',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const blobs = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return {
        p, x: W / 2 + Math.cos(a) * 300, y: H / 2 + Math.sin(a) * 250,
        vx: 0, vy: 0, ix: 0, iy: 0, dx: Math.cos(a), dy: Math.sin(a),
        stars: 0, dashT: 0, cd: 0, stun: 0, walk: 0, trail: [], seed: p.seed, bounce: 0,
      };
    });
    const items = [];
    const fx = new FX();
    const rand = rng(42);
    const flowers = Array.from({ length: 26 }, () => ({ x: 40 + rand() * (W - 80), y: 40 + rand() * (H - 80), c: ['#fff', '#ffd34d', '#ff8fb8', '#b9a6ff'][(rand() * 4) | 0], s: 0.7 + rand() * 0.6 }));
    let t = 0;
    let spawnT = 0;
    let goldT = GOLD_EVERY;
    let lastTick = 99;
    let hurryT = -1;
    let ended = false;

    const r = (lo, hi) => lo + Math.random() * (hi - lo);
    function spawn(o = {}) {
      items.push({ x: clamp(o.x ?? r(90, W - 90), 50, W - 50), y: clamp(o.y ?? r(90, H - 90), 50, H - 50), lock: o.lock || 0, born: t, gold: !!o.gold, vx: o.vx || 0, vy: o.vy || 0 });
    }
    for (let i = 0; i < 4; i++) spawn();

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...blobs].sort((a, b) => b.stars - a.stars).map(b => ({ id: b.p.id, score: b.stars, label: `${b.stars} ⭐` })));
    }

    return {
      input(pid, msg) {
        const b = blobs.find(b => b.p.id === pid);
        if (!b) return;
        if (msg.k === 'stick') {
          b.ix = clamp(+msg.x || 0, -1, 1);
          b.iy = clamp(+msg.y || 0, -1, 1);
          const len = Math.hypot(b.ix, b.iy);
          if (len > 0.2) { b.dx = b.ix / len; b.dy = b.iy / len; }
        } else if (msg.k === 'a' && b.cd <= 0 && b.stun <= 0) {
          b.dashT = DASH_TIME;
          b.cd = DASH_COOLDOWN;
          sfx.dash();
          fx.dust(b.x, b.y, Math.atan2(-b.dy, -b.dx), 8);
        }
      },

      leave(pid) {
        const i = blobs.findIndex(b => b.p.id === pid);
        if (i >= 0) blobs.splice(i, 1);
      },

      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        if (left <= 10 && hurryT < 0) { hurryT = 0; sfx.whoosh(); }
        if (hurryT >= 0) hurryT += dt;
        if (left <= 5 && Math.ceil(left) !== lastTick) { lastTick = Math.ceil(left); sfx.hurry(); }

        for (const b of blobs) {
          b.cd -= dt; b.dashT -= dt; b.stun -= dt;
          let tx, ty;
          if (b.stun > 0) { tx = 0; ty = 0; }
          else if (b.dashT > 0) { tx = b.dx * DASH_SPEED; ty = b.dy * DASH_SPEED; }
          else {
            const len = Math.hypot(b.ix, b.iy);
            const k = len > 1 ? 1 / len : 1;
            tx = b.ix * k * SPEED; ty = b.iy * k * SPEED;
          }
          const s = Math.min(1, dt * (b.dashT > 0 ? 30 : 10));
          b.vx += (tx - b.vx) * s;
          b.vy += (ty - b.vy) * s;
          const nx = clamp(b.x + b.vx * dt, R, W - R), ny = clamp(b.y + b.vy * dt, R * 2, H - 10);
          if ((nx !== b.x + b.vx * dt || ny !== b.y + b.vy * dt) && Math.hypot(b.vx, b.vy) > 700) { fx.shake(5, 0.15); sfx.hit(); }
          b.x = nx; b.y = ny;
          const sp = Math.hypot(b.vx, b.vy);
          b.walk += sp * dt * 0.045;
          b.bounce = sp > 40 ? Math.abs(Math.sin(b.walk)) : b.bounce * 0.8;
          if (b.dashT > 0) b.trail.push({ x: b.x, y: b.y, life: 0.25 });
          for (const tr of b.trail) tr.life -= dt;
          while (b.trail.length && b.trail[0].life <= 0) b.trail.shift();
        }

        // bumps
        for (let i = 0; i < blobs.length; i++) {
          for (let j = i + 1; j < blobs.length; j++) {
            const a = blobs[i], c = blobs[j];
            const dx = c.x - a.x, dy = c.y - a.y;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d >= R * 2) continue;
            const push = (R * 2 - d) / 2;
            const nx = dx / d, ny = dy / d;
            a.x -= nx * push; a.y -= ny * push;
            c.x += nx * push; c.y += ny * push;
            for (const [att, vic, sx, sy] of [[a, c, nx, ny], [c, a, -nx, -ny]]) {
              if (att.dashT > 0 && vic.dashT <= 0 && vic.stun <= 0) {
                vic.stun = 0.8;
                vic.vx = sx * 900; vic.vy = sy * 900;
                const lost = Math.min(vic.stars, vic.stars >= 6 ? 2 : 1);
                vic.stars -= lost;
                for (let k = 0; k < lost; k++) spawn({ x: vic.x + sx * 70, y: vic.y + sy * 70, lock: 0.35, vx: sx * 500 + r(-150, 150), vy: sy * 500 + r(-150, 150) });
                sfx.hit();
                fx.shake(12, 0.3);
                fx.burst(vic.x, vic.y - R, { n: 14, colors: ['#ffe066', '#fff'], speed: 380, size: 12, shape: 'star', life: 0.6 });
                fx.pop(vic.x, vic.y - R * 2.6, '¡ZAS!', { fill: '#ff5a5f', size: 40 });
                api.sendTo(vic.p.id, { t: 'vibrate', ms: 220 });
              }
            }
          }
        }

        // star physics (dropped stars slide) and pickups
        for (let k = items.length - 1; k >= 0; k--) {
          const it = items[k];
          it.x = clamp(it.x + it.vx * dt, 50, W - 50);
          it.y = clamp(it.y + it.vy * dt, 50, H - 50);
          it.vx *= Math.max(0, 1 - 5 * dt); it.vy *= Math.max(0, 1 - 5 * dt);
          if (t - it.born < it.lock) continue;
          const rr = it.gold ? STAR_R * 1.6 : STAR_R;
          const b = blobs.find(b => b.stun <= 0 && Math.hypot(b.x - it.x, b.y - R - it.y) < R + rr);
          if (b) {
            const v = it.gold ? 3 : 1;
            b.stars += v;
            items.splice(k, 1);
            if (it.gold) { sfx.bigCoin(); fx.flash('#fff3b0', 0.2); } else sfx.coin();
            fx.sparkle(it.x, it.y, it.gold ? '#ffb300' : '#ffe066', it.gold ? 24 : 10);
            fx.pop(it.x, it.y - 30, `+${v}`, { fill: b.p.color, size: it.gold ? 46 : 32 });
            api.sendTo(b.p.id, { t: 'vibrate', ms: it.gold ? 90 : 25 });
          }
        }

        spawnT -= dt;
        if (items.filter(i => !i.gold).length < MAX_STARS && spawnT <= 0) { spawn(); spawnT = 0.5; }
        goldT -= dt;
        if (goldT <= 0) {
          goldT = GOLD_EVERY;
          if (!items.some(i => i.gold)) { spawn({ gold: true }); sfx.fake(); }
        }
      },

      draw(g, w, h) {
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        const head = 84;
        const s = Math.min((w - 40) / W, (h - head - 24) / H);
        const ax = (w - W * s) / 2;
        const ay = head + (h - head - 24 - H * s) / 2;
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: W * s, h: H * s }, { mood: XMAS ? 'dusk' : 'day' });

        g.save();
        g.translate(ax, ay);
        g.scale(s, s);

        // fence and mowed grass
        roundRect(g, -26, -26 + 12, W + 52, H + 52, 60);
        g.fillStyle = INK;
        g.fill();
        roundRect(g, -26, -26, W + 52, H + 52, 60);
        g.fillStyle = '#c98a4b';
        g.fill();
        g.lineWidth = 6;
        g.strokeStyle = INK;
        g.stroke();
        g.save();
        roundRect(g, 0, 0, W, H, 40);
        g.clip();
        for (let x = 0; x < W; x += 100) {
          for (let y = 0; y < H; y += 100) {
            g.fillStyle = XMAS ? ((x / 100 + y / 100) % 2 ? '#f4f9ff' : '#e2eef9') : (x / 100 + y / 100) % 2 ? '#7bd46f' : '#6cc862';
            g.fillRect(x, y, 100, 100);
          }
        }
        for (const f of flowers) {
          if (XMAS) { // holly: two leaves and red berries
            g.fillStyle = '#2f8a57';
            g.beginPath();
            g.ellipse(f.x - 7 * f.s, f.y, 9 * f.s, 4 * f.s, -0.4, 0, Math.PI * 2);
            g.ellipse(f.x + 7 * f.s, f.y, 9 * f.s, 4 * f.s, 0.4, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = '#e8283b';
            g.beginPath();
            g.arc(f.x - 2 * f.s, f.y - 3 * f.s, 3.5 * f.s, 0, Math.PI * 2);
            g.arc(f.x + 3 * f.s, f.y - 2 * f.s, 3.5 * f.s, 0, Math.PI * 2);
            g.fill();
            continue;
          }
          g.fillStyle = f.c;
          for (let k = 0; k < 5; k++) {
            const a = (k * Math.PI * 2) / 5;
            g.beginPath();
            g.arc(f.x + Math.cos(a) * 7 * f.s, f.y + Math.sin(a) * 7 * f.s, 5 * f.s, 0, Math.PI * 2);
            g.fill();
          }
          g.fillStyle = '#ffb300';
          g.beginPath();
          g.arc(f.x, f.y, 4 * f.s, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
        roundRect(g, 0, 0, W, H, 40);
        g.lineWidth = 6;
        g.strokeStyle = INK;
        g.stroke();

        // stars
        for (const it of items) {
          const age = t - it.born;
          const pop = ease.outBack(clamp01(age / 0.3));
          const rr = (it.gold ? STAR_R * 1.6 : STAR_R) * pop;
          const bob = Math.sin(age * 4 + it.x) * 6;
          g.fillStyle = 'rgba(0,0,0,.18)';
          g.beginPath();
          g.ellipse(it.x, it.y + rr * 0.9, rr * 0.8, rr * 0.25, 0, 0, Math.PI * 2);
          g.fill();
          if (it.gold) {
            g.fillStyle = `rgba(255,220,80,${0.25 + Math.sin(t * 6) * 0.1})`;
            g.beginPath();
            g.arc(it.x, it.y + bob, rr * 2, 0, Math.PI * 2);
            g.fill();
          }
          g.save();
          g.translate(it.x, it.y + bob);
          g.scale(Math.max(0.25, Math.abs(Math.cos(age * 2.5))), 1);
          star(g, 0, 0, rr, it.gold ? '#ffb300' : age < it.lock ? '#fff2b0' : '#ffd34d');
          g.restore();
          if (((age * 2 + it.x) % 2) < 0.15) star(g, it.x + rr * 0.6, it.y + bob - rr * 0.6, 7, '#fff', 0, false);
        }

        // buddies, drawn back to front
        const leaderStars = Math.max(1, ...blobs.map(b => b.stars));
        for (const b of [...blobs].sort((a, c) => a.y - c.y)) {
          for (const tr of b.trail) {
            g.globalAlpha = tr.life * 2;
            g.beginPath();
            g.arc(tr.x, tr.y - R, R * 0.9, 0, Math.PI * 2);
            g.fillStyle = b.p.color;
            g.fill();
          }
          g.globalAlpha = 1;
          const moving = Math.hypot(b.vx, b.vy) > 40;
          drawBuddy(g, b.x, b.y, R, b.p.color, {
            t, seed: b.seed, style: b.p.style, img: b.p.img, lookX: b.dx, lookY: b.dy * 0.6,
            walk: moving ? b.walk : 0, lift: b.bounce * 8, sq: b.dashT > 0 ? 0.82 : 1 + b.bounce * 0.05,
            tilt: b.dashT > 0 ? b.dx * 0.35 : b.vx / 4000, mood: b.stun > 0 ? 'dizzy' : b.dashT > 0 ? 'focus' : 'happy',
            crown: b.stars === leaderStars && b.stars > 0,
          });
          if (b.stun > 0) drawDizzy(g, b.x, b.y - R * 2.5, R, t);
          text(g, `${b.p.name} · ${b.stars}`, b.x, b.y - R * 2.9 - (b.stars === leaderStars && b.stars > 0 ? 20 : 0), 24, { fill: b.p.color });
          if (b.cd > 0 && b.stun <= 0) { // dash cooldown ring
            g.beginPath();
            g.arc(b.x, b.y + 4, R * 0.9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - b.cd / DASH_COOLDOWN));
            g.strokeStyle = 'rgba(255,255,255,.6)';
            g.lineWidth = 4;
            g.stroke();
          }
        }
        fx.draw(g);
        g.restore();
        g.restore();

        // HUD
        badge(g, 24, 42, '⭐ Caza estrellas', 26);
        const left = Math.max(0, DURATION - t);
        const urgent = left < 10;
        const pulse = urgent ? 1 + Math.max(0, Math.sin(t * Math.PI * 2)) * 0.12 : 1;
        g.save();
        g.translate(w / 2, 42);
        g.scale(pulse, pulse);
        badge(g, 0, 0, `⏱ 0:${String(Math.ceil(left)).padStart(2, '0')}`, 32, { align: 'center', fill: urgent ? '#ff5a5f' : '#ffd34d' });
        g.restore();
        let x = w - 24;
        for (const b of [...blobs].sort((a, c) => a.stars - c.stars)) {
          const bw = badge(g, x, 42, `${b.stars}`, 22, { align: 'right', fill: b.p.color });
          x -= bw + 8;
        }
        if (hurryT >= 0 && hurryT < 2.2) {
          const k = ease.outBack(clamp01(hurryT / 0.3)) * (hurryT > 1.8 ? 1 - (hurryT - 1.8) / 0.4 : 1);
          g.save();
          g.translate(w / 2, h / 2);
          g.scale(k, k);
          g.rotate(-0.05);
          panel(g, -330, -55, 660, 110, 30, '#ff5a5f', 8);
          text(g, '¡ÚLTIMOS 10 SEGUNDOS!', 0, 2, 46);
          g.restore();
        }
        fx.drawFlash(g, w, h);
      },
    };
  },
};
