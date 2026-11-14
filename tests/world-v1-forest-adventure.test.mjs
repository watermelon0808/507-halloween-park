import test from'node:test';import assert from'node:assert/strict';
import fs from'node:fs';
import{createForestAdventure,advanceForestAdventure,interactForestAdventure,publicForestAdventure,buildForestAdventureConfig}from'../src/world-v1/forest-adventure.js';
import{createWorldPlayer,advanceWorldPlayerToTime,worldDistance,getWorldSurface}from'../src/world-v1/game-rules.js';
import{getWorldEnvironment}from'../src/world-v1/environment.js';

// Load the same complete physical components as the current server without a
// port or asynchronous fixture lifetime. These are real authored solids.
const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),ids=['common','sky','ocean','underground','forest','academy','ancient','anime'];
const layouts=ids.map(id=>JSON.parse(fs.readFileSync(new URL(`../assets/production/world-v1/regions/${id}/layout.json`,import.meta.url))));
const additions=[world.practicals,world.corrections,world.seasonal,...(world.park?.components||[]).map(id=>world[id]),...(world.life?.components||[]).map(id=>world[id])].filter(Boolean),base={colliders:[...layouts,...additions].flatMap(l=>l.colliders||[]),walkSurfaces:[...layouts,...additions].flatMap(l=>l.walkSurfaces||[]),dayColliders:additions.flatMap(l=>l.dayColliders||[]),nightColliders:additions.flatMap(l=>l.nightColliders||[]),dayWalkSurfaces:additions.flatMap(l=>l.dayWalkSurfaces||[]),nightWalkSurfaces:additions.flatMap(l=>l.nightWalkSurfaces||[])};
const environments={day:getWorldEnvironment(base,'day'),night:getWorldEnvironment(base,'night')},layout=buildForestAdventureConfig({environment:environments.day});
assert.equal(layout.available,true);
function fixture(dayMode='day',id='visitor'){
 const env=environments[dayMode];let time=1000,p=createWorldPlayer(id,id,time,layout.entry),s=createForestAdventure(time,{playerId:id,layout});let seq=0;
 const tick=(dt=.05,controls={})=>{time+=dt;p=advanceWorldPlayerToTime(p,{seq:++seq,forward:0,strafe:0,lift:0,sprint:false,yaw:p.yaw,pitch:0,...controls},time,env);return advanceForestAdventure(s,p,time,{environment:env,dayMode});};
 const walkTo=(goal,{sprint=false,max=20}={})=>{const until=time+max;while(worldDistance(p.position,goal)>.35&&time<until){const yaw=Math.atan2(p.position.x-goal.x,p.position.z-goal.z);tick(.05,{forward:1,yaw,sprint});}assert.ok(worldDistance(p.position,goal)<.5,'Actual walk reaches '+JSON.stringify(goal));};
 const wait=seconds=>{const end=time+seconds;let r;while(time<end-.001)r=tick(Math.min(.05,end-time));return r;};
 const observe=()=>{for(const t of layout.tracks){walkTo({...t.position,x:t.position.x-1.2});p.yaw=-Math.PI/2;wait(1.4);}assert.equal(s.stage,1);};
 const press=id=>interactForestAdventure(s,id,p,{time,environment:env,dayMode});
 return{get time(){return time;},get player(){return p;},set player(v){p=v;},state:s,env,tick,wait,walkTo,observe,press};
}
test('forest route uses complete authored day/night floors, continuous 2.6m corridor and no public private trajectory',()=>{
 for(const mode of['day','night']){const config=buildForestAdventureConfig({environment:environments[mode]});assert.equal(config.available,true);assert.ok(config.samples.length>90);assert.ok(config.routeLength>29);}
 const f=fixture(),view=publicForestAdventure(f.state);assert.equal(view.total,4);assert.equal(view._trail,undefined);assert.equal(view._speedSamples,undefined);view.route[0].x=999;assert.notEqual(f.state.layout.route[0].x,999);
 assert.equal(buildForestAdventureConfig({environment:environments.day,route:[[999,0,999]]}).available,false);
});
test('observations need actual near slow facing samples; standing elsewhere or a clock jump does not finish them',()=>{
 const f=fixture();f.wait(6);assert.equal(f.state.observed.length,0);f.walkTo({...layout.tracks[0].position,x:layout.tracks[0].position.x-1.2});f.player.yaw=Math.PI/2;f.wait(2);assert.equal(f.state.observed.length,0);f.tick(10);assert.equal(f.state.observation,0);f.player.yaw=-Math.PI/2;f.wait(1.5);assert.equal(f.state.observed.length,1);
});
test('day forest full real walking, actual offer contact, animal following, safe vine windows and final close feeding complete',()=>{
 const f=fixture();f.observe();f.walkTo({...layout.home,x:layout.home.x-2});assert.equal(f.press('forest-offer').handled,true);assert.equal(f.state.offered,false);assert.ok(f.player.action.effectAt>f.time);f.wait(.46);assert.equal(f.state.offered,true);f.wait(3.4);assert.equal(f.state.stage,2);
 let cycles=0;const endpoint=layout.den;while(f.state.stage===2&&cycles++<1600){const view=publicForestAdventure(f.state,f.time,'day'),gate=view.targets.find(t=>t.kind==='forest-vine'&&t.active),p=f.player;const closeGate=gate&&Math.abs(p.position.x-gate.position.x)<4.8&&p.position.x>gate.position.x-2.2;const safe=!gate||['safe','cooled'].includes(gate.hazard.phase)&&gate.hazard.secondsRemaining>1.1;const walking=!closeGate||safe;f.tick(.05,{forward:walking&&p.position.x>endpoint.x+.5?1:0,yaw:Math.PI/2});}
 assert.equal(f.state.failures,0,JSON.stringify({notice:f.state.notice,gate:f.state.gate,stage:f.state.stage,beast:f.state.beast.position,player:f.player.position}));assert.equal(f.state.stage,3);assert.ok(f.state._escortDistance>=20);assert.equal(f.state.gate,2);assert.ok(worldDistance(f.state.beast.position,layout.home)>20);
 f.walkTo({...f.state.beast.position,x:f.state.beast.position.x-1.2});assert.equal(f.press('forest-feed').error,undefined);f.wait(.44);assert.equal(f.state.completed,undefined);assert.equal(f.state.stage,3);f.wait(1.5);assert.equal(f.state.stage,4);assert.equal(f.state.beast.clip,'celebrate');assert.equal(f.state.carryBerry,false);assert.deepEqual(f.player.quest.completed,[],'Host still authorizes the final stamp turn-in');
});
test('real sprint startles the beast, distant player pauses it, and ordinary walking can recover',()=>{
 const f=fixture();f.observe();f.walkTo({...layout.home,x:layout.home.x-2});f.press('forest-offer');f.wait(1.5);for(let i=0;i<12;i++)f.tick(.05,{forward:1,yaw:Math.PI/2,sprint:true});assert.ok(f.state.alarmedUntil>f.time,JSON.stringify({time:f.time,alarm:f.state.alarmedUntil,player:f.player.position,velocity:f.player.velocity,blocked:f.player.blocked,samples:f.state._speedSamples}));assert.ok(f.state.trust<2.5);f.walkTo({...layout.home,x:layout.home.x-2});f.wait(5);assert.equal(f.state.stage,2);f.player.position={...layout.den};f.player.travelEpoch=7;const r=f.tick();assert.ok(r.failure);assert.equal(f.state.stage,2);assert.equal(f.state.observed.length,2);assert.equal(f.state.pending,null);
});
test('night takes longer to calm, water and ice create real safe windows, shadow reveals without awarding clues',()=>{
 const f=fixture('night');f.observe();f.walkTo({...layout.home,x:layout.home.x-2});f.press('forest-offer');f.wait(3.2);assert.equal(f.state.stage,1);f.wait(1.1);assert.equal(f.state.stage,2);
 const id=layout.gates[0].id;advanceForestAdventure(f.state,f.player,f.time,{environment:f.env,dayMode:'night',elementHits:[{targetId:id,element:'ice',at:f.time},{targetId:'forest-track-0',element:'shadow',at:f.time}]});let view=publicForestAdventure(f.state,f.time,'night');assert.equal(view.targets.find(t=>t.id===id).hazard.phase,'cooled');assert.equal(view.targets.find(t=>t.id===id).hazard.secondsRemaining,7);assert.equal(view.shadowRevealed,true);assert.equal(f.state.observed.length,2);
});
test('foreign visitors, remote offers and cancelled or missed hand contacts cannot award trust or feeding',()=>{
 const f=fixture();f.observe();assert.match(f.press('forest-offer').error,/慢行靠近/);f.walkTo({...layout.home,x:layout.home.x-2});const other={...f.player,id:'other'};assert.ok(interactForestAdventure(f.state,'forest-offer',other,{time:f.time}).error);f.press('forest-offer');f.player.position={...layout.entry};f.wait(.6);assert.equal(f.state.offered,false);assert.equal(f.state.pending,null);const before=f.state.stage;advanceForestAdventure(f.state,other,f.time+10,{environment:f.env});assert.equal(f.state.stage,before);
});
test('one to four independent visitors have independent trust, hazards, progress and no cross-reward',()=>{const visitors=Array.from({length:4},(_,i)=>fixture('day','student-'+i));visitors[0].observe();assert.equal(visitors[0].state.stage,1);for(const f of visitors.slice(1))assert.equal(f.state.stage,0);});
