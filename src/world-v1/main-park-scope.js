import {fitMainParkRides, MAIN_PARK_RIDE_OFFSETS, MAIN_PARK_LANTERN_LIFTS} from './main-park-layout.js';

const CLOSED_REGIONS = ['sky', 'ocean', 'underground', 'forest', 'academy', 'ancient', 'anime'];
const MIN_Y = -19;
const MAX_Y = 140;

// The main avenue and both sides of the lake form one connected public area.
// The stepped edges also keep the lakeside restaurant and ride stations open.
const BANDS = [
  {minX:-178,maxX:178,minZ:-480,maxZ:-317},
  {minX:-198,maxX:178,minZ:-317,maxZ:-268},
  {minX:-178,maxX:178,minZ:-268,maxZ:-265},
  {minX:-225,maxX:178,minZ:-265,maxZ:-197},
  {minX:-178,maxX:178,minZ:-197,maxZ:86},
];
const BOUNDS = {minX:-225,maxX:178,minZ:-480,maxZ:86};

export const MAIN_PARK_CLOSED_NOTICE = '该园区待开放，目前可在主院区游玩。';

function asPoint(value) {
  return Array.isArray(value) ? {x:value[0],y:value[1],z:value[2]} : value;
}

export function isMainParkPosition(value) {
  const p = asPoint(value);
  return !!p && Number.isFinite(p.y) && p.y >= MIN_Y && p.y <= MAX_Y && BANDS.some(b =>
    p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ);
}

export function isClosedMainParkDestination(id) {
  if (typeof id !== 'string') return false;
  const region = id.split(':').at(-1);
  return CLOSED_REGIONS.includes(region);
}

function perimeterColliders() {
  // Extend beyond the terrain bounds so movement and player prediction use
  // the existing swept collision solver, including on broom and underwater.
  const outer = 2048;
  const wall = (id,minX,maxX,minZ,maxZ,minY=-outer,maxY=outer) => ({
    id:`main-park-boundary:${id}`,gameBounds:{minX,maxX,minY,maxY,minZ,maxZ},
  });
  return [
    wall('north',-outer,outer,-outer,BOUNDS.minZ),
    wall('south',-outer,outer,BOUNDS.maxZ,outer),
    wall('depth',-outer,outer,-outer,outer,-outer,MIN_Y),
    ...BANDS.flatMap((b,i) => [
      wall(`west-${i}`,-outer,b.minX,b.minZ,b.maxZ),
      wall(`east-${i}`,b.maxX,outer,b.minZ,b.maxZ),
    ]),
  ];
}

function intersectsBands(bounds) {
  return BANDS.some(b => bounds.maxX >= b.minX && bounds.minX <= b.maxX &&
    bounds.maxZ >= b.minZ && bounds.minZ <= b.maxZ);
}

function intersectingColliders(colliders = []) {
  return colliders.filter(c => intersectsBands(c.gameBounds ?? c));
}

function intersectingSurfaces(surfaces = []) {
  return surfaces.filter(s => {
    const points = (s.gameVertices ?? s.vertices ?? []).map(asPoint);
    if (!points.length) return false;
    return intersectsBands({minX:Math.min(...points.map(p => p.x)),maxX:Math.max(...points.map(p => p.x)),
      minZ:Math.min(...points.map(p => p.z)),maxZ:Math.max(...points.map(p => p.z))});
  });
}

const mainDestination = d => d.regionId === 'common' && isMainParkPosition(d.position);

export function applyMainParkScope(data) {
  const world = {...data.world};
  data = fitMainParkRides(data, world);
  world.parkScope = {id:'main',openRegionIds:['common'],closedRegionIds:[...CLOSED_REGIONS],
    bands:BANDS,bounds:BOUNDS,minY:MIN_Y,maxY:MAX_Y,rideOffsets:MAIN_PARK_RIDE_OFFSETS,lanternLifts:MAIN_PARK_LANTERN_LIFTS};
  world.regions = Object.values(world.regions ?? {}).filter(r => r.id === 'common');
  world.park = {...world.park,
    destinations:(world.park?.destinations ?? []).filter(mainDestination),
    landmarks:(world.park?.landmarks ?? []).filter(d => d.regionId === 'common'),
    components:(world.park?.components ?? []).filter(id => id === 'arrival-landmarks' || id === 'lake-life-g' || id.startsWith('shop-')),
  };
  world.indoorDestinations = (world.indoorDestinations ?? []).filter(mainDestination);
  const rooms = (world.indoorGamesG?.rooms ?? []).filter(r => r.regionId === 'common');
  const roomIds = new Set(rooms.map(r => r.id));
  world.indoorResidents = (world.indoorResidents ?? []).filter(r => roomIds.has(r.roomId));
  if (world.indoorGamesG) {
    const assetId = world.indoorGamesG.assetIds?.common;
    world.indoorGamesG = {...world.indoorGamesG,rooms,assetId,assetIds:assetId ? {common:assetId} : {},
      patches:(world.indoorGamesG.patches ?? []).filter(p => p.oldAssetId === 'common')};
  }
  const residentIds = new Set(world.indoorResidents.map(r => r.castId));
  if (world.paradeCast) {
    const characters = (world.paradeCast.characters ?? []).filter(d => residentIds.has(d.id) || (d.regionId ?? d.region) === 'common');
    world.paradeCast = {...world.paradeCast,characters,uniqueReady:characters.length};
  }
  if (world.namedNPCs) world.namedNPCs = {...world.namedNPCs,characters:(world.namedNPCs.characters ?? []).filter(d => d.regionId === 'common')};
  world.life = {...world.life,components:['life-common']};
  world.streets = {...world.streets,components:['street-common']};
  world.templateAssetIds = Object.values(world.indoorGamesG?.assetIds ?? {});
  for (const key of ['adventures','forestAdventure','academyAdventure','quidditch','indoorGames','distantLandmarks','skyWorld','indoorResidentEvidence']) delete world[key];

  const mainAssets = new Set(['common','terrain-base','terrain-structures','terrain-water','landscape','vfx',
    'practicals','corrections','seasonal','festival','icons','user-photo-sofa','user-photo-figure','spirits',
    'life-common','street-common','element-projectiles','ambient-spirits-f',
    ...Object.keys(data.rideDefs).map(id => `ride-${id}`),...(world.mainParkRideAssets ?? []),...world.park.components,...world.templateAssetIds,
    ...(world.indoorGamesG?.patches ?? []).map(p => p.newAssetId),
    ...(world.paradeCast?.characters ?? []).map(d => d.assetId),...(world.namedNPCs?.characters ?? []).map(d => d.assetId),
  ]);
  let assets = data.assets;
  const closedAssetUrls = new Set();
  if (Array.isArray(assets)) {
    assets = assets.filter(a => mainAssets.has(a.id));
    const openUrls = new Set(assets.map(a => a.url));
    for (const asset of data.assets) if (!mainAssets.has(asset.id)) {
      delete world[asset.id];
      if (asset.url && !openUrls.has(asset.url)) closedAssetUrls.add(asset.url);
    }
    world.assets = assets;
  }
  // Production seals its catalog before upload. Drop the matching closed
  // layouts from the wire data after the server has prepared its physics.
  for (const id of world.mainParkArchivedAssetIds ?? []) delete world[id];
  delete world.mainParkArchivedAssetIds;

  const npcs = data.npcs.filter(n => n.regionId === 'common' && isMainParkPosition(n.position)).map(npc => {
    if (!['guide','park-guide'].includes(npc.role)) return npc;
    return {...npc,choices:npc.choices.filter(c => c.id !== 'travel-menu' && !c.id.startsWith('travel:')),
      brief:'主院区现已开放。沿暮光大街前往月湖，可乘坐游乐设施、探索商铺和参加湖畔活动。',
      details:'按 M 查看主院区路标和设施，可选择目的地传送。按 F 取出扫帚，飞行时同样遵循主院区范围。'};
  });
  const {environment} = data;
  const worldColliders = [...intersectingColliders(environment.colliders),...perimeterColliders()];
  const walkSurfaces = intersectingSurfaces(environment.walkSurfaces);
  return {...data,world,assets,npcs,closedAssetUrls,layouts:{common:data.layouts.common},worldColliders,walkSurfaces,
    environment:{...environment,colliders:worldColliders,walkSurfaces,dayColliders:intersectingColliders(environment.dayColliders),
      nightColliders:intersectingColliders(environment.nightColliders),dayWalkSurfaces:intersectingSurfaces(environment.dayWalkSurfaces),
      nightWalkSurfaces:intersectingSurfaces(environment.nightWalkSurfaces)}};
}
