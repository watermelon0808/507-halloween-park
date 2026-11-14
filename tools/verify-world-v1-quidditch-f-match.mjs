import fs from 'node:fs';import assert from 'node:assert/strict';
import {createWorldV1Server}from'../world-v1-server.mjs';
import {createWorldPlayer,startWorldAction,advanceWorldPlayer,worldDistance}from'../src/world-v1/game-rules.js';
import {getWorldEnvironment}from'../src/world-v1/environment.js';
import {buildQuidditchFConfig,createQuidditchF,commandQuidditchF,advanceQuidditchF}from'../src/world-v1/quidditch-f.js';
const folder='assets/production/world-v1/quidditch-f',layout=JSON.parse(fs.readFileSync(folder+'/layout.json'));
const server=await createWorldV1Server({port:0,host:'127.0.0.1'});let api;try{api=await fetch(`http://127.0.0.1:${server.port}/api/world`).then(r=>r.json());}finally{await server.close();}
const base={colliders:[...api.worldColliders.filter(c=>!c.id.startsWith('quidditch-f:')),...layout.colliders],walkSurfaces:[...api.walkSurfaces.filter(c=>!c.id.startsWith('quidditch-f:')),...layout.walkSurfaces],dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces},environment=getWorldEnvironment(base,'night');
const config=buildQuidditchFConfig({environment,layout});assert.ok(config.available,config.reason);const state=createQuidditchF(0,{config}),players=new Map();let p=createWorldPlayer('whole-world-pilot','实景飞行试飞员',0,config.landing);players.set(p.id,p);
assert.ok(!commandQuidditchF(state,p,{action:'join',team:'amber',role:'seeker'},0,{players,environment}).error);
assert.ok(!commandQuidditchF(state,p,{action:'start'},0,{players,environment}).error);
p=startWorldAction(p,{kind:'broom'},0,environment).player;let passed=false;const events=[],blocked=new Map();
for(let i=1;i<=1400;i++){
 const time=i*.05,target=passed?config.center:config.entryGate,dx=target.x-p.position.x,dz=target.z-p.position.z,dy=target.y-p.position.y;
 const input={seq:i,forward:Math.hypot(dx,dz)>.7?Math.min(1,Math.hypot(dx,dz)/6):0,strafe:0,lift:Math.abs(dy)>.4?Math.max(-1,Math.min(1,dy/4)):0,yaw:Math.atan2(-dx,-dz),pitch:0,sprint:false};
 p=advanceWorldPlayer(p,input,.05,time,environment);if(p.blocked)blocked.set(p.blocked,(blocked.get(p.blocked)??0)+1);players.set(p.id,p);if(worldDistance(p.position,config.entryGate)<3)passed=true;
 events.push(...advanceQuidditchF(state,{time,players,environment}).events);
}
const bots=state.slots.filter(q=>q.npc).map(q=>({id:q.id,entered:q.entered,tookOff:q.tookOff,mode:q.mode,position:q.position,blocked:q.body.blocked,passedEntry:q.passedEntry}));
const report={passed:false,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,simulatedSeconds:70,pilot:{entered:p.quidditch.entered,tookOff:p.quidditch.tookOff,position:p.position,blocked:[...blocked]},bots,scores:state.scores,throws:events.filter(e=>e.kind==='throw').length,goals:events.filter(e=>e.kind==='goal').length,scope:'Authority rule simulation using the actual current whole-world night colliders/walk surfaces plus the new Blender stadium, real shared player takeoff/flight physics, one pilot and five physical HP substitutes; not a browser or Internet playtest.'};
try{assert.ok(p.quidditch.entered&&p.quidditch.tookOff);assert.ok(bots.every(q=>q.entered&&q.tookOff));assert.ok(report.throws>0);assert.ok(report.goals>0);report.passed=true;}finally{fs.writeFileSync(folder+'/actual-world-match-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
