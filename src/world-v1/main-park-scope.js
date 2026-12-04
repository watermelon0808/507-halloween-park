import {fitMainParkRides, MAIN_PARK_RIDE_OFFSETS, MAIN_PARK_LANTERN_LIFTS} from './main-park-layout.js';
import {applyRideScaleV5} from './ride-scale-v5.js';
import {PHOTO_PROP_IDS} from './photo-props.js';
import {selectMainParkServiceCast} from './main-park-staff.js';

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
  data = applyRideScaleV5(data, world);
  world.parkScope = {id:'main',openRegionIds:['common'],closedRegionIds:[...CLOSED_REGIONS],
    bands:BANDS,bounds:BOUNDS,minY:MIN_Y,maxY:MAX_Y,rideOffsets:MAIN_PARK_RIDE_OFFSETS,lanternLifts:MAIN_PARK_LANTERN_LIFTS};
  world.regions = Object.values(world.regions ?? {}).filter(r => r.id === 'common');
  world.park = {...world.park,
    destinations:(world.park?.destinations ?? []).filter(mainDestination),
    landmarks:(world.park?.landmarks ?? []).filter(d => d.regionId === 'common'),
    components:(world.park?.components ?? []).filter(id => id === 'arrival-landmarks' || id === 'lake-life-g' || id.startsWith('shop-')),
  };
  const lakesidePhoto = world.photoProps;
  if (Array.isArray(lakesidePhoto?.arrival) && !world.park.destinations.some(d => d.id === 'photo')) {
    world.park.destinations.push({id:'photo', name:'湖畔观景点', regionId:'common',
      position:lakesidePhoto.arrival, brief:'到月蚀湖岸看水景'});
  }
  delete world.photoProps;
  world.indoorDestinations = (world.indoorDestinations ?? []).filter(mainDestination);
  const rooms = (world.indoorGamesG?.rooms ?? []).filter(r => r.regionId === 'common');
  // Keep the service costumes separate from the retired bulk cast and patrols.
  world.parkServiceCast = selectMainParkServiceCast(world,rooms);
  const retiredCastIds = new Set((world.paradeCast?.characters ?? []).map(d => d.id));
  delete world.paradeCast;
  delete world.indoorResidents;
  if (world.indoorGamesG) {
    const assetId = world.indoorGamesG.assetIds?.common;
    world.indoorGamesG = {...world.indoorGamesG,rooms,assetId,assetIds:assetId ? {common:assetId} : {},
      patches:(world.indoorGamesG.patches ?? []).filter(p => p.oldAssetId === 'common')};
  }
  if (world.namedNPCs) world.namedNPCs = {...world.namedNPCs,characters:(world.namedNPCs.characters ?? []).filter(d => d.regionId === 'common' && !retiredCastIds.has(d.id))};
  world.life = {...world.life,components:['life-common']};
  world.streets = {...world.streets,components:['street-common']};
  world.templateAssetIds = Object.values(world.indoorGamesG?.assetIds ?? {});
  const skylineId = data.assets?.some?.(asset => asset.id === 'main-park-skyline')
    ? 'main-park-skyline' : world.skyWorld?.lod?.farAsset;
  if (skylineId && data.assets?.some?.(asset => asset.id === skylineId)) {
    // A world-space backdrop. The entire moved model remains north of the
    // main park boundary, and no sky terrain or travel record is reopened.
    world.mainParkSkyline = {assetId:skylineId,offset:[-50,35,200]};
  } else delete world.mainParkSkyline;
  for (const key of ['adventures','forestAdventure','academyAdventure','quidditch','indoorGames','distantLandmarks','skyWorld','indoorResidentEvidence']) delete world[key];

  const mainAssets = new Set(['common','terrain-base','terrain-structures','terrain-water','landscape','vfx',
    'practicals','corrections','seasonal','festival','icons','spirits',
    'life-common','street-common','element-projectiles','ambient-spirits-f',
    ...Object.keys(data.rideDefs).map(id => `ride-${id}`),...(world.mainParkAssets ?? []).filter(id => !PHOTO_PROP_IDS.has(id)),
    ...world.park.components,...world.templateAssetIds,
    ...(world.mainParkSkyline ? [world.mainParkSkyline.assetId] : []),
    ...(world.indoorGamesG?.patches ?? []).map(p => p.newAssetId),
    ...(world.namedNPCs?.characters ?? []).map(d => d.assetId),
    ...world.parkServiceCast.characters.map(d => d.assetId),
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

  const namedIds=new Set((world.namedNPCs?.characters ?? []).map(n => n.id));
  const npcs = data.npcs.filter(n => n.regionId === 'common' && isMainParkPosition(n.position) &&
    (n.role !== 'named-character' || namedIds.has(n.characterId ?? n.id))).map(npc => {
    if (npc.id === 'park-wardrobe-host') return {...npc,visibleNPC:false,serviceAvatar:'slime-alchemist',
      name:'月影炼金史莱姆',height:1.1,yaw:Math.PI/2};
    if (npc.role === 'named-character' || npc.visibleNPC === false) return npc;
    const service={...npc,visibleNPC:false,prompt:npc.role==='ride-ticket'?npc.name.replace(/售票员$/,'购票'):npc.name};
    if (!['guide','park-guide'].includes(npc.role)) return service;
    return {...service,choices:npc.choices.filter(c => c.id !== 'travel-menu' && !c.id.startsWith('travel:')),
      brief:npc.role==='park-guide'?'想换造型，去广场东侧的月影换装室。进朝向广场的拱门，按 E 试穿。往前穿过双塔就是暮光大街。':'进城门向左，沿浅色石路先到旋转木马。再向西是海盗船、跳楼机和过山车。',
      details:'沿暮光大街直行可到中央擂台和月湖；走过湖心栈桥，对岸就是摩天轮。按 M 查看步道和售票口。'};
  });
  const {environment} = data;
  const retiredPhotoColliders = new Set(lakesidePhoto?.colliders?.map(item => item.id));
  const worldColliders = [...intersectingColliders(environment.colliders).filter(item => !retiredPhotoColliders.has(item.id)),
    ...perimeterColliders()];
  const walkSurfaces = intersectingSurfaces(environment.walkSurfaces);
  return {...data,world,assets,npcs,closedAssetUrls,layouts:{common:data.layouts.common},worldColliders,walkSurfaces,
    environment:{...environment,colliders:worldColliders,walkSurfaces,dayColliders:intersectingColliders(environment.dayColliders),
      nightColliders:intersectingColliders(environment.nightColliders),dayWalkSurfaces:intersectingSurfaces(environment.dayWalkSurfaces),
      nightWalkSurfaces:intersectingSurfaces(environment.nightWalkSurfaces)}};
}
