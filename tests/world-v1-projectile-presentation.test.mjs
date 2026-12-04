import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadElementCombatView} from '../src/world-v1/element-combat-view.js';
import {createLightningView} from '../src/world-v1/lightning-view.js';
import {createWorldEffects} from '../src/world-v1/effects.js';
import {createElementCombat,advanceElementCombat,publicElementCombat} from '../src/world-v1/element-combat.js';
import {createWorldPlayer,startWorldAction} from '../src/world-v1/game-rules.js';

const world=JSON.parse(fs.readFileSync('assets/world-v1/world.json'));
async function pack(file){const b=fs.readFileSync(file);return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');}
function canvasStub(t){
 const original=globalThis.document;
 // CPU geometry tests only. Actual canvas pixels/materials require browser QA.
 globalThis.document={createElement(kind){assert.equal(kind,'canvas');return{width:64,height:64,getContext(){return{createRadialGradient(){return{addColorStop(){}};},fillRect(){}};}};}};
 t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
}

test('lightning branches meet the palm, retain the confirmed hit and fade without resampling the silhouette',t=>{
 const hand=new THREE.Vector3(.32,1.46,.28),view=createLightningView({getCastOrigin:(id,out)=>{assert.equal(id,'cast');return out.copy(hand);}});
 t.after(()=>view.dispose());
 const flash={id:'cast:orb',origin:{x:0,y:1.3,z:0},position:{x:0,y:1.3,z:-28},startAt:1e9,endAt:1e9+.3};
 const end=new THREE.Vector3().copy(flash.position);
 view.update(flash.startAt-.001,[flash]);assert.equal(view.mesh.visible,false);
 view.update(flash.startAt,[flash]);
 const g=view.mesh.geometry,starts=g.getAttribute('aStart'),ends=g.getAttribute('aEnd');
 const p=(attr,i)=>new THREE.Vector3().fromBufferAttribute(attr,i);
 assert.equal(g.instanceCount,80);
 assert.ok(p(starts,0).distanceTo(hand)<1e-6);assert.ok(p(ends,31).distanceTo(end)<1e-6);
 for(let i=0;i<31;i++)assert.deepEqual(p(ends,i),p(starts,i+1));
 for(let i=32;i<80;i+=12)assert.ok(Array.from({length:32},(_,j)=>p(starts,j)).some(v=>v.equals(p(starts,i))));
 const version=starts.version;hand.x=.7;
 view.update(flash.startAt+.19,[flash]);assert.equal(starts.version,version);assert.ok(Math.abs(view.mesh.material.uniforms.uTime.value-.19)<1e-6);
 view.setReducedMotion(true);assert.ok(view.mesh.material.uniforms.uGain.value<.6);
 view.update(flash.endAt,[flash]);assert.equal(view.mesh.visible,false);assert.equal(g.instanceCount,0);
});

test('vertical and chained lightning retain their server endpoints in a fixed-size batch',t=>{
 const view=createLightningView({getCastOrigin:()=>{assert.fail('a chain has no palm');}});t.after(()=>view.dispose());
 const links=Array.from({length:60},(_,i)=>({id:'bolt:chain:'+i,origin:{x:i,y:1,z:0},position:{x:i,y:7,z:0},startAt:1,endAt:1.3}));
 view.update(1.1,links);
 const g=view.mesh.geometry;assert.equal(g.instanceCount,24*80);assert.equal(g.getAttribute('aStart').count,g.instanceCount);
 assert.ok(g.getAttribute('aStart').array.every(Number.isFinite));
 assert.deepEqual(new THREE.Vector3().fromBufferAttribute(g.getAttribute('aEnd'),31).toArray(),[0,7,0]);
 view.update(1.11,[]);assert.equal(view.mesh.visible,false);
});

test('electrical ground light follows a confirmed impact normal and retires within the impact pool',()=>{
 const fx=createWorldEffects(new THREE.Scene(),{quality:'low',reducedMotion:true});
 try{
   const event={id:'impact-1',element:'lightning',position:{x:0,y:0,z:0},normal:{x:0,y:1,z:0},startAt:1};
   assert.equal(fx.impact(event),true);const spill=fx.root.getObjectByName('lightning-contact-spill');
   fx.update(1.09);assert.equal(spill.visible,true);
   assert.ok(new THREE.Vector3(0,0,1).applyQuaternion(spill.quaternion).distanceTo(new THREE.Vector3(0,1,0))<1e-6);
   assert.ok(spill.position.y>0&&spill.material.uniforms.uGain.value<.3);
   fx.update(1.58);assert.equal(spill.visible,false);
   fx.update(2.5);assert.equal(fx.impact({...event,id:'impact-2',targetId:'target',startAt:2.6}),true);
   fx.update(2.65);assert.equal(spill.visible,false);
 }finally{fx.dispose();}
});

test('fire sheets follow the palm and confirmed path while sparks stay ahead of the casting hand',async t=>{
 canvasStub(t);
 const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene();
 const camera=new THREE.PerspectiveCamera(62,16/9,.1,100),palm=new THREE.Vector3();
 const source=gltf.scene.getObjectByName('ELEMENT_FIREBALL_ROOT_ELEMENT_F_ember_core');
 const sourcePositions=source.geometry.attributes.position.array.slice();
 const view=await loadElementCombatView({stage:{scene,camera,async load(){return gltf;}},world,
  getCastOrigin:(id,out)=>out.copy(palm)});
 t.after(()=>view.dispose());
 const hot=scene.getObjectByName('fire-volumetric-flame-and-embers');
 const smoke=scene.getObjectByName('fire-smoke-and-scorch');
 assert.equal(hot.material.blending,THREE.AdditiveBlending);
 assert.equal(smoke.material.blending,THREE.NormalBlending);
 const centers=hot.geometry.getAttribute('aCenter'),shape=hot.geometry.getAttribute('aShape');
 const result=new THREE.Vector3(),direction=new THREE.Vector3();
 const origin=new THREE.Vector3(0,101.3,0);
 for(const yaw of [0,Math.PI/2,-Math.PI/2,Math.PI]){
  view.reset();
  direction.set(-Math.sin(yaw),0,-Math.cos(yaw));
  palm.copy(origin).addScaledVector(direction,.36);palm.y+=.13;
  camera.position.set(0,101.65,0);
  for(const age of [0,.03,.06,.10,.20,.7]){
   const travel=24*age,now=10+age;
   const pos=origin.clone().addScaledVector(direction,travel);
   const projectile={id:'verified',actionId:'cast',element:'fire',position:pos,origin,direction,speed:24,radius:.24,updatedAt:now,startAt:10,endAt:11.25};
   const originBefore={...projectile.position};
   view.update(now,{projectiles:[projectile]});
   assert.deepEqual({...projectile.position},originBefore);
   result.fromBufferAttribute(centers,0);
   const bias=1-THREE.MathUtils.smoothstep(travel,0,1.8);
   assert.ok(result.distanceTo(pos.clone().addScaledVector(palm.clone().sub(origin),bias))<.00002);
   assert.ok(shape.getX(0)<=.77);
   assert.equal(smoke.geometry.instanceCount,2);
   if(age<=.03)assert.equal(hot.geometry.instanceCount,3);
   else if(age>=.1)assert.ok(hot.geometry.instanceCount>3);
   for(let i=3;i<hot.geometry.instanceCount;i++)
    assert.ok(result.fromBufferAttribute(centers,i).sub(origin).dot(direction)>=.88);
  }
 }
 assert.deepEqual(source.geometry.attributes.position.array,sourcePositions);
});

test('confirmed static fire impacts leave a bounded scorch, stop stale flight and use the shared light once',async t=>{
 canvasStub(t);
 const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene(),lighting=[];
 const heat=[];
 const view=await loadElementCombatView({stage:{scene,async load(){return gltf;},
  flashFireImpact(point,at){lighting.push([point.toArray(),at]);},
  setFireHeat(point,strength,radius){heat.push([point.toArray(),strength,radius]);}},world});
 t.after(()=>view.dispose());
 const shot={id:'cast:orb',actionId:'cast',element:'fire',position:{x:0,y:4.04,z:1},
  direction:{x:0,y:-1,z:0},speed:24,updatedAt:5,startAt:4.8,endAt:6};
 const event={type:'impact',element:'fire',id:'cast:world',actionId:'cast',startAt:5,
  position:{x:0,y:4.24,z:1},contact:{x:0,y:4,z:1},normal:{x:0,y:1,z:0}};
 assert.equal(view.impact(event),true);assert.equal(view.impact(event),false);
 view.update(5.08,{projectiles:[shot]});
 assert.equal(view.stats().fireProjectiles,0);
 assert.equal(view.stats().fireScorches,1);assert.equal(view.stats().fireImpacts,1);
 assert.equal(view.stats().fireDrawCalls,2);
 assert.ok(heat.at(-1)[1]>.5);
 assert.deepEqual(lighting,[[[0,4.02,1],5]]);
 const mark=scene.getObjectByName('fire-smoke-and-scorch');
 assert.equal(mark.geometry.getAttribute('aEffect').getX(0),3);
 const opacity=mark.geometry.getAttribute('aShape').getW(0);
 view.setReducedMotion(true);view.update(5.08);
 assert.ok(Math.abs(mark.geometry.getAttribute('aShape').getW(0)-opacity*.5)<1e-6);
 view.update(13.9);assert.equal(view.stats().fireDrawCalls,1);
 view.update(15.7);assert.equal(view.stats().fireDrawCalls,0);
 assert.ok(view.impact({...event,id:'target',targetId:'npc',startAt:16}));
 view.update(16.1);assert.equal(view.stats().fireScorches,0);
 view.reset();assert.equal(view.stats().fireDrawCalls,0);
});

test('animated fire materials are shared, warmed before casting and owned without mutating or disposing source art',async t=>{
 canvasStub(t);const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene(),source=new Set(),prepared=new Set();let sourceDisposals=0,privateDisposals=0,compiles=0;
 gltf.scene.traverse(n=>{if(n.isMesh){source.add(n.material);n.material.addEventListener('dispose',()=>sourceDisposals++);}});
 const camera=new THREE.PerspectiveCamera();camera.position.set(0,101.65,0);
 const view=await loadElementCombatView({stage:{scene,camera,async load(){return gltf;},async compileAsync(root){compiles++;root.traverse(n=>{if(!n.isMesh)return;assert.equal(n.material.isShaderMaterial,true);assert.ok(n.material.uniforms.fogColor);assert.ok(!source.has(n.material));prepared.add(n.material);n.material.addEventListener('dispose',()=>privateDisposals++);});}},world});
 assert.equal(compiles,1);assert.equal(prepared.size,10);
 for(const name of ['storm-channels','element-swept-trails'])assert.ok([...prepared].some(m=>m.name===name));
 const p=createWorldPlayer('material','material',0,{x:0,y:100,z:0});Object.assign(p,startWorldAction(p,{kind:'cast',element:'fire'},10).player);
 const state=createElementCombat(10);advanceElementCombat(state,{time:p.action.effectAt,players:new Map([[p.id,p]]),targets:[],environment:{}});const snapshot=publicElementCombat(state);snapshot.projectiles.push({...structuredClone(snapshot.projectiles[0]),id:'second-instance'});
 view.update(p.action.effectAt,snapshot);view.update(p.action.effectAt+.07,snapshot);
 const fire=scene.getObjectByName('fire-volumetric-flame-and-embers');
 assert.equal(view.stats().fireProjectiles,2);
 assert.ok(fire.geometry.instanceCount>=6);
 assert.ok(prepared.has(fire.material));
 view.dispose();assert.equal(sourceDisposals,0);assert.equal(privateDisposals,prepared.size);assert.equal(scene.children.length,0);
 const failedScene=new THREE.Scene();let failedDisposals=0;
 await assert.rejects(loadElementCombatView({stage:{scene:failedScene,async load(){return gltf;},async compileAsync(root){root.traverse(n=>{if(n.isMesh)n.material.addEventListener('dispose',()=>failedDisposals++);});throw Error('compile interrupted');}},world}),/compile interrupted/);
 assert.equal(failedDisposals,prepared.size);assert.equal(sourceDisposals,0);assert.equal(failedScene.children.length,0);
});

test('a future authoritative fire projectile cannot become visible before its absolute release time',async t=>{
 canvasStub(t);const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene(),view=await loadElementCombatView({stage:{scene,async load(){return gltf;}},world});t.after(()=>view.dispose());
 const p=createWorldPlayer('p','p',0,{x:0,y:100,z:0}),started=startWorldAction(p,{kind:'cast',element:'fire'},10);Object.assign(p,started.player);
 const state=createElementCombat(10);advanceElementCombat(state,{time:p.action.effectAt,players:new Map([[p.id,p]]),targets:[],environment:{}});
 const publicState=publicElementCombat(state);assert.equal(publicState.projectiles.length,1);
 view.update(p.action.effectAt-.001,publicState);assert.equal(view.stats().activeProjectiles,0);
 view.update(p.action.effectAt,publicState);assert.equal(view.stats().activeProjectiles,1);
});

test('water, ice and shadow grow from the palm and rejoin their authoritative path without filling the first-person frame',async t=>{
 canvasStub(t);
 const packData=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,16/9,.1,100);
 const palm=new THREE.Vector3(),origin=new THREE.Vector3(0,101.3,0),dir=new THREE.Vector3(),point=new THREE.Vector3();
 const view=await loadElementCombatView({stage:{scene,camera,async load(){return packData;}},world,getCastOrigin:(id,out)=>out.copy(palm)});
 t.after(()=>view.dispose());
 for(const [k,element] of ['water','ice','shadow'].entries())for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
   camera.position.set(0,101.65,0);camera.quaternion.setFromEuler(new THREE.Euler(.02,yaw,0,'YXZ'));camera.updateMatrixWorld(true);
   dir.set(-Math.sin(yaw),0,-Math.cos(yaw));palm.set(.25,-.3,-.46).applyQuaternion(camera.quaternion).add(camera.position);
   const speed=[20,25,19][k];
   const p={id:element+':'+yaw,actionId:element,element,position:origin,origin,direction:dir,speed,updatedAt:5,startAt:5,endAt:7};
   for(const age of [0,.02,.04,.08,.12,.18]){
     const travelled=age*speed,canonical=origin.clone().addScaledVector(dir,travelled);
     view.update(5+age,{projectiles:[{...p,position:canonical,updatedAt:5+age}]});scene.updateMatrixWorld(true);
     const node=scene.getObjectByName(world.elementProjectiles.templates[element]);
     if(!age)assert.ok(node.position.distanceTo(palm)<1e-7);
     if(travelled>=1.8)assert.ok(node.position.distanceTo(canonical)<1e-7);
     const bounds=new THREE.Box2();
     node.traverse(mesh=>{
       if(!mesh.isMesh||!mesh.visible)return;assert.equal(mesh.material.defines[element.toUpperCase()],1);
       const pos=mesh.geometry.attributes.position;
       for(let j=0;j<pos.count;j++){
         point.fromBufferAttribute(pos,j).applyMatrix4(mesh.matrixWorld).project(camera);
         if(point.z>=-1&&point.z<=1)bounds.expandByPoint(new THREE.Vector2(point.x,point.y));
       }
     });
     assert.ok(!bounds.isEmpty());assert.ok(bounds.getSize(new THREE.Vector2()).y/2<.48,element+' at '+age);
   }
   view.update(7,{projectiles:[]});
 }
});

test('each element gives its own surface response, only opens a decal for a world impact, and releases it on time',()=>{
 const effects=createWorldEffects(new THREE.Scene(),{quality:'low'}),styles=[];
 try{
   for(const [i,element] of ['fire','water','lightning','ice','shadow'].entries()){
     const t=10*i,hit={id:'wall'+i,position:{x:0,y:1,z:2},element,startAt:t,normal:{x:0,y:1,z:0}};
     assert.ok(effects.impact(hit));effects.update(t+.12);
     let mark;effects.root.traverseVisible(n=>{if(n.name===element+'-contact-spill')mark=n;});
     assert.ok(mark);assert.equal(mark.material.uniforms.uKind.value,i);
     styles.push(mark.parent.geometry.getAttribute('aTiming').getW(0));
     effects.update(t+1.15);assert.equal(mark.visible,false);effects.update(t+1.5);
     assert.ok(effects.impact({...hit,id:'target'+i,targetId:'visitor',startAt:t+2}));effects.update(t+2.1);
     assert.equal(mark.visible,false);assert.equal(effects.getStats().activeImpacts,1);effects.update(t+3.5);
   }
   assert.equal(new Set(styles).size,5);
 }finally{effects.dispose();}
});

test('the actual palm rune fits first-person framing and releases once without shortening the canonical action',async()=>{
 const fx=createWorldEffects(new THREE.Scene(),{quality:'low'}),oldProgress=globalThis.ProgressEvent,oldSelf=globalThis.self,oldBitmap=globalThis.createImageBitmap;
 globalThis.ProgressEvent??=class{constructor(type,init){this.type=type;Object.assign(this,init);}};
 globalThis.self??=globalThis;globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
 try{
  await fx.loadArt('data:model/gltf-binary;base64,'+fs.readFileSync('assets/world-v1/vfx.glb').toString('base64'));
  const event={id:'one-shot',actorId:'p',element:'fire',projectileDriven:true,startAt:10,effectAt:10.55,recoverAt:12.05,endAt:12.35,position:new THREE.Vector3(.25,1.3,-.35),direction:new THREE.Vector3(0,0,-1)};
  assert.equal(fx.cast(event),true);fx.update(10.54);fx.root.updateMatrixWorld(true);
  const rune=fx.root.getObjectByName('spell-charge-rune'),camera=new THREE.PerspectiveCamera(62,1280/720,.1,100);camera.position.y=1.65;camera.updateMatrixWorld(true);
  assert.equal(rune.visible,true);const vertices=rune.geometry.attributes.position,projected=new THREE.Vector3();let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<vertices.count;i++){
   projected.fromBufferAttribute(vertices,i).applyMatrix4(rune.matrixWorld).project(camera);minX=Math.min(minX,projected.x);maxX=Math.max(maxX,projected.x);minY=Math.min(minY,projected.y);maxY=Math.max(maxY,projected.y);
  }
  assert.ok((maxX-minX)/2<.4,'rune should occupy less than40% of viewport width');assert.ok((maxY-minY)/2<.55,'rune should occupy less than55% of viewport height');
  fx.update(10.58);assert.equal(rune.visible,true);const releasedOpacity=rune.material.opacity;
  fx.update(11.1);assert.equal(rune.visible,false);assert.ok(rune.material.opacity<releasedOpacity);
  assert.equal(fx.getStats().activeCasts,1,'canonical action still runs after its visual release pulse');
  fx.update(12.2);assert.equal(rune.visible,false);assert.equal(fx.getStats().activeCasts,1);
  fx.update(12.36);assert.equal(fx.getStats().activeCasts,0);
 }finally{fx.dispose();for(const[key,value]of[['ProgressEvent',oldProgress],['self',oldSelf],['createImageBitmap',oldBitmap]]){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});
