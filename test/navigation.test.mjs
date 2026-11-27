import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Player } from '../src/core/player.js';
import { World } from '../src/world/world.js';
import { buildStairs } from '../src/world/stairs.js';
import { buildMaterials, M } from '../src/core/materials.js';
import { StairSpec } from '../src/world/stair-spec.js';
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
    const previousY = player.pos.y;
    player.update(dt);
    assert.ok(Math.abs(player.pos.y - previousY) <= 0.35, 'a frame must not jump between stair levels');
    frames++;
  }
  assert.ok(Math.hypot(x - player.pos.x, z - player.pos.z) <= tolerance,
    'failed to reach (' + x + ', ' + z + ') from ' + player.pos.toArray());
  player.keys = {};
  player.vel.set(0, 0, 0);
  for (let i = 0; i < 0.5 / dt; i++) player.update(dt);
}

// Reach the north landing along the west lower flight, cross east, then return south along the east upper flight.
const up = [
  [0, -1.45], [-0.9, -1.55], [-0.9, -5.0], [-0.9, -5.55],
  [0.95, -5.55], [0.95, -4.9], [0.95, -1.9], [1.05, -1.45], [1.05, 0],
];

const scenarios = [
  ...[30, 60, 120].map(fps => ({ label: fps + ' fps', dt: 1 / fps, run: false })),
  { label: '0.06-second frames while running', dt: 0.06, run: true },
];

for (const { label, dt, run } of scenarios) {
  test('normal U-shaped stairs remain traversable up and down at ' + label, (t) => {
    const player = navigation(t);
    for (const point of up) walkTo(player, point, dt, run);
    assert.ok(Math.abs(player.pos.y - StairSpec.top) < 0.001, 'upper landing must be reached');
    for (const point of up.toReversed()) walkTo(player, point, dt, run);
    walkTo(player, [0, -0.4], dt, run);
    assert.ok(Math.abs(player.pos.y - StairSpec.bottom) < 0.001, 'descent must return to the ground floor');
  });
}

for (const { label, dt, run } of scenarios) {
  test('well guardrails stop players from stepping sideways off lower or upper flights at ' + label, (t) => {
    const lowerPlayer = navigation(t);
    lowerPlayer.pos.set(-0.9, 0.9, -3.35);
    lowerPlayer.groundY = 0.9;
    lowerPlayer.yaw = -Math.PI / 2;
    lowerPlayer.keys = { KeyW: true, ShiftLeft: run };
    for (let i = 0; i < Math.ceil(0.6 / dt); i++) {
      lowerPlayer.update(dt);
      assert.ok(lowerPlayer.pos.x <= -0.14 && Math.abs(lowerPlayer.pos.y - 0.9) < 0.001, 'lower inner rail keeps player on west flight');
    }

    const upperPlayer = navigation(t);
    upperPlayer.pos.set(0.95, 2.7, -3.425);
    upperPlayer.groundY = 2.7;
    upperPlayer.yaw = Math.PI / 2;
    upperPlayer.keys = { KeyW: true, ShiftLeft: run };
    for (let i = 0; i < Math.ceil(0.6 / dt); i++) {
      upperPlayer.update(dt);
      assert.ok(upperPlayer.pos.x >= 0.14 && Math.abs(upperPlayer.pos.y - 2.7) < 0.001, 'upper inner rail keeps player on east flight');
    }
  });
}

function close(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 1e-9, message + ': ' + actual + ' vs ' + expected);
}

test('rendered treads, landings and colliders use the shared StairSpec', (t) => {
  const { world } = navigation(t);
  const stairs = world.root.children.find(object => object.isGroup);
  assert.ok(stairs, 'the real stair geometry must be built');
  for (const flight of StairSpec.flights) {
    const width = flight.sideBounds.x1 - flight.sideBounds.x0;
    const treads = stairs.children.filter(object => {
      const p = object.geometry?.parameters;
      return p && Math.abs(p.width - width - 0.02) < 1e-9 && p.height === 0.03 && p.depth === StairSpec.run + 0.02;
    });
    assert.equal(treads.length, StairSpec.count, flight.id + ' tread count');
    for (const [i, tread] of treads.entries()) {
      close(tread.position.x, (flight.sideBounds.x0 + flight.sideBounds.x1) / 2, flight.id + ' tread side bounds');
      close(tread.position.y + 0.011, flight.bottom.y + (i + 1) * StairSpec.rise, flight.id + ' tread rise');
      close(tread.position.z, flight.bottom.z + flight.dir * (i + 0.5) * StairSpec.run, flight.id + ' tread run');
    }
  }
  for (const platform of [StairSpec.landing, StairSpec.topLanding]) {
    const slab = stairs.children.find(object => {
      const p = object.geometry?.parameters;
      return object.material === M.floorTerrazzo && p && Math.abs(p.width - platform.x1 + platform.x0) < 1e-9 && p.height === platform.thickness;
    });
    assert.ok(slab, 'the landing slab must exist');
    close(slab.geometry.parameters.depth, platform.z1 - platform.z0, 'landing depth');
    close(slab.position.x, (platform.x0 + platform.x1) / 2, 'landing x');
    close(slab.position.z, (platform.z0 + platform.z1) / 2, 'landing z');
    close(slab.position.y + platform.thickness / 2, platform.y, 'landing top');
  }
  assert.equal(world.colliders.length, StairSpec.colliders.length);
  for (const [i, bounds] of StairSpec.colliders.entries()) {
    assert.deepEqual(world.colliders[i], { ...bounds, enabled: true });
    assert.notEqual(world.colliders[i], bounds, 'runtime collider state must not mutate the shared specification');
  }
});
