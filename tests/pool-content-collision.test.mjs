import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_ZONE_MISSIONS} from '../src/world-zone-rules.js';
import {resolveZoneEncounterStep} from '../src/world-zone-state.js';

test('authored pool mechanisms are solid while present, with clear front approach and flight above',()=>{
  for(const id of ['trial','expedition'])for(const t of WORLD_ZONE_MISSIONS[id].targets){
    const p=t.position,m={id,status:'active',completed:[],guards:{}};
    const front={...p,z:p.z+1.55},approach={...front,z:front.z+1};
    assert.equal(resolveZoneEncounterStep(approach,front,m).blocked,false,t.id+' front');
    assert.equal(resolveZoneEncounterStep(front,{...p,z:p.z-2},m).blocked,true,t.id+' sweep');
    assert.equal(resolveZoneEncounterStep({...front,y:p.y+5},{...p,y:p.y+5,z:p.z-2},m).blocked,false,t.id+' over');
    assert.equal(resolveZoneEncounterStep(front,{...p,z:p.z-2},{...m,status:'complete',completed:[t.id]}).blocked,true,'completed machinery remains solid');
    assert.equal(resolveZoneEncounterStep(front,p,null).blocked,false,'no invisible collider without a presented mission');
  }
});
