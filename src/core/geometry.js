import * as THREE from 'three';

/** Bevel a small number of close-up box props without changing their outer dimensions. */
export function beveledBox(width, height, depth, material, { bevel = 0.012, bevelSegments = 2 } = {}) {
  const b = Math.min(Math.max(0, bevel), width * 0.2, height * 0.2, depth * 0.24);
  if (width <= 0 || height <= 0 || depth <= 0) throw new RangeError('beveledBox dimensions must be positive');
  if (b < 1e-5) {
    const flat = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    flat.castShadow = true; flat.receiveShadow = true;
    return flat;
  }

  const shapeWidth = width - 2 * b, shapeHeight = height - 2 * b;
  const r = Math.min(b * 0.45, shapeWidth * 0.2, shapeHeight * 0.2);
  const x = -shapeWidth / 2, y = -shapeHeight / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + shapeWidth - r, y); shape.quadraticCurveTo(x + shapeWidth, y, x + shapeWidth, y + r);
  shape.lineTo(x + shapeWidth, y + shapeHeight - r); shape.quadraticCurveTo(x + shapeWidth, y + shapeHeight, x + shapeWidth - r, y + shapeHeight);
  shape.lineTo(x + r, y + shapeHeight); shape.quadraticCurveTo(x, y + shapeHeight, x, y + shapeHeight - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);

  const extrusionDepth = depth - 2 * b;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: extrusionDepth, bevelEnabled: true, bevelSize: b, bevelThickness: b,
    bevelSegments: Math.max(1, Math.floor(bevelSegments)), steps: 1, curveSegments: 3,
  });
  geometry.translate(0, 0, -extrusionDepth / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
