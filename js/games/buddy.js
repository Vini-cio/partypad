// The players' characters: round, squishy buddies with blinking eyes and one accessory each.
import { INK, shade, star } from './gfx.js';
import { XMAS } from '../theme.js';

export const STYLES = ['sprout', 'antenna', 'ears', 'horn', 'bow', 'tuft', 'propeller', 'bunny'];

/**
 * Draws a buddy standing on (x, y), the point where its feet touch the ground.
 * o.t        time in seconds (blinking, propeller…)
 * o.lookX/Y  where the eyes look, -1..1
 * o.sq       squash/stretch: 1 normal, <1 squashed, >1 stretched
 * o.lift     height above the ground (jumps); the shadow stays down
 * o.walk     walking phase in radians (moves the feet), or 0
 * o.mood     happy | focus | win | sad | dizzy | ouch
 * o.style    accessory index (see STYLES)
 * o.crown    draws a crown
 * o.tilt     rotation in radians
 * o.img      a loaded <img> with the player's photo: it replaces the face
 * o.hat      'santa' or null (defaults to a Santa hat at Christmas)
 */
export function drawBuddy(g, x, y, r, color, o = {}) {
  const { t = 0, lookX = 0, lookY = 0, sq = 1, lift = 0, walk = 0, mood = 'happy', alpha = 1, style = 0, seed = 0, crown = false, tilt = 0, shadow = true, img = null } = o;
  const hat = o.hat === undefined ? (XMAS ? 'santa' : null) : o.hat;
  const photo = img && img.complete && img.naturalWidth ? img : null;
  const acc = STYLES[((style % STYLES.length) + STYLES.length) % STYLES.length];
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);

  if (shadow) {
    const k = Math.max(0.4, 1 - lift / (r * 5));
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.beginPath();
    g.ellipse(0, 0, r * 0.85 * k, r * 0.24 * k, 0, 0, Math.PI * 2);
    g.fill();
  }

  g.translate(0, -lift);
  g.rotate(tilt);
  g.scale(1 / Math.sqrt(sq), sq);

  const cy = -r * 1.08; // body centre
  const top = cy - r * 0.95;
  g.lineJoin = 'round';
  g.lineCap = 'round';

  // feet
  for (const s of [-1, 1]) {
    const up = walk ? Math.max(0, Math.sin(walk + (s > 0 ? Math.PI : 0))) * r * 0.22 : 0;
    g.beginPath();
    g.ellipse(s * r * 0.45, -r * 0.13 - up, r * 0.32, r * 0.19, 0, 0, Math.PI * 2);
    g.fillStyle = shade(color, -0.35);
    g.fill();
    g.lineWidth = r * 0.09;
    g.strokeStyle = INK;
    g.stroke();
  }

  // accessories behind the body
  if (acc === 'ears' || acc === 'bunny') {
    for (const s of [-1, 1]) {
      g.beginPath();
      if (acc === 'ears') {
        g.moveTo(s * r * 0.75, top + r * 0.45);
        g.lineTo(s * r * 0.6, top - r * 0.25);
        g.lineTo(s * r * 0.15, top + r * 0.1);
      } else {
        g.ellipse(s * r * 0.35, top - r * 0.3, r * 0.2, r * 0.6, s * 0.25, 0, Math.PI * 2);
      }
      g.closePath();
      g.fillStyle = color;
      g.fill();
      g.lineWidth = r * 0.1;
      g.strokeStyle = INK;
      g.stroke();
      if (acc === 'bunny') {
        g.beginPath();
        g.ellipse(s * r * 0.35, top - r * 0.27, r * 0.08, r * 0.38, s * 0.25, 0, Math.PI * 2);
        g.fillStyle = '#ffb3c8';
        g.fill();
      }
    }
  }

  // body
  const grd = g.createRadialGradient(-r * 0.35, cy - r * 0.45, r * 0.1, 0, cy, r * 1.15);
  grd.addColorStop(0, shade(color, 0.45));
  grd.addColorStop(0.55, color);
  grd.addColorStop(1, shade(color, -0.25));
  g.beginPath();
  g.ellipse(0, cy, r, r * 0.95, 0, 0, Math.PI * 2);
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = r * 0.1;
  g.strokeStyle = INK;
  g.stroke();
  if (photo) {
    // the photo, cropped to the body, inside a ring of the player's colour
    g.save();
    g.beginPath();
    g.ellipse(0, cy, r * 0.84, r * 0.8, 0, 0, Math.PI * 2);
    g.clip();
    const s = Math.max((r * 1.7) / photo.naturalWidth, (r * 1.62) / photo.naturalHeight);
    g.drawImage(photo, -photo.naturalWidth * s / 2, cy - photo.naturalHeight * s / 2, photo.naturalWidth * s, photo.naturalHeight * s);
    if (mood === 'dizzy' || mood === 'sad') { g.fillStyle = 'rgba(40,40,80,.35)'; g.fillRect(-r, cy - r, r * 2, r * 2); }
    g.restore();
    g.beginPath();
    g.ellipse(0, cy, r * 0.84, r * 0.8, 0, 0, Math.PI * 2);
    g.lineWidth = r * 0.06;
    g.strokeStyle = INK;
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,.6)';
  g.beginPath();
  g.ellipse(-r * 0.45, cy - r * 0.5, r * 0.2, r * 0.11, -0.7, 0, Math.PI * 2);
  g.fill();

  // accessories on top (a Santa hat replaces them)
  if (hat === 'santa') drawSantaHat(g, r, top, t);
  else drawTopAccessory(g, acc, r, top, color, t);
  if (photo) {
    if (crown) drawCrown(g, 0, top - (hat ? r * 0.55 : r * 0.05), r * 0.55, t);
    g.restore();
    return;
  }

  // face
  const fx = lookX * r * 0.14;
  const fy = cy + lookY * r * 0.1 - r * 0.05;
  const blink = mood !== 'dizzy' && mood !== 'win' && (t * 1 + seed * 0.37) % 3.6 < 0.13;
  g.strokeStyle = INK;
  g.fillStyle = INK;
  for (const s of [-1, 1]) {
    const ex = fx + s * r * 0.32, ey = fy - r * 0.12;
    g.lineWidth = r * 0.08;
    if (mood === 'dizzy') {
      g.beginPath();
      for (let a = 0; a < Math.PI * 3.5; a += 0.3) {
        const rr = r * 0.04 * a;
        g.lineTo(ex + Math.cos(a + t * 8) * rr, ey + Math.sin(a + t * 8) * rr);
      }
      g.stroke();
    } else if (mood === 'win') {
      g.beginPath();
      g.arc(ex, ey + r * 0.06, r * 0.13, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    } else if (blink) {
      g.beginPath();
      g.moveTo(ex - r * 0.13, ey);
      g.lineTo(ex + r * 0.13, ey);
      g.stroke();
    } else {
      const ey2 = mood === 'focus' ? r * 0.2 : r * 0.26;
      g.beginPath();
      g.ellipse(ex, ey, r * 0.19, ey2, 0, 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.fill();
      g.lineWidth = r * 0.06;
      g.stroke();
      const px = ex + lookX * r * 0.07, py = ey + lookY * r * 0.08 + r * 0.03;
      g.beginPath();
      g.arc(px, py, r * 0.11, 0, Math.PI * 2);
      g.fillStyle = INK;
      g.fill();
      g.beginPath();
      g.arc(px - r * 0.04, py - r * 0.05, r * 0.04, 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.fill();
      if (mood === 'focus') { // determined eyebrows
        g.beginPath();
        g.moveTo(ex - s * r * 0.2, ey - r * 0.32);
        g.lineTo(ex + s * r * 0.12, ey - r * 0.24);
        g.lineWidth = r * 0.08;
        g.stroke();
      }
    }
  }

  // cheeks
  g.fillStyle = 'rgba(255,110,150,.45)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(fx + s * r * 0.58, fy + r * 0.14, r * 0.15, r * 0.09, 0, 0, Math.PI * 2);
    g.fill();
  }

  // mouth
  const my = fy + r * 0.22;
  g.lineWidth = r * 0.075;
  g.strokeStyle = INK;
  g.beginPath();
  if (mood === 'win') {
    g.moveTo(fx - r * 0.2, my - r * 0.04);
    g.quadraticCurveTo(fx, my + r * 0.36, fx + r * 0.2, my - r * 0.04);
    g.closePath();
    g.fillStyle = '#7a1f2b';
    g.fill();
    g.stroke();
  } else if (mood === 'sad') {
    g.arc(fx, my + r * 0.14, r * 0.13, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
  } else if (mood === 'focus') {
    g.moveTo(fx - r * 0.1, my + r * 0.03);
    g.lineTo(fx + r * 0.1, my + r * 0.03);
    g.stroke();
  } else if (mood === 'ouch' || mood === 'dizzy') {
    g.ellipse(fx, my + r * 0.05, r * 0.08, r * 0.1, 0, 0, Math.PI * 2);
    g.fillStyle = '#7a1f2b';
    g.fill();
    g.stroke();
  } else {
    g.arc(fx, my - r * 0.06, r * 0.15, Math.PI * 0.18, Math.PI * 0.82);
    g.stroke();
  }

  if (crown) drawCrown(g, 0, top - (hat ? r * 0.55 : r * 0.05), r * 0.55, t);
  g.restore();
}

function drawSantaHat(g, r, top, t) {
  const sway = Math.sin(t * 2.5) * r * 0.08;
  g.lineWidth = r * 0.08;
  g.strokeStyle = INK;
  g.beginPath();
  g.moveTo(-r * 0.62, top + r * 0.32);
  g.quadraticCurveTo(-r * 0.3, top - r * 0.75, r * 0.55 + sway, top - r * 0.5);
  g.quadraticCurveTo(r * 0.35, top - r * 0.1, r * 0.62, top + r * 0.32);
  g.closePath();
  g.fillStyle = '#e8283b';
  g.fill();
  g.stroke();
  g.beginPath();
  g.ellipse(0, top + r * 0.34, r * 0.72, r * 0.18, 0, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.stroke();
  g.beginPath();
  g.arc(r * 0.58 + sway, top - r * 0.5, r * 0.16, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.stroke();
}

function drawTopAccessory(g, acc, r, top, color, t) {
  g.lineWidth = r * 0.09;
  g.strokeStyle = INK;
  if (acc === 'sprout') {
    g.beginPath();
    g.moveTo(0, top + r * 0.05);
    g.quadraticCurveTo(r * 0.05, top - r * 0.2, 0, top - r * 0.32);
    g.stroke();
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * r * 0.2, top - r * 0.36, r * 0.22, r * 0.11, s * -0.5, 0, Math.PI * 2);
      g.fillStyle = '#5ed16a';
      g.fill();
      g.stroke();
    }
  } else if (acc === 'antenna') {
    g.beginPath();
    g.moveTo(0, top + r * 0.05);
    g.lineTo(r * 0.12, top - r * 0.4);
    g.stroke();
    g.beginPath();
    g.arc(r * 0.12, top - r * 0.45, r * 0.15, 0, Math.PI * 2);
    g.fillStyle = shade(color, 0.5);
    g.fill();
    g.stroke();
  } else if (acc === 'horn') {
    g.beginPath();
    g.moveTo(-r * 0.15, top + r * 0.12);
    g.lineTo(0, top - r * 0.5);
    g.lineTo(r * 0.15, top + r * 0.12);
    g.closePath();
    g.fillStyle = '#ffe27a';
    g.fill();
    g.stroke();
  } else if (acc === 'bow') {
    const bx = r * 0.45, by = top + r * 0.2;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(bx + s * r * 0.32, by - r * 0.2);
      g.lineTo(bx + s * r * 0.32, by + r * 0.2);
      g.closePath();
      g.fillStyle = '#ff6fb5';
      g.fill();
      g.stroke();
    }
    g.beginPath();
    g.arc(bx, by, r * 0.1, 0, Math.PI * 2);
    g.fillStyle = '#ff3d97';
    g.fill();
    g.stroke();
  } else if (acc === 'tuft') {
    g.beginPath();
    g.moveTo(-r * 0.3, top + r * 0.15);
    g.lineTo(-r * 0.2, top - r * 0.25);
    g.lineTo(-r * 0.05, top + r * 0.05);
    g.lineTo(r * 0.08, top - r * 0.35);
    g.lineTo(r * 0.18, top + r * 0.05);
    g.lineTo(r * 0.35, top - r * 0.18);
    g.lineTo(r * 0.35, top + r * 0.2);
    g.closePath();
    g.fillStyle = shade(color, -0.2);
    g.fill();
    g.stroke();
  } else if (acc === 'propeller') {
    g.beginPath();
    g.ellipse(0, top + r * 0.22, r * 0.55, r * 0.35, 0, Math.PI, 0);
    g.closePath();
    g.fillStyle = '#3fa7ff';
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(0, top - r * 0.12);
    g.lineTo(0, top - r * 0.3);
    g.stroke();
    const k = Math.cos(t * 18);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * r * 0.25 * k, top - r * 0.32, Math.abs(r * 0.25 * k) + 1, r * 0.07, 0, 0, Math.PI * 2);
      g.fillStyle = s > 0 ? '#ffcc00' : '#ff5a5f';
      g.fill();
      g.stroke();
    }
  }
}

export function drawCrown(g, x, y, s, t = 0) {
  g.save();
  g.translate(x, y + Math.sin(t * 4) * s * 0.06);
  g.beginPath();
  g.moveTo(-s, 0);
  g.lineTo(-s, -s * 0.7);
  g.lineTo(-s * 0.5, -s * 0.3);
  g.lineTo(0, -s * 0.95);
  g.lineTo(s * 0.5, -s * 0.3);
  g.lineTo(s, -s * 0.7);
  g.lineTo(s, 0);
  g.closePath();
  g.fillStyle = '#ffd34d';
  g.fill();
  g.lineJoin = 'round';
  g.lineWidth = s * 0.16;
  g.strokeStyle = INK;
  g.stroke();
  g.beginPath();
  g.arc(0, -s * 0.3, s * 0.13, 0, Math.PI * 2);
  g.fillStyle = '#ff5a5f';
  g.fill();
  g.restore();
}

// Little stars circling over a stunned buddy's head.
export function drawDizzy(g, x, y, r, t) {
  for (let i = 0; i < 3; i++) {
    const a = t * 5 + (i * Math.PI * 2) / 3;
    star(g, x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.22, r * 0.18, '#ffe066', a);
  }
}
