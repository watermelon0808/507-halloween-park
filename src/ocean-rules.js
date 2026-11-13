export const OCEAN = Object.freeze({ x: 530, z: -10, radiusX: 230, radiusZ: 190, surface: -0.15, bottom: -58 });
export const OCEAN_CITY = Object.freeze({ x: 530, z: -10, radius: 72, floor: -42, height: 30 });
export const OCEAN_GATE = Object.freeze({ x: 458, z: -10, halfWidth: 5, minY: -42, maxY: -33 });
export const OCEAN_SITES = Object.freeze({
  harbor: { name: '王国观光潜艇', x: 292, y: 0, z: 42 },
  dock: { name: '海港码头', x: 320, y: 0.29, z: 42 },
  diving: { name: '海港潜水入口', x: 312, y: 0.29, z: 50 },
  diveSpawn: { x: 324, y: -2.2, z: 50 },
  diveExit: { x: 308, y: 0, z: 50 },
  gateWet: { x: 449, y: -40, z: -10 },
  gateDry: { x: 468, y: -42, z: -10 },
  returnDock: { name: '海底王国返程码头', x: 481, y: -42, z: -4 },
});

export function isInOcean(x, z, margin = 0) {
  const rx = OCEAN.radiusX + margin, rz = OCEAN.radiusZ + margin;
  return rx > 0 && rz > 0 && ((x - OCEAN.x) / rx) ** 2 + ((z - OCEAN.z) / rz) ** 2 <= 1;
}

export function isOnOceanDock(x, z) {
  return (x >= 290 && x <= 322 && z >= 39 && z <= 45)
    || (x >= 309 && x <= 315 && z >= 42 && z <= 52);
}

export function isOceanSurfaceWater(x, z) {
  return isInOcean(x, z) && !isOnOceanDock(x, z);
}

export function getOceanFloor() {
  return OCEAN.bottom;
}

function inDryGate(point) {
  return point.x >= OCEAN_GATE.x && point.x <= OCEAN_SITES.gateDry.x
    && Math.abs(point.z - OCEAN_GATE.z) <= OCEAN_GATE.halfWidth
    && point.y >= OCEAN_GATE.minY && point.y <= OCEAN_GATE.maxY;
}

export function isInOceanCityAir(point) {
  if (!point || !['x', 'y', 'z'].every(axis => Number.isFinite(point[axis]))) return false;
  if (inDryGate(point)) return true;
  const horizontal = ((point.x - OCEAN_CITY.x) ** 2 + (point.z - OCEAN_CITY.z) ** 2) / OCEAN_CITY.radius ** 2;
  const vertical = (point.y - OCEAN_CITY.floor) / OCEAN_CITY.height;
  return vertical >= 0 && horizontal + vertical ** 2 <= 1 + 1e-10;
}

function throughGate(current, next) {
  const crossesPlane = (current.x < OCEAN_GATE.x && next.x >= OCEAN_GATE.x)
    || (current.x >= OCEAN_GATE.x && next.x < OCEAN_GATE.x);
  if (!crossesPlane) return false;
  const delta = next.x - current.x;
  if (Math.abs(delta) < 1e-10) return false;
  const t = (OCEAN_GATE.x - current.x) / delta;
  if (t < 0 || t > 1) return false;
  const z = current.z + (next.z - current.z) * t, y = current.y + (next.y - current.y) * t;
  return Math.abs(z - OCEAN_GATE.z) <= OCEAN_GATE.halfWidth && y >= OCEAN_GATE.minY && y <= OCEAN_GATE.maxY;
}

function intersectsDome(current, next) {
  const a = [(current.x - OCEAN_CITY.x) / OCEAN_CITY.radius, (current.y - OCEAN_CITY.floor) / OCEAN_CITY.height, (current.z - OCEAN_CITY.z) / OCEAN_CITY.radius];
  const d = [(next.x - current.x) / OCEAN_CITY.radius, (next.y - current.y) / OCEAN_CITY.height, (next.z - current.z) / OCEAN_CITY.radius];
  const aa = d.reduce((sum, value) => sum + value * value, 0);
  if (aa < 1e-16) return false;
  const bb = 2 * a.reduce((sum, value, index) => sum + value * d[index], 0);
  const cc = a.reduce((sum, value) => sum + value * value, 0) - 1;
  const discriminant = bb * bb - 4 * aa * cc;
  if (discriminant < 0) return false;
  const root = Math.sqrt(discriminant);
  let entry = Math.max(0, (-bb - root) / (2 * aa)), exit = Math.min(1, (-bb + root) / (2 * aa));
  if (Math.abs(next.y - current.y) < 1e-10) return current.y >= OCEAN_CITY.floor && entry <= exit;
  const floorT = (OCEAN_CITY.floor - current.y) / (next.y - current.y);
  if (next.y > current.y) entry = Math.max(entry, floorT);
  else exit = Math.min(exit, floorT);
  return entry <= exit;
}

export function resolveOceanStep(current, next, mode, bodyHeight = 1.8) {
  const position = { x: next.x, y: next.y, z: next.z };
  const beforeAir = isInOceanCityAir(current), afterAir = isInOceanCityAir(next);
  const reject = () => ({ position: { x: current.x, y: current.y, z: current.z }, mode, blocked: true });
  if (beforeAir !== afterAir && !throughGate(current, next)) return reject();
  if (!beforeAir && !afterAir && intersectsDome(current, next)) return reject();
  if (afterAir) {
    const y = beforeAir && mode === 'walk' ? next.y : OCEAN_CITY.floor;
    if (!Number.isFinite(bodyHeight) || bodyHeight <= 0 || !isInOceanCityAir({ ...position, y: y + bodyHeight })) return reject();
    return { position: { ...position, y }, mode: 'walk', blocked: false };
  }
  if (beforeAir) return { position: { ...position, y: OCEAN_CITY.floor + 2 }, mode: 'dive', blocked: false };
  if (mode === 'walk' && isOceanSurfaceWater(next.x, next.z)) return { position: { ...position, y: OCEAN.surface - 1.25 }, mode: 'swim', blocked: false };
  if (mode === 'swim' && (isOnOceanDock(next.x, next.z) || (isInOcean(current.x, current.z) && !isInOcean(next.x, next.z)))) {
    return { position: { ...position, y: isOnOceanDock(next.x, next.z) ? 0.29 : 0 }, mode: 'walk', blocked: false };
  }
  return { position, mode, blocked: false };
}

export const OCEAN_TRANSPORTS = Object.freeze({
  oceanOut: {
    name: '海底王国观光潜艇', transport: true, district: 'ocean', direction: 'out', seats: 8, duration: 42, period: 1,
    position: { x: 318, y: -1.5, z: 39.4 }, boarding: { x: 295, y: 0, z: 42 }, destination: { x: 478, y: -42, z: -16 },
    ticket: { id: 'oceanOut-guide', name: '海港潜艇领航员', position: { x: 292, y: 0, z: 42 } },
    description: '乘观光潜艇下潜，穿过西气闸，抵达空气穹顶内的王国。', intensity: '轻柔',
  },
  oceanBack: {
    name: '海港返程潜艇', transport: true, district: 'ocean', direction: 'back', seats: 8, duration: 42, period: 1,
    position: { x: 468, y: -40, z: -7.4 }, boarding: { x: 481, y: -42, z: -4 }, destination: { x: 295, y: 0, z: 42 },
    ticket: { id: 'oceanBack-guide', name: '王国返程领航员', position: { x: 484, y: -42, z: -4 } },
    description: '从王国码头出发，穿过海景长廊，返回地面海港。', intensity: '轻柔',
  },
});

const SUB_PATH = [
  { x: 318, y: -1.5, z: 42 }, { x: 350, y: -8, z: 35 }, { x: 390, y: -24, z: 15 },
  { x: 430, y: -38, z: -6 }, { x: 449, y: -40, z: -10 }, { x: 458, y: -40, z: -10 }, { x: 468, y: -40, z: -10 },
];

function subPoint(progress) {
  const p = Math.max(0, Math.min(1, progress)) * (SUB_PATH.length - 1);
  const index = Math.min(SUB_PATH.length - 2, Math.floor(p)), t = p - index;
  const a = SUB_PATH[Math.max(0, index - 1)], b = SUB_PATH[index], c = SUB_PATH[index + 1], d = SUB_PATH[Math.min(SUB_PATH.length - 1, index + 2)];
  const point = {};
  for (const axis of ['x', 'y', 'z']) {
    point[axis] = 0.5 * (2 * b[axis] + (-a[axis] + c[axis]) * t + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t + (-a[axis] + 3 * b[axis] - 3 * c[axis] + d[axis]) * t * t * t);
  }
  return point;
}

export function getOceanSubPose(progress, direction = 'out') {
  const t = Math.max(0, Math.min(1, progress)), reverse = direction === 'back';
  const position = subPoint(reverse ? 1 - t : t);
  position.z += reverse ? 2.6 : -2.6;
  const a = subPoint(reverse ? 1 - Math.max(0, t - 0.001) : Math.max(0, t - 0.001));
  const b = subPoint(reverse ? 1 - Math.min(1, t + 0.001) : Math.min(1, t + 0.001));
  const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
  const directionVector = { x: (b.x - a.x) / length, y: (b.y - a.y) / length, z: (b.z - a.z) / length };
  const horizontal = Math.hypot(directionVector.x, directionVector.z) || 1;
  const up = { x: -directionVector.x * directionVector.y / horizontal, y: horizontal, z: -directionVector.z * directionVector.y / horizontal };
  return { position, target: { x: position.x + directionVector.x * 9, y: position.y + directionVector.y * 9, z: position.z + directionVector.z * 9 }, up };
}
