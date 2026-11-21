import * as THREE from 'three';
import { M } from '../core/materials.js';
import { bucket } from '../core/props.js';

/** A single ceiling drip and its impact, driven by world dt without timers or particles. */
export function createLandingLeak(W, { x, y, z, ceilingY }) {
  const root = new THREE.Group();
  root.name = 'landing-leak';
  root.position.set(x, y, z);
  const catcher = bucket(.16, .26, M.plasticRed);
  root.add(catcher);
  const water = new THREE.Mesh(new THREE.CircleGeometry(.132, 24), new THREE.MeshStandardMaterial({
    color: 0x253733, roughness: .22, metalness: .25,
  }));
  water.rotation.x = -Math.PI / 2; water.position.y = .15; root.add(water);
  const glint = new THREE.MeshBasicMaterial({ color: 0xa4bcc1, transparent: true, opacity: .55, depthWrite: false });
  const drop = new THREE.Mesh(new THREE.SphereGeometry(.009, 8, 6), glint);
  drop.name = 'landing-drop'; drop.scale.y = 2.4; drop.userData.dynamic = true; root.add(drop);
  const ripple = new THREE.Mesh(new THREE.TorusGeometry(.018, .0018, 4, 20), glint);
  ripple.name = 'landing-ripple'; ripple.rotation.x = -Math.PI / 2; ripple.position.y = .152;
  ripple.userData.dynamic = true; root.add(ripple);
  const sourceY = ceilingY - y - .035, impactY = water.position.y + .025;
  const fallSeconds = Math.sqrt(2 * (sourceY - impactY) / 9.81);
  const period = fallSeconds + .8;
  let phase = 0;
  const pose = () => {
    const falling = phase < fallSeconds;
    drop.visible = !W.reduceMotion && falling;
    drop.position.y = Math.max(impactY, sourceY - 4.905 * phase * phase);
    const impact = (phase - fallSeconds) / .38;
    ripple.visible = !W.reduceMotion && impact >= 0 && impact < 1;
    ripple.scale.setScalar(1 + 5 * Math.max(0, Math.min(1, impact)));
  };
  const update = (_time, dt) => {
    if (!W.reduceMotion) phase = (phase + Math.max(0, dt)) % period;
    pose();
  };
  pose(); W.animate(update);
  return { root, bucket: catcher, water, drop, ripple, update, fallSeconds, period, get phase() { return phase; } };
}
