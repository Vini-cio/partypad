// The TV: opens a room, shows the QR, keeps the players and runs the games.
// Phones only send inputs; all game state lives here.
import { PREFIX, MAX_PLAYERS, COLORS, randomCode, send } from './net.js';
import { unlockAudio, audioReady, soundOn, setSound, sfx } from './audio.js';
import { drawBuddy } from './games/buddy.js';
import { Snow } from './games/fx.js';
import { XMAS } from './theme.js';
import { text, panel, ease, clamp01, fit, seedOf, INK } from './games/gfx.js';
import { createResults } from './results.js';
import tapRace from './games/tapRace.js';
import reflex from './games/reflex.js';
import stars from './games/stars.js';
import gifts from './games/gifts.js';
import drawGuess from './games/drawGuess.js';
import impostor from './games/impostor.js';

const GAMES = [drawGuess, impostor, gifts, tapRace, reflex, stars];
const COUNTDOWN = 3;
const RESULTS_TIMEOUT = 30000;
const GRACE = 15000; // a phone that drops (reload, wifi blip) keeps its place this long

const $ = s => document.querySelector(s);
const players = new Map(); // pid → { pid, name, color, style, seed, conn, score, joinedAt, gone }
let peer = null;
let code = '';
let mode = 'lobby'; // lobby | game | results
let current = null; // { def, inst, phase, t, goT, ids, ended, results, scene }
let resultsTimer = null;
const snow = new Snow(70, 0.75); // over the games at Christmas
const lobbySnow = new Snow(110, 0.9);

// ---------------------------------------------------------------- room

function openRoom(tries = 0) {
  code = (tries === 0 && sessionStorage.getItem('pp-code')) || randomCode();
  peer = new Peer(PREFIX + code, { debug: 1 });
  peer.on('open', () => {
    sessionStorage.setItem('pp-code', code);
    showRoom();
  });
  peer.on('connection', handleConnection);
  peer.on('disconnected', () => {
    setStatus('Reconectando con el servidor…', true);
    if (!peer.destroyed) peer.reconnect();
  });
  peer.on('error', err => {
    console.warn('peer error', err.type, err);
    if (err.type === 'unavailable-id' && tries < 6) {
      peer.destroy();
      openRoom(tries + 1);
    } else if (err.type !== 'peer-unavailable') {
      setStatus(`Error de conexión (${err.type}). Recarga la página.`, true);
    }
  });
}

function playUrl() {
  return new URL(`play.html?c=${code}`, location.href).href;
}

function showRoom() {
  const url = playUrl();
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('#qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 1, scalable: true });
  $('#code').innerHTML = [...code].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('');
  $('#url').textContent = url.replace(/^https?:\/\//, '').replace(/\?.*$/, '');

  if (location.protocol === 'file:') {
    setStatus('Ábrelo desde un servidor web (GitHub Pages o python3 -m http.server) para que entren los móviles.', true);
  } else if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    setStatus('En localhost los móviles no llegan: abre la tele con la IP de tu ordenador.', true);
  } else {
    setStatus('');
  }
  renderLobby();
}

function setStatus(msg, warn = false) {
  const el = $('#status');
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
  el.classList.toggle('warn', warn);
}

// ---------------------------------------------------------------- players

function handleConnection(conn) {
  let pid = null;
  conn.on('data', msg => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'join') {
      pid = join(conn, msg);
      return;
    }
    const p = pid && players.get(pid);
    if (p && p.conn === conn) onMessage(p, msg);
  });
  conn.on('close', () => {
    if (pid && players.get(pid)?.conn === conn) leave(pid);
  });
  conn.on('error', e => console.warn('conn error', e));
}

function join(conn, msg) {
  const pid = String(msg.pid || '').slice(0, 64) || Math.random().toString(36).slice(2);
  const name = String(msg.name || '').trim().slice(0, 14) || 'Jugador';
  let p = players.get(pid);
  if (p) {
    // Same phone coming back (reload, lost wifi): keep its colour and score.
    clearTimeout(p.gone);
    p.gone = null;
    if (p.conn && p.conn !== conn) try { p.conn.close(); } catch {}
    p.conn = conn;
    p.name = name;
    setPhoto(p, msg.photo);
  } else {
    if (players.size >= MAX_PLAYERS) {
      send(conn, { t: 'full' });
      setTimeout(() => conn.close(), 500);
      return null;
    }
    const used = new Set([...players.values()].map(p => p.color));
    const color = COLORS.find(c => !used.has(c)) || COLORS[0];
    p = { pid, name, color, style: COLORS.indexOf(color), seed: seedOf(pid), conn, score: 0, joinedAt: Date.now() };
    setPhoto(p, msg.photo);
    players.set(pid, p);
    sfx.join();
  }
  send(conn, { t: 'welcome', name: p.name, color: p.color, style: p.style, seed: p.seed, code });
  renderLobby();
  if (mode === 'game') send(conn, screenFor(p));
  else pushScreens();
  return pid;
}

// The photo comes from the phone as a small JPEG data URL; it lives only in memory here.
function setPhoto(p, data) {
  if (typeof data !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data) || data.length > 90000) {
    if (data === null || data === '') { p.photo = null; p.img = null; }
    return;
  }
  if (p.photo === data) return;
  p.photo = data;
  const img = new Image();
  img.src = data;
  p.img = img;
}

// The connection dropped: keep the player for a while in case the phone comes back.
function leave(pid) {
  const p = players.get(pid);
  if (!p) return;
  p.conn = null;
  clearTimeout(p.gone);
  p.gone = setTimeout(() => remove(pid), GRACE);
  renderLobby();
  if (mode !== 'game') pushScreens();
}

function remove(pid) {
  players.delete(pid);
  sfx.leave();
  if (current) {
    current.ids.delete(pid);
    current.inst.leave?.(pid);
    if (mode === 'game' && current.ids.size === 0) toLobby();
  }
  renderLobby();
  if (mode !== 'game') pushScreens();
}

function leader() {
  let best = null;
  for (const p of players.values()) if (p.conn && (!best || p.joinedAt < best.joinedAt)) best = p;
  return best;
}

function onMessage(p, msg) {
  const isLeader = leader() === p;
  if (msg.t === 'start' && isLeader && mode !== 'game') startGame(msg.game);
  else if (msg.t === 'menu' && isLeader && mode === 'results') toLobby();
  else if (msg.t === 'in' && mode === 'game' && current.phase === 'play' && current.ids.has(p.pid)) {
    current.inst.input(p.pid, msg);
  }
}

const online = () => [...players.values()].filter(p => p.conn);
const gameList = () => GAMES.map(g => ({ id: g.id, name: g.name, emoji: g.emoji, color: g.color, min: g.minPlayers || 1 }));

// What each phone should be showing right now.
function screenFor(p) {
  const lead = leader();
  if (mode === 'lobby') {
    return { t: 'screen', screen: 'lobby', leader: lead === p, leaderName: lead?.name || '', games: gameList() };
  }
  if (mode === 'game') {
    if (!current.ids.has(p.pid)) return { t: 'screen', screen: 'msg', text: 'Partida en curso', sub: 'Entrarás en la siguiente 🙌' };
    if (current.phase === 'countdown') return { t: 'screen', screen: 'msg', text: '¡Prepárate!', sub: `${current.def.emoji} ${current.def.name}`, look: true };
    const custom = current.inst.screenFor?.(p.pid);
    if (custom) return custom;
    const d = current.def;
    return { t: 'screen', screen: d.controls, label: d.tapLabel, a: d.aLabel, hint: d.hint };
  }
  // results
  const r = current?.results?.find(r => r.id === p.pid);
  return {
    t: 'screen', screen: 'results', leader: lead === p, leaderName: lead?.name || '',
    rank: r ? r.rank : null, of: current?.results?.length || 0, label: r ? r.label : '', pts: r ? r.pts : 0,
    again: current?.def.id,
  };
}

function pushScreens() {
  for (const p of players.values()) send(p.conn, screenFor(p));
}

// ---------------------------------------------------------------- games

function startGame(id) {
  const def = GAMES.find(g => g.id === id);
  const on = online();
  if (!def || on.length === 0) return;
  if (on.length < (def.minPlayers || 1)) {
    const lead = leader();
    send(lead?.conn, { t: 'toast', text: `${def.name}: hacen falta ${def.minPlayers} jugadores`, kind: 'no' });
    return;
  }
  clearTimeout(resultsTimer);
  const list = on.map(p => ({ id: p.pid, name: p.name, color: p.color, style: p.style, seed: p.seed, img: p.img }));
  current = { def, phase: 'countdown', t: COUNTDOWN, goT: 0, ids: new Set(list.map(p => p.id)), ended: false };
  current.inst = def.create({
    players: list,
    sendTo: (pid, msg) => send(players.get(pid)?.conn, msg),
    finish: ranking => finishGame(ranking),
  });
  mode = 'game';
  show('stage');
  resize();
  pushScreens();
  sfx.tick();
}

function finishGame(ranking) {
  if (!current || current.ended) return;
  current.ended = true;
  const present = ranking.filter(r => players.has(r.id));
  const n = present.length;
  // Points: a game may give its own (r.pts); otherwise 1st gets n, 2nd n-1…
  // Equal r.score (if the game reports one) means a tie: same points and place.
  current.results = [];
  present.forEach((r, i) => {
    const prev = current.results[i - 1];
    const tie = prev && Number.isFinite(r.score) && r.score === prev.score;
    current.results.push({ ...r, pts: Number.isFinite(r.pts) ? r.pts : tie ? prev.pts : n - i });
  });
  current.results.forEach((r, i, all) => {
    r.rank = i > 0 && all[i - 1].pts === r.pts ? all[i - 1].rank : i + 1;
    players.get(r.id).score += r.pts;
  });
  current.scene = createResults({ def: current.def, results: current.results, players });
  mode = 'results';
  $('#backBtn').classList.remove('hidden');
  pushScreens();
  if (XMAS) sfx.jingle(); else sfx.fanfare();
  resultsTimer = setTimeout(toLobby, RESULTS_TIMEOUT);
}

function toLobby() {
  clearTimeout(resultsTimer);
  mode = 'lobby';
  current = null;
  $('#backBtn').classList.add('hidden');
  show('lobby');
  renderLobby();
  pushScreens();
}

// ---------------------------------------------------------------- lobby (DOM)

function show(id) {
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('hidden', el.id !== id);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function renderLobby() {
  const lead = leader();
  const sorted = [...players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  const now = Date.now();
  $('#count').textContent = `${players.size}/${MAX_PLAYERS}`;
  let html = sorted.map(p => `
    <li class="slot ${p.conn ? '' : 'offline'} ${now - p.joinedAt < 800 ? 'new' : ''}" style="--c:${p.color}">
      <canvas class="buddy" width="160" height="150" data-pid="${esc(p.pid)}"></canvas>
      <span class="name">${esc(p.name)}</span>
      <span class="score">${p === lead ? '👑 ' : ''}${p.score} pts</span>
    </li>`).join('');
  for (let i = sorted.length; i < MAX_PLAYERS; i++) html += `<li class="slot empty"><span class="q">?</span><span class="name">Libre</span></li>`;
  $('#players').innerHTML = html;
  const nOn = online().length;
  const ctl = { stick: '🕹️ Joystick', tap: '👆 Botón', custom: '📱 En el móvil' };
  $('#games').innerHTML = GAMES.map(g => `
    <button class="game" data-id="${g.id}" style="--c:${g.color}" ${nOn >= (g.minPlayers || 1) ? '' : 'disabled'}>
      <span class="band"><span class="emoji">${g.emoji}</span></span>
      <span class="gbody">
        <span class="gname">${esc(g.name)}</span>
        <span class="gdesc">${esc(g.desc)}</span>
        <span class="gctl">${ctl[g.controls] || ''}${g.minPlayers > 1 ? ` · mín. ${g.minPlayers}` : ''}</span>
      </span>
    </button>`).join('');
  $('#hint').innerHTML = lead
    ? `<b style="color:${lead.color}">${esc(lead.name)}</b> 👑 elige el juego desde su móvil`
    : '¡Escanea el QR para unirte! El primero en entrar elige el juego 👑';
}

function drawLobbyBuddies(time) {
  const lead = leader();
  for (const c of document.querySelectorAll('canvas.buddy')) {
    const p = players.get(c.dataset.pid);
    if (!p) continue;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const hop = Math.max(0, Math.sin(time * 3 + p.seed)) ** 6;
    drawBuddy(g, 80, 138, 46, p.color, {
      t: time, seed: p.seed, style: p.style, img: p.img, lift: hop * 22, sq: 1 + Math.sin(time * 4 + p.seed) * 0.03 - hop * 0.04,
      mood: p.conn ? (hop > 0.5 ? 'win' : 'happy') : 'sad', alpha: p.conn ? 1 : 0.45, crown: p === lead,
      lookX: Math.sin(time * 0.7 + p.seed), lookY: 0.2,
    });
  }
}

const snowCanvas = $('#snowfx');
function drawLobbySnow(dt) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = innerWidth, h = innerHeight;
  if (snowCanvas.width !== Math.round(w * dpr)) { snowCanvas.width = Math.round(w * dpr); snowCanvas.height = Math.round(h * dpr); }
  const sg = snowCanvas.getContext('2d');
  sg.setTransform(dpr, 0, 0, dpr, 0, 0);
  sg.clearRect(0, 0, w, h);
  lobbySnow.update(dt);
  lobbySnow.draw(sg, w, h);
}

function updateSoundBtn() {
  const b = $('#snd');
  if (!audioReady()) b.textContent = '🔇 Activar sonido';
  else b.textContent = soundOn() ? '🔊 Sonido' : '🔇 Silencio';
  b.classList.toggle('attention', !audioReady() && soundOn());
}

// ---------------------------------------------------------------- canvas loop

const canvas = $('#canvas');
const g = canvas.getContext('2d');
let cw = 0, ch = 0;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cw = canvas.clientWidth || innerWidth;
  ch = canvas.clientHeight || innerHeight;
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawCountdown(c) {
  const e = COUNTDOWN - c.t; // seconds since the countdown started
  g.fillStyle = 'rgba(25,20,45,.5)';
  g.fillRect(0, 0, cw, ch);

  // intro card
  const k = ease.outBack(clamp01(e / 0.45));
  const w = Math.min(cw * 0.86, 900), h = 160;
  g.save();
  g.translate(cw / 2, ch * 0.24);
  g.scale(k, k);
  panel(g, -w / 2, -h / 2, w, h, 32, '#fff', 8);
  g.fillStyle = c.def.color;
  g.beginPath();
  g.arc(-w / 2 + 90, 0, 58, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.stroke();
  text(g, c.def.emoji, -w / 2 + 90, 4, 60, { stroke: null });
  text(g, c.def.name, -w / 2 + 170, -30, 46, { fill: c.def.color, align: 'left', maxW: w - 200 });
  const ds = fit(g, c.def.desc, w - 200, 24, 600);
  text(g, c.def.desc, -w / 2 + 170, 28, ds, { fill: '#5d5d75', stroke: null, align: 'left', weight: 600 });
  g.restore();

  // 3, 2, 1
  const n = Math.max(1, Math.ceil(c.t));
  const local = n - c.t; // 0 → 1 within each number
  const s = ease.outBack(clamp01(local * 3)) * (1 - clamp01((local - 0.8) * 5) * 0.4);
  g.save();
  g.translate(cw / 2, ch * 0.64);
  g.rotate(Math.sin(local * 12) * 0.08 * (1 - local));
  g.scale(s, s);
  text(g, String(n), 0, 0, Math.min(300, ch * 0.42), { fill: ['#2ecc71', '#ffcc00', '#ff5a5f'][n - 1] || '#fff', line: 24 });
  g.restore();
}

function drawGo(c) {
  const k = 1 - c.goT / 0.9; // 0 → 1
  g.save();
  g.globalAlpha = clamp01((1 - k) * 2.5);
  g.translate(cw / 2, ch / 2);
  const s = ease.outBack(clamp01(k * 4)) * (1 + k * 0.4);
  g.scale(s, s);
  g.rotate(-0.06);
  text(g, '¡YA!', 0, 0, Math.min(260, ch * 0.36), { fill: '#ffd34d', line: 26 });
  g.restore();
}

let last = performance.now();
let lastTick = COUNTDOWN;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const time = now / 1000;

  document.body.classList.toggle('playing', mode !== 'lobby');
  if (mode === 'lobby') {
    drawLobbyBuddies(time);
    if (XMAS) drawLobbySnow(dt);
  }

  if (mode === 'game' && current) {
    if (current.phase === 'countdown') {
      current.t -= dt;
      const n = Math.ceil(current.t);
      if (n < lastTick && n > 0) sfx.tick();
      lastTick = n;
      if (current.t <= 0) {
        current.phase = 'play';
        current.goT = 0.9;
        lastTick = COUNTDOWN;
        sfx.go();
        pushScreens();
      }
    } else {
      current.goT = Math.max(0, current.goT - dt);
      current.inst.update(dt);
    }
  }
  // finish() may have run inside update(), so check the mode again.
  if (mode === 'game' && current) {
    current.inst.draw(g, cw, ch);
    if (current.phase === 'countdown') drawCountdown(current);
    else if (current.goT > 0) drawGo(current);
  } else if (mode === 'results' && current?.scene) {
    current.scene.update(dt);
    current.scene.draw(g, cw, ch);
  }
  if (XMAS && mode !== 'lobby' && current && current.def.snow !== false) {
    snow.update(dt);
    snow.draw(g, cw, ch);
  }
  if (mode !== 'lobby') text(g, `Sala ${code}`, cw - 20, ch - 22, 18, { align: 'right', fill: '#fff' });
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- wiring

$('#games').addEventListener('click', e => {
  const btn = e.target.closest('.game');
  if (btn && !btn.disabled) startGame(btn.dataset.id);
});
$('#backBtn').addEventListener('click', toLobby);
$('#fs').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.();
});
$('#snd').addEventListener('click', e => {
  e.stopPropagation();
  if (!audioReady()) { setSound(true); unlockAudio(); }
  else setSound(!soundOn());
  setTimeout(updateSoundBtn, 50);
  if (soundOn()) setTimeout(() => sfx.join(), 80);
});
// Browsers start audio only after a user gesture: any click or key (TV remote) unlocks it.
for (const ev of ['pointerdown', 'keydown']) {
  addEventListener(ev, () => { unlockAudio(); setTimeout(updateSoundBtn, 50); });
}
addEventListener('resize', resize);
addEventListener('keydown', e => {
  if (e.key === 'Escape' && mode === 'results') toLobby();
});

if (typeof Peer === 'undefined' || typeof qrcode === 'undefined') {
  setStatus('No se pudieron cargar las librerías (¿sin internet?).', true);
} else {
  openRoom();
}
updateSoundBtn();
resize();
requestAnimationFrame(frame);
