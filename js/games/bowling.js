// Bolos de muñecos: everyone bowls at the same time, each on their own lane, against ten snowman pins with
// real physics (seen from above). Place the ball with the stick, hold 🎳 while the power bar swings, aim
// with the stick and let go. Lanes have bumpers, so the ball never ends in the gutter. Pleno (strike) and
// semipleno (spare) give bonus points.
import { text, roundRect, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';
import { World, Vec2, Edge, stepper, ball } from './phys.js';

const LW = 2.2, L = 11;            // lane width and length, metres
const S = 56, BOTTOM = 815;        // pixels per metre, where the foul line is drawn
const PIN_R = 0.15, BALL_R = 0.33;
const DOWN = 0.2;                  // a pin pushed this far has fallen
const HEAD = L - 2.6;              // the head pin
const DURATION_BASE = 120;
const STRIKE_BONUS = 5, SPARE_BONUS = 3;

// the ten pins: rows of 1, 2, 3 and 4
const SPOTS = [];
for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) SPOTS.push([(k - r / 2) * 0.48, HEAD + r * 0.42]);

export default {
  id: 'bowling',
  name: 'Bolos de muñecos',
  emoji: '🎳',
  color: '#3fa7ff',
  cat: 'accion',
  desc: 'Bolos con física de verdad contra diez muñecos de nieve, todos a la vez y cada uno en su pista. Coloca la bola con el joystick, mantén 🎳 (la barra de fuerza sube y baja), apunta y suelta. Pleno +5, semipleno +3.',
  controls: 'stick',
  aLabel: '🎳',
  hint: 'Joystick: colocar · mantén 🎳, apunta y suelta',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 30);
    const FRAMES = scaled(4, 2);
    const n = api.players.length;
    const world = new World({ gravity: Vec2(0, 0) });
    const step = stepper(world, 60, 6, 10, 4);
    const walls = world.createBody();
    for (let i = 0; i <= n; i++) walls.createFixture(new Edge(Vec2(i * LW, -1), Vec2(i * LW, L + 1)), { restitution: 0.35, friction: 0.1 });
    walls.createFixture(new Edge(Vec2(0, L + 1), Vec2(n * LW, L + 1)), { restitution: 0, friction: 0.9 });
    const fx = new FX();
    const tick = { last: 99 };
    const ps = api.players.map((p, i) => ({ p, lane: i, cx: (i + 0.5) * LW, seed: p.seed, score: 0, frame: 1, roll: 1, phase: 'aim', aim: 0, ang: 0, ix: 0, charge: 0, pins: [], ball: null, rollT: 0, waitT: 0, standing: 10, strikes: 0, spares: 0, last: '' }));
    let t = 0, ended = false;

    function setPins(s) {
      for (const pin of s.pins) if (pin.body) world.destroyBody(pin.body);
      s.pins = SPOTS.map(([x, y]) => {
        const body = ball(world, s.cx + x, y, PIN_R, { density: 3.5, friction: 0.3, restitution: 0.12, damping: 3, angDamping: 3 });
        return { body, x0: s.cx + x, y0: y, down: false };
      });
    }
    ps.forEach(setPins);
    const power = s => { const k = (s.charge * 0.9) % 2; return k < 1 ? k : 2 - k; };
    const isDown = (s, pin) => {
      const p = pin.body.getPosition();
      return Math.hypot(p.x - pin.x0, p.y - pin.y0) > DOWN || p.y > L + 0.3 || Math.abs(p.x - s.cx) > LW / 2;
    };

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (s.phase === 'done') return { t: 'screen', screen: 'msg', text: `🎳 ${s.score} puntos`, sub: `${s.strikes} pleno${s.strikes === 1 ? '' : 's'} · ${s.spares} semipleno${s.spares === 1 ? '' : 's'} · esperando a los demás` };
      return null; // the stick with 🎳
    }

    function throwBall(s) {
      if (s.phase !== 'charge') return;
      const v = 5 + 8 * power(s);
      s.ball = ball(world, s.cx + s.aim, 0.6, BALL_R, { density: 2, friction: 0.2, restitution: 0.1, damping: 0.12, bullet: true });
      const a = s.ang + (Math.random() - 0.5) * 0.03; // no two throws are exactly alike
      s.ball.setLinearVelocity(Vec2(Math.sin(a) * v, Math.cos(a) * v));
      s.phase = 'roll'; s.rollT = 0;
      sfx.throw();
      api.sendTo(s.p.id, { t: 'vibrate', ms: 40 });
    }

    function count(s) {
      for (const pin of s.pins) if (!pin.down && isDown(s, pin)) pin.down = true;
      const up = s.pins.filter(p => !p.down).length;
      const knocked = s.standing - up;
      let pts = knocked, msg = '';
      const strike = s.roll === 1 && up === 0;
      const spare = s.roll === 2 && up === 0;
      if (strike) { pts += STRIKE_BONUS; s.strikes++; msg = '¡PLENO!'; }
      else if (spare) { pts += SPARE_BONUS; s.spares++; msg = '¡SEMIPLENO!'; }
      s.score += pts;
      const [px, py] = toPx(s.cx, HEAD + 0.6);
      if (msg) {
        fx.pop(px, py - 40, msg, { fill: '#ffd34d', size: 30, life: 1.4 });
        fx.burst(px, py, { n: 26, colors: [s.p.color, '#ffd34d', '#fff'], speed: 320, size: 8, life: 0.8 });
        sfx.bigCoin();
        api.sendTo(s.p.id, { t: 'vibrate', ms: [80, 50, 120] });
      } else if (knocked) { fx.pop(px, py - 30, `+${knocked}`, { fill: '#fff', size: 26 }); sfx.coin(); }
      else { fx.pop(px, py - 30, '¡Uy!', { fill: '#fff', size: 24 }); sfx.wrong(); }
      s.last = msg || `${knocked}`;
      // the fallen pins are swept away; the ball goes back
      for (const pin of s.pins) if (pin.down && pin.body) { world.destroyBody(pin.body); pin.body = null; }
      world.destroyBody(s.ball); s.ball = null;
      s.standing = up;
      if (s.roll === 1 && up > 0) { s.roll = 2; s.phase = 'aim'; }
      else {
        s.frame++; s.roll = 1; s.standing = 10;
        if (s.frame > FRAMES) { s.phase = 'done'; api.sendTo(s.p.id, screenFor(s.p.id)); sfx.finish(); }
        else { setPins(s); s.phase = 'aim'; }
      }
    }

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...ps].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts${s.strikes ? ` · ${s.strikes} pleno${s.strikes > 1 ? 's' : ''}` : ''}` })));
    }

    const left0 = () => (1600 - n * LW * S) / 2;
    const toPx = (x, y) => [left0() + x * S, BOTTOM - y * S];

    return {
      screenFor,
      peek: () => ({ ps, power, FRAMES }),
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') s.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a' && s.phase === 'aim') { s.phase = 'charge'; s.charge = 0; sfx.click(); }
        else if (msg.k === 'aUp') throwBall(s);
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.phase = 'done';
        if (ps.every(q => q.phase === 'done')) end();
      },
      update(dt) {
        if (ended) return;
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        for (const s of ps) {
          if (s.phase === 'aim') s.aim = clamp(s.aim + s.ix * 1.6 * dt, -LW / 2 + 0.45, LW / 2 - 0.45);
          else if (s.phase === 'charge') {
            s.charge += dt;
            s.ang = s.ix * 0.16;
            if (s.charge > 3) throwBall(s); // a phone that never says it let go
          }
        }
        step(dt);
        for (const s of ps) {
          if (s.phase === 'roll') {
            s.rollT += dt;
            const p = s.ball.getPosition(), v = s.ball.getLinearVelocity().length();
            if (!s.clack && p.y > HEAD - 0.5) { s.clack = true; sfx.hit(); fx.shake(3, 0.1); }
            if (p.y > L + 0.4 || v < 0.3 || s.rollT > 7) { s.phase = 'count'; s.waitT = 1.4; }
          } else if (s.phase === 'count') {
            s.waitT -= dt;
            if (s.waitT <= 0) { s.clack = false; count(s); }
          }
        }
        if (ps.every(s => s.phase === 'done')) end();
      },
      draw(g, w, h) {
        const sc = Math.min(w / 1600, h / 900);
        const bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#1b1f4a'); bg.addColorStop(1, '#2d2160');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.save();
        g.translate((w - 1600 * sc) / 2, (h - 900 * sc) / 2);
        g.scale(sc, sc);
        // string of lights across the hall
        for (let i = 0; i < 24; i++) { const x = 30 + i * 66, y = 96 + Math.sin(i * 0.9) * 6; g.fillStyle = ['#e8283b', '#ffd34d', '#2ecc71', '#3fa7ff'][i % 4]; g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 4 + i); g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); }
        g.globalAlpha = 1;
        const L0 = left0();
        for (const s of ps) {
          const x0 = L0 + s.lane * LW * S, lw = LW * S, top = BOTTOM - (L + 1) * S;
          // lane: wooden boards, arrows and the pin deck
          const wood = g.createLinearGradient(x0, 0, x0 + lw, 0);
          wood.addColorStop(0, '#d9a866'); wood.addColorStop(0.5, '#ecc890'); wood.addColorStop(1, '#d9a866');
          g.fillStyle = wood; g.fillRect(x0, top, lw, BOTTOM - top + 30);
          g.strokeStyle = 'rgba(120,70,20,.18)'; g.lineWidth = 1;
          for (let k = 1; k < 10; k++) { g.beginPath(); g.moveTo(x0 + lw * k / 10, top); g.lineTo(x0 + lw * k / 10, BOTTOM + 30); g.stroke(); }
          g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x0, BOTTOM - (L - 3.4) * S - 3 * S, lw, 3.4 * S);
          g.fillStyle = '#2b1d3d'; g.fillRect(x0, top, lw, 0.7 * S); // the pit
          g.fillStyle = '#e8283b';
          for (const k of [-2, -1, 0, 1, 2]) { const ax = x0 + lw / 2 + k * lw * 0.17, ay = BOTTOM - 3.2 * S + Math.abs(k) * 10; g.beginPath(); g.moveTo(ax, ay - 9); g.lineTo(ax - 6, ay + 5); g.lineTo(ax + 6, ay + 5); g.closePath(); g.fill(); }
          g.fillStyle = '#e8283b'; g.fillRect(x0, BOTTOM - 0.3 * S, lw, 4);
          // bumpers
          g.fillStyle = '#cfd8e3'; g.strokeStyle = INK; g.lineWidth = 3;
          for (const bx of [x0, x0 + lw]) { roundRect(g, bx - 5, top, 10, BOTTOM - top + 30, 5); g.fill(); g.stroke(); }
          // pins: snowmen standing, or lying where they slid
          const pins = s.pins.filter(p => p.body).map(p => ({ p, pos: p.body.getPosition() })).sort((a, b) => b.pos.y - a.pos.y);
          for (const { p, pos } of pins) {
            const [px, py] = toPx(pos.x, pos.y);
            const v = p.body.getLinearVelocity();
            const fallen = p.down || Math.hypot(pos.x - p.x0, pos.y - p.y0) > DOWN;
            g.save();
            g.translate(px, py);
            if (fallen) g.rotate(Math.atan2(v.x, -v.y || 0.01) + Math.PI / 2 * (p.x0 > s.cx ? 1 : -1));
            const r = PIN_R * S * 1.05;
            g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(0, 3, r, r * 0.45, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#fff'; g.lineWidth = 2.5; g.strokeStyle = INK;
            g.beginPath(); g.arc(0, -r * 0.6, r, 0, Math.PI * 2); g.fill(); g.stroke();
            g.beginPath(); g.arc(0, -r * 1.9, r * 0.66, 0, Math.PI * 2); g.fill(); g.stroke();
            g.fillStyle = '#e8283b'; g.fillRect(-r * 0.7, -r * 1.45, r * 1.4, r * 0.22);
            g.fillStyle = '#ff8c42'; g.beginPath(); g.moveTo(0, -r * 1.85); g.lineTo(r * 0.55, -r * 1.75); g.lineTo(0, -r * 1.65); g.fill();
            g.restore();
          }
          // the ball, rolling, or waiting to be thrown
          const [bx, by] = s.ball ? toPx(s.ball.getPosition().x, s.ball.getPosition().y) : toPx(s.cx + s.aim, 0.6);
          if (s.phase === 'aim' || s.phase === 'charge') {
            g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3; g.setLineDash([8, 8]);
            g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.sin(s.ang) * 9 * S, by - Math.cos(s.ang) * 9 * S); g.stroke(); g.setLineDash([]);
          }
          if (s.phase !== 'done' || s.ball) {
            const R = BALL_R * S;
            g.save(); g.translate(bx, by); g.rotate(s.ball ? -s.ball.getAngle() : 0);
            const grd = g.createRadialGradient(-R * 0.35, -R * 0.35, R * 0.1, 0, 0, R);
            grd.addColorStop(0, shade(s.p.color, 0.45)); grd.addColorStop(1, shade(s.p.color, -0.2));
            g.fillStyle = grd; g.beginPath(); g.arc(0, 0, R, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
            g.fillStyle = INK; for (const [hx, hy] of [[-0.25, -0.3], [0.1, -0.38], [-0.05, 0.05]]) { g.beginPath(); g.arc(hx * R, hy * R, R * 0.12, 0, Math.PI * 2); g.fill(); }
            g.restore();
          }
          if (s.phase === 'charge') {
            // the power bar beside the ball
            const pw = power(s);
            g.fillStyle = 'rgba(255,255,255,.85)'; roundRect(g, x0 + lw - 22, BOTTOM - 150, 14, 120, 7); g.fill(); g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
            g.fillStyle = pw > 0.75 ? '#e8283b' : pw > 0.4 ? '#ffd34d' : '#2ecc71';
            roundRect(g, x0 + lw - 20, BOTTOM - 32 - 116 * pw, 10, 116 * pw, 5); g.fill();
          }
          drawBuddy(g, s.ball ? x0 + lw / 2 : bx, BOTTOM + 66, 20, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, mood: s.phase === 'charge' ? 'focus' : s.last.startsWith('¡') ? 'win' : 'happy', shadow: false });
          // name, score and frame above the lane
          text(g, s.p.name, x0 + lw / 2, top - 34, 18, { fill: s.p.color, maxW: lw - 4 });
          text(g, s.phase === 'done' ? `${s.score} ✔` : `${s.score} · ${s.frame}/${FRAMES}${s.roll === 2 ? '·2' : ''}`, x0 + lw / 2, top - 12, 15, { fill: '#fff', maxW: lw - 4 });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, ps, '🎳', p => p.score);
        timer(g, w, DURATION - t);
      },
    };
  },
};
