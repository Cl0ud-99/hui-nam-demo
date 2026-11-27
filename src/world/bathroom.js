import * as THREE from 'three';
import { M, posterMat, decalMat } from '../core/materials.js';
import { T } from '../core/textures.js';
import { box, cyl, mesh, planeGeo, rand, damp } from '../core/util.js';
import { beveledBox } from '../core/geometry.js';
import { wallGroup } from './buildutil.js';
import { sticker, blobShadow } from '../core/props.js';
import { APT, BATH } from './apartment.js';

export function buildBathroom(W) {
  const { x0, x1, z0, z1 } = BATH;
  const y0 = APT.y0, h = 2.6, cy = y0 + h;
  const hWall = APT.h;            // shell goes all the way to the flat's ceiling
  const cyw = y0 + hWall / 2;
  const g = new THREE.Group(); W.root.add(g);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

  // shell
  // the bathroom floor is small and mostly in shadow: skip the planar reflector here, it costs
  // a whole extra scene pass in the tightest room in the game. Env-map + low roughness reads wet.
  const floorMat = M.floorBathT.clone();
  floorMat.roughness = 0.62; floorMat.metalness = 0.0;   // old glazed tiles are dull, not wet-look
  floorMat.color = new THREE.Color(0xb6ac9c);
  const floor = new THREE.Mesh(planeGeo(x1 - x0, z1 - z0), floorMat);
  // the flat's own floor plane covers this footprint at y0+0.010 — sit 6 mm above it or the
  // bathroom floor is simply hidden underneath (which is why it read as bedroom floorboards)
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, y0 + 0.016, cz); floor.receiveShadow = true; g.add(floor);
  W.upperHide.push(floor);

  const ceil = new THREE.Mesh(planeGeo(x1 - x0, z1 - z0), M.ceilingDirty);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(cx, cy, cz); g.add(ceil);

  // ------------------------------------------------------------------ shell
  // One solid box per wall, built so the INNER face sits exactly on the room boundary and the
  // OUTER face is 12 cm into the neighbouring room. Each box carries a per-face material array:
  // tiles inward, the same peeling plaster as the rest of the flat outward. Zero-thickness
  // planes are what made this room read as "transparent" from the corridor.
  const WALL_T = 0.12;
  const tileMat = (len, hh) => {
    const m = M.tileWallDirty.clone();
    if (m.map) {
      m.map = m.map.clone();
      m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
      m.map.repeat.set(Math.max(1, len / 1.35), Math.max(1, hh / 1.35));
      m.map.needsUpdate = true;
    }
    m.roughness = 0.58; m.metalness = 0.02;
    return m;
  };
  // face order in three.js BoxGeometry: +x, -x, +y, -y, +z, -z
  const wallBox = (w, hh, d, cx, cy2, cz2, innerFace, len, hh2) => {
    const inner = tileMat(len, hh2);
    const mats = [M.wallPeelWarm, M.wallPeelWarm, M.wallPeelWarm, M.wallPeelWarm, M.wallPeelWarm, M.wallPeelWarm];
    mats[innerFace] = inner;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mats);
    m.position.set(cx, cy2, cz2);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.dynamic = true;   // multi-material: must not be merged into a single-material bucket
    g.add(m);
    return m;
  };

  const bw = x1 - x0, bd = z1 - z0;
  const cyc = y0 + h / 2;
  // north (sink) wall: interior face looks toward +z
  wallBox(bw + WALL_T * 2, hWall, WALL_T, cx, cyw, z0 - WALL_T / 2 + 0.004, 4, bw, hWall);
  W.colliders.push({ minX: x0 - 0.05, maxX: x1 + 0.05, minZ: z0 - WALL_T, maxZ: z0 + 0.004, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });
  // south wall: interior face looks toward -z
  wallBox(bw + WALL_T * 2, hWall, WALL_T, cx, cyw, z1 + WALL_T / 2 - 0.004, 5, bw, hWall);
  W.colliders.push({ minX: x0 - 0.05, maxX: x1 + 0.05, minZ: z1 - 0.004, maxZ: z1 + WALL_T, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });
  // east wall: interior face looks toward -x
  wallBox(WALL_T, hWall, bd, x1 + WALL_T / 2 - 0.006, cyw, cz, 1, bd, hWall);
  W.colliders.push({ minX: x1 - 0.006, maxX: x1 + WALL_T, minZ: z0, maxZ: z1, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });
  // west wall: interior face looks toward +x, split around the doorway (z 3.8 .. 4.75)
  const WD0 = 3.8, WD1 = 4.75, WD_H = 2.1;
  wallBox(WALL_T, hWall, WD0 - z0, x0 - WALL_T / 2 + 0.006, cyw, (z0 + WD0) / 2, 0, WD0 - z0, hWall);
  wallBox(WALL_T, hWall, z1 - WD1, x0 - WALL_T / 2 + 0.006, cyw, (WD1 + z1) / 2, 0, z1 - WD1, hWall);
  wallBox(WALL_T, hWall - WD_H, WD1 - WD0, x0 - WALL_T / 2 + 0.006, y0 + WD_H + (hWall - WD_H) / 2, (WD0 + WD1) / 2, 0, WD1 - WD0, hWall - WD_H);
  W.colliders.push({ minX: x0 - WALL_T, maxX: x0 + 0.006, minZ: z0, maxZ: WD0, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });
  W.colliders.push({ minX: x0 - WALL_T, maxX: x0 + 0.006, minZ: WD1, maxZ: z1, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });


  // tile wainscot strip (darker green band)
  const band = new THREE.Mesh(planeGeo(x1 - x0, 0.9), M.tileWallBlue);
  band.position.set(cx, y0 + 0.45, z0 + 0.012); g.add(band);
  const band2 = new THREE.Mesh(planeGeo(x1 - x0, 0.9), M.tileWallBlue);
  band2.rotation.y = Math.PI; band2.position.set(cx, y0 + 0.45, z1 - 0.012); g.add(band2);
  // the same band on the side walls, otherwise the room reads as two different finishes
  const band3 = new THREE.Mesh(planeGeo(z1 - z0, 0.9), M.tileWallBlue);
  band3.rotation.y = -Math.PI / 2; band3.position.set(x1 - 0.012, y0 + 0.45, cz); g.add(band3);
  for (const [bz0, bz1] of [[z0, WD0], [WD1, z1]]) {
    const band4 = new THREE.Mesh(planeGeo(bz1 - bz0, 0.9), M.tileWallBlue);
    band4.rotation.y = Math.PI / 2;
    band4.position.set(x0 + 0.012, y0 + 0.45, (bz0 + bz1) / 2);
    g.add(band4);
  }

  // ---------------------------------------------------------------- fixtures
  // sink
  const sink = new THREE.Group(); sink.position.set(2.45, y0, z0 + 0.3); g.add(sink);
  const pedestalShadow = blobShadow(0.72, 0.72, 0.55);
  pedestalShadow.position.set(2.45, y0 + 0.024, z0 + 0.28); g.add(pedestalShadow);
  // The rear cutaway in the pedestal leaves room to see the waste trap from the side.
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.105, 0.655, 18, 1, true, -2 * Math.PI / 3, 4 * Math.PI / 3), M.porcelain);
  pedestal.position.set(0, 0.3275, -0.02); sink.add(pedestal);
  // One continuous porcelain shell: outside wall, rolled lip, tap deck, basin and waste throat.
  // The inner rings sit forward of the outside rings to leave a wider deck behind the bowl.
  const drainZ = 0.035;
  const profile = [
    // radius, height, depth scale, z offset
    [0.026, 0.650, 1.0, drainZ], [0.092, 0.650, 0.83, 0.022],
    [0.139, 0.674, 0.86, 0.005], [0.179, 0.724, 0.95, -0.004],
    [0.221, 0.798, 1.025, -0.020], [0.243, 0.841, 1.035, -0.032],
    [0.252, 0.860, 1.025, -0.035], [0.250, 0.872, 1.025, -0.035],
    [0.242, 0.878, 1.02, -0.034], [0.230, 0.874, 1.01, -0.029],
    [0.202, 0.867, 0.955, -0.010], [0.184, 0.865, 0.88, 0.027],
    [0.175, 0.856, 0.88, 0.034], [0.160, 0.821, 0.87, 0.036],
    [0.139, 0.766, 0.85, 0.036], [0.111, 0.717, 0.84, drainZ],
    [0.078, 0.687, 0.88, drainZ], [0.051, 0.673, 0.94, drainZ],
    [0.024, 0.666, 1.0, drainZ], [0.024, 0.651, 1.0, drainZ],
    [0.026, 0.650, 1.0, drainZ],
  ];
  const basinMat = M.porcelain.clone(); basinMat.color.setHex(0xcfc9b8);
  const basinGeo = new THREE.LatheGeometry(profile.map(([radius, height]) => new THREE.Vector2(radius, height)), 40);
  const basinVertices = basinGeo.attributes.position;
  for (let i = 0; i < basinVertices.count; i++) {
    const [, , depthScale, offset] = profile[i % profile.length];
    basinVertices.setZ(i, basinVertices.getZ(i) * depthScale + offset);
  }
  basinGeo.computeVertexNormals();
  // A lathe duplicates the seam for its UVs. Average the normals there after shaping the deck.
  const normals = basinGeo.attributes.normal, seam = basinVertices.count - profile.length;
  const normal = new THREE.Vector3(), opposite = new THREE.Vector3();
  for (let i = 0; i < profile.length; i++) {
    normal.fromBufferAttribute(normals, i).add(opposite.fromBufferAttribute(normals, seam + i)).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
    normals.setXYZ(seam + i, normal.x, normal.y, normal.z);
  }
  const basin = new THREE.Mesh(basinGeo, basinMat);
  basin.scale.x = 1.18; basin.receiveShadow = true; sink.add(basin);
  // Perforated waste strainer with a dark seat beneath the holes.
  const grateShape = new THREE.Shape();
  grateShape.absarc(0, 0, 0.031, 0, Math.PI * 2, false);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, hole = new THREE.Path();
    hole.absarc(Math.cos(a) * 0.014, Math.sin(a) * 0.014, 0.0028, 0, Math.PI * 2, true);
    grateShape.holes.push(hole);
  }
  const drain = new THREE.Mesh(new THREE.ShapeGeometry(grateShape, 8), M.metalGalv);
  drain.rotation.x = -Math.PI / 2; drain.position.set(0, 0.668, drainZ); sink.add(drain);
  const drainSeat = cyl(0.031, 0.027, 0.019, M.metalDark, 16);
  drainSeat.position.set(0, 0.653, drainZ); sink.add(drainSeat);
  // --- basin mixer tap, modelled on a real single-lever monobloc ---
  // escutcheon -> straight body -> swept gooseneck -> nozzle/aerator, with one lever on top
  const tap = new THREE.Group(); tap.position.set(0.02, 0.866, -0.176); tap.rotation.y = 0.12; sink.add(tap);
  tap.add(cyl(0.044, 0.047, 0.012, M.chrome, 24).translateY(0.006));                 // 1 base plate on the deck
  tap.add(cyl(0.027, 0.0235, 0.062, M.chrome, 20).translateY(0.043));                // 2 body column
  tap.add(cyl(0.0285, 0.0285, 0.008, M.chrome, 20).translateY(0.077));               // 3 collar
  const spoutCurve = new THREE.CatmullRomCurve3([                                     // 4 gooseneck sweep
    new THREE.Vector3(0, 0.079, 0),
    new THREE.Vector3(0, 0.106, 0.009),
    new THREE.Vector3(0, 0.126, 0.042),
    new THREE.Vector3(0, 0.129, 0.092),
    new THREE.Vector3(0, 0.120, 0.136),
    new THREE.Vector3(0, 0.107, 0.158),
  ], false, 'catmullrom', 0.4);
  const spout = new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 34, 0.0115, 14, false), M.chrome);
  spout.castShadow = true; tap.add(spout);
  tap.add(cyl(0.0145, 0.0135, 0.034, M.chrome, 16).translateY(0.094).translateZ(0.158));     // 5 nozzle
  tap.add(cyl(0.0122, 0.0122, 0.007, M.metalDark, 14).translateY(0.0755).translateZ(0.158)); // 6 aerator
  // 7 lever: flat bar lying over the body, tilted back — reads as a handle, not an antenna
  const tapLever = new THREE.Group();
  tapLever.name = 'tap-lever-pivot'; tapLever.userData.dynamic = true;
  tapLever.position.set(0, 0.084, -0.004); tap.add(tapLever);
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.011, 0.020), M.chrome);
  lever.position.set(0.035, 0.013, -0.004); lever.rotation.z = 0.24; tapLever.add(lever);
  const leverCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.020, 14), M.chrome);
  leverCap.position.set(0.071, 0.022, -0.004); leverCap.rotation.z = Math.PI / 2; tapLever.add(leverCap);
  tap.add(cyl(0.0175, 0.0175, 0.020, M.chrome, 14).translateY(0.084).translateZ(-0.004));   // lever boss
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0040, 0.275, 8, 1, true), M.glass);
  water.position.set(0, -0.065, 0.158); water.visible = false; tap.add(water);       // stream (off until used)
  let waterOn = false;
  const setTapOn = (on) => {
    waterOn = Boolean(on);
    water.visible = waterOn;
    heaterIndicator.material.color.setHex(waterOn ? 0xff6a4a : 0x341a17);
    heaterIndicator.material.emissiveIntensity = waterOn ? 4.5 : 0;
    heaterLight.userData.base = (waterOn ? 2.6 : 0.45) * 0.55;
    heaterLight.intensity = heaterLight.userData.base;
    // A fresh/reset scene must never inherit an unfinished handle pose.
    if (!W.story?.started || W.reduceMotion) tapLever.rotation.z = waterOn ? 0.38 : 0;
    W.audio?.water(waterOn);
  };
  W.animate((_time, dt) => {
    const target = waterOn ? 0.38 : 0;
    const angle = W.reduceMotion ? target : damp(tapLever.rotation.z, target, 18, dt);
    tapLever.rotation.z = Math.abs(angle - target) < 0.0008 ? target : angle;
  });
  W.hotspot({
    x: 2.47, y: y0 + 0.93, z: z0 + 0.3, w: 0.4, h: 0.4, d: 0.4,
    prompt: () => (waterOn ? '關水喉' : '開水喉'),
    room: 'bath',
    range: 1.9,
    use: () => {
      W.story?.useTap();
    },
  });
  // The waste descends through the pedestal's rear cutaway and rises before entering the wall.
  const wasteCurve = new THREE.CatmullRomCurve3([
    [0, 0.649, drainZ], [0, 0.53, drainZ], [0.019, 0.47, -0.066],
    [0.10, 0.435, -0.15], [0.151, 0.34, -0.153], [0.15, 0.275, -0.165],
    [0.133, 0.263, -0.205], [0.115, 0.325, -0.252], [0.115, 0.33, -0.299],
  ].map(p => new THREE.Vector3(...p)), false, 'centripetal');
  sink.add(new THREE.Mesh(new THREE.TubeGeometry(wasteCurve, 28, 0.017, 8, false), M.metalRust));
  const wasteEscutcheon = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.004, 6, 16), M.metalGalv);
  wasteEscutcheon.position.set(0.115, 0.33, -0.284); sink.add(wasteEscutcheon);
  const mountParts = [];
  for (const x of [-0.145, 0.145]) {
    mountParts.push(
      [x, 0.773, -0.282, 0.060, 0.126, 0.018], // plate reaches back to the tile
      [x, 0.795, -0.229, 0.039, 0.025, 0.105], // bracket arm tucks under the ceramic
      [x, 0.729, -0.270, 0.010, 0.010, 0.008], [x, 0.823, -0.270, 0.010, 0.010, 0.008],
    );
  }
  const sinkMounts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.metalGalv, mountParts.length);
  const mountDummy = new THREE.Object3D();
  for (const [i, [x, y, z, sx, sy, sz]] of mountParts.entries()) {
    mountDummy.position.set(x, y, z);
    mountDummy.scale.set(sx, sy, sz);
    mountDummy.updateMatrix();
    sinkMounts.setMatrixAt(i, mountDummy.matrix);
  }
  sinkMounts.instanceMatrix.needsUpdate = true;
  sinkMounts.receiveShadow = true; sink.add(sinkMounts);
  W.colliders.push({ minX: 2.1, maxX: 2.8, minZ: z0, maxZ: z0 + 0.5, minY: y0, maxY: y0 + 1.0, enabled: true });

  W.colliders.push({ minX: 2.12, maxX: 2.78, minZ: z0 + 0.02, maxZ: z0 + 0.68, minY: y0, maxY: y0 + 1.0, enabled: true }); // vanity

  // mirror above sink (real planar reflection), raised clear of the porcelain rear rim
  const mirror = W.makeMirror({ width: 0.66, height: 0.88, x: 2.45, y: y0 + 1.38, z: z0 + 0.045, ry: 0, room: 'bath' });
  const mirrorBack = beveledBox(0.76, 0.97, 0.035, M.metalGalv, { bevel: 0.007, bevelSegments: 2 });
  mirrorBack.position.z = -0.037; mirrorBack.castShadow = false; mirror.group.add(mirrorBack);
  const mirrorClips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.metalGalv, 4);
  const clipDummy = new THREE.Object3D();
  clipDummy.scale.set(0.058, 0.042, 0.016);
  for (let i = 0; i < 4; i++) {
    const x = (i % 2 ? 1 : -1) * 0.23, y = (i < 2 ? -1 : 1) * 0.441;
    clipDummy.position.set(x, y, 0.017);
    clipDummy.updateMatrix();
    mirrorClips.setMatrixAt(i, clipDummy.matrix);
  }
  mirrorClips.instanceMatrix.needsUpdate = true; mirror.group.add(mirrorClips);
  // Irregular desilvered patches grow inward from the glass perimeter.
  const chips = [
    [[-0.33, 0.440], [-0.265, 0.440], [-0.270, 0.434], [-0.288, 0.433], [-0.291, 0.423], [-0.301, 0.425], [-0.307, 0.411], [-0.322, 0.415], [-0.321, 0.385], [-0.33, 0.381]],
    [[0.33, -0.440], [0.33, -0.352], [0.322, -0.359], [0.325, -0.381], [0.309, -0.390], [0.312, -0.407], [0.293, -0.418], [0.289, -0.432], [0.254, -0.440]],
    [[-0.33, -0.144], [-0.318, -0.134], [-0.322, -0.124], [-0.313, -0.106], [-0.325, -0.108], [-0.33, -0.091]],
  ].map(([start, ...outline]) => {
    const shape = new THREE.Shape();
    shape.moveTo(...start);
    for (const point of outline) shape.lineTo(...point);
    shape.closePath();
    return shape;
  });
  const silveringWear = new THREE.Mesh(new THREE.ShapeGeometry(chips), M.metalDark);
  silveringWear.position.z = 0.002; mirror.group.add(silveringWear);
  // mirror light (a small warm tube above the glass)
  g.add(box(0.8, 0.05, 0.08, M.metalGalv, 2.45, y0 + 1.88, z0 + 0.1));
  const mTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.7, 10), M.tube);
  mTube.rotation.z = Math.PI / 2; mTube.position.set(2.45, y0 + 1.85, z0 + 0.12); g.add(mTube);
  // frosted cover: softens the hard white bar and kills the green rim
  const diffuser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.74, 12, 1, true),
    M.tubeDiffuser
  );
  diffuser.rotation.z = Math.PI / 2; diffuser.position.set(2.45, y0 + 1.85, z0 + 0.12); g.add(diffuser);
  W.addLight('bath', (() => {
    const l = new THREE.PointLight(0xd8ccb4, 2.8, 2.5, 2);
    l.position.set(2.45, y0 + 1.78, z0 + 0.24); return l;
  })());
  g.add(mirror.group);

  // toilet: pan (tapered base + bowl + solid rim) + close-coupled cistern against the wall.
  // The old cistern was a box floating 20 cm off the wall with nothing connecting it to the pan.
  const toilet = new THREE.Group(); toilet.position.set(3.55, y0, 4.85); toilet.rotation.y = -Math.PI / 2; g.add(toilet);
  const toiletShadow = blobShadow(1.05, 1.0, 0.5);
  toiletShadow.position.set(3.55, y0 + 0.024, 4.85); g.add(toiletShadow);
  // seat height 0.42 (was 0.585 — 15 cm too tall, it read like a bar stool)
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.115, 0.26, 24), M.porcelain);
  ped.position.set(0, 0.13, 0.05); ped.scale.z = 1.2; ped.castShadow = true; toilet.add(ped);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.165, 0.05, 24), M.porcelain);
  foot.position.set(0, 0.025, 0.05); foot.scale.z = 1.2; toilet.add(foot);
  // Sculpt one continuous porcelain shell with a recessed inner bowl so the open seat never sits over a solid disk.
  const bowlPts = [
    [0, 0.235], [0.14, 0.235], [0.176, 0.305], [0.2, 0.39], [0.205, 0.392],
    [0.205, 0.422], [0.198, 0.426], [0.162, 0.426], [0.152, 0.418],
    [0.145, 0.392], [0.122, 0.33], [0.086, 0.282], [0.058, 0.264], [0, 0.264],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 30), M.porcelain);
  bowl.position.set(0, 0, 0.17); bowl.scale.z = 1.25; bowl.castShadow = true; bowl.receiveShadow = true; toilet.add(bowl);
  // Scale local Y after rotating X by PI/2 so the torus elongates front-to-back along toilet +Z rather than vertically.
  const seat = new THREE.Mesh(new THREE.TorusGeometry(0.174, 0.028, 12, 32), M.porcelain);
  seat.rotation.x = Math.PI / 2; seat.scale.y = 1.25; seat.position.set(0, 0.443, 0.17); seat.castShadow = true; toilet.add(seat);
  // Lid hinged at the rear rim deck, angled gently back clear of both the cistern and the rear bridge.
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.186, 0.186, 0.026, 30), M.porcelain);
  lid.scale.z = 1.2; lid.position.set(0, 0.658, -0.135); lid.rotation.x = -1.78; lid.castShadow = true; toilet.add(lid);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 10), M.porcelain);
  hinge.rotation.z = Math.PI / 2; hinge.position.set(0, 0.448, -0.09); toilet.add(hinge);
  // Rear porcelain deck connecting the bowl back to the cistern flush pipe below rim level.
  toilet.add(box(0.32, 0.16, 0.28, M.porcelain, 0, 0.345, -0.2));
  // cistern: back face 4 cm off the wall, bottom clear of the seat
  toilet.add(box(0.46, 0.35, 0.2, M.porcelain, 0, 0.725, -0.31));
  toilet.add(box(0.5, 0.032, 0.24, M.porcelain, 0, 0.916, -0.31));
  toilet.add(cyl(0.036, 0.036, 0.2, M.porcelain, 12).translateY(0.5).translateZ(-0.28));
  toilet.add(cyl(0.03, 0.03, 0.02, M.metalGalv, 12).translateY(0.936).translateZ(-0.31));
  W.colliders.push({ minX: 3.1, maxX: 3.95, minZ: 4.35, maxZ: 5.25, minY: y0, maxY: y0 + 0.9, enabled: true });

  // shower: mixer valve, riser pipe, wall flanges and stepped spray rose without frozen vertical icicles
  const sh = new THREE.Group(); sh.name = 'bath-shower'; sh.position.set(2.15, y0, z1 - 0.06); sh.rotation.y = Math.PI; g.add(sh);
  sh.add(box(0.18, 0.05, 0.05, M.metalGalv, 0, 1.15, 0.025));
  for (const sx of [-0.065, 0.065]) {
    const knob = cyl(0.018, 0.018, 0.032, M.chrome, 10);
    knob.rotation.x = Math.PI / 2; knob.position.set(sx, 1.15, 0.062); sh.add(knob);
  }
  const flange = cyl(0.032, 0.032, 0.014, M.metalGalv, 12);
  flange.rotation.x = Math.PI / 2; flange.position.set(0, 2.15, 0.007); sh.add(flange);
  sh.add(cyl(0.014, 0.014, 1.0, M.metalGalv, 8).translateY(1.65).translateZ(0.025));
  const arm = cyl(0.014, 0.014, 0.25, M.metalGalv, 8);
  arm.rotation.x = Math.PI / 2; arm.position.set(0, 2.15, 0.145); sh.add(arm);
  sh.add(cyl(0.012, 0.012, 0.04, M.metalGalv, 8).translateY(2.13).translateZ(0.27));
  const headPts = [
    [0, 0.005], [0.08, 0.005], [0.084, 0], [0.095, 0],
    [0.095, 0.014], [0.028, 0.048], [0, 0.048],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const head = new THREE.Mesh(new THREE.LatheGeometry(headPts, 18), M.metalGalv);
  head.position.set(0, 2.075, 0.27); head.castShadow = true; sh.add(head);
  sh.add(cyl(0.078, 0.078, 0.004, M.blackMetal, 16).translateY(2.077).translateZ(0.27));
  // (the translucent plastic curtain and its rail were removed: it read as a floating sheet)
  // floor drain seated cleanly above the raised y0+0.016 tile surface
  g.add(cyl(0.065, 0.065, 0.006, M.metalRust, 14).translateX(2.1).translateY(y0 + 0.019).translateZ(4.9));
  for (let i = 0; i < 5; i++) g.add(box(0.095, 0.004, 0.006, M.blackMetal, 2.1, y0 + 0.0225, 4.864 + i * 0.018));

  // water heater: flat tank + a proud front cover. The old single box used the tiled
  // enamel material, whose UV scale made the front face read as an open cupboard door.
  const whMat = new THREE.MeshStandardMaterial({ color: 0xdcd5c6, roughness: 0.62, metalness: 0.02, envMapIntensity: 0.26 });
  const wh = new THREE.Group(); wh.position.set(x1 - 0.092, y0 + 1.62, 3.4); wh.rotation.y = -Math.PI / 2; g.add(wh);
  wh.add(box(0.42, 0.52, 0.15, whMat, 0, 0, 0));
  const heaterCover = beveledBox(0.385, 0.475, 0.02, whMat, { bevel: 0.003, bevelSegments: 2 });
  heaterCover.position.set(0, 0, 0.082); heaterCover.castShadow = false; wh.add(heaterCover);
  const heaterBack = beveledBox(0.46, 0.58, 0.028, M.metalGalv, { bevel: 0.004, bevelSegments: 2 });
  heaterBack.position.z = -0.071; heaterBack.castShadow = false; wh.add(heaterBack);
  const mounts = [];
  for (const sign of [-1, 1]) {
    mounts.push(
      [sign * 0.213, -0.012, -0.010, 0.021, 0.486, 0.102],
      [sign * 0.177, -0.263, -0.010, 0.048, 0.025, 0.121],
      [sign * 0.210, 0.272, -0.053, 0.013, 0.013, 0.011],
      [sign * 0.211, -0.281, -0.053, 0.013, 0.013, 0.011],
    );
  }
  const bracket = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.metalGalv, mounts.length);
  const mount = new THREE.Object3D();
  for (const [i, [x, y, z, sx, sy, sz]] of mounts.entries()) {
    mount.position.set(x, y, z);
    mount.scale.set(sx, sy, sz);
    mount.updateMatrix();
    bracket.setMatrixAt(i, mount.matrix);
  }
  bracket.instanceMatrix.needsUpdate = true;
  bracket.receiveShadow = true; wh.add(bracket);
  wh.add(box(0.385, 0.008, 0.008, M.metalGalv, 0, 0.178, 0.093));
  const dial = cyl(0.021, 0.021, 0.014, M.blackMetal, 14); dial.rotation.x = Math.PI / 2;
  dial.position.set(0.112, -0.132, 0.095); wh.add(dial);
  // Sit the control plate proud of the trim, so their overlapping faces cannot z-fight.
  wh.add(box(0.115, 0.045, 0.012, M.blackMetal, 0.055, 0.17, 0.095));
  // Hex unions seat the inlet and outlet on the bottom of the tank.
  const unions = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), M.brassDull, 6);
  const collar = [[-0.269, 0.032, 0.018], [-0.286, 0.041, 0.017], [-0.308, 0.028, 0.028]];
  let unionIdx = 0;
  for (const px of [-0.062, 0.062]) {
    wh.add(cyl(0.010, 0.010, 1.345, M.metalGalv, 6).translateX(px).translateY(-0.9325));
    wh.add(box(0.05, 0.012, 0.09, M.metalRust, px, -1.20, -0.042));
    for (const [y, diameter, length] of collar) {
      mount.position.set(px, y, 0);
      mount.scale.set(diameter, length, diameter);
      mount.updateMatrix();
      unions.setMatrixAt(unionIdx++, mount.matrix);
    }
  }
  unions.instanceMatrix.needsUpdate = true; wh.add(unions);
  const indicatorMaterial = M.bulbRed.clone();
  indicatorMaterial.color.setHex(0x341a17); indicatorMaterial.emissiveIntensity = 0;
  const heaterIndicator = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), indicatorMaterial);
  heaterIndicator.name = 'water-heater-indicator'; heaterIndicator.userData.dynamic = true;
  heaterIndicator.position.set(-0.062, 0.17, 0.095); wh.add(heaterIndicator);
  // Use existing slots inside the 14-light room budget for tight localized fixtures.
  const heaterLight = W.addLight('bath', (() => {
    const l = new THREE.PointLight(0xff4220, 0.45, 1.5, 2);
    l.name = 'water-heater-light';
    l.position.set(x1 - 0.28, y0 + 1.79, 3.46);
    return l;
  })(), { keep: true });

  // shelf / toiletries
  g.add(box(0.5, 0.03, 0.16, M.metalRust, 3.3, y0 + 1.75, z1 - 0.12));
  for (let i = 0; i < 3; i++) {
    const b = cyl(0.03, 0.03, 0.12, [M.plasticGreen, M.enamelWhite, M.plasticBlue][i], 10);
    b.position.set(3.15 + i * 0.13, y0 + 1.82, z1 - 0.12); g.add(b);
  }
  // bucket: watertight lathe shell with rolled rim, inner wall and solid base
  const bkPts = [
    [0, 0], [0.13, 0], [0.16, 0.292], [0.166, 0.296], [0.163, 0.304],
    [0.151, 0.304], [0.148, 0.295], [0.12, 0.015], [0, 0.015],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const bk = new THREE.Mesh(new THREE.LatheGeometry(bkPts, 20), M.plasticRed);
  bk.position.set(2.0, y0 + 0.016, 3.55); bk.castShadow = true; bk.receiveShadow = true; g.add(bk);
  // towel
  const towel = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.6, 6, 10), M.fabricCream);
  const tp = towel.geometry.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setZ(i, Math.sin(tp.getY(i) * 8) * 0.012);
  towel.geometry.computeVertexNormals();
  towel.position.set(2.9, y0 + 1.35, z1 - 0.1); g.add(towel);

  // ---------------------------------------------------------------- grime
  // mould sits on a wall face, near the ceiling — not floating in the middle of the room
  for (let i = 0; i < 8; i++) {
    const s = sticker('mold', rand(0.3, 0.9), rand(0.3, 0.9), rand(0.52, 0.78));
    const yy = rand(y0 + 1.65, y0 + 2.55);
    switch (i % 3) {
      case 0:
        s.position.set(rand(x0 + 0.35, x1 - 0.35), yy, z0 + 0.02);
        break;
      case 1:
        s.position.set(rand(x0 + 0.35, x1 - 0.35), yy, z1 - 0.02);
        s.rotation.y = Math.PI;
        break;
      default:
        s.position.set(x1 - 0.02, yy, rand(z0 + 0.35, z1 - 0.35));
        s.rotation.y = -Math.PI / 2;
    }
    s.rotation.z = rand(0, 6); g.add(s);
  }
  for (let i = 0; i < 6; i++) {
    const s = sticker('stain', rand(0.3, 0.7), rand(0.4, 1.1), rand(0.2, 0.4));
    s.position.set(rand(x0 + 0.2, x1 - 0.2), rand(y0 + 0.8, y0 + 2.4), z1 - 0.015);
    s.rotation.y = Math.PI; g.add(s);
  }
  // broad faint wash so the tile grid does not read as one repeating block
  for (let i = 0; i < 2; i++) {
    const s = sticker('stain', rand(1.7, 2.7), rand(1.1, 1.8), rand(0.07, 0.11));
    s.position.set(rand(x0 + 0.9, x1 - 0.9), rand(y0 + 0.7, y0 + 1.5), z0 + 0.018);
    s.rotation.z = rand(0, 6); g.add(s);
  }
  // hairline cracks on the mirror wall
  g.add(box(0.005, 0.8, 0.002, M.dirt, 2.9, y0 + 1.8, z0 + 0.02));

  // ---------------------------------------------------------------- light
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.9, 10), M.tubeGreen);
  tube.rotation.z = Math.PI / 2; tube.position.set(2.5, cy - 0.12, cz); g.add(tube);
  g.add(box(1.0, 0.06, 0.12, M.metalDark, 2.5, cy - 0.07, cz));
  const l = W.addLight('bath', (() => {
    const p = new THREE.PointLight(0xa8d4b8, 5.8, 3.8, 2);
    p.position.set(2.5, cy - 0.3, cz); return p;
  })());
  W.flicker(l, { min: 0.25, max: 1, speed: 3.4, pattern: 'tube' });
  for (const [col, inten, dist, x, y, z] of [
    [0xd8ceb8, 1.6, 1.6, 2.45, y0 + 1.24, z0 + 0.46], // basin & chrome tap local rim highlight
    [0x78a89c, 2.2, 2.3, 2.18, y0 + 1.42, 4.88],      // shower corner, red bucket & floor drain cool wet pool
    [0x94aea0, 1.9, 2.1, 3.42, y0 + 1.48, 4.55],      // toilet & east toiletries shelf/towel detail pool
  ]) {
    W.addLight('bath', (() => {
      const p = new THREE.PointLight(col, inten, dist, 2);
      p.position.set(x, y, z); return p;
    })());
  }

  // mirror-only ghost silhouette, standing in the doorway behind the player
  const ghost = new THREE.Group();
  const gm = new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.92, depthWrite: false });
  const bodyG = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.9, 6, 10), gm);
  bodyG.position.y = 1.05; ghost.add(bodyG);
  const headG = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), gm);
  headG.position.y = 1.72; ghost.add(headG);
  const hairG = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), gm);
  hairG.scale.set(1, 1.35, 0.9); hairG.position.set(0, 1.7, -0.02); ghost.add(hairG);
  ghost.position.set(x0 + 0.25, y0, 4.3); ghost.rotation.y = 0.6;
  ghost.visible = false;
  ghost.layers.set(2);
  ghost.traverse(o => o.layers.set(2));
  W.root.add(ghost);

  W.room('bath', { x0, x1, z0, z1, y0 });
  W.onEnter('bath', () => W.audio?.setAmbience('bath'));
  W.onEnter('bath', () => W.hud.room('浴室'));
  return { mirror, ghost, tap, tapLever, heaterIndicator, water, setTapOn, get tapOn() { return waterOn; } };
}
