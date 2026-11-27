import * as THREE from 'three';
import { M } from './materials.js';

// Resting camera-local pose: keeps all bounding corners < 0.30 m player collision radius
// while framing the lit taper in the lower-right foreground well past near=0.045.
export const HELD_CANDLE_REST = {
  pos: [0.108, -0.108, -0.192],
  rot: [0.08, -0.20, 0.04],
};

function matOrFallback(mat, fallbackOpts) {
  return mat || new THREE.MeshStandardMaterial(fallbackOpts);
}

/** First-person ceramic-saucer taper candle with organic animated flame. */
export function createHeldCandle() {
  const g = new THREE.Group();
  g.name = 'held-candle';
  g.userData.dynamic = true;
  g.visible = false;
  g.position.set(...HELD_CANDLE_REST.pos);
  g.rotation.set(...HELD_CANDLE_REST.rot);

  const saucerMat = new THREE.MeshStandardMaterial({
    color: 0x645d52,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.08,
  });
  const brassMat = matOrFallback(M.brassDull, { color: 0x6a5632, roughness: 0.76, metalness: 0.5 });
  const waxMat = new THREE.MeshStandardMaterial({
    color: 0x7a6446,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.05,
    emissive: 0x3b1d08,
    emissiveIntensity: 0.25,
  });
  const wickMat = matOrFallback(M.rubber, { color: 0x1a1918, roughness: 0.9 });

  const dishPts = [
    [0, 0],
    [0.019, 0],
    [0.031, 0.007],
    [0.032, 0.012],
    [0.028, 0.013],
    [0.020, 0.006],
    [0, 0.005],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const saucer = new THREE.Mesh(new THREE.LatheGeometry(dishPts, 18), saucerMat);
  saucer.castShadow = false;
  saucer.receiveShadow = true;
  g.add(saucer);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.010, 0.002, 6, 14), brassMat);
  handle.position.set(0.034, 0.010, 0);
  g.add(handle);

  const waxPool = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.005, 12), waxMat);
  waxPool.position.y = 0.0075;
  g.add(waxPool);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.0125, 0.054, 14), waxMat);
  pillar.position.y = 0.032;
  g.add(pillar);

  for (const [dx, dy, dz, r, sy] of [[-0.011, 0.042, 0.003, 0.0022, 1.8], [0.009, 0.033, -0.006, 0.0019, 1.6]]) {
    const drip = new THREE.Mesh(new THREE.SphereGeometry(r, 7, 6), waxMat);
    drip.scale.set(1, sy, 1);
    drip.position.set(dx, dy, dz);
    g.add(drip);
  }

  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0014, 0.009, 6), wickMat);
  wick.position.y = 0.063;
  g.add(wick);

  const flameGroup = new THREE.Group();
  flameGroup.name = 'held-candle-flame';
  flameGroup.position.y = 0.067;
  const flamePts = [
    [0, 0],
    [0.0045, 0.003],
    [0.0056, 0.008],
    [0.0036, 0.015],
    [0.0012, 0.021],
    [0, 0.024],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const flameGeo = new THREE.LatheGeometry(flamePts, 14);

  const outerFlame = new THREE.Mesh(
    flameGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 0.62, 0.10) }),
  );
  flameGroup.add(outerFlame);

  const innerCore = new THREE.Mesh(
    flameGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.45, 1.85, 0.78) }),
  );
  innerCore.scale.setScalar(0.62);
  innerCore.position.y = 0.001;
  flameGroup.add(innerCore);
  g.add(flameGroup);

  const [rx, ry, rz] = HELD_CANDLE_REST.pos;
  const [ax, ay, az] = HELD_CANDLE_REST.rot;
  g.userData.animate = (nowMs, { bob = 0, moving = 0, run = 0, reduceMotion = false, reduceFlashes = false } = {}) => {
    if (reduceMotion) {
      g.position.set(rx, ry, rz);
      g.rotation.set(ax, ay, az);
      flameGroup.rotation.set(0, 0, 0);
    } else {
      const swayAmp = Math.min(0.009, moving * 0.003 + 0.0018) * (run ? 1.25 : 1);
      g.position.set(
        rx + Math.cos(bob) * swayAmp,
        ry - Math.sin(bob * 2) * swayAmp * 1.1,
        rz + Math.sin(bob) * swayAmp * 0.35,
      );
      g.rotation.set(
        ax + Math.sin(nowMs * 0.0019) * 0.012 - Math.min(0.04, moving * 0.008),
        ay + Math.cos(bob) * 0.018,
        az - Math.cos(bob) * 0.022,
      );
      flameGroup.rotation.set(0, 0, -Math.min(0.18, moving * 0.045) + Math.sin(nowMs * 0.009) * 0.03);
    }
    if (reduceFlashes) {
      flameGroup.scale.set(1, 1, 1);
    } else {
      const f = 1 + Math.sin(nowMs * 0.015) * 0.08 + Math.sin(nowMs * 0.037) * 0.05;
      flameGroup.scale.set(1 + (f - 1) * 0.45, f, 1 + (f - 1) * 0.45);
    }
  };

  return g;
}
