import fs from 'node:fs';
import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {WebSocket} from 'ws';
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),base=path.join(project,'.runtime/507-vfx-001-playable');
const isolated=path.join(project,'.runtime/507-vfx-001-collision-check'),overlay=path.join(project,'candidates/507-vfx-001/overlay');
fs.mkdirSync(isolated,{recursive:true});
for(const n of ['assets','node_modules','public']){
 const dest=path.join(isolated,n),source=fs.realpathSync(path.join(base,n));if(!fs.existsSync(dest))fs.symlinkSync(source,dest,'junction');
 assert.equal(fs.realpathSync(dest),source);
}
for(const n of ['src','package.json','package-lock.json','world-v1-server.mjs'])if(!fs.existsSync(path.join(isolated,n)))fs.cpSync(path.join(base,n),path.join(isolated,n),{recursive:true});
fs.cpSync(path.join(overlay,'src'),path.join(isolated,'src'),{recursive:true,force:true});
fs.copyFileSync(path.join(overlay,'world-v1-server.mjs'),path.join(isolated,'world-v1-server.mjs'));
const load=n=>import(pathToFileURL(path.join(isolated,n)));
const {createWorldV1Server}=await load('world-v1-server.mjs'),{createCharacterCollision}=await load('src/world-v1/character-collision.js');
const {getParadePose,getHostParade,WORLD_PARADE}=await load('src/world-v1/parade-rules.js'),{getGroundSurface}=await load('src/world-v1/terrain-rules.js');
const out=path.join(os.homedir(),'Desktop','507_VFX_001_REVIEW','碰撞','parade-collision.json');
let time=1800000000;const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main',walletDb:':memory:',now:()=>time});
const socket=new WebSocket('ws://127.0.0.1:'+app.port+'/ws');
try {
 const catalog=await fetch('http://127.0.0.1:'+app.port+'/api/world').then(r=>r.json());
 await new Promise((resolve,reject)=>{const join=()=>socket.send(JSON.stringify({type:'join',room:'COLCHECK',name:'实测访客'}));if(socket.readyState===1)join();else socket.once('open',join);socket.on('error',reject);socket.on('message',raw=>{const m=JSON.parse(raw.toString());if(m.type==='welcome')resolve();});});
 const room=app.rooms.get('COLCHECK');room.dayMode='night';
 const parade={id:'collision-check',source:'host',startAt:time,seed:93468,duration:210,routeSeconds:184,staggerSeconds:.5,leaderNpcId:null};
 room.parade=parade;
 const bodies=createCharacterCollision(catalog.world,catalog.npcs);
 const evidence={isolatedServer:app.port,actualCatalogBuild:catalog.world.build,fixed:bodies.inventory().length,named:Object.keys(room.namedNPCs).filter(k=>room.namedNPCs[k]?._private),cast:room.cast.states.size,templates:catalog.world.spirits.templates.length,samples:[],errors:[]};
 const t=time+55, liveOptions={sampleGround:p=>getGroundSurface(p)?.height};
 bodies.update([],[],[],t,parade);
 for(let i=0;i<WORLD_PARADE.participantCount;i++){
   const route=getParadePose(parade,i,t,liveOptions),p=bodies.sampleParader(route,parade,t,i),across={...p,x:p.x+2};
   const hit=bodies.hit(p,across,.35,1.8,'guest');
   const still=bodies.hit(p,p,.35,1.8,'guest');
   const emptyAbove=bodies.hit({...p,y:p.y+p.height+.5},{...p,y:p.y+p.height+.5},.35,.2,'guest');
   const item={index:i,template:route.typeId,visible:route.opacity,root:[p.x,p.y,p.z],height:p.height,radius:p.radius,still,leaves:hit,above:emptyAbove};
   if(!still?.startsWith('parade:'))evidence.errors.push(item);evidence.samples.push(item);
 }
 const {sampleParadeSpiritMotion}=await load('src/world-v1/spirit-motion.js');
 const empty=createCharacterCollision(catalog.world,catalog.npcs);
 evidence.unimpeded={ticks:[25,55,105,174],count:0,maxPositionErrorM:0};
 for(const elapsed of evidence.unimpeded.ticks){
   const clock=time+elapsed;
   empty.update([],[],[],clock,parade);
   for(let i=0;i<WORLD_PARADE.participantCount;i++){
     const route=getParadePose(parade,i,clock,liveOptions);
     if(!route||route.opacity<=.001)continue;
     const original=sampleParadeSpiritMotion(clock,{seed:parade.seed,index:i,style:'drift'});
     const actual=empty.sampleParader(route,parade,clock,i);
     const diff=Math.hypot(...['x','y','z'].map(k=>route.position[k]+original.offset[k]-actual[k]));
     evidence.unimpeded.count++;
     evidence.unimpeded.maxPositionErrorM=Math.max(evidence.unimpeded.maxPositionErrorM,diff);
   }
 }
 assert.ok(evidence.unimpeded.count>=185);assert.ok(evidence.unimpeded.maxPositionErrorM<1e-10);
 const rt=getParadePose(parade,0,t,liveOptions),before=bodies.sampleParader(rt,parade,t,0);
 const visitor={id:'flyer',position:{x:before.x,y:before.y-.4,z:before.z},giantUntil:0};
 bodies.update([visitor],[],[],t,parade);
 const after=bodies.sampleParader(rt,parade,t,0);
 evidence.yield={before,after,playerY:visitor.position.y,visitorTop:visitor.position.y+1.8,clearance:after.y-visitor.position.y-1.8};
 assert.ok(evidence.yield.clearance>=.079);
 const recheckedRoute=getParadePose(parade,0,t,liveOptions);
 evidence.yield.horizontalDisplacement=Math.hypot(after.x-before.x,after.z-before.z);
 evidence.yield.routeDelta={yaw:rt.yaw-recheckedRoute.yaw,progress:rt.progress-recheckedRoute.progress};
 assert.equal(evidence.yield.horizontalDisplacement,0);assert.deepEqual(evidence.yield.routeDelta,{yaw:0,progress:0});
 const controls=[
   {id:'below-flight',position:{x:before.x,y:before.y-2.5,z:before.z}},
   {id:'outside-band',position:{x:before.x+8,y:before.y-.4,z:before.z}}];
 evidence.otherVisitors=[];
 for(const guest of controls){
   bodies.update([guest],[],[],t,parade);
   const actual=bodies.sampleParader(rt,parade,t,0);
   const error=Math.hypot(actual.x-before.x,actual.y-before.y,actual.z-before.z);
   evidence.otherVisitors.push({fixture:guest.id,deltaM:error});assert.equal(error,0);
 }
 bodies.update([],[],[],time+300,parade);evidence.afterEnd=bodies.hit(before,before,.35,1.8,'guest');
 assert.equal(evidence.afterEnd,null);
 // Drive the authoritative server tick at a valid parade time and verify the room stays active.
 time=t;app.tick();evidence.authorityRoom={players:room.players.size,mode:room.dayMode,parade:room.parade?.id??null};
 fs.writeFileSync(out,JSON.stringify(evidence,null,2));console.log({port:app.port,active:evidence.samples.length,errors:evidence.errors.length,clearance:evidence.yield.clearance,authority:evidence.authorityRoom});
 assert.equal(evidence.errors.length,0);
}finally{socket.terminate();await app.close();}
