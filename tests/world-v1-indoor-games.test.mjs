import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createWorldPlayer} from '../src/world-v1/game-rules.js';
import {createIndoorGames,advanceIndoorGames,interactIndoorGame,publicIndoorGames,indoorGameInteractions} from '../src/world-v1/indoor-games.js';
const rooms=JSON.parse(fs.readFileSync(new URL('../assets/production/world-v1/interiors-f/placement-plan.json',import.meta.url))).rooms;
function fixture(id){let time=0,serial=0;const room=rooms.find(r=>r.id===id),state=createIndoorGames(0,{rooms:[room]}),p=createWorldPlayer('visitor','Visitor',0,room.room),players=new Map([[p.id,p]]);const read=()=>publicIndoorGames(state,p.id,time).games[0];
 const tick=(dt=.05,hits=[])=>{time+=dt;p.updatedAt=time;if(p.action&&time>=p.action.endAt)p.action=null;advanceIndoorGames(state,{time,players,elementHits:hits});return read();};
 const touch=op=>interactIndoorGame(state,`indoor:${id}:${op}`,p,{time});const completeAction=()=>{for(let i=0;i<40&&p.action;i++)tick();};const hit=(element,extra={})=>tick(.05,[{actorId:p.id,targetId:'indoor-'+id,element,projectileId:'trusted-'+(++serial),time:time+.05,...extra}]);const start=()=>{assert.equal(touch('start').handled,true);completeAction();};return{state,p,players,room,read,tick,touch,completeAction,hit,start,time:()=>time};}

test('seven walk-in rooms have seven different authoritative games; invalid room, flight and out-of-room interactions cannot start',()=>{
 assert.deepEqual(new Set(rooms.map(r=>r.game)),new Set(['wind','shell','pressure','care','prism','riddle','parry']));const f=fixture('sky');f.p.mode='fly';assert.ok(f.touch('start').error);f.p.mode='walk';f.p.position.x+=30;assert.ok(f.touch('start').error);assert.ok(interactIndoorGame(f.state,'indoor:unknown:start',f.p,{time:0}).error);assert.equal(f.state.games.size,0);
});
test('wind hall requires continuously stable current yaw/pitch, never a clock jump or a single button',()=>{
 const f=fixture('sky');f.start();for(let i=0;i<20;i++)f.tick();assert.equal(f.read().progress,0);f.tick(20);assert.equal(f.read().progress,0);
 for(let i=0;i<48;i++){const w=f.read().wind;f.p.aimYaw=w.yaw;f.p.aimPitch=w.pitch;f.tick();}assert.equal(f.read().phase,'complete');assert.ok(f.p.souvenirs.includes('indoor-sky'));
});
test('shell hall plays a timed demonstration then requires the audible low/high/mid pattern; wrong note resets with feedback',()=>{
 const f=fixture('ocean');f.start();assert.equal(f.read().phase,'listen');assert.ok(f.touch('note-0').error);while(f.read().phase==='listen')f.tick();assert.equal(f.touch('note-2').handled,true);f.completeAction();assert.equal(f.read().phase,'rest');assert.equal(f.read().failures,1);while(f.time()<f.state.games.values().next().value.readyAt)f.tick();f.start();while(f.read().phase==='listen')f.tick();for(const i of[0,2,1]){assert.equal(f.touch('note-'+i).handled,true);f.completeAction();}assert.equal(f.read().phase,'complete');
});
test('pressure workshop only succeeds when the physical hand contact lands in the green interval, with automatic overpressure reset',()=>{
 const f=fixture('underground');f.start();while(f.read().pressure<.6)f.tick();f.touch('release');f.completeAction();assert.equal(f.read().phase,'complete');const other=fixture('underground');other.start();for(let i=0;i<80;i++)other.tick();assert.equal(other.read().phase,'rest');assert.ok(other.read().notice.includes('泄压'));
});
test('forest care uses an actual water hit, delayed washing, full palm/feed preparation and recovery',()=>{
 const f=fixture('forest');f.start();f.hit('water',{actorId:'forged-other'});assert.equal(f.read().phase,'wash');f.hit('fire');assert.equal(f.read().phase,'wash');f.hit('water');assert.equal(f.read().phase,'cleaning');assert.ok(f.touch('feed').error);for(let i=0;i<18;i++)f.tick();assert.equal(f.read().phase,'feed');const action=f.touch('feed');assert.equal(action.event.action.kind,'npc-feed');f.tick(.2);assert.equal(f.read().phase,'feed');f.completeAction();assert.equal(f.read().phase,'complete');assert.ok(f.p.souvenirs.includes('indoor-forest'));
});
test('academy indoor prism requires wet-plus-ice, physical three-index rotation and an actual fire thaw; premature fire loses the ice',()=>{
 const f=fixture('academy');f.start();f.hit('ice');assert.equal(f.read().frozenUntil,0);f.hit('water');f.hit('ice');assert.ok(f.read().frozenUntil>f.time());f.hit('fire');assert.equal(f.read().phase,'freeze');assert.equal(f.read().frozenUntil,0);f.hit('water');f.hit('ice');for(let i=0;i<3;i++){f.touch('rotate');f.completeAction();}assert.equal(f.read().orientation,3);f.hit('fire');assert.equal(f.read().phase,'melting');for(let i=0;i<24;i++)f.tick();assert.equal(f.read().phase,'complete');
});
test('tea house checks the riddle answer at the cup contact, wrong answers pause/reset and the reward is idempotent',()=>{
 const f=fixture('ancient');f.start();const answer=f.read().notice.includes('有圆')?'moon':'wind';f.touch('answer-fish');f.completeAction();assert.equal(f.read().phase,'rest');while(f.time()<f.state.games.values().next().value.readyAt)f.tick();f.start();f.touch('answer-'+answer);f.completeAction();assert.equal(f.read().phase,'complete');assert.deepEqual(f.p.souvenirs,['indoor-ancient']);f.start();f.touch('answer-'+answer);f.completeAction();assert.deepEqual(f.p.souvenirs,['indoor-ancient']);
});
test('anime hall telegraphs before impact; only physically leaving the rune opens the short real-hit counter window',()=>{
 const f=fixture('anime');f.start();assert.ok(f.read().telegraph);while(f.read().phase==='warning')f.tick();assert.equal(f.read().phase,'rest');const g=fixture('anime');g.start();g.p.position.x+=2.1;while(g.read().phase==='warning')g.tick();assert.equal(g.read().phase,'counter');g.hit('fire');assert.equal(g.read().phase,'counter');g.hit('shadow');assert.equal(g.read().phase,'salute');for(let i=0;i<18;i++)g.tick();assert.equal(g.read().phase,'complete');
});
test('teleporting breaks a running room round; public snapshots expose no pending action, private hit ids or another visitor state',()=>{
 const f=fixture('sky');f.start();f.p.travelEpoch=1;f.tick();assert.equal(f.read().phase,'rest');assert.equal(f.read().failures,1);assert.equal(f.read().seen,undefined);assert.equal(f.read().pending,undefined);assert.deepEqual(publicIndoorGames(f.state,'another').games,[]);assert.ok(indoorGameInteractions(f.state,f.p,f.time()).length===0);
});
