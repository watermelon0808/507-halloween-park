import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadElementCombatView} from '../src/world-v1/element-combat-view.js';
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

test('real fire mesh and particles grow along the travelled path without a tail behind the caster, while canonical hits remain unchanged',async t=>{
 canvasStub(t);const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene();
 const originalTail=gltf.scene.getObjectByName('ELEMENT_FIREBALL_ROOT_ELEMENT_F_ember_filigree');
 const sourceScale=originalTail.scale.clone(),sourcePositions=originalTail.geometry.attributes.position.array.slice();
 const view=await loadElementCombatView({stage:{scene,async load(id){assert.equal(id,'element-projectiles');return gltf;}},world});
 t.after(()=>view.dispose());
 for(const [index,yaw]of [0,Math.PI/2,-Math.PI/2,Math.PI].entries()){
  const player=createWorldPlayer('p'+index,'p',0,{x:0,y:100,z:0});player.aimYaw=yaw;player.aimPitch=.45;
  const started=startWorldAction(player,{kind:'cast',element:'fire'},index*10);assert.equal(started.error,undefined);Object.assign(player,started.player);
  const combat=createElementCombat(index*10),players=new Map([[player.id,player]]),effectAt=player.action.effectAt;
  for(const age of [0,.02,.04,.08,.12]){
   const time=effectAt+age;advanceElementCombat(combat,{time,players,targets:[],environment:{}});
   const state=publicElementCombat(combat),before=structuredClone(state);assert.equal(state.projectiles.length,1);
   view.update(time,state);scene.updateMatrixWorld(true);assert.deepEqual(state,before,'visual update must not move collision/authoritative projectile data');
   const projectile=state.projectiles[0],node=scene.getObjectByName('authoritative-element-projectiles').getObjectByName(world.elementProjectiles.templates.fire);
   assert.ok(node.position.distanceTo(new THREE.Vector3(...Object.values(projectile.position)))<1e-7);
   const tail=node.getObjectByName(originalTail.name),trail=scene.getObjectByName('projectile-flight-trail');
   assert.strictEqual(tail.geometry,originalTail.geometry);assert.notStrictEqual(tail.material,originalTail.material);assert.equal(tail.material.name,originalTail.material.name);
   if(age<=.04){assert.equal(tail.visible,false);assert.equal(trail.geometry.drawRange.count,0);}
   else{
    assert.equal(tail.visible,true);assert.ok(trail.geometry.drawRange.count>0);
    const position=tail.geometry.attributes.position,origin=new THREE.Vector3().copy(projectile.origin),direction=new THREE.Vector3().copy(projectile.direction),point=new THREE.Vector3();
    for(let i=0;i<position.count;i++){
     point.fromBufferAttribute(position,i).applyMatrix4(tail.matrixWorld).sub(origin);
     assert.ok(point.dot(direction)>=1.5-1e-6,'actual authored tail vertices must remain beyond the launch area');
    }
    const particles=trail.geometry.attributes.position;
    for(let i=0;i<trail.geometry.drawRange.count;i++){
     point.fromBufferAttribute(particles,i).sub(origin);
     assert.ok(point.dot(direction)>1.28,'radial particles must remain beyond the launch area');
    }
   }
   assert.equal(projectile.radius,.24);assert.equal(projectile.speed,24);
  }
 }
 assert.deepEqual(originalTail.scale,sourceScale);assert.deepEqual(originalTail.geometry.attributes.position.array,sourcePositions);
});

test('real fire silhouette forms during launch without engulfing the first-person viewport in four headings',async t=>{
 canvasStub(t);const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene(),view=await loadElementCombatView({stage:{scene,async load(){return gltf;}},world});t.after(()=>view.dispose());
 const material=gltf.scene.getObjectByName('ELEMENT_FIREBALL_ROOT_ELEMENT_F_ember_core').material,point=new THREE.Vector3();
 for(const yaw of [0,Math.PI/2,-Math.PI/2,Math.PI]){
  const player=createWorldPlayer('launch','launch',0,{x:0,y:100,z:0});player.aimYaw=yaw;player.aimPitch=.13;Object.assign(player,startWorldAction(player,{kind:'cast',element:'fire'},10).player);
  const combat=createElementCombat(10),players=new Map([[player.id,player]]),camera=new THREE.PerspectiveCamera(62,1280/720,.1,100);camera.position.set(0,101.65,0);camera.quaternion.setFromEuler(new THREE.Euler(.12,yaw,0,'YXZ'));camera.updateMatrixWorld(true);
  for(const age of [.02,.04,.06,.08,.1,.12]){
   const time=player.action.effectAt+age;advanceElementCombat(combat,{time,players,targets:[],environment:{}});view.update(time,publicElementCombat(combat));scene.updateMatrixWorld(true);
   const node=scene.getObjectByName(world.elementProjectiles.templates.fire),box=new THREE.Box2();let count=0;
   node.traverse(mesh=>{if(!mesh.isMesh||!mesh.visible)return;const p=mesh.geometry.attributes.position;for(let i=0;i<p.count;i++){point.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).project(camera);if(point.z>=-1&&point.z<=1){box.expandByPoint(new THREE.Vector2(point.x,point.y));count++;}}});
   assert.ok(count>0);assert.ok(box.getSize(new THREE.Vector2()).y/2<.42,'authored core plus coiling flame must occupy less than42% of viewport height through launch');
   assert.notStrictEqual(node.getObjectByName('ELEMENT_FIREBALL_ROOT_ELEMENT_F_ember_core').material,material);
   if(age>=.1)assert.ok(node.scale.x>.92,'launch formation must recover full world-size fireball, not permanently shrink the effect');
  }
 }
});

test('animated fire materials are shared, warmed before casting and owned without mutating or disposing source art',async t=>{
 canvasStub(t);const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene(),source=new Set(),prepared=new Set();let sourceDisposals=0,privateDisposals=0,compiles=0;
 gltf.scene.traverse(n=>{if(n.isMesh){source.add(n.material);n.material.addEventListener('dispose',()=>sourceDisposals++);}});
 const view=await loadElementCombatView({stage:{scene,camera:new THREE.PerspectiveCamera(),async load(){return gltf;},async compileAsync(root){compiles++;root.traverse(n=>{if(!n.isMesh)return;assert.equal(n.material.isShaderMaterial,true);assert.ok(n.material.uniforms.fogColor);assert.ok(!source.has(n.material));prepared.add(n.material);n.material.addEventListener('dispose',()=>privateDisposals++);});}},world});
 assert.equal(compiles,1);assert.equal(prepared.size,2);
 const p=createWorldPlayer('material','material',0,{x:0,y:100,z:0});Object.assign(p,startWorldAction(p,{kind:'cast',element:'fire'},10).player);
 const state=createElementCombat(10);advanceElementCombat(state,{time:p.action.effectAt,players:new Map([[p.id,p]]),targets:[],environment:{}});const snapshot=publicElementCombat(state);snapshot.projectiles.push({...structuredClone(snapshot.projectiles[0]),id:'second-instance'});
 view.update(p.action.effectAt,snapshot);view.update(p.action.effectAt+.07,snapshot);
 const fire=scene.getObjectByName('authoritative-element-projectiles').children.filter(n=>n.name===world.elementProjectiles.templates.fire);assert.equal(fire.length,2);
 for(const node of fire)node.traverse(n=>{if(n.isMesh){assert.ok(prepared.has(n.material));assert.ok(Math.abs(n.material.uniforms.uTime.value-.07)<1e-8);}});
 view.dispose();assert.equal(sourceDisposals,0);assert.equal(privateDisposals,2);assert.equal(scene.children.length,0);
 const failedScene=new THREE.Scene();let failedDisposals=0;
 await assert.rejects(loadElementCombatView({stage:{scene:failedScene,async load(){return gltf;},async compileAsync(root){root.traverse(n=>{if(n.isMesh)n.material.addEventListener('dispose',()=>failedDisposals++);});throw Error('compile interrupted');}},world}),/compile interrupted/);
 assert.equal(failedDisposals,2);assert.equal(sourceDisposals,0);assert.equal(failedScene.children.length,0);
});

test('a future authoritative fire projectile cannot become visible before its absolute release time',async t=>{
 canvasStub(t);const gltf=await pack(world.elementProjectiles.runtime),scene=new THREE.Scene(),view=await loadElementCombatView({stage:{scene,async load(){return gltf;}},world});t.after(()=>view.dispose());
 const p=createWorldPlayer('p','p',0,{x:0,y:100,z:0}),started=startWorldAction(p,{kind:'cast',element:'fire'},10);Object.assign(p,started.player);
 const state=createElementCombat(10);advanceElementCombat(state,{time:p.action.effectAt,players:new Map([[p.id,p]]),targets:[],environment:{}});
 const publicState=publicElementCombat(state);assert.equal(publicState.projectiles.length,1);
 view.update(p.action.effectAt-.001,publicState);assert.equal(view.stats().activeProjectiles,0);
 view.update(p.action.effectAt,publicState);assert.equal(view.stats().activeProjectiles,1);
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
