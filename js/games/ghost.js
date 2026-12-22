// Fantasma pilla-pilla: one player is the Christmas ghost and chases the rest around a snowy garden.
// Touch someone and they become the ghost. Every second you spend as a person scores a point.
// Playing alone (or with a lot of people) a spare ghost joins the chase.
import { text, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, readStick, steer, separate, scoreStrip, timer, hurry, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900, R = 34;
const DURATION_BASE = 60;
const HUMAN = 360, GHOST = 400, DASH = 900, DASH_T = 0.2;
const DASH_CD = { human: 3.5, ghost: 2 };
const FREEZE = 1.2, IMMUNE = 2;
const TREES = [[400, 300], [1200, 300], [800, 520], [380, 700], [1220, 700]];

function ghostShape(g, x, y, r, color, t, alpha = 1) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y + Math.sin(t * 4) * 5);
  g.beginPath();
  g.moveTo(-r, 0);
  g.arc(0, -r * 0.2, r, Math.PI, 0);
  g.lineTo(r, r * 0.9);
  for (let i = 0; i < 4; i++) {
    const x0 = r - (i + 0.5) * r * 0.5;
    g.quadraticCurveTo(x0, r * (i % 2 ? 1.2 : 0.6) + Math.sin(t * 8 + i) * 4, r - (i + 1) * r * 0.5, r * 0.9);
  }
  g.closePath();
  g.fillStyle = 'rgba(245,250,255,.92)'; g.fill();
  g.lineWidth = 5; g.strokeStyle = color; g.stroke();
  g.fillStyle = INK;
  g.beginPath(); g.ellipse(-r * 0.35, -r * 0.25, r * 0.16, r * 0.24, 0, 0, Math.PI * 2); g.ellipse(r * 0.35, -r * 0.25, r * 0.16, r * 0.24, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(0, r * 0.25, r * 0.2, r * 0.14, 0, 0, Math.PI * 2); g.fill();
  g.restore();
}

export default {
  id: 'ghost',
  name: 'Fantasma pilla-pilla',
  emoji: '👻',
  color: '#9575cd',
  cat: 'accion',
  desc: 'Uno es el fantasma de las Navidades y persigue al resto. Si te toca, te conviertes tú. Cada segundo como persona es un punto.',
  controls: 'stick',
  aLabel: '💨',
  hint: 'Corre · 💨 acelerón',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const n = api.players.length;
    const ps = api.players.map((p, i) => {
      const a = (i / n) * Math.PI * 2;
      return { p, seed: p.seed, x: W / 2 + Math.cos(a) * 520, y: H / 2 + Math.sin(a) * 300, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, dash: 0, cd: 0, ghost: false, freeze: 0, immune: 0, human: 0, tagged: 0, tags: 0, gone: false };
    });
    // spare ghost driven by the TV when alone or with six or more
    const bots = [];
    const ghosts = n >= 6 ? 2 : 1;
    const pickable = [...ps].sort(() => Math.random() - 0.5);
    if (n === 1) bots.push({ bot: true, p: { name: 'Fantasma', color: '#7e57c2' }, x: W / 2, y: 120, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, dash: 0, cd: 0, ghost: true, freeze: 2, immune: 0 });
    else for (let i = 0; i < ghosts; i++) { pickable[i].ghost = true; pickable[i].freeze = 2; }
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false;
    const live = () => ps.filter(s => !s.gone);
    const all = () => [...live(), ...bots];

    function hint(s) { api.sendTo(s.p.id, { t: 'toast', text: s.ghost ? '👻 ¡Eres el fantasma! Pilla a alguien' : '🏃 ¡Eres persona! Huye', kind: s.ghost ? 'no' : 'ok' }); }
    for (const s of ps) hint(s);

    function end() {
      if (ended) return;
      ended = true;
      api.finish([...live()].sort((a, b) => b.human - a.human || b.tags - a.tags).map(s => ({ id: s.p.id, score: Math.floor(s.human), label: `${Math.floor(s.human)} s de persona · ${s.tags} 👻` })));
    }
    function tag(ghost, human) {
      sfx.hit(); fx.shake(7, 0.2);
      fx.burst(human.x, human.y - 30, { n: 18, colors: ['#ffffff', '#d1c4e9', '#b39ddb'], speed: 300, size: 9, life: 0.6 });
      if (ghost.bot) {
        // the spare ghost just steals some time and takes a rest
        human.human = Math.max(0, human.human - 3); human.tagged++;
        human.immune = IMMUNE; ghost.freeze = FREEZE * 1.3;
        fx.pop(human.x, human.y - 90, '-3 s', { fill: '#ff8a80' });
        api.sendTo(human.p.id, { t: 'vibrate', ms: 250 });
        return;
      }
      ghost.ghost = false; ghost.immune = IMMUNE; ghost.tags++;
      human.ghost = true; human.freeze = FREEZE; human.tagged++;
      fx.pop(human.x, human.y - 90, '👻', { size: 40 });
      api.sendTo(human.p.id, { t: 'vibrate', ms: 300 });
      hint(ghost); hint(human);
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0 && s.freeze <= 0) {
          s.dash = DASH_T; s.cd = s.ghost ? DASH_CD.ghost : DASH_CD.human;
          sfx.dash(); fx.dust(s.x, s.y, Math.atan2(-s.dy, -s.dx), 6);
        }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        s.gone = true;
        if (!live().length) return end();
        // keep at least one ghost and one person in play
        if (s.ghost && !bots.length && !live().some(o => o.ghost)) {
          const humans = live().filter(o => !o.ghost);
          if (humans.length > 1) { const o = humans[Math.floor(Math.random() * humans.length)]; o.ghost = true; o.freeze = FREEZE; hint(o); }
        }
        if (live().length === 1 && !bots.length) {
          live()[0].ghost = false;
          bots.push({ bot: true, p: { name: 'Fantasma', color: '#7e57c2' }, x: W / 2, y: 120, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, dash: 0, cd: 0, ghost: true, freeze: 2, immune: 0 });
        }
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0) return end();
        hurry(tick, left);
        // the spare ghost chases the closest person who is not protected
        for (const b of bots) {
          const prey = live().filter(s => !s.ghost && s.immune <= 0).sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
          if (prey) { const dx = prey.x - b.x, dy = prey.y - b.y, d = Math.hypot(dx, dy) || 1; b.ix = dx / d * 0.85; b.iy = dy / d * 0.85; b.dx = dx / d; b.dy = dy / d; if (d < 220 && b.cd <= 0 && b.freeze <= 0) { b.dash = DASH_T; b.cd = 3; } }
          else { b.ix = Math.sin(t) * 0.4; b.iy = Math.cos(t * 0.7) * 0.4; }
        }
        for (const s of all()) {
          s.cd -= dt; s.dash -= dt; s.immune -= dt;
          if (s.freeze > 0) { s.freeze -= dt; s.vx *= 0.8; s.vy *= 0.8; continue; }
          if (!s.ghost && !s.bot) s.human += dt;
          steer(s, dt, s.ghost ? GHOST : HUMAN, { dash: DASH, grip: 8 });
          s.x = clamp(s.x, R, W - R); s.y = clamp(s.y, R + 40, H - R);
          for (const [tx, ty] of TREES) {
            const dx = s.x - tx, dy = s.y - ty, d = Math.hypot(dx, dy) || 1;
            if (d < R + 52) { s.x = tx + dx / d * (R + 52); s.y = ty + dy / d * (R + 52); }
          }
        }
        separate(live().filter(s => !s.ghost), () => R);
        // tags
        for (const gh of all().filter(s => s.ghost && s.freeze <= 0)) {
          for (const h of live()) {
            if (h.ghost || h.immune > 0 || h === gh) continue;
            if (Math.hypot(h.x - gh.x, h.y - gh.y) < R * 1.8) { tag(gh, h); break; }
          }
        }
      },
      draw(g, w, h) {
        const { s: sc, ax, ay } = fitWorld(w, h, W, H, 80, 8);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * sc, h: (H) * sc }, { mood: 'night' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(sc, sc);
        // snowy garden at night
        g.fillStyle = '#dce8f5'; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(80,110,170,.12)';
        for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse((i * 397) % W, (i * 233) % H, 60, 18, 0, 0, Math.PI * 2); g.fill(); }
        g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(0, 0, W, H);
        for (const [tx, ty] of TREES) {
          g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.ellipse(tx, ty + 40, 60, 18, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#6b3f23'; g.fillRect(tx - 10, ty + 10, 20, 34);
          for (let k = 0; k < 3; k++) {
            const y0 = ty - 90 + k * 34, half = 34 + k * 14;
            g.beginPath(); g.moveTo(tx, y0); g.lineTo(tx + half, y0 + 56); g.lineTo(tx - half, y0 + 56); g.closePath();
            g.fillStyle = k % 2 ? '#1a8a4a' : '#1fa463'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.fillStyle = '#fff'; g.fillRect(tx - half * 0.7, y0 + 50, half * 1.4, 6);
          }
        }
        const list = all().sort((a, b) => a.y - b.y);
        for (const s of list) {
          const blink = s.immune > 0 && Math.floor(t * 10) % 2;
          if (s.ghost) {
            ghostShape(g, s.x, s.y - R * 1.4, R * 1.15, s.p.color, t + (s.seed || 0), s.freeze > 0 ? 0.5 : 0.95);
            if (s.freeze > 0) text(g, '💤', s.x + R, s.y - R * 3, 26, { stroke: null });
          } else {
            drawBuddy(g, s.x, s.y, R, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, walk: s.walk || 0, mood: s.immune > 0 ? 'happy' : 'focus', alpha: blink ? 0.4 : 1, lookX: s.dx * 0.6, lookY: s.dy * 0.6 });
          }
          if (s.dash > 0) fx.dust(s.x, s.y, Math.atan2(-s.dy, -s.dx), 1);
          text(g, s.p.name + (s.ghost ? ' 👻' : ''), s.x, s.y - R * 3.1, 18, { fill: s.ghost ? shade(s.p.color, 0.2) : s.p.color });
        }
        fx.draw(g);
        g.restore();
        scoreStrip(g, live(), '🏃', s => Math.floor(s.human), { dim: s => s.ghost });
        timer(g, w, DURATION - t);
      },
    };
  },
};
