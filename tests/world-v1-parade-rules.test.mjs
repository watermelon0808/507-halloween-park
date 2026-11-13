import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {WORLD_PARADE,PARADE_ROUTE_LENGTH,getScheduledParade,createHostParade,getParadeState,getParadePose,sampleParadeRoute} from '../src/world-v1/parade-rules.js';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';

const slot=Date.UTC(2026,10,14,12,15)/1000;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
test('scheduled parade uses incoming effective night mode and exact Beijing :15/prelude/end boundaries',()=>{
 assert.equal(getScheduledParade(slot-60.001,'night'),null);const announced=getScheduledParade(slot-60,'night');assert.equal(announced.startAt,slot);assert.equal(announced.duration,210);assert.deepEqual(getScheduledParade(slot,'night'),announced);assert.equal(getScheduledParade(slot+209.999,'night').id,announced.id);assert.equal(getScheduledParade(slot+210,'night'),null);
 assert.equal(getScheduledParade(slot,'day'),null);assert.equal(getScheduledParade(slot,'auto'),null);assert.equal(getScheduledParade(NaN,'night'),null);assert.equal(getScheduledParade(slot+3600-60,'night').startAt,slot+3600);
 const daytimeOverride=Date.UTC(2026,10,14,2,15)/1000;assert.ok(getScheduledParade(daytimeOverride,'night'));assert.equal(getScheduledParade(daytimeOverride,'day'),null);
});
test('host event shares deterministic schema, prepares eight seconds and has an explicit nullable real NPC slot',()=>{
 const a=createHostParade(slot,0x12345678),b=createHostParade(slot,0x12345678),other=createHostParade(slot,0x12345679);assert.deepEqual(a,b);assert.equal(a.startAt,slot+8);assert.equal(a.duration,210);assert.equal(a.leaderNpcId,null);assert.notEqual(a.id,other.id);assert.equal(getParadePose(a,-1,a.startAt+10),null);
 const led=createHostParade(slot,99,'future-real-npc');assert.equal(getParadePose(led,-1,led.startAt+10).leaderNpcId,'future-real-npc');assert.throws(()=>createHostParade(slot,NaN));assert.throws(()=>createHostParade(Infinity,0));assert.throws(()=>createHostParade(slot,1,'bad\nidentifier'));
});
test('eight classes have six actors, entry and exit fade rather than zero-frame apparition or visible loop resets',()=>{
 const a=createHostParade(slot,31337),counts=new Map();for(let i=0;i<48;i++){
  const start=a.startAt+i*.5;assert.equal(getParadePose(a,i,start-.001),null);const first=getParadePose(a,i,start);assert.equal(first.opacity,0);assert.equal(first.visible,false);const fading=getParadePose(a,i,start+.6);assert.ok(fading.opacity>0&&fading.opacity<1);const full=getParadePose(a,i,start+2);assert.equal(full.opacity,1);counts.set(full.typeId,(counts.get(full.typeId)??0)+1);
  const out=getParadePose(a,i,start+WORLD_PARADE.routeSeconds-.1);assert.ok(out.opacity<.01);assert.equal(getParadePose(a,i,start+WORLD_PARADE.routeSeconds),null);assert.equal(getParadePose(a,i,a.startAt+210),null);
 }
 assert.equal(counts.size,8);for(const count of counts.values())assert.equal(count,6);const spacing=PARADE_ROUTE_LENGTH/WORLD_PARADE.routeSeconds*.5;assert.ok(spacing>=1&&spacing<=1.4);assert.ok(47*.5+WORLD_PARADE.routeSeconds<210);assert.ok(48*.5+WORLD_PARADE.routeSeconds<210);
});
test('closed cubic route and tangents stay continuous through joins, turns and loop boundary',()=>{
 assert.ok(PARADE_ROUTE_LENGTH>449&&PARADE_ROUTE_LENGTH<450);assert.ok(distance(sampleParadeRoute(0).position,sampleParadeRoute(1).position)<1e-10);
 let previous=sampleParadeRoute(0);for(let i=1;i<=20000;i++){
  const p=sampleParadeRoute(i/20000);assert.ok(distance(p.position,previous.position)<.03);assert.ok(p.tangent.x*previous.tangent.x+p.tangent.z*previous.tangent.z>.9997);assert.ok(Math.abs(p.position.x)<=1.500001);assert.ok(p.position.z>=-183.500001&&p.position.z<=39.500001);previous=p;
 }
 assert.equal(sampleParadeRoute(NaN),null);assert.ok(distance(sampleParadeRoute(-.1).position,sampleParadeRoute(.9).position)<1e-8);
});
test('late joins and frame-rate changes produce identical absolute-time positions with bounded height and lane offsets',()=>{
 const event=getScheduledParade(slot+90,'night');assert.equal(event.startAt,slot);for(let i=0;i<48;i++){
  const before=getParadePose(event,i,slot+100,{sampleGround:()=>4.06});for(let t=slot;t<slot+100;t+=1/30)getParadePose(event,i,t);const after=getParadePose(event,i,slot+100,{sampleGround:()=>({height:4.06})});assert.deepEqual(before,after);assert.ok(before.heightAboveGround>=1.8&&before.heightAboveGround<=4.5);assert.ok(Math.abs(before.lateralOffset)<=.600001);assert.ok(Math.abs(before.position.x)<=2.100001);
 }
 assert.equal(getParadeState(event,slot-1).phase,'announcement');assert.equal(getParadeState(event,slot).phase,'opening');assert.equal(getParadeState(event,slot+8).phase,'main');assert.equal(getParadeState(event,slot+188).phase,'finale');assert.equal(getParadeState(event,slot+210).phase,'finished');
});
test('actual current combined night environment leaves all parade lane samples clear of solid architecture',t=>{
 const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url),'utf8'));
 const world=read('assets/world-v1/world.json'),regions=['common','sky','forest','underground','ocean','academy','ancient','anime'].map(id=>read(`assets/production/world-v1/regions/${id}/layout.json`)),extra=(world.park?.components??[]).map(id=>world[id]);
 const common=[...regions,world.practicals,world.corrections,world.seasonal,world.photoProps,...extra].filter(Boolean),floors=[...regions,world.corrections,world.seasonal,...extra].filter(Boolean),environment=getWorldEnvironment({colliders:[...common.flatMap(l=>l.colliders??[]),...read('assets/world-v1/terrain-extra-colliders.json').boxes],walkSurfaces:floors.flatMap(l=>l.walkSurfaces??[]),dayColliders:[world.seasonal,...extra].filter(Boolean).flatMap(l=>l.dayColliders??[]),nightColliders:[world.seasonal,...extra].filter(Boolean).flatMap(l=>l.nightColliders??[])},'night');
 const event=createHostParade(slot,0xf013),hits=[];let samples=0;
 for(let i=0;i<48;i++)for(let n=0;n<=92;n++){
  const pose=getParadePose(event,i,event.startAt+i*.5+n*1.99,{sampleGround:p=>getWorldSurface(p,environment)?.height??4});if(!pose)continue;samples++;assert.ok(Math.abs(pose.position.x)<2.101);const hit=resolveWorldStep(pose.position,pose.position,{...environment,mode:'fly',radius:.35,bodyHeight:1.8});if(hit.blocked)hits.push({index:i,position:pose.position,reason:hit.reason});
 }
 assert.deepEqual(hits,[]);t.diagnostic(JSON.stringify({samples,architectureComponents:extra.length,sharedAndNightSolids:environment.colliders.length,bodyRadius:.35,bodyHeight:1.8,scope:'Nonphysical parade actors tested with a conservative visitor-sized volume; final wide wing/umbrella mesh extents still need renderer review. Player collision bodies are tested separately.'}));
});
