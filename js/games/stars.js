import { text, avatar, roundRect, star } from './draw.js';
import { clamp } from '../net.js';

const W = 1600; // arena size in world units
const H = 900;
const R = 34; // player radius
const STAR_R = 22;
const SPEED = 430;
const DASH_SPEED = 1150;
const DASH_TIME = 0.22;
const DASH_COOLDOWN = 1.2;
const DURATION = 45;
const MAX_STARS = 7;

export default {
  id: 'stars',
  name: 'Caza estrellas',
  emoji: '⭐',
  desc: 'Muévete con el joystick y recoge estrellas. Embiste (💨) a otros para robarles una.',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Arrastra para moverte · 💨 embiste',

  create(api) {
    const n = api.players.length;
    const blobs = api.players.map((p, i) => {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      return {
        p, x: W / 2 + Math.cos(a) * 300, y: H / 2 + Math.sin(a) * 250,
        vx: 0, vy: 0, ix: 0, iy: 0, dx: Math.cos(a), dy: Math.sin(a),
        stars: 0, dashT: 0, cd: 0, stun: 0,
      };
    });
    const items = [];
    let t = 0;
    let spawnT = 0;
    let ended = false;

    const rand = (lo, hi) => lo + Math.random() * (hi - lo);
    function spawn(x = rand(80, W - 80), y = rand(80, H - 80), lock = 0) {
      items.push({ x: clamp(x, 40, W - 40), y: clamp(y, 40, H - 40), lock, born: t });
    }
    for (let i = 0; i < 4; i++) spawn();

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...blobs].sort((a, b) => b.stars - a.stars).map(b => ({ id: b.p.id, label: `${b.stars} ⭐` })));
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
        }
      },

      leave(pid) {
        const i = blobs.findIndex(b => b.p.id === pid);
        if (i >= 0) blobs.splice(i, 1);
      },

      update(dt) {
        t += dt;
        if (t >= DURATION) return end();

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
          b.x = clamp(b.x + b.vx * dt, R, W - R);
          b.y = clamp(b.y + b.vy * dt, R, H - R);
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
                vic.stun = 0.7;
                vic.vx = sx * 900; vic.vy = sy * 900;
                if (vic.stars > 0) {
                  vic.stars--;
                  spawn(vic.x + sx * 90, vic.y + sy * 90, 0.35);
                }
                api.sendTo(vic.p.id, { t: 'vibrate', ms: 200 });
              }
            }
          }
        }

        // pickups
        for (let k = items.length - 1; k >= 0; k--) {
          const it = items[k];
          if (t - it.born < it.lock) continue;
          const b = blobs.find(b => b.stun <= 0 && Math.hypot(b.x - it.x, b.y - it.y) < R + STAR_R);
          if (b) {
            b.stars++;
            items.splice(k, 1);
            api.sendTo(b.p.id, { t: 'vibrate', ms: 25 });
          }
        }

        spawnT -= dt;
        if (items.length < MAX_STARS && spawnT <= 0) { spawn(); spawnT = 0.5; }
      },

      draw(g, w, h) {
        g.fillStyle = '#141720';
        g.fillRect(0, 0, w, h);
        const head = 80;
        const s = Math.min((w - 40) / W, (h - head - 20) / H);
        const ox = (w - W * s) / 2;
        const oy = head + (h - head - 20 - H * s) / 2;

        text(g, '⭐ Caza estrellas', 32, 42, 32, '#fff', 'left');
        const left = Math.max(0, DURATION - t);
        text(g, `0:${String(Math.ceil(left)).padStart(2, '0')}`, w / 2, 42, 40, left < 10 ? '#ff6b6b' : '#ffd34d');
        const top = [...blobs].sort((a, b) => b.stars - a.stars).slice(0, 4);
        text(g, top.map(b => `${b.p.name} ${b.stars}`).join('   '), w - 32, 42, 22, '#cfd3e0', 'right', 700);

        g.save();
        g.translate(ox, oy);
        g.scale(s, s);
        g.fillStyle = '#1f2433';
        roundRect(g, 0, 0, W, H, 40);
        g.fill();
        g.strokeStyle = '#2b3246';
        g.lineWidth = 2;
        for (let x = 100; x < W; x += 100) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
        for (let y = 100; y < H; y += 100) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }

        for (const it of items) {
          const wob = 1 + Math.sin((t - it.born) * 6) * 0.08;
          star(g, it.x, it.y, STAR_R * wob, t - it.born < it.lock ? '#fff2b0' : '#ffd34d');
        }

        for (const b of blobs) {
          if (b.dashT > 0) {
            g.beginPath();
            g.arc(b.x, b.y, R + 12, 0, Math.PI * 2);
            g.strokeStyle = '#ffffffcc';
            g.lineWidth = 6;
            g.stroke();
          }
          avatar(g, b.x, b.y, R, b.p.color, String(b.stars), b.stun > 0 ? 0.5 : 1);
          text(g, b.p.name, b.x, b.y - R - 20, 26, '#fff');
          if (b.stun > 0) text(g, '💫', b.x + R, b.y - R, 28);
        }
        g.restore();
      },
    };
  },
};
