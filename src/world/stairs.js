import * as THREE from 'three';
import { M, decalMat, posterMat } from '../core/materials.js';
import { T } from '../core/textures.js';
import { box, cyl, mesh, planeGeo, boxGeo, rand } from '../core/util.js';
import { wallGroup } from './buildutil.js';
import { StairSpec } from './stair-spec.js';
import { createLandingLeak } from './landing-leak.js';
import { makeDoor, makeWindow } from './fixtures.js';
import {
  bulbLamp, fluorescent, mop, cardboardBox, crate, pictureFrame, poster, sticker, cable, tube, woodenStool, bucket,
} from '../core/props.js';

export { StairSpec } from './stair-spec.js';

export function buildStairs(W) {
  const { room: { x0, x1, z0, z1, h }, rise, run, count, bottom, top, landing, topLanding, well } = StairSpec;
  const [lower, upper] = StairSpec.flights;
  const g = new THREE.Group(); W.root.add(g);
  const cx = (x0 + x1) / 2;

  // ---------------------------------------------------------------- shell
  const floorMat = M.floorConcrete.clone();
  W.wetFloor(floorMat, { room: 'stairs', amount: 0.0, distortion: 0.0 });
  const floor = new THREE.Mesh(planeGeo(x1 - x0, z1 - z0), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, bottom + 0.01, (z0 + z1) / 2);
  floor.receiveShadow = true; g.add(floor);

  const ceil = new THREE.Mesh(boxGeo(x1 - x0 + 0.24, 0.14, z1 - z0 + 0.24), M.ceilingDirty);
  ceil.position.set(cx, h + 0.07, (z0 + z1) / 2); ceil.receiveShadow = true; ceil.castShadow = false; g.add(ceil);

  // west / east solid 12 cm concrete masonry walls
  const west = new THREE.Mesh(boxGeo(0.12, h, z1 - z0 + 0.24), M.concreteDark);
  west.position.set(x0 - 0.06, h / 2, (z0 + z1) / 2); west.receiveShadow = true; west.castShadow = false; g.add(west);
  const east = new THREE.Mesh(boxGeo(0.12, h, z1 - z0 + 0.24), M.concrete);
  east.position.set(x1 + 0.06, h / 2, (z0 + z1) / 2); east.receiveShadow = true; east.castShadow = false; g.add(east);

  // north wall (12 cm solid masonry shell with real deep reveal around the barred window)
  const north = wallGroup(x1 - x0, h, M.concreteDark, [{ x0: 1.2, x1: 2.4, y0: 3.1, y1: 4.9 }], { depth: 0.12 });
  north.position.set(cx, 0, z0); g.add(north);

  // south wall: non-overlapping 2 cm stairwell inner skin flush behind shop/apt (-1.06..-1.00)
  const south = wallGroup(x1 - x0, h, M.concrete, [{ x0: 2.16, x1: 3.24, y0: 0, y1: 2.3 }, { x0: 0.20, x1: 1.36, y0: top, y1: top + 2.26 }], { depth: 0.02 });
  south.position.set(cx, 0, z1 - 0.08);
  south.rotation.y = Math.PI;
  g.add(south);
  // solid reveal jambs, head soffit & threshold stone bridging stairs topLanding and widened apartment entry
  g.add(box(0.06, 2.26, 0.16, M.concreteDark, 0.41, top + 1.13, z1));
  g.add(box(0.06, 2.26, 0.16, M.concreteDark, 1.63, top + 1.13, z1));
  g.add(box(1.28, 0.06, 0.16, M.concreteDark, 1.02, top + 2.26, z1));
  g.add(box(1.26, 0.026, 0.22, M.concreteDark, 1.02, top + 0.008, z1));

  // window + glass + dim rear tenement exterior silhouette beyond north wall
  const win = makeWindow(W, { x: 0, y: 3.1, z: z0 + 0.02, w: 1.2, h: 1.8, bars: 2, ry: 0, frameMat: M.metalDark, glassMat: M.glass });
  g.add(win.group);
  const rearWall = new THREE.Mesh(planeGeo(5.4, 6.4), M.concreteDark);
  rearWall.position.set(0, 3.8, z0 - 2.6); g.add(rearWall);
  for (const [rx, ry, rw, rh, col] of [[-1.1, 4.1, 0.85, 1.15, 0x5c3c20], [1.25, 3.6, 0.85, 1.15, 0x324450]]) {
    const rPane = new THREE.Mesh(new THREE.PlaneGeometry(rw, rh), new THREE.MeshBasicMaterial({ color: col }));
    rPane.position.set(rx, ry, z0 - 2.58); g.add(rPane);
  }

  // ---------------------------------------------------------------- stairs
  // matte metal nosing: the polished M.metalRust strip was catching the bulb as a blown white line
  const stepNoseMat = new THREE.MeshStandardMaterial({ color: 0x6d6a60, metalness: 0.06, roughness: 0.88, envMapIntensity: 0.15 });
  // Worn treads should show their edges, not sharp reflected lamp spots when looking down.
  const stepMatTop = M.floorTerrazzo.clone();
  stepMatTop.roughness = 0.9; stepMatTop.envMapIntensity = 0.08;
  const stepMatSide = M.concrete;
  function buildFlight(flight) {
    const { bottom: { z: startZ, y: startY }, top: { z: endZ, y: endY }, dir, sideBounds: { x0: xa, x1: xb }, thin } = flight;
    const w = xb - xa, cxA = (xa + xb) / 2;
    for (let i = 0; i < count; i++) {
      const topY = startY + (i + 1) * rise;
      const zc = startZ + dir * (i + 0.5) * run;
      if (thin) {
        const s = box(w, 0.18, run + 0.01, stepMatSide, cxA, topY - 0.09, zc);
        g.add(s);
        g.add(box(w, rise, 0.035, stepMatSide, cxA, topY - rise / 2, zc + dir * (run / 2 - 0.02)));
      } else {
        const base = startY;
        const height = topY - base;
        const s = box(w, height, run + 0.01, stepMatSide, cxA, base + height / 2, zc);
        g.add(s);
      }
      // Keep tread proud by 4 mm so walking never shows coplanar z-fighting with step structural slabs.
      const tread = box(w + 0.02, 0.03, run + 0.02, stepMatTop, cxA, topY - 0.011, zc);
      g.add(tread);
      const nose = box(w + 0.03, 0.012, 0.035, stepNoseMat, cxA, topY + 0.0, zc + dir * (run / 2 - 0.01));
      g.add(nose);
    }
    if (thin) {
      // Continuous sloped reinforced-concrete waist slab beneath upper treads.
      const dz = Math.abs(endZ - startZ), dy = endY - startY;
      const waistLen = Math.hypot(dz, dy) + 0.14;
      const waist = box(w, 0.18, waistLen, stepMatSide);
      waist.position.set(cxA, (startY + endY) / 2 - 0.12, (startZ + endZ) / 2);
      waist.rotation.x = -Math.atan2(dy, dz);
      g.add(waist);
    } else {
      const len = Math.abs(endZ - startZ);
      g.add(box(0.08, 1.9, len, M.concreteDark, xb + 0.04, 0.95, (startZ + endZ) / 2));
    }
  }
  // Disjoint dog-leg flights share the north landing without overlapping overhead.
  for (const flight of StairSpec.flights) buildFlight(flight);
  for (const platform of [landing, topLanding]) {
    g.add(box(platform.x1 - platform.x0, platform.thickness, platform.z1 - platform.z0, M.floorTerrazzo,
      (platform.x0 + platform.x1) / 2, platform.y - platform.thickness / 2, (platform.z0 + platform.z1) / 2));
  }
  // Enclosed utility niche beneath the north under-landing & low-clearance upper-flight soffit.
  g.add(box(0.06, 1.60, 1.70, M.concreteDark, 0.17, 0.80, -5.75));
  g.add(box(1.66, 2.46, 0.08, M.concreteDark, 0.97, 1.23, -3.45));
  const spandrelShape = new THREE.Shape();
  spandrelShape.moveTo(0, 0);
  spandrelShape.lineTo(1.45, 0);
  spandrelShape.lineTo(1.45, 1.60);
  spandrelShape.lineTo(0, 2.46);
  spandrelShape.closePath();
  const spandrel = new THREE.Mesh(
    new THREE.ExtrudeGeometry(spandrelShape, { depth: 0.06, bevelEnabled: false }),
    M.concreteDark,
  );
  spandrel.rotation.y = Math.PI / 2;
  spandrel.position.set(0.14, 0, -3.45);
  g.add(spandrel);

  // Railing around the top landing open well.
  for (let i = 0; i < 4; i++) {
    g.add(cyl(0.014, 0.014, 1.0, M.metalDark, 6).translateX(well.x).translateY(top + 0.5).translateZ(well.z0 + i * 0.30));
  }
  // Use position.set + rotation so local axes are not rotated before world translation.
  const wellRail = cyl(0.02, 0.02, well.z1 - well.z0 + 0.05, M.metalDark, 8);
  wellRail.rotation.x = Math.PI / 2;
  wellRail.position.set(well.x, top + 1, (well.z0 + well.z1) / 2 + 0.025);
  g.add(wellRail);

  // Classic Tong Lau dark-green enamel plaque helper (safe even in minimal DOM-less test runs).
  const enamelPlaque = (lines, w, ph) => {
    let mat;
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      const c = document.createElement('canvas'); c.width = 256; c.height = 144;
      const ctx = c.getContext?.('2d');
      if (ctx) {
        ctx.fillStyle = '#163026'; ctx.fillRect(0, 0, 256, 144);
        ctx.strokeStyle = '#d4ccb8'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, 240, 128);
        ctx.fillStyle = '#e4dec8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (lines.length === 1) {
          ctx.font = 'bold 44px "PingFang TC","Microsoft JhengHei",sans-serif';
          ctx.fillText(lines[0], 128, 72);
        } else {
          ctx.font = 'bold 46px "PingFang TC","Microsoft JhengHei",sans-serif';
          ctx.fillText(lines[0], 128, 52);
          ctx.font = 'bold 30px monospace';
          ctx.fillText(lines[1], 128, 102);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.08 });
      }
    }
    if (!mat) mat = new THREE.MeshStandardMaterial({ color: 0x163026, roughness: 0.45, metalness: 0.08 });
    return new THREE.Mesh(new THREE.BoxGeometry(w, ph, 0.012), mat);
  };

  // Multi-storey Tong Lau continuation flight ascending past top landing behind a padlocked iron gate.
  const upperCont = new THREE.Group();
  upperCont.name = 'stairs-upper-continuation';
  g.add(upperCont);
  upperCont.add(box(1.90, 0.20, 0.95, M.concrete, -0.85, top - 0.10, -1.475));
  const wCont = lower.sideBounds.x1 - lower.sideBounds.x0;
  const cxWCont = (lower.sideBounds.x0 + lower.sideBounds.x1) / 2;
  for (let i = 0; i < count; i++) {
    const stepTop = top + (i + 1) * rise;
    const zc = -1.9 - (i + 0.5) * run;
    upperCont.add(box(wCont, 0.18, run + 0.01, stepMatSide, cxWCont, stepTop - 0.09, zc));
    upperCont.add(box(wCont, rise, 0.035, stepMatSide, cxWCont, stepTop - rise / 2, zc - (run / 2 - 0.02)));
    upperCont.add(box(wCont + 0.02, 0.03, run + 0.02, stepMatTop, cxWCont, stepTop - 0.011, zc));
  }
  const contWaist = box(wCont, 0.18, Math.hypot(3.0, 1.8), stepMatSide);
  contWaist.position.set(cxWCont, top + 0.90 - 0.11, -3.40);
  contWaist.rotation.x = Math.atan2(1.8, 3.0);
  upperCont.add(contWaist);
  for (const sx of [x0 + 0.09, lower.sideBounds.x1 - 0.02]) {
    for (let i = 0; i < 4; i++) {
      const f = i / 3;
      const pz = -2.05 - f * 2.80;
      const py = top + 0.95 + f * 1.80;
      upperCont.add(cyl(0.012, 0.012, 0.87, M.metalDark, 6).translateX(sx).translateY(py - 0.435).translateZ(pz));
    }
    const bar = box(0.03, 0.03, Math.hypot(2.8, 1.8), M.metalDark);
    bar.position.set(sx, top + 0.95 + 0.90, -3.45);
    bar.rotation.x = Math.atan2(1.8, 2.8);
    upperCont.add(bar);
  }
  upperCont.add(box(x1 - x0, 0.22, 1.70, M.concrete, 0, 5.40 - 0.11, -5.75));
  const wEastStub = upper.sideBounds.x1 - upper.sideBounds.x0;
  const cxEastStub = (upper.sideBounds.x0 + upper.sideBounds.x1) / 2;
  for (let i = 0; i < 4; i++) {
    const stubTop = 5.40 + (i + 1) * rise;
    const zc = -4.9 + (i + 0.5) * run;
    upperCont.add(box(wEastStub, 0.18, run + 0.01, stepMatSide, cxEastStub, stubTop - 0.09, zc));
    upperCont.add(box(wEastStub + 0.02, 0.03, run + 0.02, stepMatTop, cxEastStub, stubTop - 0.011, zc));
  }

  const upperGate = new THREE.Group();
  upperGate.name = 'stairs-upper-gate';
  upperGate.position.set(cxWCont, top, -1.92);
  upperCont.add(upperGate);
  for (const gx of [-0.78, 0.78]) upperGate.add(box(0.05, 2.15, 0.05, M.metalRust, gx, 1.075, 0));
  for (const gy of [0.04, 1.05, 2.12]) upperGate.add(box(1.60, 0.04, 0.04, M.metalRust, 0, gy, 0));
  for (let i = -4; i <= 4; i++) upperGate.add(box(0.022, 2.08, 0.022, M.metalDark, i * 0.17, 1.08, 0));
  upperGate.add(box(0.09, 0.14, 0.03, M.metalRust, 0.62, 1.05, 0.02));
  upperGate.add(box(0.05, 0.06, 0.024, M.brassDull, 0.62, 0.99, 0.04));
  const gatePlaque = enamelPlaque(['樓上封閉'], 0.34, 0.16);
  gatePlaque.position.set(0, 1.42, 0.025);
  upperGate.add(gatePlaque);

  const plaques = new THREE.Group();
  plaques.name = 'stairs-floor-plaques';
  g.add(plaques);
  const gfPlaque = enamelPlaque(['地下', 'G/F'], 0.28, 0.16);
  gfPlaque.rotation.y = Math.PI;
  gfPlaque.position.set(-1.55, 1.95, z1 - 0.098);
  plaques.add(gfPlaque);
  const f3Plaque = enamelPlaque(['三樓', '3/F'], 0.30, 0.18);
  f3Plaque.rotation.y = -Math.PI / 2;
  f3Plaque.position.set(x1 - 0.02, 5.18, -1.42);
  plaques.add(f3Plaque);

  // Clone the shared shell, well and clutter bounds; runtime collider state stays local to this world.
  W.colliders.push(...StairSpec.colliders.map(bounds => ({ ...bounds, enabled: true })));

  // Continuous tubular steel handrails on both sides of lower and upper flights.
  const railMat = M.metalDark;
  const addFlightRail = (flight, sx, { extendNorthLanding = false, joinTopWell = false } = {}) => {
    const railStartY = flight.bottom.y + 0.95;
    const railEndY = flight.top.y + 0.95;
    const railStartZ = flight.bottom.z + flight.dir * 0.15;
    const railEndZ = flight.top.z - flight.dir * 0.05;
    const slopePts = [];
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const z = railStartZ + t * (railEndZ - railStartZ);
      const y = railStartY + t * (railEndY - railStartY);
      slopePts.push(new THREE.Vector3(sx, y, z));
      g.add(cyl(0.012, 0.012, 0.87, railMat, 6).translateX(sx).translateY(y - 0.435).translateZ(z));
    }
    const railPts = [
      new THREE.Vector3(sx, railStartY - 0.064, railStartZ - flight.dir * 0.1),
      ...slopePts.slice(0, 4),
      new THREE.Vector3(sx, railEndY - 0.09, railEndZ - flight.dir * 0.14),
      new THREE.Vector3(sx, railEndY, railEndZ),
    ];
    if (extendNorthLanding) {
      railPts.push(
        new THREE.Vector3(sx, railEndY, railEndZ - 0.18),
        new THREE.Vector3(sx, railEndY, (railEndZ + landing.z0) / 2),
        new THREE.Vector3(sx, railEndY, landing.z0 + 0.15),
      );
    } else if (joinTopWell) {
      railPts.push(new THREE.Vector3(sx, top + 1.0, well.z0));
    } else {
      railPts.push(new THREE.Vector3(sx, railEndY, railEndZ + flight.dir * 0.08));
    }
    g.add(tube(railPts, 0.02, railMat, 8));
  };
  addFlightRail(lower, x0 + 0.09, { extendNorthLanding: true });
  addFlightRail(lower, lower.sideBounds.x1 - 0.02);
  addFlightRail(upper, well.x, { joinTopWell: true });
  addFlightRail(upper, x1 - 0.09);

  // ---------------------------------------------------------------- grime & details
  // the south wall of the stairwell carries the ground-floor doorway, so decals are placed only
  // on the two solid piers beside it — a stain over the opening hangs in mid air
  for (let i = 0; i < 10; i++) {
    const sw = rand(0.4, 0.95);
    const s = sticker('stain', sw, rand(0.5, 1.4), rand(0.2, 0.45));
    const piers = [[x0 + 0.12, -1.54 - sw / 2], [-0.26 + sw / 2, x1 - 0.12]];
    const ok = piers.filter(([a, b]) => b - a > 0.05);
    if (!ok.length) { s.visible = false; g.add(s); continue; }
    const [a, b] = ok[Math.floor(Math.random() * ok.length)];
    s.position.set(rand(a, b), rand(0.3, 3.2), z1 - 0.095);
    s.rotation.y = Math.PI; s.rotation.z = rand(-0.25, 0.25);
    g.add(s);
  }
  const graf = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshBasicMaterial({
    map: T.art.graffiti, transparent: true, opacity: 0.75, depthWrite: false, color: 0xb8ada0, toneMapped: false,
  }));
  graf.position.set(-0.01, 1.5, z0 + 0.02); g.add(graf);

  // red pipes running along the wall and elbowing down separate vertical risers
  const pipeMat = M.pipeRed;
  const pipeX = x0 + 0.065;
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xc46a1e, roughness: 0.55 });
  for (const [yy, endZ] of [[3.15, -1.12], [2.98, -1.28]]) {
    const hLen = endZ - (z0 + 0.02);
    const hp = cyl(0.03, 0.03, hLen, pipeMat, 10);
    hp.rotation.x = Math.PI / 2;
    hp.position.set(pipeX, yy, (z0 + 0.02 + endZ) / 2);
    g.add(hp);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), pipeMat);
    elbow.position.set(pipeX, yy, endZ);
    g.add(elbow);

    const wallCollar = cyl(0.052, 0.052, 0.024, M.metalRust, 10);
    wallCollar.rotation.x = Math.PI / 2;
    wallCollar.position.set(pipeX, yy, z0 + 0.012);
    g.add(wallCollar);

    const vp = cyl(0.028, 0.028, yy, pipeMat, 8);
    vp.position.set(pipeX, yy / 2, endZ);
    g.add(vp);

    const floorCollar = cyl(0.05, 0.05, 0.024, M.metalRust, 10);
    floorCollar.position.set(pipeX, 0.022, endZ);
    g.add(floorCollar);

    for (const cz of [-2.2, -3.9, -5.6]) {
      const hRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 5, 10), M.metalRust);
      hRing.position.set(pipeX, yy, cz);
      g.add(hRing);
      g.add(box(0.06, 0.022, 0.022, M.metalRust, x0 + 0.03, yy, cz));
    }
    for (const cy of [0.55, 1.4, 2.25]) {
      const vRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 5, 10), M.metalRust);
      vRing.rotation.x = Math.PI / 2;
      vRing.position.set(pipeX, cy, endZ);
      g.add(vRing);
      g.add(box(0.06, 0.022, 0.022, M.metalRust, x0 + 0.03, cy, endZ));
    }
  }
  // conduit on east wall
  const conduit = cyl(0.018, 0.018, 4.2, M.metalGalv, 6);
  conduit.rotation.x = Math.PI / 2;
  conduit.position.set(x1 - 0.12, 3.0, -3.4);
  g.add(conduit);

  // mailboxes near the shop door, mounted flush on east wall above the lower handrail
  const mb = new THREE.Group(); mb.position.set(x1 - 0.06, 1.9, -1.85); mb.rotation.y = -Math.PI / 2; g.add(mb);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const b = box(0.22, 0.26, 0.12, M.metalGalv, -0.33 + c * 0.22, -0.26 + r * 0.26, 0);
    mb.add(b);
    mb.add(box(0.16, 0.012, 0.01, M.blackMetal, -0.33 + c * 0.22, -0.2 + r * 0.26, 0.065));
  }
  mb.add(box(0.88, 0.03, 0.04, M.metalRust, 0, 0.405, 0.03));

  // shrine on the landing, with offering ledge and corbels flush against body top
  const sh = new THREE.Group(); sh.position.set(-1.35, landing.y, -6.35); sh.rotation.y = 0.25; g.add(sh);
  sh.add(box(0.4, 0.55, 0.24, M.shrineRed, 0, 0.275, 0));
  const glowM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.12, 0.06) });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.3), glowM);
  glow.position.set(0, 0.3, 0.121); sh.add(glow);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.05, 12), M.brass);
  bowl.position.set(0, 0.575, 0.02); sh.add(bowl);
  sh.add(box(0.36, 0.024, 0.13, M.shrineDark, 0, 0.538, 0.155));
  for (const sx of [-1, 1]) {
    sh.add(box(0.026, 0.09, 0.11, M.shrineDark, sx * 0.15, 0.481, 0.145));
  }
  // oranges resting directly atop the offering ledge
  for (const dx of [-0.125, 0.125]) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), orangeMat);
    o.position.set(dx, 0.595, 0.16); sh.add(o);
  }

  // Keep the bucket on the clear north landing margin, outside the U-turn walking route.
  const leak = createLandingLeak(W, { x: -0.55, y: landing.y + 0.001, z: -6.10, ceilingY: 5.18 });
  g.add(leak.root);

  // boxes / clutter tucked north of the U-turn landing lane
  const b1 = cardboardBox(0.5, 0.4, 0.42); b1.position.set(1.35, landing.y, -6.22); b1.rotation.y = 0.3; g.add(b1);
  const b2 = crate(0.44, 0.3, 0.34); b2.position.set(0.55, landing.y, -6.28); g.add(b2);
  // ---------------------------------------------------------------- Tong Lau 1F under-stair storage cubby & utility meters
  const cubby = new THREE.Group();
  cubby.name = 'stairs-understair-cubby';
  cubby.position.set(0.96, 0, -3.41);
  g.add(cubby);
  cubby.add(box(0.84, 1.84, 0.02, M.blackMetal, 0, 0.92, -0.01));
  for (const sx of [-0.45, 0.45]) cubby.add(box(0.06, 1.88, 0.06, M.woodDark, sx, 0.94, 0));
  cubby.add(box(0.96, 0.06, 0.06, M.woodDark, 0, 1.88, 0));
  cubby.add(box(0.96, 0.04, 0.06, M.woodDark, 0, 0.02, 0));
  cubby.add(box(0.84, 0.96, 0.032, M.framePaintGreen, 0, 0.50, 0.01));
  for (const sx of [-0.365, 0.365]) cubby.add(box(0.11, 0.88, 0.032, M.framePaintGreen, sx, 1.42, 0.01));
  cubby.add(box(0.84, 0.10, 0.032, M.framePaintGreen, 0, 1.81, 0.01));
  cubby.add(box(0.84, 0.08, 0.032, M.framePaintGreen, 0, 0.98, 0.01));
  for (let k = 0; k < 8; k++) {
    const slat = box(0.60, 0.024, 0.065, M.woodDark);
    slat.position.set(0, 1.05 + k * 0.09, 0.015);
    slat.rotation.x = 0.42;
    cubby.add(slat);
  }
  cubby.add(box(0.09, 0.028, 0.012, M.metalRust, -0.34, 0.98, 0.035));
  cubby.add(box(0.024, 0.03, 0.024, M.metalRust, -0.36, 0.98, 0.046));
  cubby.add(box(0.046, 0.056, 0.022, M.brassDull, -0.36, 0.925, 0.050));
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 6, 12, Math.PI), M.metalRust);
  shackle.position.set(-0.36, 0.955, 0.050);
  cubby.add(shackle);
  const cubbyNotice = poster('notice', 0.24, 0.34, { tint: 0xd0c4ac });
  cubbyNotice.position.set(0.06, 0.66, 0.030);
  cubby.add(cubbyNotice);

  // Electrical switchbox, analog kWh meter, ceramic fuses & red water-shutoff riser on east wall
  const meters = new THREE.Group();
  meters.name = 'stairs-utility-meters';
  meters.position.set(x1 - 0.02, 0, -2.90);
  g.add(meters);
  meters.add(box(0.14, 0.56, 0.44, M.metalGalv, -0.07, 1.56, 0));
  meters.add(box(0.02, 0.44, 0.34, M.blackMetal, -0.145, 1.56, 0));
  const kwhBody = cyl(0.07, 0.07, 0.05, M.brassDull, 12);
  kwhBody.rotation.z = Math.PI / 2;
  kwhBody.position.set(-0.16, 1.62, -0.06);
  meters.add(kwhBody);
  const kwhDial = new THREE.Mesh(new THREE.CircleGeometry(0.055, 12), new THREE.MeshStandardMaterial({ color: 0xc2b9a4, roughness: 0.45 }));
  kwhDial.rotation.y = -Math.PI / 2;
  kwhDial.position.set(-0.188, 1.62, -0.06);
  meters.add(kwhDial);
  meters.add(box(0.10, 0.22, 0.26, M.porcelain, -0.05, 1.14, 0));
  meters.add(box(0.04, 0.14, 0.03, M.metalRust, -0.11, 1.14, 0));
  for (const dz of [-0.14, 0, 0.14]) {
    const cond = cyl(0.014, 0.014, 0.86, M.metalGalv, 6);
    cond.position.set(-0.04, 2.27, dz);
    meters.add(cond);
  }
  const waterPipe = cyl(0.022, 0.022, 2.92, M.metalRust, 8);
  waterPipe.position.set(-0.04, 1.46, 0.38);
  meters.add(waterPipe);
  const flangeUnion = cyl(0.036, 0.036, 0.04, M.brassDull, 10);
  flangeUnion.position.set(-0.04, 1.02, 0.38);
  meters.add(flangeUnion);
  meters.add(box(0.06, 0.018, 0.018, M.brassDull, -0.07, 1.02, 0.38));
  const valveWheel = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.013, 6, 14), M.pipeRed);
  valveWheel.rotation.y = Math.PI / 2;
  valveWheel.position.set(-0.10, 1.02, 0.38);
  meters.add(valveWheel);
  meters.add(box(0.014, 0.14, 0.014, M.pipeRed, -0.10, 1.02, 0.38));
  meters.add(box(0.014, 0.014, 0.14, M.pipeRed, -0.10, 1.02, 0.38));

  // Grounded Tong Lau household clutter tucked neatly north of the mailboxes
  const uStool = woodenStool(0.46); uStool.position.set(0.38, 0, -3.08); g.add(uStool);
  const uBox = cardboardBox(0.38, 0.30, 0.34); uBox.position.set(1.52, 0, -3.12); uBox.rotation.y = -0.18; g.add(uBox);
  const uBucket = bucket(0.15, 0.26, M.plasticBlue); uBucket.position.set(1.52, 0, -2.68); g.add(uBucket);
  const mopG = mop(); mopG.position.set(1.48, 0, -1.32); mopG.rotation.z = 0.1; g.add(mopG);

  // ---------------------------------------------------------------- lights
  // Wall-mounted cage fixtures replace 3+ m hanging wires across the open shaft.
  const addWallCageLamp = (wallX, y, z, inwardDir) => {
    const wg = new THREE.Group();
    wg.position.set(wallX, y, z);
    wg.add(box(0.025, 0.14, 0.12, M.metalDark, inwardDir * 0.012, 0, 0));
    wg.add(box(0.24, 0.032, 0.032, M.metalDark, inwardDir * 0.13, 0.02, 0));
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 0.08, 12, 1, true), M.metalDark);
    hood.material = hood.material.clone();
    hood.material.side = THREE.DoubleSide;
    hood.position.set(inwardDir * 0.25, -0.02, 0);
    wg.add(hood);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), M.bulb);
    bulb.position.set(inwardDir * 0.25, -0.06, 0);
    wg.add(bulb);
    g.add(wg);
    return wg;
  };

  addWallCageLamp(x0, 3.22, -2.6, 1);
  const la = W.addLight('stairs', (() => {
    const l = new THREE.PointLight(0xffc08a, 10, 7.2, 2);
    l.position.set(-1.40, 3.15, -2.6);
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0015; l.shadow.normalBias = 0.02;
    return l;
  })());
  W.flicker(la, { min: 0.35, max: 1, speed: 2.2, pattern: 'bulb' });

  addWallCageLamp(x1, 3.06, -5.65, -1);
  const lb = W.addLight('stairs', (() => {
    const l = new THREE.PointLight(0xffb070, 5.5, 6.5, 2);
    l.position.set(1.40, 3.00, -5.65); return l;
  })());
  W.flicker(lb, { min: 0.75, max: 1, speed: 6, pattern: 'soft' });

  const lampC = bulbLamp({ cord: 0.95, shade: false });
  lampC.position.set(0.95, 6.6, -1.55); g.add(lampC);
  g.add(box(0.14, 0.06, 0.14, M.metalDark, 0.95, 6.58, -1.55));
  W.addLight('stairs', (() => {
    const l = new THREE.PointLight(0xffcf9e, 6.5, 8, 2);
    l.position.set(0.95, 5.5, -1.55); return l;
  })());

  W.addLight('stairs', (() => {
    const l = new THREE.PointLight(0xff220c, 3.8, 3.2, 2);
    l.position.set(-1.35, 2.3, -6.3); return l;
  })());
  // cold shaft from the window
  const winLight = W.addLight('stairs', (() => {
    const l = new THREE.SpotLight(0x6f94b0, 9, 9, 0.7, 0.7, 1.6);
    l.position.set(0.1, 4.4, -6.4);
    l.target.position.set(0.4, 1.2, -3.2);
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.002;
    return l;
  })());
  W.root.add(winLight.target);

  // light shaft volume
  W.volumetric({ x: 0.1, y: 4.0, z: -6.35, w: 1.1, h: 2.2, len: 3.4, color: 0x9fb6cc, intensity: 0.5, dir: new THREE.Vector3(0.25, -1, 0.45).normalize() });

  W.addLight('stairs', (() => {
    const l = new THREE.PointLight(0x444c48, 0.5, 7, 2);
    l.position.set(0, 2.0, -3.0); return l;
  })());
  addWallCageLamp(x0, 2.45, -3.8, 1);
  W.addLight('stairs', (() => {
    const l = new THREE.PointLight(0xffc088, 2.8, 5.6, 2);
    l.position.set(-1.42, 2.40, -3.8); return l;
  })());
  // Tight localized practical pools highlighting stairs landmarks within the 14-light budget.
  for (const [col, inten, dist, x, y, z] of [
    [0xffa658, 2.8, 2.9, 1.05, 1.95, -2.45],   // lower entry mailboxes, under-stair cubby & utility meters
    [0xd86232, 2.4, 2.4, -1.10, 1.35, -3.45], // lower west flight & red fire pipes
    [0x7ca6b8, 2.2, 2.1, -0.55, 2.42, -6.05], // mid-landing dripping leak bucket
    [0xffaa62, 2.8, 2.5, 0.95, 3.25, -3.40],  // upper flight mid-climb
    [0xffa45a, 2.8, 2.5, 1.02, 4.78, -1.35],  // top landing apartment threshold
  ]) {
    W.addLight('stairs', (() => {
      const l = new THREE.PointLight(col, inten, dist, 2);
      l.position.set(x, y, z); return l;
    })());
  }

  W.room('stairs', { x0, x1, z0, z1, y0: bottom });
  W.onEnter('stairs', () => W.audio?.setAmbience('stairs'));
  W.onEnter('stairs', () => W.hud.room('後樓梯'));

  // apartment door at the top landing
  // the flat's own front door (apartment.js) fills this opening — a second leaf hung on the
  // landing side made the player open the same doorway twice
  return { winLight, leak };
}
