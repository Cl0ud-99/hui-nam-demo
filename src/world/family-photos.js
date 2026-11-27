import { M } from '../core/materials.js';
import { pictureFrame } from '../core/props.js';
import { T } from '../core/textures.js';

// Coordinates are pixels with a top-left origin in src/art/family-album.svg.
const ALBUM_SIZE = [1056, 720];
const wedding = [18, 18, 264, 328];
const landing = [304, 18, 388, 292];
const reunion = [18, 374, 500, 318];
const quietReunion = [538, 374, 500, 318];

function usePrint(mesh, region) {
  const [x, y, w, h] = region;
  const [aw, ah] = ALBUM_SIZE;
  const u0 = (x + 0.5) / aw, u1 = (x + w - 0.5) / aw;
  const v0 = 1 - (y + h - 0.5) / ah, v1 = 1 - (y + 0.5) / ah;
  // The four vertices of pictureFrame's single-quad plane (top row, then bottom row).
  const uv = mesh.geometry.getAttribute('uv');
  uv.setXY(0, u0, v1); uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
}

export function hangFamilyPhotos(parent, floorY) {
  const photos = [
    { name: 'chen-wedding-1961', region: wedding, width: 0.232, y: 1.42, z: 2.20, tilt: -0.045, material: M.framePaint },
    { name: 'chen-landing-1974', region: landing, width: 0.31, y: 1.138, z: 1.49, tilt: 0.052, material: M.woodDark },
    { name: 'chen-reunion-1986', region: reunion, width: 0.49, y: 1.505, z: 1.745, tilt: -0.018, material: M.shrineDark },
  ];
  let familyPhoto;
  for (const { name, region, width, y, z, tilt, material } of photos) {
    const frame = pictureFrame(T.art.family_album, width, width * region[3] / region[2], material);
    frame.name = name;
    frame.position.set(-3.95, floorY + y, z);
    frame.rotation.set(0, Math.PI / 2, tilt);
    parent.add(frame);
    const print = frame.getObjectByName('photo-print');
    print.material.emissiveIntensity = 0.06;
    usePrint(print, region);
    if (region === reunion) {
      print.userData.dynamic = true;
      familyPhoto = print;
    }
  }

  let altered = false;
  const setFamilyPhotoChanged = (changed) => {
    if (changed === altered) return;
    altered = changed;
    // Both versions are in the already uploaded atlas: same mesh, material, light and framing.
    usePrint(familyPhoto, altered ? quietReunion : reunion);
  };
  return { familyPhoto, setFamilyPhotoChanged };
}
