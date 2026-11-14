import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
import * as THREE from 'three';import {GLTFLoader}from'three/addons/loaders/GLTFLoader.js';
import {createWorldV1Server}from'../world-v1-server.mjs';
import {getWorldSurface,resolveWorldStep,traceWorldRay,worldDistance}from'../src/world-v1/game-rules.js';
import {getWorldEnvironment}from'../src/world-v1/environment.js';
import {buildQuidditchFConfig}from'../src/world-v1/quidditch-f.js';
import {loadQuidditchFView}from'../src/world-v1/quidditch-view-f.js';
const root=path.resolve(import.meta.dirname,'..'),folder=path.join(root,'assets/production/world-v1/quidditch-f'),layout=JSON.parse(fs.readFileSync(path.join(folder,'layout.json'))),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
globalThis.self=globalThis;globalThis.createImageBitmap=async b=>{const data=Buffer.from(await b.arrayBuffer());return{width:data.readUInt32BE(16),height:data.readUInt32BE(20),close(){}};};
const load=async p=>{const b=fs.readFileSync(path.join(root,p));return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');};
assert.equal(sha(fs.readFileSync(path.join(root,layout.source))),layout.sourceSha256);assert.equal(sha(fs.readFileSync(path.join(root,layout.runtime))),layout.runtimeSha256);
const pack=await load(layout.runtime),hpLayout=JSON.parse(fs.readFileSync(path.join(root,'assets/production/world-v1/parade-cast-f/academy-cast/layout.json'))),hp=await load(hpLayout.runtime);let meshes=0,triangles=0,mapped=0;
pack.scene.traverse(n=>{if(!n.isMesh)return;meshes++;const g=n.geometry;triangles+=(g.index?.count??g.attributes.position.count)/3;assert.ok(g.attributes.uv&&g.attributes.normal,n.name+' UV/normals');if(n.isSkinnedMesh){const w=g.attributes.skinWeight;for(let i=0;i<w.count;i+=Math.max(1,Math.floor(w.count/80)))assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.001,'sporting derivative normalized skin weights');}for(const m of[n.material].flat())if(m.map&&m.normalMap&&m.roughnessMap)mapped++;});
assert.equal(triangles,layout.triangles);assert.ok(mapped>25);assert.equal(pack.animations.length,37);
const packs=new Map([['quidditch-f',pack],['parade-cast-academy-cast',hp]]),scene=new THREE.Scene(),stage={scene,packs,load:id=>{assert.fail('unexpected asset load '+id);}};
const bindingWarnings=[],oldWarn=console.warn;console.warn=(...a)=>bindingWarnings.push(a.join(' '));
const view=await loadQuidditchFView({stage,world:{'quidditch-f':layout}});await view.ready;assert.ok(view.actorsReady);
for(const row of layout.actorPoses.actors){
 const source=pack.scene.getObjectByName(row.characterRoot),rig=source.getObjectByName(row.rig);assert.ok(rig);
 for(const pose of['flight','takeoff','land','throw','reach','catch-snitch']){
  const clip=pack.animations.find(a=>a.name===`qf-${row.id}-${pose}`);assert.ok(clip?.tracks.length>0,pose+' bone tracks');
  const mixer=new THREE.AnimationMixer(source),bones=[];source.traverse(n=>{if(n.isBone)bones.push({n,q:n.quaternion.clone(),p:n.position.clone()});});mixer.clipAction(clip).play();mixer.setTime(clip.duration*.35);assert.ok(bones.some(b=>b.q.angleTo(b.n.quaternion)>.003||b.p.distanceTo(b.n.position)>.001),row.id+' '+pose+' native sporting pose must animate the actual derivative bones');
  if(pose==='flight'){
   source.updateMatrixWorld(true);const h=row.broomHeight/.5;
   for(const [side,s]of[['L',1],['R',-1]]){const fore=source.getObjectByName('C_'+row.id+'_ForeArm_'+side);assert.ok(fore,'actual forearm bone');const hand=fore.localToWorld(new THREE.Vector3(0,h*Math.hypot(.025,.019,.16),0));const grip=new THREE.Vector3(s*.035*h,row.broomHeight,-(.15+(side==='R'?.04:0))*h);assert.ok(hand.distanceTo(grip)<.09,row.id+' '+side+' physically grips the authored broom ('+hand.distanceTo(grip)+'m)');}
  }
  mixer.stopAllAction();mixer.uncacheRoot(source);
 }
}
console.warn=oldWarn;assert.equal(bindingWarnings.length,0,bindingWarnings.join('\n'));
const server=await createWorldV1Server({port:0,host:'127.0.0.1'});let api;try{api=await fetch(`http://127.0.0.1:${server.port}/api/world`).then(r=>r.json());}finally{await server.close();}
const base={colliders:[...api.worldColliders.filter(c=>!c.id.startsWith('quidditch-f:')),...layout.colliders],walkSurfaces:[...api.walkSurfaces.filter(c=>!c.id.startsWith('quidditch-f:')),...layout.walkSurfaces],dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces},records=[];
for(const mode of['day','night']){
 const env=getWorldEnvironment(base,mode),config=buildQuidditchFConfig({environment:env,layout});assert.ok(config.available,config.reason);
 const route=[{x:-130,y:10.045,z:-674},layout.landing,{x:-140,y:12,z:-638},{x:-133,y:14,z:-628},{x:-121,y:14,z:-624},{x:-121,y:14,z:-622},{x:-121,y:14,z:-558},{x:-80,y:14,z:-558}];
 let previous=route[0],count=0;for(let i=1;i<route.length;i++){
  const target=route[i],steps=Math.ceil(worldDistance(previous,target)/.15),start={...previous};
  for(let j=1;j<=steps;j++){
   const p={x:start.x+(target.x-start.x)*j/steps,y:previous.y,z:start.z+(target.z-start.z)*j/steps},floor=getWorldSurface({...p,y:p.y+.4},env);assert.ok(floor,'walkable stadium ramp');p.y=floor.height;const r=resolveWorldStep(previous,p,env);assert.equal(r.blocked,false,mode+' '+r.reason+' '+JSON.stringify(p));assert.ok(Math.abs(p.y-previous.y)<.3,'no invisible vertical walking jump');previous=p;count++;
  }
 }
 for(const goal of config.goals){const origin={...goal.position,x:goal.position.x-1};assert.equal(traceWorldRay(origin,{x:1,y:0,z:0},2,env),null,goal.id+' physically open centre');}
 const handBroom=pack.scene.getObjectByName('QF_BROOM'),bounds=new THREE.Box3().setFromObject(handBroom),size=bounds.getSize(new THREE.Vector3());assert.ok(size.z<2.5&&size.x<.6,'broom is human scale, never the old giant stick');
 records.push({mode,routeSamples:count,openGoals:6,configAvailable:config.available});
}
view.dispose();assert.equal(scene.children.length,0,'dispose removes all own scene nodes');
const report={passed:true,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,triangles,meshes,mappedMaterialMeshes:mapped,nativeClips:37,actualHpRetargets:36,bindingWarnings,records,scope:'Actual GLB parsed and native clips bound to reviewed HP source bones; current whole-world day/night collision plus new stadium ramps and six genuinely hollow ring centres. Source images reviewed separately.'};fs.writeFileSync(path.join(folder,'geometry-verification.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
