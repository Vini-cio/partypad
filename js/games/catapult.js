// Catapulta de regalos: aim with the stick (direction is the angle, how far you push is the power) and launch
// presents at castles of ice, wood and gift boxes, with real physics. Knock the snowmen off (a block falling on
// one counts too: whoever started the chain gets the points). When a castle is cleared, a new one goes up.
import { text, roundRect, star, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';
import { World, Vec2, Edge, stepper, box, ball } from './phys.js';

const W = 1600, GROUND = 820, GRAV = 900;
const S = 50;                      // pixels per metre (GRAV 900 px/s² = 18 m/s²)
const MIN_V = 380, MAX_V = 1150, CD = 1.1;
const DURATION_BASE = 60, CASTLE_MAX = 28;
const MAT = {
  ice: { fill: '#bfe6ff', line: '#6fb7e8', density: 0.6, friction: 0.25 },
  wood: { fill: '#c98b4f', line: '#8a5a2e', density: 0.8, friction: 0.7 },
  gift: { fill: '#e8283b', line: '#ffd34d', density: 0.7, friction: 0.6 },
};
const GIFT_COLORS = ['#e8283b', '#1fa463', '#b46bff', '#ff8c42'];

export default {
  id: 'catapult',
  name: 'Catapulta de regalos',
  emoji: '🏰',
  color: '#8d6e63',
  cat: 'accion',
  desc: 'Apunta con el joystick (cuanto más lo empujes, más fuerte) y lanza regalos con 🎁 contra castillos de hielo, madera y cajas con física de verdad. Tira a los muñecos de nieve (3 pts) y la estrella de arriba (5 pts).',
  controls: 'stick',
  aLabel: '🎁',
  hint: 'Apunta: dirección y fuerza · 🎁 lanza',
  snow: false,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => ({ p, x: 90 + i * (420 / Math.max(1, n - 1 || 1)), y: GROUND, ang: -0.7, pow: 0.6, cd: 0, score: 0, hits: 0, seed: p.seed, fireT: 0 }));
    if (n === 1) ps[0].x = 250;
    const world = new World({ gravity: Vec2(0, -18) });
    const floor = world.createBody();
    floor.createFixture(new Edge(Vec2(-10, 0), Vec2(45, 0)), { friction: 0.8 });
    floor.setUserData({ floor: true });
    const step = stepper(world, 60, 6, 10, 4);
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, wave = 0, castleT = 0, clearAt = null;
    let parts = [];   // castle pieces: { body, w, h, mat, c }
    let men = [];     // snowmen (and the star): { body, r, x0, y0, down, star }
    const shots = []; // { body, owner, born }

    // whoever hit something last "owns" it, and passes it on to whatever it knocks
    world.on('begin-contact', c => {
      const a = c.getFixtureA().getBody().getUserData(), b = c.getFixtureB().getBody().getUserData();
      if (!a || !b || a.floor || b.floor) return;
      if (a.by && (!b.by || a.byT > b.byT)) { b.by = a.by; b.byT = a.byT; }
      else if (b.by && (!a.by || b.byT > a.byT)) { a.by = b.by; a.byT = b.byT; }
    });

    function buildCastle() {
      for (const o of [...parts, ...men]) world.destroyBody(o.body);
      parts = []; men = [];
      wave++;
      castleT = 0; clearAt = null;
      const towers = Math.min(3, 2 + (wave > 1 && Math.random() < 0.6 ? 1 : 0));
      const widths = Array.from({ length: towers }, () => 2.2 + Math.random() * 0.5);
      const gaps = Array.from({ length: towers }, () => 0.8 + Math.random() * 0.6);
      // the whole castle fits on screen, towards the right
      let x = Math.max(16, 31.2 - widths.reduce((a, b) => a + b, 0) - gaps.slice(1).reduce((a, b) => a + b, 0) - Math.random() * 1.2);
      let best = { y: 0, x: 0 };
      for (let k = 0; k < towers; k++) {
        const width = widths[k];
        const floors = 1 + Math.floor(Math.random() * Math.min(3, 1 + wave));
        let y = 0;
        for (let f = 0; f < floors; f++) {
          const mat = ['ice', 'wood', 'gift'][Math.floor(Math.random() * 3)];
          const c = mat === 'gift' ? GIFT_COLORS[Math.floor(Math.random() * GIFT_COLORS.length)] : null;
          for (const px of [x + 0.2, x + width - 0.2]) parts.push(piece(px, y + 0.7, 0.4, 1.4, mat, c));
          men.push(snowman(x + width / 2, y + 0.42, 0.42));
          parts.push(piece(x + width / 2, y + 1.55, width + 0.4, 0.3, mat === 'ice' ? 'wood' : mat, c));
          y += 1.7;
        }
        men.push(snowman(x + width / 2, y + 0.42, 0.42));
        if (y > best.y) best = { y, x: x + width / 2 };
        x += width + gaps[k];
      }
      // the golden star on top of the tallest tower, standing on a little ice cube
      parts.push(piece(best.x + 0.75, best.y + 0.3, 0.5, 0.6, 'ice', null));
      men.push({ ...snowman(best.x + 0.75, best.y + 0.6 + 0.3, 0.3), star: true });
      // let it settle before it counts
      for (let i = 0; i < 40; i++) world.step(1 / 60, 10, 4);
      for (const m of men) { const p = m.body.getPosition(); m.x0 = p.x; m.y0 = p.y; m.body.getUserData().by = null; }
      sfx.stack();
    }
    function piece(x, y, w, h, mat, c) {
      const m = MAT[mat];
      const body = box(world, x, y, w, h, { density: m.density, friction: m.friction, angDamping: 0.3 });
      body.setUserData({});
      return { body, w, h, mat, c };
    }
    function snowman(x, y, r) {
      const body = ball(world, x, y, r, { density: 0.7, friction: 0.9, angDamping: 2.5 });
      body.setUserData({});
      return { body, r, x0: x, y0: y, down: false };
    }
    buildCastle();
    const launchV = s => { const v = MIN_V + (MAX_V - MIN_V) * s.pow; return { vx: Math.cos(s.ang) * v, vy: Math.sin(s.ang) * v }; };

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.hits} ⛄` })));
    }

    return {
      peek: () => ({ men, parts, shots, wave: () => wave, ps }),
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
          const body = box(world, (s.x + 20) / S, (GROUND - (s.y - 70)) / S, 0.5, 0.5, { density: 4, friction: 0.5, bullet: true });
          body.setLinearVelocity(Vec2(v.vx / S, -v.vy / S));
          body.setAngularVelocity(-6);
          body.setUserData({ by: s, byT: t, shot: true });
          shots.push({ body, owner: s, born: t });
          sfx.throw();
        }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
      },
      update(dt) {
        t += dt; castleT += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        for (const s of ps) { s.cd -= dt; s.fireT -= dt; }
        step(dt);
        for (const m of men) {
          if (m.down) continue;
          const p = m.body.getPosition();
          if (p.y < m.y0 - 0.5 || Math.hypot(p.x - m.x0, p.y - m.y0) > 0.9) {
            m.down = true;
            const by = m.body.getUserData()?.by;
            const pts = m.star ? 5 : 3;
            const [px, py] = [p.x * S, GROUND - p.y * S];
            if (by && ps.includes(by)) {
              by.score += pts; by.hits++;
              if (m.star) sfx.bigCoin(); else sfx.coin();
              fx.pop(px, py - 50, `+${pts}`, { fill: by.p.color, size: 34 });
              fx.burst(px, py, { n: 16, colors: [by.p.color, '#fff', '#ffd34d'], speed: 300, size: 8, life: 0.6 });
              api.sendTo(by.p.id, { t: 'vibrate', ms: 60 });
            } else fx.burst(px, py, { n: 8, colors: ['#fff'], speed: 160, size: 6, life: 0.4 });
          }
        }
        for (let i = shots.length - 1; i >= 0; i--) {
          const sh = shots[i], p = sh.body.getPosition();
          if (t - sh.born > 7 || p.x > 40 || p.y < -3) { world.destroyBody(sh.body); shots.splice(i, 1); }
          else if (!sh.landed && p.y < 0.4 && sh.body.getLinearVelocity().y > -1) { sh.landed = true; fx.burst(p.x * S, GROUND, { n: 6, colors: ['#fff', '#ddd'], speed: 140, size: 6, life: 0.35 }); }
        }
        // a cleared castle (or one that has stood too long) makes room for the next
        if (clearAt === null && (men.every(m => m.down) || castleT > CASTLE_MAX)) {
          clearAt = t + 1.6;
          if (men.every(m => m.down)) { fx.pop(1300, 300, '¡Castillo derribado!', { fill: '#ffd34d', size: 44, life: 1.4 }); sfx.bells(); }
        }
        if (clearAt !== null && t >= clearAt) buildCastle();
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
        // far hills
        g.fillStyle = '#d4ecfb';
        g.beginPath(); g.moveTo(-300, GROUND); for (let x = -300; x <= W + 300; x += 100) g.lineTo(x, GROUND - 90 - Math.sin(x / 210) * 50); g.lineTo(W + 300, GROUND); g.fill();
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
        // the castle
        const fade = clearAt !== null ? clamp((clearAt - t) / 0.6, 0, 1) : clamp(castleT / 0.3, 0, 1);
        g.globalAlpha = fade;
        for (const o of parts) {
          const p = o.body.getPosition();
          g.save();
          g.translate(p.x * S, GROUND - p.y * S);
          g.rotate(-o.body.getAngle());
          const W2 = o.w * S, H2 = o.h * S, m = MAT[o.mat];
          roundRect(g, -W2 / 2, -H2 / 2, W2, H2, 5);
          g.fillStyle = o.c || m.fill; g.fill();
          if (o.mat === 'wood') { g.strokeStyle = 'rgba(90,50,20,.35)'; g.lineWidth = 2; for (let k = 1; k < 3; k++) { g.beginPath(); if (W2 > H2) { g.moveTo(-W2 / 2 + 4, -H2 / 2 + H2 * k / 3); g.lineTo(W2 / 2 - 4, -H2 / 2 + H2 * k / 3); } else { g.moveTo(-W2 / 2 + W2 * k / 3, -H2 / 2 + 4); g.lineTo(-W2 / 2 + W2 * k / 3, H2 / 2 - 4); } g.stroke(); } }
          if (o.mat === 'ice') { g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(-W2 / 2 + 4, -H2 / 2 + 4, Math.min(8, W2 * 0.25), H2 - 8); }
          if (o.mat === 'gift') { g.fillStyle = '#ffd34d'; if (W2 > H2) g.fillRect(-5, -H2 / 2, 10, H2); else g.fillRect(-W2 / 2, -5, W2, 10); }
          roundRect(g, -W2 / 2, -H2 / 2, W2, H2, 5);
          g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
          g.restore();
        }
        for (const m of men) {
          const p = m.body.getPosition();
          g.save();
          g.translate(p.x * S, GROUND - p.y * S);
          g.rotate(-m.body.getAngle());
          const r = m.r * S;
          if (m.star) star(g, 0, 0, r * 1.25, '#ffcc00', t);
          else {
            // body, then the head on top, a carrot nose and a little hat
            g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
            g.beginPath(); g.arc(0, -r * 1.25, r * 0.62, 0, Math.PI * 2); g.fill(); g.stroke();
            g.fillStyle = INK; for (const ex of [-0.22, 0.22]) { g.beginPath(); g.arc(ex * r, -r * 1.35, r * 0.08, 0, Math.PI * 2); g.fill(); }
            for (const by of [-0.3, 0, 0.3]) { g.beginPath(); g.arc(0, by * r, r * 0.08, 0, Math.PI * 2); g.fill(); }
            g.fillStyle = '#ff8c42'; g.beginPath(); g.moveTo(0, -r * 1.2); g.lineTo(-r * 0.45, -r * 1.12); g.lineTo(0, -r * 1.05); g.closePath(); g.fill();
            g.fillStyle = m.down ? '#888' : '#2b2b3a'; g.fillRect(-r * 0.45, -r * 1.95, r * 0.9, r * 0.14); g.fillRect(-r * 0.3, -r * 2.35, r * 0.6, r * 0.42);
          }
          g.restore();
        }
        g.globalAlpha = 1;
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
          const p = sh.body.getPosition();
          g.save(); g.translate(p.x * S, GROUND - p.y * S); g.rotate(-sh.body.getAngle());
          roundRect(g, -13, -13, 26, 26, 5); g.fillStyle = sh.owner.p.color; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
          g.fillStyle = '#ffd34d'; g.fillRect(-3, -13, 6, 26);
          g.restore();
        }
        text(g, `🏰 Castillo ${wave}`, 1300, 140, 26, { fill: '#fff' });
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🏰', p => p.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
