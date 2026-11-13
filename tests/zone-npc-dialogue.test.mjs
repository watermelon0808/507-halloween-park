import test from 'node:test';
import assert from 'node:assert/strict';
import {getZoneNpcDialogue} from '../src/zone-npc-dialogue.js';
import {WORLD_ZONE_MISSIONS} from '../src/world-zone-rules.js';
test('the seven regions have distinct day/night advice, while unrelated portals retain their own conversation',()=>{
  const text=[];for(const id of ['sky','ocean','underground','forest','academy','ancient','anime']){
    const day=getZoneNpcDialogue({zoneId:id}),night=getZoneNpcDialogue({zoneId:id},{dayMode:'night'});assert.notEqual(day.greeting,night.greeting);assert.ok(day.lines.length>=3);text.push(day.greeting);
  }assert.equal(new Set(text).size,7);assert.equal(getZoneNpcDialogue({zoneId:'sky',action:'worldPortal'}),null);
});
test('NPCs read the actual stage, collected evidence and authoritative results without revealing an uncollected case solution',()=>{
  const npc={zoneId:'ancient'},mission={id:'ancient',variant:'core',status:'active',phase:0,completed:[],notes:[],health:100,recoveryUntil:0};
  const before=JSON.stringify(mission),d=getZoneNpcDialogue(npc,{worldZone:{mission},time:10});assert.ok(!d.lines.join('').includes(WORLD_ZONE_MISSIONS.ancient.targets[0].text));assert.equal(JSON.stringify(mission),before,'conversation never grants progress');
  mission.notes=['已经调查的私人证词'];mission.completed=['ancient-witness-0'];assert.match(getZoneNpcDialogue(npc,{worldZone:{mission}}).lines.join(''),/已经调查的私人证词/);
  const record={latest:{elapsed:42,mistakes:1,score:875},best:{score:920}};assert.match(getZoneNpcDialogue(npc,{worldZone:{signatureResults:{ancient:record}}}).lines.join(''),/875.*920/);
  const done={...mission,status:'complete',variant:'signature',profile:'night',seed:17,startedAt:1,completedAt:41,reward:{score:960},summary:{score:1160}};
  assert.match(getZoneNpcDialogue(npc,{worldZone:{mission:done}}).greeting,/成绩 1160/,'signature recap uses the same score as its authoritative record');
});
