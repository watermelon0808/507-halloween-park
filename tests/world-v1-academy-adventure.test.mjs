import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';
import {buildAcademyAdventureConfig,createAcademyAdventure,advanceAcademyAdventure,publicAcademyAdventure,interactAcademyAdventure}from'../src/world-v1/academy-adventure.js';
import {createWorldPlayer,advanceWorldPlayerToTime,startWorldAction,worldDistance}from'../src/world-v1/game-rules.js';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url))),world=read('assets/world-v1/world.json'),ids=['common','sky','ocean','underground','forest','academy','ancient','anime'],regions=ids.map(id=>read('assets/production/world-v1/regions/'+id+'/layout.json')),components=[...regions,world.practicals,world.corrections,world.seasonal,...(world.park?.components||[]).map(id=>world[id]),...(world.life?.components||[]).map(id=>world[id])].filter(Boolean),environment={colliders:components.flatMap(c=>c.colliders||[]),walkSurfaces:components.flatMap(c=>c.walkSurfaces||[])};
const layout=buildAcademyAdventureConfig({environment});let serial=0;
const make=()=>createAcademyAdventure(0,{layout});
const player=s=>createWorldPlayer('student','Student',0,s.layout.positions.start);
const hit=(s,p,targetId,element,time,extra={})=>advanceAcademyAdventure(s,p,time,environment,{elementHits:[{projectileId:'authority-projectile-'+(++serial),actionId:'cast-'+serial,actorId:p.id,targetId,element,position:{...p.position},time,...extra}]});
function courses(s,p){hit(s,p,'academy-furnace','fire',1);hit(s,p,'academy-furnace','water',2);advanceAcademyAdventure(s,p,3.3,environment);hit(s,p,'academy-conductor','water',4);hit(s,p,'academy-conductor','lightning',5);advanceAcademyAdventure(s,p,6.3,environment);assert.equal(s.stage,2);}
const input=(seq,forward,strafe,lift,yaw,sprint=false)=>({seq,forward,strafe,lift,yaw,pitch:0,sprint});

test('academy configuration validates actual paved routes, a detour around the old lesson pedestal, and all three-dimensional flight corridors',()=>{
 assert.equal(layout.available,true,layout.reason);assert.equal(layout.rings.length,3);assert.equal(layout.walks.conductor.length,4);
 const blocked=buildAcademyAdventureConfig({environment:{...environment,colliders:[{id:'closed-school',minX:-132,maxX:-128,minY:9,maxY:35,minZ:-686,maxZ:-682},...environment.colliders]}});assert.equal(blocked.available,false);assert.throws(()=>createAcademyAdventure(NaN));
});
test('fire then water creates a timed steam reaction; water alone, wrong identity and premature/future hits never complete the lesson',()=>{
 const s=make(),p=player(s);hit(s,p,'academy-furnace','water',1);assert.equal(s.stage,0);assert.equal(s.animation,null);hit(s,p,'academy-furnace','fire',2,{actorId:'another-student'});assert.equal(s.heatUntil,0);hit(s,p,'academy-furnace','fire',3);assert.ok(s.heatUntil>3);hit(s,p,'academy-furnace','water',4);assert.equal(s.animation.kind,'academy-steam');assert.equal(s.stage,0);advanceAcademyAdventure(s,p,4.5,environment);assert.equal(s.stage,0);advanceAcademyAdventure(s,p,5.3,environment);assert.equal(s.stage,1);
 const f=make();advanceAcademyAdventure(f,p,1,environment,{elementHits:[{projectileId:'future',actorId:p.id,targetId:'academy-furnace',element:'fire',time:2}]});assert.equal(f.heatUntil,0);
});
test('wet plus lightning is a genuine ordered reaction with six-second validity; fire dries the conductor',()=>{
 const s=make(),p=player(s);hit(s,p,'academy-furnace','fire',1);hit(s,p,'academy-furnace','water',2);advanceAcademyAdventure(s,p,3.3,environment);hit(s,p,'academy-conductor','lightning',4);assert.equal(s.animation,null);hit(s,p,'academy-conductor','water',5);hit(s,p,'academy-conductor','fire',6);assert.equal(s.wetUntil,0);hit(s,p,'academy-conductor','lightning',7);assert.equal(s.animation,null);hit(s,p,'academy-conductor','water',8);hit(s,p,'academy-conductor','lightning',15);assert.equal(s.animation,null);hit(s,p,'academy-conductor','water',16);hit(s,p,'academy-conductor','lightning',17);assert.equal(s.animation.kind,'academy-conduct');advanceAcademyAdventure(s,p,18.3,environment);assert.equal(s.stage,2);
});
test('standing at a lesson or casting with no shared-authority projectile hit never gives progress, and hits are consumed once',()=>{
 const s=make(),p=player(s);p.position={...s.layout.positions.furnace};p.action=startWorldAction(p,{kind:'cast',element:'fire',direction:{x:0,y:0,z:-1}},0,environment).player.action;for(let i=1;i<80;i++)advanceAcademyAdventure(s,p,i*.05,environment);assert.equal(s.heatUntil,0);assert.equal(s.stage,0);
 const a={projectileId:'once',actorId:p.id,targetId:'academy-furnace',element:'fire',time:4};advanceAcademyAdventure(s,p,4,environment,{elementHits:[a]});const until=s.heatUntil;advanceAcademyAdventure(s,p,4.1,environment,{elementHits:[a]});assert.equal(s.heatUntil,until);
});
test('actual shared broom physics can take off, pass three differently oriented rings, return, and finish a real landing before unlocking the guardian',()=>{
 const s=make();let p=player(s);courses(s,p);let time=6.3,seq=0;p.updatedAt=time;const result=startWorldAction(p,{kind:'broom'},time,environment);assert.ifError(result.error);p=result.player;
 const tick=controls=>{time+=.05;p=advanceWorldPlayerToTime(p,{...controls,seq:++seq},time,environment);advanceAcademyAdventure(s,p,time,environment);};
 while(time<8.5)tick(input(0,0,0,0,0));assert.equal(p.mode,'fly');
 function flyTo(target){let attempts=0;while(worldDistance(p.position,target)>.10&&attempts++<1400){const dx=target.x-p.position.x,dy=target.y-p.position.y,dz=target.z-p.position.z,h=Math.hypot(dx,dz),yaw=Math.atan2(-dx,-dz),forward=Math.min(1,h/(10.4*.05)),lift=Math.max(-1,Math.min(1,dy/(6.4*.05)));tick(input(0,forward,0,lift,yaw));}assert.ok(attempts<1400,JSON.stringify({target,position:p.position,blocked:p.blocked}));}
 for(const ring of s.layout.rings){flyTo({x:ring.position.x+ring.normal.x*.5,y:ring.position.y+ring.normal.y*.5,z:ring.position.z+ring.normal.z*.5});}
 assert.equal(s.ringIndex,3);assert.equal(s.stage,2);flyTo({...s.layout.positions.landing,y:s.layout.positions.landing.y+3});const landed=startWorldAction(p,{kind:'broom'},time,environment);assert.ifError(landed.error);p=landed.player;for(let i=0;i<80&&s.stage===2;i++)tick(input(0,0,0,0,0));assert.equal(p.mode,'walk');assert.equal(p.grounded,true);assert.equal(s.stage,3);assert.deepEqual(p.quest.completed,[]);
});
test('teleporting across rings, walking through them and teleporting straight to the landing cannot bypass the flight course',()=>{
 for(const condition of['teleport','walk','landing']){const s=make(),p=player(s);courses(s,p);const ring=s.layout.rings[0];p.mode=condition==='walk'?'walk':'fly';p.position={x:ring.position.x-ring.normal.x*.2,y:ring.position.y-ring.normal.y*.2,z:ring.position.z-ring.normal.z*.2};advanceAcademyAdventure(s,p,7,environment);p.position={x:ring.position.x+ring.normal.x*.2,y:ring.position.y+ring.normal.y*.2,z:ring.position.z+ring.normal.z*.2};if(condition==='teleport')p.travelEpoch=1;if(condition==='landing'){p.position={...s.layout.positions.landing};p.mode='walk';p.grounded=true;}advanceAcademyAdventure(s,p,7.1,environment);assert.equal(s.ringIndex,0);assert.equal(s.stage,2);}
});
test('guardian warning must be physically dodged before a wet-lightning counter can damage its shield; two valid counters complete the examination',()=>{
 const s=make(),p=player(s);s.stage=3;s.checkpoint={...s.layout.positions.landing};p.position={x:-116,y:10.045000076293945,z:-694};
 hit(s,p,'academy-guardian','water',1);hit(s,p,'academy-guardian','lightning',1.2);assert.equal(s.guardian.charges,0);let r=advanceAcademyAdventure(s,p,2,environment);assert(r.snapshot.telegraph);r=advanceAcademyAdventure(s,p,3.41,environment);assert(r.failure);assert.equal(s.stage,3);assert.equal(s.guardian.charges,0);
 let t=6;for(let round=0;round<2;round++){advanceAcademyAdventure(s,p,t,environment);assert(s.guardian.attack);hit(s,p,'academy-guardian','water',t+.1);p.position.x+=3;advanceAcademyAdventure(s,p,t+1.41,environment);assert(s.guardian.counterUntil>t+1.41);hit(s,p,'academy-guardian','lightning',t+1.5);assert.equal(s.guardian.charges,round+1);t+=4;}
 assert.equal(s.stage,4);assert.equal(publicAcademyAdventure(s,t).reward,'academy-apprentice');
});
test('each student has independent checkpoints, retry retains course progress, and public state excludes private hit and motion history',()=>{
 const s=make(),other=make(),p=player(s);courses(s,p);assert.equal(other.stage,0);const result=interactAcademyAdventure(s,p,'academy-retry',7,environment);assert(result.failure?.checkpoint);assert.equal(s.stage,2);assert.equal(s.ringIndex,0);const snap=publicAcademyAdventure(s,7),text=JSON.stringify(snap);assert(!text.includes('seenHits'));assert(!text.includes('previous'));snap.targets[0].position.x=999;assert.notEqual(s.layout.targets[0].position.x,999);assert.deepEqual(interactAcademyAdventure(s,p,'not-an-academy-action',8,environment),{handled:false});
});

test('remote, busy, airborne, stale and cooldown retries are rejected without changing the examination',()=>{
 for(const condition of['remote','cast','transit','ride','fly','airborne','giant','cooldown','stale','complete']){
  const s=make(),p=player(s);s.stage=3;s.updatedAt=10;s.checkpoint={...s.layout.positions.landing};s.guardian.charges=1;s.guardian.attack={id:'retained-warning',position:{...s.checkpoint},impactAt:12};p.position={...s.checkpoint};let time=10;
  if(condition==='remote')p.position={x:0,y:4.06,z:-80};
  if(condition==='cast'||condition==='transit')p.action={id:'current-action',kind:condition==='cast'?'cast':'zone-transit',endAt:11};
  if(condition==='ride')p.ride={id:'coaster'};if(condition==='fly')p.mode='fly';if(condition==='airborne')p.grounded=false;if(condition==='giant')p.giantUntil=11;if(condition==='cooldown')s.retryAt=11;if(condition==='stale')time=9;if(condition==='complete')s.stage=4;
  const before=structuredClone(s),beforePlayer=structuredClone(p),r=interactAcademyAdventure(s,p,'academy-retry',time,environment);assert.ok(r.error,condition);assert.equal(r.failure,undefined,condition);assert.deepEqual(s,before,condition+' leaves private course unchanged');assert.deepEqual(p,beforePlayer,condition+' leaves the player action unchanged');
 }
});
