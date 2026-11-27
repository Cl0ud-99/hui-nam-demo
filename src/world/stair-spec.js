// Shared dimensions for the rendered stairs, collision shell and smooth walking surfaces.
const room = { x0: -1.8, x1: 1.8, z0: -6.6, z1: -1.0, h: 6.6 };
const bottom = 0, top = 3.6, run = 0.25, count = 12;
const flightHeight = (top - bottom) / 2, flightLength = run * count;
const rise = flightHeight / count;
const sideBounds = { x0: room.x0 + 0.05, x1: room.x1 - 0.05 };

function flight({ id, startZ, bottomY, dir, sideBounds, thin = false }) {
  return {
    id, dir, thin, sideBounds, bottom: { y: bottomY, z: startZ },
    top: { y: bottomY + flightHeight, z: startZ + dir * flightLength },
  };
}
const lower = flight({
  id: 'lower', startZ: -1.9, bottomY: bottom, dir: -1,
  sideBounds: { x0: room.x0 + 0.12, x1: -0.14 },
});
const upper = flight({
  id: 'upper', startZ: -4.9, bottomY: lower.top.y, dir: 1, thin: true,
  sideBounds: { x0: 0.14, x1: room.x1 - 0.08 },
});
// Preserve ramp approach margins while keeping west lower and east upper flights disjoint.
lower.support = {
  x0: sideBounds.x0, x1: lower.sideBounds.x1,
  z0: lower.top.z - 0.05, z1: lower.bottom.z + 0.05,
  startZ: lower.bottom.z + 0.05, endZ: lower.top.z + 0.05,
};
upper.support = {
  x0: upper.sideBounds.x0, x1: sideBounds.x1,
  z0: upper.bottom.z - 0.05, z1: upper.top.z,
  startZ: upper.bottom.z - 0.05, endZ: upper.top.z,
};
const landing = {
  x0: room.x0, x1: room.x1, z0: room.z0, z1: lower.top.z,
  y: lower.top.y, thickness: 0.24,
  support: { ...sideBounds, z0: room.z0 + 0.05, z1: lower.support.endZ },
};
const topLanding = {
  x0: 0.1, x1: room.x1, z0: upper.top.z - 0.05, z1: room.z1,
  y: top, thickness: 0.2,
  support: { x0: 0.1, x1: sideBounds.x1, z0: upper.top.z - 0.15, z1: room.z1 + 0.05 },
};
const well = {
  x: upper.sideBounds.x0 - 0.02,
  z0: upper.top.z, z1: topLanding.z1,
  minX: upper.sideBounds.x0 - 0.08, maxX: upper.sideBounds.x0 + 0.04,
  minZ: topLanding.z0 - 0.02, maxZ: topLanding.support.z1, minY: top, maxY: room.h,
};
const colliders = [
  { minX: room.x0, maxX: room.x1, minZ: room.z0 - 0.2, maxZ: room.z0 + 0.05, minY: bottom, maxY: room.h },
  { minX: room.x0, maxX: -1.44, minZ: room.z1 - 0.05, maxZ: room.z1 + 0.2, minY: bottom, maxY: top },
  { minX: -0.36, maxX: room.x1, minZ: room.z1 - 0.05, maxZ: room.z1 + 0.2, minY: bottom, maxY: top },
  { minX: room.x0, maxX: 0.44, minZ: room.z1 - 0.05, maxZ: room.z1 + 0.2, minY: 2.3, maxY: room.h },
  { minX: 0.44, maxX: 1.60, minZ: room.z1 - 0.05, maxZ: room.z1 + 0.2, minY: 2.3, maxY: top },
  { minX: 1.60, maxX: room.x1, minZ: room.z1 - 0.05, maxZ: room.z1 + 0.2, minY: 2.3, maxY: room.h },
  { minX: room.x0 - 0.1, maxX: room.x0 + 0.08, minZ: room.z0 - 0.1, maxZ: room.z1 + 0.1, minY: bottom, maxY: room.h },
  { minX: room.x1 - 0.08, maxX: room.x1 + 0.1, minZ: room.z0 - 0.1, maxZ: room.z1 + 0.1, minY: bottom, maxY: room.h },
  { minX: well.minX, maxX: well.maxX, minZ: well.minZ, maxZ: well.maxZ, minY: well.minY, maxY: well.maxY },
  { minX: well.minX, maxX: well.maxX, minZ: upper.bottom.z, maxZ: topLanding.z0, minY: landing.y + 0.05, maxY: 5.0 },
  { minX: lower.sideBounds.x1 - 0.04, maxX: lower.sideBounds.x1 + 0.08, minZ: lower.top.z + 0.05, maxZ: lower.bottom.z, minY: bottom, maxY: 2.75 },
  { minX: 0.12, maxX: room.x1, minZ: room.z0, maxZ: -3.45, minY: bottom, maxY: landing.y - 0.02 },
  { minX: 1.48, maxX: room.x1, minZ: -2.3, maxZ: -1.5, minY: bottom, maxY: 2.4 }, // mailbox bank
  { minX: -1.62, maxX: -1.08, minZ: room.z0, maxZ: -6.05, minY: landing.y, maxY: landing.y + 1.1 }, // shrine
];

function freezeSpec(value) {
  for (const child of Object.values(value)) {
    if (child && typeof child === 'object') freezeSpec(child);
  }
  return Object.freeze(value);
}

export const StairSpec = freezeSpec({
  room, rise, run, count, bottom, top, sideBounds,
  flights: [lower, upper], landing, topLanding, well, colliders,
});
