// Chiptune-style sound effects synthesised with WebAudio: no audio files to download.
// Browsers only allow sound after a click or key press on the page, so the TV shows
// a button to switch it on (any click or remote key also does).

let ac = null;
let master = null;
let noiseBuf = null;
let enabled = localStorage.getItem('pp-sound') !== 'off';
const lastPlayed = {};

export function unlockAudio() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = 0.45;
      master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
  } catch (e) {
    console.warn('audio unavailable', e);
  }
}

export const audioReady = () => !!ac && ac.state === 'running';
export const soundOn = () => enabled;
export function setSound(on) {
  enabled = on;
  localStorage.setItem('pp-sound', on ? 'on' : 'off');
}

const live = () => enabled && ac && ac.state === 'running';

// Drops a sound played again within ms, so 8 phones tapping do not turn into noise.
function limit(name, ms) {
  const now = performance.now();
  if (now - (lastPlayed[name] || 0) < ms) return false;
  lastPlayed[name] = now;
  return true;
}

function tone(f, dur, { type = 'square', vol = 0.15, to = null, at = 0 } = {}) {
  if (!live()) return;
  const t0 = ac.currentTime + at;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur, { vol = 0.2, at = 0, freq = 1200 } = {}) {
  if (!live()) return;
  const t0 = ac.currentTime + at;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.05);
}

const notes = (list, step, opts) => list.forEach((f, i) => tone(f, step * 1.6, { ...opts, at: i * step }));

export const sfx = {
  join() { notes([523, 784, 1047], 0.07, { type: 'triangle', vol: 0.18 }); },
  leave() { notes([523, 392], 0.08, { type: 'triangle', vol: 0.12 }); },
  tick() { tone(660, 0.1, { vol: 0.12 }); },
  go() { tone(784, 0.1, { vol: 0.14 }); tone(1568, 0.35, { vol: 0.14, at: 0.08 }); },
  step() { if (limit('step', 45)) tone(180 + Math.random() * 90, 0.06, { type: 'triangle', vol: 0.12, to: 110 }); },
  coin() { if (limit('coin', 40)) { tone(988, 0.06, { vol: 0.1 }); tone(1319, 0.18, { vol: 0.1, at: 0.06 }); } },
  bigCoin() { notes([784, 988, 1175, 1568], 0.06, { vol: 0.1 }); },
  hit() { if (limit('hit', 60)) { noise(0.18, { vol: 0.3, freq: 700 }); tone(220, 0.2, { type: 'sawtooth', vol: 0.1, to: 60 }); } },
  dash() { if (limit('dash', 50)) { noise(0.14, { vol: 0.12, freq: 2500 }); tone(300, 0.12, { type: 'triangle', vol: 0.08, to: 800 }); } },
  fail() { tone(330, 0.15, { type: 'sawtooth', vol: 0.09, to: 220 }); tone(247, 0.35, { type: 'sawtooth', vol: 0.09, to: 120, at: 0.14 }); },
  fake() { tone(520, 0.18, { type: 'triangle', vol: 0.12, to: 380 }); },
  finish() { notes([523, 659, 784, 1047], 0.08, { vol: 0.1 }); },
  hurry() { tone(880, 0.07, { vol: 0.09 }); },
  fanfare() {
    notes([523, 523, 523, 659, 784, 659, 784, 1047], 0.11, { vol: 0.09 });
    notes([262, 262, 262, 330, 392, 330, 392, 523], 0.11, { type: 'triangle', vol: 0.12 });
  },
  whoosh() { noise(0.35, { vol: 0.12, freq: 900 }); },
  bells() { // sleigh bells
    for (let i = 0; i < 6; i++) { noise(0.09, { vol: 0.07, freq: 7000, at: i * 0.07 }); tone(2093 + (i % 2) * 300, 0.08, { type: 'sine', vol: 0.03, at: i * 0.07 }); }
  },
  correct() { notes([659, 784, 1047, 1319], 0.07, { type: 'triangle', vol: 0.14 }); },
  wrong() { if (limit('wrong', 120)) tone(200, 0.12, { type: 'square', vol: 0.05 }); },
  vote() { if (limit('vote', 80)) tone(440, 0.08, { type: 'triangle', vol: 0.12, to: 660 }); },
  reveal() { tone(110, 0.6, { type: 'sawtooth', vol: 0.08, to: 55 }); noise(0.5, { vol: 0.08, freq: 400 }); },
  turn() { // ding-dong: next player's turn
    tone(988, 0.35, { type: 'sine', vol: 0.22 });
    tone(784, 0.6, { type: 'sine', vol: 0.22, at: 0.28 });
    tone(1976, 0.2, { type: 'sine', vol: 0.05 });
  },
  bong() { // a big clock bell
    tone(196, 1.6, { type: 'sine', vol: 0.3 });
    tone(392, 1.2, { type: 'sine', vol: 0.12 });
    tone(587, 0.8, { type: 'triangle', vol: 0.05 });
  },
  quarter(i = 0) { // the "cuartos" before midnight
    tone([659, 523, 587, 392][i % 4], 0.45, { type: 'sine', vol: 0.18 });
  },
  pad(i) { // Simon notes
    tone([330, 440, 554, 659][i % 4], 0.35, { type: 'triangle', vol: 0.2 });
  },
  throw() { if (limit('throw', 40)) noise(0.12, { vol: 0.1, freq: 3000 }); },
  splat() { if (limit('splat', 50)) { noise(0.2, { vol: 0.25, freq: 1500 }); tone(300, 0.15, { type: 'triangle', vol: 0.08, to: 120 }); } },
  buzzer() { tone(140, 0.5, { type: 'square', vol: 0.12 }); tone(147, 0.5, { type: 'square', vol: 0.12 }); },
  stack() { tone(260, 0.12, { type: 'triangle', vol: 0.2, to: 180 }); noise(0.08, { vol: 0.08, freq: 600 }); },
  crash() { noise(0.4, { vol: 0.3, freq: 500 }); tone(160, 0.4, { type: 'sawtooth', vol: 0.08, to: 50 }); },
  drum() { tone(150, 0.12, { type: 'sine', vol: 0.25, to: 50 }); },
  jingle() { // "Jingle Bells" chorus (public domain, 1857) as a victory tune
    const E = 659, G = 784, C = 523, D = 587, F = 698;
    const song = [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4],
      [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5], [E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2]];
    const beat = 0.16;
    let at = 0;
    for (const [f, b] of song) {
      tone(f, Math.max(0.1, b * beat * 0.9), { vol: 0.08, at });
      tone(f / 2, Math.max(0.1, b * beat * 0.9), { type: 'triangle', vol: 0.08, at });
      at += b * beat;
    }
    for (let i = 0; i < 8; i++) noise(0.06, { vol: 0.05, freq: 7000, at: i * beat * 2 });
  },
};
