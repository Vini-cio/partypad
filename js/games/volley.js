// Voleibol caliente: two teams and a burning ball. Move and jump: the ball bounces off you towards
// the net. If it lands on your side, the other team scores. It gets hotter (faster) with every hit.
import { text, roundRect, INK } from './gfx.js';
import { sky, mountains, snowGround } from './art.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { timer, makeTeams, teamRanking, TEAMS, scaled } from './kit.js';

const W = 1600, GROUND = 800, NET_X = 800, NET_TOP = 560;
const R = 32, BR = 26, RUN = 460, JUMP = -980, GRAV = 2400, BGRAV = 900;
const TARGET = 7, DURATION_BASE = 100;

export default {
  id: 'volley', minPlayers: 2,
  name: 'Voleibol caliente',
  emoji: '🔥',
  color: '#ff5722',
  cat: 'accion',
  desc: 'Dos equipos y una pelota en llamas: muévete y salta con ⤴️ para devolverla. Si cae en tu campo, punto para el otro equipo. ¡Gana quien llegue a 7!',
  controls: 'stick',
  aLabel: '⤴️',
  hint: 'Izquierda/derecha · ⤴️ salta',
  snow: false,

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = makeTeams(api.players.map(p => ({ p, x: 0, y: GROUND, vx: 0, vy: 0, ix: 0, ground: true, touches: 0, hitT: 0, seed: p.seed, team: 0 })));
    const score = [0, 0];
    const ball = { x: 400, y: 300, vx: 0, vy: 0, heat: 0, last: null, wait: 1 };
    const fx = new FX();
    let t = 0, ended = false, pause = 0, lastPoint = null, endAt = null;
    const teamSize = tm => ps.filter(s => s.team === tm).length;

    function place() {
      for (const tm of [0, 1]) {
        const mine = ps.filter(s => s.team === tm);
        mine.forEach((s, i) => { s.x = tm === 0 ? 150 + (i + 0.5) * (600 / mine.length) : NET_X + 50 + (i + 0.5) * (600 / mine.length); s.y = GROUND; s.vx = s.vy = 0; });
      }
    }
    function serve(side) {
      ball.x = side === 0 ? 400 : 1200; ball.y = 320; ball.vx = 0; ball.vy = -100; ball.heat = 0; ball.last = null; ball.wait = 1.2;
    }
    place();
    serve(Math.random() < 0.5 ? 0 : 1);
    function end() {
      if (ended) return;
      ended = true;
      api.finish(teamRanking(ps, score, s => s.touches, s => `${TEAMS[s.team].icon} ${score[s.team]}-${score[1 - s.team]}`));
    }
    function point(tm) {
      score[tm]++;
      lastPoint = tm;
      pause = 1.8;
      sfx.correct();
      fx.shake(8, 0.25);
      for (const s of ps) api.sendTo(s.p.id, { t: 'vibrate', ms: s.team === tm ? 100 : 40 });
      if (score[tm] >= TARGET && endAt === null) endAt = t + 2;
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') s.ix = clamp(+msg.x || 0, -1, 1);
        else if (msg.k === 'a' && s.ground) { s.vy = JUMP; s.ground = false; sfx.step(); }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (t >= DURATION || (endAt !== null && t >= endAt)) return end();
        for (const s of ps) {
          s.hitT -= dt;
          s.vx += (s.ix * RUN - s.vx) * Math.min(1, dt * 12);
          s.vy += GRAV * dt;
          s.x += s.vx * dt; s.y += s.vy * dt;
          if (s.y >= GROUND) { s.y = GROUND; s.vy = 0; s.ground = true; }
          s.x = s.team === 0 ? clamp(s.x, R, NET_X - R - 8) : clamp(s.x, NET_X + R + 8, W - R);
        }
        if (pause > 0) {
          pause -= dt;
          if (pause <= 0) { place(); serve(1 - lastPoint); }
          return;
        }
        if (ball.wait > 0) { ball.wait -= dt; return; }
        const speedK = 1 + ball.heat * 0.07;
        ball.vy += BGRAV * speedK * speedK * dt;
        ball.x += ball.vx * dt * speedK; ball.y += ball.vy * dt * speedK;
        if (ball.x < BR) { ball.x = BR; ball.vx = Math.abs(ball.vx); }
        if (ball.x > W - BR) { ball.x = W - BR; ball.vx = -Math.abs(ball.vx); }
        // net
        if (ball.y > NET_TOP - BR && Math.abs(ball.x - NET_X) < BR + 8) {
          if (ball.y < NET_TOP) { ball.vy = -Math.abs(ball.vy) * 0.7; }
          else { ball.vx = (ball.x < NET_X ? -1 : 1) * Math.abs(ball.vx) * 0.6; ball.x = NET_X + (ball.x < NET_X ? -1 : 1) * (BR + 8); }
          sfx.step();
        }
        // players
        for (const s of ps) {
          const cx = s.x, cy = s.y - R * 1.1;
          const d = Math.hypot(ball.x - cx, ball.y - cy);
          if (d < R + BR && s.hitT <= 0) {
            const toNet = s.team === 0 ? 1 : -1;
            const off = (ball.x - cx) / (R + BR);
            ball.vx = toNet * (300 + Math.random() * 160) + off * 220 + s.vx * 0.3;
            ball.vy = s.ground ? -880 : -700;
            ball.heat = Math.min(12, ball.heat + 1);
            ball.last = s;
            s.touches++; s.hitT = 0.25;
            sfx.hit();
            fx.burst(ball.x, ball.y, { n: 10, colors: ['#ffd34d', '#ff8c42', '#ff3d00'], speed: 260, size: 8, life: 0.45 });
            api.sendTo(s.p.id, { t: 'vibrate', ms: 40 });
          }
        }
        if (ball.y >= GROUND - BR) {
          const side = ball.x < NET_X ? 0 : 1;
          fx.burst(ball.x, GROUND, { n: 24, colors: ['#ff3d00', '#ffd34d', '#555'], speed: 380, size: 10, life: 0.7 });
          sfx.crash();
          if (teamSize(1 - side) === 0) {
            // practice: nobody on the other side, the ball just comes back
            ball.y = GROUND - BR; ball.vy = -900; ball.vx = side === 0 ? 300 : -300;
          } else if (teamSize(side) === 0) {
            ball.y = GROUND - BR; ball.vy = -900; ball.vx = side === 0 ? 300 : -300;
          } else point(1 - side);
        }
      },
      draw(g, w, h) {
        const s = Math.min(w / W, h / 900);
        sky(g, w, h, t, 'dusk', { sunX: 0.5, sunY: 0.32 });
        mountains(g, w, (h - 900 * s) / 2 + GROUND * s, { mood: 'dusk', height: h * 0.3 });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate((w - W * s) / 2 + ox, (h - 900 * s) / 2 + oy);
        g.scale(s, s);
        g.save(); g.translate(-200, 0); snowGround(g, W + 400, GROUND, 200, t, { bump: 0 }); g.restore();
        // a torch at each end of the court
        for (const x of [40, W - 40]) {
          g.fillStyle = '#6b3f23'; g.fillRect(x - 6, GROUND - 150, 12, 150); g.lineWidth = 3; g.strokeStyle = INK; g.strokeRect(x - 6, GROUND - 150, 12, 150);
          g.fillStyle = '#4a2c18'; g.fillRect(x - 14, GROUND - 160, 28, 14); g.strokeRect(x - 14, GROUND - 160, 28, 14);
          for (let k = 0; k < 3; k++) {
            const f = Math.sin(t * 12 + k * 2 + x) * 4;
            g.fillStyle = ['#ff5a1f', '#ff9a1f', '#ffe066'][k];
            g.beginPath(); g.moveTo(x - 14 + k * 4, GROUND - 160); g.quadraticCurveTo(x + f, GROUND - 210 + k * 14, x + 14 - k * 4, GROUND - 160); g.fill();
          }
        }
        // court halves
        g.fillStyle = 'rgba(232,40,59,.12)'; g.fillRect(0, GROUND, NET_X, 80);
        g.fillStyle = 'rgba(63,167,255,.15)'; g.fillRect(NET_X, GROUND, NET_X, 80);
        // net
        g.fillStyle = '#ccc'; g.fillRect(NET_X - 5, NET_TOP, 10, GROUND - NET_TOP);
        g.strokeStyle = 'rgba(29,29,43,.5)'; g.lineWidth = 2;
        for (let y = NET_TOP + 10; y < NET_TOP + 120; y += 16) { g.beginPath(); g.moveTo(NET_X - 6, y); g.lineTo(NET_X + 6, y); g.stroke(); }
        roundRect(g, NET_X - 9, NET_TOP - 8, 18, 16, 6); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
        for (const pl of ps) {
          drawBuddy(g, pl.x, pl.y, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, lookX: ball.x - pl.x, lookY: -1, mood: pause > 0 ? (lastPoint === pl.team ? 'win' : 'sad') : pl.hitT > 0 ? 'win' : 'focus', walk: pl.ground && Math.abs(pl.vx) > 40 ? t * 12 : 0, hat: null });
          text(g, `${TEAMS[pl.team].icon} ${pl.p.name}`, pl.x, GROUND + 30, 18, { fill: pl.p.color });
        }
        // ball with flames that grow with the heat
        if (pause <= 0 || Math.floor(t * 6) % 2) {
          const heat = ball.heat / 12;
          for (let k = 0; k < 6; k++) {
            g.fillStyle = `rgba(255,${120 + k * 20},0,${0.25 + heat * 0.4})`;
            g.beginPath(); g.arc(ball.x - ball.vx * 0.01 * k, ball.y - ball.vy * 0.01 * k, BR * (1 + heat * 0.6) - k * 3, 0, Math.PI * 2); g.fill();
          }
          g.fillStyle = heat > 0.6 ? '#fff3b0' : '#ffd34d'; g.beginPath(); g.arc(ball.x, ball.y, BR, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
          if (ball.wait > 0) text(g, String(Math.ceil(ball.wait)), ball.x, ball.y - 60, 40, { fill: '#fff' });
        }
        fx.draw(g);
        g.restore();
        roundRect(g, w / 2 - 150, 14, 300, 58, 20); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
        text(g, `${score[0]}`, w / 2 - 70, 44, 38, { fill: TEAMS[0].color });
        text(g, `a ${TARGET}`, w / 2, 44, 20, { fill: INK, stroke: null });
        text(g, `${score[1]}`, w / 2 + 70, 44, 38, { fill: TEAMS[1].color });
        if (pause > 0 && lastPoint !== null) text(g, `¡Punto para los ${TEAMS[lastPoint].name}!`, w / 2, h * 0.3, 54, { fill: TEAMS[lastPoint].color });
        timer(g, w, DURATION - t, 15);
      },
    };
  },
};
