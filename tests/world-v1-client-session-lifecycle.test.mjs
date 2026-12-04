import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {createWorldSessionIdentity} from '../src/world-v1/session-identity.js';
import {createWorldNetworkReceiver,worldNetworkProtocols} from '../src/world-v1/network-transport.js';
import {createWorldClock,createWorldPrediction} from '../src/world-v1/motion.js';
import {createWorldPlayer,WORLD_LIMITS} from '../src/world-v1/game-rules.js';
import {createFireHitFeedback} from '../src/world-v1/fire-hit-feedback.js';
import {WORLD_SPRINT_CODE,worldControlIntent} from '../src/world-v1/control-intent.js';

// Execute the actual connection/disconnection functions and actual entry button
// handler with WebSocket/DOM/render-resource boundaries controlled. This does
// not import the GPU world or replace the code under test with a fake lifecycle.
const source=fs.readFileSync(new URL('../src/world-v1/client.js',import.meta.url),'utf8');
const a=source.indexOf('function disposeSessionPlayers(){'),b=source.indexOf('function updateNetworkActor(',a);assert.ok(a>=0&&b>a);
const enter=source.split('\n').find(line=>line.startsWith("  $('#enter').onclick=async()=>"));assert.ok(enter);
const input=source.split('\n').find(line=>line.startsWith('function input('));assert.ok(input);
const harness=new Function('ctx',`with(ctx){${source.slice(a,b)}\n${input}\n${enter}\nreturn{connect,disconnectWorldSession,resetWorldSession,input};}`);

function fixture(){
 const nodes=new Map(),timers=new Map(),sockets=[],events={disposed:0,materials:0,labels:0,cancelled:[],impacts:0,streams:0,stops:0,ambienceStops:0,notices:[]};let timerId=0;
 const $=key=>{if(!nodes.has(key))nodes.set(key,{hidden:false,disabled:false,textContent:'',value:'同学',style:{},focus(){},group:null});return nodes.get(key);};
 class FakeSocket{static CONNECTING=0;static OPEN=1;static CLOSED=3;constructor(){this.readyState=0;this.sent=[];sockets.push(this);}open(){this.readyState=1;this.onopen?.();}send(text){assert.equal(this.readyState,1);this.sent.push(JSON.parse(text));}close(code=1000){this.readyState=3;this.code=code;this.onclose?.();}message(value){return this.onmessage?.({data:JSON.stringify(value)});}}
 const classes=new Set(),ctx={$,WebSocket:FakeSocket,location:{protocol:'http:',host:'127.0.0.1:8806'},worldNetworkProtocols,createWorldNetworkReceiver,createWorldSessionIdentity,createWorldClock,createWorldPrediction,worldControlIntent,THREE,WORLD_LIMITS,
  sessionIdentity:createWorldSessionIdentity(),entryRequest:0,worldClock:createWorldClock(Date.now()/1000,performance.now()),prediction:createWorldPrediction(),
  room:'CLASS507',savedAppearance:{character:'visitor',outfit:'day',head:'none',bag:'none'},playing:false,ready:true,keys:new Set(),actors:new Map(),seenActions:new Set(),seenShows:new Set(),namedStates:new Map(),castStates:[],
  ws:null,self:null,predicted:null,network:null,hostId:null,pendingAuthorityPlayer:null,nearest:null,frameInput:null,
  inputSeq:0,movementEdgeSeq:0,jumpRequestSerial:0,landingRequestSerial:0,movementSignature:'0:0:0:0',sendAt:0,pingAt:0,
  yaw:0,pitch:0,firstPerson:false,cameraSide:0,lastCamera:false,followDistance:5.5,previousSelfPosition:null,
  photographCamera:false,photoPending:false,photoCameraUntil:0,lastPhotoCameraId:null,lastArrivalAction:null,lastSoundAction:null,
  cameraSampleTime:0,cameraSampleSeat:null,cameraSampleRide:null,rideVehicle:null,rideVehicleKey:null,recallCoverFrame:false,recallOpacityDrawn:0,
  rightAim:false,lookAim:false,travelRequest:0,activeTravel:null,fireworkRacks:[],noticeTimer:null,noticeExpiresAt:0,dayMode:'day',
  stagePlayer:{active:false},stage:{ghostHunt:{reset(){}},stream(){events.streams++;return Promise.resolve();}},groundAbilityView:{reset(){}},ghostInReach:false,
  effects:{cancelActor:id=>events.cancelled.push(id),reset(){},impact(){events.impacts++;},fireworks(){},getFireworkCues:()=>[],getLaunchSites:()=>[],placeLauncher:()=>null},
  audio:{stop(){events.stops++;},unlock(){}},fireworksAudio:{setShow(){},unlock(){}},parkAmbience:{stop(){events.ambienceStops++;}},
  firstHands:{group:{visible:false,userData:{}}},broomView:{visible:false,update(active){this.visible=active;}},
  lakeView:null,combatView:null,fireHitFeedback:createFireHitFeedback(),cameraSoftFade:{update(){}},cameraHead:{},rideCamera:{update(){}},dialogs:[{open:false,close(){this.open=false;}}],
  document:{exitPointerLock(){},body:{classList:{add(...xs){for(const x of xs)classes.add(x);},remove(...xs){for(const x of xs)classes.delete(x);}}}},
  endLookDrag(){},now:()=>ctx.worldClock.now(performance.now()),environment:()=>({}),currentAim:()=>({yaw:0,pitch:0}),anyDialog:()=>false,
  notify:m=>events.notices.push(m),showDialogue(){},api:{world:{park:{arrivalSpawn:[0,4,68]}}},indoorView:null,indoorGView:null,
  setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);},
  updateNetworkActor(player){if(!ctx.actors.has(player.id))ctx.actors.set(player.id,{avatar:{dispose(){events.disposed++;}},cameraMaterials:[{m:{dispose(){events.materials++;}}}],label:{remove(){events.labels++;}}});},
 };
 const functions=harness(ctx),time=Date.now()/1000;
 const player=id=>createWorldPlayer(id,id,time,{x:0,y:4,z:68});
 const welcome=(id,host=id,extra={})=>({type:'welcome',id,selfId:id,room:'CLASS507',serverInstanceId:'server-A',roomInstanceId:'room-A',hostId:host,isHost:id===host,time,players:[...new Set([id,host])].map(player),namedNPCs:[],...extra});
 const start=async(id,host=id)=>{const pending=$('#enter').onclick();const socket=sockets.at(-1);socket.open();await socket.message(welcome(id,host));await pending;return socket;};
 return{ctx,$,nodes,timers,sockets,events,classes,functions,welcome,start,player,time};
}

test('actual close pauses movement, clears host/self/actors/FP and offers reconnect without loading scenery again',async()=>{
 const f=fixture(),socket=await f.start('old');assert.equal(f.ctx.playing,true);assert.equal(f.$('#host-controls').hidden,false);
 assert.equal(f.$('#entry-customize').disabled,true);
 const ambienceStops=f.events.ambienceStops;
 await socket.message({type:'impact',element:'fire',actorId:'old',actionId:'old-fire',id:'old-hit',startAt:f.ctx.now()});
 assert.equal(f.ctx.fireHitFeedback.stats().triggers,1);
 f.ctx.keys.add('KeyW');f.ctx.keys.add(WORLD_SPRINT_CODE);f.ctx.keys.add('Space');f.ctx.inputSeq=77;f.ctx.jumpRequestSerial=9;f.ctx.firstHands.group.visible=true;f.ctx.broomView.visible=true;f.ctx.dialogs[0].open=true;
 f.ctx.seenActions.add('old-action');f.ctx.seenShows.add('old-show');const oldPrediction=f.ctx.prediction,oldClock=f.ctx.worldClock;
 socket.close();
 assert.equal(f.events.ambienceStops,ambienceStops+1);
 assert.equal(f.ctx.fireHitFeedback.stats().triggers,0);
 assert.equal(f.ctx.playing,false);for(const key of ['self','predicted','network','hostId','pendingAuthorityPlayer','ws'])assert.equal(f.ctx[key],null,key);
 assert.equal(f.ctx.keys.size,0);assert.equal(f.functions.input().forward,0);assert.equal(f.ctx.prediction.presentation(),null);assert.notEqual(f.ctx.prediction,oldPrediction);assert.notEqual(f.ctx.worldClock,oldClock);
 assert.equal(f.ctx.actors.size,0);assert.equal(f.events.disposed,1);assert.equal(f.events.materials,1);assert.equal(f.events.labels,1);
 assert.equal(f.$('#host-controls').hidden,true);assert.equal(f.ctx.firstHands.group.visible,false);assert.equal(f.ctx.broomView.visible,false);assert.equal(f.ctx.dialogs[0].open,false);
 assert.equal(f.$('#loading').hidden,false);assert.equal(f.$('#enter').textContent,'重新连接');assert.equal(f.$('#enter').disabled,false);assert.match(f.$('#load-text').textContent,/资源已保留/);assert.equal(f.ctx.ready,true);assert.equal(f.events.streams,1);
 assert.equal(f.$('#entry-customize').disabled,false);
});

test('actual reconnect assigns the new UUID, clears input history and does not let the old socket close or message revoke it',async()=>{
 const f=fixture(),old=await f.start('old');old.close();f.ctx.inputSeq=400;f.ctx.movementEdgeSeq=21;f.ctx.jumpRequestSerial=37;
 const socket=await f.start('new','other-host');assert.equal(f.ctx.self.id,'new');assert.equal(f.ctx.playing,true);assert.equal(f.ctx.inputSeq,0);assert.equal(f.ctx.movementEdgeSeq,0);assert.equal(f.ctx.jumpRequestSerial,0);assert.equal(f.ctx.prediction.stats().historyFrames,0);
 assert.equal(f.$('#host-controls').hidden,true);assert.match(f.$('#connection').textContent,/游客/);assert.equal(f.ctx.sessionIdentity.stats().isHost,false);
 await old.message({...f.welcome('old'),type:'state',time:f.time+1});await old.message({type:'impact'});old.onclose();old.onerror();
 assert.equal(f.ctx.ws,socket);assert.equal(f.ctx.self.id,'new');assert.equal(f.ctx.playing,true);assert.equal(f.$('#loading').hidden,true);assert.equal(f.events.impacts,0);assert.equal(f.ctx.hostId,'other-host');assert.equal(f.events.disposed,1);
});

test('two overlapping actual join promises cannot use a late first welcome or change the second guest role',async()=>{
 const f=fixture(),first=f.$('#enter').onclick(),old=f.sockets.at(-1);old.open();const second=f.$('#enter').onclick(),current=f.sockets.at(-1);current.open();
 await old.message(f.welcome('old-host'));await current.message(f.welcome('guest','host'));await Promise.all([first,second]);
 assert.equal(f.ctx.self.id,'guest');assert.equal(f.ctx.ws,current);assert.equal(f.ctx.playing,true);assert.equal(f.$('#host-controls').hidden,true);assert.equal(f.$('#enter').disabled,true);assert.equal(f.$('#loading').hidden,true);
});

test('a foreign recipient snapshot pauses the actual client instead of driving another player or retaining the host panel',async()=>{
 const f=fixture(),socket=await f.start('ours');await socket.message({...f.welcome('ours'),type:'state',selfId:'someone-else',time:f.time+1});
 assert.equal(f.ctx.playing,false);assert.equal(f.ctx.self,null);assert.equal(f.ctx.actors.size,0);assert.equal(f.$('#host-controls').hidden,true);assert.equal(f.$('#loading').hidden,false);assert.match(f.$('#load-text').textContent,/身份数据不一致/);
});

test('actual host handoff changes the explicit role, and new server/room UUIDs are accepted only on a fresh welcome',async()=>{
 const f=fixture(),socket=await f.start('guest','host');await socket.message({...f.welcome('guest'),type:'state',time:f.time+1});assert.equal(f.$('#host-controls').hidden,false);assert.match(f.$('#connection').textContent,/房主/);
 await socket.message({...f.welcome('guest'),type:'state',serverInstanceId:'server-B',time:f.time+2});assert.equal(f.ctx.playing,false);
 const pending=f.$('#enter').onclick(),next=f.sockets.at(-1);next.open();await next.message(f.welcome('fresh','fresh',{serverInstanceId:'server-B',roomInstanceId:'room-B',time:f.time+3}));await pending;
 assert.equal(f.ctx.self.id,'fresh');assert.equal(f.ctx.sessionIdentity.stats().serverInstanceId,'server-B');assert.equal(f.ctx.sessionIdentity.stats().roomInstanceId,'room-B');assert.equal(f.ctx.playing,true);
});

test('AOI retains reduced-rate actors between samples and keeps a distant host in the roster only',async()=>{
 const f=fixture(),pending=f.$('#enter').onclick(),socket=f.sockets.at(-1);
 socket.open();assert.equal(socket.sent[0].aoi,1);
 const guest=f.player('visitor'),nearby=f.player('nearby');
 const roster=[{id:'visitor',name:'visitor'},{id:'nearby',name:'nearby'},{id:'distant',name:'distant'}];
 const message=f.welcome('visitor','distant',{aoi:{},playerCount:3,roster,players:[guest,nearby]});
 await socket.message(message);await pending;
 assert.equal(f.ctx.playing,true);
 assert.deepEqual([...f.ctx.actors.keys()],['visitor','nearby']);
 assert.match(f.$('#connection').textContent,new RegExp('3 / '+WORLD_LIMITS.roomCapacity));
 assert.equal(f.$('#host-controls').hidden,true);
 const update={...message,type:'state',time:f.time+.05,roster:undefined,players:[guest]};
 await socket.message(update);assert.equal(f.ctx.actors.has('nearby'),true);
 await socket.message({...update,time:f.time+.10,aoi:{removed:['nearby']}});
 assert.equal(f.ctx.actors.has('nearby'),false);
 assert.equal(f.ctx.network.roster.length,3);
 await socket.message({...update,time:f.time+.15,hostId:'visitor',isHost:true,playerCount:2,roster:roster.slice(0,2)});
 assert.equal(f.ctx.playing,true);
 assert.equal(f.$('#host-controls').hidden,false);
});

test('invalid welcome, join rejection and timeout all restore the actual cached-resource entry button',async()=>{
 for(const kind of ['invalid','notice','timeout']){
  const f=fixture(),pending=f.$('#enter').onclick(),socket=f.sockets.at(-1);socket.open();
  if(kind==='invalid')await socket.message(f.welcome('ours','ours',{selfId:'foreign'}));else if(kind==='notice')await socket.message({type:'notice',message:'本房间已满20人。'});else [...f.timers.values()].find(t=>t.ms===30000).fn();
  await pending;assert.equal(f.ctx.playing,false);assert.equal(f.ctx.self,null);assert.equal(f.$('#enter').disabled,false);assert.equal(f.$('#enter').textContent,'重新连接');assert.equal(f.ctx.ready,true);assert.equal(f.events.streams,0);
 }
});
