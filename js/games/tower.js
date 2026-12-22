// Torre de regalos: one shared tower. In turns, each player drops the swinging present with a tap.
// The part that hangs over falls off; miss completely and you are out. Last one standing wins.
import { text, badge, panel, INK, shade } from './gfx.js';
import { sky, mountains, pine, snowGround } from './art.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { shuffle } from './words.js';

const BOX_H = 46;
const START_W = 260;
const TURN_TIME = 8;
const MAX_DROPS = 60;
const COLORS = ['#e8283b', '#1fa463', '#3fa7ff', '#ffcc00', '#b46bff', '#ff8c42'];

export default {
  id: 'tower',
  name: 'Torre de regalos',
  emoji: '🗼',
  color: '#b46bff',
  cat: 'accion',
  desc: 'Por turnos, toca para soltar el regalo sobre la torre. Lo que sobresale se cae. ¡Si fallas, quedas fuera!',
  controls: 'custom',

  create(api) {
    const ps = shuffle(api.players.map(p => ({ p, score: 0, out: false, outAt: 0, seed: p.seed, gone: false })));
    const stack = [{ x: 0, w: START_W, c: '#7a4b2a', by: null }];
    const falling = [];
    const fx = new FX();
    let turn = -1, cur = null, box = null, t = 0, total = 0, drops = 0, cam = 0, ended = false, wait = 0, outCount = 0, W = 1280;
    const alive = () => ps.filter(s => !s.out && !s.gone);
    const top = () => stack[stack.length - 1];

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (s.out) return { t: 'screen', screen: 'msg', text: '💥 ¡Fuera!', sub: `Pusiste ${s.score} regalo${s.score === 1 ? '' : 's'}` };
      if (s === cur && box && !box.dropped) return { t: 'screen', screen: 'tap', label: '🎁 ¡SOLTAR!' };
      return { t: 'screen', screen: 'msg', text: cur ? `Le toca a ${cur.p.name}` : 'Preparando…', sub: 'Mira la tele 📺' };
    }
    const pushAll = () => { for (const s of ps) if (!s.gone) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function nextTurn() {
      const al = alive();
      if (al.length === 0 || (al.length === 1 && ps.filter(s => !s.gone).length > 1) || drops >= MAX_DROPS) return end();
      let tries = 0;
      do { turn = (turn + 1) % ps.length; tries++; } while ((ps[turn].out || ps[turn].gone) && tries <= ps.length);
      cur = ps[turn];
      const speed = 260 + drops * 9;
      box = { x: -420, dir: 1, w: top().w, speed, dropped: false, y: 0, vy: 0, c: COLORS[drops % COLORS.length] };
      t = 0;
      sfx.turn();
      api.sendTo(cur.p.id, { t: 'vibrate', ms: [80, 60, 80] });
      pushAll();
    }
    function drop() {
      if (!box || box.dropped) return;
      box.dropped = true;
      box.y = 0;
      box.vy = 0;
      sfx.whoosh();
      pushAll();
    }
    function land() {
      const tp = top();
      const l = Math.max(box.x - box.w / 2, tp.x - tp.w / 2);
      const r = Math.min(box.x + box.w / 2, tp.x + tp.w / 2);
      const over = r - l;
      drops++;
      if (over <= 4) {
        // miss: the box falls and the player is out
        falling.push({ x: box.x, y: stack.length * BOX_H, w: box.w, c: box.c, vy: 0, vx: box.x > tp.x ? 120 : -120, rot: 0 });
        cur.out = true;
        cur.outAt = ++outCount;
        sfx.crash();
        fx.shake(14, 0.4);
        api.sendTo(cur.p.id, { t: 'vibrate', ms: 400 });
      } else {
        let nx = (l + r) / 2, nw = over;
        const perfect = Math.abs(box.x - tp.x) < 7;
        if (perfect) { nx = tp.x; nw = Math.min(START_W, tp.w + 12); sfx.bigCoin(); fx.pop(W / 2, 200, '¡PERFECTO!', { fill: '#ffd34d', size: 46 }); }
        else sfx.stack();
        // cut-off piece
        if (!perfect && box.w - over > 2) {
          const cutLeft = box.x < tp.x;
          const cw = box.w - over;
          const cx = cutLeft ? l - cw / 2 : r + cw / 2;
          falling.push({ x: cx, y: stack.length * BOX_H, w: cw, c: box.c, vy: 0, vx: cutLeft ? -80 : 80, rot: 0 });
        }
        stack.push({ x: nx, w: nw, c: box.c, by: cur });
        cur.score++;
        api.sendTo(cur.p.id, { t: 'vibrate', ms: 40 });
      }
      box = null;
      wait = 0.7;
    }
    function end() {
      if (ended) return;
      ended = true;
      // winner: whoever survived, then by drops, then by who fell later
      const rank = [...ps.filter(s => !s.gone)].sort((a, b) => (a.out - b.out) || (b.score - a.score) || (b.outAt - a.outAt));
      api.finish(rank.map(s => ({ id: s.p.id, score: (s.out ? 0 : 1000) + s.score * 10 + s.outAt, label: `${s.score} 🎁${s.out ? '' : ' 👑'}` })));
    }

    return {
      screenFor,
      input(pid, msg) {
        if (msg.k === 'tap' && cur && cur.p.id === pid) drop();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (alive().length <= 1) return end();
        if (s === cur) { box = null; wait = 0.3; }
      },
      update(dt) {
        t += dt; total += dt;
        fx.update(dt);
        for (const f of falling) { f.vy += 1400 * dt; f.y -= f.vy * dt; f.x += f.vx * dt; f.rot += f.vx * 0.004 * dt * 10; }
        while (falling.length && falling[0].y < -2000) falling.shift();
        const want = Math.max(0, stack.length * BOX_H - 330);
        cam += (want - cam) * Math.min(1, dt * 4);
        if (turn === -1) { if (t > 0.5) nextTurn(); return; }
        if (wait > 0) { wait -= dt; if (wait <= 0) nextTurn(); return; }
        if (!box) return;
        if (!box.dropped) {
          box.x += box.dir * box.speed * dt;
          if (box.x > 420) { box.x = 420; box.dir = -1; }
          if (box.x < -420) { box.x = -420; box.dir = 1; }
          if (t >= TURN_TIME) drop();
        } else {
          box.vy += 2600 * dt;
          box.y += box.vy * dt;
          if (box.y >= 140) land();
        }
      },
      draw(g, w, h) {
        W = w;
        sky(g, w, h, total, 'night', { sunX: 0.85, sunY: 0.18 });
        // the mountains sink slower than the tower grows (parallax)
        mountains(g, w, h - 60 + cam * 0.3, { mood: 'night', height: h * 0.32 });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(w / 2 + ox, h - 90 + cam + oy);
        // ground
        for (const [x, sz] of [[-w * 0.42, 120], [-w * 0.3, 80], [w * 0.32, 100], [w * 0.44, 140]]) pine(g, x, 6, sz, { dark: true });
        g.save(); g.translate(-w, 0); snowGround(g, w * 2, 0, 400, total, { bump: 4 }); g.restore();
        // warm light from a little house next to the tower
        g.fillStyle = '#7a4b2a'; g.fillRect(w * 0.18, -70, 90, 70); g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(w * 0.18, -70, 90, 70);
        g.fillStyle = '#c0392b'; g.beginPath(); g.moveTo(w * 0.18 - 14, -68); g.lineTo(w * 0.18 + 45, -112); g.lineTo(w * 0.18 + 104, -68); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(w * 0.18 + 10, -82); g.lineTo(w * 0.18 + 45, -108); g.lineTo(w * 0.18 + 80, -82); g.lineTo(w * 0.18 + 45, -98); g.closePath(); g.fill();
        g.fillStyle = `rgba(255,210,110,${0.85 + 0.15 * Math.sin(total * 3)})`; g.fillRect(w * 0.18 + 18, -50, 24, 22); g.strokeRect(w * 0.18 + 18, -50, 24, 22);
        const drawBox = (x, y, bw, c, rot = 0) => {
          g.save();
          g.translate(x, -y - BOX_H / 2);
          g.rotate(rot);
          panel(g, -bw / 2, -BOX_H / 2, bw, BOX_H - 4, 8, c, 4);
          g.fillStyle = '#ffd34d';
          g.fillRect(-5, -BOX_H / 2 + 2, 10, BOX_H - 8);
          g.restore();
        };
        stack.forEach((b, i) => {
          if (i === 0) { g.fillStyle = '#7a4b2a'; g.fillRect(-b.w / 2 - 20, -BOX_H, b.w + 40, BOX_H); g.lineWidth = 4; g.strokeStyle = INK; g.strokeRect(-b.w / 2 - 20, -BOX_H, b.w + 40, BOX_H); return; }
          drawBox(b.x, i * BOX_H, b.w, b.c);
        });
        for (const f of falling) drawBox(f.x, f.y, f.w, f.c, f.rot);
        if (box) {
          const by = stack.length * BOX_H + 140 - box.y;
          if (!box.dropped) {
            g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3; g.setLineDash([8, 8]);
            g.beginPath(); g.moveTo(box.x, -by - BOX_H); g.lineTo(box.x, -(stack.length * BOX_H)); g.stroke();
            g.setLineDash([]);
          }
          drawBox(box.x, by, box.w, box.c);
          // the current player rides the crane
          if (cur && !box.dropped) drawBuddy(g, box.x, -by - BOX_H, 26, cur.p.color, { t: total, seed: cur.seed, style: cur.p.style, img: cur.p.img, mood: 'focus', shadow: false });
        }
        fx.draw(g);
        g.restore();
        // players panel
        const list = ps.filter(s => !s.gone);
        list.forEach((s, i) => {
          const x = 24, y = 90 + i * 52;
          g.globalAlpha = s.out ? 0.45 : 1;
          panel(g, x, y, 220, 44, 14, s === cur ? '#fff1c7' : '#fff', 4);
          drawBuddy(g, x + 26, y + 40, 16, s.p.color, { t: total, seed: s.seed, style: s.p.style, img: s.p.img, mood: s.out ? 'sad' : 'happy', shadow: false, hat: null });
          text(g, `${s.p.name}${s.out ? ' 💥' : ''}`, x + 54, y + 22, 20, { fill: INK, stroke: null, align: 'left', maxW: 120 });
          text(g, `${s.score}`, x + 200, y + 22, 22, { fill: INK, stroke: null });
          g.globalAlpha = 1;
        });
        badge(g, 24, 42, `🗼 Torre de regalos · ${stack.length - 1} regalos`, 22);
        if (cur && box && !box.dropped) {
          text(g, `¡Te toca, ${cur.p.name}!`, w / 2, 100, 40, { fill: cur.p.color });
          const left = TURN_TIME - t;
          badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 3 ? '#ff5a5f' : '#ffd34d' });
        }
      },
    };
  },
};
