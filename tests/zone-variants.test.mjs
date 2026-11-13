import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WORLD_ZONE_MISSIONS,ZONE_NPCS,ZONES,getZoneMissionSpec,getZoneMissionTargets,resolveWorldZoneStep } from '../src/world-zone-rules.js';
import { createZoneProgress,startZoneMission,interactZoneTarget,learnZoneElement,tickZoneProgress,retryZoneMission,zoneProgressSnapshot } from '../src/world-zone-state.js';
import { createZonePresentation,missionPresentation,getMissionInteraction } from '../src/world-zone-presentation.js';
import { resolveOceanStep,getOceanFloor } from '../src/ocean-rules.js';
import { resolveZonePolishStep } from '../src/zone-polish-collision.js';
import { WORLD_DETAIL_COLLIDERS } from '../src/world-details-layout.js';
import { PASSPORT_ENTRIES } from '../src/passport.js';
import { resolveBroomStep } from '../src/broom-rules.js';

function fixture(id,{profile='day',seed=123}={}) {
  const p={id:'student',name:'Student',mode:'walk',flightType:null,seated:false,travelEpoch:0,zoneProgress:createZoneProgress(),...ZONE_NPCS.find(n=>n.zoneId===id).position};
  const m=startZoneMission(p,id,100,{variant:'signature',dayMode:profile,seed});
  return {p,m,s:getZoneMissionSpec(m)};
}
const near=(p,t,mode='walk')=>Object.assign(p,t.position,{z:t.position.z+3,mode});
function cast(p,t,element,time){near(p,t);return learnZoneElement(p,element,{x:0,y:.05,z:-1},time);}
function cross(f,t,time,error=0){
  Object.assign(f.p,{x:t.position.x-t.normal.x,y:t.position.y-1+error,z:t.position.z-t.normal.z,mode:'fly',flightType:'broom'});tickZoneProgress(f.p,time);
  f.p.x+=t.normal.x*2;f.p.z+=t.normal.z*2;tickZoneProgress(f.p,time+.1);
}

test('signature is explicit and near-host validated, freezes profile and seed, and leaves nine core loops and 42 stamp kinds intact',()=>{
  const original=JSON.stringify(WORLD_ZONE_MISSIONS);
  for(const id of ['sky','ocean','underground','forest','academy','ancient','anime']){
    const f=fixture(id,{profile:'night',seed:345});assert.equal(f.m.variant,'signature');assert.equal(f.m.profile,'night');assert.equal(f.m.seed,345);
    const core={...f.p,zoneProgress:createZoneProgress()};const m=startZoneMission(core,id,100);assert.equal(getZoneMissionSpec(m),WORLD_ZONE_MISSIONS[id]);
    assert.throws(()=>startZoneMission({...f.p,x:0,y:0,z:78},id,101,{variant:'signature'}),e=>e.code==='ZONE_NPC_TOO_FAR');
  }
  assert.throws(()=>fixture('trial'),e=>e.code==='ZONE_VARIANT');
  assert.equal(JSON.stringify(WORLD_ZONE_MISSIONS),original);assert.equal(PASSPORT_ENTRIES.length,42);
  const a=fixture('ancient',{seed:10}),b=fixture('ancient',{seed:10}),c=fixture('ancient',{seed:11});
  assert.deepEqual(a.s.targets,b.s.targets);assert.notDeepEqual(a.s.targets,c.s.targets);
});

test('reverse sky rings face the real NPC approach, accept actual swept crossings and record precision separately from the one zone stamp',()=>{
  const f=fixture('sky'),rings=f.s.targets.filter(t=>t.kind==='flight'),npc=ZONE_NPCS.find(n=>n.zoneId==='sky').position;
  assert.equal(rings[0].id,'sky-ring-5');assert.equal(rings.at(-1).id,'sky-ring-0');
  const first=rings[0],n=first.normal;assert.ok((npc.x-first.position.x)*n.x+(npc.z-first.position.z)*n.z<0);
  for(const [i,t]of rings.entries())cross(f,t,102+i*2,i===0?2:0);
  assert.equal(f.m.phase,1);assert.equal(f.m.metrics.rings,6);assert.equal(f.m.metrics.centerHits,5);
  assert.ok(Math.abs(f.m.metrics.errorSum-2)<1e-8);
  const final=f.s.targets.at(-1);Object.assign(f.p,final.position,{mode:'walk'});interactZoneTarget(f.p,final.id,119);
  assert.equal(f.m.status,'complete');assert.equal(f.p.zoneProgress.signatureResults.sky.runs,1);
  assert.equal(f.m.reward.score,f.m.summary.score);assert.equal(f.m.reward.score,f.p.zoneProgress.signatureResults.sky.latest.score);
  assert.equal(f.m.summary.metrics.centerHits,5);assert.equal(f.p.zoneProgress.completed.filter(id=>id==='sky').length,1);
  const record=f.p.zoneProgress.signatureResults.sky.best;
  const m=startZoneMission(Object.assign(f.p,npc), 'sky',200,{variant:'signature',seed:8});
  const s=getZoneMissionSpec(m);for(const[i,t]of s.targets.filter(t=>t.kind==='flight').entries())cross({p:f.p,m,s},t,202+i*2,2);
  Object.assign(f.p,s.targets.at(-1).position,{mode:'walk'});interactZoneTarget(f.p,s.targets.at(-1).id,270);
  assert.equal(f.p.zoneProgress.signatureResults.sky.runs,2);assert.deepEqual(f.p.zoneProgress.signatureResults.sky.best,record);
  assert.equal(f.p.zoneProgress.completed.filter(id=>id==='sky').length,1);
});

test('reverse-sky approach and ring corridors are clear of real building and V3 solid sweeps',()=>{
  const {s}=fixture('sky'),host=ZONE_NPCS.find(n=>n.zoneId==='sky').position;
  let previous={...host,y:ZONES.sky.floor+2.5};let samples=0;
  for(const target of s.targets.filter(t=>t.kind==='flight')){
    const end={...target.position,y:target.position.y-1};
    for(const point of [{...previous,y:target.transferHeight},{...target.approach,y:target.transferHeight},target.approach,end]){
      const start={...previous},distance=Math.hypot(point.x-start.x,point.y-start.y,point.z-start.z),count=Math.ceil(distance/.5);
      for(let i=1;i<=count;i++){
        const next={x:start.x+(point.x-start.x)*i/count,y:start.y+(point.y-start.y)*i/count,z:start.z+(point.z-start.z)*i/count};
        assert.equal(resolveWorldZoneStep(previous,next,'fly').blocked,false,JSON.stringify({target:target.id,previous,next}));
        assert.equal(resolveZonePolishStep(previous,next).blocked,false,JSON.stringify({target:target.id,previous,next,layer:'V3'}));
        assert.equal(resolveBroomStep(previous,next).blocked,false,'same real broom envelope and ceiling');
        previous=next;samples++;
      }
    }
  }
  assert.ok(samples>600);
});

test('ocean escort route stays in real seawater above the floor; dropping away pauses it rather than completing by timer',()=>{
  const f=fixture('ocean'),path=f.s.escort.path;
  for(let i=1;i<path.length;i++)for(let j=0;j<=30;j++){
    const p=Object.fromEntries(['x','y','z'].map(axis=>[axis,path[i-1][axis]+(path[i][axis]-path[i-1][axis])*j/30]));
    assert.ok(p.y>=getOceanFloor(p.x,p.z)+3);
    assert.equal(resolveOceanStep(path[i-1],p,'dive').blocked,false);
    assert.equal(WORLD_DETAIL_COLLIDERS.some(b=>p.x>b.minX-.35&&p.x<b.maxX+.35&&p.z>b.minZ-.35&&p.z<b.maxZ+.35&&p.y+2>b.minY&&p.y<b.maxY),false,'guide must not overlap a real sea solid');
  }
  Object.assign(f.p,path[0],{mode:'dive'});tickZoneProgress(f.p,101);assert.ok(f.m.escort);
  const before={...f.m.escort.position};f.p.x-=20;tickZoneProgress(f.p,102);assert.equal(f.m.escort.waiting,true);assert.deepEqual(f.m.escort.position,before);
  tickZoneProgress(f.p,160);assert.equal(f.m.completed.length,0,'elapsed time without a nearby diver cannot escort');
});

test('a full ocean escort requires a same-epoch real west gate crossing, city handoff and timed pump, and preserves no private trajectory arrays',()=>{
  const f=fixture('ocean');Object.assign(f.p,f.s.escort.path[0],{mode:'dive'});let now=101;
  tickZoneProgress(f.p,now);
  while(f.m.phase===0&&now<200){Object.assign(f.p,f.m.escort.position,{mode:'dive'});now+=.1;tickZoneProgress(f.p,now);}
  assert.equal(f.m.phase,1);assert.equal(f.m.escort.completed,true);
  const handoff=f.s.targets[1];Object.assign(f.p,handoff.position,{mode:'walk'});f.p.travelEpoch++;tickZoneProgress(f.p,now+=.1);
  assert.throws(()=>interactZoneTarget(f.p,handoff.id,now+.1),e=>e.code==='ZONE_GATE_RETURN');
  Object.assign(f.p,{x:457.8,y:-40,z:-10,mode:'dive'});tickZoneProgress(f.p,now+=.1);
  const through=resolveOceanStep(f.p,{x:458.2,y:-40,z:-10},'dive');assert.equal(through.blocked,false);assert.equal(through.mode,'walk');
  Object.assign(f.p,through.position,{mode:through.mode});tickZoneProgress(f.p,now+=.1);assert.equal(f.m.escort.returned,true);
  Object.assign(f.p,handoff.position,{mode:'walk'});interactZoneTarget(f.p,handoff.id,now+=.1);assert.equal(f.m.phase,2);
  const wheel=f.s.targets.at(-1);Object.assign(f.p,wheel.position);interactZoneTarget(f.p,wheel.id,f.m.stageStartedAt+wheel.period*.6);
  assert.equal(f.m.status,'complete');assert.ok(f.p.zoneProgress.signatureResults.ocean.best);
  const publicState=zoneProgressSnapshot(f.p);assert.equal('_previous'in publicState.mission,false);assert.ok(!('trail'in(publicState.mission.escort||{})));
});

test('signature mine heat really expires, retains the brake, requires new aimed water and still settles only after the minecart ride',()=>{
  const f=fixture('underground',{profile:'night'}),[brake,cooler,ore,cart]=f.s.targets;
  Object.assign(f.p,brake.position);interactZoneTarget(f.p,brake.id,101);assert.equal(cast(f.p,cooler,'water',102),true);assert.equal(f.m.cooledUntil,130);
  tickZoneProgress(f.p,130);assert.equal(f.m.phase,1);assert.deepEqual(f.m.completed,[brake.id]);assert.equal(f.m.metrics.overheats,1);
  assert.equal(cast(f.p,cooler,'water',132),true);assert.equal(f.m.cooledUntil,160);
  Object.assign(f.p,ore.position);interactZoneTarget(f.p,ore.id,134);assert.equal(f.m.phase,3);
  Object.assign(f.p,cart.position);interactZoneTarget(f.p,cart.id,135);f.p.action={kind:'minecart-ride'};
  tickZoneProgress(f.p,f.m.vehicle.endAt-.1);assert.equal(f.m.status,'active');
  Object.assign(f.p,f.m.vehicle.path.at(-1));tickZoneProgress(f.p,f.m.vehicle.endAt);assert.equal(f.m.status,'complete');
  assert.equal(f.m.summary.metrics.coolingCycles,2);assert.equal(f.m.summary.metrics.overheats,1);
});

test('day forest beast gains trust from slow proximity and can be led on the original road; night remains a chase',()=>{
  const f=fixture('forest');for(const t of f.s.targets.slice(0,2)){Object.assign(f.p,t.position);interactZoneTarget(f.p,t.id,101);}
  const bait=f.s.targets[2];Object.assign(f.p,bait.position);interactZoneTarget(f.p,bait.id,102);let now=104;
  for(let i=0;i<50;i++){tickZoneProgress(f.p,now);now+=.1;}assert.equal(f.m.beast.trust,3);
  const activeSnapshot=zoneProgressSnapshot(f.p).mission;assert.equal('trail'in activeSnapshot.beast,false);assert.equal(activeSnapshot.beast.trust,3);
  const o=ZONES.forest.origin,route=[{x:o.x+70,z:bait.position.z},{x:o.x+70,z:o.z-45},{x:o.x+29,z:o.z-76},f.s.targets[3].position];
  for(const point of route){let count=0;while(Math.hypot(point.x-f.p.x,point.z-f.p.z)>.01&&f.m.status==='active'&&count++<1000){const dx=point.x-f.p.x,dz=point.z-f.p.z,l=Math.hypot(dx,dz),step=Math.min(.45,l);f.p.x+=dx/l*step;f.p.z+=dz/l*step;tickZoneProgress(f.p,now);now+=.1;}}
  for(let i=0;i<60&&f.m.status==='active';i++){tickZoneProgress(f.p,now);now+=.1;}
  assert.equal(f.m.status,'complete');assert.equal(f.m.summary.metrics.trust,3);
  const publicState=zoneProgressSnapshot(f.p);assert.equal('trail'in(publicState.mission.beast||{}),false);
  const night=fixture('forest',{profile:'night'});assert.equal(night.s.friendly,false);
});

test('a friendly day beast stops at 8.5m without overshooting a stationary player, keeps earning trust, and never clamps the night chase',()=>{
  const setup=profile=>{const f=fixture('forest',{profile});for(const t of f.s.targets.slice(0,2)){Object.assign(f.p,t.position);interactZoneTarget(f.p,t.id,101);}Object.assign(f.p,f.s.targets[2].position);interactZoneTarget(f.p,f.s.targets[2].id,102);return f;};
  const day=setup('day');
  for(let i=0;i<160;i++){
    tickZoneProgress(day.p,104+i*.1);
    assert.ok(Math.hypot(day.p.x-day.m.beast.position.x,day.p.y-day.m.beast.position.y,day.p.z-day.m.beast.position.z)>=8.5-1e-8,'each real tick must stop before crossing the friendly viewing gap');
  }
  assert.equal(day.m.beast.trust,3);assert.equal(day.m.health,100);assert.equal(day.m.phase,2,'proximity alone cannot replace the actual sanctuary journey');
  assert.ok(Math.abs(Math.hypot(day.p.x-day.m.beast.position.x,day.p.z-day.m.beast.position.z)-8.5)<1e-8);
  assert.equal(zoneProgressSnapshot(day.p).mission.beast.moving,false,'the real stopped beast must not publish a walking gait');
  const night=setup('night');assert.equal(zoneProgressSnapshot(night.p).mission.beast.moving,false,'windup is stationary');tickZoneProgress(night.p,104);
  assert.equal(zoneProgressSnapshot(night.p).mission.beast.moving,true,'the night hunter really advances and publishes walking');
  assert.equal('speedSamples'in night.m.beast,false,'night chase does not use the friendly speed classifier');
  assert.ok(Math.hypot(night.p.x-night.m.beast.position.x,night.p.z-night.m.beast.position.z)<8.5,'the original night hunter must continue closing past the friendly distance');
});

test('day speed classification tolerates 100–150ms walking packets at 50ms ticks, detects sustained real sprint and keeps history private',()=>{
  const run=speed=>{
    const f=fixture('forest');for(const t of f.s.targets.slice(0,2)){Object.assign(f.p,t.position);interactZoneTarget(f.p,t.id,101);}
    Object.assign(f.p,f.s.targets[2].position);interactZoneTarget(f.p,f.s.targets[2].id,102);tickZoneProgress(f.p,104);
    const x=f.p.x;let packetAt=.1,packet=0,moved=false,alarmed=false,instantaneousPeak=0;
    for(let i=1;i<=60;i++){
      const t=i*.05,before=f.p.x;if(t+1e-8>=packetAt){f.p.x=x+speed*packetAt;packetAt+=(packet++%2===0?.15:.1);}
      instantaneousPeak=Math.max(instantaneousPeak,Math.abs(f.p.x-before)/.05);tickZoneProgress(f.p,104+t);
      moved||=f.m.beast.moving;alarmed||=(f.m.beast.alarmedUntil||0)>104+t;
      if(speed===5.5)assert.equal(alarmed,false,'a normal walk must not alarm at any merged-packet tick');
    }
    const snapshot=zoneProgressSnapshot(f.p).mission.beast;assert.equal('speedSamples'in snapshot,false);assert.equal('trail'in snapshot,false);
    assert.ok(f.m.beast.speedSamples.length<=19,'the rolling history stays bounded');return{moved,alarmed,instantaneousPeak};
  };
  const walking=run(5.5);assert.ok(walking.instantaneousPeak>6.2,'the fixture contains the real burst that previously caused false sprint alarms');assert.equal(walking.moved,true);assert.equal(walking.alarmed,false);
  assert.equal(run(10).alarmed,true,'the same packet cadence must still detect a real sprint');
  const stationary=run(0);assert.equal(stationary.alarmed,false);assert.equal(stationary.moved,false);
});

test('beast legs and body bob follow real authority movement and restore the authored base pose on stopping or catching',()=>{
  const f=fixture('forest'),scene=new THREE.Scene(),base=new THREE.Quaternion().setFromEuler(new THREE.Euler(.12,.05,-.03));
  const view=createZonePresentation({scene,getTemplate:name=>{if(name!=='mission-beast')return null;const object=new THREE.Group(),leg=new THREE.Group();leg.name='authored-leg';leg.userData.mission_part='beast-leg';leg.quaternion.copy(base);object.add(leg);return object;}});
  f.m.beast={position:{x:f.p.x,y:0,z:f.p.z+8.5},startsAt:100,catchingAt:null,waiting:false,moving:true};
  view.update(f.m,104.27,f.p);const object=scene.getObjectByName('zone-objective-beast'),leg=object.getObjectByName('authored-leg');
  assert.ok(leg.quaternion.angleTo(base)>.01);assert.ok(object.position.y>0);
  f.m.beast.moving=false;view.update(f.m,104.38,f.p);assert.ok(leg.quaternion.angleTo(base)<1e-7);assert.equal(object.position.y,0);
  view.update(f.m,104.59,f.p);assert.ok(leg.quaternion.angleTo(base)<1e-7);assert.equal(object.position.y,0);
  f.m.beast.moving=true;f.m.beast.catchingAt=105;view.update(f.m,104.67,f.p);assert.ok(leg.quaternion.angleTo(base)<1e-7);assert.equal(object.position.y,0);
  view.dispose();
});

test('academy last altar needs a real water hit then lightning before expiry, and fire destroys preparation without granting progress',()=>{
  const f=fixture('academy');cast(f.p,f.s.targets[0],'fire',101);cast(f.p,f.s.targets[1],'water',102);
  const t=f.s.targets[2];assert.equal(cast(f.p,t,'lightning',103),false);assert.equal(f.m.completed.length,2);
  assert.equal(cast(f.p,t,'water',104),true);assert.equal(f.m.completed.length,2);
  assert.equal(cast(f.p,t,'lightning',111),false);assert.equal(cast(f.p,t,'water',112),true);
  assert.equal(cast(f.p,t,'fire',113),false);assert.equal(f.m.combo,null);assert.equal(cast(f.p,t,'lightning',114),false);
  cast(f.p,t,'water',115);assert.equal(cast(f.p,t,'lightning',117),true);assert.equal(f.m.status,'complete');assert.equal(f.m.summary.metrics.combos,1);
});

test('ancient round-specific testimonies actually determine the required ghost order and elemental solution',()=>{
  for(const seed of [1,2,3]){
    const f=fixture('ancient',{seed});for(const t of f.s.targets.slice(0,2)){Object.assign(f.p,t.position);interactZoneTarget(f.p,t.id,101);}
    const ghosts=f.s.targets.filter(t=>t.kind==='exorcise').sort((a,b)=>a.order-b.order);
    assert.match(f.m.notes[0],new RegExp(ghosts[0].name));
    assert.equal(cast(f.p,ghosts[2],ghosts[2].element,102),false);assert.equal(f.m.completed.length,2);
    for(const[i,t]of ghosts.entries())assert.equal(cast(f.p,t,t.element,105+i*7),true);
    assert.equal(f.m.status,'complete');assert.equal(f.m.summary.seed,seed);
  }
});

test('anime armor cannot be bypassed by a correct element; actual safe dodge opens exactly one counter hit and completes all guardians',()=>{
  const f=fixture('anime',{profile:'night'});cast(f.p,f.s.targets[0],'water',101);let now=103;
  const first=f.s.targets[1];assert.equal(cast(f.p,first,first.weakSequence[0],now),false);assert.equal(f.m.guards[first.id].hp,first.health);
  for(const t of f.s.targets.slice(1)){
    while(!f.m.completed.includes(t.id)){
      near(f.p,t);tickZoneProgress(f.p,now);const g=f.m.guards[t.id];
      now=Math.max(now+.1,g.nextAttackAt+.01);tickZoneProgress(f.p,now);const attack=f.m.encounter.attack;assert.ok(attack);
      f.p.x+=5;tickZoneProgress(f.p,attack.hitAt+.001);now=attack.hitAt+.25;
      assert.ok(g.counterUntil>now);assert.equal(cast(f.p,t,t.weakSequence[g.hits%t.weakSequence.length],now),true);
      assert.equal(g.counterUntil,0);now+=5;
    }
  }
  assert.equal(f.m.status,'complete');assert.equal(f.m.summary.metrics.counterHits,12);assert.equal(f.m.summary.metrics.dodges,12);assert.equal(f.m.health,100);
});

test('presentation uses shared variant instructions, an authored water-ghost template and reset-safe private material copies',()=>{
  const f=fixture('ocean'),scene=new THREE.Scene(),requested=[];
  const view=createZonePresentation({scene,getTemplate:name=>{requested.push(name);return new THREE.Group();}});
  view.update(f.m,100,f.p);assert.ok(requested.includes('ghost-water'));
  f.m.escort={position:{x:441,y:-47,z:-15},index:1,waiting:true};view.update(f.m,101,f.p);
  const ghost=scene.getObjectByName('zone-objective-ocean-guide');assert.ok(Math.abs(ghost.position.y+47)<.1);assert.equal(ghost.position.x,441);
  const text=missionPresentation(f.m,101,{position:new THREE.Vector3(441,-47,-15),mode:'dive'});assert.match(text.warning,/等待/);
  view.dispose();assert.equal(scene.children.length,0);
  const a=fixture('academy');a.m.phase=2;a.m.completed=a.s.targets.slice(0,2).map(t=>t.id);
  const h=missionPresentation(a.m,101);assert.match(h.action,/X 水流/);
});
