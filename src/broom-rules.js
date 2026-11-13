import { MAIN_SCENERY_INDOORS } from './production-layout.js';
import { SKY_UNDERSIDE_PROFILE, COMMON_COLLIDERS } from './seven-zone-layout.js';
import { ZONES, getZoneFlightLimits, resolveWorldZoneStep } from './world-zone-rules.js';
import { WORLD_DETAIL_COLLIDERS } from './world-details-layout.js';
import { ZONE_POLISH_SOLIDS } from './zone-polish-layout.js';
export const getBroomFlightRange = getZoneFlightLimits;

export const BROOM = Object.freeze({ maxHeight: 30, speed: 9, boostSpeed: 12, takeoffHeight: 2.5, clearance: 0.45 });

export const BROOM_NO_FLY_VOLUMES = Object.freeze([
  ...MAIN_SCENERY_INDOORS.map(volume => ({ ...volume, name: '园区建筑' })),
  ...Object.values(ZONES).filter(zone => zone.id !== 'ocean').flatMap(zone => zone.buildings.map(house => ({ id: `zone:${house.id}`, name: zone.name, minX: house.position.x - house.width / 2 - .6, maxX: house.position.x + house.width / 2 + .6, minY: house.position.y, maxY: house.position.y + house.height + .6, minZ: house.position.z - house.depth / 2 - .6, maxZ: house.position.z + house.depth / 2 + .6 }))),
  { id: 'ghostcar', name: '幽灵探险车', minX: 15, maxX: 41, minY: 0, maxY: 8.35, minZ: -208.5, maxZ: -183.5 },
]);
const commonBroomObstacles = [...COMMON_COLLIDERS,...WORLD_DETAIL_COLLIDERS,...ZONE_POLISH_SOLIDS].map(box => ({ ...box, minY: box.minY - 1.8 }));

function inside(point, volume) {
  return point.x >= volume.minX - BROOM.clearance && point.x <= volume.maxX + BROOM.clearance
    && point.z >= volume.minZ - BROOM.clearance && point.z <= volume.maxZ + BROOM.clearance
    && point.y >= volume.minY && point.y <= volume.maxY;
}

export function canUseBroomAt(point) {
  const range = getBroomFlightRange(point || {});
  return ['x', 'y', 'z'].every(axis => Number.isFinite(point?.[axis]))
    && point.y >= range.floor && point.y <= range.max
    && !BROOM_NO_FLY_VOLUMES.some(volume => inside(point, volume))
    && !commonBroomObstacles.some(volume => inside(point, volume));
}

function crossesVolume(current, next, volume) {
  let entry = 0, exit = 1;
  for (const axis of ['x', 'y', 'z']) {
    const suffix = axis.toUpperCase(), padding = axis === 'y' ? 0 : BROOM.clearance;
    const lower = volume[`min${suffix}`] - padding, upper = volume[`max${suffix}`] + padding;
    const delta = next[axis] - current[axis];
    if (Math.abs(delta) < 1e-12) {
      if (current[axis] < lower || current[axis] > upper) return false;
      continue;
    }
    const near = (lower - current[axis]) / delta, far = (upper - current[axis]) / delta;
    entry = Math.max(entry, Math.min(near, far));
    exit = Math.min(exit, Math.max(near, far));
    if (entry > exit) return false;
  }
  return true;
}

function crossesSkyTip(current, next) {
  if (current.y >= ZONES.sky.floor - 2 || next.y >= ZONES.sky.floor - 2) return false;
  // Only the first radial span reaches below the ordinary 30m flight cap plus the rider's 2m clearance.
  const [[r0, y0], [r1, y1]] = SKY_UNDERSIDE_PROFILE, slope = (y1 - y0) / (r1 - r0);
  const base = ZONES.sky.floor + y0 - slope * r0 - 2;
  if (current.y <= base && next.y <= base) return false;
  const x = current.x - ZONES.sky.origin.x, z = current.z - ZONES.sky.origin.z;
  const dx = next.x - current.x, dz = next.z - current.z, dy = next.y - current.y, h = current.y - base;
  const square = slope * slope, a = dy * dy - square * (dx * dx + dz * dz);
  const b = 2 * (h * dy - square * (x * dx + z * dz)), c = h * h - square * (x * x + z * z);
  const low = current.y <= base ? (base - current.y) / dy : 0, high = next.y <= base ? (base - current.y) / dy : 1;
  const times = [low, high];
  if (a < 0) times.push(Math.max(low, Math.min(high, -b / (2 * a))));
  return times.some(t => h + dy * t > 0 && (a * t + b) * t + c > 1e-9);
}

export function resolveBroomStep(current, next) {
  const blocked = !canUseBroomAt(current) || !canUseBroomAt(next)
    || crossesSkyTip(current, next)
    || resolveWorldZoneStep(current, next, 'fly').blocked
    || BROOM_NO_FLY_VOLUMES.some(volume => crossesVolume(current, next, volume))
    || commonBroomObstacles.some(volume => crossesVolume(current, next, volume));
  const position = blocked ? current : next;
  return { position: { x: position.x, y: position.y, z: position.z }, blocked };
}

// Keep the strict sweep as the authority. A local blocked diagonal can still
// move along a clear face, instead of freezing both controls against a roof.
export function resolveBroomSlidingStep(current,next){
  const full=resolveBroomStep(current,next);if(!full.blocked)return full;
  let best=full,bestDistance=0;
  for(const axes of [['x','z'],['x','y'],['y','z'],['x'],['z'],['y']]){
    const candidate={x:current.x,y:current.y,z:current.z};for(const axis of axes)candidate[axis]=next[axis];
    const trial=resolveBroomStep(current,candidate);if(trial.blocked)continue;
    const distance=(candidate.x-current.x)**2+(candidate.y-current.y)**2+(candidate.z-current.z)**2;
    if(distance>bestDistance){bestDistance=distance;best={position:trial.position,blocked:true,sliding:true};}
  }
  return best;
}
