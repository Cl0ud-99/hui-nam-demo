import * as THREE from 'three';
import { M, posterMat, decalMat } from '../core/materials.js';
import { T } from '../core/textures.js';
import { box, cyl, mesh, planeGeo, rand } from '../core/util.js';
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
  W.colliders.push({ minX: x0 - 0.05, maxX: x1 + 0.05, minZ: z0 - WALL_T, maxZ: z0 + 0.004, minY: y0, maxY: cy, enabled: true });
  // south wall: interior face looks toward -z
  wallBox(bw + WALL_T * 2, hWall, WALL_T, cx, cyw, z1 + WALL_T / 2 - 0.004, 5, bw, hWall);
  W.colliders.push({ minX: x0 - 0.05, maxX: x1 + 0.05, minZ: z1 - 0.004, maxZ: z1 + WALL_T, minY: y0, maxY: cy, enabled: true });
  // east wall: interior face looks toward -x
  wallBox(WALL_T, hWall, bd, x1 + WALL_T / 2 - 0.006, cyw, cz, 1, bd, hWall);
  W.colliders.push({ minX: x1 - 0.006, maxX: x1 + WALL_T, minZ: z0, maxZ: z1, minY: y0, maxY: cy, enabled: true });
  // west wall: interior face looks toward +x, split around the doorway (z 3.8 .. 4.75)
  const WD0 = 3.8, WD1 = 4.75, WD_H = 2.1;
  wallBox(WALL_T, hWall, WD0 - z0, x0 - WALL_T / 2 + 0.006, cyw, (z0 + WD0) / 2, 0, WD0 - z0, hWall);
  wallBox(WALL_T, hWall, z1 - WD1, x0 - WALL_T / 2 + 0.006, cyw, (WD1 + z1) / 2, 0, z1 - WD1, hWall);
  wallBox(WALL_T, hWall - WD_H, WD1 - WD0, x0 - WALL_T / 2 + 0.006, y0 + WD_H + (hWall - WD_H) / 2, (WD0 + WD1) / 2, 0, WD1 - WD0, hWall - WD_H);
  W.colliders.push({ minX: x0 - WALL_T, maxX: x0 + 0.006, minZ: z0, maxZ: WD0, minY: y0, maxY: cy, enabled: true });
  W.colliders.push({ minX: x0 - WALL_T, maxX: x0 + 0.006, minZ: WD1, maxZ: z1, minY: y0, maxY: cy, enabled: true });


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
  // pedestal (slim, tapered — was a fat pipe that read as a stick)
  // pedestal: open cone that tucks under the bowl (its closed top cap was the flat disc seen inside the basin)
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.105, 0.655, 20, 1, true), M.porcelain);
  pedestal.position.set(0, 0.3275, -0.02); sink.add(pedestal);
  // basin: tapered bowl + closing bottom
  const basinMat = M.porcelain.clone(); basinMat.side = THREE.DoubleSide; basinMat.color = new THREE.Color(0xcfc9b8);
  // one lathe profile = one continuous ceramic bowl (cylinder + cone gave a hard crease across the basin)
  const bowlPts = [
    new THREE.Vector2(0.028, 0.6575),
    new THREE.Vector2(0.058, 0.6605),
    new THREE.Vector2(0.092, 0.6680),
    new THREE.Vector2(0.122, 0.6800),
    new THREE.Vector2(0.148, 0.7005),
    new THREE.Vector2(0.170, 0.7340),
    new THREE.Vector2(0.194, 0.7820),
    new THREE.Vector2(0.215, 0.8220),
    new THREE.Vector2(0.2305, 0.8550),
    new THREE.Vector2(0.2350, 0.8670),
  ];
  const basin = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 48), basinMat);
  basin.scale.x = 1.18; sink.add(basin);
  // rim
  const rimT = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.013, 8, 32), M.porcelain);
  rimT.rotation.x = Math.PI / 2; rimT.scale.x = 1.18; rimT.position.y = 0.867; sink.add(rimT);
  // drain
  const drain = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.006, 12), M.metalDark);
  drain.position.set(0, 0.666, 0.02); sink.add(drain);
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
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.011, 0.020), M.chrome);
  lever.position.set(0.035, 0.097, -0.008); lever.rotation.z = 0.24; tap.add(lever);
  const leverCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.020, 14), M.chrome);
  leverCap.position.set(0.071, 0.106, -0.008); leverCap.rotation.z = Math.PI / 2; tap.add(leverCap);
  tap.add(cyl(0.0175, 0.0175, 0.020, M.chrome, 14).translateY(0.084).translateZ(-0.004));   // lever boss
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0040, 0.275, 8, 1, true), M.glass);
  water.position.set(0, -0.065, 0.158); water.visible = false; tap.add(water);       // stream (off until used)
  let waterOn = false;
  const setTapOn = (on) => {
    waterOn = Boolean(on);
    water.visible = waterOn;
    W.audio?.water(waterOn);
  };
  W.hotspot({
    x: 2.47, y: y0 + 0.93, z: z0 + 0.3, w: 0.4, h: 0.4, d: 0.4,
    prompt: () => (waterOn ? '關水喉' : '開水喉'),
    range: 1.9,
    use: () => {
      W.story?.useTap();
    },
  });
  // plumbing below
  sink.add(cyl(0.026, 0.026, 0.22, M.metalRust, 8).translateY(0.16).translateZ(-0.1));
  sink.add(cyl(0.026, 0.026, 0.2, M.metalRust, 8).rotateX(Math.PI / 2).translateY(0.1).translateZ(-0.02));
  W.colliders.push({ minX: 2.1, maxX: 2.8, minZ: z0, maxZ: z0 + 0.5, minY: y0, maxY: y0 + 1.0, enabled: true });

  W.colliders.push({ minX: 2.12, maxX: 2.78, minZ: z0 + 0.02, maxZ: z0 + 0.68, minY: y0, maxY: y0 + 1.0, enabled: true }); // vanity

  // mirror above sink (real planar reflection)
  const mirror = W.makeMirror({ width: 0.66, height: 0.88, x: 2.45, y: y0 + 1.32, z: z0 + 0.045, ry: 0, room: 'bath' });
  // mirror light (a small warm tube above the glass)
  g.add(box(0.8, 0.05, 0.08, M.metalGalv, 2.45, y0 + 1.82, z0 + 0.1));
  const mTube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.7, 10), M.tube);
  mTube.rotation.z = Math.PI / 2; mTube.position.set(2.45, y0 + 1.79, z0 + 0.12); g.add(mTube);
  // frosted cover: softens the hard white bar and kills the green rim
  const diffuser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.74, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf2efe2, roughness: 0.9, transparent: true, opacity: 0.55, depthWrite: false })
  );
  diffuser.rotation.z = Math.PI / 2; diffuser.position.set(2.45, y0 + 1.79, z0 + 0.12); g.add(diffuser);
  W.addLight('bath', (() => {
    const l = new THREE.PointLight(0xffd9b0, 6, 3.2, 2);
    l.position.set(2.45, y0 + 1.72, z0 + 0.24); return l;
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
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.17, 28), M.porcelain);
  bowl.position.set(0, 0.32, 0.17); bowl.scale.z = 1.25; bowl.castShadow = true; toilet.add(bowl);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.036, 30), M.porcelain);
  rim.scale.z = 1.25; rim.position.set(0, 0.408, 0.17); toilet.add(rim);
  const seat = new THREE.Mesh(new THREE.TorusGeometry(0.174, 0.029, 10, 30), M.porcelain);
  seat.rotation.x = Math.PI / 2; seat.scale.z = 1.22; seat.position.set(0, 0.443, 0.17); toilet.add(seat);
  // lid standing open: hinged at the back, resting back against the cistern
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.186, 0.186, 0.026, 30), M.porcelain);
  lid.scale.z = 1.2; lid.position.set(0, 0.575, -0.02); lid.rotation.x = -1.28; toilet.add(lid);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 10), M.porcelain);
  hinge.rotation.z = Math.PI / 2; hinge.position.set(0, 0.452, -0.02); toilet.add(hinge);
  // shoulder from the pan up to the cistern
  toilet.add(box(0.32, 0.26, 0.26, M.porcelain, 0, 0.52, -0.06));
  // cistern: back face 4 cm off the wall, bottom clear of the seat
  toilet.add(box(0.46, 0.35, 0.2, M.porcelain, 0, 0.725, -0.31));
  toilet.add(box(0.5, 0.032, 0.24, M.porcelain, 0, 0.916, -0.31));
  toilet.add(cyl(0.036, 0.036, 0.2, M.porcelain, 12).translateY(0.5).translateZ(-0.28));
  toilet.add(cyl(0.03, 0.03, 0.02, M.metalGalv, 12).translateY(0.936).translateZ(-0.31));
  W.colliders.push({ minX: 3.1, maxX: 3.95, minZ: 4.35, maxZ: 5.25, minY: y0, maxY: y0 + 0.9, enabled: true });

  // shower: head, pipe, curtain rail
  const sh = new THREE.Group(); sh.position.set(2.15, y0, z1 - 0.06); sh.rotation.y = Math.PI; g.add(sh);
  sh.add(cyl(0.014, 0.014, 1.0, M.metalGalv, 8).translateY(1.65).translateZ(0.02));
  sh.add(cyl(0.014, 0.014, 0.28, M.metalGalv, 8).rotateX(Math.PI / 2).translateY(2.15).translateZ(0.14));
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.075, 0.05, 16), M.metalGalv);
  head.position.set(0, 2.1, 0.27); sh.add(head);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    sh.add(cyl(0.002, 0.002, 0.2, M.glass, 3).translateX(Math.cos(a) * 0.05).translateY(1.98).translateZ(0.27 + Math.sin(a) * 0.05));
  }
  // (the translucent plastic curtain and its rail were removed: it read as a floating sheet)
  // drain
  g.add(cyl(0.06, 0.06, 0.006, M.metalRust, 12).translateX(2.1).translateY(y0 + 0.012).translateZ(4.9));
  for (let i = 0; i < 5; i++) g.add(box(0.1, 0.004, 0.006, M.blackMetal, 2.1, y0 + 0.016, 4.86 + i * 0.018));

  // water heater: flat tank + a proud front cover. The old single box used the tiled
  // enamel material, whose UV scale made the front face read as an open cupboard door.
  const whMat = new THREE.MeshStandardMaterial({ color: 0xdcd5c6, roughness: 0.62, metalness: 0.02, envMapIntensity: 0.26 });
  const wh = new THREE.Group(); wh.position.set(x1 - 0.076, y0 + 1.62, 3.4); wh.rotation.y = -Math.PI / 2; g.add(wh);
  wh.add(box(0.42, 0.52, 0.15, whMat, 0, 0, 0));
  wh.add(box(0.385, 0.475, 0.02, whMat, 0, 0, 0.082));
  wh.add(box(0.385, 0.008, 0.008, M.metalGalv, 0, 0.178, 0.093));
  const dial = cyl(0.021, 0.021, 0.014, M.blackMetal, 14); dial.rotation.x = Math.PI / 2;
  dial.position.set(0.112, -0.132, 0.095); wh.add(dial);
  wh.add(box(0.115, 0.045, 0.008, M.blackMetal, 0.055, 0.17, 0.093));
  // pipes run all the way down the wall instead of stopping in mid air
  for (const px of [-0.062, 0.062]) {
    wh.add(cyl(0.010, 0.010, 1.33, M.metalGalv, 6).translateX(px).translateY(-0.925));
    wh.add(box(0.036, 0.026, 0.036, M.metalGalv, px, -0.268, 0.0));
    wh.add(box(0.05, 0.012, 0.012, M.metalRust, px, -1.20, 0.014));
  }
  wh.add(box(0.34, 0.010, 0.10, M.metalGalv, 0, -0.30, 0.03));
  const ledG = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), M.bulbRed);
  ledG.position.set(-0.062, 0.17, 0.095); wh.add(ledG);
  // no extra PointLight here on purpose: the bath room already runs the full 14-light budget

  // shelf / toiletries
  g.add(box(0.5, 0.03, 0.16, M.metalRust, 3.3, y0 + 1.75, z1 - 0.12));
  for (let i = 0; i < 3; i++) {
    const b = cyl(0.03, 0.03, 0.12, [M.plasticGreen, M.enamelWhite, M.plasticBlue][i], 10);
    b.position.set(3.15 + i * 0.13, y0 + 1.82, z1 - 0.12); g.add(b);
  }
  // bucket + mop
  const bk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.3, 16, 1, true), M.plasticRed);
  bk.position.set(2.0, y0 + 0.15, 3.55); g.add(bk);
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
    const p = new THREE.PointLight(0xcfe6d8, 14, 4.2, 2);
    p.position.set(2.5, cy - 0.3, cz); return p;
  })());
  W.flicker(l, { min: 0.25, max: 1, speed: 3.4, pattern: 'tube' });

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
  return { mirror, ghost, tap, water, setTapOn, get tapOn() { return waterOn; } };
}
