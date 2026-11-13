import { PARK_BOUNDS } from './expansion-rules.js';
const {minX,maxX,minZ,maxZ}=PARK_BOUNDS;
const clampX=value=>Math.max(minX,Math.min(maxX,value));
const clampZ=value=>Math.max(minZ,Math.min(maxZ,value));
const blocked = (x, z, radius, colliders) => colliders.some(c =>
  x > c.minX - radius && x < c.maxX + radius &&
  z > c.minZ - radius && z < c.maxZ + radius);

// Matches walking's square-expanded AABBs and changes only the foot point's X/Z.
export function resolveAvatarSpace(position, radius, colliders) {
  if (!Number.isFinite(radius) || radius <= 0) throw new RangeError('Avatar radius must be positive and finite');
  if (!Number.isFinite(position.x) || !Number.isFinite(position.z)) throw new TypeError('Avatar position must be finite');
  const feetY=Number.isFinite(position.y)?position.y:0;
  colliders=colliders.filter(c=>feetY<(c.maxY??9)&&feetY+Math.max(1.8,radius/.35*1.8)>(c.minY??0));
  position.x = clampX(position.x);
  position.z = clampZ(position.z);
  const originX = position.x, originZ = position.z;
  for (let pass = 0; pass < 24; pass++) {
    let distance = Infinity, nextX = position.x, nextZ = position.z;
    for (const c of colliders) {
      const left = c.minX - radius, right = c.maxX + radius;
      const bottom = c.minZ - radius, top = c.maxZ + radius;
      if (position.x <= left || position.x >= right || position.z <= bottom || position.z >= top) continue;
      for (const x of [left, right]) if (x >= minX && x <= maxX && Math.abs(x - position.x) < distance) {
        distance = Math.abs(x - position.x); nextX = x; nextZ = position.z;
      }
      for (const z of [bottom, top]) if (z >= minZ && z <= maxZ && Math.abs(z - position.z) < distance) {
        distance = Math.abs(z - position.z); nextX = position.x; nextZ = z;
      }
    }
    if (!Number.isFinite(distance)) break;
    position.x = nextX; position.z = nextZ;
  }
  if (!blocked(position.x, position.z, radius, colliders)) return position;

  // Overlapping walls can alternate pushes. Their edge intersections contain
  // the closest available exit; this bounded fallback runs only when trapped.
  const xs = [originX,minX,maxX], zs = [originZ,minZ,maxZ];
  for (const c of colliders) {
    xs.push(clampX(c.minX - radius), clampX(c.maxX + radius));
    zs.push(clampZ(c.minZ - radius), clampZ(c.maxZ + radius));
  }
  let nearest = Infinity;
  for (const x of xs) for (const z of zs) {
    const distance = (x - originX) ** 2 + (z - originZ) ** 2;
    if (distance < nearest && !blocked(x, z, radius, colliders)) {
      nearest = distance; position.x = x; position.z = z;
    }
  }
  return position;
}
