import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {WORLD_LIMITS,WORLD_SPAWN,createWorldPlayer,changeWorldAppearance,validateWorldInput,startWorldAction,advanceWorldPlayer,getWorldActionState,getWorldSurface,getRideSeatPose,worldPathLength,getBeijingDayMode,getNightFireworkSlot,traceWorldRay,getWorldCollidersInBounds} from '../src/world-v1/game-rules.js';
import {WORLD_REGION_TASKS,createWorldNPCs,interactWorldNPC,advanceWorldQuest,applyWorldTransit} from '../src/world-v1/npcs.js';
const epoch=1.79e9,input=(seq=1,values={})=>({seq,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false,...values});
test('input accepts only bounded finite controls and safe monotonic sequence values',()=>{
  for(const changes of [{yaw:NaN},{pitch:Infinity},{forward:2},{lift:'1'},{sprint:1},{seq:-1},{seq:2**54}])assert.equal(validateWorldInput(input(1,changes)),null);
  assert.ok(Math.abs(validateWorldInput(input(1,{yaw:Math.PI*4})).yaw)<1e-12);
});
test('epoch clock preserves action phases, moving aim and horizontal movement during all five casts',()=>{
  for(const element of ['fire','water','lightning','ice','shadow']){
    let p=createWorldPlayer('a','A',epoch),result=startWorldAction(p,{kind:'cast',element,direction:{x:0,y:0,z:-1}},epoch);assert.ok(!result.error);p=result.player;const a=p.action;
    for(const [time,phase]of[[epoch+.017,'windup'],[a.effectAt+.123,'active'],[a.recoverAt+.057,'recovery']]){const old=p.position.x;p=advanceWorldPlayer(p,input(1,{strafe:1,yaw:.4,pitch:.2}),.05,time);assert.equal(getWorldActionState(p.action,time).phase,phase);assert.ok(p.position.x>old);assert.ok(Math.abs(p.action.direction.y-Math.sin(.2))<1e-8);assert.ok(time-a.startAt<4);}
    const old=structuredClone(p);assert.deepEqual(advanceWorldPlayer(p,input(2,{forward:1}),.05,p.updatedAt),old);assert.deepEqual(advanceWorldPlayer(p,input(2,{forward:1}),4,p.updatedAt+4),old);
  }
});
test('jump has anticipation, a sampled arc, landing and recovery without locking sideways control',()=>{
  let p=startWorldAction(createWorldPlayer('j','J',epoch),{kind:'jump'},epoch).player;
  p=advanceWorldPlayer(p,input(1,{strafe:1}),.05,epoch+.1);assert.equal(p.position.y,4);p=advanceWorldPlayer(p,input(2,{strafe:1}),.05,epoch+.32);assert.ok(p.position.y>4.8);assert.ok(Math.abs(p.position.x-WORLD_LIMITS.walkSpeed*.1)<1e-8);
  for(let i=1;i<=25;i++)p=advanceWorldPlayer(p,input(2+i),.05,epoch+.32+i*.05);assert.equal(p.position.y,4);assert.equal(p.action,null);assert.equal(p.grounded,true);
});
test('fairy appearance hovers by default, flies under shared collision rules and restores walking when removed',()=>{
  const env={colliders:[{id:'wall',minX:1,maxX:2,minZ:-90,maxZ:90,minY:3,maxY:20}]};
  let p=createWorldPlayer('fairy','Fairy',epoch);
  changeWorldAppearance(p,{character:'class-fairy'});
  assert.ok(startWorldAction(p,{kind:'broom'},epoch).error);
  assert.ok(startWorldAction(p,{kind:'jump'},epoch).error);
  const step=(seq,changes={})=>{p=advanceWorldPlayer(p,input(seq,changes),.05,epoch+seq*.05,env);};
  step(1);
  const hover=p.position.y;
  assert.equal(p.mode,'fly');assert.ok(hover>4.4);assert.equal(p.grounded,false);
  step(2);assert.equal(p.position.y,hover);
  for(let i=3;i<13;i++)step(i,{lift:1,strafe:1});
  assert.ok(p.position.y>hover+2);assert.ok(p.position.x<.66);
  for(let i=13;i<45;i++)step(i,{lift:-1});
  assert.ok(Math.abs(p.position.y-hover)<.01);
  changeWorldAppearance(p,{character:'class-nana'});
  for(let i=45;i<60;i++)step(i);
  assert.equal(p.mode,'walk');assert.equal(p.grounded,true);assert.equal(p.position.y,4);
  assert.ok(startWorldAction(p,{kind:'jump'},p.updatedAt).player.action);
});
test('region AABBs stop swept movement and a real authored deck supports feet',()=>{
  const env={colliders:[{id:'thin-wall',minX:-1,maxX:1,minZ:-81.1,maxZ:-81,minY:3,maxY:10}],walkSurfaces:[]};let p=createWorldPlayer('c','C',epoch);for(let i=1;i<=20;i++)p=advanceWorldPlayer(p,input(i,{forward:1}),.05,epoch+i*.05,env);assert.ok(p.position.z>-80.66);assert.equal(p.blocked,'thin-wall');
  const surface={id:'deck',gameVertices:[[-2,4.4,-78],[2,4.4,-78],[2,4.4,-85],[-2,4.4,-85]]};p=createWorldPlayer('d','D',epoch);p=advanceWorldPlayer(p,input(),.05,epoch+.05,{walkSurfaces:[surface]});assert.ok(Math.abs(p.position.y-4.4)<1e-8);assert.equal(getWorldSurface(p.position,{walkSurfaces:[surface]}).id,'deck');
});
test('takeoff/landing use real phase contact, descent starts immediately and steering remains live',()=>{
  let p=createWorldPlayer('b','B',epoch);p=startWorldAction(p,{kind:'broom'},epoch).player;
  for(let i=1;i<=45;i++)p=advanceWorldPlayer(p,input(i),.05,epoch+i*.05);assert.equal(p.mode,'fly');assert.ok(p.position.y>5.5);
  const time=epoch+2.3;p=startWorldAction(p,{kind:'broom'},time).player;assert.equal(p.action.kind,'broom-land');const y=p.position.y;p=advanceWorldPlayer(p,input(46,{strafe:.2}),.05,time+.05);assert.ok(p.position.y<y);assert.ok(p.position.x>0);assert.equal(p.mode,'fly');assert.ok(p.action.effectAt>time+.05);
  let contact=null;for(let i=2;i<=40;i++){p=advanceWorldPlayer(p,input(46+i),.05,time+i*.05);if(p.action?.groundContact&&!contact)contact={time:time+i*.05,effectAt:p.action.effectAt};}assert.ok(contact);assert.ok(Math.abs(contact.time-contact.effectAt)<.001);assert.equal(p.mode,'walk');assert.equal(p.position.y,4);
});
test('main-park broom transitions are shorter and land on the same validated ground',()=>{
  const env={quickParkActions:true};
  const initial=createWorldPlayer('pilot','Pilot',epoch);
  let player=startWorldAction(initial,{kind:'broom'},epoch,env).player;
  assert.ok(player.action.effectAt>epoch&&player.action.effectAt<epoch+.56);
  for(let i=1;i<=26;i++)player=advanceWorldPlayer(player,input(i),.05,epoch+i*.05,env);
  assert.equal(player.mode,'fly');
  assert.equal(player.action,null);
  assert.ok(player.position.y>initial.position.y+1.59);
  const landing=epoch+1.35;
  player=startWorldAction(player,{kind:'broom'},landing,env).player;
  for(let i=1;i<=20;i++)player=advanceWorldPlayer(player,input(26+i),.05,landing+i*.05,env);
  assert.equal(player.mode,'walk');
  assert.equal(player.action,null);
  assert.deepEqual(player.position,initial.position);
});
test('broom ground contact commits the safe slide against a wall and never restores the rejected target',()=>{
  const env={quickParkActions:true,colliders:[{id:'landing-wall',minX:.8,maxX:1.4,minY:3,maxY:9,minZ:-110,maxZ:-70}]};
  const initial=createWorldPlayer('pilot','Pilot',epoch,{x:0,y:4.1,z:-80});initial.mode='fly';initial.grounded=false;
  let player=startWorldAction(initial,{kind:'broom'},epoch,env).player,contact;
  for(let i=1;i<=30;i++){
    player=advanceWorldPlayer(player,input(i,{strafe:1,forward:1,sprint:true}),.05,epoch+i*.05,env);
    assert.ok(player.position.x<.450001);
    if(player.action?.groundContact){
      assert.equal(player.position.x,player.action.target.x);
      assert.equal(player.position.z,player.action.target.z);
      assert.ok(Math.abs(player.position.y-player.action.target.y)<.012);
      contact??=player.position;
    }
  }
  assert.ok(contact);
  assert.equal(player.mode,'walk');
  assert.ok(Math.abs(player.position.y-getWorldSurface(player.position,env).height)<.012);
  assert.equal(player.action,null);
});
test('authored broom stays grounded through mounting, eases upward, and completes dismount from actual contact',()=>{
  const env={quickParkActions:true,authoredBroom:true};
  const initial=createWorldPlayer('pilot','Pilot',epoch);
  let player=startWorldAction(initial,{kind:'broom'},epoch,env).player;
  const takeoff=player.action;
  assert.equal(takeoff.authoredBroom,true);
  assert.ok(Math.abs(takeoff.effectAt-epoch-.96)<1e-5);
  let beforeRise=null,earlyRise=null;
  for(let i=1;i<=84;i++){
    const time=epoch+i*.02;
    player=advanceWorldPlayer(player,input(i,{forward:1}),.02,time,env);
    if(time<takeoff.effectAt)beforeRise=player;
    if(i===50)earlyRise=player;
  }
  assert.deepEqual(beforeRise.position,initial.position);
  assert.equal(beforeRise.mode,'walk');
  assert.equal(earlyRise.mode,'fly');
  assert.ok(earlyRise.position.y>initial.position.y&&earlyRise.position.y-initial.position.y<.04);
  assert.equal(player.action,null);
  assert.ok(player.position.z<initial.position.z-2);
  assert.ok(Math.abs(player.position.y-initial.position.y-1.6)<1e-5);
  const landing=epoch+1.70,approachZ=player.position.z;
  player=startWorldAction(player,{kind:'broom'},landing,env).player;
  let contact=null;
  for(let i=1;i<=90;i++){
    const time=landing+i*.02;
    player=advanceWorldPlayer(player,input(84+i,{forward:1,sprint:true}),.02,time,env);
    if(player.action?.groundContact){
      contact??={...player.position};
      assert.deepEqual(player.position,contact);
      assert.equal(player.mode,'walk');
      assert.ok(Math.abs(player.action.endAt-player.action.effectAt-.68)<1e-5);
    }
  }
  assert.ok(contact.z<approachZ-.5);
  assert.equal(contact.y,initial.position.y);
  assert.equal(player.action,null);
  assert.ok(player.position.z<contact.z-.5);
});
test('giant checks actual 3x avatar height and flight is blocked inside dry ocean city',()=>{
  const p=createWorldPlayer('g','G',epoch);assert.ok(startWorldAction(p,{kind:'giant'},epoch,{colliders:[{id:'ceiling',minX:-2,maxX:2,minZ:-82,maxZ:-78,minY:8,maxY:9}]}).error);
  const city=createWorldPlayer('o','O',epoch,{x:350,y:-38,z:-90});assert.ok(startWorldAction(city,{kind:'broom'},epoch).error);
});
test('continuous flight uses lift and water supports actual diving',()=>{
  let p=createWorldPlayer('f','F',epoch,{x:100,y:110,z:-820});p.mode='fly';for(let i=1;i<=10;i++)p=advanceWorldPlayer(p,input(i,{forward:1,lift:1}),.05,epoch+i*.05);assert.ok(Math.abs(p.position.z-(-820-WORLD_LIMITS.flySpeed*.5))<1e-8);assert.ok(Math.abs(p.position.y-(110+WORLD_LIMITS.flyLiftSpeed*.5))<1e-8);
  p=createWorldPlayer('w','W',epoch,{x:50,y:-2,z:-345});p.mode='dive';p=advanceWorldPlayer(p,input(1,{lift:-1}),.05,epoch+.05);assert.equal(p.mode,'dive');assert.ok(p.position.y<-2);
});
test('ride samples interpolate the real foot/eye and shortest quaternion with native looping',()=>{
  const sample=(time,x,rotation=[0,0,0,1])=>({time,foot:[x,4,0],eye:[x,5.6,0],rotation,forward:[0,0,-1],up:[0,1,0]});const ride={duration:2,seats:[{index:0,samples:[sample(0,0),sample(1,10),sample(2,0,[0,0,0,-1])]}]};
  assert.equal(getRideSeatPose(ride,0,.5).position.x,5);assert.equal(getRideSeatPose(ride,0,2.5).position.x,5);assert.equal(getRideSeatPose(ride,0,.5).eye.y,5.6);assert.equal(getRideSeatPose({},0,1),null);
  assert.equal(worldPathLength([{x:0,y:0,z:0},{x:3,y:0,z:4}]),5);
});
test('Beijing day/night and deterministic hourly nighttime fireworks use seconds',()=>{
  const t=Date.parse('2026-11-13T12:00:07Z')/1000;assert.equal(getBeijingDayMode(t),'night');assert.equal(getBeijingDayMode(t,'day'),'day');assert.deepEqual(getNightFireworkSlot(t),getNightFireworkSlot(t+.5));assert.equal(getNightFireworkSlot(t+100),null);assert.equal(getNightFireworkSlot(Date.parse('2026-11-13T04:00:07Z')/1000),null);
});
test('NPCs derive authored markers and proximity; forest no longer accepts the old click sequence',()=>{
  const layouts={};for(const id of ['sky','forest','underground','ocean','academy','ancient','anime'])layouts[id]=JSON.parse(fs.readFileSync(new URL(`../assets/production/world-v1/regions/${id}/layout.json`,import.meta.url)));
  const npcs=createWorldNPCs({layouts}),host=npcs.find(n=>n.id==='forest-host'),core=npcs.find(n=>n.id==='forest-core');let p=createWorldPlayer('q','Q',epoch,host.position);p=interactWorldNPC(p,host,'start',epoch).player;assert.equal(p.quest.active.total,4);assert.ok(interactWorldNPC(p,core,'step:root',epoch+1).error);p.position={...core.position};assert.ok(interactWorldNPC(p,core,'step:root',epoch+1).error);p=advanceWorldQuest(p,epoch+2,npcs);assert.equal(p.quest.active.stage,0);
  assert.equal(npcs.filter(n=>n.role==='wind-ring').length,6);assert.equal(npcs.filter(n=>n.role==='lesson').length,3);
});
test('travel applies only after its visible preparation and transition, and clears flight/fishing',()=>{
  let p=createWorldPlayer('t','T',epoch,{x:100,y:110,z:-820});p.mode='fly';p.fishing={phase:'waiting'};p.action={kind:'zone-transit',startAt:epoch,effectAt:epoch+3,recoverAt:epoch+5,endAt:epoch+5.7,target:{...WORLD_SPAWN}};
  assert.equal(applyWorldTransit(p,epoch+4.9).position.y,110);p=applyWorldTransit(p,epoch+5);assert.deepEqual(p.position,WORLD_SPAWN);assert.equal(p.mode,'walk');assert.equal(p.ride,null);assert.equal(p.fishing,null);assert.equal(p.action.applied,true);
});
test('retained ancient marker mission completes only in order; other regions use physical challenges',()=>{
  const layouts={};for(const id of Object.keys(WORLD_REGION_TASKS))layouts[id]=JSON.parse(fs.readFileSync(new URL(`../assets/production/world-v1/regions/${id}/layout.json`,import.meta.url)));const npcs=createWorldNPCs({layouts});
  for(const[regionId,task]of Object.entries(WORLD_REGION_TASKS).filter(([id])=>id==='ancient')){
    const host=npcs.find(n=>n.id===regionId+'-host');let time=epoch,p=createWorldPlayer(regionId,regionId,time,host.position);p=interactWorldNPC(p,host,'start',time).player;
    while(p.quest.active.stage<p.quest.active.total){const stage=p.quest.active.stage;time+=5;p.action=null;
      const n=npcs.find(n=>n.markerId===task.sequence[stage]);p.position={...n.position};p=interactWorldNPC(p,n,'deliver',time).player;assert.ok(p.action);p=advanceWorldQuest(p,p.action.effectAt+.01,npcs);
      assert.equal(p.quest.active.stage,stage+1,regionId);
    }
    p.action=null;p.position={...host.position};p=interactWorldNPC(p,host,'finish',time+5).player;assert.ok(p.quest.completed.includes(regionId));assert.equal(p.quest.active,null);
  }
});
test('directed skills hit actual solid rays and downward ground before their full range',()=>{
  const origin={x:0,y:5.3,z:-80},env={colliders:[{id:'wall',minX:-2,maxX:2,minY:4,maxY:8,minZ:-85,maxZ:-84}]};const hit=traceWorldRay(origin,{x:0,y:0,z:-1},22,env);assert.equal(hit.id,'wall');assert.equal(hit.distance,4);assert.ok(traceWorldRay(origin,{x:0,y:-1,z:0},22,{}).distance<2);
});
test('immutable spatial index retains cross-cell vertical solids and ray hits while discarding distant boxes',()=>{
  const colliders=Array.from({length:100},(_,i)=>({id:'far'+i,minX:200+i,maxX:201+i,minY:0,maxY:2,minZ:200,maxZ:201}));colliders.push({id:'cross-cell',gameBounds:{minX:15.8,maxX:16.2,minY:15.8,maxY:16.2,minZ:-.2,maxZ:.2}});
  const bounds={minX:15.9,maxX:16.3,minY:16,maxY:17.8,minZ:-.35,maxZ:.35};assert.deepEqual(getWorldCollidersInBounds(colliders,bounds).map(x=>x.id),['cross-cell']);assert.deepEqual(getWorldCollidersInBounds(colliders,bounds).map(x=>x.id),['cross-cell']);assert.equal(getWorldCollidersInBounds(colliders,{...bounds,maxX:Infinity}).length,0);
  assert.equal(traceWorldRay({x:12,y:16,z:0},{x:1,y:0,z:0},8,{colliders}).id,'cross-cell');
});
