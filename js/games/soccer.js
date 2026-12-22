// Fútbol en la nieve: two teams on a snowy pitch. Run into the ball to dribble, press A to kick
// it where you are facing. The team with more goals when time runs out wins.
import { text, roundRect, INK, shade } from './gfx.js';
import { drawBuddy, drawDizzy } from './buddy.js';
import { FX } from './fx.js';
import { clamp } from '../net.js';
import { sfx } from '../audio.js';
import { fitWorld, timer, hurry, readStick, steer, separate, makeTeams, teamRanking, TEAMS, scaled } from './kit.js';
import { arenaBackdrop } from './art.js';

const W = 1600, H = 900, R = 30, BR = 18;
const GOAL = 260, SPEED = 380, KICK = 1150, KICK_CD = 0.45;
const DURATION_BASE = 90;

export default {
  id: 'soccer', minPlayers: 2,
  name: 'Fútbol en la nieve',
  emoji: '⚽',
  color: '#43a047',
  cat: 'accion',
  desc: 'Dos equipos: corre hacia el balón para llevarlo y chuta con 🦶 hacia donde miras. ¡Gana el equipo con más goles!',
  controls: 'stick',
  aLabel: '🦶',
  hint: 'Muévete · 🦶 chuta',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = makeTeams(api.players.map(p => ({ p, x: 0, y: 0, vx: 0, vy: 0, ix: 0, iy: 0, dx: 1, dy: 0, cd: 0, kickT: 0, goals: 0, seed: p.seed, team: 0 })));
    const ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0, last: null };
    const score = [0, 0];
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, ended = false, pause = 0, scorer = null, scoredBy = null;

    function kickoff() {
      ball.x = W / 2; ball.y = H / 2; ball.vx = ball.vy = 0; ball.last = null;
      for (const tm of [0, 1]) {
        const mine = ps.filter(s => s.team === tm);
        mine.forEach((s, i) => {
          s.x = tm === 0 ? W * 0.3 - (i % 2) * 160 : W * 0.7 + (i % 2) * 160;
          s.y = H / 2 + (i - (mine.length - 1) / 2) * 150;
          s.vx = s.vy = 0; s.dx = tm === 0 ? 1 : -1; s.dy = 0;
        });
      }
    }
    kickoff();
    function end() {
      if (ended) return;
      ended = true;
      api.finish(teamRanking(ps, score, s => s.goals, s => `${TEAMS[s.team].icon} ${score[s.team]}-${score[1 - s.team]}${s.goals ? ` · ⚽${s.goals}` : ''}`));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s) return;
        if (msg.k === 'stick') readStick(s, msg);
        else if (msg.k === 'a' && s.cd <= 0 && pause <= 0) {
          s.cd = KICK_CD; s.kickT = 0.2;
          const d = Math.hypot(ball.x - s.x, ball.y - s.y);
          if (d < R + BR + 34) {
            ball.vx = s.dx * KICK + s.vx * 0.3; ball.vy = s.dy * KICK + s.vy * 0.3;
            ball.last = s;
            sfx.hit();
            fx.burst(ball.x, ball.y, { n: 8, colors: ['#fff'], speed: 220, size: 7, life: 0.4 });
            api.sendTo(pid, { t: 'vibrate', ms: 40 });
          } else sfx.whoosh();
        }
      },
      leave(pid) {
        const i = ps.findIndex(s => s.p.id === pid);
        if (i >= 0) ps.splice(i, 1);
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        const left = DURATION - t;
        if (left <= 0 && pause <= 0) return end();
        hurry(tick, left);
        if (pause > 0) { pause -= dt; if (pause <= 0) kickoff(); return; }
        for (const s of ps) {
          s.cd -= dt; s.kickT -= dt;
          steer(s, dt, SPEED);
          s.x = clamp(s.x, R, W - R); s.y = clamp(s.y, R * 1.5, H - 6);
          // dribble: the ball is pushed by whoever runs into it
          const fy = s.y; // feet level, same as the ball
          const bx = ball.x - s.x, by = ball.y - fy, d = Math.hypot(bx, by) || 0.01;
          if (d < R + BR) {
            const nx = bx / d, ny = by / d;
            ball.x = s.x + nx * (R + BR); ball.y = fy + ny * (R + BR);
            // the ball mostly follows the way you run, a bit the side you touched it
            const ps2 = Math.hypot(s.vx, s.vy);
            let dx = nx, dy = ny;
            if (ps2 > 60) { dx = nx * 0.25 + (s.vx / ps2) * 0.75; dy = ny * 0.25 + (s.vy / ps2) * 0.75; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }
            const sp = Math.max(260, ps2 * 1.25);
            ball.vx = dx * sp; ball.vy = dy * sp;
            ball.last = s;
          }
        }
        separate(ps, () => R);
        ball.x += ball.vx * dt; ball.y += ball.vy * dt;
        const fr = Math.max(0, 1 - dt * 1.1);
        ball.vx *= fr; ball.vy *= fr;
        ball.spin += Math.hypot(ball.vx, ball.vy) * dt / BR;
        const inMouth = Math.abs(ball.y - H / 2) < GOAL / 2;
        if (ball.y < BR) { ball.y = BR; ball.vy = Math.abs(ball.vy) * 0.8; }
        if (ball.y > H - BR) { ball.y = H - BR; ball.vy = -Math.abs(ball.vy) * 0.8; }
        if (!inMouth) {
          if (ball.x < BR) { ball.x = BR; ball.vx = Math.abs(ball.vx) * 0.8; sfx.step(); }
          if (ball.x > W - BR) { ball.x = W - BR; ball.vx = -Math.abs(ball.vx) * 0.8; sfx.step(); }
        } else if (ball.x < -BR || ball.x > W + BR) {
          // team 0 attacks the right goal, team 1 the left one
          const tm = ball.x > W ? 0 : 1;
          score[tm]++;
          scorer = tm;
          scoredBy = ball.last && ball.last.team === tm ? ball.last : null;
          if (scoredBy) scoredBy.goals++;
          pause = 2.4;
          sfx.fanfare();
          fx.confetti(W, 80);
          fx.shake(10, 0.3);
          for (const s of ps) api.sendTo(s.p.id, { t: 'vibrate', ms: s.team === tm ? 150 : 40 });
        }
      },
      draw(g, w, h) {
        const { s, ax, ay } = fitWorld(w, h, W, H, 84, 24);
        arenaBackdrop(g, w, h, { x: ax, y: ay, w: (W) * s, h: (H) * s }, { mood: 'day' });
        const [ox, oy] = fx.offset();
        g.save();
        g.translate(ax + ox, ay + oy);
        g.scale(s, s);
        // pitch with snow stripes
        roundRect(g, -20, -20, W + 40, H + 40, 24); g.fillStyle = '#f2f8f2'; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke();
        for (let i = 0; i < 8; i++) if (i % 2) { g.fillStyle = '#e4efe4'; g.fillRect(i * W / 8, 0, W / 8, H); }
        g.strokeStyle = '#9ccc9c'; g.lineWidth = 6;
        g.strokeRect(0, 0, W, H);
        g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
        g.beginPath(); g.arc(W / 2, H / 2, 110, 0, Math.PI * 2); g.stroke();
        g.strokeRect(0, H / 2 - 200, 170, 400); g.strokeRect(W - 170, H / 2 - 200, 170, 400);
        // goals
        for (const [gx, tm] of [[0, 0], [W, 1]]) {
          const dir = gx ? 1 : -1;
          g.fillStyle = 'rgba(255,255,255,.9)';
          g.fillRect(gx + (dir > 0 ? 0 : -50), H / 2 - GOAL / 2, 50, GOAL);
          g.strokeStyle = shade(TEAMS[tm].color, -0.1); g.lineWidth = 8;
          g.strokeRect(gx + (dir > 0 ? 0 : -50), H / 2 - GOAL / 2, 50, GOAL);
          g.strokeStyle = 'rgba(0,0,0,.15)'; g.lineWidth = 2;
          for (let k = 10; k < GOAL; k += 20) { g.beginPath(); g.moveTo(gx + (dir > 0 ? 0 : -50), H / 2 - GOAL / 2 + k); g.lineTo(gx + (dir > 0 ? 50 : 0), H / 2 - GOAL / 2 + k); g.stroke(); }
        }
        const things = [...ps.map(p => ({ y: p.y, p })), { y: ball.y + BR, ball: true }].sort((a, b) => a.y - b.y);
        for (const it of things) {
          if (it.ball) {
            g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(ball.x, ball.y + BR * 0.9, BR, BR * 0.35, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = '#fff'; g.beginPath(); g.arc(ball.x, ball.y, BR, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
            g.fillStyle = INK;
            for (let k = 0; k < 3; k++) { const a = ball.spin + k * 2.1; g.beginPath(); g.arc(ball.x + Math.cos(a) * BR * 0.5, ball.y + Math.sin(a) * BR * 0.5, 4, 0, Math.PI * 2); g.fill(); }
            continue;
          }
          const pl = it.p;
          g.fillStyle = TEAMS[pl.team].color; g.globalAlpha = 0.35;
          g.beginPath(); g.ellipse(pl.x, pl.y, R * 1.1, R * 0.4, 0, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
          drawBuddy(g, pl.x, pl.y, R, pl.p.color, { t, seed: pl.seed, style: pl.p.style, img: pl.p.img, walk: pl.walk, lookX: pl.dx, lookY: pl.dy, mood: pause > 0 ? (scorer === pl.team ? 'win' : 'sad') : pl.kickT > 0 ? 'focus' : 'happy', hat: null });
          text(g, `${TEAMS[pl.team].icon} ${pl.p.name}`, pl.x, pl.y + 22, 18, { fill: pl.p.color });
        }
        fx.draw(g);
        g.restore();
        // scoreboard
        roundRect(g, w / 2 - 150, 14, 300, 58, 20); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
        text(g, `${score[0]}`, w / 2 - 70, 44, 38, { fill: TEAMS[0].color });
        text(g, '–', w / 2, 44, 30, { fill: INK, stroke: null });
        text(g, `${score[1]}`, w / 2 + 70, 44, 38, { fill: TEAMS[1].color });
        if (pause > 0) text(g, scoredBy ? `¡GOL de ${scoredBy.p.name}!` : `¡GOL de los ${TEAMS[scorer].name}!`, w / 2, h / 2, 64, { fill: TEAMS[scorer].color });
        timer(g, w, DURATION - t, 15);
      },
    };
  },
};
