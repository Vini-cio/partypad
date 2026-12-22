// Hockey a cuatro bandas: a polygon rink where every side is someone's goal. Slide your stick
// along your side to stop the puck. Every goal you let in costs a life; with none left, your side
// becomes a wall. Last player standing wins.
import { text, INK, shade } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { timer, elimRanking, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const CX = 800, CY = 470, RAD = 400;
const PR = 18, PADDLE = 85, LIVES = 3;
const DURATION_BASE = 120;

export default {
  id: 'hockey', minPlayers: 2,
  name: 'Hockey a cuatro bandas',
  emoji: '🏒',
  color: '#29b6f6',
  cat: 'accion',
  desc: 'Cada lado de la pista es la portería de alguien: mueve tu stick por tu lado para parar el disco. Cada gol te quita una vida. ¡El último en pie gana!',
  controls: 'stick',
  aLabel: '💥',
  hint: 'Muévete a lo largo de tu lado · 💥 golpe fuerte',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const np = api.players.length;
    const sides = Math.max(np >= 3 ? np : 4, 3);
    const verts = Array.from({ length: sides }, (_, i) => {
      const a = -Math.PI / 2 + Math.PI / sides + (i / sides) * Math.PI * 2;
      return { x: CX + Math.cos(a) * RAD, y: CY + Math.sin(a) * RAD };
    });
    const edges = verts.map((a, i) => {
      const b = verts[(i + 1) % sides];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const nl = Math.hypot(CX - mx, CY - my);
      return { a, b, len, dx, dy, nx: (CX - mx) / nl, ny: (CY - my) / nl, owner: null };
    });
    // with 1–2 players they take opposite sides and the rest are walls
    const slots = np >= 3 ? [...Array(np).keys()] : np === 2 ? [0, 2] : [0];
    const ps = api.players.map((p, i) => ({ p, edge: slots[i], u: 0.5, iu: 0, lives: LIVES, out: false, outAt: 0, hitT: 0, power: 0, cd: 0, seed: p.seed, saves: 0 }));
    for (const s of ps) edges[s.edge].owner = s;
    const pucks = [];
    const fx = new FX();
    let t = 0, ended = false, endAt = null, nextPuck = 1.2;
    const alive = () => ps.filter(s => !s.out);

    function launch() {
      const a = Math.random() * Math.PI * 2;
      pucks.push({ x: CX, y: CY, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, wait: 0.8 });
    }
    function paddlePos(s) {
      const e = edges[s.edge];
      const u = clamp(s.u, PADDLE / e.len, 1 - PADDLE / e.len);
      return { x: e.a.x + (e.b.x - e.a.x) * u + e.nx * 26, y: e.a.y + (e.b.y - e.a.y) * u + e.ny * 26, e };
    }
    function end() {
      if (ended) return;
      ended = true;
      api.finish(elimRanking(ps, s => (s.out ? `${s.outAt.toFixed(0)} s` : `❤️ ${s.lives}`), s => s.lives * 100 + s.saves));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.out) return;
        if (msg.k === 'stick') {
          // push the stick in the screen direction of your side
          const e = edges[s.edge];
          s.iu = clamp((+msg.x || 0) * e.dx + (+msg.y || 0) * e.dy, -1, 1);
        } else if (msg.k === 'a' && s.cd <= 0) { s.power = 0.3; s.cd = 1; sfx.whoosh(); }
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        edges[s.edge].owner = null;
        ps.splice(ps.indexOf(s), 1);
        if (!alive().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (t >= DURATION || (endAt !== null && t >= endAt)) return end();
        nextPuck -= dt;
        const want = t > 35 && alive().length > 2 ? 2 : 1;
        if (nextPuck <= 0 && pucks.length < want) { launch(); nextPuck = 1.5; }
        for (const s of ps) {
          s.cd -= dt; s.power -= dt; s.hitT -= dt;
          if (s.out) continue;
          s.u = clamp(s.u + s.iu * (620 / edges[s.edge].len) * dt, 0, 1);
        }
        for (let k = pucks.length - 1; k >= 0; k--) {
          const pk = pucks[k];
          if (pk.wait > 0) { pk.wait -= dt; continue; }
          pk.x += pk.vx * dt; pk.y += pk.vy * dt;
          if (Math.hypot(pk.x - CX, pk.y - CY) > RAD + 120) { pucks.splice(k, 1); nextPuck = 0.5; continue; } // escaped through a corner
          const sp = Math.hypot(pk.vx, pk.vy);
          const maxSp = 520 + t * 3;
          if (sp > maxSp) { pk.vx *= maxSp / sp; pk.vy *= maxSp / sp; }
          // paddles
          for (const s of alive()) {
            const { x, y, e } = paddlePos(s);
            const qx = pk.x - x, qy = pk.y - y;
            const along = clamp(qx * e.dx + qy * e.dy, -PADDLE, PADDLE);
            const cx = x + e.dx * along, cy = y + e.dy * along;
            const d = Math.hypot(pk.x - cx, pk.y - cy);
            if (d < PR + 12) {
              const nx = (pk.x - cx) / (d || 1), ny = (pk.y - cy) / (d || 1);
              const vn = pk.vx * nx + pk.vy * ny;
              if (vn < 0) {
                pk.vx -= 2 * vn * nx; pk.vy -= 2 * vn * ny;
                // hitting off-centre angles the shot; a power hit is faster
                const k2 = (along / PADDLE) * 260;
                pk.vx += e.dx * k2; pk.vy += e.dy * k2;
                const boost = s.power > 0 ? 1.45 : 1.05;
                pk.vx *= boost; pk.vy *= boost;
                pk.x = cx + nx * (PR + 13); pk.y = cy + ny * (PR + 13);
                s.hitT = 0.15; s.saves++;
                sfx.hit();
                fx.burst(pk.x, pk.y, { n: 6, colors: ['#fff', s.p.color], speed: 200, size: 6, life: 0.3 });
                api.sendTo(s.p.id, { t: 'vibrate', ms: 30 });
              }
            }
          }
          // sides: walls bounce, goals score
          for (const e of edges) {
            const dist = (pk.x - e.a.x) * e.nx + (pk.y - e.a.y) * e.ny;
            const along = (pk.x - e.a.x) * e.dx + (pk.y - e.a.y) * e.dy;
            if (along < -PR || along > e.len + PR) continue;
            const owner = e.owner && !e.owner.out ? e.owner : null;
            if (!owner && dist < PR) {
              const vn = pk.vx * e.nx + pk.vy * e.ny;
              if (vn < 0) { pk.vx -= 2 * vn * e.nx; pk.vy -= 2 * vn * e.ny; sfx.step(); }
              pk.x += e.nx * (PR - dist); pk.y += e.ny * (PR - dist);
            } else if (owner && dist < -PR) {
              owner.lives--;
              pucks.splice(k, 1);
              sfx.buzzer(); fx.shake(10, 0.3);
              fx.pop((e.a.x + e.b.x) / 2 + e.nx * 80, (e.a.y + e.b.y) / 2 + e.ny * 80, owner.lives > 0 ? `💔 ${owner.p.name}` : `¡${owner.p.name} fuera!`, { fill: owner.p.color, size: 30 });
              api.sendTo(owner.p.id, { t: 'vibrate', ms: 300 });
              if (owner.lives <= 0) {
                owner.out = true; owner.outAt = t;
                api.sendTo(owner.p.id, { t: 'toast', text: '🏒 ¡Sin vidas!', kind: 'no' });
                const al = alive();
                if ((al.length === 0 || (al.length === 1 && ps.length > 1)) && endAt === null) endAt = t + 1.5;
              }
              nextPuck = Math.min(nextPuck, 0.8);
              break;
            }
          }
        }
      },
      draw(g, w, h) {
        const s = Math.min(w / 1600, h / 940);
        arenaBackdrop(g, w, h, { x: (w - 1600 * s) / 2 + 300 * s, y: (h - 940 * s) / 2 + 80 * s, w: 1000 * s, h: 800 * s }, { mood: 'night', shadow: false });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate((w - 1600 * s) / 2 + ox, (h - 940 * s) / 2 + oy + 10);
        g.scale(s, s);
        // rink
        g.beginPath(); verts.forEach((v, i) => (i ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y))); g.closePath();
        g.fillStyle = '#e3f4fb'; g.fill();
        g.strokeStyle = 'rgba(41,182,246,.35)'; g.lineWidth = 5;
        g.beginPath(); g.arc(CX, CY, 90, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#e8283b'; g.beginPath(); g.arc(CX, CY, 10, 0, Math.PI * 2); g.fill();
        for (const e of edges) {
          const owner = e.owner;
          g.lineCap = 'round';
          g.strokeStyle = owner && !owner.out ? owner.p.color : '#8a8fa3';
          g.lineWidth = owner && !owner.out ? 10 : 22;
          g.beginPath(); g.moveTo(e.a.x, e.a.y); g.lineTo(e.b.x, e.b.y); g.stroke();
          g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
        }
        for (const pl of ps) {
          const e = edges[pl.edge];
          if (pl.out) continue;
          const { x, y } = paddlePos(pl);
          // the player stands just outside their side, behind the stick
          const bx = x - e.nx * 90, by = y - e.ny * 90;
          drawBuddy(g, bx, by + 30, 26, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, mood: pl.hitT > 0 ? 'win' : 'focus', lookX: e.nx, lookY: e.ny, hat: null });
          text(g, `${pl.p.name} ${'❤️'.repeat(pl.lives)}`, bx, by - 40, 18, { fill: pl.p.color });
          g.save(); g.translate(x, y); g.rotate(Math.atan2(e.dy, e.dx));
          g.fillStyle = pl.power > 0 ? '#ffd34d' : shade(pl.p.color, 0.2);
          g.beginPath(); g.roundRect ? g.roundRect(-PADDLE, -11, PADDLE * 2, 22, 11) : g.rect(-PADDLE, -11, PADDLE * 2, 22); g.fill();
          g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          g.restore();
        }
        for (const pk of pucks) {
          g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(pk.x, pk.y + 6, PR, PR * 0.5, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = pk.wait > 0 && Math.floor(t * 8) % 2 ? '#666' : INK; g.beginPath(); g.arc(pk.x, pk.y, PR, 0, Math.PI * 2); g.fill();
          g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(pk.x, pk.y, PR - 5, 0, Math.PI * 2); g.stroke();
        }
        fx.draw(g);
        g.restore();
        text(g, '🏒 Hockey a cuatro bandas', 24, 40, 22, { fill: '#fff', align: 'left' });
        timer(g, w, DURATION - t, 15);
      },
    };
  },
};
