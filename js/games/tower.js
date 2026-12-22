// Torre de regalos: one shared pile of presents with real physics. In turns, each player drops the present
// that swings on the crane. Presents come in different sizes (and the odd round bauble), they lean, roll and
// topple. If anything falls off the pile on your turn you lose a heart (two hearts each). Last one standing wins.
import { text, badge, panel, roundRect, INK, shade } from './gfx.js';
import { sky, mountains, pine, snowGround } from './art.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { shuffle } from './words.js';
import { World, Vec2, Edge, stepper, box, ball } from './phys.js';

const S = 52;              // pixels per metre
const BASE_W = 5.6;        // the wooden table the pile stands on
const SNOW_Y = 2.4;        // how far below the table the snow is
const TURN_TIME = 8, SETTLE_MAX = 3.2, MAX_DROPS = 60, LIVES = 2;
const COLORS = ['#e8283b', '#1fa463', '#3fa7ff', '#ffcc00', '#b46bff', '#ff8c42'];

export default {
  id: 'tower',
  name: 'Torre de regalos',
  emoji: '🗼',
  color: '#b46bff',
  cat: 'accion',
  desc: 'Por turnos, toca para soltar el regalo de la grúa sobre la pila. Hay regalos grandes, altos y bolas que ruedan, y todo tiene física: se inclinan y se caen. Si se cae algo en tu turno pierdes un ❤️ (tienes dos). ¡El último en pie gana!',
  controls: 'custom',
  tutorial: [{ do: 'tap', text: 'Cuando te toque, toca 🎁 ¡SOLTAR!' }, { do: 'tap', text: 'Suéltalo con el regalo encima de la pila' }],

  create(api) {
    const ps = shuffle(api.players.map(p => ({ p, score: 0, lives: LIVES, hitAt: -1, out: false, outAt: 0, seed: p.seed, gone: false })));
    const world = new World({ gravity: Vec2(0, -18) });
    const table = world.createBody();
    table.createFixture(new Edge(Vec2(-BASE_W / 2, 0), Vec2(BASE_W / 2, 0)), { friction: 0.9 });
    table.createFixture(new Edge(Vec2(-BASE_W / 2, 0), Vec2(-BASE_W / 2, -0.6)), { friction: 0.9 });
    table.createFixture(new Edge(Vec2(BASE_W / 2, 0), Vec2(BASE_W / 2, -0.6)), { friction: 0.9 });
    const snow = world.createBody();
    snow.createFixture(new Edge(Vec2(-60, -SNOW_Y), Vec2(60, -SNOW_Y)), { friction: 0.9 });
    const step = stepper(world, 60, 6, 14, 6);
    const pile = []; // { body, w, h | r, c, by, fallen }
    const fx = new FX();
    let turn = -1, cur = null, hang = null, t = 0, total = 0, drops = 0, cam = 0, ended = false, outCount = 0, phase = 'intro', settle = 0;
    const alive = () => ps.filter(s => !s.out && !s.gone);
    const topY = () => pile.reduce((m, o) => (o.fallen ? m : Math.max(m, o.body.getPosition().y + (o.r || Math.max(o.w, o.h) / 2))), 0);

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (s.out) return { t: 'screen', screen: 'msg', text: '💥 ¡Fuera!', sub: `Pusiste ${s.score} regalo${s.score === 1 ? '' : 's'}` };
      if (s === cur && phase === 'aim') return { t: 'screen', screen: 'tap', label: '🎁 ¡SOLTAR!' };
      return { t: 'screen', screen: 'msg', text: cur ? `Le toca a ${cur.p.name}` : 'Preparando…', sub: 'Mira la tele 📺' };
    }
    const pushAll = () => { for (const s of ps) if (!s.gone) api.sendTo(s.p.id, screenFor(s.p.id)); };

    // A new present for the crane: boxes of many shapes, and from the fifth drop on, sometimes a bauble.
    function nextPresent() {
      const c = COLORS[drops % COLORS.length];
      const k = Math.random();
      if (drops >= 7 && k < 0.1) return { r: 0.55 + Math.random() * 0.15, c };
      if (k < 0.4) return { w: 2.2 + Math.random() * 0.9, h: 0.7 + Math.random() * 0.25, c };   // wide and flat
      if (k < 0.6) return { w: 0.9 + Math.random() * 0.3, h: 1.5 + Math.random() * 0.4, c };   // tall
      const sz = 1.1 + Math.random() * 0.6;
      return { w: sz, h: sz * (0.8 + Math.random() * 0.3), c };                                // cube-ish
    }

    function nextTurn() {
      const al = alive();
      if (al.length === 0 || (al.length === 1 && ps.filter(s => !s.gone).length > 1) || drops >= MAX_DROPS) return end();
      let tries = 0;
      do { turn = (turn + 1) % ps.length; tries++; } while ((ps[turn].out || ps[turn].gone) && tries <= ps.length);
      cur = ps[turn];
      hang = { ...nextPresent(), x: -5, dir: 1, speed: 2.6 + drops * 0.09 };
      phase = 'aim'; t = 0;
      sfx.turn();
      api.sendTo(cur.p.id, { t: 'vibrate', ms: [80, 60, 80] });
      pushAll();
    }

    function drop() {
      if (phase !== 'aim' || !hang) return;
      const y = topY() + 2.4;
      const o = hang.r
        ? { body: ball(world, hang.x, y, hang.r, { friction: 0.5, density: 0.8, angDamping: 0.3 }), r: hang.r, c: hang.c, by: cur }
        : { body: box(world, hang.x, y, hang.w, hang.h, { friction: 0.95, angDamping: 0.4 }), w: hang.w, h: hang.h, c: hang.c, by: cur };
      o.body.setLinearVelocity(Vec2(hang.dir * hang.speed * 0.25, 0)); // it keeps a little of the swing
      pile.push(o);
      hang = null;
      drops++;
      phase = 'settle'; settle = 0;
      sfx.whoosh();
      pushAll();
    }

    function knockOut(o) {
      o.fallen = true;
      // one heart a turn at most, however much falls
      if (!cur || cur.out || phase === 'intro' || cur.hitAt === drops) return;
      cur.hitAt = drops;
      cur.lives--;
      sfx.crash();
      fx.shake(14, 0.4);
      if (cur.lives <= 0) {
        cur.out = true;
        cur.outAt = ++outCount;
        fx.pop(o.body.getPosition().x * S, -topY() * S - 60, `¡${cur.p.name} fuera!`, { fill: cur.p.color, size: 40 });
        api.sendTo(cur.p.id, { t: 'vibrate', ms: 400 });
      } else {
        fx.pop(o.body.getPosition().x * S, -topY() * S - 60, `💔 ${cur.p.name}`, { fill: cur.p.color, size: 36 });
        api.sendTo(cur.p.id, { t: 'vibrate', ms: 250 });
        api.sendTo(cur.p.id, { t: 'toast', text: `💔 Se cayó un regalo · te queda ${cur.lives} ❤️`, kind: 'no' });
      }
      pushAll();
    }

    function end() {
      if (ended) return;
      ended = true;
      const rank = [...ps.filter(s => !s.gone)].sort((a, b) => (a.out - b.out) || (b.score - a.score) || (b.outAt - a.outAt));
      api.finish(rank.map(s => ({ id: s.p.id, score: (s.out ? 0 : 1000) + s.score * 10 + s.outAt, label: `${s.score} 🎁${s.out ? '' : ' 👑'}` })));
    }

    return {
      screenFor,
      peek: () => ({ pile, phase: () => phase, hang: () => hang, cur: () => cur, ps, topY }),
      input(pid, msg) {
        if (msg.k === 'tap' && cur && cur.p.id === pid) drop();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (alive().length <= 1 && ps.filter(q => !q.gone).length > 1) return end();
        if (s === cur && phase === 'aim') { hang = null; phase = 'settle'; settle = SETTLE_MAX - 0.3; }
      },
      update(dt) {
        if (ended) return;
        t += dt; total += dt;
        fx.update(dt);
        step(dt);
        // anything below the table top has fallen off the pile
        for (const o of pile) if (!o.fallen && o.body.getPosition().y < -0.8) knockOut(o);
        const want = Math.max(0, topY() * S - 300);
        cam += (want - cam) * Math.min(1, dt * 3);
        if (phase === 'intro') { if (t > 0.6) nextTurn(); return; }
        if (phase === 'aim' && hang) {
          hang.x += hang.dir * hang.speed * dt;
          if (hang.x > 5) { hang.x = 5; hang.dir = -1; }
          if (hang.x < -5) { hang.x = -5; hang.dir = 1; }
          if (t >= TURN_TIME) drop();
        } else if (phase === 'settle') {
          settle += dt;
          const moving = pile.some(o => !o.fallen && o.body.getLinearVelocity().length() > 0.12);
          if ((settle > 1.2 && !moving) || settle > SETTLE_MAX) {
            const last = pile[pile.length - 1];
            if (cur && !cur.out && last && !last.fallen && last.by === cur) { cur.score++; sfx.stack(); api.sendTo(cur.p.id, { t: 'vibrate', ms: 40 }); }
            phase = 'wait'; t = 0;
          }
        } else if (phase === 'wait' && t > 0.25) nextTurn();
      },
      draw(g, w, h) {
        sky(g, w, h, total, 'night', { sunX: 0.85, sunY: 0.18 });
        mountains(g, w, h - 60 + cam * 0.3, { mood: 'night', height: h * 0.32 });
        const [ox, oy] = fx.offset();
        const sc = Math.min(1.25, h / 820);
        g.save();
        g.translate(w / 2 + ox, h - 110 * sc + cam * sc + oy);
        g.scale(sc, sc);
        // snow far below the table, trees and a little house
        const SNOW = SNOW_Y * S;
        for (const [x, sz] of [[-w * 0.42, 120], [-w * 0.3, 80], [w * 0.32, 100], [w * 0.44, 140]]) pine(g, x / sc, SNOW + 6, sz, { dark: true });
        g.save(); g.translate(-w * 1.5, 0); snowGround(g, w * 3, SNOW, 500, total, { bump: 4 }); g.restore();
        const hx = w * 0.2 / sc;
        g.fillStyle = '#7a4b2a'; g.fillRect(hx, SNOW - 70, 90, 70); g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(hx, SNOW - 70, 90, 70);
        g.fillStyle = '#c0392b'; g.beginPath(); g.moveTo(hx - 14, SNOW - 68); g.lineTo(hx + 45, SNOW - 112); g.lineTo(hx + 104, SNOW - 68); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = `rgba(255,210,110,${0.85 + 0.15 * Math.sin(total * 3)})`; g.fillRect(hx + 18, SNOW - 50, 24, 22); g.strokeRect(hx + 18, SNOW - 50, 24, 22);
        // the table: a thick wooden top on two legs
        const TW = BASE_W * S;
        g.fillStyle = '#6d4322';
        g.fillRect(-TW / 2 + 20, 22, 26, SNOW - 22); g.fillRect(TW / 2 - 46, 22, 26, SNOW - 22);
        g.lineWidth = 4; g.strokeStyle = INK;
        g.strokeRect(-TW / 2 + 20, 22, 26, SNOW - 22); g.strokeRect(TW / 2 - 46, 22, 26, SNOW - 22);
        roundRect(g, -TW / 2, 0, TW, 26, 6); g.fillStyle = '#9b6232'; g.fill(); g.stroke();
        g.fillStyle = '#e8283b'; g.fillRect(-TW / 2 + 4, 6, TW - 8, 6);
        const drawPresent = (x, y, a, o, glow) => {
          g.save();
          g.translate(x * S, -y * S);
          g.rotate(-a);
          if (o.r) {
            const R = o.r * S;
            const grd = g.createRadialGradient(-R * 0.35, -R * 0.35, R * 0.1, 0, 0, R);
            grd.addColorStop(0, shade(o.c, 0.5)); grd.addColorStop(1, o.c);
            g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fillStyle = grd; g.fill();
            g.lineWidth = 4; g.strokeStyle = glow || INK; g.stroke();
            g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, R * 0.65, -0.5, 0.9); g.stroke();
            g.fillStyle = '#ffd34d'; g.fillRect(-7, -R - 8, 14, 10); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(-7, -R - 8, 14, 10);
          } else {
            const W2 = o.w * S, H2 = o.h * S;
            roundRect(g, -W2 / 2, -H2 / 2, W2, H2, 7); g.fillStyle = o.c; g.fill();
            g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-W2 / 2 + 5, -H2 / 2 + 4, W2 * 0.18, H2 - 8);
            g.fillStyle = '#ffd34d'; g.fillRect(-5, -H2 / 2, 10, H2); g.fillRect(-W2 / 2, -5, W2, 10);
            roundRect(g, -W2 / 2, -H2 / 2, W2, H2, 7); g.lineWidth = 4; g.strokeStyle = glow || INK; g.stroke();
            g.fillStyle = '#ffd34d'; g.beginPath(); g.ellipse(-9, -H2 / 2 - 5, 10, 6, -0.4, 0, Math.PI * 2); g.ellipse(9, -H2 / 2 - 5, 10, 6, 0.4, 0, Math.PI * 2); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
          }
          g.restore();
        };
        for (const o of pile) { const p = o.body.getPosition(); drawPresent(p.x, p.y, o.body.getAngle(), o); }
        if (hang && phase === 'aim') {
          const y = topY() + 2.4;
          const half = hang.r || hang.h / 2;
          // crane rope from above, and a dashed guide down to the pile
          g.strokeStyle = '#ddd'; g.lineWidth = 3;
          g.beginPath(); g.moveTo(hang.x * S, -y * S - half * S - 400); g.lineTo(hang.x * S, -y * S - half * S - 30); g.stroke();
          g.strokeStyle = 'rgba(255,255,255,.45)'; g.setLineDash([8, 8]);
          g.beginPath(); g.moveTo(hang.x * S, -y * S + half * S + 6); g.lineTo(hang.x * S, -topY() * S); g.stroke(); g.setLineDash([]);
          drawPresent(hang.x, y, Math.sin(total * 3) * 0.04, hang, cur?.p.color);
          if (cur) drawBuddy(g, hang.x * S, -y * S - half * S - 2, 24, cur.p.color, { t: total, seed: cur.seed, style: cur.p.style, img: cur.p.img, mood: 'focus', shadow: false });
        }
        fx.draw(g);
        g.restore();
        const list = ps.filter(s => !s.gone);
        list.forEach((s, i) => {
          const x = 24, y = 90 + i * 52;
          g.globalAlpha = s.out ? 0.45 : 1;
          panel(g, x, y, 260, 44, 14, s === cur ? '#fff1c7' : '#fff', 4);
          drawBuddy(g, x + 26, y + 40, 16, s.p.color, { t: total, seed: s.seed, style: s.p.style, img: s.p.img, mood: s.out ? 'sad' : 'happy', shadow: false, hat: null });
          text(g, `${s.p.name}${s.out ? ' 💥' : ''}`, x + 54, y + 22, 20, { fill: INK, stroke: null, align: 'left', maxW: 95 });
          text(g, `${s.out ? '' : '❤️'.repeat(s.lives) + ' '}${s.score}🎁`, x + 250, y + 22, 18, { fill: INK, stroke: null, align: 'right' });
          g.globalAlpha = 1;
        });
        badge(g, 24, 42, `🗼 Torre de regalos · ${pile.filter(o => !o.fallen).length} regalos`, 22);
        if (cur && phase === 'aim') {
          text(g, `¡Te toca, ${cur.p.name}!`, w / 2, 100, 40, { fill: cur.p.color });
          const left = TURN_TIME - t;
          badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 3 ? '#ff5a5f' : '#ffd34d' });
        }
      },
    };
  },
};
