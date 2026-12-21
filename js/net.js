// Shared constants and helpers for the TV (host) and the phones (controllers).

// Every room is a PeerJS peer whose id is PREFIX + the 4-letter code.
// Change the prefix if you fork the project, so your rooms never collide with others.
export const PREFIX = 'partypad-v1-';

// No I/O/0/1 so a code is easy to read off the TV and type by hand.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export const MAX_PLAYERS = 8;

export const COLORS = ['#ff5a5f', '#3fa7ff', '#ffcc00', '#2ecc71', '#b46bff', '#ff8c42', '#00d1c1', '#ff6fb5'];

export function randomCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function send(conn, msg) {
  if (conn && conn.open) {
    try { conn.send(msg); } catch (e) { console.warn('send failed', e); }
  }
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
