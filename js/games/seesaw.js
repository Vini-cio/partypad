// El balancín: everyone stands on a giant seesaw over the snow. It tilts with everybody's weight
// and you slide downhill. Presents fall on it too. Slide off an end and you are out.
import { text, roundRect, INK } from './gfx.js';
import { sky, mountains, pine, snowGround } from './art.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, elimRanking, scaled } from './kit.js';

const HALF = 620;          // half plank length
const R = 30;
const RUN = 340, SLIDE = 900, JUMP = 0.6;
const MAX_TILT = 0.42;
const DURATION_BASE = 75;

export default {
  id: 'seesaw',
  name: 'El balancín',
  emoji: '⚖️',
  color: '#a1887f',
  cat: 'accion',
  desc: 'Todos sobre un balancín gigante que se inclina con el peso. Caen regalos que resbalan y te empujan: salta con ⤴️ para que pasen por debajo. ¡No te caigas!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Muévete y salta ⤴️ los regalos que resbalan',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => ({ p, u: (i - (n - 1) / 2) * (n > 1 ? 900 / (n - 1) : 0) * 0.6, v: 0, ix: 0, jump: 0, out: false, outAt: 0, fall: 0, fx: 0, fy: 0, fvy: 0, seed: p.seed }));
    const gifts = []; // { u, v, y (height above plank), vy, landed, c }
    const fx = new FX();
    let t = 0, th = 0, om = 0, ended = false, endAt = null, giftT = 6, W = 1600, PX = 800, PY = 600;
    const alive = () => ps.filter(s => !s.out);
    const plankY = u => PY + Math.sin(th) * u;
    const plankX = u => PX + Math.cos(th) * u;

    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => (s.out ? `${s.outAt.toFixed(1)} s` : '¡Equilibrista! 👑')));
    }

    return {
      peek: () => ({ ps, gifts, th: () => th }), // for the test bots
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') s.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a' && s.jump <= 0 && !(s.jcd > 0)) { s.jump = JUMP; s.jcd = JUMP + 0.45; sfx.step(); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
        if (!alive().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (t >= DURATION || (endAt !== null && t >= endAt)) return end();
        // torque from everybody standing on it and from the presents
        let torque = 0;
        for (const s of alive()) if (s.jump <= 0) torque += s.u;
        for (const gi of gifts) if (gi.landed) torque += gi.u * 1.5;
        const k = 0.0003 * (1 + t / 50); // one player alone at an end tilts it about 0.3 rad
        om += (torque * k - th * 0.6 - om * 1.4) * dt * 3;
        th = clamp(th + om * dt, -MAX_TILT, MAX_TILT);
        if (Math.abs(th) >= MAX_TILT) om *= 0.3;
        giftT -= dt;
        if (giftT <= 0) {
          giftT = Math.max(1.5, 4.5 - t * 0.04);
          gifts.push({ u: (Math.random() - 0.5) * HALF * 1.6, v: 0, y: 700, vy: 0, landed: false, c: ['#e8283b', '#1fa463', '#3fa7ff', '#b46bff'][Math.floor(Math.random() * 4)] });
        }
        for (const s of ps) {
          if (s.out) { s.fvy += 1800 * dt; s.fy += s.fvy * dt; s.fall += dt; continue; }
          s.jump -= dt; s.jcd = (s.jcd || 0) - dt;
          // walking, plus sliding downhill when on the plank
          const slide = s.jump > 0 ? 0 : Math.sin(th) * SLIDE;
          s.v += ((s.ix * RUN) - s.v) * Math.min(1, dt * 6) + slide * dt;
          s.v = clamp(s.v, -700, 700);
          s.u += s.v * dt;
          if (Math.abs(s.u) > HALF && s.jump <= 0) {
            s.out = true; s.outAt = t;
            s.fx = plankX(Math.sign(s.u) * HALF); s.fy = plankY(Math.sign(s.u) * HALF); s.fvy = -300;
            sfx.fail();
            fx.pop(s.fx, s.fy - 80, `¡${s.p.name} se cae!`, { fill: s.p.color, size: 28 });
            api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
            api.sendTo(s.p.id, { t: 'toast', text: '⚖️ ¡Te caíste del balancín!', kind: 'no' });
          } else if (Math.abs(s.u) > HALF) s.u = Math.sign(s.u) * HALF; // in the air over the end: hold on
        }
        // simple bumps along the plank
        const al = alive().filter(s => s.jump <= 0).sort((a, b) => a.u - b.u);
        for (let i = 1; i < al.length; i++) {
          const a = al[i - 1], b = al[i];
          if (b.u - a.u < R * 1.8) { const m = (a.u + b.u) / 2; a.u = m - R * 0.9; b.u = m + R * 0.9; const av = a.v; a.v = b.v * 0.8; b.v = av * 0.8; }
        }
        for (let i = gifts.length - 1; i >= 0; i--) {
          const gi = gifts[i];
          if (!gi.landed) {
            gi.vy += 1500 * dt; gi.y -= gi.vy * dt;
            if (gi.y <= 0) {
              gi.y = 0; gi.landed = true; sfx.stack(); fx.shake(6, 0.15);
              gi.v = (Math.random() < 0.5 ? -1 : 1) * (140 + Math.random() * 160) * (1 + t / 45); // it lands sliding, faster as time goes by
              gi.hit = new Set();
              // landing next to someone throws them back
              for (const s of alive()) if (Math.abs(s.u - gi.u) < 95 && s.jump <= 0) {
                s.v += Math.sign(s.u - gi.u || 1) * 750;
                api.sendTo(s.p.id, { t: 'vibrate', ms: 150 });
              }
            }
          } else {
            gi.v += Math.sin(th) * SLIDE * 0.7 * dt;
            gi.u += gi.v * dt;
            // a sliding present shoves whoever is in its way (jump ⤴️ to let it pass under you)
            for (const s of alive()) {
              if (s.jump > 0) continue;
              const d = s.u - gi.u;
              if (Math.abs(d) >= R + 34) continue;
              const dir = Math.abs(gi.v) > 40 ? Math.sign(gi.v) : Math.sign(d) || 1;
              s.u = gi.u + dir * (R + 34);
              s.v = gi.v * 1.15 + dir * 180;
              if (!gi.hit.has(s)) {
                gi.hit.add(s);
                sfx.hit(); fx.shake(5, 0.12);
                fx.pop(plankX(s.u), plankY(s.u) - 90, '¡Pum!', { fill: '#fff', size: 26 });
                api.sendTo(s.p.id, { t: 'vibrate', ms: 120 });
              }
            }
            if (Math.abs(gi.u) > HALF + 40) gifts.splice(i, 1);
          }
        }
        const left = alive();
        if ((left.length === 0 || (left.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
      },
      draw(g, w, h) {
        const s = Math.min(w / 1600, h / 900);
        W = 1600; PX = 800; PY = 600;
        sky(g, w, h, t, 'dusk', { sunX: 0.2, sunY: 0.32 });
        mountains(g, w, h * 0.92, { mood: 'dusk', height: h * 0.38 });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate((w - 1600 * s) / 2 + ox, (h - 900 * s) / 2 + oy);
        g.scale(s, s);
        // snowy hills far below
        for (const [x, sz] of [[80, 150], [230, 110], [1380, 130], [1520, 170], [470, 80], [1160, 90]]) pine(g, x, 830 + Math.sin(x / 120) * 20, sz);
        g.save(); g.translate(-200, 0); snowGround(g, 2000, 820, 200, t, { bump: 20, phase: -200 / 120 * 0 }); g.restore();
        // pivot: a stone base under a wooden trestle
        g.lineJoin = 'round';
        const stone = g.createLinearGradient(PX - 90, 0, PX + 90, 0);
        stone.addColorStop(0, '#a1887f'); stone.addColorStop(1, '#6d4c41');
        g.fillStyle = stone; g.beginPath(); g.moveTo(PX, PY + 10); g.lineTo(PX + 90, 840); g.lineTo(PX - 90, 840); g.closePath(); g.fill();
        g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 4;
        for (const k of [0.45, 0.75]) { g.beginPath(); g.moveTo(PX - 90 * k, PY + 10 + (830 - PY) * k); g.lineTo(PX + 90 * k, PY + 10 + (830 - PY) * k); g.stroke(); }
        g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(PX, PY + 16, 12, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
        // plank with wood grain and red handles
        g.save(); g.translate(PX, PY); g.rotate(th);
        const wood = g.createLinearGradient(0, 0, 0, 34);
        wood.addColorStop(0, '#e0a868'); wood.addColorStop(1, '#a86a33');
        roundRect(g, -HALF - 20, 0, HALF * 2 + 40, 34, 12); g.fillStyle = wood; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = 'rgba(90,50,20,.35)'; g.lineWidth = 2;
        for (let k = 0; k < 7; k++) { const x0 = -HALF + k * HALF * 0.3; g.beginPath(); g.moveTo(x0, 10 + (k % 3) * 6); g.lineTo(x0 + 140, 10 + (k % 3) * 6); g.stroke(); }
        g.fillStyle = '#e8283b'; g.fillRect(-HALF - 20, 4, 40, 26); g.fillRect(HALF - 20, 4, 40, 26);
        g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(-HALF - 20, 4, 40, 26); g.strokeRect(HALF - 20, 4, 40, 26);
        for (const gi of gifts) {
          roundRect(g, gi.u - 26, -gi.y - 50, 52, 50, 8); g.fillStyle = gi.c; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(gi.u - 22, -gi.y - 46, 12, 42);
          g.fillStyle = '#ffd34d'; g.fillRect(gi.u - 5, -gi.y - 50, 10, 50);
          // bow
          g.beginPath(); g.ellipse(gi.u - 9, -gi.y - 54, 9, 6, -0.4, 0, Math.PI * 2); g.ellipse(gi.u + 9, -gi.y - 54, 9, 6, 0.4, 0, Math.PI * 2); g.fill(); g.lineWidth = 2.5; g.stroke();
        }
        g.restore();
        for (const pl of ps) {
          if (pl.out) {
            if (pl.fall < 1.5) drawBuddy(g, pl.fx, pl.fy, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, mood: 'ouch', tilt: pl.fall * 5, shadow: false });
            continue;
          }
          const lift = pl.jump > 0 ? Math.sin((1 - pl.jump / JUMP) * Math.PI) * 90 : 0;
          const x = plankX(pl.u), y = plankY(pl.u);
          const danger = Math.abs(pl.u) > HALF - 120;
          drawBuddy(g, x, y - lift, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, tilt: th, lookX: pl.ix, mood: danger ? 'ouch' : 'focus', walk: Math.abs(pl.v) > 40 ? t * 12 : 0 });
          text(g, pl.p.name, x, y - lift - R * 2.9, 18, { fill: pl.p.color });
        }
        // tilt meter
        roundRect(g, 800 - 160, 110, 320, 22, 11); g.fillStyle = 'rgba(255,255,255,.8)'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
        g.fillStyle = Math.abs(th) > MAX_TILT * 0.7 ? '#e8283b' : '#2ecc71';
        g.beginPath(); g.arc(800 + (th / MAX_TILT) * 150, 121, 13, 0, Math.PI * 2); g.fill(); g.stroke();
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '⚖️', p => (p.out ? p.outAt : 1e4), { text: p => (p.out ? '💥' : '🧍'), dim: p => p.out });
        timer(g, w, DURATION - t);
      },
    };
  },
};
