import * as THREE from 'three';
import { M, posterMat, decalMat } from '../core/materials.js';
import { T } from '../core/textures.js';
import { box, cyl, mesh, planeGeo, boxGeo, rand, clamp, damp } from '../core/util.js';
import { wallGroup } from './buildutil.js';
import { makeDoor } from './fixtures.js';
import { hangFamilyPhotos } from './family-photos.js';
import {
  bulbLamp, fluorescent, sofa, bed, wardrobe, tvSet, altarTable, incenseBurner, candle,
  pictureFrame, poster, stuckPoster, sticker, stackOfBooks, newspapers, woodenChair,
  cardboardBox, bucket, curtain, hangingCloth, cable, tube, diningTable, herbJar, porcelainCup, radio, blobShadow,
} from '../core/props.js';

export const APT = { x0: -4, x1: 4, z0: -1.0, z1: 6.0, y0: 3.6, h: 2.95 };
export const BATH = { x0: 1.75, x1: 4.0, z0: 3.05, z1: 5.3 };

export function buildApartment(W) {
  const { x0, x1, z0, z1, y0, h } = APT;
  const g = new THREE.Group(); W.root.add(g);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, cy = y0 + h;

  // ---------------------------------------------------------------- shell
  const floorMat = M.floorApt.clone();
  // same here: the floor is damp, not polished — no mirrored ghost of the room
  W.wetFloor(floorMat, { room: 'apt', amount: 0.0, distortion: 0.045, blur: 0.004, tint: 0xffe8d0 });
  floorMat.roughness = 0.72; floorMat.metalness = 0.0;   // dusty boards, not a lacquered floor
  const floor = new THREE.Mesh(planeGeo(x1 - x0, z1 - z0), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(cx, y0 + 0.01, cz);
  floor.receiveShadow = true; g.add(floor); W.upperHide.push(floor);
  // one broad, very faint grime layer: the plank texture otherwise repeats as a single sheet
  const floorGrime = sticker('stain', 4.6, 3.4, 0.10);
  floorGrime.rotation.x = -Math.PI / 2;
  floorGrime.position.set(cx - 0.6, y0 + 0.015, cz - 0.4);
  g.add(floorGrime);

  const ceil = new THREE.Mesh(boxGeo(x1 - x0 + 0.24, 0.14, z1 - z0 + 0.24), M.ceilingDirty);
  ceil.position.set(cx, cy + 0.07, cz); ceil.receiveShadow = true; ceil.castShadow = false; g.add(ceil);

  // north wall (6 cm inner warm plaster + 6 cm outer wings outside stairwell footprint)
  const north = wallGroup(x1 - x0, h, M.wallPeelWarm, [{ x0: 4.44, x1: 5.60, y0: 0, y1: 2.26 }], { depth: 0.06 });
  north.position.set(cx, y0, z0); g.add(north);
  for (const [wx0, wx1] of [[x0 - 0.12, -1.80], [1.80, x1 + 0.12]]) {
    const wing = new THREE.Mesh(boxGeo(wx1 - wx0, h, 0.06), M.wallPeelWarm);
    wing.position.set((wx0 + wx1) / 2, y0 + h / 2, z0 - 0.09); wing.receiveShadow = true; wing.castShadow = false; g.add(wing);
  }
  W.colliders.push({ minX: x0, maxX: 0.44, minZ: z0 - 0.15, maxZ: z0 + 0.15, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });
  W.colliders.push({ minX: 1.60, maxX: x1, minZ: z0 - 0.15, maxZ: z0 + 0.15, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });

  // south exterior wall (11 cm solid masonry; interior face sits at z=5.89, 1 cm clear behind alley skin)
  const south = wallGroup(x1 - x0, h, M.wallPeelWarm, [
    { x0: 2.70, x1: 4.60, y0: 0.95, y1: 2.30 },   // main window  -> world -0.60..1.30
    { x0: 5.03, x1: 6.43, y0: 1.12, y1: 2.04 },   // small window -> world -2.43..-1.03
  ], { depth: 0.11 });
  south.rotation.y = Math.PI; south.position.set(cx, y0, z1 - 0.11); g.add(south);
  W.colliders.push({ minX: x0, maxX: x1, minZ: z1 - 0.15, maxZ: z1 + 0.15, minY: y0, maxY: cy, enabled: true });

  // west / east solid 12 cm masonry walls
  const west = new THREE.Mesh(boxGeo(0.12, h, z1 - z0 + 0.24), M.wallPeel);
  west.position.set(x0 - 0.06, y0 + h / 2, cz); west.receiveShadow = true; west.castShadow = false; g.add(west);
  W.colliders.push({ minX: x0 - 0.15, maxX: x0 + 0.15, minZ: z0, maxZ: z1, minY: y0, maxY: cy, enabled: true });
  // the bathroom hangs its own 12 cm shell on x = x1 between z 3.05 and 5.3; build solid east wings either side
  for (const [ez0, ez1] of [[z0, BATH.z0], [BATH.z1, z1]]) {
    const east = new THREE.Mesh(boxGeo(0.12, h, ez1 - ez0), M.wallPeel);
    east.position.set(x1 + 0.06, y0 + h / 2, (ez0 + ez1) / 2);
    east.receiveShadow = true; east.castShadow = false; g.add(east);
  }
  W.colliders.push({ minX: x1 - 0.15, maxX: x1 + 0.15, minZ: z0, maxZ: z1, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });


  // entry door (from stair landing, widened 1.10m leaf opening inward into the living room)
  const entry = makeDoor(W, {
    x: 1.02, y: y0, z: z0 + 0.04, width: 1.10, height: 2.24, ry: 0, hinge: 'left',
    label: '入屋', mat: M.doorEntrance, red: false, openAngle: 1.75,
  });
  g.add(entry.root);

  // solid volumes for the furniture you can walk into
  W.colliders.push({ minX: -3.95, maxX: -3.2, minZ: -0.65, maxZ: 0.9, minY: y0, maxY: y0 + 1.6, enabled: true });   // altar
  W.colliders.push({ minX: 2.28, maxX: 3.25, minZ: 0.45, maxZ: 2.7, minY: y0, maxY: y0 + 0.95, enabled: true });   // sofa
  W.colliders.push({ minX: -4, maxX: -3.32, minZ: 1.85, maxZ: 3.25, minY: y0, maxY: y0 + 1.25, enabled: true });   // tv cabinet
  W.colliders.push({ minX: 3.3, maxX: 4, minZ: 1.5, maxZ: 2.8, minY: y0, maxY: y0 + 2.0, enabled: true });         // wardrobe
  W.colliders.push({ minX: -3.8, maxX: -2.5, minZ: 3.8, maxZ: 5.9, minY: y0, maxY: y0 + 0.75, enabled: true });    // bed

  // ---------------------------------------------------------------- partition + bathroom shell
  // these are solid 12 cm boxes, not zero-thickness planes: a plane with no thickness
  // reads as "transparent" when you stand on the wrong side of it
  const part = box(3.4, h, 0.12, M.wallPeelGreen, -2.3, y0 + h / 2, 3.15);
  part.name = 'partition'; g.add(part);
  W.colliders.push({ minX: x0, maxX: -0.6, minZ: 3.02, maxZ: 3.28, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });

  // wall between living room and bedroom, with a cased doorway at world x 0.02..0.97
  let bedDoor;
  {
    const bx0 = -0.6, bx1 = 1.75, wz = 3.12, th = 0.12;
    const dL = 0.62, dR = 1.57;                     // local opening
    const wL = dL, wR = bx1 - bx0 - dR;
    g.add(box(wL, h, th, M.wallPeelWarm, bx0 + wL / 2, y0 + h / 2, wz));                 // left of door
    g.add(box(wR, h, th, M.wallPeelWarm, bx0 + dR + wR / 2, y0 + h / 2, wz));            // right of door
    g.add(box(dR - dL, h - 2.15, th, M.wallPeelWarm, bx0 + (dL + dR) / 2, y0 + 2.15 + (h - 2.15) / 2, wz)); // header
    // Bedroom door swings inward (+Z) toward west bedroom jamb, leaving corridor unobstructed.
    bedDoor = makeDoor(W, {
      x: 0.495, y: y0, z: wz, width: 0.9, height: 2.12, ry: Math.PI, hinge: 'left',
      label: '睡房', mat: M.doorInner, knob: true, openAngle: -1.55, room: 'apt',
    });
    g.add(bedDoor.root);
    g.add(box(0.95, 0.018, 0.14, M.woodDark, 0.495, y0 + 0.014, wz));
    W.colliders.push({ minX: bx0, maxX: bx0 + dL, minZ: wz - 0.09, maxZ: wz + 0.09, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });
    W.colliders.push({ minX: bx0 + dR, maxX: bx1, minZ: wz - 0.09, maxZ: wz + 0.09, minY: y0, maxY: cy, enabled: true, blocksInteractionSight: true });
    W.colliders.push({ minX: bx0 + dL, maxX: bx0 + dR, minZ: wz - 0.09, maxZ: wz + 0.09, minY: y0 + 2.15, maxY: cy, enabled: true, blocksInteractionSight: true });
  }

  // the bathroom shell (including the west wall and its door opening) is built in bathroom.js;
  // only the dead strip behind it, z 5.3..6, belongs to this room
  {
    const wx = BATH.x0;
    g.add(box(0.12, h, 6.0 - BATH.z1, M.wallPeelWarm, wx - 0.06, y0 + h / 2, (BATH.z1 + 6.0) / 2));
    W.colliders.push({ minX: wx - 0.12, maxX: wx, minZ: BATH.z1, maxZ: 6.0, minY: y0, maxY: cy, enabled: true });
  }

  // Swing the leaf inward (+X) along the south jamb, clearing both the corridor and mirror sightline.
  const bathDoor = makeDoor(W, {
    x: BATH.x0 - 0.055, y: y0, z: 4.275, width: 0.9, height: 2.08, ry: Math.PI / 2, hinge: 'right',
    label: '浴室', mat: M.doorBath, knob: true, openAngle: -Math.PI / 2,
  });
  g.add(box(0.14, 0.022, 0.94, M.concreteDark, BATH.x0 - 0.02, y0 + 0.016, 4.275));
  g.add(bathDoor.root);

  // A warm spill from the bottom of the door, without adding a room light or shadows.
  const spillLength = 1.24;
  const spillGeo = new THREE.PlaneGeometry(spillLength, 0.86, 10, 8);
  const uv = spillGeo.getAttribute('uv');
  const colors = [];
  for (let i = 0; i < uv.count; i++) {
    const edge = Math.abs(uv.getY(i) * 2 - 1);
    colors.push(1, 1, 1, uv.getX(i) ** 2.8 * (1 - edge ** 6));
  }
  spillGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  const spillMat = new THREE.MeshBasicMaterial({ color: 0xffc28d, vertexColors: true,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  const bathDoorGlow = new THREE.Mesh(spillGeo, spillMat);
  bathDoorGlow.rotation.x = -Math.PI / 2;
  bathDoorGlow.position.set(bathDoor.root.position.x - 0.022 - spillLength / 2, y0 + 0.024, bathDoor.root.position.z);
  bathDoorGlow.userData.dynamic = true;
  g.add(bathDoorGlow);
  let bathDoorCue = false;
  const setBathDoorCue = (on) => { bathDoorCue = Boolean(on); };
  W.animate((_t, dt) => {
    const target = bathDoorCue ? (bathDoor.isOpen() ? 0.32 : 0.64) : 0;
    const next = damp(spillMat.opacity, target, 4.5, dt);
    spillMat.opacity = Math.abs(next - target) < 0.001 ? target : next;
  });

  // ---------------------------------------------------------------- rug
  // painted here instead of reusing dirty_carpet: that scan sits at 0.20 luminance, so any tint
  // multiplied into it stayed near black and the whole room centre read as a hole in the floor.
  const rugTex = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 384;
    const x = c.getContext('2d');
    x.fillStyle = '#8c3f31'; x.fillRect(0, 0, 512, 384);
    // border bands
    x.strokeStyle = '#5e2318'; x.lineWidth = 26; x.strokeRect(13, 13, 486, 358);
    x.strokeStyle = '#c08a5e'; x.lineWidth = 4; x.strokeRect(30, 30, 452, 324);
    // inner diamond lattice
    x.strokeStyle = 'rgba(196,140,96,0.5)'; x.lineWidth = 3;
    for (let i = -6; i < 14; i++) {
      x.beginPath(); x.moveTo(i * 56, 60); x.lineTo(i * 56 + 180, 324); x.stroke();
      x.beginPath(); x.moveTo(i * 56, 324); x.lineTo(i * 56 + 180, 60); x.stroke();
    }
    // centre medallion
    x.save(); x.translate(256, 192); x.rotate(Math.PI / 4);
    x.strokeStyle = '#d0a06e'; x.lineWidth = 6; x.strokeRect(-58, -58, 116, 116);
    x.strokeStyle = '#6b2a1d'; x.lineWidth = 10; x.strokeRect(-34, -34, 68, 68);
    x.restore();
    // wear: random thin dark scuffs + lighter sun-bleached patches
    for (let i = 0; i < 900; i++) {
      const px = Math.random() * 512, py = Math.random() * 384;
      x.fillStyle = Math.random() < 0.5 ? 'rgba(60,26,18,0.06)' : 'rgba(220,180,140,0.045)';
      x.fillRect(px, py, 1 + Math.random() * 3, 1 + Math.random() * 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  })();
  const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.93, metalness: 0.0, envMapIntensity: 0.08 });
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.1), rugMat);
  rug.rotation.x = -Math.PI / 2; rug.position.set(0.5, y0 + 0.012, 1.35); g.add(rug);
  const rugBorder = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.1), decalMat('stain', 0.0));
  rugBorder.visible = false;

  // ---------------------------------------------------------------- altar corner (hero)
  const altar = new THREE.Group(); altar.position.set(x0 + 0.42, y0, 0.12); altar.rotation.y = Math.PI / 2; g.add(altar);
  const altarShadow = blobShadow(1.2, 2.5, 0.45);
  altarShadow.position.set(x0 + 0.42, y0 + 0.018, 0.12); g.add(altarShadow);
  const at = altarTable(1.95, 0.62, 0.8); altar.add(at);
  // red cloth over the table
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.62, 12, 10), M.shrineRed);
  cloth.rotation.x = -Math.PI / 2; cloth.position.set(0, 0.831, 0.02); altar.add(cloth);
  // cloth falling to the floor over the front edge
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.8, 14, 10), M.fabricRed);
  const sk = skirt.geometry.attributes.position;
  for (let i = 0; i < sk.count; i++) sk.setZ(i, Math.sin(sk.getX(i) * 7) * 0.02);
  skirt.geometry.computeVertexNormals();
  skirt.position.set(0, 0.42, 0.315); altar.add(skirt);

  // shrine box with red light behind glass
  const shrine = new THREE.Group(); shrine.position.set(0, 0.83, -0.12); altar.add(shrine);
  shrine.add(box(0.62, 0.52, 0.26, M.shrineRed, 0, 0.26, 0));
  // dark red interior with a small hot strip light (no flat pink screen)
  const shrineInner = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.42), new THREE.MeshStandardMaterial({ color: 0x3a0f08, roughness: 0.9, emissive: 0x8a1a0a, emissiveIntensity: 0.35 }));
  shrineInner.position.set(0, 0.3, 0.131); shrine.add(shrineInner);
  const shrineGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.05),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.2, 0.08) }));
  shrineGlow.position.set(0, 0.5, 0.135); shrine.add(shrineGlow);
  const shrineGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.44), M.glass);
  shrineGlass.position.set(0, 0.3, 0.145); shrine.add(shrineGlass);
  W.addLight('apt', (() => {
    const l = new THREE.PointLight(0xff3a18, 2.4, 1.6, 2);
    l.position.set(x0 + 0.72, y0 + 1.12, 0.18); return l;
  })());
  shrine.add(box(0.66, 0.05, 0.3, M.woodBlack, 0, 0.02, 0));
  // small statue inside
  const statue = new THREE.Group(); statue.position.set(0, 0.05, 0.16); statue.scale.setScalar(1.15); shrine.add(statue);
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.85, emissive: 0x6a3a10, emissiveIntensity: 0.6 });
  const sbody = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 12), gold); sbody.position.y = 0.1; statue.add(sbody);
  const shead = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), gold); shead.position.y = 0.24; statue.add(shead);
  const sbase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.04, 12), gold); sbase.position.y = 0.02; statue.add(sbase);

  // candles, incense, offerings
  for (const [dx, dz, hh] of [[-0.36, 0.08, 0.18], [0.36, 0.08, 0.16], [-0.25, 0.14, 0.1], [0.27, 0.14, 0.12]]) {
    const c = candle(hh); c.position.set(dx, 0.83, dz); altar.add(c);
    W.animators.push((t, dt) => c.userData.animate?.((W.reduceFlashes || W.reduceMotion) ? 0 : t, dt));
  }
  const burner = incenseBurner(0.1, { sticks: 3, lit: 0 }); burner.position.set(0, 0.83, 0.21); altar.add(burner);
  const incense = burner.userData.incense;
  const oranges = new THREE.Group(); oranges.position.set(0.19, 0.83, 0.24); altar.add(oranges);
  const darkOrangeMat = new THREE.MeshStandardMaterial({ color: 0x9a4a16, roughness: 0.5 });
  for (const [ox, oz] of [[-0.04, -0.02], [0.04, -0.02], [0, 0.028]]) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), darkOrangeMat);
    o.position.set(ox, 0.035, oz); oranges.add(o);
  }
  // paper offerings / books kept clear of each other and inside the 0.31m front ledge
  const stack = stackOfBooks(3); stack.position.set(-0.82, 0.83, 0.14); altar.add(stack);
  const papers = newspapers(5); papers.position.set(0.5, 0.83, 0.18); papers.scale.set(0.72, 1, 0.72); altar.add(papers);

  // clock, tea cup, books, stacked fruit plate
  const clockG = new THREE.Group(); clockG.position.set(0.62, 0.83, -0.02); altar.add(clockG);
  clockG.add(box(0.09, 0.12, 0.06, M.woodBlack, 0, 0.06, 0));
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.038, 16), new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.6, emissive: 0x3a2a18, emissiveIntensity: 0.4 }));
  face.position.set(0, 0.065, 0.032); clockG.add(face);
  const hand = box(0.003, 0.03, 0.002, M.blackMetal, 0, 0.075, 0.034); clockG.add(hand);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.02, 16), M.porcelain);
  plate.position.set(-0.54, 0.84, 0.16); altar.add(plate);
  const plateOrangeMat = new THREE.MeshStandardMaterial({ color: 0xb85a1a, roughness: 0.5 });
  for (let i = 0; i < 3; i++) {
    const angle = i * (Math.PI * 2 / 3);
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), plateOrangeMat);
    o.position.set(-0.54 + Math.cos(angle) * 0.044, 0.886, 0.16 + Math.sin(angle) * 0.044); altar.add(o);
  }
  const topOrange = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), plateOrangeMat);
  topOrange.position.set(-0.54, 0.941, 0.16); altar.add(topOrange);
  const tea = porcelainCup(); tea.position.set(-0.15, 0.83, 0.22); altar.add(tea);
  const bks2 = stackOfBooks(5); bks2.position.set(0.81, 0.83, 0.14); bks2.scale.set(0.88, 0.88, 0.88); altar.add(bks2);

  // wall composition above the altar
  const bann = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.9), posterMat('banner_red', { emissive: 0.08 }));
  bann.position.set(-2.85, y0 + 1.82, z0 + 0.028); bann.rotation.z = -0.02; g.add(bann);
  const bud = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.72), posterMat('poster_buddha', { emissive: 0.05 }));
  bud.position.set(-3.96, y0 + 1.72, 0.55); bud.rotation.y = Math.PI / 2; g.add(bud);
  const mer = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.64), posterMat('meridian', { tint: 0xcac0a8 }));
  mer.position.set(-3.96, y0 + 1.55, 1.0); mer.rotation.y = Math.PI / 2; g.add(mer);
  const cal2 = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.46), posterMat('calendar'));
  cal2.position.set(-3.96, y0 + 1.35, -0.78); cal2.rotation.y = Math.PI / 2; g.add(cal2);

  // red cloth backdrop behind the altar
  const backCloth = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.5, 10, 10), M.fabricRed);
  const bp = backCloth.geometry.attributes.position;
  for (let i = 0; i < bp.count; i++) bp.setZ(i, Math.sin(bp.getX(i) * 5) * 0.012);
  backCloth.geometry.computeVertexNormals();
  backCloth.position.set(-3.986, y0 + 1.05, -0.05); backCloth.rotation.y = Math.PI / 2; g.add(backCloth);
  // extra posters crowding the wall like the reference
  const pA = stuckPoster('poster_buddha', 0.34, 0.46, { tint: 0xb8ad94 });
  pA.position.set(-3.93, y0 + 2.1, 1.15); pA.rotation.y = Math.PI / 2; g.add(pA);
  const pB = stuckPoster('meridian', 0.3, 0.42, { tint: 0xc0b59c });
  pB.position.set(-3.93, y0 + 1.06, 1.18); pB.rotation.y = Math.PI / 2; g.add(pB);
  const pC = poster('notice', 0.26, 0.34, { tint: 0xcabfa8 });
  pC.position.set(-3.93, y0 + 0.72, 1.5); pC.rotation.y = Math.PI / 2; g.add(pC);

  const pD = poster('meridian', 0.42, 0.6, { tint: 0xd0c6ac });
  pD.position.set(-3.952, y0 + 2.0, 1.75); pD.rotation.y = Math.PI / 2; g.add(pD);
  const pE = stuckPoster('poster_buddha', 0.4, 0.54, { tint: 0xc8bea2 });
  pE.position.set(-3.952, y0 + 2.05, 2.35); pE.rotation.y = Math.PI / 2; pE.rotation.z = 0.03; g.add(pE);
  const pF = poster('calendar', 0.3, 0.44, { tint: 0xcabfa6 });
  pF.position.set(-3.952, y0 + 1.44, 2.74); pF.rotation.y = Math.PI / 2; g.add(pF);

  const { familyPhoto, setFamilyPhotoChanged } = hangFamilyPhotos(g, y0);
  // baxi / paper talisman on the wall
  const tal = sticker('talisman', 0.17, 0.6, 0.95);
  tal.position.set(-3.94, y0 + 1.72, 0.0); tal.rotation.y = Math.PI / 2; g.add(tal);

  // (the dark curtain that hung beside the altar has been removed)

  // ---------------------------------------------------------------- living
  const sf = sofa(2.05); sf.position.set(2.75, y0, 1.55); sf.rotation.y = -Math.PI / 2; g.add(sf);
  const sfShadow = blobShadow(1.45, 2.7, 0.4);
  sfShadow.position.set(2.75, y0 + 0.018, 1.55); g.add(sfShadow);
  W.colliders.push({ minX: 2.3, maxX: 3.2, minZ: 0.5, maxZ: 2.6, minY: y0, maxY: y0 + 0.9, enabled: true });

  const coffee = box(0.95, 0.05, 0.5, M.woodTable, 1.25, y0 + 0.36, 1.55); g.add(coffee);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.018, 0.022, 0.36, M.woodTable, 6).translateX(1.25 + sx * 0.4).translateY(y0 + 0.18).translateZ(1.55 + sz * 0.2));
  // tea set + ashtray
  const ccup = porcelainCup(); ccup.position.set(1.1, y0 + 0.385, 1.45); g.add(ccup);
  g.add(cyl(0.05, 0.05, 0.018, M.ceramicGreen, 14).translateX(1.35).translateY(y0 + 0.39).translateZ(1.62));

  // tv cabinet + tv against the west wall, facing the sofa
  const cab = box(1.1, 0.55, 0.42, M.plyLight, x0 + 0.28, y0 + 0.275, 2.55); g.add(cab);
  const tv = tvSet(); tv.position.set(x0 + 0.3, y0 + 0.55, 2.55); tv.rotation.y = Math.PI / 2; g.add(tv);
  const tvShadow = blobShadow(1.05, 2.1, 0.42);
  tvShadow.position.set(x0 + 0.3, y0 + 0.018, 2.55); g.add(tvShadow);
  W.animators.push((t, dt) => tv.userData.animate?.(t, dt, W.reduceFlashes || W.reduceMotion));
  W.colliders.push({ minX: x0, maxX: x0 + 0.55, minZ: 2.0, maxZ: 3.1, minY: y0, maxY: y0 + 1.1, enabled: true });

  // kitchen nook on the east wall
  const kt = new THREE.Group(); kt.position.set(x1 - 0.3, y0, -0.35); kt.rotation.y = -Math.PI / 2; g.add(kt);
  kt.add(box(1.3, 0.86, 0.56, M.laminateDark, 0, 0.43, 0));
  kt.add(box(1.34, 0.05, 0.6, M.counterTop, 0, 0.88, 0));
  const stove = box(0.52, 0.06, 0.42, M.blackMetal, -0.25, 0.915, 0.02); kt.add(stove);
  for (const s of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 5, 16), M.metalRust);
    ring.rotation.x = Math.PI / 2; ring.position.set(-0.25 + s * 0.12, 0.95, 0.02); kt.add(ring);
  }
  const kettleG = new THREE.Group(); kettleG.position.set(-0.37, 0.955, 0.02); kt.add(kettleG);
  const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), M.metalGalv);
  kettle.scale.y = 0.82; kettle.position.y = 0.074; kettle.castShadow = true; kettleG.add(kettle);
  kettleG.add(cyl(0.02, 0.024, 0.018, M.metalDark, 10).translateY(0.152));
  const spout = cyl(0.008, 0.014, 0.11, M.metalGalv, 8);
  spout.position.set(0, 0.09, 0.085); spout.rotation.x = 0.78; kettleG.add(spout);
  const kHandle = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.007, 6, 16, Math.PI), M.metalDark);
  kHandle.rotation.y = Math.PI / 2; kHandle.position.y = 0.115; kettleG.add(kHandle);
  for (let i = 0; i < 3; i++) {
    const jar = herbJar(0.055, 0.13, [0x6a5a32, 0x7a4a2a, 0x4a5a3a][i]);
    jar.position.set(0.2 + i * 0.15, 0.905, 0.1); kt.add(jar);
  }
  // hanging utensils mounted on an anchored horizontal rail
  kt.add(box(0.54, 0.022, 0.022, M.metalDark, 0.295, 1.35, -0.24));
  for (const sx of [0.06, 0.53]) {
    kt.add(box(0.024, 0.024, 0.065, M.metalDark, sx, 1.35, -0.27));
  }
  for (let i = 0; i < 4; i++) {
    kt.add(box(0.018, 0.026, 0.026, M.metalDark, 0.1 + i * 0.13, 1.35, -0.24));
    kt.add(cyl(0.004, 0.004, 0.3, M.metalDark, 4).translateX(0.1 + i * 0.13).translateY(1.2).translateZ(-0.24));
    kt.add(box(0.03, 0.12, 0.01, M.metalGalv, 0.1 + i * 0.13, 1.0, -0.24));
  }

  // wardrobe (east wall) with mirror
  const wr = wardrobe(1.15, 1.95, 0.55); wr.position.set(x1 - 0.3, y0, 2.15); wr.rotation.y = -Math.PI / 2; g.add(wr);
  const wrShadow = blobShadow(1.1, 1.75, 0.44);
  wrShadow.position.set(x1 - 0.3, y0 + 0.018, 2.15); g.add(wrShadow);
  W.colliders.push({ minX: x1 - 0.62, maxX: x1, minZ: 1.55, maxZ: 2.75, minY: y0, maxY: y0 + 2.0, enabled: true });
  // real planar mirror on the wardrobe door, built through the same path as the bathroom
  // mirror (the env-map stand-in showed a blurry photo of the alley instead of the room)
  // NOTE: a second planar reflector here made the GL context drop on this machine,
  // so the wardrobe keeps a static environment reflection (no person, no extra pass)
  W.addMirror(wr.userData.mirror, 'wardrobe');

  // chair facing the altar (the stool that used to stand beside the basin was removed:
  // at x 1.9 it overlapped the bathroom's west wall)
  const ch = woodenChair(); ch.position.set(-2.55, y0, 0.85); ch.rotation.y = 1.55; g.add(ch);

  // ---------------------------------------------------------------- bedroom
  const bd = bed(1.15, 1.95); bd.position.set(-3.15, y0, 4.85); g.add(bd);
  const bedShadow = blobShadow(1.7, 2.5, 0.42);
  bedShadow.position.set(-3.15, y0 + 0.018, 4.85); g.add(bedShadow);
  W.colliders.push({ minX: -3.75, maxX: -2.55, minZ: 3.85, maxZ: 5.85, minY: y0, maxY: y0 + 0.6, enabled: true });
  const night = box(0.42, 0.5, 0.4, M.plyLight, -2.25, y0 + 0.25, 4.3); g.add(night);
  const nlamp = new THREE.Group(); nlamp.position.set(-2.34, y0 + 0.5, 4.21); g.add(nlamp);
  nlamp.add(cyl(0.05, 0.07, 0.02, M.brass, 12).translateY(0.01));
  nlamp.add(cyl(0.012, 0.012, 0.2, M.brass, 6).translateY(0.11));
  const nbulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), M.bulb);
  nbulb.position.y = 0.215; nlamp.add(nbulb);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.13, 16, 1, true), M.fabricCream);
  shade.position.y = 0.24; shade.material = shade.material.clone(); shade.material.side = THREE.DoubleSide;
  shade.material.emissive = new THREE.Color(0xffb070); shade.material.emissiveIntensity = 0.6;
  nlamp.add(shade);
  const nightPhoto = pictureFrame(T.art.photo_4, 0.12, 0.15);
  nightPhoto.position.set(-2.13, y0 + 0.6, 4.2); nightPhoto.rotation.y = -0.32; g.add(nightPhoto);
  const nightBooks = stackOfBooks(2);
  nightBooks.position.set(-2.18, y0 + 0.5, 4.4); nightBooks.scale.set(0.65, 0.72, 0.65); g.add(nightBooks);

  // bedroom windows set inside 11 cm solid wall reveals, with interior sills, brass latches & translucent wet glass
  const wetStreakMat = new THREE.MeshBasicMaterial({
    map: T.art.rain_streak, color: 0x9cb4bc, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide,
  });
  const addWindowGlass = (parent, w, h, cy) => {
    const base = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.glass);
    base.name = 'apt-window-glass';
    base.position.set(0, cy, 0);
    parent.add(base);
    const rain = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wetStreakMat);
    rain.name = 'apt-window-glass';
    rain.position.set(0, cy, 0.01);
    parent.add(rain);
  };

  const winFrame = new THREE.Group(); winFrame.position.set(0.35, y0 + 0.95, z1 - 0.055); g.add(winFrame);
  winFrame.add(box(1.9, 0.08, 0.12, M.framePaint, 0, 1.35, 0));
  winFrame.add(box(1.9, 0.08, 0.12, M.framePaint, 0, 0, 0));
  winFrame.add(box(0.08, 1.35, 0.12, M.framePaint, -0.95, 0.675, 0));
  winFrame.add(box(0.08, 1.35, 0.12, M.framePaint, 0.95, 0.675, 0));
  winFrame.add(box(0.06, 1.35, 0.1, M.framePaint, 0, 0.675, 0));
  winFrame.add(box(0.06, 1.35, 0.1, M.framePaint, -0.48, 0.675, 0));
  winFrame.add(box(0.06, 1.35, 0.1, M.framePaint, 0.48, 0.675, 0));
  winFrame.add(box(1.98, 0.04, 0.16, M.framePaint, 0, -0.02, -0.04));
  for (const sx of [-0.04, 0.04]) winFrame.add(box(0.018, 0.06, 0.025, M.brassDull, sx, 0.62, -0.06));
  addWindowGlass(winFrame, 1.82, 1.26, 0.675);

  // small sash window on the same solid south wall
  {
    const wf = new THREE.Group();
    wf.position.set(-1.73, y0 + 1.12, z1 - 0.055);
    g.add(wf);
    wf.add(box(1.4, 0.07, 0.12, M.framePaintGreen, 0, 0.92, 0));
    wf.add(box(1.4, 0.07, 0.12, M.framePaintGreen, 0, 0, 0));
    for (const sx of [-0.67, 0.67]) wf.add(box(0.07, 0.92, 0.12, M.framePaintGreen, sx, 0.46, 0));
    wf.add(box(0.05, 0.92, 0.1, M.framePaintGreen, 0, 0.46, 0));
    wf.add(box(1.48, 0.04, 0.16, M.framePaintGreen, 0, -0.02, -0.04));
    wf.add(box(0.018, 0.05, 0.024, M.brassDull, 0.03, 0.44, -0.06));
    addWindowGlass(wf, 1.32, 0.84, 0.46);
    // sill + a couple of iron bars so it reads as the same window seen from the alley
    wf.add(box(1.52, 0.06, 0.18, M.concreteDark, 0, -0.03, 0.05));
    for (let i = -2; i <= 2; i++) wf.add(box(0.018, 0.92, 0.018, M.metalRust, i * 0.26, 0.46, -0.02));
  }

  // (the dark curtains and their rod were removed: they read as black slabs across the window)

  // (the laundry line, its cable and the two hanging cloths were removed: they hung right
  // over the bed and read as dangling wire + paper charms)

  // floor clutter
  const bx3 = cardboardBox(0.5, 0.38, 0.4); bx3.position.set(-3.3, y0, 3.6); bx3.rotation.y = 0.3; g.add(bx3);
  const bkt = bucket(0.16, 0.28, M.plasticRed); bkt.position.set(1.1, y0, 3.6); g.add(bkt);
  const nws = newspapers(9); nws.position.set(-1.9, y0 + 0.02, 2.2); g.add(nws);
  const bks = stackOfBooks(6); bks.position.set(-3.6, y0, 2.9); bks.rotation.y = 0.4; g.add(bks);
  const thermos = cyl(0.045, 0.04, 0.24, M.metalGalv, 12); thermos.position.set(-3.55, y0 + 0.12, 4.35); g.add(thermos);

  // slippers by the bed
  for (const s of [-1, 1]) {
    const sl = box(0.09, 0.03, 0.22, M.fabricRed, -2.75 + s * 0.11, y0 + 0.02, 3.75);
    sl.rotation.y = s * 0.12; g.add(sl);
  }

  // ---------------------------------------------------------------- grime / posters
  // stains belong ON a surface: pin each one to a wall face instead of floating it in the room.
  // the west wall is the shrine wall, so it stays clean — a milky panel over a talisman reads
  // as a floating pane, not as grime
  for (let i = 0; i < 9; i++) {
    const s = sticker('stain', rand(0.5, 1.15), rand(0.5, 1.3), rand(0.16, 0.3));
    const yy = rand(y0 + 0.35, y0 + 2.5);
    switch (i % 3) {
      case 0: {
        // keep off the entry doorway (world x 0.55..1.55) — a decal there floats in the opening
        let sx0 = rand(x0 + 0.5, x1 - 0.5);
        const sw0 = s.geometry.parameters.width;
        if (sx0 + sw0 / 2 > 0.45 && sx0 - sw0 / 2 < 1.65) sx0 = sx0 < 1.05 ? 0.45 - sw0 / 2 - 0.05 : 1.65 + sw0 / 2 + 0.05;
        s.position.set(sx0, yy, z0 + 0.02);
        break;
      }
      case 1: {
        // keep the south wall decals off the window opening (world -0.60..1.30)
        let sx = rand(x0 + 0.5, x1 - 0.5);
        const sw = s.geometry.parameters.width;
        if (sx + sw / 2 > -0.72 && sx - sw / 2 < 1.42) sx = 0.35 + (sx < 0.35 ? -1 : 1) * (0.95 + sw / 2 + 0.06);
        s.position.set(sx, yy, z1 - 0.13);
        s.rotation.y = Math.PI;
        break;
      }
      default:
        s.position.set(x1 - 0.02, yy, rand(z0 + 0.5, z1 - 0.5));
        s.rotation.y = -Math.PI / 2;
    }
    s.rotation.z = rand(0, 6);
    g.add(s);
  }
  const np = stuckPoster('notice', 0.3, 0.42, { tint: 0xd6cbb4 });
  np.position.set(-3.93, y0 + 1.9, 2.8); np.rotation.y = Math.PI / 2; g.add(np);
  const np2 = stuckPoster('price_board', 0.34, 0.5, { tint: 0xc8bda6 });
  np2.position.set(x1 - 0.03, y0 + 1.9, 1.2); np2.rotation.y = -Math.PI / 2; g.add(np2);

  // ceiling wire web
  const wirePts = [
    [[x0 + 0.2, cy - 0.05, 0.2], [-2.2, cy - 0.35, 0.6], [-1.0, cy - 0.15, 1.1], [0.6, cy - 0.4, 1.6]],
    [[-3.8, cy - 0.1, 2.4], [-2.2, cy - 0.3, 2.0], [-0.4, cy - 0.1, 2.6], [2.0, cy - 0.35, 2.2], [3.8, cy - 0.1, 2.9]],
    [[-3.7, cy - 0.06, 4.6], [-1.8, cy - 0.4, 4.2], [0.4, cy - 0.12, 4.8], [2.2, cy - 0.3, 4.4]],
  ];
  for (const pts of wirePts) {
    const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.007, 5, false), M.rubber));
  }

  // ---------------------------------------------------------------- lights
  const bulbA = bulbLamp({ cord: 0.55, shade: true });
  bulbA.position.set(-2.35, cy - 0.02, 0.28); g.add(bulbA);
  const lA = W.addLight('apt', (() => {
    const l = new THREE.PointLight(0xffb877, 4.2, 5.0, 2);
    l.position.set(-2.35, cy - 0.75, 0.28);
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.0012; l.shadow.normalBias = 0.02;
    return l;
  })());
  W.flicker(lA, { min: 0.9, max: 1, speed: 11, pattern: 'soft' });

  const altarLight = W.addLight('apt', (() => {
    const l = new THREE.PointLight(0xff220a, 4.6, 3.8, 2);
    l.position.set(x0 + 0.72, y0 + 1.05, -0.05); return l;
  })());
  W.flicker(altarLight, { min: 0.62, max: 1.1, speed: 5.5, pattern: 'flame' });

  const tvLight = W.addLight('apt', (() => {
    const l = new THREE.PointLight(0x7cc8bc, 2.8, 3.5, 2);
    l.position.set(x0 + 0.75, y0 + 0.95, 2.55); return l;
  })());
  W.flicker(tvLight, { min: 0.45, max: 1.2, speed: 14, pattern: 'tv' });

  const lampLight = W.addLight('apt', (() => {
    const l = new THREE.PointLight(0xffb070, 3.6, 4.2, 2);
    l.position.set(-2.25, y0 + 0.85, 4.3); return l;
  })());
  W.flicker(lampLight, { min: 0.85, max: 1, speed: 5, pattern: 'soft' });

  // cold spill from the window
  W.addLight('apt', (() => {
    const l = new THREE.RectAreaLight(0x50748c, 2.0, 2.2, 1.2);
    l.position.set(0.4, y0 + 1.9, z1 - 0.12);
    l.lookAt(0.4, y0 + 1.5, z1 - 3); return l;
  })());

  W.addLight('apt', (() => {
    const l = new THREE.PointLight(0x4a504c, 0.7, 8.5, 2);
    l.position.set(-0.2, y0 + 1.58, 2.0); return l;
  })());

  // warm bounce off the boards: keeps floorboards softly legible without washing out shadows
  W.addLight('apt', (() => {
    const l = new THREE.PointLight(0x7a5638, 0.5, 4.2, 2);
    l.position.set(0.15, y0 + 0.42, 2.05); return l;
  })());

  // Localized small-radius pools around altar candles, photo wall, kitchenette & bath corridor.
  const altarCandlesLight = W.addLight('apt', (() => {
    const l = new THREE.PointLight(0xff9238, 2.8, 2.0, 2);
    l.position.set(-3.26, y0 + 1.18, 0.14); return l;
  })());
  W.flicker(altarCandlesLight, { min: 0.72, max: 1.08, speed: 7, pattern: 'flame' });
  for (const [col, inten, dist, x, y, z] of [
    [0xd6c09c, 2.1, 2.1, -3.22, y0 + 1.66, 1.72],  // faceless family photo wall
    [0xffa054, 2.6, 2.5, 3.26, y0 + 1.38, -0.35],  // east kitchenette stove, kettle & utensils
    [0x88ba9c, 2.4, 2.4, 1.28, y0 + 1.65, 4.25],   // bathroom doorway corridor damp spill
  ]) {
    W.addLight('apt', (() => {
      const l = new THREE.PointLight(col, inten, dist, 2);
      l.position.set(x, y, z); return l;
    })());
  }

  W.room('apt', { x0, x1, z0, z1, y0 });
  W.onEnter('apt', () => W.audio?.setAmbience('apt'));
  W.onEnter('apt', () => W.hud.room('三樓 · 陳宅'));
  return { altar, entry, tv, bathDoor, bedDoor, bathDoorGlow, setBathDoorCue, familyPhoto, setFamilyPhotoChanged, incense };
}
