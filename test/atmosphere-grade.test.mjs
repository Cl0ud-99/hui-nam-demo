import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import { GradeShader } from '../src/core/gradeShader.js';
import { buildMaterials } from '../src/core/materials.js';
import { T, ART } from '../src/core/textures.js';
import { World } from '../src/world/world.js';
import { buildAlley } from '../src/world/alley.js';
import { buildShop } from '../src/world/shop.js';
import { buildStairs } from '../src/world/stairs.js';
import { buildApartment } from '../src/world/apartment.js';
import { buildBathroom } from '../src/world/bathroom.js';

test('GradeShader maintains low-key horror film contrast and suppresses milky black lift', () => {
  const u = GradeShader.uniforms;
  assert.ok(u.uSat.value <= 0.80, `saturation keeps desaturated mood (${u.uSat.value})`);
  for (const ch of u.uShadowTint.value) {
    assert.ok(ch <= 0.01, `shadow tint channel (${ch}) stays deep rather than washing out shadows`);
  }
  const lift = GradeShader.fragmentShader.match(/col\s*=\s*col\s*\*\s*[0-9.]+\s*\+\s*([0-9.]+)/);
  assert.ok(lift && Number(lift[1]) <= 0.002, `black lift (${lift?.[1]}) remains below 0.002`);
  const vig = GradeShader.fragmentShader.match(/col\s*\*=\s*mix\(\s*([0-9.]+)\s*,\s*1\.0\s*,\s*vig\s*\)/);
  assert.ok(vig && Number(vig[1]) <= 0.30, `vignette dark corner factor (${vig?.[1]}) encloses edges`);
});

test('main scene environment, fog, ambient fill and base exposure enforce nocturnal horror lighting', async () => {
  const mainSrc = await fs.readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const engineSrc = await fs.readFile(new URL('../src/core/engine.js', import.meta.url), 'utf8');

  const fog = mainSrc.match(/FogExp2\(\s*0x[0-9a-f]+\s*,\s*([0-9.]+)\s*\)/i);
  assert.ok(fog && Number(fog[1]) >= 0.05, `fog density (${fog?.[1]}) thickens interior darkness`);

  const env = mainSrc.match(/scene\.environmentIntensity\s*=\s*([0-9.]+)/);
  assert.ok(env && Number(env[1]) <= 0.15, `environmentIntensity (${env?.[1]}) stays subdued`);

  const hemi = mainSrc.match(/HemisphereLight\([^,]+,[^,]+,\s*([0-9.]+)\s*\)/);
  assert.ok(hemi && Number(hemi[1]) <= 0.15, `HemisphereLight (${hemi?.[1]}) avoids flat sky fill`);

  const amb = mainSrc.match(/AmbientLight\([^,]+,\s*([0-9.]+)\s*\)/);
  assert.ok(amb && Number(amb[1]) <= 0.12, `AmbientLight (${amb?.[1]}) avoids lifting dark corners`);

  const exp = engineSrc.match(/uExposure\.value\s*=\s*([0-9.]+)/);
  assert.ok(exp && Number(exp[1]) <= 0.70, `base uExposure (${exp?.[1]}) targets dark horror contrast`);
});

test('localized small-radius point lights stay inside the 14-light budget across all rooms and react to radio/tap state', t => {
  for (const key of ART) T.art[key] = new THREE.Texture();
  buildMaterials();

  const oldDoc = globalThis.document;
  const oldWin = globalThis.window;
  const ctxStub = new Proxy(
    {
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
      measureText: () => ({ width: 20 }),
    },
    { get: (obj, k) => (k in obj ? obj[k] : () => {}) },
  );
  globalThis.window = { innerWidth: 1280, innerHeight: 720 };
  globalThis.document = { createElement: () => ({ getContext: () => ctxStub }) };

  const scene = new THREE.Scene();
  const world = new World(scene, { renderer: { shadowMap: { needsUpdate: false } } });
  world.hud = { room() {} };
  buildAlley(world);
  const shop = buildShop(world);
  buildStairs(world);
  buildApartment(world);
  const bath = buildBathroom(world);
  world.normalizeLights(14);

  t.after(() => {
    world.groundMirror.rt.dispose();
    world.upperMirror.rt.dispose();
    bath.mirror.refl.rt.dispose();
    if (oldDoc === undefined) delete globalThis.document; else globalThis.document = oldDoc;
    if (oldWin === undefined) delete globalThis.window; else globalThis.window = oldWin;
  });

  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.045, 90);
  const expectedMinLocal = { alley: 2, shop: 5, stairs: 5, apt: 5, bath: 4 };
  const expectedKeyCheck = {
    alley: k => Math.abs(k.position.z - 6.9) < 0.05,
    shop: k => k.userData.base >= 2.5 && !k.userData.dummy,
    stairs: k => Math.abs(k.position.y - 3.15) < 0.05,
    apt: k => Math.abs(k.position.y - 4.65) < 0.05,
    bath: k => Math.abs(k.position.y - 5.9) < 0.05,
  };

  for (const id of ['alley', 'shop', 'stairs', 'apt', 'bath']) {
    assert.equal(world.lights[id].length, 14, `${id} keeps normalized 14-light pool`);
    world.setRoom(id);
    world.updateRoomLights(cam);
    const visibleManaged = scene.getObjectsByProperty('isPointLight', true)
      .filter(l => l.visible && (l.userData.room || l.userData.dummy));
    assert.equal(visibleManaged.length, 14, `${id} renders strictly 14 managed point lights`);

    const smallLocal = world.lights[id].filter(
      l => !l.userData.dummy && l.distance > 0 && l.distance <= 3.2 && l.intensity > 0,
    );
    assert.ok(
      smallLocal.length >= expectedMinLocal[id],
      `${id} active small-radius lights (${smallLocal.length}) >= ${expectedMinLocal[id]}`,
    );

    const key = world.keyFor[id];
    assert.ok(key && !key.userData.dummy && expectedKeyCheck[id](key), `${id} retains intended shadow-casting key light`);
  }

  const radioLight = scene.getObjectByName('shop-radio-light');
  assert.ok(radioLight, 'shop-radio-light exists');
  const radioOff = radioLight.intensity;
  shop.setRadioOn(true);
  assert.ok(radioLight.intensity > radioOff, 'radio point light brightens when switched on');
  shop.setRadioOn(false);
  assert.equal(radioLight.intensity, radioOff, 'radio point light restores off intensity');

  const heaterLight = scene.getObjectByName('water-heater-light');
  assert.ok(heaterLight, 'water-heater-light exists');
  const heaterOff = heaterLight.intensity;
  bath.setTapOn(true);
  assert.ok(heaterLight.intensity > heaterOff, 'water-heater indicator light brightens when tap runs');
  bath.setTapOn(false);
  assert.equal(heaterLight.intensity, heaterOff, 'water-heater indicator light restores off intensity');
});
