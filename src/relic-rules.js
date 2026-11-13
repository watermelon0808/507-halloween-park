const point = (x, y, z) => ({ x, y, z });

export const RELIC = Object.freeze({
  x: 530, floor: -90, ceiling: -81, maxParty: 4, maxHealth: 100, speed: 10,
  bounds: { minX: 517, maxX: 543, minZ: -126, maxZ: 8 },
  spawn: point(530, -90, 2), entrance: point(530, -42, -31), exit: point(530, -42, -26),
  water: { minZ: -40, maxZ: -14, bottom: -96, surface: -88 },
});

export const RELIC_PHASES = Object.freeze([
  { name: '水下线索', checkpoint: point(530, -90, 2) },
  { name: '符文解谜', checkpoint: point(530, -90, -44) },
  { name: '协作踏板', checkpoint: point(530, -90, -55.5) },
  { name: '光束通道', checkpoint: point(530, -90, -65) },
  { name: '守卫大厅', checkpoint: point(530, -90, -88) },
  { name: '古殿宝箱', checkpoint: point(530, -90, -117) },
]);

export const RELIC_CLUES = Object.freeze([
  { id: 'clue-0', name: '潮汐石片', phase: 0, position: point(524, -94, -27), text: '第一符文是潮汐。' },
  { id: 'clue-1', name: '雷鸣石片', phase: 0, position: point(530, -94, -27), text: '第二符文是雷鸣。' },
  { id: 'clue-2', name: '余烬石片', phase: 0, position: point(536, -94, -27), text: '第三符文是余烬。' },
]);
export const RELIC_RUNES = Object.freeze([
  { id: 'rune-fire', name: '余烬', phase: 1, position: point(524, -90, -49), element: 'fire' },
  { id: 'rune-water', name: '潮汐', phase: 1, position: point(530, -90, -49), element: 'water' },
  { id: 'rune-lightning', name: '雷鸣', phase: 1, position: point(536, -90, -49), element: 'lightning' },
]);
export const RELIC_RUNE_SEQUENCE = Object.freeze(['rune-water', 'rune-lightning', 'rune-fire']);
export const RELIC_PADS = Object.freeze([-6, -2, 2, 6].map((offset, index) => ({ id: `pad-${index}`, name: `踏板${index + 1}`, phase: 2, radius: 1.1, position: point(530 + offset, -90, -58) })));
export const RELIC_TREASURE = Object.freeze({ id: 'treasure', name: '古殿宝箱', phase: 5, position: point(530, -90, -120) });
export const RELIC_GUARD = Object.freeze({ position: point(530, -90, -100), target: point(530, -88, -100), radius: 2, range: 18, baseHp: 180, hpPerMember: 80, damage: 30, attackDamage: 35, attackRadius: 2.8, attackPeriod: 3.5, warning: 1 });
export const RELIC_GATES = Object.freeze([
  { id: 'clue-gate', z: -41, opensAt: 1 }, { id: 'rune-gate', z: -54, opensAt: 2 },
  { id: 'pad-gate', z: -63, opensAt: 3 }, { id: 'beam-gate', z: -85, opensAt: 4 }, { id: 'guard-gate', z: -115, opensAt: 5 },
]);
export const RELIC_OBSTACLES = Object.freeze([
  { id: 'wet-pillar-west', minX: 521.4, maxX: 522.6, minY: -96, maxY: -81, minZ: -23.5, maxZ: -21 },
  { id: 'wet-pillar-east', minX: 537.4, maxX: 538.6, minY: -96, maxY: -81, minZ: -23.5, maxZ: -21 },
  { id: 'guard-cover-west', minX: 521.2, maxX: 522.8, minY: -90, maxY: -84, minZ: -101.3, maxZ: -98.7 },
  { id: 'guard-cover-east', minX: 537.2, maxX: 538.8, minY: -90, maxY: -84, minZ: -101.3, maxZ: -98.7 },
]);
export const RELIC_BEAMS = Object.freeze([-68, -75, -82].map((z, index) => ({ id: `beam-${index}`, z, period: 4, activeFor: 2.6 })));

export function getClosedRelicGates(state) {
  const phase = typeof state === 'number' ? state : state?.phase ?? 0;
  return RELIC_GATES.filter(gate => phase < gate.opensAt);
}

export function isInRelicWater(position) {
  return position.z >= RELIC.water.minZ && position.z <= RELIC.water.maxZ;
}

export function isInRelic(position) {
  const halfWidth = position.z <= -86 && position.z >= -114 ? 13 : 10;
  return ['x', 'y', 'z'].every(axis => Number.isFinite(position?.[axis]))
    && Math.abs(position.x - RELIC.x) <= halfWidth && position.z >= RELIC.bounds.minZ && position.z <= RELIC.bounds.maxZ
    && position.y >= (isInRelicWater(position) ? RELIC.water.bottom : RELIC.floor) && position.y <= RELIC.ceiling;
}

function segmentHitsBox(current, next, box, radius = 0) {
  let enter = 0, leave = 1;
  for (const axis of ['x', 'y', 'z']) {
    const padding = axis === 'y' ? 0 : radius, suffix = axis.toUpperCase();
    const low = box[`min${suffix}`] - padding, high = box[`max${suffix}`] + padding;
    const delta = next[axis] - current[axis];
    if (Math.abs(delta) < 1e-10) { if (current[axis] < low || current[axis] > high) return false; continue; }
    const a = (low - current[axis]) / delta, b = (high - current[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return false;
  }
  return true;
}

export function isRelicLineClear(current, next) {
  return !RELIC_OBSTACLES.some(box => segmentHitsBox(current, next, box));
}

export function resolveRelicStep(current, next, phase = 0, mode = 'walk') {
  const reject = () => ({ position: { x: current.x, y: current.y, z: current.z }, mode, blocked: true });
  if (!['x', 'y', 'z'].every(axis => Number.isFinite(next?.[axis]))) return reject();
  const wet = isInRelicWater(next), position = { x: next.x, y: next.y, z: next.z };
  if (wet) position.y = Math.max(RELIC.water.bottom + 0.35, Math.min(RELIC.water.surface - 1.7, next.y));
  else if (isInRelicWater(current) || mode === 'dive') position.y = RELIC.floor;
  if (!isInRelic(position) || (!wet && (position.y < RELIC.floor || position.y > RELIC.floor + 2.5))) return reject();
  if (getClosedRelicGates(phase).some(gate => position.z < gate.z + 0.4)) return reject();
  if (RELIC_OBSTACLES.some(box => segmentHitsBox(current, position, { ...box, minY: box.minY - 1.8 }, 0.35))) return reject();
  if (phase === 4) {
    const dx = position.x - current.x, dz = position.z - current.z, lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared > 0 ? Math.max(0, Math.min(1, ((RELIC_GUARD.position.x - current.x) * dx + (RELIC_GUARD.position.z - current.z) * dz) / lengthSquared)) : 0;
    if (Math.hypot(current.x + dx * t - RELIC_GUARD.position.x, current.z + dz * t - RELIC_GUARD.position.z) < RELIC_GUARD.radius + 0.35) return reject();
  }
  return { position, mode: wet ? 'dive' : 'walk', blocked: false };
}

export function getRelicBeamState(time, index) {
  const beam = RELIC_BEAMS[index], cycle = time + index * 0.7, lap = Math.floor(cycle / beam.period);
  const safeSide = (lap + index) % 2 === 0 ? 'left' : 'right';
  return { ...beam, active: ((cycle % beam.period) + beam.period) % beam.period < beam.activeFor, safeSide,
    safeMinX: RELIC.x + (safeSide === 'left' ? -10 : 6), safeMaxX: RELIC.x + (safeSide === 'left' ? -6 : 10) };
}

export function relicBeamHits(current, next, time) {
  return RELIC_BEAMS.some((beam, index) => {
    const state = getRelicBeamState(time, index);
    if (!state.active || Math.min(current.z, next.z) > beam.z + 0.55 || Math.max(current.z, next.z) < beam.z - 0.55) return false;
    const delta = next.z - current.z, t = Math.abs(delta) < 1e-10 ? 0 : Math.max(0, Math.min(1, (beam.z - current.z) / delta));
    const x = current.x + (next.x - current.x) * t;
    return x < state.safeMinX + 0.35 || x > state.safeMaxX - 0.35;
  });
}
