import test from 'node:test';
import assert from 'node:assert/strict';
import {createIndoorGamesG,interactIndoorGameG,advanceIndoorGamesG,publicIndoorGamesG,indoorGPoint,isInsideIndoorG,indoorGTimingCue} from '../src/world-v1/indoor-games-g.js';

function setup(kind='cargo'){
 const room={id:'test-'+kind,regionId:'academy',name:'实物体验屋',kind,available:true,room:{x:20,y:4,z:-30},console:{x:20,y:4,z:-31.6},width:10,depth:10,height:5,yawNative:.7,npcSocket:{position:{x:22,y:4,z:-30},yaw:0}};
 const s=createIndoorGamesG(0,{rooms:[room]}),p={id:'student-a',position:{...room.console},mode:'walk',yaw:0,pitch:0,travelEpoch:0,updatedAt:0},players=new Map([[p.id,p]]);let t=0;
 const tick=(at)=>{t=at;p.updatedAt=t;return advanceIndoorGamesG(s,{time:t,players});};
 const g=()=>s.games.get(p.id+':'+room.id);
 const run=(op,{position=true}={})=>{const snap=publicIndoorGamesG(s,p.id,t),opt=snap.interactions.find(i=>i.id==='indoor-g:'+room.id+':'+op);assert.ok(opt,'option exists '+op+' phase '+g()?.phase);if(position)p.position={...opt.position};const r=interactIndoorGameG(s,opt.id,p,{time:t});assert.equal(r.error,undefined,r.error);if(r.event){tick(r.event.action.effectAt+.001);tick(r.event.action.endAt+.001);}return r;};
 const hit=(element,at=t+.1,id='projectile-'+element+'-'+at)=>{t=at;p.updatedAt=t;return advanceIndoorGamesG(s,{time:t,players,elementHits:[{actorId:p.id,targetId:'indoor-g-target:'+room.id+':core',element,projectileId:id,time:t}]});};
 return{room,s,p,players,tick,g,run,hit,get time(){return t;}};
}
test('G rejects unavailable rooms and duplicate room ids',()=>{
 const x=setup();assert.equal(createIndoorGamesG(0,{rooms:[{...x.room,available:false}]}).rooms.length,0);assert.throws(()=>createIndoorGamesG(0,{rooms:[x.room,x.room]}),/Duplicate/);
});
test('rotated actual room containment uses local rectangle and mode',()=>{
 const x=setup();x.p.position=indoorGPoint(x.room,3,1);assert.equal(isInsideIndoorG(x.room,x.p),true);x.p.position=indoorGPoint(x.room,6,0);assert.equal(isInsideIndoorG(x.room,x.p),false);x.p.position=x.room.room;x.p.mode='fly';assert.equal(isInsideIndoorG(x.room,x.p),false);
});
test('preparation does not grant a prop before actual contact',()=>{
 const x=setup();const opt=publicIndoorGamesG(x.s,x.p.id,0).interactions[0];x.p.position=opt.position;const a=interactIndoorGameG(x.s,opt.id,x.p,{time:0}).event.action;assert.equal(x.g().phase,'idle');x.tick(a.effectAt-.01);assert.equal(x.g().phase,'idle');x.tick(a.effectAt+.01);assert.equal(x.g().phase,'choose');
});
test('delivery wrong physical item fails; correct pickup/carry/stamp gives actual reward and replay',()=>{
 const x=setup();x.run('start');const expected=x.g().expected;x.run('pick-'+((expected+1)%3));assert.equal(x.g().phase,'rest');assert.equal(x.g().heldProp,null);x.tick(x.time+1.3);x.run('start');x.run('pick-'+x.g().expected);assert.equal(x.g().heldProp.kind,'satchel');assert.equal(x.g().phase,'carry');x.run('place');assert.equal(x.g().phase,'stamp');assert.equal(x.g().heldProp,null);
 // Time the action's real effect, not the key press, into the green beat.
 let at=x.time;while(true){const cue=indoorGTimingCue(x.g(),at);if(cue.ready&&cue.value>.67&&cue.value<.89)break;at+=.02;}x.tick(at);x.run('stamp');assert.equal(x.g().phase,'result');const result=x.tick(x.time+1.2);assert.equal(x.g().phase,'complete');assert.equal(indoorGTimingCue(x.g(),x.time),null);assert.ok(x.p.souvenirs.includes('indoor-g-'+x.room.id));assert.equal(result.events[0].type,'indoor-g-complete');x.run('start');assert.equal(x.g().round,3);
});
test('a forced travel interrupts a pending real pickup',()=>{
 const x=setup();x.run('start');const op=publicIndoorGamesG(x.s,x.p.id,x.time).interactions.find(o=>o.id.endsWith('pick-'+x.g().expected));x.p.position=op.position;const a=interactIndoorGameG(x.s,op.id,x.p,{time:x.time}).event.action;x.p.travelEpoch++;x.tick(a.effectAt+.01);assert.equal(x.g().phase,'rest');assert.equal(x.g().heldProp,null);
});
test('the visible press cue leaves room for a 50ms input/frame offset before real stamp contact',()=>{
 for(const offset of[-.05,.05]){
  const x=setup('book');x.run('start');x.run('pick-'+x.g().expected);x.run('place');
  let at=x.time+.05;while(!indoorGTimingCue(x.g(),at).ready)at+=.01;
  x.tick(at+offset);x.run('stamp');assert.equal(x.g().phase,'result','input offset '+offset);
 }
});
test('another player cannot complete a private target; projectile replay does not add heat',()=>{
 const x=setup('alloy');x.run('start');const y={id:'student-b',position:{...x.p.position},mode:'walk',yaw:0,pitch:0};x.players.set(y.id,y);advanceIndoorGamesG(x.s,{time:x.time+.1,players:x.players,elementHits:[{actorId:y.id,targetId:'indoor-g-target:'+x.room.id+':core',element:'fire',projectileId:'foreign',time:x.time+.1}]});assert.equal(x.g().temperature,0);
 x.hit('fire',x.time+.2,'one-real-fireball');const before=x.g().temperature;x.hit('fire',x.time+.1,'one-real-fireball');assert.ok(x.g().temperature<=before);assert.equal(publicIndoorGamesG(x.s,y.id,x.time).games.length,0);
});
test('alloy needs actual fire hits, valid water quench, waiting and three timed hammer contacts',()=>{
 const x=setup('alloy');x.run('start');x.hit('fire');x.hit('fire');assert.ok(x.g().temperature>.65);x.hit('water');assert.equal(x.g().phase,'quench');x.tick(x.time+1.2);assert.equal(x.g().phase,'hammer');
 for(let i=0;i<3;i++){let at=x.time;for(let j=0;j<200;j++,at+=.02){const v=.5+.5*Math.sin((at+.32-x.g().startedAt)*Math.PI*2/2.5);if(v>.67&&v<.89)break;}x.tick(at);x.run('hammer');}assert.equal(x.g().phase,'result');
});
test('repair must physically align, assemble and receive the right element',()=>{
 const x=setup('repair');x.run('start');assert.equal(publicIndoorGamesG(x.s,x.p.id,x.time).interactions.some(o=>o.id.endsWith(':assemble')),false);
 for(let i=0;i<3;i++)for(let j=0;j<x.g().solution[i];j++)x.run('turn-'+i);x.run('assemble');assert.equal(x.g().phase,'charge');x.hit('fire');assert.equal(x.g().phase,'charge');x.hit('lightning');assert.equal(x.g().phase,'result');
});
test('herb uses washing, timed pruning, lifted seedling and physical placement',()=>{
 const x=setup('herb');x.run('start');x.hit('water');assert.equal(x.g().phase,'washing');x.tick(x.time+1);assert.equal(x.g().phase,'prune');let at=x.time;while(true){const v=.5+.5*Math.sin((at+.32-x.g().startedAt)*Math.PI*2/2.5);if(v>.67&&v<.89)break;at+=.02;}x.tick(at);x.run('prune');x.run('harvest');assert.equal(x.g().heldProp.kind,'seedling');x.run('place');assert.equal(x.g().phase,'result');
});
test('recipe needs physical ingredient order and changing aim rather than idle time',()=>{
 const x=setup('recipe');x.run('start');x.run('ingredient-0');x.run('ingredient-1');x.run('ingredient-2');assert.equal(x.g().phase,'stir');x.tick(x.time+2);assert.equal(x.g().stir,0);for(const yaw of[.3,-.3,.3,-.3]){x.p.aimYaw=yaw;x.tick(x.time+.1);}assert.equal(x.g().phase,'bake');
});
test('pressure valve requires actual input rotation, not standing near a point',()=>{
 const x=setup('pressure');x.run('start');x.tick(x.time+3);assert.equal(x.g().pressure,0);for(let i=0;i<15;i++){x.p.aimYaw=(i%2?.2:-.2);x.tick(x.time+.04);}assert.ok(x.g().pressure>.58);
});
test('parry has a failure checkpoint, actual dodge, shadow then lightning',()=>{
 const x=setup('parry');x.run('start');x.tick(x.time+1.3);assert.equal(x.g().phase,'rest');x.tick(x.time+1.3);x.run('start');x.p.position=indoorGPoint(x.room,-2,0);x.tick(x.time+1.3);assert.equal(x.g().phase,'counter');x.hit('fire');assert.equal(x.g().phase,'counter');x.hit('shadow');assert.equal(x.g().phase,'seal');x.hit('lightning');assert.equal(x.g().phase,'result');
});
test('prism wrong fire timing resets ice and true three-step combination succeeds',()=>{
 const x=setup('prism');x.run('start');x.hit('ice');assert.equal(x.g().frozenUntil,0);x.hit('water');x.hit('ice');x.hit('fire');assert.equal(x.g().frozenUntil,0);x.hit('water');x.hit('ice');for(let i=0;i<3;i++)x.run('rotate');x.hit('fire');assert.equal(x.g().phase,'melt');x.tick(x.time+1.2);assert.equal(x.g().phase,'result');
});
