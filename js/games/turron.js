// Saca el turrón: a tower of turrón bars with real physics. In turns, each player picks a bar from the
// tower with the joystick, holds ✋ to pull it out slowly and then drops it on top. Bars that carry weight
// are tight: pulling them shakes the tower. Whoever knocks the tower over loses; the rest are ranked by
// how many bars they took out.
import { text, badge, panel, roundRect, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { scaled } from './kit.js';
import { shuffle } from './words.js';
import { World, Vec2, Edge, stepper, box } from './phys.js';

const BW = 1.3, BH = 0.65;        // one bar seen end-on (the long ones are three times as wide)
const LEVELS = 16, SAFE_TOP = 2;  // the two top levels cannot be taken
const PULL = 0.42;                // pull progress per second while holding ✋
const TURN_T = 22, PLACE_T = 9, SETTLE_T = 1.8;
const TOWER = { friction: 0.75, damping: 0.4, angDamping: 1.5 }; // damping keeps a still tower still
const S = 54, GROUND = 800, CX = 800; // drawing: pixels per metre, table top, tower centre
const KINDS = [
  { name: 'jijona', c: '#c8915a', dots: '#8a5a2e' },
  { name: 'duro', c: '#f2e2bd', dots: '#c9a36b', wafer: true },
  { name: 'choco', c: '#6b3b22', dots: '#a0674a' },
  { name: 'yema', c: '#f2b544', dots: '#c9781e' },
];

export default {
  id: 'turron',
  name: 'Saca el turrón',
  emoji: '🍫',
  color: '#c8915a',
  desc: 'Una torre de turrones con física de verdad. Por turnos: elige un turrón con el joystick, mantén ✋ para sacarlo poco a poco y suéltalo arriba. Los que cargan peso están apretados y hacen temblar la torre. ¡Quien la tire pierde!',
  controls: 'stick',
  aLabel: '✋',
  hint: 'Elige con el joystick · mantén ✋ para sacar',

  create(api) {
    const ps = shuffle(api.players.map(p => ({ p, pulled: 0, gone: false, seed: p.seed })));
    const MAX_TURNS = scaled(5, 2) * ps.length;
    const world = new World({ gravity: Vec2(0, -20) });
    const ground = world.createBody();
    ground.createFixture(new Edge(Vec2(-30, 0), Vec2(30, 0)), { friction: 0.9 });
    const step = stepper(world, 60, 6, 24, 10); // tall stacks need a careful solver
    const fx = new FX();
    const blocks = []; // { body, level, col (0..2, or -1 for long bars), kind, p (pull progress), placed }
    for (let L = 0; L < LEVELS; L++) {
      const kind = KINDS[L % KINDS.length];
      if (L % 2 === 0) for (let c = 0; c < 3; c++) blocks.push({ body: box(world, (c - 1) * BW, BH * (L + 0.5), BW - 0.05, BH - 0.01, TOWER), level: L, col: c, kind, p: 0 });
      else blocks.push({ body: box(world, 0, BH * (L + 0.5), BW * 3, BH - 0.01, TOWER), level: L, col: -1, kind, p: 0 });
    }
    // let it settle before anybody looks, then remember where every bar rests
    for (let i = 0; i < 90; i++) world.step(1 / 60, 24, 10);
    const rest = b => { b.y0 = b.body.getPosition().y; };
    blocks.forEach(rest);

    let t = 0, phase = 'intro', phaseT = 1.2, turn = -1, cur = null, turns = 0, ended = false, fallBy = null, cam = 0;
    let sel = null, rep = 0, holding = false, place = null, shakeT = 0, buzzT = 0, J = 0, slots = [false, false, false];
    const live = () => ps.filter(s => !s.gone);
    const takeable = () => blocks.filter(b => !b.out && !b.placed && b.col >= 0 && b.level < LEVELS - SAFE_TOP);
    const topY = () => blocks.reduce((m, b) => (b.out ? m : Math.max(m, b.body.getPosition().y + BH / 2)), 0);

    // How much weight a bar carries: the last one left in a row carries everything; with all three in, the
    // middle one is loose. Lower rows have more tower on top.
    function load(b) {
      const row = blocks.filter(o => !o.out && o.level === b.level && o.col >= 0 && o.p < 1).map(o => o.col);
      let k;
      if (row.length >= 3) k = b.col === 1 ? 0.12 : 0.5;
      else if (row.length === 2) k = row.includes(1) ? (b.col === 1 ? 0.75 : 0.35) : 0.5;
      else k = 1;
      return k * (0.35 + 0.65 * (1 - b.level / LEVELS));
    }

    function screenFor(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return null;
      if (phase === 'fall' || ended) return { t: 'screen', screen: 'msg', text: fallBy === s ? '💥 ¡Tiraste la torre!' : '😮 ¡Se cayó la torre!', sub: 'Mira la tele 📺' };
      if (s === cur && phase === 'pick') return { t: 'screen', screen: 'stick', a: '✋', hint: 'Elige con el joystick · mantén ✋ para sacar' };
      if (s === cur && phase === 'place') return { t: 'screen', screen: 'stick', a: '⬇️', hint: 'Elige el hueco de arriba y suéltalo con ⬇️' };
      return { t: 'screen', screen: 'msg', text: cur ? `Le toca a ${cur.p.name}` : 'Preparando la torre…', sub: `Llevas ${s.pulled} turrón${s.pulled === 1 ? '' : 'es'} · mira la tele 📺` };
    }
    const pushAll = () => { for (const s of ps) if (!s.gone) api.sendTo(s.p.id, screenFor(s.p.id)); };

    function nextTurn() {
      if (ended) return;
      const al = live();
      if (!al.length || turns >= MAX_TURNS || !takeable().length || (al.length < 2 && ps.length > 1)) return end();
      let tries = 0;
      do { turn = (turn + 1) % ps.length; tries++; } while (ps[turn].gone && tries <= ps.length);
      cur = ps[turn];
      turns++;
      phase = 'pick'; phaseT = TURN_T; holding = false; place = null;
      // start on the loosest-looking bar near the middle, so a quick player is not punished
      const list = takeable();
      sel = list.find(b => b.col === 1 && b.level === 8) || list[Math.floor(list.length / 2)];
      sfx.turn();
      api.sendTo(cur.p.id, { t: 'vibrate', ms: [80, 60, 80] });
      pushAll();
    }

    function moveSel(dRow, dCol) {
      const list = takeable();
      if (!list.length) return;
      if (!sel || sel.out) sel = list[0];
      if (dRow) {
        const levels = [...new Set(list.map(b => b.level))].sort((a, b) => a - b);
        const i = levels.indexOf(sel.level) + dRow;
        if (i < 0 || i >= levels.length) return;
        const row = list.filter(b => b.level === levels[i]);
        sel = row.reduce((a, b) => (Math.abs(b.col - sel.col) < Math.abs(a.col - sel.col) ? b : a));
      } else {
        const row = list.filter(b => b.level === sel.level).sort((a, b) => a.col - b.col);
        const i = row.indexOf(sel) + dCol;
        if (i < 0 || i >= row.length) return;
        sel = row[i];
      }
      sfx.click();
    }

    function pulledOut() {
      sel.out = true;
      const at = sel.body.getPosition();
      fx.pop(CX + at.x * S, GROUND - at.y * S - 30, '¡Fuera!', { fill: '#fff', size: 34 });
      world.destroyBody(sel.body);
      cur.pulled++;
      sfx.coin();
      phase = 'place'; phaseT = PLACE_T; holding = false;
      // bars put back go into a new row on top, in one of its three places (a full row starts another)
      if (slots.every(Boolean)) slots = [false, false, false];
      place = { col: slots[1] ? (slots[0] ? 2 : 0) : 1, kind: sel.kind };
      sel = null;
      pushAll();
    }

    function dropIt() {
      if (!place) return;
      const x = (place.col - 1) * BW, y = topY() + 0.4;
      slots[place.col] = true;
      const b = { body: box(world, x, y, BW - 0.05, BH - 0.01, { friction: 0.7, angDamping: 2 }), level: 99, col: -1, kind: place.kind, p: 0, placed: true, fresh: true };
      blocks.push(b);
      place = null;
      phase = 'settle'; phaseT = SETTLE_T;
      sfx.whoosh();
      pushAll();
    }

    function collapsed() {
      for (const b of blocks) {
        if (b.out || b.placed) continue; // bars put on top may roll about: only the tower itself counts
        const pos = b.body.getPosition();
        if (pos.y < b.y0 - 0.45 || Math.abs(b.body.getAngle()) > 0.45) return true;
      }
      return false;
    }

    function topple() {
      if (phase === 'fall') return;
      phase = 'fall'; phaseT = 3.5;
      fallBy = cur;
      holding = false; place = null;
      sfx.crash(); fx.shake(18, 0.6);
      for (const b of blocks) if (!b.out) b.body.setAwake(true);
      if (cur) {
        fx.pop(CX, 200, `¡${cur.p.name} tiró la torre!`, { fill: cur.p.color, size: 46, life: 2 });
        api.sendTo(cur.p.id, { t: 'vibrate', ms: [300, 100, 300] });
      }
      pushAll();
    }

    function end() {
      if (ended) return;
      ended = true;
      const rank = live().sort((a, b) => (a === fallBy) - (b === fallBy) || b.pulled - a.pulled);
      api.finish(rank.map(s => ({ id: s.p.id, score: (s === fallBy ? 0 : 1000) + s.pulled, label: s === fallBy ? `💥 tiró la torre · ${s.pulled} 🍫` : `${s.pulled} 🍫` })));
    }

    return {
      screenFor,
      peek: () => ({ blocks, ps, phase: () => phase, cur: () => cur, sel: () => sel, load, takeable }),
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s !== cur) return;
        if (msg.k === 'stick') { s.sx = clamp(+msg.x || 0, -1, 1); s.sy = clamp(+msg.y || 0, -1, 1); }
        else if (msg.k === 'a') {
          if (phase === 'pick') holding = true;
          else if (phase === 'place') dropIt();
        } else if (msg.k === 'aUp') holding = false;
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (live().length < 2 && ps.length > 1) return end();
        if (s === cur && (phase === 'pick' || phase === 'place')) { holding = false; if (phase === 'place') dropIt(); else { phase = 'settle'; phaseT = 0.5; } }
      },
      update(dt) {
        if (ended) return;
        t += dt;
        fx.update(dt);
        phaseT -= dt;
        J = 0;
        if (phase === 'pick' && cur) {
          const s = cur;
          rep -= dt;
          if (rep <= 0 && !holding) {
            if (Math.abs(s.sy || 0) > 0.55) { moveSel(s.sy < 0 ? 1 : -1, 0); rep = 0.22; }
            else if (Math.abs(s.sx || 0) > 0.55) { moveSel(0, s.sx > 0 ? 1 : -1); rep = 0.22; }
          }
          if (Math.abs(s.sx || 0) < 0.3 && Math.abs(s.sy || 0) < 0.3) rep = 0;
          const hurry = phaseT <= 0;
          if (hurry && !holding) { holding = true; fx.pop(CX, 230, '¡Se acabó el tiempo!', { fill: '#ffd34d', size: 30 }); }
          if (holding && sel) {
            sel.p = Math.min(1, sel.p + PULL * (hurry ? 1.8 : 1) * dt);
            J = load(sel) * (hurry ? 1.6 : 1);
          }
        }
        // the pulled bar drags on its neighbours: the tighter it is, the harder the tower shakes
        step(dt, h => {
          if (!J || !sel) return;
          shakeT -= h;
          if (shakeT > 0) return;
          shakeT = 0.09;
          const pos = sel.body.getPosition();
          for (const b of blocks) {
            if (b.out || b === sel || Math.abs(b.level - sel.level) !== 1) continue;
            const m = b.body.getMass();
            const k = (Math.random() < 0.5 ? -1 : 1) * J * m * (b.level > sel.level ? 0.55 : 0.25) * (0.6 + Math.random() * 0.8);
            b.body.applyLinearImpulse(Vec2(k, 0), Vec2(pos.x, b.body.getPosition().y), true);
          }
          sel.body.setAwake(true);
        });
        if (holding && sel && J) {
          buzzT -= dt;
          if (buzzT <= 0) { buzzT = 0.3; api.sendTo(cur.p.id, { t: 'vibrate', ms: Math.round(15 + 70 * Math.min(1, J)) }); if (J > 0.45) sfx.tick(); }
        }
        if (sel && sel.p >= 1 && phase === 'pick') pulledOut();
        if (phase === 'place' && place && cur) {
          rep -= dt;
          if (Math.abs(cur.sx || 0) < 0.3) rep = 0;
          else if (rep <= 0) {
            const d = cur.sx > 0 ? 1 : -1;
            for (let c = place.col + d; c >= 0 && c <= 2; c += d) if (!slots[c]) { place.col = c; sfx.click(); break; }
            rep = 0.25;
          }
          if (phaseT <= 0) dropIt();
        }
        if (phase !== 'fall' && phase !== 'intro' && collapsed()) topple();
        if (phase === 'settle' && phaseT <= 0) {
          // a bar dropped off the side does not count as knocking the tower down, it just goes
          for (const b of blocks) if (b.fresh) {
            b.fresh = false;
            if (b.body.getPosition().y < 0.6 && Math.abs(b.body.getPosition().x) > BW * 1.6) { b.out = true; world.destroyBody(b.body); fx.pop(CX, 260, '¡Se cayó al suelo!', { fill: '#fff', size: 26 }); }
            else rest(b);
          }
          nextTurn();
        }
        if (phase === 'intro' && phaseT <= 0) nextTurn();
        if (phase === 'fall' && phaseT <= 0) end();
        const want = Math.max(0, (topY() + 2.2) * S - (GROUND - 90));
        cam += (want - cam) * Math.min(1, dt * 3);
      },
      draw(g, w, h) {
        const sc = Math.min(w / 1600, h / 900);
        // a warm living room
        const wall = g.createLinearGradient(0, 0, 0, h);
        wall.addColorStop(0, '#6a2f3f'); wall.addColorStop(1, '#3a1a26');
        g.fillStyle = wall; g.fillRect(0, 0, w, h);
        g.save();
        g.translate((w - 1600 * sc) / 2, (h - 900 * sc) / 2);
        g.scale(sc, sc);
        g.fillStyle = 'rgba(255,255,255,.05)';
        for (let x = 0; x < 1600; x += 80) g.fillRect(x, 0, 36, 900);
        // window with snow
        panel(g, 1180, 120, 300, 260, 18, '#1b2a55', 6);
        g.fillStyle = '#26407a'; g.fillRect(1194, 134, 272, 232);
        g.fillStyle = '#fff';
        for (let i = 0; i < 40; i++) { const x = 1194 + ((i * 97 + t * 20 * (1 + (i % 3))) % 272), y = 134 + ((i * 53 + t * 40 * (1 + (i % 2))) % 232); g.beginPath(); g.arc(x, y, 2 + (i % 3), 0, Math.PI * 2); g.fill(); }
        g.lineWidth = 8; g.strokeStyle = '#f2e2bd'; g.beginPath(); g.moveTo(1330, 128); g.lineTo(1330, 372); g.moveTo(1188, 250); g.lineTo(1472, 250); g.stroke();
        // garland
        g.lineWidth = 10; g.strokeStyle = '#1f7a4d'; g.beginPath(); g.moveTo(0, 60); for (let x = 0; x <= 1600; x += 200) g.quadraticCurveTo(x + 100, 110, x + 200, 60); g.stroke();
        for (let x = 100; x < 1600; x += 200) { g.fillStyle = ['#e8283b', '#ffd34d', '#3fa7ff'][(x / 200) % 3 | 0]; g.beginPath(); g.arc(x, 88, 11, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke(); }
        g.save();
        g.translate(0, cam);
        // table
        g.fillStyle = '#8b5a2b'; g.fillRect(380, GROUND, 840, 26); g.lineWidth = 5; g.strokeStyle = INK; g.strokeRect(380, GROUND, 840, 26);
        g.fillStyle = '#6d4322'; g.fillRect(430, GROUND + 26, 30, 300); g.fillRect(1140, GROUND + 26, 30, 300); g.strokeRect(430, GROUND + 26, 30, 300); g.strokeRect(1140, GROUND + 26, 30, 300);
        g.fillStyle = '#e8283b'; g.fillRect(380, GROUND + 4, 840, 8);
        const toPx = (x, y) => [CX + x * S, GROUND - y * S];
        const drawBar = (x, y, a, bw, kind, o = {}) => {
          const [px, py] = toPx(x, y);
          g.save();
          g.translate(px + (o.dx || 0), py + (o.dy || 0));
          g.rotate(-a);
          g.scale(o.k || 1, o.k || 1);
          const W2 = bw * S, H2 = BH * S;
          roundRect(g, -W2 / 2, -H2 / 2, W2, H2, 6);
          g.fillStyle = kind.c; g.fill();
          if (kind.wafer) { g.fillStyle = '#fffaf0'; g.fillRect(-W2 / 2 + 2, -H2 / 2 + 1, W2 - 4, 5); g.fillRect(-W2 / 2 + 2, H2 / 2 - 6, W2 - 4, 5); }
          // almonds / speckles, fixed per bar so they do not flicker
          g.fillStyle = kind.dots;
          const n = Math.round(bw * 4);
          for (let i = 0; i < n; i++) { const fx2 = ((i * 0.618 + (o.seed || 0)) % 1) - 0.5, fy2 = ((i * 0.381 + (o.seed || 0) * 2) % 1) - 0.5; g.beginPath(); g.ellipse(fx2 * (W2 - 16), fy2 * (H2 - 14), kind.wafer ? 6 : 3.5, kind.wafer ? 3.5 : 3, i, 0, Math.PI * 2); g.fill(); }
          g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-W2 / 2 + 5, -H2 / 2 + 3, W2 - 10, 4);
          roundRect(g, -W2 / 2, -H2 / 2, W2, H2, 6);
          g.lineWidth = o.glow ? 6 : 3.5; g.strokeStyle = o.glow || INK; g.stroke();
          g.restore();
        };
        blocks.forEach((b, i) => {
          if (b.out) return;
          const pos = b.body.getPosition();
          const bw = b.col >= 0 || b.placed ? BW : BW * 3;
          const isSel = b === sel && phase === 'pick';
          // a bar being pulled comes towards us: a bit bigger, lower, and shaking if it is tight
          const k = 1 + b.p * 0.22;
          const sh = isSel && holding ? (Math.random() - 0.5) * 10 * load(b) : 0;
          drawBar(pos.x, pos.y, b.body.getAngle(), bw, b.kind, { k, dx: sh + b.p * 10, dy: b.p * 14, seed: i * 0.137, glow: isSel ? cur.p.color : null });
        });
        if (sel && phase === 'pick' && cur) {
          const [px, py] = toPx(sel.body.getPosition().x, sel.body.getPosition().y);
          const bob = Math.sin(t * 6) * 6;
          // the player's hand points at the chosen bar from the side
          const side = sel.col === 0 ? -1 : 1;
          drawBuddy(g, px + side * (BW * S * 1.9 + 30), py + 30 + bob * 0.3, 26, cur.p.color, { t, seed: cur.seed, style: cur.p.style, img: cur.p.img, mood: holding ? 'focus' : 'happy', lookX: -side, shadow: false });
          text(g, side < 0 ? '▶' : '◀', px + side * (BW * S * 0.5 + 30 + bob), py, 30, { fill: cur.p.color });
          if (sel.p > 0.04) {
            const L = load(sel);
            const tag = L < 0.25 ? ['🟢 suelto', '#2ecc71'] : L < 0.5 ? ['🟡 algo duro', '#ffd34d'] : ['🔴 ¡apretado!', '#ff5a5f'];
            badge(g, px, py - BH * S - 18, tag[0], 20, { fill: tag[1] });
          }
        }
        if (place && cur) {
          const y = topY() + 0.4 + 0.25 + Math.sin(t * 5) * 0.05;
          const [px, py] = toPx((place.col - 1) * BW, y);
          // the free places of the top row
          for (let c = 0; c < 3; c++) if (!slots[c]) { const [sx2, sy2] = toPx((c - 1) * BW, topY()); g.strokeStyle = c === place.col ? cur.p.color : 'rgba(255,255,255,.45)'; g.lineWidth = 4; g.setLineDash([10, 8]); roundRect(g, sx2 - BW * S / 2 + 3, sy2 - BH * S, BW * S - 6, BH * S - 2, 6); g.stroke(); g.setLineDash([]); }
          g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3; g.setLineDash([8, 8]);
          g.beginPath(); g.moveTo(px, py + 20); g.lineTo(px, GROUND - topY() * S); g.stroke(); g.setLineDash([]);
          drawBar((place.col - 1) * BW, y, 0, BW, place.kind, { glow: cur.p.color });
          drawBuddy(g, px, py - BH * S / 2, 24, cur.p.color, { t, seed: cur.seed, style: cur.p.style, img: cur.p.img, mood: 'focus', shadow: false });
        }
        fx.draw(g);
        g.restore();
        // players
        const list = ps.filter(s => !s.gone);
        list.forEach((s, i) => {
          const x = 24, y = 110 + i * 54;
          panel(g, x, y, 250, 46, 14, s === cur ? '#fff1c7' : '#fff', 4);
          drawBuddy(g, x + 26, y + 42, 16, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, mood: s === fallBy ? 'sad' : 'happy', shadow: false, hat: null });
          text(g, `${s.p.name}${s === fallBy ? ' 💥' : ''}`, x + 54, y + 23, 20, { fill: INK, stroke: null, align: 'left', maxW: 130 });
          text(g, `${s.pulled} 🍫`, x + 216, y + 23, 20, { fill: INK, stroke: null });
        });
        if (cur && (phase === 'pick' || phase === 'place')) {
          text(g, phase === 'pick' ? '¡Te toca!' : '¡Ponlo arriba!', 1330, 440, 40, { fill: '#fff' });
          text(g, cur.p.name, 1330, 492, 46, { fill: cur.p.color, maxW: 300 });
          text(g, phase === 'pick' ? 'Joystick: elegir · mantén ✋: sacar' : 'Joystick: hueco · ⬇️: soltar', 1330, 540, 22, { fill: '#ffe7c2', maxW: 330 });
        }
        g.restore();
        badge(g, 24, 42, `🍫 Saca el turrón · turno ${Math.min(turns, MAX_TURNS)}/${MAX_TURNS}`, 22);
        if (cur && (phase === 'pick' || phase === 'place')) {
          const left = Math.max(0, phaseT);
          badge(g, w - 24, 42, `⏱ ${Math.ceil(left)}`, 24, { align: 'right', fill: left < 4 ? '#ff5a5f' : '#ffd34d' });
        }
      },
    };
  },
};
