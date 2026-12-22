// Trineo cuesta abajo: everybody slides down the same slope. Steer with the stick, jump with A.
// Trees and rocks make you crash; gifts are points (golden ones are 3). It gets faster.
import { text, badge, star, INK, shade } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scaled } from './kit.js';

const W = 1600;
const R = 30;
const DURATION_BASE = 45;
const STEER = 900;
const JUMP_TIME = 0.75;
const CRASH = 1.2;

export default {
  id: 'sled',
  name: 'Trineo cuesta abajo',
  emoji: '🛷',
  color: '#ff8c42',
  cat: 'accion',
  desc: 'Bajad la montaña en trineo. Esquiva árboles y rocas, salta con ⤴️ y recoge regalos. ¡Cada vez más rápido!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Izquierda/derecha para girar · ⤴️ salta',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const sleds = api.players.map((p, i) => ({ p, x: W / 2 + (i - (n - 1) / 2) * 130, vx: 0, ix: 0, jump: 0, crash: 0, score: 0, seed: p.seed, wob: 0 }));
    const things = []; // {x, y, kind: tree|rock|gift|gold, taken}
    const tracks = [];
    const fx = new FX();
    let t = 0, dist = 0, spawnY = 0, lastTick = 99, ended = false, H = 900, PY = 700;
    const speed = () => 520 + t * 14;

    function spawnRow(y) {
      const count = 1 + Math.floor(Math.random() * (2 + t / 15));
      for (let i = 0; i < count; i++) {
        const r = Math.random();
        const kind = r < 0.45 ? 'tree' : r < 0.65 ? 'rock' : r < 0.95 ? 'gift' : 'gold';
        things.push({ x: 60 + Math.random() * (W - 120), y, kind, taken: false, c: ['#e8283b', '#3fa7ff', '#b46bff', '#2ecc71'][(Math.random() * 4) | 0] });
      }
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish([...sleds].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} 🎁` })));
    }

    return {
      input(pid, msg) {
        const s = sleds.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') s.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a' && s.jump <= 0 && s.crash <= 0) { s.jump = JUMP_TIME; sfx.step(); }
      },
      leave(pid) {
        const i = sleds.findIndex(s => s.p.id === pid);
        if (i >= 0) sleds.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        if (left <= 5 && Math.ceil(left) !== lastTick) { lastTick = Math.ceil(left); sfx.hurry(); }
        const v = speed();
        dist += v * dt;
        for (const th of things) th.y -= v * dt;
        for (const tr of tracks) tr.y -= v * dt;
        while (things.length && things[0].y < -120) things.shift();
        while (tracks.length && tracks[0].y < -20) tracks.shift();
        spawnY -= v * dt;
        if (spawnY <= 0) { spawnRow(H + 100); spawnY = 170 - Math.min(60, t * 1.5); }
        for (const s of sleds) {
          s.jump -= dt; s.crash -= dt;
          const target = s.crash > 0 ? 0 : s.ix * STEER;
          s.vx += (target - s.vx) * Math.min(1, dt * 8);
          s.x = clamp(s.x + s.vx * dt, R, W - R);
          s.wob += dt * 10;
          if (s.jump <= 0 && s.crash <= 0 && Math.random() < 0.6) tracks.push({ x: s.x, y: PY, c: s.p.color });
          for (const th of things) {
            if (th.taken || Math.abs(th.y - PY) > 34 || Math.abs(th.x - s.x) > (th.kind === 'tree' ? 46 : 40)) continue;
            if (th.kind === 'gift' || th.kind === 'gold') {
              if (s.crash > 0) continue;
              th.taken = true;
              const pts = th.kind === 'gold' ? 3 : 1;
              s.score += pts;
              if (pts > 1) sfx.bigCoin(); else sfx.coin();
              fx.sparkle(th.x, th.y, th.kind === 'gold' ? '#ffb300' : '#ffe066', 12);
              fx.pop(th.x, th.y - 40, `+${pts}`, { fill: s.p.color, size: 32 });
              api.sendTo(s.p.id, { t: 'vibrate', ms: 30 });
            } else if (s.jump <= 0 && s.crash <= 0) {
              s.crash = CRASH;
              s.score = Math.max(0, s.score - 1);
              sfx.crash();
              fx.shake(10, 0.25);
              fx.burst(s.x, PY, { n: 18, colors: ['#fff', '#dff3ff'], speed: 380, size: 10, life: 0.6 });
              fx.pop(s.x, PY - 70, '¡CATAPUM! -1', { fill: '#ff5a5f', size: 30 });
              api.sendTo(s.p.id, { t: 'vibrate', ms: 260 });
            }
          }
        }
      },
      draw(g, w, h) {
        const s = w / W;
        H = h / s;
        PY = H * 0.3;
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ox, oy);
        g.scale(s, s);
        g.fillStyle = '#f2f9ff';
        g.fillRect(-20, -20, W + 40, H + 40);
        // slope stripes scrolling
        g.fillStyle = '#e1f0fa';
        const off = dist % 240;
        for (let y = -off; y < H + 240; y += 240) {
          g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + 120); g.lineTo(W, y + 180); g.lineTo(0, y + 60); g.fill();
        }
        // sled tracks
        for (const tr of tracks) { g.fillStyle = shade(tr.c, 0.55); g.fillRect(tr.x - 16, tr.y, 5, 10); g.fillRect(tr.x + 11, tr.y, 5, 10); }
        // things
        const list = [...things.map(th => ({ y: th.y, th })), ...sleds.map(sl => ({ y: PY, sl }))].sort((a, b) => a.y - b.y);
        for (const it of list) {
          if (it.th) {
            const th = it.th;
            if (th.taken) continue;
            if (th.kind === 'tree') {
              g.fillStyle = 'rgba(40,80,120,.15)'; g.beginPath(); g.ellipse(th.x + 10, th.y + 6, 40, 12, 0, 0, Math.PI * 2); g.fill();
              g.fillStyle = '#7a4b2a'; g.fillRect(th.x - 8, th.y - 20, 16, 24);
              for (let k = 0; k < 3; k++) {
                const yy = th.y - 20 - k * 28, ww = 46 - k * 10;
                g.fillStyle = '#1f6b45';
                g.beginPath(); g.moveTo(th.x, yy - 44); g.lineTo(th.x + ww, yy); g.lineTo(th.x - ww, yy); g.closePath(); g.fill();
                g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
              }
              g.fillStyle = '#fff'; g.beginPath(); g.moveTo(th.x, th.y - 120); g.lineTo(th.x + 12, th.y - 100); g.lineTo(th.x - 12, th.y - 100); g.fill();
            } else if (th.kind === 'rock') {
              g.fillStyle = '#8a8fa3'; g.beginPath(); g.ellipse(th.x, th.y - 10, 38, 26, 0, 0, Math.PI * 2); g.fill();
              g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
              g.fillStyle = '#fff'; g.beginPath(); g.ellipse(th.x - 6, th.y - 28, 22, 9, 0, 0, Math.PI * 2); g.fill();
            } else {
              const bob = Math.sin(t * 5 + th.x) * 6;
              if (th.kind === 'gold') star(g, th.x, th.y - 30 + bob, 26, '#ffcc00', t);
              else {
                g.fillStyle = th.c; g.fillRect(th.x - 20, th.y - 48 + bob, 40, 36);
                g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(th.x - 20, th.y - 48 + bob, 40, 36);
                g.fillStyle = '#ffd34d'; g.fillRect(th.x - 4, th.y - 48 + bob, 8, 36);
              }
            }
          } else {
            const sl = it.sl;
            const lift = sl.jump > 0 ? Math.sin((1 - sl.jump / JUMP_TIME) * Math.PI) * 60 : 0;
            const tilt = sl.crash > 0 ? Math.sin(t * 25) * 0.5 : sl.vx / STEER * 0.3;
            g.save();
            g.translate(sl.x, PY - lift);
            g.rotate(tilt);
            // sled
            g.fillStyle = '#c0392b';
            g.beginPath(); g.roundRect ? g.roundRect(-34, -14, 68, 22, 8) : g.rect(-34, -14, 68, 22); g.fill();
            g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.strokeStyle = '#ffd34d'; g.lineWidth = 5;
            g.beginPath(); g.moveTo(-36, 14); g.lineTo(36, 14); g.quadraticCurveTo(46, 14, 44, 2); g.stroke();
            g.restore();
            drawBuddy(g, sl.x, PY - lift - 6, R, sl.p.color, { t, seed: sl.seed, style: sl.p.style, img: sl.p.img, lift: 0, tilt, shadow: false, mood: sl.crash > 0 ? 'dizzy' : sl.jump > 0 ? 'win' : 'focus' });
            if (sl.crash > 0) drawDizzy(g, sl.x, PY - lift - R * 2.6, R, t);
            text(g, sl.p.name, sl.x, PY + 36, 22, { fill: sl.p.color });
          }
        }
        fx.draw(g);
        g.restore();
        const sorted = [...sleds].sort((a, b) => b.score - a.score);
        let x = 24;
        x += badge(g, x, 42, '🛷', 24) + 8;
        for (const sl of sorted.slice(0, 8)) x += badge(g, x, 42, `${sl.p.name.slice(0, 8)} ${sl.score}`, 20, { fill: sl.p.color, color: '#fff', stroke: INK }) + 8;
        const left = Math.max(0, DURATION - t);
        badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 26, { align: 'right', fill: left < 10 ? '#ff5a5f' : '#ffd34d' });
      },
    };
  },
};
