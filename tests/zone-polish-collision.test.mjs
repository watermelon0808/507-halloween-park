import test from 'node:test';
import assert from 'node:assert/strict';
import {ZONE_POLISH_SOLIDS} from '../src/zone-polish-layout.js';
import {resolveZonePolishStep} from '../src/zone-polish-collision.js';
import {TRAVEL_DESTINATIONS} from '../src/travel-rules.js';
import {REALM_DISCOVERIES} from '../src/realm-discoveries-rules.js';
import {ZONE_GAMEPLAY,MINECART_PATH} from '../src/world-zone-rules.js';
import {sampleActionPath} from '../src/action-rules.js';

test('new authored furniture and branches leave every destination, discovery control, mission target and full minecart path usable',()=>{
  const points=[...TRAVEL_DESTINATIONS.map(d=>[d.key,d.position]),...Object.values(REALM_DISCOVERIES).map(d=>['discovery:'+d.id,d.stand]),...Object.values(ZONE_GAMEPLAY).flatMap(d=>d.targets.map(t=>[t.id,t.position]))];
  for(let i=0;i<=512;i++)points.push(['minecart:'+i,sampleActionPath(MINECART_PATH,i/512)]);
  for(const[name,p]of points){const result=resolveZonePolishStep(p,p);assert.equal(result.blocked,false,`${name} blocked by ${result.solid}`);}
});

test('the same authored small solids block full sweeps rather than only destination overlap',()=>{
  assert.ok(ZONE_POLISH_SOLIDS.length>20);
  for(const b of ZONE_POLISH_SOLIDS){
    assert.ok(['X','Y','Z'].every(a=>Number.isFinite(b['min'+a])&&Number.isFinite(b['max'+a])&&b['min'+a]<b['max'+a]),b.id);
    const a={x:b.minX-1,y:(b.minY+b.maxY)/2,z:(b.minZ+b.maxZ)/2},c={...a,x:b.maxX+1};assert.ok(resolveZonePolishStep(a,c,'fly').blocked,b.id);
  }
});
