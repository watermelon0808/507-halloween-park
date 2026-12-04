import {MAIN_COASTER_OFFSET} from './coaster-playback.js';
import {getWorldSurface} from './game-rules.js';
import {fitCarouselWalkSurfaces} from './main-park-paths-layout.js';

// Re-site the original rides, including their waiting areas and lights.
export const MAIN_PARK_RIDE_OFFSETS = Object.freeze({
  carousel:Object.freeze({x:23,z:151,scale:1.72,pivot:Object.freeze([-50,4,-170])}),
  pirate:Object.freeze({x:-354,z:167,scale:2.12,pivot:Object.freeze([270,4,-225])}),
  ferris:Object.freeze({x:-11,z:-240,scale:2.75,pivot:Object.freeze([100,4,-220])}),
  drop:Object.freeze({x:-162,z:-7,scale:1.28,pivot:Object.freeze([54,4,-88])}),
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
  'assets/world-v1/rides/night-fixture.layout.json',
  'assets/world-v1/main-park-paths/layout.json',
  'assets/world-v1/main-park-paths/promenade.layout.json',
  'assets/world-v1/main-park-skyline/layout.json',
  'assets/world-v1/main-park-skyline/dragon.layout.json',
  'assets/world-v1/entrance-paving/layout.json',
  'assets/world-v1/wardrobe-entrance/layout.json',
  'assets/world-v1/main-park-gardens/layout.json',
  ...['ferris','carousel','pirate','drop'].map(id=>`assets/world-v1/ride-scale-v5/${id}.layout.json`),
  ...['ferris','carousel','pirate','drop'].map(id=>`assets/world-v1/ride-scale-v5/${id}-10.layout.json`),
];
export const MAIN_PARK_CONSTRUCTION_PREVIEW_FILES = [
  ...['ground','routes','highland'].map(id=>`assets/world-v1/main-park-construction/${id}/layout.json`),
  'assets/world-v1/main-park-construction/entrance/layout.json',
];

export function ridePlacementTransform({x,y=0,z,scale=1,pivot=[0,0,0]}) {
  return {scale,x:x+(1-scale)*pivot[0],y:y+(1-scale)*pivot[1],z:z+(1-scale)*pivot[2]};
}

export function registerMainParkPacks(world, rides, packs, {openCarouselAccess = true} = {}) {
  for (const {asset, rides:definitions={}, paths, parkLandscape, skyDragon} of packs.filter(Boolean)) {
    world.assets = [...world.assets.filter(row=>row.id!==asset.id),asset];
    world.mainParkAssets ??= [];
    if (!world.mainParkAssets.includes(asset.id)) world.mainParkAssets.push(asset.id);
    if (paths) {
      const walkSurfaces = openCarouselAccess ? fitCarouselWalkSurfaces(paths.walkSurfaces ?? []) : paths.walkSurfaces;
      world.mainParkPaths = {...paths,assetId:asset.id,walkSurfaces};
    }
    if (parkLandscape) world.mainParkLandscape = {...parkLandscape,assetId:asset.id};
    if (skyDragon) world.skyDragon = {...skyDragon,assetId:asset.id};
    if (asset.kind==='user-photo'&&world.photoProps) {
      world.photoProps={...world.photoProps,models:world.photoProps.models.map(model=>
        model.id===asset.id?{...model,url:asset.url}:model)};
    }
    for (const [id, definition] of Object.entries(definitions)) {
      rides[id] = {...rides[id],...definition};
    }
  }
}

function relocateRide(data, world, rideId) {
  const {x,y,z,scale} = ridePlacementTransform(MAIN_PARK_RIDE_OFFSETS[rideId]);
  const fixtureId = row => (row.id ?? '').replace(/^(?:fixture-|w1-practical:|w1-r4:)/,'');
  const isFixture = row => (fixtureId(row)!==row.id && fixtureId(row).startsWith(rideId+'-')) || (row.id ?? '').startsWith(rideId+'-rim-');
  const lift = m => MAIN_PARK_LANTERN_LIFTS[fixtureId(m)] ?? 0;
  const point = (p,dy=0) => Array.isArray(p) ? [p[0]*scale+x,(p[1]+dy)*scale+y,p[2]*scale+z]
    : {...p,x:p.x*scale+x,y:(p.y+dy)*scale+y,z:p.z*scale+z};
  const nativePoint = ([east,north,height],dy=0) => {
    const [xx,yy,zz]=point([east,height,-north],dy);
    return [xx,-zz,yy];
  };
  const bounds = (b,dy) => ({...b,minX:b.minX*scale+x,maxX:b.maxX*scale+x,
    minY:(b.minY+dy)*scale+y,maxY:(b.maxY+dy)*scale+y,minZ:b.minZ*scale+z,maxZ:b.maxZ*scale+z});
  const solid = c => c.gameBounds ? {
    ...c, gameBounds:bounds(c.gameBounds,lift(c)),
    ...(c.nativeBounds && {nativeBounds:{...c.nativeBounds,minX:c.nativeBounds.minX*scale+x,maxX:c.nativeBounds.maxX*scale+x,
      minN:c.nativeBounds.minN*scale-z,maxN:c.nativeBounds.maxN*scale-z,
      minH:(c.nativeBounds.minH+lift(c))*scale+y,maxH:(c.nativeBounds.maxH+lift(c))*scale+y}}),
  } : bounds(c,lift(c));
  const polygon = s => ({...s,gameVertices:s.gameVertices.map(p=>point(p)),
    ...(s.nativeVertices && {nativeVertices:s.nativeVertices.map(p=>nativePoint(p))})});
  const marker = m => ({...m,game:point(m.game,lift(m)),position:point(m.position,lift(m)),
    ...(m.native && {native:nativePoint(m.native,lift(m))})});
  const seatFrame = frame => {
    const position=point(frame.position);
    // Keep the passenger's eye and foot offsets sized for the existing avatar.
    const riderPoint = anchor => scale===1 ? point(anchor) : {
      x:position.x+anchor.x-frame.position.x,
      y:position.y+anchor.y-frame.position.y,
      z:position.z+anchor.z-frame.position.z,
    };
    return {...frame,position,eye:riderPoint(frame.eye),foot:riderPoint(frame.foot)};
  };
  const ride = data.rideDefs[rideId];
  if (!ride) return data;

  // The new stone walks are already in park coordinates. Only contact points
  // just below their finished surface should rise with the paving.
  const pathEnvironment = {walkSurfaces:world.mainParkPaths?.walkSurfaces ?? []};
  const placeOnPath = p => {
    const placed = point(p);
    const support = getWorldSurface(placed,pathEnvironment,.25);
    return support?.layer==='authored' && support.height>placed.y ? {...placed,y:support.height} : placed;
  };
  const boarding = {...ride.boarding};
  for (const key of ['entrance','exit']) if (boarding[key]) boarding[key] = placeOnPath(boarding[key]);
  for (const key of ['path','exitPath']) if (boarding[key]) boarding[key] = boarding[key].map(placeOnPath);
  for (const key of ['paths','exitPaths']) if (boarding[key]) {
    boarding[key] = Object.fromEntries(Object.entries(boarding[key]).map(([seat,path])=>[seat,path.map(placeOnPath)]));
  }
  const relocated = {...ride,boarding,...(ride.position && {position:point(ride.position)}),markers:ride.markers.map(m=>({...m,position:point(m.position)})),
    seats:ride.seats.map(s=>({...s,samples:s.samples.map(seatFrame)})),
    staticColliders:ride.staticColliders.map(solid),walkSurfaces:ride.walkSurfaces.map(polygon),
  };
  if(ride.seatVerticalTrack){
    relocated.seatVerticalTrack={...ride.seatVerticalTrack,offsets:ride.seatVerticalTrack.offsets.map(offset=>offset*scale)};
    relocated.description=`升高约${Math.round(Math.max(...relocated.seatVerticalTrack.offsets))}米后悬停俯冲，半高短坠，再次快速升顶并制动回站。`;
  }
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
  return {...data,environment,rideDefs,npcs:data.npcs.map(n=>n.rideId===rideId?{...n,position:placeOnPath(n.position)}:n)};
}

export function fitMainParkRides(data, world) {
  return Object.keys(MAIN_PARK_RIDE_OFFSETS).reduce((result,rideId)=>relocateRide(result,world,rideId),data);
}
