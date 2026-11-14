import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createWorldNPCs} from '../src/world-v1/npcs.js';
import {createWorldPlayer,createWorldAction,advanceWorldPlayerToTime,startWorldAction,worldDistance,normalizeWorldDirection} from '../src/world-v1/game-rules.js';
import {getWaterVolume} from '../src/world-v1/terrain-rules.js';
import {buildDistinctRegionChallengeConfig,createDistinctRegionChallenge,advanceDistinctRegionChallenge,publicDistinctRegionChallenge} from '../src/world-v1/distinct-region-challenges.js';

const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),layouts=Object.fromEntries(['common','sky','forest','underground','ocean','academy','ancient','anime'].map(id=>[id,world.regions[id]??world.regions.find?.(r=>r.id===id)])),components=[...Object.values(layouts),...(world.park?.components??[]).map(id=>world[id]),world.practicals,world.corrections,world.seasonal].filter(Boolean),environment={colliders:components.flatMap(c=>c.colliders??[]),walkSurfaces:components.flatMap(c=>c.walkSurfaces??[])},npcs=createWorldNPCs({layouts});
const config={npcs,environment},make=region=>createDistinctRegionChallenge(region,0,config),input=(seq,yaw,forward=0,lift=0)=>({seq,yaw,pitch:0,forward,strafe:0,lift,sprint:false});

test('all three default mechanisms have actual terrain/architecture and water validation, while unsupported or impossible layouts do not silently open',()=>{
 for(const region of['underground','ocean','anime']){const s=make(region);assert.equal(s.layout.available,true,s.layout.reason);assert.equal(s.layout.targets.length,3);}
 const sea=make('ocean');assert.deepEqual(sea.layout.targets.map(t=>t.depth),[31,23,14]);assert(sea.layout.targets.every(t=>getWaterVolume(t.position)?.id==='bay'));
 assert.equal(createDistinctRegionChallenge('forest',0,config),null);
 assert.equal(buildDistinctRegionChallengeConfig('ocean',{...config,targets:[{position:[350,-30,-90]},{position:[351,-30,-90]},{position:[352,-30,-90]}]}).available,false,'air dome is not water');
});

test('real shared walking physics can wait out three lava warnings and cross every gate without an E press',()=>{
 const s=make('underground');let p=createWorldPlayer('runner','Runner',0,s.checkpoint),time=0,result;
 for(let step=1;step<1600&&s.stage<3;step++){
  time=step*.05;const t=publicDistinctRegionChallenge(s,time).targets[s.stage],distance=t.position.x-p.position.x,enoughSafeTime=t.hazard.phase==='safe'&&t.hazard.secondsRemaining>Math.max(0,distance)/3.8+.15,forward=distance<2.5&&!enoughSafeTime?0:1;
  p=advanceWorldPlayerToTime(p,input(step,-Math.PI/2,forward),time,environment);result=advanceDistinctRegionChallenge(s,p,time,environment);assert(!result.failure,JSON.stringify({time,position:p.position,stage:s.stage,target:t,forward,failure:result.failure}));
 }
 assert.equal(s.stage,3);assert(result.completed);assert.deepEqual(p.quest.completed,[],'the helper never grants the region stamp itself');
});

test('lava is a real timed hazard and friendly failure retains cleared progress and a validated safe checkpoint',()=>{
 const s=make('underground'),first=s.layout.targets[0],p=createWorldPlayer('hit','Hit',0,first.position);let result=advanceDistinctRegionChallenge(s,p,2,environment);assert(result.failure?.checkpoint);assert.equal(s.stage,0);assert.equal(s.failures,1);
 const saved=createDistinctRegionChallenge('underground',0,{...config,stage:1});saved.checkpoint={...saved.layout.targets[0].checkpoint};p.position={...saved.layout.targets[1].position};result=advanceDistinctRegionChallenge(saved,p,12.1,environment);assert(result.failure);assert.equal(result.stage,1);assert.equal(result.failure.checkpoint.x,saved.layout.targets[0].checkpoint.x);
});

test('standing in a gate, teleporting across it, or flying does not count as physically walking through',()=>{
 for(const mode of['teleport','fly','stationary']){const s=make('underground'),g=s.layout.targets[0],p=createWorldPlayer(mode,mode,0,{...g.position,x:g.position.x-.5});advanceDistinctRegionChallenge(s,p,3,environment);if(mode==='teleport'){p.position.x+=1;p.travelEpoch=1;}else if(mode==='fly'){p.mode='fly';p.position.x+=1;}for(let i=1;i<=20;i++)advanceDistinctRegionChallenge(s,p,3+i*.05,environment);assert.equal(s.stage,0);}
});

test('real shared dive physics follows the wet-airlock route through three gates at three actual depths',()=>{
 const s=make('ocean');let p=createWorldPlayer('diver','Diver',0,{x:269,y:-38,z:-90}),step=0;p.mode='dive';p.grounded=false;
 for(const gate of s.layout.targets){const end={x:gate.position.x+gate.normal.x*.8,y:gate.position.y+gate.normal.y*.8,z:gate.position.z+gate.normal.z*.8};
  while(worldDistance(p.position,end)>.06&&step<1800){step++;const offset={x:end.x-p.position.x,y:end.y-p.position.y,z:end.z-p.position.z},d=normalizeWorldDirection(offset),speed=Math.min(1,worldDistance(p.position,end)/.13),yaw=Math.atan2(-d.x,-d.z),forward=Math.hypot(d.x,d.z)*speed,lift=d.y*2.6/1.9*speed;p=advanceWorldPlayerToTime(p,input(step,yaw,forward,lift),step*.05,environment);advanceDistinctRegionChallenge(s,p,step*.05,environment);}
 }
 assert.equal(s.stage,3);assert.equal(p.mode,'dive');assert(getWaterVolume(p.position));
});

test('dry walking, surface-only swim mode, reverse crossing and a teleport cannot collect the deep gates',()=>{
 for(const mode of['walk','swim','teleport','reverse']){const s=make('ocean'),g=s.layout.targets[0],sign=mode==='reverse'?1:-1,p=createWorldPlayer(mode,mode,0,{x:g.position.x+g.normal.x*.3*sign,y:g.position.y+g.normal.y*.3*sign,z:g.position.z+g.normal.z*.3*sign});p.mode=['walk','swim'].includes(mode)?mode:'dive';advanceDistinctRegionChallenge(s,p,1,environment);p.position={x:g.position.x-g.normal.x*.3*sign,y:g.position.y-g.normal.y*.3*sign,z:g.position.z-g.normal.z*.3*sign};if(mode==='teleport')p.travelEpoch=1;advanceDistinctRegionChallenge(s,p,1.1,environment);assert.equal(s.stage,0);}
});

function aimedPlayer(s,index,start,element=s.layout.targets[index].element){const p=createWorldPlayer('mage','Mage',0,s.checkpoint),t=publicDistinctRegionChallenge(s,start+1.2).targets[index],direction=normalizeWorldDirection({x:t.position.x-p.position.x,y:t.position.y-p.position.y-1.3,z:t.position.z-p.position.z});return startWorldAction(p,{kind:'cast',element,direction},start,environment).player;}

test('actual cast windups, travel time, live aiming and correct elements are required for all three Blender-template spirits',()=>{
 const s=make('anime');for(let i=0;i<3;i++){const start=i*2.5,p=aimedPlayer(s,i,start);let result=advanceDistinctRegionChallenge(s,p,start+.3,environment);assert.equal(result.stage,i,'windup cannot hit');result=advanceDistinctRegionChallenge(s,p,start+(i===0?1.2:1.4),environment);assert.equal(result.stage,i+1);assert(!result.failure);}
 assert.equal(s.stage,3);assert(publicDistinctRegionChallenge(s,7).targets.every(t=>t.completed));
});

test('wrong direction, wrong element and an actual occluding world collider do not award a spirit hit',()=>{
 for(const condition of['aim','element','wall']){const s=make('anime'),p=aimedPlayer(s,0,0,condition==='element'?'water':'fire');if(condition==='aim')p.action.direction={x:0,y:0,z:1};const blocked={...environment,colliders:[{id:'real-test-wall',minX:201,maxX:202,minY:3,maxY:8,minZ:-658,maxZ:-653},...environment.colliders]};advanceDistinctRegionChallenge(s,p,1.2,condition==='wall'?blocked:environment);assert.equal(s.stage,0);}
});

test('a visible 1.2-second enemy warning can be dodged; ignoring it causes a friendly checkpoint failure',()=>{
 for(const dodge of[false,true]){const s=make('anime'),p=createWorldPlayer('warning','Warning',0,s.checkpoint);let r=advanceDistinctRegionChallenge(s,p,2,environment);assert.equal(r.snapshot.telegraph.impactAt,3.2);if(dodge)p.position.x+=2;r=advanceDistinctRegionChallenge(s,p,3.21,environment);assert.equal(!!r.failure,!dodge);assert.equal(s.stage,0);}
});

test('voluntary transit cancels all three regional challenges before hazards or arriving hits can resolve',()=>{
 for(const regionId of['underground','ocean','anime']){
  const s=make(regionId),p=createWorldPlayer('leaving','Leaving',0,s.checkpoint);p.quest.active={regionId,stage:0,total:3,startedAt:0};
  if(regionId==='anime'){advanceDistinctRegionChallenge(s,p,2,environment);assert(s.attack);}
  else if(regionId==='underground')p.position={...s.layout.targets[0].position};
  p.action=createWorldAction('zone-transit',2,{windup:3,active:2,recovery:.7});
  const r=advanceDistinctRegionChallenge(s,p,3.21,environment,{elementHits:[{actorId:p.id,targetId:s.layout.targets[0].id,projectileId:'arriving-at-exit',element:'fire'}]});
  assert.equal(r.cancelled,true);assert.equal(r.failure,null);assert.equal(p.quest.active,null);assert.equal(s.stage,0);assert.equal(s.failures,0);assert.equal(s.attack,null);assert.equal(s.previous,null);assert.equal(s.nextAttackAt,Infinity);assert.deepEqual(s.consumedCasts,[]);assert.deepEqual(p.quest.completed,[]);
 }
});

test('public challenge state is detached and contains only visible targets/progress, never private movement or cast history',()=>{
 const s=make('anime'),p=aimedPlayer(s,0,0);advanceDistinctRegionChallenge(s,p,1.2,environment);const snap=publicDistinctRegionChallenge(s,1.2),encoded=JSON.stringify(snap);assert(!encoded.includes('previous'));assert(!encoded.includes('consumedCasts'));snap.targets[0].position.x=999;assert.notEqual(publicDistinctRegionChallenge(s,1.2).targets[0].position.x,999);assert.doesNotThrow(()=>advanceDistinctRegionChallenge(s,p,NaN,environment));
 const mine=make('underground'),m=publicDistinctRegionChallenge(mine,3);m.targets[0].normal.x=999;m.targets[0].checkpoint.x=999;assert.equal(mine.layout.targets[0].normal.x,1);assert.notEqual(mine.layout.targets[0].checkpoint.x,999);
});
