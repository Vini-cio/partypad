// Escalada al pico: a split-screen race up an icy mountain. Each player gets their own lane and camera; the
// ledges are the same in every lane, so it is fair. Some slide, and from halfway up every ledge cracks each
// time you land on it: a little, a lot, and the third time it breaks (it grows back after a few seconds).
// First to the summit wins; once someone is up, the rest get a few seconds more.
import { text, roundRect, INK, star, rng } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scoreStrip, timer, hurry, scaled } from './kit.js';
import { sky, mountains } from './art.js';
import { splitRects, inPanel, panelFrame } from './split.js';

const LW = 440; // lane width (world units)
const TOP = 8000; // the summit is this high
const R = 22, GRAV = 2000, JUMP = -1030, RUN = 410;
const DURATION = 110, AFTER_FIRST = 12;
const BREAK_T = 0.35, BACK_T = 4, HITS = 3; // the third landing breaks it

function makeLedges(seed) {
  const rand = rng(seed);
  const list = [{ x: -20, y: 0, w: LW + 40, floor: true }];
  let y = 0;
  while (y > -TOP + 260) {
    const k = -y / TOP; // 0 at the bottom, 1 at the top
    y -= 135 + rand() * 40 + k * 15;
    const w = 175 - k * 70 + rand() * 30;
    const x = rand() * (LW - w);
    const kind = rand() < 0.08 + k * 0.25 ? 'slide' : 'ice';
    list.push({ x, y, w, kind, cracks: k > 0.5, amp: kind === 'slide' ? 50 + rand() * 60 : 0, sp: 0.9 + rand() * 0.9, ph: rand() * 6.3 });
  }
  list.push({ x: 40, y: -TOP, w: LW - 80, summit: true });
  return list;
}
// where a ledge is now (sliding ones move with the clock, the same in every lane)
const ledgeX = (l, t) => (l.kind === 'slide' ? clamp(l.x + Math.sin(t * l.sp + l.ph) * l.amp, 0, LW - l.w) : l.x);

export default {
  id: 'climb',
  name: 'Escalada al pico',
  emoji: '🏔️',
  color: '#4f8fd6',
  cat: 'fiesta',
  desc: 'Pantalla dividida: cada uno trepa por su lado de la montaña saltando de saliente en saliente. Desde la mitad, los salientes se agrietan cada vez que los pisas y a la tercera se rompen. ¡El primero en la cumbre gana!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Muévete y salta de saliente en saliente',

  create(api) {
    const DUR = scaled(DURATION, 25);
    const ledges = makeLedges(Math.floor(Math.random() * 1e6));
    const n = api.players.length;
    const ps = api.players.map(p => ({
      p, x: LW / 2, y: 0, vx: 0, vy: 0, ix: 0, ground: true, jumpBuf: 0, coyote: 0, walk: 0, seed: p.seed,
      best: 0, cam: -600, viewH: 900, safe: 0, done: false, doneAt: 0, place: 0, hits: new Map(), broken: new Map(), on: -1,
    }));
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, endAt = null, places = 0;

    function end() {
      if (ended) return;
      ended = true;
      const order = [...ps].sort((a, b) => (b.done - a.done) || (a.done ? a.doneAt - b.doneAt : b.best - a.best));
      api.finish(order.map(s => ({ id: s.p.id, score: s.done ? 1e6 - s.doneAt * 1000 : s.best, label: s.done ? `🏁 ${s.doneAt.toFixed(1)} s` : `${Math.round(s.best / 100)} m` })));
    }
    // can this player stand on ledge i right now? (cracked ledges are gone for a while, only in their lane)
    function solid(s, i) {
      const b = s.broken.get(i);
      if (!b) return true;
      if (t < b.gone) return true; // still cracking
      if (t > b.back) { s.broken.delete(i); s.hits.delete(i); return true; }
      return false;
    }

    return {
      peek: () => ({ ps, ledges, t }), // for the test bots
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.done) return;
        if (msg.k === 'stick') s.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a') s.jumpBuf = 0.15;
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
        if (!ps.length || ps.every(s => s.done)) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = (endAt ?? DUR) - t;
        if (left <= 0) return end();
        hurry(tick, left);
        for (const s of ps) {
          if (s.done) { s.walk += dt * 4; continue; }
          s.jumpBuf -= dt; s.coyote -= dt;
          s.vx += (s.ix * RUN - s.vx) * Math.min(1, dt * 12);
          if (s.jumpBuf > 0 && (s.ground || s.coyote > 0)) { s.vy = JUMP; s.ground = false; s.jumpBuf = 0; s.coyote = 0; sfx.step(); }
          s.vy = Math.min(1500, s.vy + GRAV * dt);
          const oldY = s.y;
          s.x = clamp(s.x + s.vx * dt, R, LW - R);
          s.y += s.vy * dt;
          const was = s.ground;
          s.ground = false;
          let on = -1;
          if (s.vy >= 0) {
            for (let i = 0; i < ledges.length; i++) {
              const l = ledges[i];
              if (l.y > oldY + 40 || l.y < s.y - 60) continue;
              const lx = l.floor ? l.x : ledgeX(l, t);
              if (s.x > lx - 8 && s.x < lx + l.w + 8 && oldY <= l.y + 2 && s.y >= l.y && solid(s, i)) { s.y = l.y; s.vy = 0; s.ground = true; on = i; break; }
            }
          }
          if (on >= 0) {
            const l = ledges[on];
            if (l.kind === 'slide') s.x = clamp(s.x + (ledgeX(l, t) - ledgeX(l, t - dt)), R, LW - R);
            // a new landing on a cracking ledge: one more crack, and the third one breaks it
            if (l.cracks && on !== s.on && !s.broken.has(on)) {
              const n = (s.hits.get(on) || 0) + 1;
              s.hits.set(on, n);
              if (n >= HITS) { s.broken.set(on, { gone: t + BREAK_T, back: t + BREAK_T + BACK_T }); sfx.crash(); api.sendTo(s.p.id, { t: 'vibrate', ms: 120 }); }
              else sfx.fake();
            }
            if (on !== s.on && (s.hits.get(on) || 0) < HITS - 1) s.safe = on;
            if (l.summit && !s.done) {
              s.done = true; s.doneAt = t; s.place = ++places;
              sfx.correct();
              fx.burst(s.x, s.y - 40, { n: 30, colors: ['#ffd34d', '#fff', s.p.color], speed: 380, size: 9, life: 1 });
              api.sendTo(s.p.id, { t: 'vibrate', ms: 300 });
              api.sendTo(s.p.id, { t: 'screen', screen: 'msg', text: `🏁 ¡Cumbre! ${s.place}º`, sub: 'Mira la tele 📺' });
              if (s.place === 1 && ps.length > 1) endAt = Math.min(DUR, t + AFTER_FIRST);
              if (ps.every(q => q.done)) endAt = t + 1.5;
            }
          }
          s.on = on;
          if (was && !s.ground) s.coyote = 0.1;
          s.walk += Math.abs(s.vx) * dt * 0.05;
          s.best = Math.max(s.best, -s.y);
          // fell out of the bottom of the view: back on the last safe ledge
          if (s.y > s.cam + s.viewH + 120) {
            let si = s.safe;
            while (si > 0 && !solid(s, si)) si--; // the safe ledge broke meanwhile: the next one down
            const l = ledges[si];
            s.x = clamp((l.floor ? LW / 2 : ledgeX(l, t) + l.w / 2), R, LW - R); s.y = l.y; s.vx = s.vy = 0;
            sfx.whoosh();
            api.sendTo(s.p.id, { t: 'vibrate', ms: 200 });
          }
          s.cam += (Math.min(s.y - s.viewH * 0.62, 120 - s.viewH) - s.cam) * Math.min(1, dt * 4);
        }
      },
      screenFor(pid) {
        const s = ps.find(s => s.p.id === pid);
        return s?.done ? { t: 'screen', screen: 'msg', text: `🏁 ¡Cumbre! ${s.place}º`, sub: 'Mira la tele 📺' } : null;
      },
      draw(g, w, h) {
        g.fillStyle = '#1d2b4a'; g.fillRect(0, 0, w, h);
        // one lane each up to 4 players; with more a 4×2 grid, so nobody's lane gets too thin
        const rects = splitRects(ps.length, w, h, { lanes: ps.length <= 4 });
        ps.forEach((me, i) => {
          const r = rects[i];
          const s = Math.min(r.w / (LW + 30), r.h / 760);
          me.viewH = r.h / s;
          const k = clamp(-me.cam / TOP, 0, 1);
          inPanel(g, r, () => {
            sky(g, r.w, r.h, t, k < 0.45 ? 'day' : k < 0.8 ? 'dusk' : 'night', { sunX: 0.75, sunY: 0.16 });
            mountains(g, r.w, r.h * 0.95 + (-me.cam - 600) * 0.06 * s, { mood: k < 0.45 ? 'day' : k < 0.8 ? 'dusk' : 'night', height: r.h * 0.4 });
            g.save();
            g.translate((r.w - LW * s) / 2, 0);
            g.scale(s, s);
            g.translate(0, -me.cam);
            const top = me.cam - 40, bottom = me.cam + me.viewH + 40;
            // the rock on both sides of the lane
            // the cliff edges on both sides of the lane (the landscape shows beyond)
            for (const [x0, dir] of [[0, -1], [LW, 1]]) {
              g.fillStyle = '#56607a';
              g.beginPath(); g.moveTo(x0, top);
              for (let yy = Math.floor(top / 120) * 120; yy <= bottom + 120; yy += 60) g.lineTo(x0 + dir * (26 + 14 * Math.sin(yy * 0.05)), yy);
              g.lineTo(x0, bottom + 120); g.closePath(); g.fill();
              g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            }
            ledges.forEach((l, li) => {
              if (l.y < top - 40 || l.y > bottom + 40) return;
              const lx = l.floor ? l.x : ledgeX(l, t);
              if (l.summit) {
                roundRect(g, lx, l.y, l.w, 40, 14); g.fillStyle = '#f4f8ff'; g.fill(); g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
                g.fillStyle = INK; g.fillRect(LW / 2 - 4, l.y - 150, 8, 150);
                g.fillStyle = '#e8283b'; g.beginPath(); g.moveTo(LW / 2 + 4, l.y - 150); g.lineTo(LW / 2 + 90, l.y - 125); g.lineTo(LW / 2 + 4, l.y - 100); g.closePath(); g.fill(); g.stroke();
                star(g, LW / 2, l.y - 170, 26, '#ffd34d', t);
                return;
              }
              const b = me.broken.get(li);
              const gone = b && t >= b.gone && t <= b.back;
              if (gone) { g.globalAlpha = 0.12; }
              const shake = b && t < b.gone ? Math.sin(t * 60) * 4 : 0;
              const hits = me.hits.get(li) || 0;
              const hgt = l.floor ? 300 : 24;
              roundRect(g, lx + shake, l.y, l.w, hgt, 10);
              g.fillStyle = l.floor ? '#e9f1fb' : hits >= 2 ? '#9fb6d3' : hits === 1 ? '#bccfe6' : l.kind === 'slide' ? '#a7d4ff' : l.cracks ? '#cfe0f4' : '#dcebfb';
              g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
              if (!l.floor) {
                g.fillStyle = '#fff'; roundRect(g, lx + shake + 4, l.y - 5, l.w - 8, 10, 5); g.fill();
                if (hits >= 1) { // cracks: a few after the first landing, many after the second
                  const x0 = lx + shake;
                  g.strokeStyle = 'rgba(20,30,60,.7)'; g.lineWidth = 3; g.beginPath();
                  g.moveTo(x0 + l.w * 0.3, l.y + 3); g.lineTo(x0 + l.w * 0.38, l.y + 13); g.lineTo(x0 + l.w * 0.33, l.y + 23);
                  if (hits >= 2) {
                    g.moveTo(x0 + l.w * 0.68, l.y + 2); g.lineTo(x0 + l.w * 0.6, l.y + 12); g.lineTo(x0 + l.w * 0.66, l.y + 23);
                    g.moveTo(x0 + l.w * 0.5, l.y + 4); g.lineTo(x0 + l.w * 0.46, l.y + 16); g.lineTo(x0 + l.w * 0.54, l.y + 23);
                    g.moveTo(x0 + l.w * 0.12, l.y + 6); g.lineTo(x0 + l.w * 0.2, l.y + 18);
                    g.moveTo(x0 + l.w * 0.86, l.y + 5); g.lineTo(x0 + l.w * 0.8, l.y + 19);
                  }
                  g.stroke();
                }
                if (l.kind === 'slide') { text(g, '↔', lx + l.w / 2, l.y + 13, 18, { fill: '#2b5f9e', stroke: null }); }
              }
              g.globalAlpha = 1;
            });
            // the others as see-through ghosts, so everybody can see how the race goes
            for (const o of ps) {
              if (o === me || o.y < top - 80 || o.y > bottom + 80) continue;
              drawBuddy(g, o.x, o.y, R, o.p.color, { t, seed: o.seed, style: o.p.style, img: o.p.img, alpha: 0.28, shadow: false, walk: o.ground ? o.walk : 0 });
            }
            drawBuddy(g, me.x, me.y, R, me.p.color, { t, seed: me.seed, style: me.p.style, img: me.p.img, walk: me.ground ? me.walk : 0, lookX: me.ix, mood: me.done ? 'win' : 'focus', lift: me.done ? Math.max(0, Math.sin(t * 6)) * 20 : 0 });
            fx.draw(g);
            g.restore();
            // height bar with everybody on it
            const bx = r.w - 16, by0 = 50, by1 = r.h - 20;
            g.fillStyle = 'rgba(255,255,255,.35)'; roundRect(g, bx - 4, by0, 8, by1 - by0, 4); g.fill();
            text(g, '🏁', bx - 2, by0 - 14, 14, { stroke: null });
            for (const o of ps) {
              const yy = by1 - (by1 - by0) * clamp(-o.y / TOP, 0, 1);
              g.beginPath(); g.arc(bx, yy, o === me ? 7 : 5, 0, Math.PI * 2); g.fillStyle = o.p.color; g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
            }
            if (me.done) text(g, `🏁 ${me.place}º`, r.w / 2, r.h * 0.3, Math.min(54, r.w / 4), { fill: '#ffd34d' });
          });
          panelFrame(g, r, me.p, me.done ? `${me.place}º` : `${Math.round(-me.y / 100)} m`);
        });
        scoreStrip(g, ps, '🏔️', s => (s.done ? 1e6 - s.doneAt : s.best), { text: s => (s.done ? `🏁${s.place}º` : `${Math.round(s.best / 100)}m`) });
        timer(g, w, (endAt ?? DUR) - t);
      },
    };
  },
};
