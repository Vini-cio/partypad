// Tira y afloja: two teams pull a rope by tapping as fast as they can. Bring the red ribbon to your
// side to win. Each team's pull is averaged per player, so uneven teams stay fair. Alone, you pull
// against a team of elves.
import { text, badge, INK } from './gfx.js';
import { drawBuddy } from './buddy.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { winterScene, drawSnowman } from './art.js';
import { TEAMS, makeTeams, teamRanking, timer, hurry, scaled } from './kit.js';

const DURATION_BASE = 30, STEP = 0.024, START = 2.5;

export default {
  id: 'tug',
  name: 'Tira y afloja',
  emoji: '🪢',
  color: '#8d6e63',
  cat: 'fiesta',
  desc: 'Dos equipos tiran de la cuerda: ¡toca sin parar! Gana el equipo que lleve la cinta roja a su lado. Si juegas solo, tiras contra los duendes.',
  controls: 'tap',
  tapLabel: '💪 ¡TIRA!',

  create(api) {
    const DURATION = scaled(DURATION_BASE, 10);
    const ps = api.players.map(p => ({ p, seed: p.seed, team: 0, taps: 0, gone: false, pullT: 0 }));
    const solo = ps.length === 1;
    if (!solo) makeTeams(ps);
    const teamName = k => (solo && k === 1 ? 'Duendes' : TEAMS[k].name);
    const fx = new FX();
    const tick = { last: 99 };
    let t = 0, pos = 0, ended = false, winner = null, botAcc = 0, endAt = null;
    const live = () => ps.filter(s => !s.gone);
    const size = k => Math.max(1, live().filter(s => s.team === k).length);
    for (const s of ps) api.sendTo(s.p.id, { t: 'toast', text: solo ? '💪 ¡Tú contra los duendes!' : `${TEAMS[s.team].icon} Estás en los ${TEAMS[s.team].name}`, kind: 'ok' });

    function finish(k) {
      if (winner !== null) return;
      winner = k;
      sfx.finish(); fx.confetti(1600, 120);
      endAt = t + 2.2;
    }
    function end() {
      if (ended) return;
      ended = true;
      const score = [winner === 0 ? 1 : 0, winner === 1 ? 1 : 0];
      if (winner === null) { score[0] = pos < 0 ? 1 : 0; score[1] = pos > 0 ? 1 : 0; }
      api.finish(teamRanking(live(), score, s => s.taps, s => `${score[s.team] ? '🏆 ' : ''}${solo ? '' : TEAMS[s.team].icon + ' '}${s.taps} tirones`));
    }

    return {
      input(pid, msg) {
        const s = ps.find(s => s.p.id === pid);
        if (!s || s.gone || msg.k !== 'tap' || t < START || winner !== null) return;
        s.taps++; s.pullT = 0.12;
        pos += (s.team === 0 ? -1 : 1) * STEP / size(s.team);
        if (s.taps % 6 === 0) sfx.step();
      },
      leave(pid) {
        const s = ps.find(s => s.p.id === pid);
        if (s) s.gone = true;
        if (!live().length) end();
      },
      update(dt) {
        t += dt;
        fx.update(dt);
        if (endAt !== null) { if (t >= endAt) end(); return; }
        if (t < START) return;
        const left = DURATION + START - t;
        hurry(tick, left);
        if (solo) {
          // the elves pull steadily, a little harder as time goes by
          botAcc += dt * (5.6 + (t - START) * 0.1);
          while (botAcc >= 1) { botAcc--; pos += STEP; }
        }
        for (const s of ps) s.pullT -= dt;
        if (pos <= -1) finish(0);
        else if (pos >= 1) finish(1);
        else if (left <= 0) finish(pos < 0 ? 0 : pos > 0 ? 1 : null);
        if (left <= 0 && winner === null) { endAt = t + 1; }
      },
      draw(g, w, h) {
        const floor = h * 0.74;
        winterScene(g, w, h, t, { mood: 'day', groundY: floor - 20 });
        const cx = w / 2, span = w * 0.3;
        const ribbon = cx + pos * span;
        // the two zones and the middle line in the snow
        g.fillStyle = 'rgba(232,40,59,.18)'; g.fillRect(cx - span - 30, floor - 10, 60, 60);
        g.fillStyle = 'rgba(63,167,255,.2)'; g.fillRect(cx + span - 30, floor - 10, 60, 60);
        g.strokeStyle = INK; g.lineWidth = 4; g.setLineDash([12, 10]);
        g.beginPath(); g.moveTo(cx, floor - 20); g.lineTo(cx, floor + 60); g.stroke(); g.setLineDash([]);
        // rope
        const ry = floor - 40;
        g.strokeStyle = INK; g.lineWidth = 14; g.beginPath(); g.moveTo(40, ry); g.lineTo(w - 40, ry); g.stroke();
        g.strokeStyle = '#c8a26b'; g.lineWidth = 8; g.stroke();
        g.strokeStyle = 'rgba(120,80,30,.6)'; g.lineWidth = 2;
        for (let x = 50; x < w - 40; x += 18) { g.beginPath(); g.moveTo(x, ry - 4); g.lineTo(x + 8, ry + 4); g.stroke(); }
        g.fillStyle = '#e8283b'; g.beginPath(); g.moveTo(ribbon, ry); g.lineTo(ribbon - 14, ry + 40); g.lineTo(ribbon + 14, ry + 40); g.closePath(); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
        // teams along the rope, leaning back
        for (const k of [0, 1]) {
          const team = live().filter(s => s.team === k);
          const dir = k === 0 ? -1 : 1;
          team.forEach((s, i) => {
            const x = ribbon + dir * (120 + i * 78);
            const lean = -dir * (0.25 + (s.pullT > 0 ? 0.15 : 0));
            drawBuddy(g, x, floor, 34, s.p.color, { t, seed: s.seed, style: s.p.style, img: s.p.img, tilt: lean, mood: winner === null ? 'focus' : winner === k ? 'win' : 'sad', lookX: -dir });
            text(g, s.p.name, x, floor + 34, 18, { fill: s.p.color });
          });
          if (solo && k === 1) for (let i = 0; i < 3; i++) {
            const x = ribbon + 120 + i * 78;
            text(g, '🧝', x, floor - 34 + Math.sin(t * 14 + i) * 3, 56, { stroke: null });
          }
        }
        // a snowman referee
        drawSnowman(g, w - 70, h - 8, Math.min(0.42, h / 1700), { t, side: -1 });
        badge(g, 24, 42, `${TEAMS[0].icon} ${teamName(0)}`, 22, { fill: TEAMS[0].color, color: '#fff', stroke: INK });
        badge(g, w - 24, 92, `${solo ? '🧝' : TEAMS[1].icon} ${teamName(1)}`, 22, { fill: TEAMS[1].color, color: '#fff', stroke: INK, align: 'right' });
        if (t < START) text(g, String(Math.ceil(START - t)), cx, h * 0.3, 90, { fill: '#fff' });
        else if (winner === null) timer(g, w, DURATION + START - t, 8);
        if (winner !== null) text(g, `¡Ganan los ${teamName(winner)}!`, cx, h * 0.28, 56, { fill: winner === 0 ? TEAMS[0].color : TEAMS[1].color });
        fx.draw(g);
      },
    };
  },
};
