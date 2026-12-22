// Shared flow of the quick "look at the TV, then pick the right pad on the phone" games:
// show → pick → reveal, for a fixed number of rounds. The faster right answers score more.
//
// o = { rounds, make(round) → { answer, pads, ask, show, time }, draw(g, w, h, st), update?(dt, st) }
// st = { phase: 'show'|'pick'|'reveal', t, total, round, cur, fx, ps }
import { badge, text } from './gfx.js';
import { lineup } from './scene.js';
import { FX } from './fx.js';
import { sfx } from '../audio.js';
import { timer } from './kit.js';

export function quickRounds(api, o) {
  const ps = api.players.map(p => ({ p, seed: p.seed, score: 0, hits: 0, pick: -1, ok: false, gain: 0, gone: false }));
  const fx = new FX();
  const st = { phase: 'show', t: 0, total: 0, round: 0, cur: null, fx, ps };
  let ended = false, order = 0;
  const live = () => ps.filter(s => !s.gone);

  function screenFor(pid) {
    const s = ps.find(s => s.p.id === pid);
    if (!s || !st.cur) return null;
    if (st.phase === 'pick') {
      if (s.pick < 0) return { t: 'screen', screen: 'pads', title: st.cur.ask, sub: '', pads: st.cur.pads, lock: true };
      return { t: 'screen', screen: 'msg', text: '⏳ ¡Elegido!', sub: 'Esperando al resto…' };
    }
    if (st.phase === 'reveal') {
      if (s.pick < 0) return { t: 'screen', screen: 'msg', text: '⌛ ¡Demasiado tarde!', sub: `Llevas ${s.score} pts` };
      return { t: 'screen', screen: 'msg', text: s.ok ? `✅ ¡Bien! +${s.gain}` : '❌ ¡Fallaste!', sub: `Llevas ${s.score} pts` };
    }
    return { t: 'screen', screen: 'msg', text: '👀 ¡Mira la tele!', sub: `Ronda ${st.round + 1} de ${o.rounds}`, look: true };
  }
  const pushAll = () => { for (const s of live()) api.sendTo(s.p.id, screenFor(s.p.id)); };

  function start() {
    st.cur = o.make(st.round);
    st.phase = 'show'; st.t = 0; order = 0;
    for (const s of ps) { s.pick = -1; s.ok = false; s.gain = 0; }
    pushAll();
  }
  function pick() { st.phase = 'pick'; st.t = 0; sfx.go(); pushAll(); }
  function reveal() {
    st.phase = 'reveal'; st.t = 0;
    if (live().some(s => s.ok)) sfx.correct(); else sfx.wrong();
    pushAll();
  }
  function end() {
    if (ended) return;
    ended = true;
    api.finish([...live()].sort((a, b) => b.score - a.score).map(s => ({ id: s.p.id, score: s.score, label: `${s.score} pts · ${s.hits} ✅` })));
  }

  start();

  return {
    screenFor,
    input(pid, msg) {
      const s = ps.find(s => s.p.id === pid);
      if (!s || s.gone || st.phase !== 'pick' || msg.k !== 'pad' || s.pick >= 0) return;
      const i = msg.i | 0;
      if (i < 0 || i >= st.cur.pads.length) return;
      s.pick = i;
      s.ok = i === st.cur.answer;
      if (s.ok) { s.gain = Math.max(1, 4 - order++); s.score += s.gain; s.hits++; sfx.coin(); }
      else sfx.fail();
      api.sendTo(pid, { t: 'vibrate', ms: s.ok ? 40 : 250 });
      api.sendTo(pid, screenFor(pid));
      if (live().every(s => s.pick >= 0)) reveal();
    },
    leave(pid) {
      const s = ps.find(s => s.p.id === pid);
      if (!s) return;
      s.gone = true;
      if (!live().length) return end();
      if (st.phase === 'pick' && live().every(s => s.pick >= 0)) reveal();
    },
    update(dt) {
      st.t += dt; st.total += dt;
      fx.update(dt);
      o.update?.(dt, st);
      if (st.phase === 'show' && st.t >= st.cur.show) pick();
      else if (st.phase === 'pick' && st.t >= st.cur.time) reveal();
      else if (st.phase === 'reveal' && st.t >= 2.4) {
        st.round++;
        if (st.round >= o.rounds) end(); else start();
      }
    },
    draw(g, w, h) {
      o.draw(g, w, h, st);
      const cur = st.cur;
      lineup(g, w, h, live(), st.total, s => ({
        mood: st.phase === 'reveal' ? (s.ok ? 'win' : 'sad') : st.phase === 'pick' && s.pick >= 0 ? 'focus' : 'happy',
        mark: st.phase === 'pick' && s.pick >= 0 ? ' ✋' : '',
        bubble: st.phase === 'reveal' && s.pick >= 0 ? (cur.pads[s.pick].label || cur.pads[s.pick].icon) : '',
        lift: st.phase === 'reveal' && s.ok ? Math.abs(Math.sin(st.t * 8)) * 14 : 0,
        score: s.score,
      }));
      fx.draw(g);
      badge(g, 24, 42, `${o.icon} Ronda ${st.round + 1}/${o.rounds}`, 22);
      if (st.phase === 'pick') timer(g, w, cur.time - st.t, 3);
      if (st.phase === 'reveal') {
        const firsts = live().filter(s => s.ok).sort((a, b) => b.gain - a.gain);
        if (firsts.length) text(g, `⚡ ${firsts[0].p.name} fue el más rápido`, w / 2, 42, 24, { fill: '#ffd34d', maxW: w * 0.5 });
      }
    },
  };
}
