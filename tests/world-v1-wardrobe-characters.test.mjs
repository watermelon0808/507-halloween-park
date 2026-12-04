import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Box3,PerspectiveCamera,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createDayVisitor,loadDayVisitorPrototype} from '../src/world-v1/day-visitor-avatar.js';
import {createGuestSkin,GUEST_MODELS} from '../src/world-v1/guest-avatar.js';
import {WARDROBE_GUESTS} from '../src/world-v1/wardrobe-guests.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function read(file){
 const b=await fs.readFile(file);return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
}
const original=await read('assets/world-v1/day-visitor/action-reference-03.glb');
const prototype=loadDayVisitorPrototype(original);
test('Gojo can use the normal entry visitor without a finger chain',async()=>{
 const asset=await read('assets/world-v1/entrance-exhibits/'+GUEST_MODELS.gojo);
 const bounds=new Box3().setFromObject(asset.scene,true);
 const actor=createDayVisitor(prototype);
 const driver=actor.group.children[0].children[0];
 const getBone=driver.getObjectByName.bind(driver);
 // Reproduce the legacy runtime profile without removing bones still referenced
 // by the action fixture's own skin.
 driver.getObjectByName=name=>/^(Index|Middle|Pinky|Ring|Thumb)/.test(name)?undefined:getBone(name);
 const guest=createGuestSkin('gojo',driver,{load:async()=>({scene:asset.scene,height:bounds.max.y-bounds.min.y,floor:bounds.min.y})});
 try{
  await guest.ready;
  assert.ok(guest.getBone('Hand_L'));
  assert.equal(guest.getBone('Index_L'),undefined);
 }finally{guest.dispose();actor.dispose();}
});
for(const [id,file] of Object.entries(GUEST_MODELS))test(id+' uses its own animated body and first-person arms',async()=>{
 const asset=await read('assets/world-v1/entrance-exhibits/'+file);
 const entry=WARDROBE_GUESTS[id],holdsProp=['repair-panty','repair-albedo'].includes(entry.profile);
 const bounds=new Box3().setFromObject(asset.scene,true);
 const sleeves=entry.firstPersonFile&&await read('assets/world-v1/entrance-exhibits/'+entry.firstPersonFile);
 const loadGuest=async(_id,{firstPerson}={})=>({scene:firstPerson&&sleeves?sleeves.scene:asset.scene,animations:asset.animations,height:bounds.max.y-bounds.min.y,floor:bounds.min.y});
 const actor=createDayVisitor(prototype,{guest:id,loadGuest});
 const first=createDayVisitor(prototype,{camera:new PerspectiveCamera(),guest:id,loadGuest});
 try{
  for(const a of [actor,first])await a.guestSkin.ready;
  const mount=actor.group.getObjectByName('wardrobe-character-'+id),fp=first.group.getObjectByName(mount.name);
  assert.ok(!actor.group.getObjectByName('VisitorBody').visible&&!first.group.getObjectByName('VisitorArms').visible);
  let total=0,arms=0;
  mount.traverse(n=>{if(n.isSkinnedMesh)total+=n.geometry.index?.count??n.geometry.attributes.position.count;});
  fp.traverse(n=>{if(n.isSkinnedMesh&&n.visible)arms+=n.geometry.index.count;});
  assert.ok(arms>150&&arms<total*.6,JSON.stringify({arms,total}));
  if(id==='class-explorer'){
   assert.ok(sleeves,'the first-person explorer needs its own clean sleeve mesh');
   for(let i=0;i<60;i++)actor.update(1/60,{time:i/60,active:true,grounded:true});
   const hips=actor.guestSkin.getBone('Hips').getWorldPosition(new Vector3());
   const left=actor.getHandPosition('left'),right=actor.getHandPosition('right');
   assert.ok(left.x<hips.x-.15&&right.x>hips.x+.15,
    'both human gloves must sit outside the coat at rest');
  }
  if(id==='class-fairy'){
   const flying={mode:'fly',active:true,flightMoving:true};
   const wing=mount.getObjectByName('wing_LL_root'),wrist=actor.guestSkin.getBone('Hand_L');
   actor.update(1/60,{...flying,time:.07});
   const wingStart=wing.quaternion.clone(),wristStart=wrist.quaternion.clone();
   actor.update(1/60,{...flying,time:.34});
   const grip=actor.group.getObjectByName('broom-grip-left');
   let ancestor=grip,hidden=false;
   while(ancestor){hidden ||= !ancestor.visible;ancestor=ancestor.parent;}
   assert.ok(hidden,'native fairy flight leaves the broom hidden');
   assert.ok(wing.quaternion.angleTo(wingStart)>.03,'the source wing clip still plays');
   assert.ok(wrist.quaternion.angleTo(wristStart)<.6,'use the source hover pose without a large generic arm swing');
   return;
  }
  const leg=actor.guestSkin.getBone('Shin_L'),arm=actor.guestSkin.getBone(holdsProp?'ForeArm_L':'ForeArm_R'),legRest=leg.quaternion.clone(),armRest=arm.quaternion.clone();
  let legAngle=0,armAngle=0,broomGap=0;
  for(let i=0;i<120;i++){
   const action=i>40&&i<80?{id:'guest-cast',kind:'element-fire',element:'fire',startAt:40/60,effectAt:55/60,recoverAt:68/60,endAt:80/60}:null;
   const opts={active:true,time:i/60,moving:i<80,running:i<80,moveDistance:i<80?.105:0,mode:i<80?'walk':'fly',broom:i>=80,action};
   for(const a of [actor,first])a.update(1/60,opts);
   legAngle=Math.max(legAngle,leg.quaternion.angleTo(legRest));armAngle=Math.max(armAngle,arm.quaternion.angleTo(armRest));
   if(i>95)for(const a of [actor,first])for(const side of holdsProp?['left']:['left','right']){
    const grip=a.group.getObjectByName('broom-grip-'+side).getWorldPosition(new Vector3());
    broomGap=Math.max(broomGap,grip.distanceTo(a.getHandPosition(side)));
   }
  }
  assert.ok(legAngle>.18&&armAngle>.25,id+' missing motion '+JSON.stringify({legAngle,armAngle}));
  assert.ok(broomGap<.1,id+' grip gap '+broomGap);
  // Sample the rendered vertices themselves during a running jump. Moving
  // an unweighted control skeleton must not count as character animation.
  const samples=[];
  mount.traverse(mesh=>{
   if(!mesh.isSkinnedMesh)return;
   const g=mesh.geometry,step=Math.max(1,Math.floor(g.attributes.position.count/20));
   for(let i=0;i<g.attributes.position.count;i+=step)samples.push([mesh,i,new Vector3()]);
  });
  const poseMatrices=()=>{actor.group.updateMatrixWorld(true);mount.traverse(mesh=>mesh.skeleton?.update());};
  const vertex=(mesh,i)=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld);
  for(let i=0;i<60;i++)actor.update(1/60,{time:3+i/60,active:true,moving:true,running:true,grounded:true,moveDistance:.10});
  poseMatrices();
  for(const [mesh,i,rest] of samples)rest.copy(vertex(mesh,i));
  let moved=0;
  for(let frame=0;frame<46;frame++){
   const t=4+frame/60;
   actor.update(1/60,{time:t,active:true,moving:true,running:true,grounded:frame>38,moveDistance:.095,
    action:frame<39?{id:'wardrobe-jump',kind:'jump',startAt:4,effectAt:4.10,recoverAt:4.60,endAt:4.72}:null});
   if(frame%7)continue;
   poseMatrices();
   let different=0;for(const [mesh,i,rest] of samples){const delta=vertex(mesh,i).distanceTo(rest);assert.ok(Number.isFinite(delta));if(delta>.018)different++;}
   moved=Math.max(moved,different);
  }
  assert.ok(moved>=Math.max(2,samples.length*.10),id+' mesh does not follow the moving jump '+moved+'/'+samples.length);
 }finally{actor.dispose();first.dispose();}
});

