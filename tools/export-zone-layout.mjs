import fs from 'node:fs/promises';
import { ZONES, ZONE_POOLS, ACADEMY_FIELD, COMMON_PORTALS, COMMON_COLLIDERS, COMMON_STATION, SKY_UNDERSIDE_PROFILE, getZoneColliders, getZoneEcology, getZoneVaults, getZoneBuildingParts, getZoneGateParts, getZoneStreetFurniture } from '../src/seven-zone-layout.js';
import { ZONE_TRAIN, ZONE_GAMEPLAY, MINECART_PATH } from '../src/world-zone-rules.js';
import { sampleActionPath } from '../src/action-rules.js';
import { ARCADE_STALLS } from '../src/expansion-rules.js';
import { TRAIN_TRACK, TRAIN_PARTS, getTrainRailSamples } from '../src/train-track.js';
const all = { ...ZONES, ...ZONE_POOLS };
const data = { zones: ZONES, pools: ZONE_POOLS, academyField: ACADEMY_FIELD, portals: COMMON_PORTALS,
  commonStation: COMMON_STATION,
  skyUndersideProfile: SKY_UNDERSIDE_PROFILE,
  train: { ...ZONE_TRAIN, samples: getTrainRailSamples(), track: TRAIN_TRACK, parts: TRAIN_PARTS },
  arcadeStalls: ARCADE_STALLS,
  colliders: { common: COMMON_COLLIDERS, ...Object.fromEntries(Object.keys(all).map(id => [id, getZoneColliders(id)])) },
  ecology: Object.fromEntries(Object.keys(all).map(id => [id, getZoneEcology(id)])),
  vaults: Object.fromEntries(Object.keys(all).map(id => [id, getZoneVaults(id)])),
  buildingParts: Object.fromEntries(Object.keys(all).map(id=>[id,all[id].buildings.map(h=>({id:h.id,parts:getZoneBuildingParts(h)}))])),
  gateParts:Object.fromEntries(Object.keys(all).map(id=>[id,getZoneGateParts(all[id])])),
  streetFurniture:Object.fromEntries(Object.keys(all).map(id=>[id,getZoneStreetFurniture(id)])),
  gameplay: ZONE_GAMEPLAY,
  minecartSamples:Array.from({length:513},(_,i)=>sampleActionPath(MINECART_PATH,i/512)),
};
await fs.mkdir(new URL('../assets/production/seven-zones-v2/',import.meta.url),{recursive:true});
await fs.writeFile(new URL('../assets/production/seven-zones-v2/layout.json', import.meta.url), JSON.stringify(data, null, 2));
console.log('Wrote V2 zone layout; archived V1/common authoring contracts unchanged.');
