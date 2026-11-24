import {MAIN_COASTER_OFFSET} from './coaster-playback.js';

// Re-site the original rides, including their waiting areas and lights.
export const MAIN_PARK_RIDE_OFFSETS = Object.freeze({
  carousel:Object.freeze({x:88,z:137}),
  pirate:Object.freeze({x:-319,z:130}),
  ferris:Object.freeze({x:-22,z:112}),
  coaster:MAIN_COASTER_OFFSET,
});
export const MAIN_PARK_LANTERN_LIFTS = Object.freeze({
  'pirate-queue-left':4.72456,
  'pirate-queue-right':2.591075,
  'pirate-stair-side':.05,
});
export const MAIN_PARK_PACK_FILES = [
  'assets/world-v1/rides/drop.layout.json',
  'assets/world-v1/rides/coaster-track-main.layout.json',
  'assets/world-v1/main-park-paths/layout.json',
];

export function registerMainParkPacks(world, rides, packs) {
  for (const {asset, rides:definitions={}, paths} of packs.filter(Boolean)) {
    world.assets = [...world.assets.filter(row=>row.id!==asset.id),asset];
    world.mainParkAssets ??= [];
    if (!world.mainParkAssets.includes(asset.id)) world.mainParkAssets.push(asset.id);
    if (paths) world.mainParkPaths = {...paths,assetId:asset.id};
    for (const [id, definition] of Object.entries(definitions)) {
      rides[id] = {...rides[id],...definition};
    }
  }
}

function relocateRide(data, world, rideId) {
  const {x,y=0,z} = MAIN_PARK_RIDE_OFFSETS[rideId];
  const fixtureId = row => (row.id ?? '').replace(/^(?:fixture-|w1-practical:|w1-r4:)/,'');
  const isFixture = row => (fixtureId(row)!==row.id && fixtureId(row).startsWith(rideId+'-')) || (row.id ?? '').startsWith(rideId+'-rim-');
  const lift = m => y + (MAIN_PARK_LANTERN_LIFTS[fixtureId(m)] ?? 0);
  const point = (p,dy=y) => Array.isArray(p) ? [p[0]+x,p[1]+dy,p[2]+z] : {...p,x:p.x+x,y:p.y+dy,z:p.z+z};
  const bounds = (b,dy) => ({...b,minX:b.minX+x,maxX:b.maxX+x,minY:b.minY+dy,maxY:b.maxY+dy,minZ:b.minZ+z,maxZ:b.maxZ+z});
  const solid = c => c.gameBounds ? {
    ...c, gameBounds:bounds(c.gameBounds,lift(c)),
    ...(c.nativeBounds && {nativeBounds:{...c.nativeBounds,minX:c.nativeBounds.minX+x,maxX:c.nativeBounds.maxX+x,
      minN:c.nativeBounds.minN-z,maxN:c.nativeBounds.maxN-z,minH:c.nativeBounds.minH+lift(c),maxH:c.nativeBounds.maxH+lift(c)}}),
  } : bounds(c,lift(c));
  const polygon = s => ({...s,gameVertices:s.gameVertices.map(p=>point(p)),
    ...(s.nativeVertices && {nativeVertices:s.nativeVertices.map(([east,north,height])=>[east+x,north-z,height+y])})});
  const marker = m => ({...m,game:point(m.game,lift(m)),position:point(m.position,lift(m)),
    ...(m.native && {native:[m.native[0]+x,m.native[1]-z,m.native[2]+lift(m)]})});
  const ride = data.rideDefs[rideId];
  if (!ride) return data;

  const boarding = {...ride.boarding};
  for (const key of ['entrance','exit']) if (boarding[key]) boarding[key] = point(boarding[key]);
  for (const key of ['path','exitPath']) if (boarding[key]) boarding[key] = boarding[key].map(p=>point(p));
  for (const key of ['paths','exitPaths']) if (boarding[key]) {
    boarding[key] = Object.fromEntries(Object.entries(boarding[key]).map(([seat,path])=>[seat,path.map(p=>point(p))]));
  }
  const relocated = {...ride,boarding,markers:ride.markers.map(m=>({...m,position:point(m.position)})),
    seats:ride.seats.map(s=>({...s,samples:s.samples.map(frame=>({...frame,position:point(frame.position),
      eye:point(frame.eye),foot:point(frame.foot)}))})),
    staticColliders:ride.staticColliders.map(solid),walkSurfaces:ride.walkSurfaces.map(polygon),
  };
  const rideDefs = {...data.rideDefs,[rideId]:relocated};
  for (const id of ['practicals','corrections']) {
    const layout = world[id];
    if (!layout) continue;
    world[id] = {...layout,lightMarkers:(layout.lightMarkers ?? []).map(m=>isFixture(m)?marker(m):m),
      colliders:(layout.colliders ?? []).map(c=>isFixture(c)?solid(c):c),
      walkSurfaces:(layout.walkSurfaces ?? []).map(s=>isFixture(s)?polygon(s):s)};
  }
  const rideSolidIds = new Set(ride.staticColliders.map(c=>c.id));
  const rideSurfaceIds = new Set(ride.walkSurfaces.map(s=>s.id));
  const environment = {...data.environment,rides:rideDefs,
    colliders:(data.environment.colliders ?? []).map(c=>rideSolidIds.has(c.id)||isFixture(c)?solid(c):c),
    walkSurfaces:(data.environment.walkSurfaces ?? []).map(s=>rideSurfaceIds.has(s.id)||isFixture(s)?polygon(s):s),
  };
  return {...data,environment,rideDefs,npcs:data.npcs.map(n=>n.rideId===rideId?{...n,position:point(n.position)}:n)};
}

export function fitMainParkRides(data, world) {
  return Object.keys(MAIN_PARK_RIDE_OFFSETS).reduce((result,rideId)=>relocateRide(result,world,rideId),data);
}
