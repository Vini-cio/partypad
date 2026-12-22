// The TV: opens a room, shows the QR, keeps the players and runs the games.
// Phones only send inputs; all game state lives here.
import { PREFIX, MAX_PLAYERS, COLORS, randomCode, send } from './net.js';
import { unlockAudio, audioReady, soundOn, setSound, sfx, music } from './audio.js';
import { drawBuddy, cleanLook, setLook, setTeam } from './games/buddy.js';
import { Snow } from './games/fx.js';
import { XMAS } from './theme.js';
import { text, panel, roundRect, ease, clamp01, fit, seedOf, INK } from './games/gfx.js';
import { createResults, createFinal } from './results.js';
import { wrap } from './games/scene.js';
import tapRace from './games/tapRace.js';
import reflex from './games/reflex.js';
import stars from './games/stars.js';
import gifts from './games/gifts.js';
import drawGuess from './games/drawGuess.js';
import impostor from './games/impostor.js';
import quiz from './games/quiz.js';
import fill from './games/fill.js';
import trola from './games/trola.js';
import giftpitch from './games/giftpitch.js';
import mime from './games/mime.js';
import taboo from './games/taboo.js';
import snowball from './games/snowball.js';
import sled from './games/sled.js';
import tower from './games/tower.js';
import simon from './games/simon.js';
import grapes from './games/grapes.js';
import flap from './games/flap.js';
import drift from './games/drift.js';
import platform from './games/platform.js';
import waddle from './games/waddle.js';
import lava from './games/lava.js';
import meteor from './games/meteor.js';
import rope from './games/rope.js';
import pillow from './games/pillow.js';
import sumo from './games/sumo.js';
import bomber from './games/bomber.js';
import paint from './games/paint.js';
import territory from './games/territory.js';
import colorfloor from './games/colorfloor.js';
import thinice from './games/thinice.js';
import bigball from './games/bigball.js';
import seesaw from './games/seesaw.js';
import soccer from './games/soccer.js';
import hockey from './games/hockey.js';
import basket from './games/basket.js';
import volley from './games/volley.js';
import catapult from './games/catapult.js';
import targets from './games/targets.js';
import jersey from './games/jersey.js';
import cups from './games/cups.js';
import lights from './games/lights.js';
import bridge from './games/bridge.js';
import tray from './games/tray.js';
import maze from './games/maze.js';
import fishing from './games/fishing.js';
import ghost from './games/ghost.js';
import balloon from './games/balloon.js';
import hotbomb from './games/hotbomb.js';
import clock from './games/clock.js';
import tug from './games/tug.js';
import doors from './games/doors.js';
import elves from './games/elves.js';
import climb from './games/climb.js';
import darkmaze from './games/darkmaze.js';
import turron from './games/turron.js';
import bowling from './games/bowling.js';
import { prefs, TEAMS } from './games/kit.js';

const ALL_GAMES = [
  drawGuess, impostor, quiz, mime, taboo, fill, trola, giftpitch,
  gifts, turron, bowling, snowball, sled, tower, simon, grapes, tapRace, reflex, stars,
  flap, drift, platform, waddle, lava, meteor, rope,
  pillow, sumo, bomber, paint, territory, colorfloor, thinice, bigball, seesaw,
  soccer, hockey, basket, volley, catapult, targets,
  jersey, cups, lights, bridge, tray, maze, fishing, ghost,
  balloon, hotbomb, clock, tug, doors, elves, climb, darkmaze,
];
// Games whose whole idea is Christmas get their own section: first in season, last the rest of the year.
const XMAS_GAMES = new Set(['turron', 'bowling', 'giftpitch', 'grapes', 'simon', 'sled', 'snowball', 'tower', 'gifts', 'quiz', 'flap', 'bigball', 'cups', 'lights']);
for (const g of ALL_GAMES) g.cat = XMAS_GAMES.has(g.id) ? 'navidad' : g.cat || (g.controls === 'custom' ? 'social' : 'accion');
const XMAS_CAT = ['navidad', '🎄 Navideños'];
const CATS = [...(XMAS ? [XMAS_CAT] : []), ['fiesta', '🎉 Fiesta de minijuegos'], ['social', '🎤 Para hablar y reír'], ['accion', '🕹️ De habilidad'], ...(XMAS ? [] : [XMAS_CAT])];
const COUNTDOWN = 3;
const FINALE = 1.7; // seconds of slow motion and «¡FIN!» between the end of a game and its results
const READY_MAX = 20; // seconds the TV waits for everybody to press «¡Listo!» before the countdown

// TV settings, kept in this browser: how long the games last and which games are switched off.
const LENGTHS = [['short', '⚡ Cortos', 0.6], ['normal', '⏱️ Normales', 1], ['long', '🐢 Largos', 1.5]];
let lengthKey = localStorage.getItem('pp-len') || 'normal';
// Team mode: everyone is red or blue; each game, the team whose players did better on average takes a 🏆.
let teamMode = localStorage.getItem('pp-teams') === '1';
let teamWins = [0, 0];
const teamSizes = () => [0, 1].map(tm => [...players.values()].filter(p => p.team === tm).length);
function syncTeams() { for (const p of players.values()) setTeam(p.color, teamMode ? p.team : null); }
function shuffleTeams() {
  const list = [...players.values()].sort(() => Math.random() - 0.5);
  list.forEach((p, i) => { p.team = i % 2; });
  syncTeams();
}
function teamInfo(winner = -1) { return teamMode ? { names: TEAMS, wins: [...teamWins], winner } : null; }
const off = new Set((() => { try { return JSON.parse(localStorage.getItem('pp-off') || '[]'); } catch { return []; } })());
let GAMES = [];
function applySettings() {
  if (off.size >= ALL_GAMES.length) off.clear(); // never switch everything off
  GAMES = ALL_GAMES.filter(g => !off.has(g.id));
  prefs.length = (LENGTHS.find(l => l[0] === lengthKey) || LENGTHS[1])[2];
  localStorage.setItem('pp-len', lengthKey);
  localStorage.setItem('pp-off', JSON.stringify([...off]));
}
applySettings();
const RESULTS_TIMEOUT = 25000;
// After a game nobody can leave the results before this, so a player still mashing the button
// does not skip the winner by accident; votes right after the lobby opens are ignored too.
const RESULTS_MIN = 6000, LOBBY_GRACE = 1500;
let resultsAt = 0, lobbyAt = 0;
const VOTE_TIME = 20000; // from the first vote
const ALL_VOTED_TIME = 3000; // once everybody has voted
const ROULETTE_TIME = 4600; // the draw on the TV: spinning, then the winner
const REEL_STEPS = 22; // games the reel goes through before it stops
const GRACE = 15000; // a phone that drops (reload, wifi blip) keeps its place in the running game this long
const KEEP = 30 * 60000; // …and its colour and points in the room this long, to come back later

const $ = s => document.querySelector(s);
const players = new Map(); // pid → { pid, name, color, style, seed, conn, score, joinedAt, gone }
let peer = null;
let code = '';
let mode = 'lobby'; // lobby | game | results | final
let current = null; // { def, inst, phase, t, goT, ids, ended, results, scene }
let resultsTimer = null;
const votes = new Map(); // pid → game id, for the next game
let voteDeadline = 0; // ms timestamp, 0 = no vote running
let deciding = null; // { tied: [defs], winner: def, t0, dur, surprise }
// What has been played tonight: game id → times, and the order (for the surprise pick and the final podium).
const played = new Map();
let history = [];
// «🎲 Sorpresa» is voted like a game; if it wins, a random playable game is picked, unplayed ones first.
const SURPRISE = { id: 'surprise', name: 'Sorpresa', emoji: '🎲', color: '#b46bff' };
function surprisePick() {
  const ok = GAMES.filter(canPlay);
  const fresh = ok.filter(g => !played.has(g.id));
  const pool = fresh.length ? fresh : ok.filter(g => !history.slice(-5).includes(g.id));
  const list = pool.length ? pool : ok;
  return list[Math.floor(Math.random() * list.length)];
}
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
    clearTimeout(p.gone); clearTimeout(p.drop);
    p.gone = p.drop = null;
    if (p.conn && p.conn !== conn) try { p.conn.close(); } catch {}
    p.conn = conn;
    p.name = name;
    if (msg.look) { p.look = cleanLook(msg.look); setLook(p.color, p.look); }
    if ('photo' in msg) setPhoto(p, msg.photo);
    else if (msg.noPhoto) setPhoto(p, null);
  } else {
    // full: make room by forgetting whoever has been away the longest
    if (players.size >= MAX_PLAYERS) {
      const away = [...players.values()].filter(q => !q.conn).sort((a, b) => a.offAt - b.offAt)[0];
      if (away) remove(away.pid);
    }
    if (players.size >= MAX_PLAYERS) {
      send(conn, { t: 'full' });
      setTimeout(() => conn.close(), 500);
      return null;
    }
    const used = new Set([...players.values()].map(p => p.color));
    const color = COLORS.find(c => !used.has(c)) || COLORS[0];
    p = { pid, name, color, style: COLORS.indexOf(color), seed: seedOf(pid), conn, score: 0, joinedAt: Date.now() };
    if ('photo' in msg) setPhoto(p, msg.photo);
    p.look = cleanLook(msg.look);
    setLook(color, p.look);
    const [r, b] = teamSizes();
    p.team = r <= b ? 0 : 1;
    setTeam(color, teamMode ? p.team : null);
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
  p.offAt = Date.now();
  clearTimeout(p.gone); clearTimeout(p.drop);
  p.drop = setTimeout(() => dropFromGame(pid), GRACE);
  p.gone = setTimeout(() => remove(pid), KEEP);
  votes.delete(pid);
  checkVotes();
  renderLobby();
  if (mode !== 'game') pushScreens();
}

// The TV takes someone out of the room (they can come back by joining again).
function kick(pid) {
  const p = players.get(pid);
  if (!p) return;
  if (p.conn) {
    send(p.conn, { t: 'kicked' });
    const c = p.conn;
    setTimeout(() => { try { c.close(); } catch {} }, 400);
  }
  p.conn = null;
  remove(pid);
}

// Away too long for the running game: it goes on without them (they play the next one when back).
function dropFromGame(pid) {
  if (mode !== 'game' || !current?.ids?.has(pid)) return;
  current.ids.delete(pid);
  current.ready?.delete(pid);
  current.inst.leave?.(pid);
  if (current.ids.size === 0) toLobby();
}

function remove(pid) {
  const gone = players.get(pid);
  if (gone) { clearTimeout(gone.gone); clearTimeout(gone.drop); setLook(gone.color, null); setTeam(gone.color, null); }
  players.delete(pid);
  votes.delete(pid);
  checkVotes();
  sfx.leave();
  if (current) {
    current.ids.delete(pid);
    current.inst.leave?.(pid);
    if (mode === 'game' && current.ids.size === 0) toLobby();
  }
  renderLobby();
  if (mode !== 'game') pushScreens();
}

// The crown goes to whoever leads the overall scoreboard.
function topScorer() {
  let best = null;
  for (const p of players.values()) if (p.score > 0 && (!best || p.score > best.score)) best = p;
  return best;
}

// Photos arrive in small pieces after joining: one big message can break the data channel on some phones.
function photoPart(p, msg) {
  const n = msg.n | 0, i = msg.i | 0;
  if (n < 1 || n > 12 || i < 0 || i >= n || typeof msg.d !== 'string' || msg.d.length > 9000) return;
  if (!p.photoBuf || p.photoBuf.id !== msg.id || p.photoBuf.n !== n) p.photoBuf = { id: msg.id, n, parts: [] };
  p.photoBuf.parts[i] = msg.d;
  if (p.photoBuf.parts.filter(x => typeof x === 'string').length === n) {
    setPhoto(p, p.photoBuf.parts.join(''));
    p.photoBuf = null;
    renderLobby();
  }
}

function onMessage(p, msg) {
  if (msg.t === 'photo') photoPart(p, msg);
  else if (msg.t === 'vote') castVote(p, msg.game);
  else if (msg.t === 'team' && teamMode && mode === 'lobby') { p.team = p.team === 0 ? 1 : 0; syncTeams(); sfx.click(); renderLobby(); pushScreens(); }
  else if (msg.t === 'look') { p.look = cleanLook(msg.look); setLook(p.color, p.look); renderLobby(); }
  else if (msg.t === 'menu' && mode === 'results' && Date.now() - resultsAt >= RESULTS_MIN) toLobby();
  else if (msg.t === 'menu' && mode === 'final') toLobby();
  else if (msg.t === 'final' && p === leader() && (mode === 'lobby' || (mode === 'results' && Date.now() - resultsAt >= RESULTS_MIN))) showFinal();
  else if (msg.t === 'ready' && mode === 'game' && current.phase === 'ready' && current.ids.has(p.pid) && !current.ready.has(p.pid)) {
    current.ready.add(p.pid);
    sfx.vote();
    pushScreens();
  } else if (msg.t === 'in' && mode === 'game' && current.phase === 'play' && current.ids.has(p.pid)) {
    current.inst.input(p.pid, msg);
  }
}

const online = () => [...players.values()].filter(p => p.conn);
// the first player still in the room: the only one who can open the final podium from the phone
const leader = () => online()[0];
const canPlay = g => online().length >= (g.minPlayers || 1);
function voteCount(id) {
  let n = 0;
  for (const v of votes.values()) if (v === id) n++;
  return n;
}
const gameList = () => GAMES.map(g => ({ id: g.id, name: g.name, emoji: g.emoji, color: g.color, cat: g.cat, min: g.minPlayers || 1, ok: canPlay(g), votes: voteCount(g.id), played: played.get(g.id) || 0 }));

// ---------------------------------------------------------------- voting the next game

function castVote(p, id) {
  if (mode !== 'lobby' || deciding || !p.conn || Date.now() - lobbyAt < LOBBY_GRACE) return;
  const def = id === SURPRISE.id ? SURPRISE : GAMES.find(g => g.id === id);
  if (!def) return;
  if (def !== SURPRISE && !canPlay(def)) {
    send(p.conn, { t: 'toast', text: `${def.name}: hacen falta ${def.minPlayers} jugadores`, kind: 'no' });
    return;
  }
  if (votes.get(p.pid) === id) votes.delete(p.pid); // tapping your vote again removes it
  else votes.set(p.pid, id);
  sfx.vote();
  if (online().length === 1 && votes.size) { decide(); renderLobby(); return; }
  checkVotes();
  renderLobby();
  pushScreens();
}

// Starts, shortens or stops the voting countdown.
function checkVotes() {
  if (mode !== 'lobby' || deciding) return;
  for (const [pid] of votes) if (!players.get(pid)?.conn) votes.delete(pid);
  if (!votes.size) { voteDeadline = 0; return; }
  const now = Date.now();
  if (!voteDeadline) voteDeadline = now + VOTE_TIME;
  if (online().every(p => votes.has(p.pid))) voteDeadline = Math.min(voteDeadline, now + ALL_VOTED_TIME);
}

function decide() {
  const tally = GAMES.filter(canPlay).map(g => [g, voteCount(g.id)]).filter(([, n]) => n > 0);
  // the surprise votes go to a random game, which then competes like any other
  const nSurprise = voteCount(SURPRISE.id);
  let surprise = null;
  if (nSurprise) {
    surprise = surprisePick();
    const row = tally.find(([g]) => g === surprise);
    if (row) row[1] += nSurprise; else tally.push([surprise, nSurprise]);
  }
  if (!tally.length) { voteDeadline = 0; votes.clear(); renderLobby(); pushScreens(); return; }
  const max = Math.max(...tally.map(([, n]) => n));
  const tied = tally.filter(([, n]) => n === max).map(([g]) => g);
  const winner = tied[Math.floor(Math.random() * tied.length)];
  // With more than one player the TV shows the draw: a reel that spins through the voted games (only the
  // tied ones on a tie; a few others just for show when everybody voted the same) and stops on the winner.
  // …unless everybody voted the same game: then there is nothing to draw (all on «Sorpresa» still spins)
  const show = online().length > 1 && (tally.length > 1 || nSurprise > 0);
  let reel = tied.length > 1 ? tied : tally.map(([g]) => g);
  if (show && tied.length === 1 && reel.length < 4) {
    const extra = GAMES.filter(g => canPlay(g) && !reel.includes(g)).sort(() => Math.random() - 0.5);
    reel = [...reel, ...extra.slice(0, 4 - reel.length)].sort(() => Math.random() - 0.5);
  }
  const offset = ((reel.indexOf(winner) - REEL_STEPS) % reel.length + reel.length) % reel.length;
  deciding = { tied, winner, reel, offset, show, tally: new Map(tally.map(([g, n]) => [g.id, n])), t0: Date.now(), dur: show ? ROULETTE_TIME : 900, lastPick: null, surprise: winner === surprise };
  voteDeadline = 0;
  if (show) sfx.drum(); else sfx.correct();
  pushScreens();
}

// Which game the reel shows right now: it spins fast, slows down and lands on the winner at 65 % of the time.
const REEL_SPIN = 0.65;
function reelDone() { return !deciding?.show || Date.now() - deciding.t0 >= deciding.dur * REEL_SPIN; }
function pickedNow() {
  if (!deciding) return null;
  const { reel, winner, offset, t0, dur, show } = deciding;
  if (!show || reelDone()) return winner.id;
  const k = (Date.now() - t0) / (dur * REEL_SPIN);
  const steps = Math.floor(REEL_STEPS * (1 - Math.pow(1 - k, 2.2)));
  return reel[(steps + offset) % reel.length].id;
}

// The draw overlay: one big card that changes with each step of the reel, and a burst on the winner.
function drawReel(id, win = false) {
  const g = GAMES.find(x => x.id === id);
  if (!g) return;
  const box = $('#drawFx');
  box.classList.remove('hidden');
  box.classList.toggle('win', win);
  const tie = deciding.tied.length > 1;
  $('#drawTitle').textContent = win ? '🎉 ¡A jugar!' : tie ? `🎲 ¡Empate! Sorteo entre ${deciding.tied.length}` : '🎲 Sorteando el juego…';
  const n = deciding.tally.get(id) || 0;
  const card = $('#drawCard');
  card.style.setProperty('--c', g.color);
  card.innerHTML = `<span class="dg">${g.emoji}</span><b>${esc(g.name)}</b><small>${n ? `${n} voto${n > 1 ? 's' : ''}` : '&nbsp;'}</small>`;
  card.classList.remove('step');
  void card.offsetWidth; // restart the little bump animation
  card.classList.add('step');
  if (!win) sfx.tick();
}

let lastInfo = '';
function setInfo(html, cls) {
  if (html + cls === lastInfo) return;
  lastInfo = html + cls;
  const info = $('#voteInfo');
  info.innerHTML = html;
  info.className = `vote-info ${cls}`;
}

// The list fills the space left on the TV and scrolls by hand (wheel, drag or touch).
// The tabs above it filter by category; «Todos» shows every section.
const gamesBox = document.getElementById('games');
let catFilter = 'all';
function fitGames() {
  const top = gamesBox.getBoundingClientRect().top + scrollY;
  gamesBox.style.maxHeight = `${Math.max(240, innerHeight - top - 18)}px`;
}
addEventListener('resize', fitGames);
function renderTabs() {
  const tabs = [['all', '🎮 Todos', GAMES.length], ...CATS.map(([cat, title]) => [cat, title, GAMES.filter(g => g.cat === cat).length])];
  $('#catTabs').innerHTML = tabs.map(([cat, title, n]) =>
    `<button class="cat-tab ${cat === catFilter ? 'on' : ''}" data-cat="${cat}">${title} <span class="n">${n}</span></button>`).join('');
}
function setCat(cat) {
  if (cat === catFilter) return;
  catFilter = cat;
  renderLobby();
  gamesBox.scrollTop = 0;
}

function updateVoteUI() {
  if (mode !== 'lobby') return;
  const pick = pickedNow();
  if (deciding) {
    if (pick !== deciding.lastPick) {
      deciding.lastPick = pick;
      for (const el of document.querySelectorAll('.game')) el.classList.toggle('picked', el.dataset.id === pick);
      if (deciding.show) drawReel(pick);
    }
    const done = reelDone();
    if (deciding.show && done && !deciding.won) { deciding.won = true; drawReel(pick, true); sfx.correct(); pushScreens(); }
    const tie = deciding.tied.length > 1;
    setInfo(done ? `🎉 ¡Gana <b>${esc(deciding.winner.name)}</b>!` : tie ? '🎲 ¡Empate! Sorteando…' : '🎲 Sorteando…', 'big-info');
    return;
  }
  $('#drawFx').classList.add('hidden');
  const n = online().length;
  if (!n) return setInfo('¡Escanea el QR con el móvil para unirte!', '');
  if (!voteDeadline) return setInfo('🗳️ <b>Votad en el móvil</b> el siguiente juego · si hay empate, se sortea 🎲', '');
  const left = Math.max(0, Math.ceil((voteDeadline - Date.now()) / 1000));
  setInfo(`🗳️ <b>${votes.size}/${n}</b> han votado · ⏱ <b>${left}</b>`, 'running');
}

// What each phone should be showing right now.
function screenFor(p) {
  if (mode === 'lobby') {
    if (deciding) {
      const tie = deciding.tied.length > 1;
      if (!reelDone()) return { t: 'screen', screen: 'msg', text: tie ? '🎲 ¡Empate!' : '🎲 Sorteando…', sub: '¡Mira la tele!', look: true };
      if (!tie && deciding.surprise) return { t: 'screen', screen: 'msg', text: `🎲 Sorpresa: ${deciding.winner.emoji} ${deciding.winner.name}`, sub: 'Prepárate…' };
      return { t: 'screen', screen: 'msg', text: `¡Gana ${deciding.winner.emoji} ${deciding.winner.name}!`, sub: tie ? 'Lo ha decidido el sorteo · prepárate…' : 'Prepárate…' };
    }
    return {
      t: 'screen', screen: 'lobby', cats: CATS, games: gameList(), myVote: votes.get(p.pid) || null,
      canFinal: history.length > 0 && p === leader(),
      surprise: { ...SURPRISE, votes: voteCount(SURPRISE.id), fresh: GAMES.filter(g => canPlay(g) && !played.has(g.id)).length },
      voted: votes.size, total: online().length, left: voteDeadline ? Math.max(0, Math.ceil((voteDeadline - Date.now()) / 1000)) : null,
      team: teamMode ? { mine: p.team, names: TEAMS, wins: teamWins, sizes: teamSizes() } : null,
    };
  }
  if (mode === 'game') {
    if (!current.ids.has(p.pid)) return { t: 'screen', screen: 'msg', text: 'Partida en curso', sub: 'Entrarás en la siguiente 🙌' };
    if (current.phase === 'ready') {
      const d = current.def;
      const how = { stick: '🕹️ Joystick', tap: '👆 Botón', custom: '📱 En el móvil' }[d.controls] || '';
      const here = [...current.ids].filter(id => players.get(id)?.conn);
      return { t: 'screen', screen: 'ready', upright: !!d.upright, emoji: d.emoji, name: d.name, desc: d.desc, how, steps: tutorialSteps(d).map(st => `${ICON[st.do]} ${st.text}`), stepT: STEP_T, done: current.ready.has(p.pid), n: here.filter(id => current.ready.has(id)).length, of: here.length };
    }
    if (current.phase === 'countdown') {
      const d = current.def;
      const how = { stick: '🕹️ Joystick', tap: '👆 Botón', custom: '📱 En el móvil' }[d.controls] || '';
      return { t: 'screen', screen: 'msg', upright: !!d.upright, text: `${d.emoji} ${d.name}`, sub: `${d.desc}${how ? ` · ${how}` : ''}`, how: true, look: true };
    }
    const custom = current.inst.screenFor?.(p.pid);
    const d = current.def;
    const game = `${d.emoji} ${d.name}`;
    if (custom) return { game, upright: !!d.upright, ...custom };
    return { t: 'screen', upright: !!d.upright, screen: d.controls, label: d.tapLabel, a: d.aLabel, hint: d.hint, game };
  }
  if (mode === 'final') {
    const me = current.ranks.find(r => r.p === p);
    const mine = current.awards.filter(a => a.who.includes(p)).map(a => `${a.icon} ${a.title}`);
    return { t: 'screen', screen: 'results', final: true, text: me ? `🏆 Quedaste ${me.rank}º de ${current.ranks.length}` : '🏆 ¡Gran final!', rank: me?.rank, sub: `${p.score} pts en ${history.length} juego${history.length === 1 ? '' : 's'}${mine.length ? ' · ' + mine.join(' · ') : ''}`, look: true };
  }
  // results
  const r = current?.results?.find(r => r.id === p.pid);
  return {
    t: 'screen', screen: 'results',
    rank: r ? r.rank : null, of: current?.results?.length || 0, label: r ? r.label : '', pts: r ? r.pts : 0,
    wait: Math.max(0, Math.ceil((resultsAt + RESULTS_MIN - Date.now()) / 1000)), canFinal: history.length > 0 && p === leader(),
    team: current?.team ? { won: current.team.winner === p.team, tie: current.team.winner < 0, icon: TEAMS[p.team].icon, wins: current.team.wins } : null,
  };
}

function pushScreens() {
  for (const p of players.values()) send(p.conn, screenFor(p));
}

// ---------------------------------------------------------------- games

function startGame(id) {
  $('#drawFx').classList.add('hidden');
  const def = GAMES.find(g => g.id === id);
  const on = online();
  if (!def || on.length === 0) return;
  if (on.length < (def.minPlayers || 1)) return;
  clearTimeout(resultsTimer);
  votes.clear();
  voteDeadline = 0;
  deciding = null;
  const list = on.map(p => ({ id: p.pid, name: p.name, color: p.color, style: p.style, seed: p.seed, img: p.img, team: teamMode ? p.team : undefined }));
  current = { def, phase: 'ready', readyT: READY_MAX, ready: new Set(), t: COUNTDOWN, goT: 0, ids: new Set(list.map(p => p.id)), ended: false };
  current.inst = def.create({
    players: list,
    sendTo: (pid, msg) => send(players.get(pid)?.conn, msg && msg.t === 'screen' ? { game: `${def.emoji} ${def.name}`, upright: !!def.upright, ...msg } : msg),
    finish: ranking => beginFinale(ranking),
  });
  mode = 'game';
  music.stop();
  $('#backBtn').textContent = '🏠 Salir al menú';
  $('#backBtn').classList.remove('hidden');
  $('#backBtn').classList.add('in-game');
  show('stage');
  resize();
  pushScreens();
  sfx.tick();
}

// The last moment of a game plays in slow motion under a big «¡FIN!» before the results.
function beginFinale(ranking) {
  if (!current || current.ended || current.finale) return;
  if (current.phase !== 'play') return finishGame(ranking);
  current.finale = { ranking, t: 0 };
  sfx.finish();
}
function drawFinale(c) {
  const k = c.finale.t / FINALE;
  g.save();
  g.fillStyle = `rgba(10,8,30,${0.45 * clamp01(k * 4)})`;
  g.fillRect(0, 0, cw, ch);
  g.translate(cw / 2, ch * 0.45);
  const s = ease.outBack(clamp01(k * 3));
  g.scale(s, s);
  g.rotate(-0.05);
  text(g, '¡FIN!', 0, 0, Math.min(220, ch * 0.3), { fill: '#ffd34d', line: 24 });
  const top = c.finale.ranking[0] && players.get(c.finale.ranking[0].id);
  if (top && c.finale.ranking.length > 1 && k > 0.3) {
    g.globalAlpha = clamp01((k - 0.3) * 4);
    text(g, `🏆 ${top.name}`, 0, Math.min(150, ch * 0.2), Math.min(70, ch * 0.09), { fill: top.color, line: 10 });
  }
  g.restore();
}

function finishGame(ranking) {
  if (!current || current.ended) return;
  current.ended = true;
  resultsAt = Date.now();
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
  played.set(current.def.id, (played.get(current.def.id) || 0) + 1);
  history.push(current.def.id);
  recordStats(current.results);
  current.team = null;
  if (teamMode) {
    // the round goes to the team whose players got more points on average (fair with uneven teams)
    const avg = [0, 1].map(tm => { const rs = current.results.filter(r => players.get(r.id)?.team === tm); return rs.length ? rs.reduce((a, r) => a + r.pts, 0) / rs.length : null; });
    const winner = avg[0] === null || avg[1] === null || Math.abs(avg[0] - avg[1]) < 1e-9 ? -1 : avg[0] > avg[1] ? 0 : 1;
    if (winner >= 0) teamWins[winner]++;
    current.team = teamInfo(winner);
  }
  current.scene = createResults({ def: current.def, results: current.results, players, team: current.team });
  mode = 'results';
  $('#backBtn').classList.remove('in-game');
  $('#backBtn').textContent = '↩ Volver al menú';
  $('#backBtn').classList.remove('hidden');
  pushScreens();
  if (XMAS) sfx.jingle(); else sfx.fanfare();
  music.play();
  resultsTimer = setTimeout(toLobby, RESULTS_TIMEOUT);
}

// ---------------------------------------------------------------- tonight's stats and the final podium

function recordStats(results) {
  for (const r of results) {
    const p = players.get(r.id);
    if (!p) continue;
    p.stats ??= { wins: 0, podiums: 0, games: 0, worst: 0 };
    p.stats.games++;
    if (r.rank === 1) p.stats.wins++;
    if (r.rank <= 3) p.stats.podiums++;
  }
  // the worst overall place each player has been in, for the comeback award
  if (history.length >= 2) overallRanks().forEach(({ p, rank }) => { p.stats ??= { wins: 0, podiums: 0, games: 0, worst: 0 }; p.stats.worst = Math.max(p.stats.worst, rank); });
}
function overallRanks() {
  const list = [...players.values()].sort((a, b) => b.score - a.score);
  return list.map((p, i) => ({ p, rank: i > 0 && list[i - 1].score === p.score ? list.findIndex(q => q.score === p.score) + 1 : i + 1 }));
}
function awards() {
  const ranks = overallRanks();
  const st = p => p.stats || { wins: 0, podiums: 0, games: 0, worst: 0 };
  const out = [];
  const best = (fn, min) => {
    const top = Math.max(...ranks.map(({ p }) => fn(p)));
    return top >= min ? ranks.filter(({ p }) => fn(p) === top).map(({ p }) => p) : [];
  };
  const wins = best(p => st(p).wins, 1);
  if (wins.length) out.push({ icon: '🥇', title: 'Más victorias', who: wins, detail: `${st(wins[0]).wins} juego${st(wins[0]).wins > 1 ? 's' : ''} ganado${st(wins[0]).wins > 1 ? 's' : ''}` });
  const pods = best(p => st(p).podiums, 2);
  if (pods.length) out.push({ icon: '🏅', title: 'Siempre en el podio', who: pods, detail: `${st(pods[0]).podiums} podios` });
  const climb = new Map(ranks.map(({ p, rank }) => [p, st(p).worst - rank]));
  const up = best(p => climb.get(p), 2);
  if (up.length) out.push({ icon: '🚀', title: 'Gran remontada', who: up, detail: `subió ${climb.get(up[0])} puestos` });
  const lastRank = ranks[ranks.length - 1]?.rank || 1;
  if (ranks.length >= 3 && lastRank > 1) {
    const last = ranks.filter(r => r.rank === lastRank).map(r => r.p);
    out.push({ icon: '🐢', title: 'Farolillo rojo', who: last, detail: '¡el año que viene es tuyo!' });
  }
  return out;
}

function showFinal() {
  if (!history.length || mode === 'game') return;
  clearTimeout(resultsTimer);
  votes.clear(); voteDeadline = 0; deciding = null;
  const ranks = overallRanks();
  current = { final: true, ranks, awards: awards() };
  current.team = teamInfo(teamWins[0] === teamWins[1] ? -1 : teamWins[0] > teamWins[1] ? 0 : 1);
  current.scene = createFinal({ ranks, awards: current.awards, games: history.length, team: current.team });
  mode = 'final';
  show('stage');
  resize();
  $('#backBtn').textContent = '↩ Volver al menú';
  $('#backBtn').classList.remove('hidden', 'in-game');
  $('#resetBtn').classList.remove('hidden');
  pushScreens();
  sfx.fanfare();
}
function resetNight() {
  for (const p of players.values()) { p.score = 0; p.stats = null; }
  teamWins = [0, 0];
  played.clear();
  history = [];
  toLobby();
}

function toLobby() {
  lobbyAt = Date.now();
  music.play();
  $('#resetBtn').classList.add('hidden');
  clearTimeout(resultsTimer);
  mode = 'lobby';
  if (current) current.ended = true; // a game left halfway can no longer finish
  current = null;
  votes.clear();
  voteDeadline = 0;
  deciding = null;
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
  $('#finalBtn').classList.toggle('hidden', !history.length);
  const lead = topScorer();
  const sorted = [...players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  const now = Date.now();
  $('#count').textContent = `${players.size}/${MAX_PLAYERS}`;
  $('#teamBar').classList.toggle('hidden', !teamMode);
  if (teamMode) {
    const [r, b] = teamSizes();
    $('#teamBar').innerHTML = `<span class="tm tm0">${TEAMS[0].icon} ${TEAMS[0].name} <small>${r}</small> <b>🏆 ${teamWins[0]}</b></span><button id="mixTeams" class="chip" title="Repartir los equipos al azar">🔀 Mezclar</button><span class="tm tm1"><b>🏆 ${teamWins[1]}</b> <small>${b}</small> ${TEAMS[1].name} ${TEAMS[1].icon}</span>`;
  }
  let html = sorted.map(p => `
    <li class="slot ${p.conn ? '' : 'offline'} ${now - p.joinedAt < 800 ? 'new' : ''} ${teamMode ? `team-${p.team}` : ''}" style="--c:${p.color}" data-pid="${esc(p.pid)}" title="Toca para sacar a ${esc(p.name)} de la sala">
      <canvas class="buddy" width="160" height="150" data-pid="${esc(p.pid)}"></canvas>
      <span class="name">${teamMode ? TEAMS[p.team].icon + ' ' : ''}${p.conn ? '' : '💤 '}${esc(p.name)}</span>
      <span class="score">${p === lead ? '👑 ' : ''}${p.score} pts</span>
    </li>`).join('');
  for (let i = sorted.length; i < MAX_PLAYERS; i++) html += `<li class="slot empty"><span class="q">?</span><span class="name">Libre</span></li>`;
  $('#players').innerHTML = html;
  const nOn = online().length;
  const ctl = { stick: '🕹️ Joystick', tap: '👆 Botón', custom: '📱 En el móvil' };
  renderTabs();
  const keep = gamesBox.scrollTop;
  const shown = catFilter === 'all' ? CATS : CATS.filter(([cat]) => cat === catFilter);
  const nSurprise = voteCount(SURPRISE.id);
  const surpriseTile = `
    <button class="game surprise ${nSurprise ? 'voted' : ''}" data-id="${SURPRISE.id}" style="--c:${SURPRISE.color}" title="Un juego al azar, primero los que no se han jugado">
      <span class="band"><span class="emoji">🎲</span></span>
      <span class="votes">${[...votes].filter(([, v]) => v === SURPRISE.id).map(([pid]) => `<i style="background:${players.get(pid)?.color}"></i>`).join('')}</span>
      <span class="gbody"><span class="gname">Sorpresa</span><span class="gctl">🎲 Un juego al azar</span></span>
    </button>`;
  $('#games').innerHTML = surpriseTile + shown.map(([cat, title]) => (catFilter === 'all' ? `<h3 class="gcat">${title}</h3>` : '') + GAMES.filter(g => g.cat === cat).map(g => `
    <button class="game ${voteCount(g.id) ? 'voted' : ''} ${played.has(g.id) ? 'played' : ''}" data-id="${g.id}" style="--c:${g.color}" title="${esc(g.desc)}" ${nOn >= (g.minPlayers || 1) ? '' : 'disabled'}>
      <span class="band"><span class="emoji">${g.emoji}</span></span>
      <span class="votes">${[...votes].filter(([, v]) => v === g.id).map(([pid]) => `<i style="background:${players.get(pid)?.color}"></i>`).join('')}</span>
      <span class="gbody">
        <span class="gname">${esc(g.name)}</span>
        <span class="gctl">${ctl[g.controls] || ''}${g.minPlayers > 1 ? ` · mín. ${g.minPlayers}` : ''}${played.has(g.id) ? ` · <span class="gp">✓ jugado${played.get(g.id) > 1 ? ` ×${played.get(g.id)}` : ''}</span>` : ''}</span>
      </span>
    </button>`).join('')).join('');
  if (deciding) deciding.lastPick = null; // the cards were rebuilt: light the current one again
  fitGames();
  gamesBox.scrollTop = keep;
  lastInfo = '';
  updateVoteUI();
}

function drawLobbyBuddies(time) {
  const lead = topScorer();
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

// The game's card: name, emoji and what to do. e = seconds since it appeared (for the pop-in).
function drawIntro(c, e) {
  const k = ease.outBack(clamp01(e / 0.45));
  const w = Math.min(cw * 0.86, 940), h = 170;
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
  text(g, c.def.name, -w / 2 + 170, -44, 42, { fill: c.def.color, align: 'left', maxW: w - 200 });
  // the description on up to three lines, as big as fits
  let ds = 24, lines = wrap(g, c.def.desc, w - 200, ds, 600);
  while (lines.length > 3 && ds > 14) { ds -= 1; lines = wrap(g, c.def.desc, w - 200, ds, 600); }
  const lh = ds * 1.18, y0 = 26 - ((lines.length - 1) * lh) / 2 + (lines.length > 2 ? 6 : 0);
  lines.forEach((ln, i) => text(g, ln, -w / 2 + 170, y0 + i * lh, ds, { fill: '#5d5d75', stroke: null, align: 'left', weight: 600, maxW: w - 200 }));
  g.restore();
}

// ---------------------------------------------------------------- the 10-second tutorial
// Each game's controls, as steps a cartoon thumb acts out on a drawn phone while everybody gets ready.
// A game can give its own `tutorial: [{ do: 'stick' | 'press' | 'hold' | 'tap' | 'phone', text }]`;
// otherwise the steps come from its controls and its hint («Muévete · 💥 embiste»).
const STEP_T = 2.4;
function tutorialSteps(def) {
  if (def.tutorial) return def.tutorial;
  const parts = (def.hint || '').split('·').map(x => x.trim()).filter(Boolean);
  if (def.controls === 'stick') {
    const a = def.aLabel || 'A';
    const steps = parts.map(x => (x.includes(a) || /^pulsa/i.test(x)) ? { do: /mant[eé]n/i.test(x) ? 'hold' : 'press', text: x } : { do: 'stick', text: x });
    if (!steps.some(st => st.do === 'stick')) steps.unshift({ do: 'stick', text: 'Muévete con el joystick' });
    if (!steps.some(st => st.do !== 'stick')) steps.push({ do: 'press', text: `Pulsa ${a}` });
    return steps;
  }
  if (def.controls === 'tap') return [{ do: 'tap', text: `Toca ${def.tapLabel || 'el botón grande'}` }, ...parts.map(x => ({ do: 'tap', text: x }))];
  return [{ do: 'phone', text: 'Tu móvil te dice qué hacer en cada momento' }, ...parts.map(x => ({ do: 'phone', text: x }))];
}
const ICON = { stick: '🕹️', press: '👆', hold: '✋', tap: '👆', phone: '📱' };

function drawThumb(x, y, down) {
  g.save();
  g.translate(x + 14, y + (down ? 10 : 26));
  g.rotate(-0.5);
  g.fillStyle = '#f2c29b';
  g.beginPath(); g.ellipse(0, 22, 20, 34, 0, 0, Math.PI * 2); g.fill();
  g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#ffe3d3'; g.beginPath(); g.ellipse(0, 2, 11, 9, 0, 0, Math.PI * 2); g.fill(); // the nail
  g.restore();
}

function drawTutorial(def, e, cx, cy, H) {
  const steps = tutorialSteps(def);
  const i = Math.floor(e / STEP_T) % steps.length, u = (e % STEP_T) / STEP_T;
  const st = steps[i];
  const k = H / 200; // everything below is drawn for a 200 px tall panel
  g.save();
  g.translate(cx, cy);
  g.scale(k, k);
  const PW = 330, PH = 170, px = -380, py = -PH / 2;
  g.fillStyle = 'rgba(15,12,35,.72)'; roundRect(g, px - 24, -100, 890, 200, 28); g.fill(); // so the steps read over any game
  // the phone, on its side
  panel(g, px, py, PW, PH, 30, '#1d1d2b', 6);
  g.fillStyle = '#2d2a52'; roundRect(g, px + 18, py + 14, PW - 36, PH - 28, 16); g.fill();
  const sx = px + 95, sy = 0, ax = px + PW - 85, ay = 0;
  if (st.do === 'stick' || st.do === 'press' || st.do === 'hold') {
    // joystick on the left, the button on the right
    const kx = st.do === 'stick' ? Math.sin(u * Math.PI * 4) * 26 : 0, ky = st.do === 'stick' ? Math.sin(u * Math.PI * 2) * 10 : 0;
    g.fillStyle = 'rgba(255,255,255,.15)'; g.beginPath(); g.arc(sx, sy, 46, 0, Math.PI * 2); g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.5)'; g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(sx + kx, sy + ky, 22, 0, Math.PI * 2); g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    const down = st.do === 'press' ? (u > 0.25 && u < 0.4) || (u > 0.62 && u < 0.77) : st.do === 'hold' ? u > 0.2 && u < 0.8 : false;
    const r = down ? 38 : 42;
    if (down) { g.fillStyle = 'rgba(255,211,77,.35)'; g.beginPath(); g.arc(ax, ay, 56, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = def.color; g.beginPath(); g.arc(ax, ay, r, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    text(g, def.aLabel || 'A', ax, ay + 2, 34, { stroke: null });
    if (st.do === 'hold' && down) { g.strokeStyle = '#ffd34d'; g.lineWidth = 7; g.beginPath(); g.arc(ax, ay, 50, -Math.PI / 2, -Math.PI / 2 + ((u - 0.2) / 0.6) * Math.PI * 2); g.stroke(); }
    if (st.do === 'stick') drawThumb(sx + kx, sy + ky, true);
    else drawThumb(ax, ay, down);
  } else if (st.do === 'tap') {
    const down = (u * 6) % 1 < 0.35;
    const r = down ? 50 : 56;
    g.fillStyle = def.color; g.beginPath(); g.arc(px + PW / 2, 0, r, 0, Math.PI * 2); g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    text(g, '👆', px + PW / 2, 2, 34, { stroke: null });
    drawThumb(px + PW / 2, 0, down);
  } else {
    // a phone screen with something on it, and the thumb touching it
    g.fillStyle = 'rgba(255,255,255,.85)';
    for (let l = 0; l < 3; l++) { roundRect(g, px + 60, py + 40 + l * 32, (PW - 120) * (l === 2 ? 0.6 : 1), 18, 9); g.fill(); }
    drawThumb(px + PW / 2 + Math.sin(u * Math.PI * 2) * 40, 10, u % 0.5 < 0.15);
  }
  // the steps, the current one lit
  const lx = px + PW + 40, lh = Math.min(52, 180 / steps.length);
  steps.forEach((s2, j) => {
    const y = (j - (steps.length - 1) / 2) * lh;
    const on = j === i;
    if (on) { g.fillStyle = 'rgba(255,255,255,.95)'; roundRect(g, lx - 12, y - lh * 0.42, 470, lh * 0.84, 16); g.fill(); }
    text(g, `${ICON[s2.do]}  ${s2.text}`, lx, y + 1, Math.min(28, lh * 0.55), { fill: on ? INK : 'rgba(255,255,255,.75)', stroke: null, align: 'left', maxW: 450, weight: on ? 800 : 600 });
  });
  g.restore();
}

// Before the countdown: the card, how to play, and everybody's buddy with a ✓ once they press «¡Listo!».
function drawReady(c) {
  const e = READY_MAX - c.readyT;
  g.fillStyle = 'rgba(25,20,45,.6)';
  g.fillRect(0, 0, cw, ch);
  drawIntro(c, e);
  const th = Math.min(200, ch * 0.26, cw * 0.2);
  drawTutorial(c.def, e, cw / 2 - th * 0.2, ch * 0.5, th);
  const list = [...c.ids].map(id => players.get(id)).filter(Boolean);
  const n = list.length, size = Math.min(100, (cw * 0.9) / Math.max(1, n), ch * 0.13);
  const y = ch * 0.8, t = performance.now() / 1000;
  list.forEach((p, i) => {
    const x = cw / 2 + (i - (n - 1) / 2) * size;
    const ok = c.ready.has(p.pid);
    const hop = ok ? Math.max(0, Math.sin(t * 6 + i)) * 10 : 0;
    drawBuddy(g, x, y, size * 0.3, p.color, { t, seed: p.seed, style: p.style, img: p.img, mood: ok ? 'win' : p.conn ? 'focus' : 'sad', lift: hop, alpha: p.conn ? 1 : 0.4 });
    text(g, p.name, x, y + size * 0.22, Math.min(22, size * 0.18), { fill: p.color });
    text(g, ok ? '✅' : p.conn ? '⏳' : '💤', x, y - size * 0.95, Math.min(34, size * 0.28), { stroke: null });
  });
  const left = Math.max(0, Math.ceil(c.readyT));
  const nOk = list.filter(p => c.ready.has(p.pid)).length;
  text(g, `Pulsad ✋ «¡Listo!» en el móvil · ${nOk}/${n} listos · empieza en ${left} s`, cw / 2, ch * 0.94, Math.min(28, cw / 42), { fill: '#fff' });
}

function drawCountdown(c) {
  const e = COUNTDOWN - c.t + READY_MAX; // the card is already in place
  g.fillStyle = 'rgba(25,20,45,.5)';
  g.fillRect(0, 0, cw, ch);
  drawIntro(c, e);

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
    if (voteDeadline && Date.now() >= voteDeadline && !deciding) decide();
    if (deciding && Date.now() - deciding.t0 >= deciding.dur) startGame(deciding.winner.id);
    updateVoteUI();
  }
  if (mode === 'lobby') {
    drawLobbyBuddies(time);
    if (XMAS) drawLobbySnow(dt);
  }

  if (mode === 'game' && current) {
    if (current.phase === 'ready') {
      // everybody here pressed «¡Listo!» (or the wait ran out): 3, 2, 1
      current.readyT -= dt;
      const here = [...current.ids].filter(id => players.get(id)?.conn);
      if (current.readyT <= 0 || (here.length && here.every(id => current.ready.has(id)))) {
        current.phase = 'countdown';
        current.t = COUNTDOWN;
        lastTick = COUNTDOWN;
        sfx.tick();
        pushScreens();
      }
    } else if (current.phase === 'countdown') {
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
      if (current.finale) {
        current.finale.t += dt;
        try { current.inst.update(dt * 0.25); } catch {} // a game that already ended may not expect more updates
        if (current.finale.t >= FINALE) finishGame(current.finale.ranking);
      } else current.inst.update(dt);
    }
  }
  // finish() may have run inside update(), so check the mode again.
  if (mode === 'game' && current) {
    current.inst.draw(g, cw, ch);
    if (current.phase === 'ready') drawReady(current);
    else if (current.phase === 'countdown') drawCountdown(current);
    else if (current.goT > 0) drawGo(current);
    if (current.finale) drawFinale(current);
  } else if ((mode === 'results' || mode === 'final') && current?.scene) {
    current.scene.update(dt);
    current.scene.draw(g, cw, ch);
  }
  if (XMAS && mode !== 'lobby' && current && current.def?.snow !== false) {
    snow.update(dt);
    snow.draw(g, cw, ch);
  }
  if (mode !== 'lobby') text(g, `Sala ${code}`, cw - 20, ch - 22, 18, { align: 'right', fill: '#fff' });
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- wiring

$('#catTabs').addEventListener('click', e => {
  const tab = e.target.closest('.cat-tab');
  if (tab) setCat(tab.dataset.cat);
});
// drag the list with the mouse as on a phone; a real drag does not open the game under the pointer
let drag = null;
gamesBox.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) drag = { y: e.clientY, top: gamesBox.scrollTop, moved: false }; });
addEventListener('pointermove', e => {
  if (!drag) return;
  const dy = e.clientY - drag.y;
  if (Math.abs(dy) > 6) drag.moved = true;
  if (drag.moved) gamesBox.scrollTop = drag.top - dy;
});
addEventListener('pointerup', () => { if (drag?.moved) gamesBox.dataset.dragged = '1'; drag = null; });
$('#games').addEventListener('click', e => {
  if (gamesBox.dataset.dragged) { delete gamesBox.dataset.dragged; return; }
  const btn = e.target.closest('.game');
  if (btn && !btn.disabled) startGame(btn.dataset.id === SURPRISE.id ? surprisePick()?.id : btn.dataset.id);
});
$('#backBtn').addEventListener('click', () => {
  if (mode === 'game' && !confirm('¿Salir de este juego y volver al menú? No contará para la clasificación.')) return;
  toLobby();
});
$('#finalBtn').addEventListener('click', showFinal);
$('#teamBar').addEventListener('click', e => {
  if (e.target.id !== 'mixTeams' || mode !== 'lobby') return;
  shuffleTeams();
  sfx.whoosh();
  renderLobby();
  pushScreens();
});
$('#players').addEventListener('click', e => {
  const li = e.target.closest('.slot[data-pid]');
  const p = li && players.get(li.dataset.pid);
  if (p && confirm(`¿Sacar a ${p.name} de la sala?${p.score ? ` Perderá sus ${p.score} puntos.` : ''}`)) kick(p.pid);
});
function musicLabel() { $('#mus').textContent = music.on() ? '🎵 Música' : '🎵 Sin música'; $('#mus').classList.toggle('off', !music.on()); }
$('#mus').addEventListener('click', e => {
  e.stopPropagation();
  if (!audioReady()) { setSound(true); unlockAudio(); }
  music.set(!music.on());
  musicLabel();
});
musicLabel();
music.play();
$('#resetBtn').addEventListener('click', resetNight);

// The TV (often a laptop) must not go to sleep in the middle of the night: needs a first click or key.
let tvLock = null;
async function tvAwake() { try { if (!tvLock || tvLock.released) tvLock = await navigator.wakeLock?.request('screen'); } catch {} }
for (const ev of ['click', 'keydown']) document.addEventListener(ev, tvAwake);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tvAwake(); });

// ---------------------------------------------------------------- settings (⚙️)
function renderSettings() {
  $('#modeOpts').innerHTML = [[0, '👤 Cada uno por su cuenta'], [1, '👥 Por equipos (🔴 vs 🔵)']].map(([v, label]) => `<button data-team="${v}" class="${+teamMode === v ? 'on' : ''}">${label}</button>`).join('');
  $('#lenOpts').innerHTML = LENGTHS.map(([k, label]) => `<button data-len="${k}" class="${k === lengthKey ? 'on' : ''}">${label}</button>`).join('');
  $('#offCount').textContent = `${ALL_GAMES.length - off.size} de ${ALL_GAMES.length} activados`;
  $('#offList').innerHTML = CATS.map(([cat, title]) => `<h4>${title}</h4>` + ALL_GAMES.filter(g => g.cat === cat).map(g =>
    `<button data-off="${g.id}" class="${off.has(g.id) ? 'is-off' : ''}" style="--c:${g.color}"><span>${g.emoji}</span>${esc(g.name)}</button>`).join('')).join('');
}
function settingsChanged() {
  applySettings();
  for (const [pid, v] of votes) if (v !== SURPRISE.id && off.has(v)) votes.delete(pid);
  checkVotes();
  renderSettings();
  renderLobby();
  pushScreens();
}
$('#setBtn').addEventListener('click', () => { renderSettings(); $('#settings').classList.remove('hidden'); });
$('#setClose').addEventListener('click', () => $('#settings').classList.add('hidden'));
$('#settings').addEventListener('click', e => {
  if (e.target.id === 'settings') return $('#settings').classList.add('hidden');
  const tm = e.target.closest('[data-team]')?.dataset.team;
  if (tm !== undefined) {
    teamMode = tm === '1';
    localStorage.setItem('pp-teams', teamMode ? '1' : '0');
    syncTeams();
    return settingsChanged();
  }
  const len = e.target.closest('[data-len]')?.dataset.len;
  if (len) { lengthKey = len; return settingsChanged(); }
  const id = e.target.closest('[data-off]')?.dataset.off;
  if (id) { if (off.has(id)) off.delete(id); else if (off.size < ALL_GAMES.length - 1) off.add(id); return settingsChanged(); }
  if (e.target.id === 'allOn') { off.clear(); settingsChanged(); }
});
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
