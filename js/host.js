// The TV: opens a room, shows the QR, keeps the players and runs the games.
// Phones only send inputs; all game state lives here.
import { PREFIX, MAX_PLAYERS, COLORS, randomCode, send } from './net.js';
import tapRace from './games/tapRace.js';
import reflex from './games/reflex.js';
import stars from './games/stars.js';

const GAMES = [tapRace, reflex, stars];
const COUNTDOWN = 3;
const RESULTS_TIMEOUT = 25000;
const GRACE = 15000; // a phone that drops (reload, wifi blip) keeps its place this long

const $ = s => document.querySelector(s);
const players = new Map(); // pid → { pid, name, color, conn, score, joinedAt }
let peer = null;
let code = '';
let mode = 'lobby'; // lobby | game | results
let current = null; // { def, inst, phase, t, ids, ended }
let resultsTimer = null;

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
  $('#qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  $('#code').textContent = code;
  $('#url').textContent = url.replace(/^https?:\/\//, '').replace(/\?.*$/, '');

  if (location.protocol === 'file:') {
    setStatus('Ábrelo desde un servidor web (GitHub Pages o python3 -m http.server) para que entren los móviles.', true);
  } else if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    setStatus('Estás en localhost: los móviles no llegan aquí. Usa la IP de tu ordenador en la red o abre play.html en otra pestaña.', true);
  } else {
    setStatus('Sala abierta. ¡Escanead el QR!');
  }
  renderLobby();
}

function setStatus(msg, warn = false) {
  const el = $('#status');
  el.textContent = msg;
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
  } else {
    if (players.size >= MAX_PLAYERS) {
      send(conn, { t: 'full' });
      setTimeout(() => conn.close(), 500);
      return null;
    }
    const used = new Set([...players.values()].map(p => p.color));
    p = { pid, name, color: COLORS.find(c => !used.has(c)) || COLORS[0], conn, score: 0, joinedAt: Date.now() };
    players.set(pid, p);
  }
  send(conn, { t: 'welcome', name: p.name, color: p.color, code });
  renderLobby();
  if (mode === 'game') send(conn, screenFor(p));
  else pushScreens();
  return pid;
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

// What each phone should be showing right now.
function screenFor(p) {
  const lead = leader();
  if (mode === 'lobby') {
    return {
      t: 'screen', screen: 'lobby', leader: lead === p, leaderName: lead?.name || '',
      games: GAMES.map(g => ({ id: g.id, name: g.name, emoji: g.emoji })),
    };
  }
  if (mode === 'game') {
    if (!current.ids.has(p.pid)) return { t: 'screen', screen: 'msg', text: 'Partida en curso', sub: 'Entrarás en la siguiente 🙌' };
    if (current.phase === 'countdown') return { t: 'screen', screen: 'msg', text: '¡Prepárate!', sub: `${current.def.emoji} ${current.def.name}` };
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
  const online = [...players.values()].filter(p => p.conn);
  if (!def || online.length === 0) return;
  clearTimeout(resultsTimer);
  const list = online.map(p => ({ id: p.pid, name: p.name, color: p.color }));
  current = { def, phase: 'countdown', t: COUNTDOWN, ids: new Set(list.map(p => p.id)), ended: false };
  current.inst = def.create({
    players: list,
    sendTo: (pid, msg) => send(players.get(pid)?.conn, msg),
    finish: ranking => finishGame(ranking),
  });
  mode = 'game';
  show('stage');
  resize();
  pushScreens();
}

function finishGame(ranking) {
  if (!current || current.ended) return;
  current.ended = true;
  const present = ranking.filter(r => players.has(r.id));
  const n = present.length;
  current.results = present.map((r, i) => {
    const pts = n - i;
    players.get(r.id).score += pts;
    return { ...r, rank: i + 1, pts };
  });
  mode = 'results';
  renderResults();
  show('results');
  pushScreens();
  resultsTimer = setTimeout(toLobby, RESULTS_TIMEOUT);
}

function toLobby() {
  clearTimeout(resultsTimer);
  mode = 'lobby';
  current = null;
  show('lobby');
  renderLobby();
  pushScreens();
}

// ---------------------------------------------------------------- rendering (DOM)

function show(id) {
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('hidden', el.id !== id);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function renderLobby() {
  const lead = leader();
  const sorted = [...players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  $('#count').textContent = `${players.size}/${MAX_PLAYERS}`;
  $('#players').innerHTML = sorted.length
    ? sorted.map(p => `<li class="${p.conn ? '' : 'offline'}" title="${p.conn ? '' : 'Desconectado'}"><span class="dot" style="background:${p.color}"></span><span class="name">${esc(p.name)}</span>${p === lead ? '<span title="Elige el juego">👑</span>' : ''}<span class="score">${p.score} pts</span></li>`).join('')
    : '<li class="empty">Nadie todavía… ¡saca el móvil!</li>';
  $('#games').innerHTML = GAMES.map(g => `
    <button class="game" data-id="${g.id}" ${players.size ? '' : 'disabled'}>
      <span class="emoji">${g.emoji}</span>
      <span class="gname">${esc(g.name)}</span>
      <span class="gdesc">${esc(g.desc)}</span>
      <span class="gctl">${g.controls === 'stick' ? '🕹️ Joystick' : '👆 Botón'}</span>
    </button>`).join('');
  $('#hint').textContent = lead
    ? `${lead.name} 👑 elige el juego desde su móvil (o haz clic aquí).`
    : 'El primer jugador en entrar elige el juego desde su móvil.';
}

function renderResults() {
  $('#resTitle').textContent = `${current.def.emoji} ${current.def.name}`;
  const medal = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}º`;
  $('#resList').innerHTML = current.results.map((r, i) => {
    const p = players.get(r.id);
    return `<li><span class="medal">${medal(i)}</span><span class="dot" style="background:${p.color}"></span><span class="name">${esc(p.name)}</span><span class="label">${esc(r.label)}</span><span class="pts">+${r.pts}</span></li>`;
  }).join('');
  const total = [...players.values()].sort((a, b) => b.score - a.score);
  $('#totalList').innerHTML = total.map(p => `<li><span class="dot" style="background:${p.color}"></span><span class="name">${esc(p.name)}</span><span class="pts">${p.score}</span></li>`).join('');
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

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (mode === 'game' && current) {
    if (current.phase === 'countdown') {
      current.t -= dt;
      if (current.t <= 0) {
        current.phase = 'play';
        pushScreens();
      }
    } else {
      current.inst.update(dt);
    }
  }
  // finish() may have run inside update(), so check again before drawing.
  if (mode === 'game' && current) {
    current.inst.draw(g, cw, ch);
    if (current.phase === 'countdown') {
      g.fillStyle = 'rgba(10,12,18,.72)';
      g.fillRect(0, 0, cw, ch);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `900 ${Math.min(260, cw / 4)}px ui-rounded, system-ui, sans-serif`;
      g.fillText(String(Math.ceil(current.t)), cw / 2, ch / 2 - 40);
      g.font = '700 34px ui-rounded, system-ui, sans-serif';
      g.fillText(current.def.desc, cw / 2, ch / 2 + 120);
    }
    g.font = '700 18px ui-rounded, system-ui, sans-serif';
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.textAlign = 'right';
    g.fillText(`Sala ${code}`, cw - 20, ch - 18);
  }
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
addEventListener('resize', resize);
addEventListener('keydown', e => {
  if (e.key === 'Escape' && mode === 'results') toLobby();
});

if (typeof Peer === 'undefined' || typeof qrcode === 'undefined') {
  setStatus('No se pudieron cargar las librerías (¿sin internet?).', true);
} else {
  openRoom();
}
resize();
requestAnimationFrame(frame);
