// Juice: particles, confetti, pop-up texts, screen shake and flashes.
import { star, text, ease, clamp01 } from './gfx.js';

const CONFETTI = ['#ff5a5f', '#3fa7ff', '#ffcc00', '#2ecc71', '#b46bff', '#ff8c42', '#00d1c1', '#ff6fb5'];

export class FX {
  constructor() {
    this.parts = [];
    this.texts = [];
    this.shakeT = 0;
    this.shakeDur = 1;
    this.shakeMag = 0;
    this.flashT = 0;
    this.flashDur = 1;
    this.flashColor = '#fff';
  }

  burst(x, y, o = {}) {
    const { n = 12, colors = ['#fff'], speed = 260, size = 7, life = 0.7, gravity = 500, shape = 'circle', spread = Math.PI * 2, angle = 0, drag = 1.5 } = o;
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const s = speed * (0.35 + Math.random() * 0.85);
      const l = life * (0.6 + Math.random() * 0.6);
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l,
        size: size * (0.6 + Math.random() * 0.8), color: colors[(Math.random() * colors.length) | 0],
        shape, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, gravity, drag,
      });
    }
  }

  dust(x, y, dir = 0, n = 5) {
    this.burst(x, y, { n, colors: ['#ffffffcc', '#f3e6d0cc'], speed: 120, size: 9, life: 0.45, gravity: -60, angle: dir, spread: 1.6, drag: 4 });
  }

  sparkle(x, y, color = '#ffe066', n = 10) {
    this.burst(x, y, { n, colors: [color, '#fff'], speed: 280, size: 9, life: 0.6, gravity: 200, shape: 'star' });
  }

  confetti(w, n = 140) {
    for (let i = 0; i < n; i++) {
      const l = 3 + Math.random() * 2;
      this.parts.push({
        x: Math.random() * w, y: -20 - Math.random() * 400, vx: (Math.random() - 0.5) * 120, vy: 80 + Math.random() * 160,
        life: l, max: l, size: 10 + Math.random() * 8, color: CONFETTI[(Math.random() * CONFETTI.length) | 0],
        shape: 'rect', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, gravity: 60, drag: 0.4, wobble: Math.random() * 6,
      });
    }
  }

  pop(x, y, str, o = {}) {
    this.texts.push({ x, y, str, t: 0, life: o.life || 0.9, size: o.size || 34, fill: o.fill || '#fff', rise: o.rise ?? 70 });
  }

  shake(mag = 10, dur = 0.3) {
    if (mag >= this.shakeMag * (this.shakeT / this.shakeDur)) {
      this.shakeMag = mag; this.shakeT = dur; this.shakeDur = dur;
    }
  }

  flash(color = '#fff', dur = 0.25) {
    this.flashColor = color; this.flashT = dur; this.flashDur = dur;
  }

  update(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.vy += p.gravity * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d;
      if (p.wobble !== undefined) { p.wobble += dt * 5; p.vx += Math.sin(p.wobble) * 30 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.life -= dt;
      if (p.life <= 0) this.parts.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      this.texts[i].t += dt;
      if (this.texts[i].t >= this.texts[i].life) this.texts.splice(i, 1);
    }
    this.shakeT = Math.max(0, this.shakeT - dt);
    this.flashT = Math.max(0, this.flashT - dt);
  }

  // Call before drawing the scene: g.translate(...fx.offset())
  offset() {
    if (this.shakeT <= 0) return [0, 0];
    const m = this.shakeMag * (this.shakeT / this.shakeDur);
    return [(Math.random() - 0.5) * 2 * m, (Math.random() - 0.5) * 2 * m];
  }

  draw(g) {
    for (const p of this.parts) {
      g.globalAlpha = clamp01((p.life / p.max) * 2.5);
      if (p.shape === 'star') {
        star(g, p.x, p.y, p.size, p.color, p.rot, false);
      } else if (p.shape === 'rect') {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.scale(1, Math.cos(p.rot * 1.7));
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        g.restore();
      } else {
        g.beginPath();
        g.arc(p.x, p.y, p.size * (0.5 + 0.5 * (p.life / p.max)), 0, Math.PI * 2);
        g.fillStyle = p.color;
        g.fill();
      }
    }
    g.globalAlpha = 1;
    for (const tx of this.texts) {
      const k = tx.t / tx.life;
      const s = ease.outBack(clamp01(tx.t / 0.22));
      g.save();
      g.globalAlpha = clamp01((1 - k) * 3);
      g.translate(tx.x, tx.y - ease.outCubic(k) * tx.rise);
      g.scale(s, s);
      text(g, tx.str, 0, 0, tx.size, { fill: tx.fill });
      g.restore();
    }
  }

  drawFlash(g, w, h) {
    if (this.flashT <= 0) return;
    g.globalAlpha = (this.flashT / this.flashDur) * 0.8;
    g.fillStyle = this.flashColor;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }
}

// Falling snow drawn over a scene. Flakes live in 0..1 space so they survive resizes.
export class Snow {
  constructor(n = 90, alpha = 0.85) {
    this.alpha = alpha;
    this.flakes = Array.from({ length: n }, () => ({
      x: Math.random(), y: Math.random(), r: 1.5 + Math.random() * 3.5, v: 0.03 + Math.random() * 0.06, ph: Math.random() * 6,
    }));
  }

  update(dt) {
    for (const f of this.flakes) {
      f.y += f.v * dt;
      f.ph += dt;
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
    }
  }

  draw(g, w, h) {
    g.fillStyle = `rgba(255,255,255,${this.alpha})`;
    for (const f of this.flakes) {
      g.beginPath();
      g.arc((f.x + Math.sin(f.ph) * 0.01) * w, f.y * h, f.r, 0, Math.PI * 2);
      g.fill();
    }
  }
}
