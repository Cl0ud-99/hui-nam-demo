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
    close(flight.sideBounds.x1 - flight.sideBounds.x0, i === 0 ? 1.54 : 1.58, 'flight width');
    assert.ok(flight.support.x0 >= StairSpec.room.x0 && flight.support.x1 <= StairSpec.room.x1);
    assert.ok(flight.support.z0 < flight.support.z1);
  }
  const [lower, upper] = StairSpec.flights;
  close(lower.bottom.z, -1.9, 'lower start');
  close(lower.top.z, -4.9, 'lower end');
  close(upper.bottom.z, -4.9, 'upper start');
  close(upper.top.z, -1.9, 'upper end');
  assert.ok(lower.sideBounds.x1 < upper.sideBounds.x0, 'lower west and upper east flights remain disjoint');
  close(StairSpec.landing.y, lower.top.y, 'lower flight joins landing');
  close(StairSpec.landing.y, upper.bottom.y, 'landing joins upper flight');
  close(StairSpec.landing.z0, StairSpec.room.z0, 'landing meets north wall flush');
  close(StairSpec.landing.z1, lower.top.z, 'landing south edge');
  close(StairSpec.topLanding.y, StairSpec.top, 'top landing height');
  close(StairSpec.topLanding.z0, -1.95, 'top landing north edge');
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
    [-1.8, 0.55, -1.05, -0.8, 2.3, 6.6],
    [0.55, 1.55, -1.05, -0.8, 2.3, 3.6],
    [1.55, 1.8, -1.05, -0.8, 2.3, 6.6],
    [-1.9, -1.72, -6.7, -0.9, 0, 6.6],
    [1.72, 1.9, -6.7, -0.9, 0, 6.6],
    [0.06, 0.18, -1.97, -0.95, 3.6, 6.6],
    [0.06, 0.18, -4.9, -1.95, 1.85, 5.0],
    [-0.18, -0.06, -4.85, -1.9, 0, 2.75],
    [0.12, 1.8, -6.6, -3.45, 0, 1.78],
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
  for (const [flight, x] of [[lower, -0.9], [upper, 0.95]]) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const z = flight.support.startZ + t * (flight.support.endZ - flight.support.startZ);
      const y = flight.bottom.y + t * (flight.top.y - flight.bottom.y);
      close(ground(x, z, y), y, flight.id + ' ground height at ' + t);
    }
  }
  close(lower.support.startZ, -1.85, 'lower ramp approach');
  close(lower.support.z0, -4.95, 'lower landing overlap');
  close(upper.support.startZ, -4.95, 'upper ramp approach');
  close(upper.support.endZ, -1.9, 'upper ramp end');
  close(ground(-0.9, -4.9, 1.8), 1.8, 'lower landing join');
  close(ground(0, -6.1, 1.8), 1.8, 'north landing');
  close(ground(0.95, -1.95, 3.6), 3.6, 'upper landing overlap');
  close(ground(0.95, -1.02, 3.6), 3.6, 'upper doorway approach');
});

test('groundAt respects side bounds and inactive stairs', () => {
  for (const x of [StairSpec.sideBounds.x0 - 0.01, StairSpec.sideBounds.x1 + 0.01]) {
    close(ground(x, -3.9, 3.6), 0, 'flight side bounds');
    close(ground(x, -5.5, 3.6), 0, 'landing side bounds');
    close(ground(x, -1.5, 3.6), 0, 'top landing side bounds');
  }
  close(ground(-0.9, -3.9, 3.6, false), 0, 'inactive lower flight');
  close(ground(0.95, -3.9, 3.6, false), 0, 'inactive upper flight');
  close(ground(0.95, -1.5, 3.6, false), 0, 'inactive top landing');
});

test('dog-leg stairwell stays disjoint horizontally and ground lobby never snaps up to upper flight', () => {
  close(ground(0.95, -1.45, 0), 0, 'ground floor east lobby below topLanding stays at y=0');
  close(ground(0.95, -2.5, 0), 0, 'ground floor beneath upper flight never snaps upward');
  close(ground(0.95, -3.425, 2.7), 2.7, 'upper flight climbs independently above east lobby');
});
