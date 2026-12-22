// El balancín: everyone stands on a giant seesaw over the snow, with real physics. The plank turns on its
// pivot with everybody's weight, players and presents are solid bodies that bump and shove each other,
// presents slide downhill and baubles roll. Fall off and you are out.
import { text, roundRect, INK, shade } from './gfx.js';
import { sky, mountains, pine, snowGround } from './art.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, elimRanking, scaled } from './kit.js';
import { World, Vec2, Box, RevoluteJoint, stepper, ball, box, grounded } from './phys.js';

const S = 50;                 // pixels per metre
const HALF = 12.4;            // half the plank, in metres
const R = 0.6;                // player radius
const RUN = 6.8, ACC = 20, JUMP_V = 8.4, JUMP_CD = 1.05;
const MAX_TILT = 0.42;
const DURATION_BASE = 75;
const PX = 800, PY = 600;     // where the pivot is drawn

export default {
  id: 'seesaw',
  name: 'El balancín',
  emoji: '⚖️',
  color: '#a1887f',
  cat: 'accion',
  desc: 'Todos sobre un balancín gigante con física de verdad: se inclina con el peso de todos, os empujáis al chocar y caen regalos que resbalan y bolas que ruedan. Salta con ⤴️ para esquivarlos. ¡No te caigas!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Muévete y salta ⤴️ los regalos que resbalan',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const world = new World({ gravity: Vec2(0, -25) });
    const step = stepper(world, 60, 6, 10, 4);
    const pivot = world.createBody();
    const plank = world.createBody({ type: 'dynamic', position: Vec2(0, 0) });
    plank.createFixture(new Box(HALF + 0.4, 0.34, Vec2(0, -0.34), 0), { density: 2, friction: 0.35 });
    world.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: -MAX_TILT, upperAngle: MAX_TILT }, pivot, plank, Vec2(0, 0)));
    const I = plank.getInertia();

    const ps = api.players.map((p, i) => {
      const x = (i - (n - 1) / 2) * (n > 1 ? 18 / (n - 1) : 0) * 0.6;
      const body = ball(world, x, R + 0.02, R, { density: 3, friction: 0.2, fixedRotation: true });
      return { p, body, ix: 0, jcd: 0, out: false, outAt: 0, seed: p.seed, air: 0, u: x, jump: 0, hitT: 0 };
    });
    const bodyOf = new Map(ps.map(s => [s.body, s]));
    const gifts = []; // { body, w, h | r, c, hit:Set }
    const fx = new FX();
    let t = 0, ended = false, endAt = null, giftT = 5;
    const alive = () => ps.filter(s => !s.out);
    const tilt = () => plank.getAngle();

    // a present landing on someone, or sliding into them, is felt on the phone
    world.on('begin-contact', c => {
      const a = c.getFixtureA().getBody(), b = c.getFixtureB().getBody();
      const s = bodyOf.get(a) || bodyOf.get(b);
      const gi = gifts.find(g => g.body === a || g.body === b);
      if (!s || !gi || s.out || gi.hit.has(s)) return;
      const rel = s.body.getLinearVelocity().clone().sub(gi.body.getLinearVelocity()).length();
      if (rel < 2) return;
      gi.hit.add(s);
      s.hitT = 0.55;
      sfx.hit(); fx.shake(5, 0.12);
      const p = s.body.getPosition();
      fx.pop(PX + p.x * S, PY - p.y * S - 90, '¡Pum!', { fill: '#fff', size: 26 });
      api.sendTo(s.p.id, { t: 'vibrate', ms: 120 });
    });

    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => (s.out ? `${s.outAt.toFixed(1)} s` : '¡Equilibrista! 👑')));
    }

    function dropGift() {
      const c = ['#e8283b', '#1fa463', '#3fa7ff', '#b46bff', '#ff8c42'][Math.floor(Math.random() * 5)];
      const x = (Math.random() - 0.5) * HALF * 1.6;
      const speed = (Math.random() < 0.5 ? -1 : 1) * (2.6 + Math.random() * 3) * (1 + t / 45);
      let gi;
      if (t > 20 && Math.random() < 0.3) {
        // a heavy bauble that rolls downhill
        const body = ball(world, x, 12, 0.55, { density: 9, friction: 0.6, restitution: 0.15 });
        gi = { body, r: 0.55, c };
      } else {
        const w = 0.9 + Math.random() * 0.5, h = 0.8 + Math.random() * 0.3;
        const body = box(world, x, 12, w, h, { density: 7, friction: 0.05, angDamping: 1 });
        gi = { body, w, h, c };
      }
      gi.body.setLinearVelocity(Vec2(speed, -4));
      gi.hit = new Set();
      gifts.push(gi);
    }

    return {
      peek: () => ({ ps, gifts, th: () => -tilt(), plank }), // for the test bots
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') s.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a') s.wantJump = 0.15; // a jump pressed just before landing still counts
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i < 0) return;
        world.destroyBody(ps[i].body);
        ps.splice(i, 1);
        if (!alive().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (t >= DURATION || (endAt !== null && t >= endAt)) return end();
        giftT -= dt;
        if (giftT <= 0) { giftT = Math.max(1.4, 4.2 - t * 0.04); dropGift(); }
        // the plank wants to go back level; it gets touchier as time goes by
        const k = 2600 / (1 + t / 40), c = 2 * Math.sqrt(k * I) * 0.55;
        step(dt, h => {
          const a = plank.getAngle();
          plank.applyTorque(-k * a - c * plank.getAngularVelocity(), true);
          const tx = Math.cos(a), ty = Math.sin(a);
          for (const s of ps) {
            if (s.out) continue;
            const on = grounded(s.body, 0.4);
            const v = s.body.getLinearVelocity();
            // walk along the plank: a capped push towards the speed the stick asks for
            const along = v.x * tx + v.y * ty;
            const want = s.ix * RUN;
            const acc = clamp((want - along) * 8, -ACC, ACC) * (on ? 1 : 0.25) * (s.hitT > 0 ? 0.1 : 1); // knocked: no grip for a moment
            const m = s.body.getMass();
            s.body.applyForceToCenter(Vec2(tx * acc * m, ty * acc * m), true);
            s.jcd -= h; s.wantJump = (s.wantJump || 0) - h;
            if (s.wantJump > 0 && on && s.jcd <= 0) {
              s.wantJump = 0; s.jcd = JUMP_CD;
              const nx = -ty, ny = tx;
              const vn = v.x * nx + v.y * ny;
              s.body.applyLinearImpulse(Vec2(nx * (JUMP_V - vn) * m, ny * (JUMP_V - vn) * m), s.body.getPosition(), true);
              sfx.step();
            }
            s.air = on ? 0 : s.air + h;
          }
        });
        for (const s of ps) {
          if (s.out) continue;
          s.hitT -= dt;
          const p = s.body.getPosition();
          const a = tilt();
          s.u = p.x * Math.cos(a) + p.y * Math.sin(a);
          s.jump = s.air > 0.05 ? 1 : 0;
          if (p.y < -2.2) {
            s.out = true; s.outAt = t;
            sfx.fail();
            fx.pop(PX + p.x * S, PY - p.y * S - 80, `¡${s.p.name} se cae!`, { fill: s.p.color, size: 28 });
            api.sendTo(s.p.id, { t: 'vibrate', ms: 400 });
            api.sendTo(s.p.id, { t: 'toast', text: '⚖️ ¡Te caíste del balancín!', kind: 'no' });
          }
        }
        for (const s of ps) if (s.out && s.body.getPosition().y < -12 && s.body.isActive()) s.body.setActive(false);
        for (let i = gifts.length - 1; i >= 0; i--) if (gifts[i].body.getPosition().y < -12) { world.destroyBody(gifts[i].body); gifts.splice(i, 1); }
        const left = alive();
        if ((left.length === 0 || (left.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
      },
      draw(g, w, h) {
        const sc = Math.min(w / 1600, h / 900);
        const th = -tilt(); // screen angle: positive means the right end goes down
        sky(g, w, h, t, 'dusk', { sunX: 0.2, sunY: 0.32 });
        mountains(g, w, h * 0.92, { mood: 'dusk', height: h * 0.38 });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate((w - 1600 * sc) / 2 + ox, (h - 900 * sc) / 2 + oy);
        g.scale(sc, sc);
        for (const [x, sz] of [[80, 150], [230, 110], [1380, 130], [1520, 170], [470, 80], [1160, 90]]) pine(g, x, 830 + Math.sin(x / 120) * 20, sz);
        g.save(); g.translate(-200, 0); snowGround(g, 2000, 820, 200, t, { bump: 20 }); g.restore();
        // pivot: a stone base under a wooden trestle
        g.lineJoin = 'round';
        const stone = g.createLinearGradient(PX - 90, 0, PX + 90, 0);
        stone.addColorStop(0, '#a1887f'); stone.addColorStop(1, '#6d4c41');
        g.fillStyle = stone; g.beginPath(); g.moveTo(PX, PY + 10); g.lineTo(PX + 90, 840); g.lineTo(PX - 90, 840); g.closePath(); g.fill();
        g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 4;
        for (const k of [0.45, 0.75]) { g.beginPath(); g.moveTo(PX - 90 * k, PY + 10 + (830 - PY) * k); g.lineTo(PX + 90 * k, PY + 10 + (830 - PY) * k); g.stroke(); }
        // plank with wood grain and red handles
        g.save(); g.translate(PX, PY); g.rotate(th);
        const HP = HALF * S;
        const wood = g.createLinearGradient(0, 0, 0, 34);
        wood.addColorStop(0, '#e0a868'); wood.addColorStop(1, '#a86a33');
        roundRect(g, -HP - 20, 0, HP * 2 + 40, 34, 12); g.fillStyle = wood; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
        g.strokeStyle = 'rgba(90,50,20,.35)'; g.lineWidth = 2;
        for (let k = 0; k < 7; k++) { const x0 = -HP + k * HP * 0.3; g.beginPath(); g.moveTo(x0, 10 + (k % 3) * 6); g.lineTo(x0 + 140, 10 + (k % 3) * 6); g.stroke(); }
        g.fillStyle = '#e8283b'; g.fillRect(-HP - 20, 4, 40, 26); g.fillRect(HP - 20, 4, 40, 26);
        g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(-HP - 20, 4, 40, 26); g.strokeRect(HP - 20, 4, 40, 26);
        g.restore();
        g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(PX, PY + 16, 12, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
        for (const gi of gifts) {
          const p = gi.body.getPosition();
          g.save();
          g.translate(PX + p.x * S, PY - p.y * S);
          g.rotate(-gi.body.getAngle());
          if (gi.r) {
            const r = gi.r * S;
            const grd = g.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
            grd.addColorStop(0, shade(gi.c, 0.5)); grd.addColorStop(1, gi.c);
            g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fillStyle = grd; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, r * 0.62, 0, Math.PI * 2); g.stroke();
            g.fillStyle = '#ffd34d'; g.fillRect(-6, -r - 7, 12, 9); g.lineWidth = 3; g.strokeStyle = INK; g.strokeRect(-6, -r - 7, 12, 9);
          } else {
            const W2 = gi.w * S, H2 = gi.h * S;
            roundRect(g, -W2 / 2, -H2 / 2, W2, H2, 8); g.fillStyle = gi.c; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-W2 / 2 + 4, -H2 / 2 + 4, 12, H2 - 8);
            g.fillStyle = '#ffd34d'; g.fillRect(-5, -H2 / 2, 10, H2);
            g.beginPath(); g.ellipse(-9, -H2 / 2 - 4, 9, 6, -0.4, 0, Math.PI * 2); g.ellipse(9, -H2 / 2 - 4, 9, 6, 0.4, 0, Math.PI * 2); g.fill(); g.lineWidth = 2.5; g.stroke();
          }
          g.restore();
        }
        for (const pl of ps) {
          const p = pl.body.getPosition();
          const x = PX + p.x * S, y = PY - (p.y - R) * S;
          if (pl.out) {
            if (p.y > -12) drawBuddy(g, x, y, R * S, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, mood: 'ouch', tilt: t * 5, shadow: false });
            continue;
          }
          const edge = Math.abs(pl.u) > HALF - 2.4;
          const v = pl.body.getLinearVelocity();
          // squash when landing, stretch when flying up
          const sq = pl.air > 0.05 ? clamp(1 + v.y * 0.02, 0.85, 1.18) : 1;
          drawBuddy(g, x, y, R * S, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, tilt: pl.air > 0.05 ? 0 : th, lookX: pl.ix, sq, mood: pl.hitT > 0 ? 'ouch' : edge ? 'ouch' : 'focus', walk: Math.abs(v.x) > 0.8 && !pl.air ? t * 12 : 0, shadow: !pl.air });
          text(g, pl.p.name, x, y - R * S * 2.9, 18, { fill: pl.p.color });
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
