// Real rigid-body physics for the games that need it (stacking, toppling, rolling), on top of planck.js
// (a JavaScript port of Box2D). Worlds are in metres with y pointing up; each game picks its own scale
// to draw them. Only the TV runs it: the phones stay plain controllers.
import * as planck from '../vendor/planck.min.mjs';

export const { World, Vec2, Box, Circle, Polygon, Edge, RevoluteJoint } = planck;

// Steps the world at a fixed 60 Hz whatever the frame rate, so the same push always does the same thing.
export function stepper(world, hz = 60, maxSteps = 6, vIters = 10, pIters = 4) {
  let acc = 0;
  const h = 1 / hz;
  return (dt, each) => {
    acc += Math.min(dt, 0.1);
    let n = 0;
    while (acc >= h && n < maxSteps) {
      each?.(h);
      world.step(h, vIters, pIters);
      acc -= h;
      n++;
    }
  };
}

export function box(world, x, y, w, h, o = {}) {
  const b = world.createBody({ type: o.type || 'dynamic', position: Vec2(x, y), angle: o.angle || 0, bullet: !!o.bullet, fixedRotation: !!o.fixedRotation, linearDamping: o.damping || 0, angularDamping: o.angDamping || 0 });
  b.createFixture(new Box(w / 2, h / 2), { density: o.density ?? 1, friction: o.friction ?? 0.6, restitution: o.restitution ?? 0 });
  b.w = w; b.h = h;
  return b;
}

export function ball(world, x, y, r, o = {}) {
  const b = world.createBody({ type: o.type || 'dynamic', position: Vec2(x, y), fixedRotation: !!o.fixedRotation, linearDamping: o.damping || 0, angularDamping: o.angDamping || 0, bullet: !!o.bullet });
  b.createFixture(new Circle(r), { density: o.density ?? 1, friction: o.friction ?? 0.6, restitution: o.restitution ?? 0 });
  b.r = r;
  return b;
}

// Is this body standing on something below it (for jumping and walking)?
export function grounded(body, minNy = 0.5) {
  for (let ce = body.getContactList(); ce; ce = ce.next) {
    const c = ce.contact;
    if (!c.isTouching() || c.getFixtureA().isSensor() || c.getFixtureB().isSensor()) continue;
    const n = c.getWorldManifold(null)?.normal;
    if (!n) continue;
    // the normal points from fixture A to fixture B
    const ny = c.getFixtureA().getBody() === body ? -n.y : n.y;
    if (ny > minNy) return ce.other;
  }
  return null;
}
