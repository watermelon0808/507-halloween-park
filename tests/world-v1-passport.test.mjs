import test from'node:test';import assert from'node:assert/strict';
import{recordVisitorProgress,visitorRegion}from'../src/world-v1/region-location.js';
import{passportEntries}from'../src/world-v1/visitor-map.js';
test('the lake and all shared shore stops do not grant unrelated regional visits',()=>{
 for(const[x,y,z]of[[62,4,-235],[0,8,-330],[-128,8,-355],[0,8,-455],[150,8,-330],[-172,8,-293]]){
  const p={position:{x,y,z}};recordVisitorProgress(p);assert.equal(visitorRegion(p.position),'common');assert.deepEqual(p.visitedRegions,['common']);
 }
 for(const[id,position]of Object.entries({forest:{x:-280,y:8,z:-350},ancient:{x:300,y:4,z:-380},academy:{x:-130,y:10,z:-675},anime:{x:230,y:4,z:-690},sky:{x:100,y:100,z:-820},ocean:{x:350,y:-38,z:-90},underground:{x:-260,y:-50,z:-575}}))assert.equal(visitorRegion(position),id);
});
test('passport separates physically visited zones, accepted quests and completed stamps',()=>{
 const p={position:{x:-280,y:8,z:-350},quest:{completed:['academy'],active:{regionId:'ocean'}}};recordVisitorProgress(p);
 assert.equal(visitorRegion(p.position),'forest');const data=passportEntries(p);
 for(const[id,state]of[['forest','visited'],['academy','complete'],['ocean','active'],['ancient','unvisited']])assert.equal(data.stamps.find(r=>r.id===id).state,state);
 assert.equal(data.stampCount,1);assert.equal(p.visitedRegions.length,1);recordVisitorProgress(p);assert.equal(p.visitedRegions.length,1);
});
test('classroom guest goals count distinct actual meetings, include native interactions and never grant all one hundred',()=>{
 const p={position:{x:0,y:4,z:50},guestGreetings:['kiki','kiki','sophie'],souvenirs:['noface-ticket']};recordVisitorProgress(p);recordVisitorProgress(p);
 assert.equal(p.souvenirs.filter(id=>id==='guest-journal-3').length,1);assert.ok(!p.souvenirs.includes('guest-journal-8'));
 const d=passportEntries(p,{paradeCast:{characters:[{id:'noface'},{id:'kiki'},{id:'sophie'},{id:'san'}]}});assert.equal(d.guests.filter(g=>g.seen).length,3);assert.equal(d.guests.find(g=>g.id==='san').seen,false);assert.ok(d.rewards.find(r=>r.id==='guest-journal-3').collected);assert.ok(d.rewards.find(r=>r.id==='lake-duet').hint.includes('同学'));
});
