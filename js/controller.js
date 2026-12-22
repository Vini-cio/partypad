// The phone: joins a room and works as a controller. It never runs game logic,
// it only shows the screen the TV asks for and sends taps, moves, drawings and answers back.
import { PREFIX, send, clamp } from './net.js';
import { drawBuddy, HATS, EXTRAS, cleanLook, setLook } from './games/buddy.js';
import { Snow } from './games/fx.js';
import { XMAS } from './theme.js';
import { unlockAudio, sfx, setSound, soundOn } from './audio.js';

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
let joined = false, kicked = false, autoTries = 0;
let stepTimer = null; // once in a room, a dropped connection retries by itself
const AUTO_TRIES = 8;
let joinCode = '';
let joinName = '';
let photo = localStorage.getItem('pp-photo') || '';
let me = null; // { color, style, seed, img }
let mood = 'happy';

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------------------------------------------------------------- no zoom
// iPhones ignore user-scalable=no, so a quick second tap would zoom the page in the middle of a game.
// Swallow double taps and pinch gestures (text fields keep working).
let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd < 350 && !e.target.closest?.('input, textarea')) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });

// ---------------------------------------------------------------- sound and vibration
// The phone makes its own little sounds (WebAudio, unlocked by the first touch) and vibrates. Android has
// navigator.vibrate; iPhone Safari does not, but since iOS 18 toggling a hidden switch gives a short haptic tap
// (only while the finger is on the screen, so it works for buttons, not for buzzes sent by the game).
const iosSwitch = (() => {
  if (navigator.vibrate) return null;
  const label = document.createElement('label');
  label.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0;pointer-events:none';
  label.innerHTML = '<input type="checkbox" switch>';
  document.addEventListener('DOMContentLoaded', () => document.body.append(label));
  if (document.body) document.body.append(label);
  return label;
})();
function buzz(ms) {
  if (navigator.vibrate) navigator.vibrate(ms);
  else iosSwitch?.click();
}
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, unlockAudio, { capture: true, passive: true });

// The controllers are made for a phone held sideways. Where the browser allows it (Android), joining
// goes full screen and locks landscape; elsewhere a tip asks to turn the phone once.
function goLandscape() {
  const el = document.documentElement;
  if (!screen.orientation?.lock || !el.requestFullscreen || matchMedia('(display-mode: fullscreen)').matches) return;
  el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation.lock('landscape')).catch(() => {});
}
// If the screen stays upright anyway (auto-rotate off, or an iPhone), the controller is drawn turned 90° (.rot)
// once joined, so the stick is always on the left and the button on the right and nobody keeps turning the phone.
// Only the screens where you type stay upright, because the phone keyboard opens upright.
const UPRIGHT_SCREENS = ['guess'];
let rotWanted = false, rotTipShown = false;
function applyRot() {
  const on = rotWanted && innerHeight > innerWidth;
  const body = document.body;
  if (on) {
    body.style.setProperty('--pw', `${innerWidth}px`);
    body.style.setProperty('--ph', `${innerHeight}px`);
  }
  if (on === body.classList.contains('rot')) return;
  body.classList.toggle('rot', on);
  stickReset();
  if (on && !rotTipShown) { rotTipShown = true; setTimeout(() => toast('🔄 Tumba el móvil para jugar'), 400); }
}
addEventListener('resize', applyRot);
addEventListener('orientationchange', () => setTimeout(applyRot, 200));
// Turned, the browser would scroll the long screens (lobby, votes…) the wrong way, so they scroll by hand:
// drag along the controller's own vertical; a drag does not count as a tap.
let drag = null;
document.addEventListener('pointerdown', e => {
  if (!document.body.classList.contains('rot')) return;
  const el = e.target.closest?.('.view');
  if (!el || el.scrollHeight <= el.clientHeight + 2) return;
  drag = { id: e.pointerId, el, y: localXY(e, el)[1], top: el.scrollTop, moved: false };
}, true);
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const dy = localXY(e, drag.el)[1] - drag.y;
  if (Math.abs(dy) > 10) drag.moved = true;
  if (drag.moved) drag.el.scrollTop = drag.top - dy;
}, true);
document.addEventListener('pointerup', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const moved = drag.moved;
  drag = null;
  if (moved) {
    const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
    document.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', stop, true), 400);
  }
}, true);
document.addEventListener('pointercancel', () => { drag = null; }, true);
// pointer position inside an element, in the element's own (possibly turned) frame
function localXY(e, el) {
  const r = el.getBoundingClientRect();
  return document.body.classList.contains('rot') ? [e.clientY - r.top, r.right - e.clientX] : [e.clientX - r.left, e.clientY - r.top];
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

// Square crop around the face area: a small JPEG (under ~12 KB), sent in pieces after joining.
async function decodeImage(file) {
  // createImageBitmap copes with big photos better and applies the EXIF rotation
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {}
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

async function loadPhoto(file) {
  if (!file) return;
  $('#joinErr').textContent = '';
  try {
    const img = await decodeImage(file);
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('empty');
    const side = Math.min(w, h);
    const sx = (w - side) / 2;
    const sy = (h - side) * 0.3; // portraits: faces sit in the upper part
    let out = '';
    for (const [S, q] of [[160, 0.75], [144, 0.65], [128, 0.55], [112, 0.5], [96, 0.45]]) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, S, S);
      g.drawImage(img, sx, sy, side, side, 0, 0, S, S);
      out = c.toDataURL('image/jpeg', q);
      if (out.length <= 12000) break;
    }
    img.close?.();
    if (!out.startsWith('data:image/jpeg') || out.length > 40000) throw new Error('bad');
    photo = out;
    localStorage.setItem('pp-photo', photo);
    showPhoto();
  } catch (e) {
    $('#joinErr').textContent = 'No se pudo leer esa foto. Prueba con otra o con la cámara.';
  }
}

// Sent after the TV says welcome, in pieces small enough for any phone's data channel.
function sendPhoto() {
  if (!photo || !conn) return;
  const id = Math.random().toString(36).slice(2, 8);
  const size = 6000;
  const n = Math.ceil(photo.length / size);
  for (let i = 0; i < n; i++) send(conn, { t: 'photo', id, i, n, d: photo.slice(i * size, (i + 1) * size) });
}

for (const id of ['#camIn', '#galIn']) $(id).addEventListener('change', e => { loadPhoto(e.target.files[0]); e.target.value = ''; });
$('#photoDel').addEventListener('click', () => {
  photo = '';
  localStorage.removeItem('pp-photo');
  showPhoto();
});

// ---------------------------------------------------------------- connection

let retryTimer = null;
function connect() {
  clearTimeout(retryTimer);
  kicked = false;
  const my = ++attempt;
  const fail = text => {
    if (my !== attempt) return; // an old attempt failing late must not hide the current one
    attempt++;
    if (kicked) return; // the TV took us out: keep saying so
    try { peer?.destroy(); } catch {}
    // already playing in this room: try again by itself a few times (screen locked, wifi blip…)
    if (joined && autoTries < AUTO_TRIES && !/No hay ninguna sala/.test(text)) {
      autoTries++;
      showMsg('🔄 Reconectando…', `Sala ${joinCode} · no pierdes tus puntos`);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => { if (document.visibilityState === 'visible') connect(); }, Math.min(6000, 800 * autoTries));
      return;
    }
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
      send(conn, { t: 'join', pid, name: joinName, noPhoto: !photo, look: myLook });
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
      joined = true;
      autoTries = 0;
      sessionStorage.setItem('pp-room', msg.code || joinCode);
      sendPhoto();
      document.documentElement.style.setProperty('--me', msg.color);
      me = { color: msg.color, style: msg.style || 0, seed: msg.seed || 0, img: photoImage() };
      setLook(me.color, myLook);
      $('#meName').textContent = msg.name;
      history.replaceState(null, '', `?c=${msg.code}${params.get('navidad') ? `&navidad=${params.get('navidad')}` : ''}`);
      break;
    case 'full':
      attempt++;
      showMsg('😕 La sala está llena', 'Máximo 8 jugadores', true);
      break;
    case 'vibrate':
      buzz(msg.ms || 30);
      if ((msg.ms || 30) >= 200) sfx.hit(); else sfx.bump();
      break;
    case 'kicked':
      // taken out of the room from the TV: no coming back by itself
      kicked = true;
      joined = false;
      sessionStorage.removeItem('pp-room');
      try { peer?.destroy(); } catch {}
      showMsg('🚪 Te han sacado de la sala', 'Puedes volver a entrar si quieres', true);
      break;
    case 'toast':
      toast(msg.text, msg.kind);
      if (msg.kind === 'no') sfx.fail();
      if (!$('#guess').classList.contains('hidden')) addGuessLog(msg.text, msg.kind);
      break;
    case 'screen':
      render(msg);
      break;
  }
}

let currentScreen = '';
let lobbyShownAt = 0;
// A little badge with my photo/colour and name on the game controllers.
function hud(on, game = '') {
  document.body.classList.toggle('has-hud', on);
  $('#hud').classList.toggle('hidden', !on);
  if (!on) return;
  $('#hudFace').style.backgroundImage = photo ? `url(${photo})` : '';
  $('#hudName').textContent = $('#meName').textContent || joinName || '';
  $('#hudGame').textContent = game;
}

// A sound (and a buzz) when something needs you: the game starts, it is your turn, you have to vote…
function screenSound(m, prev) {
  const controls = ['tap', 'stick', 'pads', 'draw'];
  if (controls.includes(m.screen) && !controls.includes(prev)) { sfx.go(); buzz(60); }
  else if (['vote', 'card', 'guess', 'ready'].includes(m.screen) && m.screen !== prev) { sfx.ping(); buzz(80); }
  else if (m.screen === 'results' && prev !== 'results' && !m.final) {
    if (m.rank === 1) sfx.fanfare(); else if (m.rank) sfx.finish();
    buzz(m.rank === 1 ? 300 : 80);
  } else if (m.screen === 'results' && m.final && prev !== 'results') sfx.fanfare();
}

let taps = 0;
function render(m) {
  stickReset();
  hud(['tap', 'stick', 'pads'].includes(m.screen), m.game || '');
  // leaving the typing screen with the keyboard still open (say, it is now your turn to act): close it and put
  // the page back in place, or iOS can leave it shifted and the new screen looks blank
  if (m.screen !== 'guess' && document.activeElement?.matches?.('input, textarea')) document.activeElement.blur();
  rotWanted = !m.upright && !UPRIGHT_SCREENS.includes(m.screen);
  applyRot();
  if (currentScreen !== m.screen && m.screen !== 'guess') window.scrollTo(0, 0);
  const same = currentScreen === m.screen;
  screenSound(m, currentScreen);
  currentScreen = m.screen;
  switch (m.screen) {
    case 'lobby':
      mood = 'happy';
      const sp = m.surprise;
      $('#gamePick').innerHTML = (sp ? `
        <button data-game="${sp.id}" class="surprise ${sp.id === m.myVote ? 'mine' : ''}" style="--c:${sp.color}">
          <span class="gi">${sp.emoji}</span>
          <span class="gn">${esc(sp.name)}<small>${sp.fresh ? `Uno al azar de los ${sp.fresh} sin jugar` : 'Uno al azar'}</small></span>
          ${sp.votes ? `<b class="gv">${sp.votes}</b>` : ''}
        </button>` : '') + [...(m.cats || [['social', '🎤 Para hablar y reír'], ['accion', '🕹️ De habilidad']]), [undefined, '']].map(([cat, title]) => {
        const known = (m.cats || []).map(c => c[0]);
        const list = m.games.filter(g => cat === undefined ? !known.includes(g.cat) && g.cat !== 'social' && g.cat !== 'accion' : g.cat === cat);
        return list.length ? (title ? `<h3 class="gcat">${title}</h3>` : '') + list.map(g => `
        <button data-game="${g.id}" class="${g.id === m.myVote ? 'mine' : ''}" style="--c:${g.color || '#fff'}" ${g.ok ? '' : 'disabled'}>
          <span class="gi">${g.emoji}</span>
          <span class="gn">${esc(g.name)}</span>
          ${g.ok ? (g.played ? `<small class="gp">✓ jugado${g.played > 1 ? ` ×${g.played}` : ''}</small>` : '') : `<small>mín. ${g.min} jugadores</small>`}
          ${g.votes ? `<b class="gv">${g.votes}</b>` : ''}
        </button>`).join('') : '';
      }).join('');
      if (!same) lobbyShownAt = Date.now();
      $('#lobbyFinal').classList.toggle('hidden', !m.canFinal);
      // team mode: which team you are on, and a button to change
      $('#teamBox').classList.toggle('hidden', !m.team);
      if (m.team) {
        const tm = m.team.names[m.team.mine], other = m.team.names[1 - m.team.mine];
        $('#teamBox').style.setProperty('--tc', tm.color);
        $('#teamName').textContent = `${tm.icon} Equipo ${tm.name} · 🏆 ${m.team.wins[m.team.mine]}–${m.team.wins[1 - m.team.mine]}`;
        $('#teamSwap').textContent = `Cambiar a ${other.icon}`;
      }
      lobbyState = m;
      startVoteClock(m.left);
      if (!same) $('#lobby').scrollTop = 0;
      view('lobby');
      break;
    case 'msg':
      showMsg(m.text, m.sub || '');
      break;
    case 'ready':
      $('#readyEmoji').textContent = m.emoji || '🎮';
      $('#readyName').textContent = m.name || '';
      $('#readyDesc').textContent = m.desc || '';
      $('#readyHow').textContent = m.how || '';
      // the same steps the TV acts out, lit one after the other
      if (!same || !$('#readySteps').children.length) {
        $('#readySteps').innerHTML = (m.steps || []).map(x => `<li>${esc(x)}</li>`).join('');
        clearInterval(stepTimer);
        let k = 0;
        const lit = () => [...$('#readySteps').children].forEach((li, j) => li.classList.toggle('on', j === k % Math.max(1, m.steps?.length || 1)));
        lit();
        stepTimer = setInterval(() => { k++; lit(); if (currentScreen !== 'ready') clearInterval(stepTimer); }, (m.stepT || 2.4) * 1000);
      }
      $('#readyBtn').disabled = !!m.done;
      $('#readyBtn').textContent = m.done ? '✅ ¡Listo!' : '✋ ¡Listo!';
      $('#readyCount').textContent = `${m.n || 0}/${m.of || 0} listos${m.done ? ' · esperando a los demás' : ''}`;
      view('ready');
      break;
    case 'tap':
      $('#tapLabel').textContent = m.label || '¡TOCA!';
      if (currentScreen !== 'tap' || !same) { taps = 0; $('#tapCount').textContent = ''; }
      view('tap');
      break;
    case 'stick':
      $('#aBtn').textContent = m.a || 'A';
      $('#aHint').textContent = (m.hint || '').split('·')[1]?.trim() || '';
      $('#stickHint').textContent = (m.hint || 'Arrastra para moverte').split('·')[0].trim();
      view('stick');
      break;
    case 'draw':
      $('#drawWord').textContent = m.word;
      startDrawTimer(m.time);
      view('draw');
      if (!same) clearBoard(false);
      sizeBoard();
      break;
    case 'guess': {
      $('#guessPrompt').textContent = m.prompt || '¿Qué es?';
      $('#guessHint').textContent = m.hint || '';
      const inp = $('#guessIn');
      inp.placeholder = m.placeholder || 'Escribe tu respuesta';
      inp.maxLength = m.long ? 140 : m.max || 40;
      const free = !!m.placeholder; // free text answers get normal autocorrect
      inp.setAttribute('autocorrect', free ? 'on' : 'off');
      inp.setAttribute('autocapitalize', free ? 'sentences' : 'off');
      inp.spellcheck = free;
      $('#guessBtn').textContent = m.button || 'Enviar';
      $('#guessForm').classList.toggle('long', !!m.long);
      if (!same) { $('#guessLog').innerHTML = ''; inp.value = ''; }
      view('guess');
      break;
    }
    case 'pads': {
      $('#padsTitle').textContent = m.title || '';
      $('#padsSub').textContent = m.sub || '';
      const grid = $('#padsGrid');
      grid.className = `pads${m.row ? ' row' : m.pads.length <= 2 ? ' two' : ''}${m.pads.every(p => !p.label) ? ' bare' : ''}${m.cols ? ' cols' : ''}`;
      grid.style.setProperty('--cols', m.cols || '');
      grid.dataset.lock = m.lock ? '1' : '';
      grid.innerHTML = m.pads.map((p, i) => `<button data-i="${i}" style="--c:${p.color}">${p.icon ? `<span class="pi">${p.icon}</span>` : ''}${esc(p.label || '')}</button>`).join('');
      if (!same) $('#pads').scrollTop = 0;
      view('pads');
      break;
    }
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
      $('#cardBox').classList.toggle('shown', !!m.open);
      $('#cardWord').classList.toggle('small', !!c && c.word.length > 16);
      const tl = c && c.list ? `<ul class="taboo-list">${c.list.map(x => `<li>🚫 ${esc(x)}</li>`).join('')}</ul>` : '';
      $('#cardSub').innerHTML = (c && c.sub ? esc(c.sub) : '') + tl;
      const bs = $('#cardBtns');
      bs.classList.toggle('hidden', !m.buttons);
      bs.innerHTML = (m.buttons || []).map(x => `<button data-k="${esc(x.k)}" style="--c:${x.color || '#3fa7ff'}">${esc(x.label)}</button>`).join('');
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
      $('#voteList').className = `vote-list${m.cols === 1 ? ' wide' : ''}`;
      $('#voteList').innerHTML = m.options.map(o => `<button data-id="${esc(o.id)}" style="--c:${o.color}">${m.cols === 1 ? '' : '<span class="dot"></span>'}${esc(o.name)}</button>`).join('');
      if (!same) $('#vote').scrollTop = 0;
      view('vote');
      break;
    case 'results': {
      const medal = ['🥇', '🥈', '🥉'][m.rank - 1];
      mood = m.rank === 1 ? 'win' : m.rank && m.rank > Math.ceil(m.of / 2) ? 'sad' : 'happy';
      if (m.final) {
        $('#resRank').textContent = m.text;
        $('#resLabel').textContent = m.sub || '';
        $('#menuBtn').textContent = '↩ Volver al menú';
        $('#finalPhoneBtn').classList.add('hidden');
        lockMenu(0);
      } else {
        $('#resRank').textContent = m.rank ? `${medal || ''} ${m.rank}º de ${m.of}` : 'Fin de la partida';
        $('#resLabel').textContent = (m.rank ? `${m.label} · +${m.pts} pts` : '') + (m.team ? ` · ${m.team.tie ? '🤝 Ronda empatada' : m.team.won ? `${m.team.icon} ¡Tu equipo gana la ronda!` : `${m.team.icon} Tu equipo pierde la ronda`}` : '');
        $('#finalPhoneBtn').classList.toggle('hidden', !m.canFinal);
        // the buttons stay locked for a few seconds so a player still mashing does not skip the results
        if (!same) { $('#menuBtn').textContent = '🗳️ Votar el siguiente juego'; lockMenu(m.wait ?? 6); }
      }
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
  goLandscape();
  connect();
});

$('#retry').addEventListener('click', () => { autoTries = 0; connect(); });
$('#change').addEventListener('click', () => { joined = false; sessionStorage.removeItem('pp-room'); view('join'); });

// ---------------------------------------------------------------- your look: a hat and an extra
const PREVIEW_COLOR = '#ff5a5f'; // before joining the TV has not given a colour yet
let myLook = cleanLook({ hat: localStorage.getItem('pp-hat') || (XMAS ? 'santa' : 'none'), extra: localStorage.getItem('pp-extra') || 'none' });
setLook(PREVIEW_COLOR, myLook);
function renderLook() {
  $('#hatPick').innerHTML = HATS.map(([id, icon, name]) => `<button data-hat="${id}" class="${myLook.hat === id ? 'on' : ''}"><span>${icon}</span>${name}</button>`).join('');
  $('#extraPick').innerHTML = EXTRAS.map(([id, icon, name]) => `<button data-extra="${id}" class="${myLook.extra === id ? 'on' : ''}"><span>${icon}</span>${name}</button>`).join('');
  $('#lookJoinIcons').textContent = `${HATS.find(h => h[0] === myLook.hat)?.[1] || ''}${myLook.extra !== 'none' ? EXTRAS.find(x => x[0] === myLook.extra)?.[1] : ''}`;
}
renderLook();
const openLook = () => { renderLook(); $('#lookPanel').classList.remove('hidden'); };
$('#lookJoin').addEventListener('click', openLook);
$('#lookLobby').addEventListener('click', openLook);
$('#lookDone').addEventListener('click', () => $('#lookPanel').classList.add('hidden'));
$('#lookPanel').addEventListener('click', e => {
  const b = e.target.closest('[data-hat],[data-extra]');
  if (!b) return;
  if (b.dataset.hat) myLook.hat = b.dataset.hat; else myLook.extra = b.dataset.extra;
  localStorage.setItem('pp-hat', myLook.hat);
  localStorage.setItem('pp-extra', myLook.extra);
  setLook(PREVIEW_COLOR, myLook);
  if (me) setLook(me.color, myLook);
  if (joined && conn?.open) send(conn, { t: 'look', look: myLook });
  buzz(15); sfx.click();
  renderLook();
});

// ---------------------------------------------------------------- lobby / results buttons

$('#readyBtn').addEventListener('click', () => {
  if ($('#readyBtn').disabled) return;
  $('#readyBtn').disabled = true;
  $('#readyBtn').textContent = '✅ ¡Listo!';
  buzz(30); sfx.click();
  send(conn, { t: 'ready' });
});

const sndLabel = () => { $('#phoneSnd').textContent = soundOn() ? '🔊' : '🔇'; };
sndLabel();
$('#phoneSnd').addEventListener('click', () => { setSound(!soundOn()); sndLabel(); sfx.click(); buzz(15); });

$('#gamePick').addEventListener('click', e => {
  const b = e.target.closest('button[data-game]');
  if (!b || b.disabled || Date.now() - lobbyShownAt < 1500) return;
  buzz(15); sfx.click();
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
$('#finalPhoneBtn').addEventListener('click', () => send(conn, { t: 'final' }));
$('#lobbyFinal').addEventListener('click', () => send(conn, { t: 'final' }));
$('#teamSwap').addEventListener('click', () => { send(conn, { t: 'team' }); buzz(15); sfx.click(); });
let menuTimer = null;
function lockMenu(secs) {
  clearInterval(menuTimer);
  const btns = [$('#menuBtn'), $('#finalPhoneBtn')];
  const end = Date.now() + secs * 1000;
  const tick = () => {
    const left = Math.ceil((end - Date.now()) / 1000);
    for (const b of btns) b.disabled = left > 0;
    if (!$('#menuBtn').textContent.startsWith('↩')) $('#menuBtn').textContent = left > 0 ? `⏳ Mira quién ha ganado… ${left}` : '🗳️ Votar el siguiente juego';
    if (left <= 0) clearInterval(menuTimer);
  };
  tick();
  if (secs > 0) menuTimer = setInterval(tick, 250);
}

// ---------------------------------------------------------------- tap button

$('#tapBtn').addEventListener('pointerdown', e => {
  e.preventDefault();
  send(conn, { t: 'in', k: 'tap' });
  buzz(12); sfx.click();
  const b = e.currentTarget;
  b.classList.remove('hit');
  void b.offsetWidth; // restart the animation
  b.classList.add('hit');
  taps++;
  $('#tapCount').textContent = taps > 1 ? `×${taps}` : '';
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
  [ox, oy] = localXY(e, zone);
  base.style.left = `${ox}px`;
  base.style.top = `${oy}px`;
  base.classList.remove('hidden');
  zone.classList.add('active');
  moveKnob(0, 0);
});
zone.addEventListener('pointermove', e => {
  if (e.pointerId !== stickId) return;
  const [x, y] = localXY(e, zone);
  let dx = x - ox, dy = y - oy;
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
  zone.classList.remove('active');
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

// games that need to know how long ✋ is held (pull a turrón) also get the release
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#aBtn').addEventListener(ev, () => send(conn, { t: 'in', k: 'aUp' }));
$('#aBtn').addEventListener('pointerdown', e => {
  e.preventDefault();
  send(conn, { t: 'in', k: 'a' });
  buzz(20); sfx.click();
  const b = e.currentTarget;
  b.classList.remove('hit');
  void b.offsetWidth;
  b.classList.add('hit');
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
  const [x, y] = localXY(e, board);
  return [Math.round(clamp(x / board.clientWidth, 0, 1) * 1000) / 1000, Math.round(clamp(y / board.clientHeight, 0, 1) * 1000) / 1000];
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
// iOS can leave the page shifted up after the keyboard closes: put it back
// iOS keeps the page shifted for a moment after the keyboard closes: put it back, and measure again once it settles
$('#guessIn').addEventListener('blur', () => { for (const ms of [50, 350, 900]) setTimeout(() => { window.scrollTo(0, 0); applyRot(); }, ms); });
$('#guessForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#guessIn').value.trim();
  if (!v) return;
  send(conn, { t: 'in', k: 'guess', text: v.slice(0, $('#guessIn').maxLength || 40) });
  $('#guessIn').value = '';
});

// ---------------------------------------------------------------- secret card and votes

const cardBox = $('#cardBox');
for (const ev of ['pointerdown']) cardBox.addEventListener(ev, e => { e.preventDefault(); cardBox.classList.add('open'); buzz(10); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) cardBox.addEventListener(ev, () => cardBox.classList.remove('open'));
$('#cardBtn').addEventListener('click', e => {
  const b = e.currentTarget;
  if (b.disabled) return;
  b.disabled = true;
  send(conn, { t: 'in', k: b.dataset.k });
});
$('#cardBtns').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]');
  if (!b || b.disabled) return;
  // short cooldown so a double tap does not count twice
  for (const x of $('#cardBtns').children) x.disabled = true;
  setTimeout(() => { for (const x of $('#cardBtns').children) x.disabled = false; }, 700);
  buzz(15); sfx.click();
  send(conn, { t: 'in', k: b.dataset.k });
});
$('#padsGrid').addEventListener('pointerdown', e => {
  const b = e.target.closest('button[data-i]');
  if (!b || b.disabled) return;
  e.preventDefault();
  const grid = $('#padsGrid');
  if (grid.dataset.lock) {
    for (const x of grid.children) x.disabled = true;
    b.classList.add('on');
  } else {
    b.classList.add('hit');
    setTimeout(() => b.classList.remove('hit'), 140);
  }
  buzz(20); sfx.click();
  send(conn, { t: 'in', k: 'pad', i: +b.dataset.i });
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
  if (!$('#lookPanel').classList.contains('hidden')) {
    const lc = $('#lookPrev'), lg = lc.getContext('2d');
    lg.clearRect(0, 0, lc.width, lc.height);
    drawBuddy(lg, 120, 205, 66, me?.color || PREVIEW_COLOR, { t, seed: me?.seed || 0, style: me?.style || 0, img: me?.img || null, mood: 'win', lift: Math.max(0, Math.sin(t * 4)) ** 4 * 18 });
  }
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
      // the canvas's own size, so the flakes stay round when the controller is turned (.rot)
      const w = snowCanvas.clientWidth || innerWidth, h = snowCanvas.clientHeight || innerHeight;
      if (snowCanvas.width !== w || snowCanvas.height !== h) { snowCanvas.width = w; snowCanvas.height = h; }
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
  if (document.visibilityState !== 'visible') return;
  if (wakeLock?.released !== false && joinCode) keepAwake();
  // back from a locked screen or another app with the connection gone: reconnect straight away
  if (joined && !conn?.open) { autoTries = 0; connect(); }
});

// No long-press menu while playing.
document.addEventListener('contextmenu', e => e.preventDefault());

if (typeof Peer === 'undefined') $('#joinErr').textContent = 'No se pudo cargar PeerJS (¿sin internet?).';
// reloaded while in a room (same tab): straight back in, with the same player
else if (params.get('c') && sessionStorage.getItem('pp-room') === params.get('c').toUpperCase() && localStorage.getItem('pp-name')) {
  joinCode = params.get('c').toUpperCase();
  joinName = localStorage.getItem('pp-name').slice(0, 14);
  joined = true;
  keepAwake();
  connect();
} else if (params.get('c') && localStorage.getItem('pp-name')) $('#nameIn').focus();
