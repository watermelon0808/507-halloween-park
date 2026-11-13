import fs from 'node:fs/promises';
import {WORLD_ZONE_MISSIONS,ZONE_NPCS,ZONE_POOLS} from '../src/world-zone-rules.js';
import {getZoneColliders} from '../src/seven-zone-layout.js';
import {ZONE_POLISH_SOLIDS} from '../src/zone-polish-layout.js';
import {REALM_DISCOVERIES} from '../src/realm-discoveries-rules.js';
import {POOL_CONTENT_BOUNDS} from '../src/pool-content-layout.js';
const root=new URL('../',import.meta.url),scenarios=['trial','expedition'].map(id=>({id,floor:ZONE_POOLS[id].floor,bounds:ZONE_POOLS[id].bounds,npc:ZONE_NPCS.find(n=>n.zoneId===id).position,targets:WORLD_ZONE_MISSIONS[id].targets,boxes:[...getZoneColliders(id),...ZONE_POLISH_SOLIDS.filter(b=>b.zoneId===id),REALM_DISCOVERIES[id].bounds],props:WORLD_ZONE_MISSIONS[id].targets.map(t=>{const b=POOL_CONTENT_BOUNDS[t.template],p=t.position;return {minX:p.x+b.minX,maxX:p.x+b.maxX,minY:p.y+b.minY,maxY:p.y+b.maxY,minZ:p.z+b.minZ,maxZ:p.z+b.maxZ};})}));
await fs.writeFile(new URL('output/playwright/zone16-pools.js',root),(await fs.readFile(new URL('output/playwright/zone16-pools-template.js',root),'utf8')).replace('__SCENARIOS__',JSON.stringify(scenarios)));
console.log('Prepared normal-input validation for both pools');
