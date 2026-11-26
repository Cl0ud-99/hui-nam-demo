import * as THREE from 'three';
import { M, posterMat, decalMat } from './materials.js';
import { T } from './textures.js';
import { box, boxGeo, cyl, mesh, planeGeo, rand, rng, clamp } from './util.js';
import { beveledBox } from './geometry.js';

// ---------------------------------------------------------------- primitives
export function tube(points, radius = 0.01, material = M.rubber, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => p.clone ? p : new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, Math.max(12, points.length * 8), radius, radial, false);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function cable(a, b, sag = 0.25, radius = 0.008, mat = M.rubber) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const p = A.clone().lerp(B, t);
    p.y -= Math.sin(Math.PI * t) * sag;
    pts.push(p);
  }
  return tube(pts, radius, mat);
}

export function labelPlane(w, h, idx, cols = 6, rows = 12) {
  const g = new THREE.PlaneGeometry(w, h);
  const c = idx % cols, r = Math.floor(idx / cols) % rows;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (c + uv.getX(i)) / cols, 1 - (r + 1 - uv.getY(i)) / rows);
  }
  uv.needsUpdate = true;
  return new THREE.Mesh(g, M.labelSheet);
}

// ---------------------------------------------------------------- lighting fixtures
export function bulbLamp({ shade = true, cord = 1.0, color = 0xffd9a8 } = {}) {
  const g = new THREE.Group(); g.userData.dynamic = true;
  const cordM = cyl(0.006, 0.006, cord, M.rubber, 6);
  cordM.position.y = -cord / 2; g.add(cordM);
  const socket = cyl(0.026, 0.03, 0.07, M.blackMetal, 10);
  socket.position.y = -cord - 0.03; g.add(socket);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), M.bulb);
  b.position.y = -cord - 0.09; b.scale.y = 1.25; g.add(b);
  if (shade) {
    const sh = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.16, 20, 1, true), M.metalDark);
    sh.position.y = -cord - 0.02; g.add(sh);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.185, 0.155, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xd8cbb0, emissive: 0xffcf95, emissiveIntensity: 1.2, side: THREE.BackSide }));
    inner.position.y = -cord - 0.023; g.add(inner);
  }
  return g;
}

export function fluorescent(len = 1.2, { green = false, fixture = true } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(len + 0.14, 0.07, 0.13), M.metalDark);
  body.position.y = 0.05; body.castShadow = true; g.add(body);
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 10), green ? M.tubeGreen : M.tube);
  t.rotation.z = Math.PI / 2; g.add(t);
  // frosted sleeve: a bare emissive cylinder read as a hard white/green bar at close range
  const diff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.027, 0.027, len + 0.02, 12, 1, true),
    M.tubeDiffuser
  );
  diff.rotation.z = Math.PI / 2; g.add(diff);
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.06, 10), M.metalGalv);
    cap.rotation.z = Math.PI / 2; cap.position.x = s * len / 2; g.add(cap);
  }
  if (fixture) for (const s of [-1, 1]) {
    const wire = cyl(0.004, 0.004, 0.28, M.rubber, 5);
    wire.position.set(s * len * 0.3, 0.22, 0); g.add(wire);
  }
  return g;
}

export function wallFan() {
  const g = new THREE.Group(); g.name = 'shop-wall-fan'; g.userData.dynamic = true;
  const mount = cyl(0.05, 0.06, 0.12, M.metalGalv, 10);
  mount.rotation.x = Math.PI / 2; g.add(mount);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 16), M.metalDark);
  motor.rotation.x = Math.PI / 2; motor.position.z = -0.09; g.add(motor);
  const cage = new THREE.Group(); cage.position.z = -0.23; g.add(cage);
  for (const r of [0.045, 0.1, 0.155]) cage.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.003, 6, 32), M.metalGalv));
  const spokes = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.16, 4), M.metalGalv, 10);
  spokes.name = 'fan-guard-spokes'; const dummy = new THREE.Object3D();
  for (let i = 0; i < spokes.count; i++) {
    const a = i / spokes.count * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0);
    dummy.rotation.z = a - Math.PI / 2; dummy.updateMatrix(); spokes.setMatrixAt(i, dummy.matrix);
  }
  spokes.instanceMatrix.needsUpdate = true; cage.add(spokes);
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), M.metalGalv);
  hub.scale.z = .5; hub.position.z = -.23; g.add(hub);
  const blades = new THREE.Group(); blades.name = 'fan-blades'; blades.position.z = -.185; g.add(blades);
  const outline = new THREE.Shape(); outline.moveTo(.025, -.012);
  outline.bezierCurveTo(.055, -.035, .11, -.038, .137, -.012);
  outline.quadraticCurveTo(.144, .016, .121, .037);
  outline.quadraticCurveTo(.067, .038, .025, .012); outline.closePath();
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: .006, bevelEnabled: false, curveSegments: 6 });
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(geometry, M.plasticGreen); blade.rotation.z = i * Math.PI * 2 / 3; blades.add(blade);
  }
  g.userData.animate = (_time, dt) => { blades.rotation.z = (blades.rotation.z + Math.max(0, dt) * 5.2) % (Math.PI * 2); };
  return g;
}

export function ceilingFan() {
  const g = new THREE.Group(); g.userData.dynamic = true;
  const rod = cyl(0.016, 0.016, 0.42, M.metalGalv, 8); rod.position.y = -0.21; g.add(rod);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.12, 16), M.metalDark);
  motor.position.y = -0.46; g.add(motor);
  const blades = new THREE.Group(); blades.position.y = -0.5;
  for (let i = 0; i < 3; i++) {
    const w = new THREE.Group(); w.rotation.y = i / 3 * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.012, 0.16), M.woodTable);
    b.position.x = 0.38; b.rotation.z = -0.06; w.add(b); blades.add(w);
  }
  g.add(blades);
  g.userData.animate = (t) => { blades.rotation.y = t * 1.15; };
  return g;
}

// ---------------------------------------------------------------- shop fittings
export function apothecary(w = 2.4, h = 2.1, d = 0.34, cols = 5, rows = 6) {
  const g = new THREE.Group();
  // The carcase sits behind the fronts so the gaps between drawers have real depth.
  g.add(box(w, h, d - 0.016, M.cabRosewood, 0, h / 2, -0.008));
  const cw = w / cols, ch = h / rows, count = cols * rows;
  const handles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6), M.brass, count);
  const accents = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.brassDull, count * 5);
  accents.castShadow = accents.receiveShadow = true;
  const dummy = new THREE.Object3D();
  let idx = 0, accentIdx = 0;
  const placeAccent = (x, y, z, sx, sy, sz) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    accents.setMatrixAt(accentIdx++, dummy.matrix);
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const fw = cw - 0.03, fh = ch - 0.03;
    const x = -w / 2 + cw * (c + 0.5), y = ch * (r + 0.5);
    const front = box(fw, fh, 0.038, M.cabDrawer, x, y, d / 2 - 0.004);
    g.add(front);
    const labelW = Math.min(0.205, fw * 0.64), labelH = 0.068, labelY = y + 0.01;
    const lab = labelPlane(labelW, labelH, idx++);
    lab.position.set(x, labelY, d / 2 + 0.018);
    g.add(lab);

    dummy.position.set(x, y - 0.055, d / 2 + 0.035);
    dummy.rotation.set(0, 0, Math.PI / 2); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    handles.setMatrixAt(r * cols + c, dummy.matrix);
    placeAccent(x, y - 0.055, d / 2 + 0.0215, 0.088, 0.028, 0.015);
    const lipZ = d / 2 + 0.0175, edge = 0.004;
    placeAccent(x, labelY - labelH / 2, lipZ, labelW + edge, edge, 0.006);
    placeAccent(x, labelY + labelH / 2, lipZ, labelW + edge, edge, 0.006);
    placeAccent(x - labelW / 2, labelY, lipZ, edge, labelH - edge, 0.006);
    placeAccent(x + labelW / 2, labelY, lipZ, edge, labelH - edge, 0.006);
  }
  handles.instanceMatrix.needsUpdate = true; accents.instanceMatrix.needsUpdate = true;
  g.add(handles, accents);
  const cornice = box(w + 0.08, 0.07, d + 0.06, M.cabDrawer, 0, h + 0.02, 0);
  g.add(cornice);
  return g;
}

export function shopCounter(w = 1.9, d = 0.62, h = 1.02) {
  const g = new THREE.Group();
  const plinthH = 0.11, topH = 0.10, caseH = h - topH - plinthH;
  g.add(box(w, caseH, d - 0.06, M.counterBody, 0, plinthH + caseH / 2, 0.03));
  const top = beveledBox(w + 0.1, topH, d + 0.08, M.counterTop, { bevel: 0.014, bevelSegments: 2 });
  top.position.y = h - topH / 2; g.add(top);
  // brass nosing on the front edge: gives the counter a readable silhouette on a dark floor
  g.add(box(w + 0.1, 0.012, 0.022, M.brassDull, 0, h - 0.002, d / 2 + 0.045));
  // recessed toe-kick and the framed service-side back panel
  g.add(box(w - 0.16, plinthH, d - 0.16, M.woodBlack, 0, plinthH / 2, 0));
  g.add(box(w - 0.13, caseH, 0.022, M.counterBody, 0, plinthH + caseH / 2, -d / 2 + 0.053));
  const backFrame = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.woodDark, 4);
  const frameDummy = new THREE.Object3D(), backZ = -d / 2 + 0.027;
  const stileW = 0.055, railH = 0.045, midY = plinthH + caseH / 2;
  const rails = [
    [-w / 2 + stileW / 2, midY, stileW, caseH],
    [ w / 2 - stileW / 2, midY, stileW, caseH],
    [0, plinthH + railH / 2, w - 2 * stileW, railH],
    [0, h - topH - railH / 2, w - 2 * stileW, railH],
  ];
  for (let i = 0; i < rails.length; i++) {
    const [x, y, sx, sy] = rails[i];
    frameDummy.position.set(x, y, backZ); frameDummy.scale.set(sx, sy, 0.068); frameDummy.updateMatrix();
    backFrame.setMatrixAt(i, frameDummy.matrix);
  }
  backFrame.instanceMatrix.needsUpdate = true; backFrame.castShadow = backFrame.receiveShadow = true; g.add(backFrame);
  // front panels
  for (let i = 0; i < 3; i++) {
    const pw = (w - 0.16) / 3;
    g.add(box(pw - 0.03, h - 0.22, 0.02, M.counterBody, -w / 2 + 0.08 + pw * (i + 0.5), (h - 0.06) / 2, d / 2 + 0.005));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), M.brass);
    knob.position.set(-w / 2 + 0.08 + pw * (i + 0.5), h * 0.62, d / 2 + 0.03); g.add(knob);
  }
  return g;
}

export function herbJar(r = 0.075, h = 0.16, fill = 0x6a5a32) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.94, h, 14, 1, true), M.glassJar);
  body.position.y = h / 2; g.add(body);
  const content = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.86, h * 0.66, 12),
    new THREE.MeshStandardMaterial({ color: fill, roughness: 1 }));
  content.position.y = h * 0.34; g.add(content);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.018, 14), M.brass);
  lid.position.y = h + 0.005; g.add(lid);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.008, 14), M.cabDrawer);
  base.position.y = 0.004; g.add(base);
  // paper label on the front: the shelves were rows of blank glass cylinders
  const lab = labelPlane(Math.min(0.105, r * 1.45), Math.min(0.048, h * 0.28), Math.floor(Math.random() * 72));
  lab.position.set(0, h * 0.52, r * 1.005);
  g.add(lab);
  return g;
}

export function medicineBottle(color = 0x3a2418) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.09, 10), M.glassJar);
  body.material = new THREE.MeshStandardMaterial({ color, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.75 });
  body.position.y = 0.045; g.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.03, 8), body.material);
  neck.position.y = 0.105; g.add(neck);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 8), M.metalGalv);
  cap.position.y = 0.126; g.add(cap);
  return g;
}

export function porcelainCup() {
  // One closed shell: base, tapered outer wall, rolled lip and recessed interior.
  const profile = [
    [0, 0], [0.027, 0], [0.028, 0.002],
    [0.0345, 0.0675], [0.035, 0.069], [0.034, 0.07],
    [0.031, 0.07], [0.030, 0.068], [0.024, 0.006], [0, 0.006],
  ];
  return mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 24), M.porcelain);
}

export function brassScale() {
  const g = new THREE.Group();
  g.add(cyl(0.09, 0.11, 0.02, M.cabRosewood, 16));
  const col = cyl(0.012, 0.012, 0.30, M.brass, 8); col.position.y = 0.15; g.add(col);
  const beam = cyl(0.008, 0.008, 0.34, M.brass, 6); beam.rotation.z = Math.PI / 2; beam.position.y = 0.3; g.add(beam);
  for (const s of [-1, 1]) {
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.008, 14), M.brass);
    pan.position.set(s * 0.16, 0.17, 0); g.add(pan);
    const upper = new THREE.Vector3(s * 0.16, 0.3, 0);
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      const lower = new THREE.Vector3(s * 0.16 + Math.cos(a) * 0.04, 0.174, Math.sin(a) * 0.04);
      const direction = upper.clone().sub(lower);
      const wire = cyl(0.0015, 0.0015, direction.length(), M.brass, 4);
      wire.position.copy(lower).add(upper).multiplyScalar(0.5);
      wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
      g.add(wire);
    }
  }
  return g;
}

export function abacus() {
  const g = new THREE.Group(); g.name = 'shop-abacus';
  const beadMat = M.woodRed.clone(); beadMat.roughness = 0.4; beadMat.color = new THREE.Color(0x8d4230);
  // frame + rails in dark timber, beads in red timber: the old all-dark version read as a slab
  g.add(box(0.34, 0.022, 0.24, M.cabDrawer, 0, 0.011, 0));
  for (const s2 of [-1, 1]) {
    g.add(box(0.024, 0.034, 0.24, M.cabDrawer, s2 * 0.158, 0.03, 0));
    g.add(box(0.34, 0.034, 0.024, M.cabDrawer, 0, 0.03, s2 * 0.108));
  }
  g.add(box(0.32, 0.014, 0.014, M.cabDrawer, 0, 0.042, 0.025));       // dividing bar
  for (let i = 0; i < 8; i++) {
    const x = -0.14 + i * 0.04;
    const rod = cyl(0.0024, 0.0024, 0.22, M.brass, 4);
    rod.rotation.x = Math.PI / 2; rod.position.set(x, 0.038, 0); g.add(rod);
    for (let k = 0; k < 4; k++) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 10, 8), beadMat);
      bead.scale.y = 0.5; bead.position.set(x, 0.038, -0.078 + k * 0.026);
      g.add(bead);
    }
    // upper deck: two beads
    for (let k = 0; k < 2; k++) {
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 10, 8), beadMat);
      bead.scale.y = 0.5; bead.position.set(x, 0.038, 0.047 + k * 0.027);
      g.add(bead);
    }
  }
  return g;
}

export function radio() {
  const g = new THREE.Group();
  g.add(box(0.24, 0.15, 0.09, M.woodTable, 0, 0.075, 0));
  const grille = box(0.13, 0.10, 0.005, M.blackMetal, -0.04, 0.08, 0.048); g.add(grille);
  for (let i = 0; i < 7; i++) {
    g.add(box(0.12, 0.003, 0.002, M.metalGalv, -0.04, 0.04 + i * 0.012, 0.052));
  }
  const dial = box(0.06, 0.05, 0.004, M.brass, 0.078, 0.095, 0.047); g.add(dial);
  const kn = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 10), M.blackMetal);
  kn.rotation.x = Math.PI / 2; kn.position.set(0.078, 0.04, 0.05); g.add(kn);
  const ant = cyl(0.0015, 0.0015, 0.3, M.metalGalv, 4);
  ant.position.set(-0.09, 0.22, -0.02); ant.rotation.z = 0.35; g.add(ant);
  return g;
}

// ---------------------------------------------------------------- furniture
export function woodenStool(h = 0.44) {
  const g = new THREE.Group();
  const top = cyl(0.16, 0.17, 0.035, M.woodSeat, 16); top.position.y = h; g.add(top);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const leg = cyl(0.016, 0.02, h, M.woodSeat, 8);
    leg.position.set(Math.cos(a) * 0.12, h / 2, Math.sin(a) * 0.12);
    leg.rotation.z = Math.cos(a) * 0.09; leg.rotation.x = -Math.sin(a) * 0.09;
    g.add(leg);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.008, 5, 18), M.woodSeat);
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.15; g.add(ring);
  return g;
}

export function woodenChair() {
  const g = new THREE.Group();
  const seat = box(0.4, 0.04, 0.4, M.woodSeat, 0, 0.44, 0); g.add(seat);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(0.016, 0.02, 0.44, M.woodSeat, 8);
    leg.position.set(sx * 0.17, 0.22, sz * 0.17); g.add(leg);
  }
  for (const sx of [-1, 1]) {
    const post = cyl(0.017, 0.017, 0.48, M.woodSeat, 8);
    post.position.set(sx * 0.17, 0.68, -0.18); g.add(post);
  }
  g.add(box(0.38, 0.12, 0.03, M.woodSeat, 0, 0.84, -0.18));
  g.add(box(0.36, 0.035, 0.025, M.woodSeat, 0, 0.64, -0.18));
  return g;
}

export function diningTable(w = 1.1, d = 0.8, h = 0.76) {
  const g = new THREE.Group();
  g.add(box(w, 0.05, d, M.woodTable, 0, h, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(0.025, 0.03, h, M.woodTable, 8);
    leg.position.set(sx * (w / 2 - 0.08), h / 2, sz * (d / 2 - 0.08)); g.add(leg);
  }
  g.add(box(w - 0.16, 0.06, 0.05, M.woodTable, 0, h - 0.09, 0));
  return g;
}

export function sofa(w = 2.0) {
  const g = new THREE.Group();
  g.add(box(w, 0.16, 0.82, M.laminateDark, 0, 0.24, 0));
  g.add(box(w - 0.1, 0.16, 0.78, M.fabricRed, 0, 0.4, 0.02));
  const back = box(w, 0.52, 0.18, M.fabricRed, 0, 0.64, -0.32); back.rotation.x = -0.08; g.add(back);
  for (const s of [-1, 1]) {
    g.add(box(0.17, 0.36, 0.82, M.fabricRed, s * (w / 2 - 0.085), 0.52, 0));
    // legs
    for (const sz of [-1, 1]) g.add(cyl(0.02, 0.025, 0.2, M.woodBlack, 6).translateX(s * (w / 2 - 0.12)).translateY(0.1).translateZ(sz * 0.3));
  }
  // cushions
  for (let i = 0; i < 2; i++) {
    const c = box((w - 0.5) / 2 - 0.04, 0.11, 0.62, M.fabricCream, (i - 0.5) * ((w - 0.5) / 2), 0.52, 0.06);
    c.rotation.z = (i - 0.5) * 0.015; g.add(c);
  }
  // throw blanket draped over the back
  const bl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1, 12, 12), M.fabricCream);
  const pos = bl.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), x = pos.getX(i);
    pos.setZ(i, Math.sin(x * 8) * 0.02 + Math.sin(y * 5) * 0.02);
  }
  bl.geometry.computeVertexNormals();
  bl.rotation.x = -Math.PI / 2; bl.rotation.z = 0.2;
  bl.position.set(0.45, 0.81, 0.02); g.add(bl);
  return g;
}

export function bed(w = 1.15, l = 1.95) {
  const g = new THREE.Group();
  // legs + rails: the old version was one solid slab sitting on the floor, which read as a cot
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(box(0.075, 0.34, 0.075, M.bedTimber, sx * (w / 2 - 0.07), 0.17, sz * (l / 2 - 0.09)));
  }
  g.add(box(w, 0.12, l, M.bedTimber, 0, 0.4, 0));                 // frame
  g.add(box(w - 0.04, 0.2, l - 0.04, M.fabricCream, 0, 0.56, 0)); // mattress
  // duvet with a rolled top edge and a draped side
  const quiltMat = M.fabricRed.clone();
  quiltMat.color = new THREE.Color(0xbb7d63);          // dark red read as black in the bedroom light
  const blanket = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.06, l * 0.6, 20, 24), quiltMat);
  const p = blanket.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const edge = Math.max(0, Math.abs(x) - w * 0.45);
    p.setZ(i, 0.02 + Math.sin(x * 5) * 0.016 + Math.sin(y * 7 + 1) * 0.014 - Math.min(0.16, edge * 0.75));
  }
  blanket.geometry.computeVertexNormals();
  blanket.rotation.x = -Math.PI / 2;
  blanket.position.set(0, 0.67, l * 0.16); g.add(blanket);
  // fold-back roll at the head end
  const sheet = box(w - 0.02, 0.05, l * 0.3, M.fabricCream, 0, 0.665, -l * 0.16);
  g.add(sheet);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, w + 0.06, 12), M.fabricCream);
  roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.68, -l * 0.22); g.add(roll);
  for (const s2 of [-1, 1]) {
    const pillow = box(w * 0.42, 0.14, 0.32, M.fabricCream, s2 * w * 0.23, 0.72, -l / 2 + 0.26);
    pillow.rotation.x = -0.12; pillow.rotation.z = s2 * 0.05; g.add(pillow);
  }
  // headboard + posts
  g.add(box(w + 0.06, 0.62, 0.055, M.bedTimber, 0, 0.64, -l / 2 - 0.03));
  for (const s2 of [-1, 1]) g.add(box(0.06, 0.95, 0.06, M.bedTimber, s2 * (w / 2 + 0.01), 0.475, -l / 2 - 0.03));
  return g;
}

export function wardrobe(w = 1.2, h = 2.0, d = 0.55) {
  const g = new THREE.Group();
  g.add(box(w, h, d, M.wardrobeBody, 0, h / 2, 0));
  for (const s of [-1, 1]) {
    const door = box(w / 2 - 0.02, h - 0.08, 0.03, M.wardrobeDoor, s * w / 4, h / 2, d / 2 + 0.01);
    g.add(door);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), M.brass);
    hd.position.set(s * 0.03, h / 2, d / 2 + 0.04); g.add(hd);
  }
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.42, h * 0.62), M.mirror);
  mirror.position.set(w * 0.02, h * 0.56, d / 2 + 0.03); g.add(mirror);
  g.userData.mirror = mirror;
  return g;
}

export function tvSet() {
  // 1980s 14" black-and-white portable, the kind that sat in every 唐樓 flat: cream plastic
  // shell gone yellow, a deep convex tube with thick glass, two rotary dials on a narrow
  // control strip, speaker slots underneath and a telescopic aerial out of the top corner.
  const g = new THREE.Group(); g.userData.dynamic = true;

  const W = 0.46, H = 0.355, D = 0.355;
  const rrect = (w, h, r) => {
    const s2 = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    s2.moveTo(x + r, y);
    s2.lineTo(x + w - r, y); s2.quadraticCurveTo(x + w, y, x + w, y + r);
    s2.lineTo(x + w, y + h - r); s2.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s2.lineTo(x + r, y + h); s2.quadraticCurveTo(x, y + h, x, y + h - r);
    s2.lineTo(x, y + r); s2.quadraticCurveTo(x, y, x + r, y);
    return s2;
  };

  // --- aged plastic: cream gone the colour of old teeth, 40 years of kitchen grease
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x968a70, roughness: 0.84, metalness: 0.0, envMapIntensity: 0.11 });
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x8b7f68, roughness: 0.86, metalness: 0.0, envMapIntensity: 0.1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x25241f, roughness: 0.66, metalness: 0.05, envMapIntensity: 0.2 });
  const knobMat = new THREE.MeshStandardMaterial({ color: 0x2b2823, roughness: 0.52, metalness: 0.08, envMapIntensity: 0.3 });

  // --- case: rounded front, slightly smaller back (CRT taper)
  const shellGeo = new THREE.ExtrudeGeometry(rrect(W, H, 0.03), {
    depth: D * 0.52, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 5,
  });
  shellGeo.translate(0, 0, -D * 0.26);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.y = H / 2; g.add(shell);

  const humpGeo = new THREE.BoxGeometry(W * 0.92, H * 0.9, D * 0.46, 1, 1, 1);
  {
    const pos = humpGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) < 0) { pos.setX(i, pos.getX(i) * 0.76); pos.setY(i, pos.getY(i) * 0.78); }
    }
    humpGeo.computeVertexNormals();
  }
  const hump = new THREE.Mesh(humpGeo, shellMat);
  hump.position.set(0, H / 2, -D * 0.5); g.add(hump);

  const FACE = D * 0.26 + 0.011;   // front plane of the case

  // --- screen recess: a rounded-rect frame with a hole, and a gently domed glass behind it.
  // A sphere cap gave a perfect ellipse; real tubes are rounded rectangles with a slight bulge,
  // so the frame's inner hole supplies the silhouette and a subdivided plane does the curvature.
  const outer = rrect(0.356, 0.272, 0.02);
  outer.holes.push(rrect(0.302, 0.222, 0.014));
  const frameGeo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.01, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 7,
  });
  const frame = new THREE.Mesh(frameGeo, darkMat);
  frame.position.set(-0.048, H / 2, FACE - 0.002); g.add(frame);

  // dark throat behind the glass so no light leaks through the hole
  const throat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.03), new THREE.MeshStandardMaterial({
    color: 0x0a0b09, roughness: 0.9, metalness: 0, envMapIntensity: 0.05,
  }));
  throat.position.set(-0.048, H / 2, FACE - 0.02); g.add(throat);

  const SCW = 0.318, SCH = 0.238;
  const capGeo = new THREE.PlaneGeometry(SCW, SCH, 28, 22);
  {
    const pos = capGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i) / (SCW / 2), ny = pos.getY(i) / (SCH / 2);
      pos.setZ(i, 0.013 * (1 - nx * nx) * (1 - ny * ny));
    }
    capGeo.computeVertexNormals();
  }

  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;

  const screenMat = new THREE.MeshStandardMaterial({
    color: 0x12150f, roughness: 0.5, metalness: 0.0, envMapIntensity: 0.12,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.15,
  });
  const screen = new THREE.Mesh(capGeo, screenMat);
  screen.position.set(-0.048, H / 2, FACE - 0.001); g.add(screen);

  // --- right hand control strip
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.118, H * 0.86, 0.008), panelMat);
  strip.position.set(0.168, H / 2, FACE + 0.002); g.add(strip);

  const dial = (y, r) => {
    const base = cyl(r, r, 0.013, knobMat, 20).rotateX(Math.PI / 2);
    base.position.set(0.166, y, FACE + 0.011); g.add(base);
    const skirt = cyl(r * 1.16, r * 1.16, 0.006, darkMat, 20).rotateX(Math.PI / 2);
    skirt.position.set(0.166, y, FACE + 0.006); g.add(skirt);
    const notch = box(0.004, r * 0.62, 0.004, shellMat, 0.166, y + r * 0.42, FACE + 0.018);
    g.add(notch);
    // channel ring ticks
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const t = box(0.003, 0.008, 0.002, darkMat, 0.166 + Math.cos(a) * r * 1.55, y + Math.sin(a) * r * 1.55, FACE + 0.007);
      t.rotation.z = a; g.add(t);
    }
  };
  dial(H / 2 + 0.082, 0.028);
  dial(H / 2 + 0.018, 0.022);

  // slider for brightness
  g.add(box(0.014, 0.05, 0.004, darkMat, 0.166, H / 2 - 0.03, FACE + 0.007));

  // speaker slots under the dials
  for (let i = 0; i < 7; i++) {
    g.add(box(0.092, 0.005, 0.006, darkMat, 0.166, H / 2 - 0.074 - i * 0.0125, FACE + 0.006));
  }

  // brand plate on the bezel
  g.add(box(0.052, 0.013, 0.003, darkMat, -0.152, H / 2 - 0.145, FACE + 0.003));

  // --- telescopic aerial out of the top corner
  const aerial = new THREE.Group();
  aerial.position.set(0.168, H - 0.004, -0.034);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), darkMat); aerial.add(ball);
  const rod = (len, r0, r1, tiltZ, tiltX) => {
    const a = new THREE.Group();
    const seg1 = cyl(r0, r1, len * 0.55, M.chrome, 8);
    seg1.position.y = len * 0.275; a.add(seg1);
    const seg2 = cyl(r0 * 0.62, r0 * 0.42, len * 0.5, M.chrome, 8);
    seg2.position.y = len * 0.78; a.add(seg2);
    a.rotation.set(tiltX, 0, tiltZ);
    return a;
  };
  aerial.add(rod(0.38, 0.0042, 0.0032, -0.26, 0.05));
  aerial.add(rod(0.31, 0.0038, 0.0030, -0.58, -0.12));
  g.add(aerial);

  // --- feet + power lead
  for (const sgn of [-1, 1]) g.add(box(0.05, 0.012, 0.03, darkMat, sgn * 0.155, 0.006, 0.115));
  for (const sgn of [-1, 1]) g.add(box(0.04, 0.01, 0.026, darkMat, sgn * 0.14, 0.005, -0.13));
  const cord1 = cyl(0.005, 0.005, 0.16, darkMat, 6);
  cord1.position.set(-0.16, 0.06, -0.2); cord1.rotation.set(0.9, 0.3, 0.4); g.add(cord1);

  // --- animated static: coarse grain, rolling band, occasional vertical hold slip
  let acc = 0, seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed & 0x7fffffff) / 2147483647; };
  g.userData.animate = (t, dt, reduceFlashes = false) => {
    if (reduceFlashes) { screenMat.emissiveIntensity = 1.08; return; }
    acc += dt;
    if (acc < 0.055) return; acc = 0;
    const w = 128, h = 96;
    const img = ctx.createImageData(w, h);
    const band = (t * 26) % h;
    for (let y = 0; y < h; y++) {
      const rowGain = 0.55 + 0.45 * Math.sin((y / h) * Math.PI);
      const nearBand = Math.max(0, 1 - Math.abs(y - band) / 9);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const v = (rnd() * 190) * rowGain + nearBand * 34;
        const g2 = Math.min(255, v * 1.02), b2 = Math.min(255, v * 0.96);
        img.data[i] = v; img.data[i + 1] = g2; img.data[i + 2] = b2; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    for (let y = 0; y < h; y += 2) ctx.fillRect(0, y, w, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 1; y < h; y += 2) ctx.fillRect(0, y, w, 1);
    tex.needsUpdate = true;
    screenMat.emissiveIntensity = 1.08 + Math.sin(t * 37.0) * 0.04;
  };
  return g;
}

// ---------------------------------------------------------------- altar
export function altarTable(w = 1.5, d = 0.5, h = 0.82) {
  const g = new THREE.Group();
  g.add(box(w, 0.06, d, M.shrineRed, 0, h, 0));
  g.add(box(w - 0.12, 0.22, 0.04, M.shrineDark, 0, h - 0.16, d / 2 - 0.05));
  for (const s of [-1, 1]) {
    g.add(box(0.07, h, 0.07, M.shrineRed, s * (w / 2 - 0.06), h / 2, d / 2 - 0.06));
    g.add(box(0.07, h, 0.07, M.shrineRed, s * (w / 2 - 0.06), h / 2, -d / 2 + 0.06));
  }
  return g;
}

export function incenseBurner(r = 0.1, { sticks = 5, lit = sticks } = {}) {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, r * 0.55, 18), M.brass);
  bowl.position.y = r * 0.3; g.add(bowl);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 6, 20), M.brass);
  rim.rotation.x = Math.PI / 2; rim.position.y = r * 0.55; g.add(rim);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.TorusGeometry(r * 0.18, 0.006, 5, 10), M.brass);
    ear.position.set(s * r * 0.9, r * 0.45, 0); g.add(ear);
  }
  const ash = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.85, 0.01, 14), M.dirt);
  ash.position.y = r * 0.55; g.add(ash);
  const embers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0045, 8, 6), M.bulbRed, sticks);
  embers.name = 'incense-embers'; embers.userData.dynamic = true;
  const pose = new THREE.Object3D(), tip = new THREE.Vector3();
  for (let i = 0; i < sticks; i++) {
    const offset = i - (sticks - 1) / 2;
    const holder = new THREE.Group();
    holder.name = 'incense-stick-' + (i + 1);
    holder.position.set(offset * r * 0.44, r * 0.55, Math.abs(offset) * r * 0.1);
    holder.rotation.z = -offset * 0.075;
    const shaft = cyl(0.0024, 0.0024, 0.44, M.incense, 6);
    shaft.position.y = 0.214; holder.add(shaft);
    const char = cyl(0.0026, 0.0026, 0.009, M.dirt, 6);
    char.position.y = 0.435; holder.add(char); g.add(holder);
    holder.updateMatrix();
    tip.set(0, 0.44, 0).applyMatrix4(holder.matrix);
    pose.position.copy(tip); pose.scale.set(0.8, 0.55, 0.8); pose.updateMatrix();
    embers.setMatrixAt(i, pose.matrix);
  }
  embers.instanceMatrix.needsUpdate = true;
  // Preserve the full envelope at count=0 so the first frame cannot cache empty bounds.
  embers.computeBoundingSphere();
  g.add(embers);
  const setLitCount = count => {
    embers.count = Math.max(0, Math.min(sticks, Math.trunc(count)));
  };
  setLitCount(lit);
  g.userData.incense = { embers, setLitCount, get litCount() { return embers.count; } };
  return g;
}

export function candle(h = 0.16) {
  const g = new THREE.Group(); g.userData.dynamic = true;
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, h, 10), M.candleWax);
  wax.position.y = h / 2; g.add(wax);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.2, 0.45) }));
  flame.scale.set(1, 2.2, 1); flame.position.y = h + 0.014; g.add(flame);
  g.userData.flame = flame;
  g.userData.animate = (t) => {
    const f = 1 + Math.sin(t * 17) * 0.09 + Math.sin(t * 31) * 0.05;
    flame.scale.set(f, 2.2 * f, f);
  };
  return g;
}

// ---------------------------------------------------------------- street props
export function crate(w = 0.5, h = 0.36, d = 0.36, mat = M.woodRaw) {
  const g = new THREE.Group();
  g.add(box(w, h, d, mat, 0, h / 2, 0));
  for (const s of [-1, 1]) {
    g.add(box(w + 0.01, 0.03, 0.03, M.woodTable, 0, h * 0.18, s * (d / 2 + 0.005)));
    g.add(box(w + 0.01, 0.03, 0.03, M.woodTable, 0, h * 0.86, s * (d / 2 + 0.005)));
  }
  return g;
}

export function cardboardBox(w = 0.45, h = 0.35, d = 0.4) {
  const g = new THREE.Group();
  g.add(box(w, h, d, M.cardboard, 0, h / 2, 0));
  g.add(box(w + 0.004, 0.01, d * 0.5, M.cardboardDark, 0, h + 0.004, 0));
  const tape = box(0.09, 0.002, d + 0.002, M.cardboardDark, 0, h + 0.012, 0);
  g.add(tape);
  return g;
}

export function bicycle() {
  const g = new THREE.Group();
  const wheelG = new THREE.TorusGeometry(0.33, 0.018, 6, 24);
  const tireG = new THREE.TorusGeometry(0.34, 0.012, 5, 24);
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(wheelG, M.metalGalv); rim.position.set(s * 0.52, 0.34, 0); g.add(rim);
    const tire = new THREE.Mesh(tireG, M.rubber); tire.position.set(s * 0.52, 0.34, 0); g.add(tire);
    for (let i = 0; i < 12; i++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.64, 3), M.metalGalv);
      sp.position.set(s * 0.52, 0.34, 0); sp.rotation.z = i / 12 * Math.PI; g.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), M.metalDark);
    hub.rotation.x = Math.PI / 2; hub.position.set(s * 0.52, 0.34, 0); g.add(hub);
  }
  const pts = [[-0.52, 0.34], [-0.1, 0.34], [-0.02, 0.72], [-0.4, 0.86], [-0.52, 0.34]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const t = cyl(0.016, 0.016, len, M.metalDark, 6);
    t.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
    t.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
    g.add(t);
  }
  const fork = cyl(0.014, 0.014, 0.62, M.metalDark, 6);
  fork.position.set(0.44, 0.6, 0); fork.rotation.z = 0.18; g.add(fork);
  const bars = cyl(0.013, 0.013, 0.52, M.metalDark, 6);
  bars.rotation.x = Math.PI / 2; bars.position.set(0.5, 0.92, 0); g.add(bars);
  for (const s of [-1, 1]) g.add(cyl(0.019, 0.019, 0.1, M.rubber, 6).translateX(0.5).translateY(0.92).translateZ(s * 0.25).rotateX(Math.PI / 2));
  const seat = box(0.22, 0.05, 0.12, M.leather, -0.12, 0.92, 0); g.add(seat);
  const seatPost = cyl(0.012, 0.012, 0.2, M.metalDark, 5); seatPost.position.set(-0.12, 0.82, 0); g.add(seatPost);
  // basket
  const basket = new THREE.Group();
  for (let i = 0; i < 6; i++) basket.add(box(0.3, 0.004, 0.004, M.metalRust, 0, i * 0.035, 0.12));
  for (let i = 0; i < 6; i++) basket.add(box(0.3, 0.004, 0.004, M.metalRust, 0, i * 0.035, -0.12));
  basket.position.set(0.5, 0.74, 0); g.add(basket);
  // chain guard
  g.add(box(0.34, 0.07, 0.02, M.metalDark, -0.02, 0.36, 0.07));
  return g;
}

export function acUnit() {
  const g = new THREE.Group();
  g.add(box(0.78, 0.55, 0.32, M.metalGalv, 0, 0, 0));
  const fan = new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), M.blackMetal);
  fan.position.set(-0.16, 0, 0.165); g.add(fan);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10), M.metalDark);
  hub.rotation.x = Math.PI / 2; hub.position.set(-0.16, 0, 0.18); g.add(hub);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    g.add(box(0.36, 0.005, 0.005, M.metalDark, -0.16, Math.sin(a) * 0.09, 0.175));
  }
  for (let i = 0; i < 6; i++) g.add(box(0.34, 0.004, 0.004, M.metalDark, 0.2, -0.18 + i * 0.07, 0.166));
  // bracket
  g.add(box(0.8, 0.03, 0.03, M.metalRust, 0, -0.3, -0.15));
  return g;
}

export function bucket(r = 0.17, h = 0.3, mat = M.plasticBlue) {
  const g = new THREE.Group();
  const baseR = r * 0.82;
  const wall = Math.min(0.012, r * 0.07);
  const innerRimR = r - wall;
  const innerBaseR = Math.max(0.02, baseR - wall);
  const floorY = Math.min(0.016, h * 0.08);
  // Watertight lathe shell so overhead views show an opaque inner wall and solid floor.
  const pts = [
    [0, 0],
    [baseR, 0],
    [r, h - 0.008],
    [r + 0.008, h - 0.004],
    [r + 0.006, h + 0.006],
    [innerRimR - 0.003, h + 0.006],
    [innerRimR, h - 0.006],
    [innerBaseR, floorY],
    [0, floorY],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const shell = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), mat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  g.add(shell);
  return g;
}

export function mop() {
  const g = new THREE.Group();
  const handle = cyl(0.012, 0.012, 1.25, M.woodRaw, 6);
  handle.position.y = 0.72; handle.rotation.z = 0.12; g.add(handle);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.12, 10), M.fabricCream);
  head.position.set(0.08, 0.07, 0); g.add(head);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const strand = cyl(0.004, 0.006, 0.16, M.fabricCream, 4);
    strand.position.set(0.08 + Math.cos(a) * 0.1, 0.02, Math.sin(a) * 0.1);
    strand.rotation.z = Math.cos(a) * 0.4; strand.rotation.x = Math.sin(a) * 0.4; g.add(strand);
  }
  return g;
}

export function trashBag() {
  const geo = new THREE.SphereGeometry(0.26, 14, 10);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 22) * Math.cos(v.y * 19) * 0.02 + Math.sin(v.z * 31) * 0.012;
    v.addScaledVector(v.clone().normalize(), n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, M.plasticGreen);
  m.scale.y = 1.15; m.castShadow = true;
  const g = new THREE.Group(); g.add(m); m.position.y = 0.28;
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 5, 10), M.plasticGreen);
  tie.rotation.x = Math.PI / 2; tie.position.y = 0.56; g.add(tie);
  return g;
}

// ---------------------------------------------------------------- detail
export function pictureFrame(tex, w = 0.36, h = 0.46, frameMat = M.woodDark) {
  const g = new THREE.Group();
  g.add(box(w + 0.05, h + 0.05, 0.025, frameMat, 0, 0, 0));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.85, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.04,
  }));
  pic.name = 'photo-print';
  pic.position.z = 0.014; g.add(pic);
  return g;
}

export function poster(name, w = 0.42, h = 0.6, opts = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), posterMat(name, opts));
  m.receiveShadow = true;
  return m;
}

export function stuckPoster(name, w, h, opts) {
  const p = poster(name, w, h, opts);
  // slight curl at one corner
  p.geometry = new THREE.PlaneGeometry(w, h, 6, 6);
  const pos = p.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const d = (x / w + 0.5) * (0.5 - y / h);
    pos.setZ(i, d * 0.02 + Math.sin(x * 9) * 0.0015);
  }
  p.geometry.computeVertexNormals();
  return p;
}

/** Soft black contact blob for the floor under furniture (1 draw call). */
export function blobShadow(w, d, opacity = 0.34) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.blob.clone());
  m.material.opacity = opacity;
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

export function sticker(name, w, h, opacity = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), decalMat(name, opacity));
  m.renderOrder = 2;
  return m;
}

export function stackOfBooks(n = 4) {
  const g = new THREE.Group();
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = rand(0.18, 0.26), d = rand(0.13, 0.19), h = rand(0.02, 0.045);
    const b = box(w, h, d, i % 2 ? M.fabricGreen : M.paper, rand(-0.03, 0.03), y + h / 2, rand(-0.02, 0.02), rand(-0.2, 0.2));
    g.add(b); y += h;
  }
  return g;
}

export function newspapers(n = 8) {
  const g = new THREE.Group();
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.30, d = 0.22;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({
      map: T.art.newspaper, color: 0xb9ad95, roughness: 1, side: THREE.DoubleSide,
    }));
    p.rotation.x = -Math.PI / 2; p.rotation.z = rand(-0.15, 0.15);
    p.position.set(rand(-0.03, 0.03), y + 0.002, rand(-0.02, 0.02));
    g.add(p); y += 0.004;
  }
  return g;
}

export function hangingCloth(w = 0.5, h = 0.7, mat = M.fabricCream) {
  const geo = new THREE.PlaneGeometry(w, h, 12, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, Math.sin(x * 9 + y * 3) * 0.012 + Math.sin(y * 5) * 0.01);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function curtain(w = 1.0, h = 2.0, mat = M.curtain) {
  const geo = new THREE.PlaneGeometry(w, h, 24, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    pos.setZ(i, Math.sin((x / w) * Math.PI * 6) * 0.045 + Math.sin((x / w) * Math.PI * 2.3) * 0.02);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function shrineLight() {
  const g = new THREE.Group(); g.userData.dynamic = true;
  g.add(box(0.34, 0.5, 0.2, M.shrineDark, 0, 0.25, 0));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.28, 0.14) }));
  glow.position.set(0, 0.27, 0.101); g.add(glow);
  return g;
}
