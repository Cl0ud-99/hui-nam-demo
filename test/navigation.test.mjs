import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Player } from '../src/core/player.js';
import { World } from '../src/world/world.js';
import { buildStairs } from '../src/world/stairs.js';
import { buildMaterials } from '../src/core/materials.js';
import { ART, T } from '../src/core/textures.js';

function navigation(t) {
  // Keep the real geometry, colliders and movement; no image loading or browser is needed.
  const globals = {
    window: { innerWidth: 800, innerHeight: 450 },
    document: { addEventListener() {} },
    addEventListener() {},
  };
  for (const [name, value] of Object.entries(globals)) {
    const previous = globalThis[name];
    globalThis[name] = value;
    t.after(() => {
      if (previous === undefined) delete globalThis[name];
      else globalThis[name] = previous;
    });
  }
  for (const name of ART) T.art[name] = new THREE.Texture();
  buildMaterials();
  const world = new World(new THREE.Scene(), { renderer: { shadowMap: {} } });
  world.stairs.active = true;
  buildStairs(world);
  const player = new Player(new THREE.PerspectiveCamera(), world, null);
  player.enabled = true;
  player.pos.set(0, 0, -0.4);
  return player;
}

function walkTo(player, [x, z], dt, run = false) {
  let frames = 0;
  const tolerance = run ? 0.13 : 0.09;
  while (Math.hypot(x - player.pos.x, z - player.pos.z) > tolerance && frames < 12 / dt) {
    player.yaw = Math.atan2(player.pos.x - x, player.pos.z - z);
    player.keys = { KeyW: true, ShiftLeft: run };
    player.update(dt);
    frames++;
  }
  assert.ok(Math.hypot(x - player.pos.x, z - player.pos.z) <= tolerance,
    'failed to reach (' + x + ', ' + z + ') from ' + player.pos.toArray());
  player.keys = {};
  player.vel.set(0, 0, 0);
  for (let i = 0; i < 0.5 / dt; i++) player.update(dt);
}

// Reach the north landing before changing sides, then return along the upper flight.
const up = [
  [0, -1.6], [0, -4.6], [0, -6.1], [1.05, -6.1],
  [1.05, -4.6], [1.05, -3.5], [1.05, -1.6], [1.05, 0],
];

for (const { label, dt, run } of [
  ...[30, 60, 120].map(fps => ({ label: fps + ' fps', dt: 1 / fps, run: false })),
  { label: '0.06-second frames while running', dt: 0.06, run: true },
]) {
  test('normal U-shaped stairs remain traversable up and down at ' + label, (t) => {
    const player = navigation(t);
    for (const point of up) walkTo(player, point, dt, run);
    assert.ok(Math.abs(player.pos.y - 3.6) < 0.001, 'upper landing must be reached');
    for (const point of up.toReversed()) walkTo(player, point, dt, run);
    walkTo(player, [0, -0.4], dt, run);
    assert.ok(Math.abs(player.pos.y) < 0.001, 'descent must return to the ground floor');
  });
}

test('crossing the overlapping stair flights cannot raise the player onto the upper flight', (t) => {
  const player = navigation(t);
  player.pos.set(0, 1.44, -3.9);
  player.groundY = 1.44;
  player.yaw = -Math.PI / 2;
  player.keys = { KeyW: true };
  for (let i = 0; i < 30; i++) {
    player.update(1 / 60);
    assert.ok(Math.abs(player.pos.y - 1.44) < 0.001, 'lateral movement must stay on the lower flight');
  }
  assert.ok(player.pos.x > 0.9, 'the test must actually cross into the overlapping upper flight');
});
