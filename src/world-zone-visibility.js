import { ZONES,ZONE_POOLS,getWorldZone } from './world-zone-rules.js';

const regions={...ZONES,...ZONE_POOLS};
function distanceToRegion(zone,point){
  const b=zone.bounds,dx=Math.max(0,b.minX-point.x,point.x-b.maxX),dz=Math.max(0,b.minZ-point.z,point.z-b.maxZ);
  const horizontal=zone.radius?Math.max(0,Math.hypot(point.x-zone.origin.x,point.z-zone.origin.z)-zone.radius):Math.hypot(dx,dz);
  return Math.hypot(horizontal,Math.max(0,zone.floor-point.y));
}
function canSeeRegion(zone,point){return zone.id!=='underground'||point.y<=zone.ceiling+2;}

// Render visibility has hysteresis; it never chooses a physical floor or flight
// range. Crossing a street boundary therefore cannot make the town disappear.
export function getVisibleWorldZone(point,currentId=null){
  if(!['x','y','z'].every(axis=>Number.isFinite(point?.[axis])))return null;
  const physical=getWorldZone(point);if(physical)return physical;
  const current=regions[currentId];
  if(current&&canSeeRegion(current,point)&&distanceToRegion(current,point)<260)return current;
  return Object.values(regions).filter(zone=>canSeeRegion(zone,point)).map(zone=>({zone,distance:distanceToRegion(zone,point)}))
    .filter(item=>item.distance<180).sort((a,b)=>a.distance-b.distance)[0]?.zone??null;
}
