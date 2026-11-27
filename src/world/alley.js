import * as THREE from 'three';
import { M, posterMat, decalMat } from '../core/materials.js';
import { T } from '../core/textures.js';
import { box, cyl, planeGeo, rand, scaleUV } from '../core/util.js';
import { wallGroup } from './buildutil.js';
import { makeDoor, makeWindow } from './fixtures.js';
import {
  acUnit, bicycle, bulbLamp, woodenChair, bucket, cardboardBox, crate, newspapers, poster, sticker, sticker as _s,
  trashBag, mop, cable, tube, hangingCloth,
} from '../core/props.js';

export const ALLEY = { x0: -8.4, x1: 8.4, z0: 6, z1: 14 };

function strut(ax, ay, az, bx, by, bz, r, mat) {
  const dir = new THREE.Vector3(bx - ax, by - ay, bz - az);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

export function buildAlley(W) {
  const { x0, x1, z0, z1 } = ALLEY;
  const g = new THREE.Group(); W.root.add(g);

  // ---------------------------------------------------------------- ground
  const floorMat = M.floorAsphalt.clone();
  // no planar reflection anywhere now: looking down produced lamp ghosts on the asphalt too
  W.wetFloor(floorMat, { room: 'alley', amount: 0.0, distortion: 0.075, puddle: true, puddleScale: 0.075, tint: 0xffe9d8 });
  floorMat.roughness = 0.33; floorMat.metalness = 0.12;
  const floor = new THREE.Mesh(planeGeo(x1 - x0, z1 - z0), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (z0 + z1) / 2);
  floor.receiveShadow = true; g.add(floor); W.groundHide.push(floor);
  W.groundFloor = floor;

  // crown of the alley (slight camber) + gutters
  for (const zz of [6.35, 13.7]) {
    const gutter = box(x1 - x0, 0.02, 0.3, M.concreteDark, 0, 0.01, zz);
    g.add(gutter);
  }

  // Irregular puddle mask: a radial gradient gave every puddle the same perfect ellipse.
  // Overlapping lobes + a soft outer falloff give a torn, water-like outline; each puddle
  // gets its own variant and an in-plane rotation.
  const makePuddleAlpha = (seed) => {
    const S = 256;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const ctx = c.getContext('2d');
    let st = (seed * 9781 + 12345) | 0;
    const rnd = () => { st = (st * 16807) % 2147483647; return (st & 0x7fffffff) / 2147483647; };
    const lobes = 8;
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + rnd() * 0.7;
      const d = S * (0.05 + rnd() * 0.2);
      const x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
      const r = S * (0.14 + rnd() * 0.16);
      const g = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // keep the quad border empty so the plane edge can never show
    const fade = ctx.createRadialGradient(S / 2, S / 2, S * 0.26, S / 2, S / 2, S * 0.5);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = fade; ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'source-over';
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
  };
  for (const [px, pz, sx, sz] of [[-4.5, 9.6, 2.4, 1.5], [1.2, 11.2, 3.0, 1.8], [6.8, 8.4, 2.0, 1.2], [-7.4, 12.4, 1.8, 1.1], [6.6, 12.6, 1.5, 1.0], [-2.2, 8.1, 1.6, 1.0], [3.4, 10.6, 1.8, 1.1], [-6.2, 7.6, 1.2, 0.8]]) {
    const pm = M.water.clone();
    pm.normalMap = T.art.water_normal;
    pm.normalScale.set(0.22, 0.22);
    pm.color = new THREE.Color(0x1a2226);
    pm.alphaMap = makePuddleAlpha(W.puddles.length + 3);
    pm.transparent = true;
    pm.opacity = 0.92;
    pm.depthWrite = false;
    W._puddleDarken = 0.3;
    W.wetFloor(pm, { room: 'alley', amount: 0.0, distortion: 0.06, tint: 0xffeedd });
    W._puddleDarken = undefined;
    const geo = new THREE.PlaneGeometry(sx, sz, 1, 1);
    geo.rotateZ(Math.random() * Math.PI * 2);
    const p = new THREE.Mesh(geo, pm);
    p.rotation.x = -Math.PI / 2; p.position.set(px, 0.006, pz);
    g.add(p); W.puddles.push({ mesh: p, mat: pm, phase: Math.random() * 10 });
  }

  // rain-impact ripple sheet on the wet ground
  const rippleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 uv = vUv * vec2(34.0, 16.0);
        vec2 id = floor(uv); vec2 f = fract(uv) - 0.5;
        float t = fract(uTime * 0.9 + hash(id));
        float r = length(f);
        float w = 0.018 + t * 0.028;
        float ring = smoothstep(w, 0.0, abs(r - t * 0.30)) * (1.0 - t) * (1.0 - t);
        if (ring < 0.003) discard;
        gl_FragColor = vec4(vec3(0.62, 0.70, 0.74), ring * 0.13);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const ripple = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), rippleMat);
  ripple.rotation.x = -Math.PI / 2; ripple.position.set(0, 0.013, (z0 + z1) / 2);
  g.add(ripple);
  W.animators.push((t) => { rippleMat.uniforms.uTime.value = W.reduceMotion ? 0 : t; });

  // drain + steam vent
  const grate = new THREE.Group(); grate.position.set(0.6, 0.01, 7.1); g.add(grate);
  grate.add(box(0.7, 0.02, 0.45, M.metalRust, 0, 0, 0));
  for (let i = 0; i < 7; i++) grate.add(box(0.62, 0.03, 0.03, M.blackMetal, 0, 0.005, -0.18 + i * 0.06));

  // ---------------------------------------------------------------- facades
  const facMat = M.plasterDirty;
  // left block (x -13..-4) - solid facade, windows are surface features
  const lw = -4 - x0, lc = (x0 - 4) / 2;
  const leftWall = new THREE.Mesh(planeGeo(lw, 9.6), M.corrugatedRust);
  leftWall.position.set(lc, 6.2, z0); leftWall.receiveShadow = true; g.add(leftWall);
  const leftBase = new THREE.Mesh(planeGeo(lw, 1.4), M.concreteWet);
  leftBase.position.set(lc, 0.7, z0 + 0.01); leftBase.receiveShadow = true; g.add(leftBase);
  W.colliders.push({ minX: x0, maxX: -4.05, minZ: z0 - 0.2, maxZ: z0 + 0.1, minY: 0, maxY: 11, enabled: true });

  // right block (x 4..13)
  const rw = x1 - 4, rc = (x1 + 4) / 2;
  const rightWall = new THREE.Mesh(planeGeo(rw, 9.6), M.corrugated);
  rightWall.position.set(rc, 6.2, z0); rightWall.receiveShadow = true; g.add(rightWall);
  const rightBase = new THREE.Mesh(planeGeo(rw, 1.4), M.concreteWet);
  rightBase.position.set(rc, 0.7, z0 + 0.01); rightBase.receiveShadow = true; g.add(rightBase);
  W.colliders.push({ minX: 4.05, maxX: x1, minZ: z0 - 0.2, maxZ: z0 + 0.1, minY: 0, maxY: 11, enabled: true });

  // window assemblies sitting on the facade (clear of doorway openings & lower skirt rail)
  const winPos = [
    [-5.1, 1.72, 0.9, 1.25, true, false],
    [-7.3, 4.7, 1.05, 1.55, true, false], [-5.3, 4.7, 1.1, 1.6, false, true],
    [5.15, 1.72, 0.92, 1.25, false, true],
    [5.2, 4.7, 1.1, 1.6, true, false], [7.3, 4.7, 1.05, 1.55, false, true],
  ];
  for (const [wx, wy, ww, wh, boarded, litWin] of winPos) {
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshStandardMaterial({ color: 0x080a0c, roughness: 0.35, metalness: 0.2 }));
    dark.position.set(wx, wy, z0 + 0.02); g.add(dark);
    const fr = new THREE.Group(); fr.position.set(wx, wy, z0 + 0.04); g.add(fr);
    for (const s of [-1, 1]) fr.add(box(0.08, wh + 0.1, 0.12, M.metalRust, s * (ww / 2), 0, 0));
    for (const s of [-1, 1]) fr.add(box(ww + 0.1, 0.08, 0.12, M.metalRust, 0, s * (wh / 2), 0));
    fr.add(box(ww + 0.22, 0.06, 0.2, M.concreteDark, 0, -wh / 2 - 0.08, 0.05));
    fr.add(box(0.03, wh, 0.03, M.metalRust, 0, 0, 0));
    fr.add(box(ww, 0.03, 0.03, M.metalRust, 0, 0, 0));
    if (boarded) {
      const board = box(ww * 0.92, wh * 0.34, 0.025, M.woodRaw, wx, wy + wh * 0.22, z0 + 0.07);
      board.rotation.z = rand(-0.06, 0.06); g.add(board);
      const board2 = box(ww * 0.8, wh * 0.22, 0.025, M.woodRaw, wx, wy - wh * 0.28, z0 + 0.09);
      board2.rotation.z = rand(-0.05, 0.05); g.add(board2);
    } else if (litWin) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww * 0.86, wh * 0.86), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.38, 0.2) }));
      pane.position.set(wx, wy, z0 + 0.028); g.add(pane);
    } else if (Math.random() < 0.45) {
      // dim interior glow behind some unlit windows
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(ww * 0.7, wh * 0.7),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.34, 0.16) }));
      glow.position.set(wx, wy, z0 + 0.03); g.add(glow);
    }
  }

  // ---------------------------------------------------------------- shop building facade above the shopfront
  // the apartment block sits over the shop; without this skin you look straight into the void
  {
    const bx = 4.05;                 // half width of the shop building
    const baseY = 3.28;
    const topY = 11.3;
    const fh = topY - baseY;
    // openings are in local wall units (wallGroup measures from the left edge)
    // this opening must be EXACTLY the apartment's bedroom window (world x -0.60..1.30,
    // y 4.55..5.90). It used to sit at world 0.40..2.90, so the two holes only half overlapped:
    // from inside you saw facade wall inside the frame, from outside the frame was half buried.
    const winA = { x0: 3.45, x1: 5.35, y0: 1.27, y1: 2.62 };
    const winB = { x0: 1.62, x1: 3.02, y0: 1.44, y1: 2.36 };   // small window to the left
    const openings = [winA, winB];

    const facMat = M.concreteWet.clone();
    facMat.color = new THREE.Color(0xb5a894);
    for (const k of ['map', 'normalMap', 'roughnessMap']) {
      if (facMat[k]) { facMat[k] = facMat[k].clone(); facMat[k].repeat.multiplyScalar(2.6); facMat[k].needsUpdate = true; }
    }
    const facade = wallGroup(bx * 2, fh, facMat, openings);
    facade.position.set(0, baseY, z0 + 0.01);
    g.add(facade);
    // thin slab edges only (a full backing board would block the window openings)
    for (const ex of [-bx - 0.03, bx + 0.03]) g.add(box(0.06, fh, 0.18, M.concreteDark, ex, baseY + fh / 2, z0 - 0.02));

    // ---- recessed windows: reveal jambs, sill, lintel, grille / curtain
    const revealZ = z0 - 0.02;       // back of the reveal
    const winW = (o) => (o.x1 - o.x0), winH = (o) => (o.y1 - o.y0);
    const w2x = (o) => (o.x0 - bx) + winW(o) / 2;   // local centre -> world x
    const w2y = (o) => baseY + o.y0 + winH(o) / 2;

    for (const [o, lit, grille] of [[winA, true, false], [winB, false, true]]) {
      const cxw = w2x(o), cyw = baseY + o.y0 + winH(o) / 2;
      const ww = winW(o), wh = winH(o);
      const grp = new THREE.Group(); g.add(grp);
      // jambs (deep reveal)
      grp.add(box(ww + 0.16, 0.1, 0.22, M.concreteDark, cxw, baseY + o.y1 + 0.05, z0 - 0.0));
      grp.add(box(ww + 0.16, 0.08, 0.22, M.concreteDark, cxw, baseY + o.y0 - 0.04, z0 - 0.0));
      grp.add(box(0.1, wh + 0.16, 0.22, M.concreteDark, cxw - ww / 2 - 0.05, cyw, z0 - 0.02));
      grp.add(box(0.1, wh + 0.16, 0.22, M.concreteDark, cxw + ww / 2 + 0.05, cyw, z0 - 0.02));
      // inward reveal faces (catch light, sell the depth)
      for (const sgn of [-1, 1]) {
        const jamb = new THREE.Mesh(new THREE.PlaneGeometry(0.2, wh), M.concreteDark);
        jamb.position.set(cxw + sgn * ww / 2, cyw, z0 - 0.09);
        jamb.rotation.y = sgn * Math.PI / 2; grp.add(jamb);
      }
      // the lit opening is the apartment's own sash, seen through the reveal:
      // no second frame or glass here, or the two frames read as a misalignment
      if (!lit) {
        // no opaque pane: the flat now has a real opening + sash behind this, and a dark
        // plane here read as "the window is walled up" from inside
        // wooden sash + mullion for the dark window
        for (const s2 of [-1, 1]) {
          grp.add(box(0.07, wh, 0.1, M.framePaintGreen, cxw + s2 * ww / 2, cyw, z0 - 0.06));
          grp.add(box(ww, 0.07, 0.1, M.framePaintGreen, cxw, cyw + s2 * wh / 2, z0 - 0.06));
        }
        grp.add(box(0.05, wh, 0.09, M.framePaintGreen, cxw, cyw, z0 - 0.06));
      }
      // projecting sill with drip groove
      grp.add(box(ww + 0.28, 0.075, 0.26, M.concreteDark, cxw, baseY + o.y0 - 0.09, z0 + 0.06));
      grp.add(box(ww + 0.24, 0.03, 0.06, M.concreteDark, cxw, baseY + o.y0 - 0.135, z0 + 0.16));
      // bars / grille on the dark window
      if (grille) {
        for (let i = 0; i < 5; i++) {
          grp.add(cyl(0.012, 0.012, wh - 0.02, M.metalRust, 6).translateX(cxw - ww / 2 + 0.06 + i * (ww - 0.12) / 4).translateY(cyw).translateZ(z0 + 0.035));
        }
        grp.add(box(ww, 0.012, 0.012, M.metalRust, cxw, cyw + 0.18, z0 + 0.035));
        grp.add(box(ww, 0.012, 0.012, M.metalRust, cxw, cyw - 0.18, z0 + 0.035));
      }
    }

    // ---- shopfront fascia + canopy + neon line
    // (the fascia board here duplicated the shop's own window-frame rail and z-fought with it)
    const canopy = box(bx * 2 - 0.2, 0.05, 0.42, M.corrugatedRust, 0, 4.12, z0 + 0.30);
    canopy.rotation.x = -0.2; g.add(canopy);
    for (const bxp of [-3.9, -1.3, 1.3, 3.9]) {
      const br = box(0.05, 0.46, 0.05, M.metalRust, bxp, 3.9, z0 + 0.34);
      br.rotation.x = 0.5; g.add(br);
      g.add(box(0.05, 0.05, 0.3, M.metalRust, bxp, 3.72, z0 + 0.16));
    }
    const neonTube = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.032, 0.032),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 0.3, 0.14) }));
    neonTube.position.set(0, 4.02, z0 + 0.46); g.add(neonTube);
    for (const s2 of [-1, 1]) {
      const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.44), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.24, 0.12) }));
      t2.position.set(s2 * 3.2, 4.02, z0 + 0.24); g.add(t2);
    }

    // ---- tiled wainscot + notices under the windows (clear of the shop sign backing x=-2.87..+0.17)
    const wain = new THREE.Mesh(planeGeo(bx * 2 - 0.08, 1.02), M.tileWallDirty);
    wain.position.set(0, 3.86, z0 + 0.028); g.add(wain);
    g.add(box(bx * 2, 0.06, 0.13, M.concreteDark, 0, 4.38, z0 + 0.05));
    for (const [px2, py2, pw, ph, art] of [[-3.45, 3.88, 0.44, 0.6, T.art.notice], [1.85, 3.92, 0.36, 0.5, T.art.talisman], [2.72, 3.96, 0.42, 0.56, T.art.poster_buddha]]) {
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshStandardMaterial({ map: art, roughness: 1, transparent: true }));
      pm.position.set(px2, py2, z0 + 0.05); g.add(pm);
    }

    // ---- floor bands (projecting slabs) every storey
    for (const by of [6.58, 9.62]) {
      g.add(box(bx * 2 + 0.16, 0.16, 0.34, M.concreteDark, 0, by, z0 + 0.1));
      g.add(box(bx * 2 + 0.1, 0.05, 0.4, M.concreteDark, 0, by - 0.1, z0 + 0.12));
      // drip stains along the slab edge
      for (let i = 0; i < 5; i++) {
        const st = sticker('rust_streak', rand(0.25, 0.6), rand(0.5, 1.6), rand(0.2, 0.4));
        st.position.set(rand(-3.6, 3.6), by - 0.62, z0 + 0.035); g.add(st);
      }
    }

    // ---- upper-storey (3F/4F) recessed residential windows aligned behind laundry poles & AC units
    for (const [wx, wy, ww, wh, warm] of [
      [-1.5, 8.15, 1.35, 1.22, false],
      [0.85, 8.15, 1.35, 1.22, true],
      [-1.5, 10.42, 1.35, 1.10, false],
      [2.15, 10.42, 1.35, 1.10, false],
    ]) {
      const uPane = new THREE.Mesh(
        new THREE.PlaneGeometry(ww, wh),
        warm
          ? new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.20, 0.10) })
          : new THREE.MeshStandardMaterial({ color: 0x080a0c, roughness: 0.4, metalness: 0.15 }),
      );
      uPane.position.set(wx, wy, z0 + 0.032); g.add(uPane);
      const uf = new THREE.Group(); uf.position.set(wx, wy, z0 + 0.04); g.add(uf);
      for (const s2 of [-1, 1]) {
        uf.add(box(0.06, wh + 0.08, 0.09, M.metalDark, s2 * ww / 2, 0, 0));
        uf.add(box(ww + 0.08, 0.06, 0.09, M.metalDark, 0, s2 * wh / 2, 0));
      }
      uf.add(box(ww + 0.18, 0.055, 0.18, M.concreteDark, 0, -wh / 2 - 0.055, 0.045));
      for (let i = -2; i <= 2; i++) uf.add(box(0.016, wh, 0.016, M.metalRust, i * (ww * 0.2), 0, 0.02));
    }

    // ---- services: conduit on east pier (x=1.72, clear of winA), junction boxes, high cables, satellite dish
    g.add(cyl(0.024, 0.024, fh - 0.4, M.metalGalv, 6).translateX(1.72).translateY(baseY + fh / 2 - 0.1).translateZ(z0 + 0.09));
    for (const jy of [5.1, 7.9]) {
      g.add(box(0.16, 0.22, 0.1, M.metalGalv, 1.72, jy, z0 + 0.1));
      g.add(box(0.1, 0.14, 0.02, M.blackMetal, 1.72, jy, z0 + 0.16));
    }
    g.add(cable([-4.0, 6.32, z0 + 0.12], [4.0, 6.38, z0 + 0.12], 0.22, 0.01));
    g.add(cable([-4.0, 7.05, z0 + 0.12], [4.0, 7.00, z0 + 0.12], 0.22, 0.008));
    g.add(cable([1.72, 6.6, z0 + 0.12], [3.4, 8.2, z0 + 0.12], 0.16, 0.007));
    // satellite dish
    const dish = new THREE.Group(); dish.position.set(-3.25, 8.15, z0 + 0.28); g.add(dish);
    const dm = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.35), M.metalGalv);
    dm.rotation.x = Math.PI / 2; dm.rotation.z = -0.35; dish.add(dm);
    dish.add(cyl(0.02, 0.02, 0.5, M.metalRust, 6).translateY(-0.22));

    // ---- laundry: bamboo pole + mixed cloths
    for (const [lx, ly, lw] of [[-0.5, 7.3, 2.0], [2.3, 8.95, 1.5]]) {
      const pole = cyl(0.018, 0.018, lw + 0.3, M.woodRaw, 6);
      pole.rotation.z = Math.PI / 2;
      pole.position.set(lx, ly, z0 + 0.3);
      g.add(pole);
      for (const bxp of [-lw / 2 - 0.12, lw / 2 + 0.12]) g.add(box(0.03, 0.03, 0.3, M.metalRust, lx + bxp, ly, z0 + 0.15));
      const mats = [M.fabricCream, M.fabricBlue, M.fabricCream, M.fabricGreen];
      for (let i = 0; i < 4; i++) {
        const c = hangingCloth(rand(0.3, 0.62), rand(0.45, 0.85), mats[i % mats.length]);
        c.position.set(lx - lw / 2 + 0.18 + i * (lw / 4.2), ly - 0.04, z0 + 0.3);
        c.rotation.y = rand(-0.08, 0.08);
        g.add(c);
      }
    }

    // ---- AC units with drip pipes and stains
    for (const [ax, ay] of [[-2.95, 6.35], [2.5, 7.55]]) {
      const ac2 = acUnit(); ac2.position.set(ax, ay, z0 + 0.34); g.add(ac2);
      g.add(box(0.66, 0.06, 0.5, M.metalRust, ax, ay - 0.34, z0 + 0.3));
      g.add(cyl(0.014, 0.014, 1.5, M.rubber, 6).translateX(ax + 0.3).translateY(ay - 1.1).translateZ(z0 + 0.3));
      const st = sticker('rust_streak', 0.5, 2.4, 0.4);
      st.position.set(ax + 0.3, ay - 1.9, z0 + 0.036); g.add(st);
    }

    // ---- potted plants seated directly atop winA's projecting concrete sill (x=-0.74..1.44, top y=4.4975)
    for (const [px3, pw] of [[-0.35, 0.095], [0.38, 0.085], [1.05, 0.095]]) {
      g.add(cyl(pw, pw * 0.78, pw * 1.4, M.metalRust, 8).translateX(px3).translateY(4.4975 + pw * 0.7).translateZ(z0 + 0.10));
      for (let k = 0; k < 3; k++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(pw * (0.9 + k * 0.15), 9, 7), M.fabricGreen);
        leaf.position.set(px3 + (k - 1) * pw * 0.5, 4.4975 + pw * (1.42 + k * 0.25), z0 + 0.10);
        leaf.scale.y = 0.75; g.add(leaf);
      }
    }

    // ---- patch repairs and water stains
    for (let i = 0; i < 7; i++) {
      const st = sticker('rust_streak', rand(0.2, 0.4), rand(0.9, 2.4), rand(0.22, 0.42));
      st.position.set(rand(-3.7, 3.7), rand(4.6, 10.2), z0 + 0.028); g.add(st);
    }
    for (let i = 0; i < 3; i++) {
      const st = sticker('stain', rand(0.9, 1.8), rand(1.0, 2.2), rand(0.18, 0.3));
      st.position.set(rand(-3.4, 3.4), rand(6.0, 10.4), z0 + 0.026); g.add(st);
    }

    // ---- rain grime: heavy band under the canopy, streaks under every sill
    for (let i = 0; i < 9; i++) {
      const st = sticker('stain', rand(0.4, 1.1), rand(0.25, 0.6), rand(0.35, 0.55));
      st.position.set(rand(-3.8, 3.8), rand(3.62, 4.05), z0 + 0.03); g.add(st);
    }
    for (const [sx, sy, sw, sh] of [[1.5, 4.28, 2.6, 0.35], [-1.75, 4.6, 1.6, 0.3], [2.0, 5.55, 1.1, 1.5]]) {
      const st = sticker('stain', sw, sh, 0.4); st.position.set(sx, sy, z0 + 0.031); g.add(st);
    }

    // ---- wall washers: mounted cleanly to the brick wall with solid downward hoods clear of canopy/neon
    const addWallWasher = (x, y, reach, rOuter, height) => {
      const wg = new THREE.Group();
      wg.name = 'alley-wall-washer';
      wg.position.set(x, y, z0 + 0.025);
      wg.add(box(0.06, 0.08, 0.016, M.metalGalv, 0, 0.01, 0.008));
      const arm = cyl(0.011, 0.011, reach, M.metalGalv, 8);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(0, 0.01, reach / 2);
      wg.add(arm);
      const rInner = rOuter - 0.01;
      // Lathe order: inner ceiling -> inner cone down -> rim lip -> outer cone up -> top cap keeps outward normals.
      const pts = [
        [0, height / 2 - 0.012],
        [0.026, height / 2 - 0.012],
        [rInner, -height / 2],
        [rOuter, -height / 2],
        [rOuter, -height / 2 + 0.006],
        [0.036, height / 2],
        [0, height / 2],
      ].map(([rx, ry]) => new THREE.Vector2(rx, ry));
      const hood = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), M.metalDark);
      hood.position.set(0, -height / 2 + 0.01, reach);
      hood.castShadow = true;
      wg.add(hood);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), M.bulb);
      bulb.position.set(0, -height / 2 - 0.01, reach);
      wg.add(bulb);
      g.add(wg);
    };
    W.addLight('alley', (() => {
      const l = new THREE.PointLight(0xffa868, 7, 7.5, 2);
      l.position.set(0.55, 3.9, z0 + 0.34); return l;
    })(), { keep: true });
    addWallWasher(0.55, 3.96, 0.24, 0.145, 0.085);
    W.addLight('alley', (() => {
      const l = new THREE.PointLight(0xffb070, 4.5, 7, 2);
      l.position.set(-2.2, 6.95, z0 + 0.5); return l;
    })(), { keep: true });
    addWallWasher(-2.2, 7.08, 0.36, 0.13, 0.08);

    // roof lip so the top edge is not a razor line
    g.add(box(bx * 2 + 0.3, 0.28, 0.36, M.concreteDark, 0, topY + 0.04, z0 + 0.02));
  }

  // ---------------------------------------------------------------- facade detail
  // skirting / painted wainscot along both blocks
  for (const [sx, ex] of [[x0 + 0.05, -4.02], [4.02, x1 - 0.05]]) {
    const w = ex - sx, cx0 = (sx + ex) / 2;
    const skirt = box(w, 0.92, 0.09, M.plasterGreen, cx0, 0.46, z0 + 0.055);
    skirt.material = skirt.material.clone(); skirt.material.color.setHex(0x4e5a48);
    g.add(skirt);
    g.add(box(w, 0.05, 0.13, M.concreteDark, cx0, 0.94, z0 + 0.06));
    g.add(box(w, 0.09, 0.14, M.concreteDark, cx0, 0.045, z0 + 0.06));
  }
  // downpipes + brackets
  for (const px of [x0 + 0.35, -4.35, 4.35, x1 - 0.35]) {
    const pipe = cyl(0.055, 0.055, 9.0, M.metalRust, 8);
    pipe.position.set(px, 4.5, z0 + 0.16); g.add(pipe);
    for (let y = 0.9; y < 8.4; y += 2.4) {
      const br = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 4, 8), M.metalDark);
      br.rotation.x = Math.PI / 2; br.position.set(px, y, z0 + 0.16); g.add(br);
    }
    g.add(cyl(0.075, 0.075, 0.12, M.metalRust, 8).translateY(0.06).translateX(px).translateZ(z0 + 0.16));
  }
  // meter boxes, junction boxes and conduit (positioned clear of windows & doorways)
  for (const [mx, my, mw, mh] of [[-7.75, 1.45, 0.38, 0.48], [-4.68, 2.72, 0.3, 0.4], [4.62, 2.72, 0.34, 0.44], [7.8, 1.95, 0.38, 0.5]]) {
    g.add(box(mw, mh, 0.16, M.metalGalv, mx, my, z0 + 0.12));
    g.add(box(mw * 0.7, mh * 0.5, 0.02, M.blackMetal, mx, my, z0 + 0.205));
    const conduitH = Math.max(0.4, my - mh / 2);
    g.add(cyl(0.018, 0.018, conduitH, M.metalGalv, 6).translateX(mx).translateY(conduitH / 2).translateZ(z0 + 0.12));
  }
  // recessed doorways with steps and a dim lamp
  for (const [dx, lit] of [[-6.3, true], [6.5, false]]) {
    const rec = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.15), new THREE.MeshBasicMaterial({ color: lit ? 0x241a10 : 0x0a0a0a }));
    rec.position.set(dx, 1.08, z0 + 0.02); g.add(rec);
    g.add(box(1.16, 0.12, 0.16, M.concreteDark, dx, 2.22, z0 + 0.1));
    for (const s2 of [-1, 1]) g.add(box(0.1, 2.2, 0.16, M.concreteDark, dx + s2 * 0.56, 1.1, z0 + 0.1));
    g.add(box(1.16, 0.15, 0.5, M.concreteDark, dx, 0.075, z0 + 0.28));
    g.add(box(1.02, 2.05, 0.06, M.woodDark, dx, 1.05, z0 + 0.18));
    if (lit) {
      const lamp = bulbLamp({ cord: 0.1, shade: false }); lamp.position.set(dx, 2.35, z0 + 0.3); g.add(lamp);
      W.addLight('alley', (() => { const l = new THREE.PointLight(0xffa252, 5.0, 3.0, 2); l.position.set(dx, 2.15, z0 + 0.45); return l; })(), { keep: true });
    }
  }
  // posters, notices and charts on solid masonry piers & lower wainscot
  for (const [px, py, nm, pw, ph, rot] of [
    [-7.18, 1.5, 'notice', 0.32, 0.44, 0.03], [-5.1, 0.54, 'calendar', 0.3, 0.42, -0.04],
    [4.85, 0.52, 'price_board', 0.34, 0.48, 0.02], [7.32, 1.55, 'notice', 0.34, 0.46, -0.03],
    [-6.3, 2.75, 'meridian', 0.38, 0.5, 0.01], [7.32, 2.32, 'poster_buddha', 0.34, 0.46, 0.04],
  ]) {
    const po = poster(nm, pw, ph, { tint: 0xc8bda6 });
    po.position.set(px, py, z0 + 0.11); po.rotation.z = rot; g.add(po);
  }
  for (let i = 0; i < 6; i++) {
    const sw = rand(0.4, 0.9), sh = rand(0.5, 1.2);
    const st = sticker('stain', sw, sh, rand(0.2, 0.4));
    let sx = rand(x0 + 0.4, x1 - 0.4);
    let sy = rand(0.3, 2.4);
    // two openings on this wall: the shop display window (x -3.55..0.62, y 0.90..2.95) and the
    // doorway (x 0.62..1.62). A decal over either one hangs in mid air ~7 cm in front of the
    // glass, which is what read as a floating smudge across the shopfront.
    const hitWin = (sx + sw / 2 > -3.55 && sx - sw / 2 < 0.62 && sy + sh / 2 > 0.9 && sy - sh / 2 < 2.95);
    const hitDoor = (sx + sw / 2 > 0.62 && sx - sw / 2 < 2.02);
    if (hitWin || hitDoor) {
      sy = rand(0.26, 0.84);                       // drop onto the solid stall riser under the window
      if (sx + sw / 2 > 0.62 && sx - sw / 2 < 2.02) {
        sx = sx < 1.32 ? rand(x0 + 0.4, 0.55 - sw / 2) : rand(2.08 + sw / 2, x1 - 0.4);
      }
    }
    st.position.set(sx, sy, z0 + 0.07);
    st.rotation.z = rand(0, 6); g.add(st);
  }

  // balconies + suspended drying rods + laundry on the left block
  for (const [bx, by, bw] of [[-7.0, 3.6, 1.6], [-5.2, 3.6, 1.4]]) {
    g.add(box(bw, 0.08, 0.75, M.concreteDark, bx, by, z0 + 0.38));
    for (let i = 0; i < 6; i++) g.add(box(0.02, 0.85, 0.02, M.metalRust, bx - bw / 2 + i * bw / 5, by + 0.44, z0 + 0.72));
    g.add(box(bw, 0.03, 0.03, M.metalRust, bx, by + 0.87, z0 + 0.72));
    const rod = cyl(0.012, 0.012, bw - 0.16, M.metalRust, 6);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(bx, by - 0.09, z0 + 0.42);
    g.add(rod);
    for (const sx of [-1, 1]) {
      g.add(box(0.024, 0.08, 0.024, M.metalRust, bx + sx * (bw / 2 - 0.12), by - 0.045, z0 + 0.42));
    }
    for (let i = 0; i < 2; i++) {
      const cx = bx - 0.34 + i * 0.68;
      const cl = hangingCloth(0.32, 0.52, i ? M.fabricCream : M.fabricBlue);
      cl.position.set(cx, by - 0.35, z0 + 0.42);
      cl.rotation.y = (i ? 1 : -1) * 0.06;
      g.add(cl);
      for (const px of [-0.09, 0.09]) {
        g.add(box(0.016, 0.028, 0.026, M.metalDark, cx + px, by - 0.09, z0 + 0.42));
      }
    }
  }

  // ---------------------------------------------------------------- opposite building
  const opp = new THREE.Mesh(planeGeo(x1 - x0, 10), M.corrugated);
  opp.position.set(0, 7, z1); opp.rotation.y = Math.PI; opp.receiveShadow = true; g.add(opp);
  const oppBase = new THREE.Mesh(planeGeo(x1 - x0, 2.0), M.concreteWet);
  oppBase.position.set(0, 1.0, z1 - 0.01); oppBase.rotation.y = Math.PI; oppBase.receiveShadow = true; g.add(oppBase);
  W.colliders.push({ minX: x0, maxX: x1, minZ: z1 - 0.1, maxZ: z1 + 0.4, minY: 0, maxY: 12, enabled: true });

  // lit windows on the opposite side (warm + TV blue)
  const lit = [
    [-6.6, 2.3, z1 - 0.06, 1.2, 1.6, 0xffb060, 1.5], [-3.4, 5.6, z1 - 0.06, 1.2, 1.6, 0xffc080, 0.8],
    [-0.2, 2.3, z1 - 0.06, 1.2, 1.6, 0x7f8f96, 0.42], [2.8, 5.6, z1 - 0.06, 1.2, 1.6, 0xffa050, 1.1],
    [5.6, 2.3, z1 - 0.06, 1.2, 1.6, 0xffb070, 0.5], [7.0, 5.6, z1 - 0.06, 1.0, 1.5, 0x9a9a90, 0.5],
  ];
  for (const [wx, wy, wz, ww, wh, col, inten] of lit) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ color: col }));
    pane.position.set(wx, wy, wz); pane.rotation.y = Math.PI;
    pane.material.color.multiplyScalar(inten * 0.75); g.add(pane);
    // window frame bars in front
    const fr = new THREE.Group(); fr.position.set(wx, wy, wz + 0.03); fr.rotation.y = Math.PI; g.add(fr);
    for (const s of [-1, 1]) fr.add(box(0.04, wh, 0.03, M.metalDark, s * ww / 2, 0, 0));
    for (const s of [-1, 1]) fr.add(box(ww, 0.04, 0.03, M.metalDark, 0, s * wh / 2, 0));
    fr.add(box(0.03, wh, 0.02, M.metalDark, 0, 0, 0));
    fr.add(box(ww + 0.16, 0.07, 0.16, M.concreteDark, 0, -wh / 2 - 0.06, -0.02));
    // curtain silhouette
    if (Math.random() < 0.6) {
      const cur = new THREE.Mesh(new THREE.PlaneGeometry(ww * 0.32, wh), new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 1 }));
      cur.position.set(wx - ww * 0.28, wy, wz - 0.04); cur.rotation.y = Math.PI; g.add(cur);
    }
  }
  // distant window at the end of the alley (depth cue)
  const farGlow = new THREE.PointLight(0xff9a50, 6, 14, 2);
  farGlow.position.set(-7.4, 3.2, 12.2); g.add(farGlow);
  const farPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.8, 0.4) }));
  farPlane.position.set(-7.4, 3.2, 13.96); farPlane.rotation.y = Math.PI; g.add(farPlane);

  // ---------------------------------------------------------------- clutter narrows the lane
  // dumpster
  const dump = new THREE.Group(); dump.position.set(-6.9, 0, 12.55); g.add(dump);
  dump.add(box(1.7, 0.95, 1.05, M.plasticGreen, 0, 0.55, 0));
  const lid = box(1.76, 0.06, 1.1, M.metalDark, 0, 1.05, -0.02); lid.rotation.x = -0.06; dump.add(lid);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 10), M.rubber);
    w.rotation.z = Math.PI / 2; w.position.set(sx * 0.7, 0.09, sz * 0.4); dump.add(w);
  }
  dump.add(box(0.06, 0.35, 0.5, M.metalRust, 0.86, 0.8, 0));
  W.colliders.push({ minX: -7.8, maxX: -6.0, minZ: 12.0, maxZ: 13.1, minY: 0, maxY: 1.1, enabled: true });
  // pallets + deterministically stacked crates on the other side
  const pallet = box(1.1, 0.12, 0.9, M.cratePine, 6.2, 0.06, 12.6); g.add(pallet);
  const eastCrates = [
    [6.35, 0, 11.35, 0.54, 0.34, 0.42, 0.08],
    [6.37, 0.34, 11.36, 0.48, 0.3, 0.38, -0.09],
    [5.96, 0.12, 12.56, 0.48, 0.32, 0.4, 0.14],
    [6.48, 0.12, 12.62, 0.44, 0.28, 0.36, -0.11],
  ];
  for (const [cx0, cy0, cz0, cw, ch, cd, ry] of eastCrates) {
    const c = crate(cw, ch, cd);
    c.position.set(cx0, cy0, cz0);
    c.rotation.y = ry;
    g.add(c);
  }
  W.colliders.push({ minX: 5.6, maxX: 7.1, minZ: 11.0, maxZ: 13.0, minY: 0, maxY: 0.9, enabled: true });
  // cardboard stack and a grounded wooden chair
  for (let i = 0; i < 5; i++) {
    const b = cardboardBox(rand(0.4, 0.6), rand(0.3, 0.42), rand(0.35, 0.5));
    b.position.set(-3.65 + (i % 2) * 0.12, Math.floor(i / 2) * 0.38, 6.55 + (i % 3) * 0.12);
    b.rotation.y = rand(-0.3, 0.3); g.add(b);
  }
  const chair = woodenChair(); chair.position.set(4.55, 0, 12.2); chair.rotation.y = 1.2; g.add(chair);
  // gas cylinders and buckets
  for (const [gx, gz] of [[-4.4, 13.2], [-4.0, 13.35], [3.9, 13.15]]) {
    const gas = new THREE.Group(); gas.position.set(gx, 0, gz); g.add(gas);
    gas.add(cyl(0.17, 0.17, 0.55, M.metalRust, 14).translateY(0.275));
    gas.add(cyl(0.08, 0.08, 0.08, M.metalDark, 10).translateY(0.58));
  }
  const bkt3 = bucket(0.17, 0.3, M.plasticBlue); bkt3.position.set(-5.2, 0, 6.6); g.add(bkt3);
  const mo2 = mop(); mo2.position.set(5.1, 0, 6.5); mo2.rotation.z = 0.3; g.add(mo2);

  // ---------------------------------------------------------------- overhead structures
  // corrugated canopy over the right side of the lane
  const canopy = new THREE.Group(); g.add(canopy);
  canopy.add(box(3.0, 0.07, 2.2, M.corrugatedRust, 5.9, 3.15, 8.0));
  canopy.add(box(3.06, 0.06, 0.14, M.metalRust, 5.9, 3.18, 6.95));
  // the deck used to hang off two short rods that connected to nothing: three struts
  // run from the building wall down to the outer edge, plus a wall plate
  // no spare point light in the alley (all rooms sit at the 14 cap), so the struts get a
  // material that stays readable in the canopy's shadow instead of going pure black
  const steelDim = new THREE.MeshStandardMaterial({
    color: 0x7c7c72, metalness: 0.5, roughness: 0.55, emissive: 0x121211, emissiveIntensity: 0.7,
  });
  for (const zz of [6.98, 8.0, 9.02]) {
    canopy.add(strut(7.36, 2.56, zz, 4.54, 3.11, zz, 0.038, steelDim));
  }
  canopy.add(box(0.06, 0.12, 2.2, steelDim, 7.33, 2.56, 8.0));
  canopy.add(box(0.1, 0.55, 2.2, M.metalRust, 4.42, 3.4, 8.0));
  // junk on top of the canopy
  for (let i = 0; i < 3; i++) {
    const c = crate(rand(0.35, 0.5), rand(0.22, 0.32), rand(0.3, 0.4));
    c.position.set(4.9 + i * 0.7, 3.19, 7.4 + (i % 2) * 0.9); c.rotation.y = i; canopy.add(c);
  }

  // ---------------------------------------------------------------- closed ends
  // both ends are building walls with locked metal gates; the yard is a dead end
  for (const s of [-1, 1]) {
    const wx = s > 0 ? x1 : x0;
    const ry = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    const mat = M.concreteWet;
    const cap = new THREE.Mesh(planeGeo(z1 - z0, 12), mat);
    cap.rotation.y = ry; cap.position.set(wx, 6, (z0 + z1) / 2); cap.receiveShadow = true; g.add(cap);
    // dark recess behind a gate
    const recess = new THREE.Mesh(planeGeo(2.6, 2.9), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    recess.rotation.y = ry; recess.position.set(wx - s * 0.02, 1.45, 6.9); g.add(recess);
    // gate: frame + vertical bars + diagonal brace
    const gate = new THREE.Group(); gate.position.set(wx - s * 0.06, 0, 6.9); gate.rotation.y = ry; g.add(gate);
    for (const gx of [-1.25, 1.25]) gate.add(box(0.09, 2.9, 0.09, M.metalRust, gx, 1.45, 0));
    for (const gy of [0.06, 2.85]) gate.add(box(2.6, 0.09, 0.09, M.metalRust, 0, gy, 0));
    for (let i = 0; i < 9; i++) gate.add(box(0.035, 2.8, 0.035, M.metalRust, -1.08 + i * 0.27, 1.45, 0.01));
    const brace = box(3.4, 0.05, 0.04, M.metalRust, 0, 1.45, 0.02); brace.rotation.z = 0.72; gate.add(brace);
    // lock + chain
    gate.add(box(0.12, 0.16, 0.08, M.metalDark, 0.1, 1.25, 0.06));
    // lintel + number plate + lamp
    gate.add(box(2.9, 0.22, 0.2, M.concrete, 0, 3.0, 0));
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), new THREE.MeshBasicMaterial({ color: 0x9aa0a0 }));
    plate.position.set(0, 3.0, 0.11); gate.add(plate);
    const lampM = bulbLamp({ cord: 0.16, shade: false });
    lampM.position.set(wx - s * 0.42, 3.25, 6.9); g.add(lampM);
    W.addLight('alley', (() => {
      const l = new THREE.PointLight(0xffb070, 3.0, 4.2, 2);
      l.position.set(wx - s * 0.55, 3.05, 6.9); return l;
    })());
    // brick surround / pilasters
    for (const zz of [5.35, 8.45]) {
      g.add(box(0.35, 3.4, 0.35, M.concrete, wx - s * 0.18, 1.7, zz));
    }
    g.add(box(0.35, 0.3, 7.2, M.concrete, wx - s * 0.18, 3.5, 6.9));
    // barred windows on the end wall
    for (const [wy, wz, ww, wh] of [[3.5, 8.5, 1.1, 1.35], [6.3, 10.6, 1.0, 1.25], [3.4, 11.9, 1.0, 1.3]]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh),
        new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.35, metalness: 0.2 }));
      pane.rotation.y = ry; pane.position.set(wx - s * 0.03, wy, wz); g.add(pane);
      const fr = new THREE.Group(); fr.position.set(wx - s * 0.06, wy, wz); fr.rotation.y = ry; g.add(fr);
      for (const s2 of [-1, 1]) fr.add(box(0.05, wh + 0.08, 0.05, M.metalRust, s2 * ww / 2, 0, 0));
      for (const s2 of [-1, 1]) fr.add(box(ww + 0.08, 0.05, 0.05, M.metalRust, 0, s2 * wh / 2, 0));
      for (let i = 0; i < 3; i++) fr.add(box(0.02, wh, 0.02, M.metalDark, -ww / 3 + i * ww / 3, 0, 0.02));
    }
    // faded painted advert
    const adv = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshStandardMaterial({ color: 0x6a2a20, roughness: 1 }));
    adv.rotation.y = ry; adv.position.set(wx - s * 0.05, 2.1, 10.4);
    adv.material.transparent = true; adv.material.opacity = 0.55; g.add(adv);
    const advT = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.42), new THREE.MeshBasicMaterial({ map: T.art.shop_sign, transparent: true, opacity: 0.35 }));
    advT.rotation.y = ry; advT.position.set(wx - s * 0.07, 2.2, 10.4); g.add(advT);
    // AC + pipe on the end wall
    const ac = acUnit(); ac.position.set(wx - s * 0.35, 5.4, 12.6); ac.rotation.y = ry; g.add(ac);
    g.add(cyl(0.05, 0.05, 9.0, M.metalRust, 8).translateX(wx - s * 0.18).translateY(4.5).translateZ(12.95));

    // stacked crates and a bin by the gate
    for (let i = 0; i < 3; i++) {
      const c = crate(0.5, 0.34, 0.42); c.position.set(wx - s * 0.45, i * 0.34, 8.2);
      c.rotation.y = 0.12 * i; g.add(c);
    }
    const bin = trashBag(); bin.position.set(wx - s * 0.55, 0, 5.7); g.add(bin);
    W.colliders.push({ minX: Math.min(wx, wx - s * 0.5), maxX: Math.max(wx, wx - s * 0.5), minZ: z0, maxZ: z1, minY: 0, maxY: 12, enabled: true });
  }
  // alley ceiling / sky glow plane high above (rain stops visually)
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 8), new THREE.MeshBasicMaterial({ color: 0x0a0d12 }));
  sky.rotation.x = Math.PI / 2; sky.position.set(0, 11.8, 10); g.add(sky);

  // ---------------------------------------------------------------- shop facade extras (awning, meter box)

  // ---------------------------------------------------------------- street props
  const bike = bicycle(); bike.position.set(-6.1, 0, 6.45); bike.rotation.y = 0.08; bike.rotation.z = -0.06; g.add(bike);
  const bike2 = bicycle(); bike2.position.set(7.9, 0, 6.5); bike2.rotation.y = -0.1; bike2.rotation.z = 0.05; g.add(bike2);

  for (let i = 0; i < 4; i++) {
    const t = trashBag(); t.position.set(5.2 + i * 0.45, 0, 6.5 + (i % 2) * 0.2); t.rotation.y = rand(0, 6); g.add(t);
  }
  const cr1 = crate(0.62, 0.42, 0.5); cr1.position.set(-3.2, 0, 6.55); cr1.rotation.y = 0.2; g.add(cr1);
  const cr2 = crate(0.55, 0.36, 0.45); cr2.position.set(-3.15, 0.42, 6.55); cr2.rotation.y = -0.1; g.add(cr2);
  const cb = cardboardBox(0.5, 0.4, 0.42); cb.position.set(4.4, 0, 6.6); cb.rotation.y = -0.2; g.add(cb);
  const cb2 = cardboardBox(0.45, 0.35, 0.4); cb2.position.set(4.45, 0.4, 6.62); cb2.rotation.y = 0.1; g.add(cb2);
  const bkt = bucket(0.18, 0.32, M.plasticBlue); bkt.position.set(-2.2, 0, 7.0); g.add(bkt);
  const bkt2 = bucket(0.17, 0.3, M.plasticRed); bkt2.position.set(2.9, 0, 6.6); g.add(bkt2);
  const mo = mop(); mo.position.set(3.1, 0, 6.45); mo.rotation.z = 0.35; mo.rotation.y = 0.4; g.add(mo);
  const news = newspapers(6); news.position.set(-4.2, 0.01, 8.2); news.rotation.y = 0.3; g.add(news);
  // gas cylinder
  const gas = new THREE.Group(); gas.position.set(2.45, 0, 6.6); g.add(gas);
  gas.add(cyl(0.17, 0.17, 0.55, M.metalRust, 14).translateY(0.275));
  gas.add(cyl(0.08, 0.08, 0.08, M.metalDark, 10).translateY(0.58));
  gas.add(new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 5, 12), M.metalDark).translateY(0.62));
  // ladder
  const lad = new THREE.Group(); lad.position.set(7.55, 0, 6.6); lad.rotation.z = 0.12; g.add(lad);
  for (const s of [-1, 1]) lad.add(box(0.04, 2.2, 0.05, M.cratePine, s * 0.22, 1.1, 0));
  for (let i = 0; i < 6; i++) lad.add(box(0.48, 0.03, 0.04, M.cratePine, 0, 0.3 + i * 0.33, 0));
  // potted plant
  const pot = new THREE.Group(); pot.position.set(-7.55, 0, 6.7); g.add(pot);
  pot.add(cyl(0.12, 0.09, 0.22, M.ceramicGreen, 12).translateY(0.11));
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.3), M.fabricGreen);
    leaf.position.y = 0.36 + i * 0.02; leaf.rotation.y = i * 1.3; leaf.rotation.z = 0.4 - i * 0.15; pot.add(leaf);
  }

  // ---------------------------------------------------------------- overhead wires
  for (let i = 0; i < 7; i++) {
    const zz = 6.8 + i * 1.0;
    const xx = rand(-12, 12);
    g.add(cable([xx - rand(4, 8), 6.4 + rand(0, 2.2), zz], [xx + rand(4, 8), 6.2 + rand(0, 2.4), zz + rand(-1, 1)], rand(0.3, 1.0), rand(0.006, 0.012)));
  }
  // drooping cable bundle down the shop wall
  for (let i = 0; i < 3; i++) {
    g.add(cable([-3.9 + i * 0.12, 4.2, 6.08], [-3.6 + i * 0.15, 2.1, 6.12], 0.15, 0.007));
  }

  // hanging sign for a neighbouring shop, bracketed to the north wall below the left balcony
  const sign2 = new THREE.Group(); sign2.name = 'alley-neighbour-sign'; sign2.position.set(-7.5, 2.35, 6.24); g.add(sign2);
  sign2.add(box(0.14, 0.9, 0.04, M.woodBlack, 0, 0, 0));
  for (const sy of [-0.3, 0.3]) {
    sign2.add(box(0.035, 0.035, 0.28, M.metalRust, 0, sy, -0.14));
  }


  // ---------------------------------------------------------------- lighting
  const neon = W.addLight('alley', (() => {
    const l = new THREE.PointLight(0xff3a22, 14, 8, 2);
    l.position.set(3.05, 4.2, 6.9);
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.002;
    return l;
  })());
  W.flicker(neon, { min: 0.55, max: 1.25, speed: 2.6, pattern: 'neon' });

  const doorLight = W.addLight('alley', (() => {
    const l = new THREE.PointLight(0xbad8c4, 6.5, 6, 2);
    l.position.set(1.2, 2.35, 6.5); return l;
  })());
  W.flicker(doorLight, { min: 0.2, max: 1, speed: 1.1, pattern: 'tube' });

  // volumetric shafts
  W.volumetric({ x: -6.2, y: 3.3, z: 6.5, w: 0.5, h: 0.4, len: 2.6, color: 0xff4a30, intensity: 0.16, dir: new THREE.Vector3(0, -1, 0.1).normalize() });
  W.volumetric({ x: 1.2, y: 2.4, z: 6.35, w: 1.1, h: 2.0, len: 2.6, color: 0xbcd8c8, intensity: 0.4, dir: new THREE.Vector3(0, -1, 0.25).normalize() });

  // left-wall cage lamp mounted on pier clear above window lintels and below hanging laundry
  const wallLamp = new THREE.Group(); wallLamp.position.set(-5.4, 2.72, z0 + 0.12); g.add(wallLamp);
  wallLamp.add(box(0.06, 0.06, 0.5, M.metalRust, 0, 0, 0.22));
  const shade2 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.16, 14, 1, true), M.metalRust);
  shade2.rotation.x = Math.PI; shade2.position.set(0, -0.04, 0.42); wallLamp.add(shade2);
  const lb2 = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), M.bulb);
  lb2.position.set(0, -0.1, 0.42); wallLamp.add(lb2);
  W.addLight('alley', (() => {
    const l = new THREE.PointLight(0xffb070, 6.5, 7.5, 2);
    l.position.set(-5.4, 2.48, z0 + 0.55); return l;
  })());
  // cold spill from the opposite building, gives the yard a second colour
  W.addLight('alley', (() => {
    const l = new THREE.PointLight(0x5e829c, 3.2, 9, 2);
    l.position.set(0.5, 4.6, 13.2); return l;
  })());

  // ambient street fill
  W.addLight('alley', (() => {
    const l = new THREE.PointLight(0x0e1d24, 1.2, 16, 2);
    l.position.set(0, 8, 10); return l;
  })());

  // rain emitter handled by fx (world.rain)
  W.rainZone = { x0, x1, z0, z1, top: 12 };

  W.room('alley', { x0, x1, z0, z1, y0: 0 });
  W.onEnter('alley', () => W.audio?.setAmbience('alley'));
  W.onEnter('alley', () => W.hud.room('深水埗 · 後巷'));

  return { floor };
}
