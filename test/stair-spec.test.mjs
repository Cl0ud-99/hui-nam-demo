import test from 'node:test';
import assert from 'node:assert/strict';
import { StairSpec } from '../src/world/stair-spec.js';
import { World } from '../src/world/world.js';

const ground = (x, z, yHint, active = true) => World.prototype.groundAt.call({ stairs: { active } }, x, z, yHint);
const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, message + ': ' + actual + ' vs ' + expected);

test('StairSpec preserves the existing room and two-flight dimensions', () => {
  assert.deepEqual(StairSpec.room, { x0: -1.8, x1: 1.8, z0: -6.6, z1: -1, h: 6.6 });
  assert.equal(StairSpec.rise, 0.15);
  assert.equal(StairSpec.run, 0.25);
  assert.equal(StairSpec.count, 12);
  close(StairSpec.bottom, 0, 'ground floor');
  close(StairSpec.top, 3.6, 'upper floor');
  assert.deepEqual(StairSpec.flights.map(flight => flight.dir), [-1, 1]);
  for (const [i, flight] of StairSpec.flights.entries()) {
    close(flight.top.y - flight.bottom.y, StairSpec.rise * StairSpec.count, 'flight height');
    close(flight.dir * (flight.top.z - flight.bottom.z), StairSpec.run * StairSpec.count, 'flight length');
    close(flight.sideBounds.x1 - flight.sideBounds.x0, i === 0 ? 3.36 : 1.38, 'flight width');
    assert.ok(flight.support.x0 >= StairSpec.room.x0 && flight.support.x1 <= StairSpec.room.x1);
    assert.ok(flight.support.z0 < flight.support.z1);
  }
  const [lower, upper] = StairSpec.flights;
  close(lower.bottom.z, -1.55, 'lower start');
  close(lower.top.z, -4.55, 'lower end');
  close(upper.bottom.z, -6.45, 'upper start');
  close(upper.top.z, -3.45, 'upper end');
  close(StairSpec.landing.y, lower.top.y, 'lower flight joins landing');
  close(StairSpec.landing.y, upper.bottom.y, 'landing joins upper flight');
  close(StairSpec.landing.z0, upper.bottom.z, 'landing north edge');
  close(StairSpec.landing.z1, lower.top.z, 'landing south edge');
  close(StairSpec.topLanding.y, StairSpec.top, 'top landing height');
  close(StairSpec.topLanding.z0, -3.5, 'top landing north edge');
  close(StairSpec.topLanding.z1, -1, 'top landing south edge');
});

test('shared dimensions and collision bounds are immutable', () => {
  function frozen(value) {
    assert.ok(Object.isFrozen(value));
    for (const child of Object.values(value)) {
      if (child && typeof child === 'object') frozen(child);
    }
  }
  frozen(StairSpec);
  assert.throws(() => { StairSpec.flights[0].bottom.z = 0; }, TypeError);
  for (const bounds of StairSpec.colliders) {
    assert.ok(bounds.minX < bounds.maxX && bounds.minZ < bounds.maxZ && bounds.minY < bounds.maxY);
  }
});

test('shared colliders preserve the existing shell, well and clutter boundaries', () => {
  const expected = [
    [-1.8, 1.8, -6.8, -6.55, 0, 6.6],
    [-1.8, -0.54, -1.05, -0.8, 0, 3.6],
    [0.54, 1.8, -1.05, -0.8, 0, 3.6],
    [-0.72, 0.55, -1.05, -0.8, 2.3, 6.6],
    [0.55, 1.55, -1.05, -0.8, 2.3, 3.6],
    [1.55, 1.8, -1.05, -0.8, 2.3, 6.6],
    [-1.9, -1.72, -6.7, -0.9, 0, 6.6],
    [1.72, 1.9, -6.7, -0.9, 0, 6.6],
    [0.26, 0.38, -3.52, -0.95, 3.6, 6.6],
    [-1.8, 1.8, -6.7, -6.5, 0, 6.6],
    [1.48, 1.8, -2.3, -1.5, 0, 2.4],
    [-1.62, -1.08, -6.6, -6.05, 1.8, 2.9],
  ];
  const keys = ['minX', 'maxX', 'minZ', 'maxZ', 'minY', 'maxY'];
  assert.equal(StairSpec.colliders.length, expected.length);
  for (const [i, bounds] of StairSpec.colliders.entries()) {
    for (const [j, key] of keys.entries()) close(bounds[key], expected[i][j], 'collider ' + i + ' ' + key);
  }
});

test('groundAt follows each shared smooth flight and retains approach overlap', () => {
  const [lower, upper] = StairSpec.flights;
  for (const [flight, x] of [[lower, 0], [upper, 1.05]]) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const z = flight.support.startZ + t * (flight.support.endZ - flight.support.startZ);
      const y = flight.bottom.y + t * (flight.top.y - flight.bottom.y);
      close(ground(x, z, y), y, flight.id + ' ground height at ' + t);
    }
  }
  close(lower.support.startZ, -1.5, 'lower ramp approach');
  close(lower.support.z0, -4.6, 'lower landing overlap');
  close(upper.support.startZ, -6.5, 'upper ramp approach');
  close(upper.support.endZ, -3.45, 'upper ramp end');
  close(ground(0, -4.58, 1.8), 1.8, 'lower landing join');
  close(ground(0, -6.1, 1.8), 1.8, 'north landing');
  close(ground(1.05, -3.5, 3.6), 3.6, 'upper landing overlap');
  close(ground(1.05, -1.02, 3.6), 3.6, 'upper doorway approach');
});

test('groundAt respects side bounds and inactive stairs', () => {
  for (const x of [StairSpec.sideBounds.x0 - 0.01, StairSpec.sideBounds.x1 + 0.01]) {
    close(ground(x, -3.9, 3.6), 0, 'flight side bounds');
    close(ground(x, -5.5, 3.6), 0, 'landing side bounds');
    close(ground(x, -2.2, 3.6), 0, 'top landing side bounds');
  }
  close(ground(0, -3.9, 3.6, false), 0, 'inactive lower flight');
  close(ground(1.05, -5.5, 3.6, false), 0, 'inactive upper flight');
  close(ground(1.05, -2.2, 3.6, false), 0, 'inactive top landing');
});

test('foot-height hint selects the lower of overlapping stair surfaces', () => {
  const lowerY = 1.44;
  for (const x of [0, 0.35, 0.65, 1.05, 1.4]) {
    close(ground(x, -3.9, lowerY), lowerY, 'feet remain on lower flight');
  }
  assert.ok(ground(1.05, -3.9, lowerY + 1.62) > 3, 'using eye height would incorrectly select the upper flight');
  close(ground(1.05, -2.2, lowerY), 0.42, 'an unreachable top landing must not replace the lower ramp');
});
