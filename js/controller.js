// The phone: joins a room and works as a controller. It never runs game logic,
// it only shows the screen the TV asks for and sends taps / joystick moves back.
import { PREFIX, send, clamp } from './net.js';
import { drawBuddy } from './games/buddy.js';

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
let me = null; // { color, style, seed }
let mood = 'happy';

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

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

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
      send(conn, { t: 'join', pid, name: joinName });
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
      me = { color: msg.color, style: msg.style || 0, seed: msg.seed || 0 };
      $('#meName').textContent = msg.name;
      history.replaceState(null, '', `?c=${msg.code}`);
      break;
    case 'full':
      attempt++;
      showMsg('😕 La sala está llena', 'Máximo 8 jugadores', true);
      break;
    case 'vibrate':
      navigator.vibrate?.(msg.ms || 30);
      break;
    case 'screen':
      render(msg);
      break;
  }
}

function render(m) {
  stickReset();
  switch (m.screen) {
    case 'lobby':
      mood = 'happy';
      if (m.leader) {
        $('#lobbyText').textContent = 'Eres el anfitrión 👑 Elige un juego:';
        $('#gamePick').innerHTML = m.games.map(g => `<button data-game="${g.id}" style="--c:${g.color || '#fff'}"><span class="gi">${g.emoji}</span>${esc(g.name)}</button>`).join('');
      } else {
        $('#lobbyText').textContent = `Esperando a que ${m.leaderName} elija un juego…`;
        $('#gamePick').innerHTML = '';
      }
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
    case 'results': {
      const medal = ['🥇', '🥈', '🥉'][m.rank - 1];
      mood = m.rank === 1 ? 'win' : m.rank && m.rank > Math.ceil(m.of / 2) ? 'sad' : 'happy';
      $('#resRank').textContent = m.rank ? `${medal || ''} ${m.rank}º de ${m.of}` : 'Fin de la partida';
      $('#resLabel').textContent = m.rank ? `${m.label} · +${m.pts} pts` : '';
      $('#resLeader').classList.toggle('hidden', !m.leader);
      $('#againBtn').dataset.game = m.again || '';
      $('#resWait').textContent = m.leader ? '' : `Esperando a ${m.leaderName}…`;
      view('results');
      break;
    }
  }
}

// ---------------------------------------------------------------- join form

$('#codeIn').value = (params.get('c') || '').toUpperCase().slice(0, 4);
$('#nameIn').value = localStorage.getItem('pp-name') || '';
$('#codeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });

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
  if (b) send(conn, { t: 'start', game: b.dataset.game });
});
$('#againBtn').addEventListener('click', e => send(conn, { t: 'start', game: e.currentTarget.dataset.game }));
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

// ---------------------------------------------------------------- my buddy

function animateBuddy(now) {
  const t = now / 1000;
  const c = document.querySelector('.view:not(.hidden) .me-buddy');
  if (c) {
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (me) {
      const hop = mood === 'sad' ? 0 : Math.max(0, Math.sin(t * (mood === 'win' ? 6 : 3))) ** (mood === 'win' ? 1 : 6);
      drawBuddy(g, 120, 200, 70, me.color, {
        t, seed: me.seed, style: me.style, mood: mood === 'win' ? 'win' : mood, crown: mood === 'win',
        lift: hop * (mood === 'win' ? 40 : 26), sq: 1 + Math.sin(t * 4) * 0.03, lookX: Math.sin(t * 0.8) * 0.6, lookY: 0.2,
      });
    }
    c.classList.toggle('hidden', !me);
  }
  requestAnimationFrame(animateBuddy);
}
requestAnimationFrame(animateBuddy);

// ---------------------------------------------------------------- keep the screen on

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wakeLock?.released !== false && joinCode) keepAwake();
});

// No double-tap zoom or long-press menu while playing.
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });

if (typeof Peer === 'undefined') $('#joinErr').textContent = 'No se pudo cargar PeerJS (¿sin internet?).';
else if (params.get('c') && localStorage.getItem('pp-name')) $('#nameIn').focus();
