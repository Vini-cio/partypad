// The phone: joins a room and works as a controller. It never runs game logic,
// it only shows the screen the TV asks for and sends taps, moves, drawings and answers back.
import { PREFIX, send, clamp } from './net.js';
import { drawBuddy } from './games/buddy.js';
import { Snow } from './games/fx.js';
import { XMAS } from './theme.js';

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);

// A stable id per phone, so a reload puts you back in the room with your colour and points.
const pid = localStorage.getItem('pp-pid') || (() => {
  const id = (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
  localStorage.setItem('pp-pid', id);
  return id;
})();

let peer = null;
let conn = null;
let attempt = 0;
let joinCode = '';
let joinName = '';
let photo = localStorage.getItem('pp-photo') || '';
let me = null; // { color, style, seed, img }
let mood = 'happy';

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------------------------------------------------------------- views

function view(id) {
  for (const el of document.querySelectorAll('.view')) el.classList.toggle('hidden', el.id !== id);
}

function showMsg(text, sub = '', retry = false) {
  mood = retry ? 'sad' : 'happy';
  $('#msgText').textContent = text;
  $('#msgSub').textContent = sub;
  $('#retryBox').classList.toggle('hidden', !retry);
  view('msg');
}

let toastTimer = null;
function toast(text, kind = '') {
  const el = $('#toast');
  el.textContent = text;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

// ---------------------------------------------------------------- photo

function photoImage() {
  if (!photo) return null;
  const img = new Image();
  img.src = photo;
  return img;
}

function showPhoto() {
  const prev = $('#photoPrev');
  prev.style.backgroundImage = photo ? `url(${photo})` : '';
  prev.textContent = photo ? '' : '🙂';
  $('#photoDel').classList.toggle('hidden', !photo);
}

// Square crop around the face area, 160 px JPEG: about 10 KB, sent once on joining.
async function loadPhoto(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const S = 160;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) * 0.3; // portraits: faces sit in the upper part
    c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, S, S);
    photo = c.toDataURL('image/jpeg', 0.75);
    localStorage.setItem('pp-photo', photo);
    showPhoto();
  } catch (e) {
    $('#joinErr').textContent = 'No se pudo leer la foto.';
  } finally {
    URL.revokeObjectURL(url);
  }
}

$('#camIn').addEventListener('change', e => loadPhoto(e.target.files[0]));
$('#galIn').addEventListener('change', e => loadPhoto(e.target.files[0]));
$('#photoDel').addEventListener('click', () => {
  photo = '';
  localStorage.removeItem('pp-photo');
  showPhoto();
});

// ---------------------------------------------------------------- connection

function connect() {
  const my = ++attempt;
  const fail = text => {
    if (my !== attempt) return; // an old attempt failing late must not hide the current one
    attempt++;
    try { peer?.destroy(); } catch {}
    showMsg('😕 ' + text, `Sala ${joinCode}`, true);
  };

  showMsg('Conectando…', `Sala ${joinCode}`);
  try { peer?.destroy(); } catch {}
  peer = new Peer({ debug: 1 });
  const timeout = setTimeout(() => fail('No se pudo conectar con la tele.'), 15000);

  peer.on('open', () => {
    conn = peer.connect(PREFIX + joinCode, { reliable: true, serialization: 'json' });
    conn.on('open', () => {
      clearTimeout(timeout);
      send(conn, { t: 'join', pid, name: joinName, photo });
    });
    conn.on('data', onData);
    conn.on('close', () => fail('Se perdió la conexión con la tele.'));
  });
  peer.on('error', e => {
    clearTimeout(timeout);
    if (e.type === 'peer-unavailable') fail(`No hay ninguna sala ${joinCode}. Revisa el código de la tele.`);
    else fail(`Error de conexión (${e.type}).`);
  });
}

function onData(msg) {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.t) {
    case 'welcome':
      document.documentElement.style.setProperty('--me', msg.color);
      me = { color: msg.color, style: msg.style || 0, seed: msg.seed || 0, img: photoImage() };
      $('#meName').textContent = msg.name;
      history.replaceState(null, '', `?c=${msg.code}${params.get('navidad') ? `&navidad=${params.get('navidad')}` : ''}`);
      break;
    case 'full':
      attempt++;
      showMsg('😕 La sala está llena', 'Máximo 8 jugadores', true);
      break;
    case 'vibrate':
      navigator.vibrate?.(msg.ms || 30);
      break;
    case 'toast':
      toast(msg.text, msg.kind);
      if (!$('#guess').classList.contains('hidden')) addGuessLog(msg.text, msg.kind);
      break;
    case 'screen':
      render(msg);
      break;
  }
}

let currentScreen = '';
function render(m) {
  stickReset();
  const same = currentScreen === m.screen;
  currentScreen = m.screen;
  switch (m.screen) {
    case 'lobby':
      mood = 'happy';
      $('#gamePick').innerHTML = m.games.map(g => `
        <button data-game="${g.id}" class="${g.id === m.myVote ? 'mine' : ''}" style="--c:${g.color || '#fff'}" ${g.ok ? '' : 'disabled'}>
          <span class="gi">${g.emoji}</span>
          <span class="gn">${esc(g.name)}</span>
          ${g.ok ? '' : `<small>mín. ${g.min} jugadores</small>`}
          ${g.votes ? `<b class="gv">${g.votes}</b>` : ''}
        </button>`).join('');
      lobbyState = m;
      startVoteClock(m.left);
      if (!same) $('#lobby').scrollTop = 0;
      view('lobby');
      break;
    case 'msg':
      showMsg(m.text, m.sub || '');
      break;
    case 'tap':
      $('#tapLabel').textContent = m.label || '¡TOCA!';
      view('tap');
      break;
    case 'stick':
      $('#aBtn').textContent = m.a || 'A';
      $('#stickHint').textContent = m.hint || 'Arrastra para moverte';
      view('stick');
      break;
    case 'draw':
      $('#drawWord').textContent = m.word;
      startDrawTimer(m.time);
      view('draw');
      if (!same) clearBoard(false);
      sizeBoard();
      break;
    case 'guess':
      $('#guessPrompt').textContent = m.prompt || '¿Qué es?';
      $('#guessHint').textContent = m.hint || '';
      if (!same) $('#guessLog').innerHTML = '';
      view('guess');
      break;
    case 'card': {
      $('#cardTitle').textContent = m.title || '';
      const c = m.card;
      $('#cardBox').classList.toggle('hidden', !c);
      if (c) {
        $('#cardLabel').textContent = c.label;
        $('#cardWord').textContent = c.word;
        $('#cardSub').textContent = c.sub || '';
        $('#cardBox').style.setProperty('--card', c.color || '#1f9d55');
      }
      $('#cardNote').textContent = m.sub || '';
      const b = $('#cardBtn');
      b.classList.toggle('hidden', !m.button);
      if (m.button) {
        b.textContent = m.button.label;
        b.dataset.k = m.button.k;
        b.disabled = false;
      }
      view('card');
      break;
    }
    case 'vote':
      $('#voteTitle').textContent = m.title || '¿A quién votas?';
      $('#voteList').innerHTML = m.options.map(o => `<button data-id="${esc(o.id)}" style="--c:${o.color}"><span class="dot"></span>${esc(o.name)}</button>`).join('');
      view('vote');
      break;
    case 'results': {
      const medal = ['🥇', '🥈', '🥉'][m.rank - 1];
      mood = m.rank === 1 ? 'win' : m.rank && m.rank > Math.ceil(m.of / 2) ? 'sad' : 'happy';
      $('#resRank').textContent = m.rank ? `${medal || ''} ${m.rank}º de ${m.of}` : 'Fin de la partida';
      $('#resLabel').textContent = m.rank ? `${m.label} · +${m.pts} pts` : '';
      $('#resLeader').classList.remove('hidden');
      $('#resWait').textContent = '';
      view('results');
      break;
    }
  }
}

// ---------------------------------------------------------------- join form

$('#codeIn').value = (params.get('c') || '').toUpperCase().slice(0, 4);
$('#nameIn').value = localStorage.getItem('pp-name') || '';
$('#codeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
showPhoto();

$('#joinForm').addEventListener('submit', e => {
  e.preventDefault();
  const c = $('#codeIn').value.trim().toUpperCase();
  const n = $('#nameIn').value.trim();
  if (c.length !== 4) return void ($('#joinErr').textContent = 'El código tiene 4 letras.');
  if (!n) return void ($('#joinErr').textContent = 'Escribe tu nombre.');
  $('#joinErr').textContent = '';
  joinCode = c;
  joinName = n.slice(0, 14);
  localStorage.setItem('pp-name', joinName);
  keepAwake();
  connect();
});

$('#retry').addEventListener('click', connect);
$('#change').addEventListener('click', () => view('join'));

// ---------------------------------------------------------------- lobby / results buttons

$('#gamePick').addEventListener('click', e => {
  const b = e.target.closest('button[data-game]');
  if (!b || b.disabled) return;
  navigator.vibrate?.(15);
  send(conn, { t: 'vote', game: b.dataset.game });
});

// Lobby status line: who has voted and the countdown, ticking locally between updates from the TV.
let lobbyState = null, voteEnd = 0, voteTimer = null;
function startVoteClock(left) {
  voteEnd = left == null ? 0 : performance.now() + left * 1000;
  clearInterval(voteTimer);
  paintVoteLine();
  if (voteEnd) voteTimer = setInterval(paintVoteLine, 250);
}
function paintVoteLine() {
  const m = lobbyState;
  if (!m) return;
  const mine = m.games.find(g => g.id === m.myVote);
  let line = mine ? `Has votado ${mine.emoji} ${mine.name} (toca otro para cambiar)` : '🗳️ Vota el siguiente juego';
  if (voteEnd) line += ` · ${m.voted}/${m.total} · ⏱ ${Math.max(0, Math.ceil((voteEnd - performance.now()) / 1000))}`;
  $('#lobbyText').textContent = line;
}
$('#menuBtn').addEventListener('click', () => send(conn, { t: 'menu' }));

// ---------------------------------------------------------------- tap button

$('#tapBtn').addEventListener('pointerdown', e => {
  e.preventDefault();
  send(conn, { t: 'in', k: 'tap' });
  navigator.vibrate?.(12);
  const b = e.currentTarget;
  b.classList.remove('hit');
  void b.offsetWidth; // restart the animation
  b.classList.add('hit');
});

// ---------------------------------------------------------------- joystick

const zone = $('#stickZone');
const base = $('#stickBase');
const knob = $('#stickKnob');
const RADIUS = 70;
let stickId = null, ox = 0, oy = 0, sx = 0, sy = 0, lastX = 0, lastY = 0;

zone.addEventListener('pointerdown', e => {
  if (stickId !== null) return;
  stickId = e.pointerId;
  zone.setPointerCapture(e.pointerId);
  const r = zone.getBoundingClientRect();
  ox = e.clientX - r.left;
  oy = e.clientY - r.top;
  base.style.left = `${ox}px`;
  base.style.top = `${oy}px`;
  base.classList.remove('hidden');
  moveKnob(0, 0);
});
zone.addEventListener('pointermove', e => {
  if (e.pointerId !== stickId) return;
  const r = zone.getBoundingClientRect();
  let dx = e.clientX - r.left - ox, dy = e.clientY - r.top - oy;
  const d = Math.hypot(dx, dy);
  if (d > RADIUS) { dx *= RADIUS / d; dy *= RADIUS / d; }
  moveKnob(dx, dy);
});
for (const ev of ['pointerup', 'pointercancel']) {
  zone.addEventListener(ev, e => { if (e.pointerId === stickId) stickReset(); });
}

function moveKnob(dx, dy) {
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  sx = clamp(dx / RADIUS, -1, 1);
  sy = clamp(dy / RADIUS, -1, 1);
}

function stickReset() {
  stickId = null;
  base.classList.add('hidden');
  sx = sy = 0;
}

// Send the stick at most ~25 times a second, and only when it changed.
setInterval(() => {
  if ($('#stick').classList.contains('hidden')) return;
  const qx = Math.round(sx * 20) / 20, qy = Math.round(sy * 20) / 20;
  if (qx === lastX && qy === lastY) return;
  lastX = qx; lastY = qy;
  send(conn, { t: 'in', k: 'stick', x: qx, y: qy });
}, 40);

$('#aBtn').addEventListener('pointerdown', e => {
  e.preventDefault();
  send(conn, { t: 'in', k: 'a' });
  navigator.vibrate?.(20);
});

// ---------------------------------------------------------------- drawing board (Pinturillo)

const COLORS = ['#1d1d2b', '#e8283b', '#2ecc71', '#1f7a4d', '#3fa7ff', '#ffcc00', '#ff8c42', '#8b5a2b', '#b46bff', '#ff6fb5', '#ffffff'];
const SIZES = [0.008, 0.018, 0.04];
const board = $('#drawCanvas');
const bg = board.getContext('2d');
let penColor = COLORS[0], penSize = SIZES[1], strokeId = 0, drawing = null, pending = [], strokes = [];

$('#palette').innerHTML = COLORS.map((c, i) => `<button data-c="${c}" class="${i ? '' : 'on'}" style="--c:${c}" aria-label="color">${c === '#ffffff' ? '🧽' : ''}</button>`).join('');
$('#palette').addEventListener('click', e => {
  const b = e.target.closest('button[data-c]');
  if (!b) return;
  penColor = b.dataset.c;
  for (const x of $('#palette').children) x.classList.toggle('on', x === b);
});
$('#sizes').addEventListener('click', e => {
  const b = e.target.closest('button[data-s]');
  if (!b) return;
  penSize = SIZES[+b.dataset.s];
  for (const x of $('#sizes').querySelectorAll('[data-s]')) x.classList.toggle('on', x === b);
});
$('#undoBtn').addEventListener('click', () => {
  strokes.pop();
  redraw();
  send(conn, { t: 'in', k: 'undo' });
});
$('#clearBtn').addEventListener('click', () => clearBoard(true));

function sizeBoard() {
  const wrap = $('#boardWrap');
  const avail = wrap.clientHeight;
  const w = Math.min(wrap.clientWidth, avail * 4 / 3);
  board.style.width = `${w}px`;
  board.style.height = `${w * 3 / 4}px`;
  const dpr = Math.min(2, devicePixelRatio || 1);
  board.width = Math.round(w * dpr);
  board.height = Math.round(w * 3 / 4 * dpr);
  redraw();
}
addEventListener('resize', () => { if (!$('#draw').classList.contains('hidden')) sizeBoard(); });

function clearBoard(tell) {
  strokes = [];
  drawing = null;
  pending = [];
  redraw();
  if (tell) send(conn, { t: 'in', k: 'clear' });
}

function redraw() {
  bg.fillStyle = '#fff';
  bg.fillRect(0, 0, board.width, board.height);
  for (const s of strokes) paint(s, 0);
}

function paint(s, from) {
  const W = board.width, H = board.height, p = s.pts;
  bg.strokeStyle = bg.fillStyle = s.c;
  bg.lineWidth = s.w * W;
  bg.lineCap = bg.lineJoin = 'round';
  if (p.length === 2) {
    bg.beginPath();
    bg.arc(p[0] * W, p[1] * H, (s.w * W) / 2, 0, Math.PI * 2);
    bg.fill();
    return;
  }
  bg.beginPath();
  const st = Math.max(0, from - 2);
  bg.moveTo(p[st] * W, p[st + 1] * H);
  for (let i = st + 2; i < p.length; i += 2) bg.lineTo(p[i] * W, p[i + 1] * H);
  bg.stroke();
}

function boardPoint(e) {
  const r = board.getBoundingClientRect();
  return [Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * 1000) / 1000, Math.round(clamp((e.clientY - r.top) / r.height, 0, 1) * 1000) / 1000];
}

board.addEventListener('pointerdown', e => {
  e.preventDefault();
  board.setPointerCapture(e.pointerId);
  const [x, y] = boardPoint(e);
  drawing = { id: ++strokeId, c: penColor, w: penSize, pts: [x, y] };
  strokes.push(drawing);
  paint(drawing, 0);
  send(conn, { t: 'in', k: 'stroke', id: drawing.id, c: drawing.c, w: drawing.w, p: [x, y] });
});
board.addEventListener('pointermove', e => {
  if (!drawing) return;
  const [x, y] = boardPoint(e);
  const n = drawing.pts.length;
  if (Math.abs(drawing.pts[n - 2] - x) + Math.abs(drawing.pts[n - 1] - y) < 0.004) return;
  drawing.pts.push(x, y);
  pending.push(x, y);
  paint(drawing, n);
});
for (const ev of ['pointerup', 'pointercancel']) board.addEventListener(ev, () => { flushStroke(); drawing = null; });

function flushStroke() {
  if (!drawing || !pending.length) return;
  send(conn, { t: 'in', k: 'pts', id: drawing.id, p: pending });
  pending = [];
}
setInterval(flushStroke, 60);

let drawEnd = 0, drawTimer = null;
function startDrawTimer(sec) {
  drawEnd = performance.now() + (sec || 0) * 1000;
  clearInterval(drawTimer);
  const tick = () => { $('#drawTime').textContent = `⏱ ${Math.max(0, Math.ceil((drawEnd - performance.now()) / 1000))}`; };
  tick();
  drawTimer = setInterval(tick, 500);
}

// ---------------------------------------------------------------- guess box

function addGuessLog(text, kind) {
  const li = document.createElement('li');
  li.textContent = text;
  li.className = kind || '';
  $('#guessLog').prepend(li);
  while ($('#guessLog').children.length > 5) $('#guessLog').lastChild.remove();
}
$('#guessForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#guessIn').value.trim();
  if (!v) return;
  send(conn, { t: 'in', k: 'guess', text: v.slice(0, 40) });
  $('#guessIn').value = '';
});

// ---------------------------------------------------------------- secret card and votes

const cardBox = $('#cardBox');
for (const ev of ['pointerdown']) cardBox.addEventListener(ev, e => { e.preventDefault(); cardBox.classList.add('open'); navigator.vibrate?.(10); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) cardBox.addEventListener(ev, () => cardBox.classList.remove('open'));
$('#cardBtn').addEventListener('click', e => {
  const b = e.currentTarget;
  if (b.disabled) return;
  b.disabled = true;
  send(conn, { t: 'in', k: b.dataset.k });
});
$('#voteList').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]');
  if (!b) return;
  for (const x of $('#voteList').children) x.disabled = true;
  b.classList.add('on');
  send(conn, { t: 'in', k: 'vote', id: b.dataset.id });
});

// ---------------------------------------------------------------- my buddy and snow

const snow = XMAS ? new Snow(50, 0.8) : null;
const snowCanvas = $('#snowfx');
let lastFrame = performance.now();
function animate(now) {
  const t = now / 1000;
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const c = document.querySelector('.view:not(.hidden) .me-buddy');
  if (c) {
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (me) {
      const hop = mood === 'sad' ? 0 : Math.max(0, Math.sin(t * (mood === 'win' ? 6 : 3))) ** (mood === 'win' ? 1 : 6);
      drawBuddy(g, 120, 205, 66, me.color, {
        t, seed: me.seed, style: me.style, img: me.img, mood, crown: mood === 'win',
        lift: hop * (mood === 'win' ? 40 : 26), sq: 1 + Math.sin(t * 4) * 0.03, lookX: Math.sin(t * 0.8) * 0.6, lookY: 0.2,
      });
    }
    c.classList.toggle('hidden', !me);
  }
  if (snow) {
    const busy = !$('#draw').classList.contains('hidden');
    snowCanvas.classList.toggle('hidden', busy);
    if (!busy) {
      const w = innerWidth, h = innerHeight;
      if (snowCanvas.width !== w) { snowCanvas.width = w; snowCanvas.height = h; }
      const sg = snowCanvas.getContext('2d');
      sg.clearRect(0, 0, w, h);
      snow.update(dt);
      snow.draw(sg, w, h);
    }
  }
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);

// ---------------------------------------------------------------- keep the screen on

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wakeLock?.released !== false && joinCode) keepAwake();
});

// No long-press menu while playing.
document.addEventListener('contextmenu', e => e.preventDefault());

if (typeof Peer === 'undefined') $('#joinErr').textContent = 'No se pudo cargar PeerJS (¿sin internet?).';
else if (params.get('c') && localStorage.getItem('pp-name')) $('#nameIn').focus();
