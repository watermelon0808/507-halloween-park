import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {AnimationMixer,DataTexture,Matrix4,PerspectiveCamera,Quaternion,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createAction,getJumpMotion} from '../src/action-rules.js';
import {createDayVisitor,createDayVisitorBroomView,loadDayVisitorPrototype} from '../src/world-v1/day-visitor-avatar.js';
import {VISITOR_RUN_STRIDE,VISITOR_RUN_SUPPORT,VISITOR_WALK_STRIDE} from '../src/world-v1/day-visitor-gait.js';
import {FACE_SHAPE_FIELDS} from '../src/world-v1/face-shape.js';

const referenceAssetPath='../assets/world-v1/day-visitor/action-reference-01.glb';
const referenceBroomPath='../assets/world-v1/day-visitor/action-reference-02.glb';

async function readRigWithoutImageDecoding(path='../assets/world-v1/day-visitor/player.glb',jointCount=42,materialCount=1){
 const bytes=await readFile(new URL(path,import.meta.url));
 const jsonEnd=20+bytes.readUInt32LE(12);
 const json=JSON.parse(bytes.subarray(20,jsonEnd));
 assert.equal(json.skins[0].joints.length,jointCount);
 assert.equal(json.materials.length,materialCount);
 for(const mesh of json.meshes)for(const primitive of mesh.primitives)delete primitive.material;
 for(const field of ['extensionsRequired','extensionsUsed','images','textures','materials'])delete json[field];
 const header=Buffer.from(JSON.stringify(json));
 const paddedLength=(header.byteLength+3)&~3;
 const rebuilt=Buffer.alloc(20+paddedLength+bytes.length-jsonEnd,0x20);
 bytes.copy(rebuilt,0,0,20);rebuilt.writeUInt32LE(rebuilt.length,8);rebuilt.writeUInt32LE(paddedLength,12);
 header.copy(rebuilt,20);bytes.copy(rebuilt,20+paddedLength,jsonEnd);
 const gltf=await new GLTFLoader().parseAsync(rebuilt.buffer.slice(rebuilt.byteOffset,rebuilt.byteOffset+rebuilt.length),'');
 const map=new DataTexture(new Uint8Array([255,255,255,255]),1,1);
 gltf.scene.traverse(node=>{if(node.isSkinnedMesh)node.material.map=map;});
 return loadDayVisitorPrototype(gltf);
}

test('each face slider changes the skinned head only and restoring it leaves the shared original intact',async()=>{
 const asset=await readRigWithoutImageDecoding();
 const edited=createDayVisitor(asset),plain=createDayVisitor(asset);
 const authored=asset.scene.getObjectByName('VisitorBody').geometry;
 const geometry=edited.group.getObjectByName('VisitorBody');
 const original=authored.getAttribute('position');
 const a=new Vector3(), b=new Vector3();
 try{
  for(const field of Object.keys(FACE_SHAPE_FIELDS)){
   edited.setFaceShape({[field]:1});
   assert.notEqual(geometry.geometry,authored);
   assert.equal(geometry.geometry.index.count,authored.index.count);
   assert.deepEqual(geometry.geometry.getAttribute('skinWeight').array,authored.getAttribute('skinWeight').array);
   const sculpted=geometry.geometry.getAttribute('position');
   let count=0;
   for(let i=0;i<sculpted.count;i++){
    a.fromBufferAttribute(original,i);b.fromBufferAttribute(sculpted,i);
    if(a.distanceToSquared(b)<1e-12)continue;
    assert.ok(a.y>1.47&&a.y<1.64,`${field} changed a vertex outside the face`);
    count++;
   }
   assert.ok(count>30,`${field} changed too few vertices (${count})`);
   assert.equal(plain.group.getObjectByName('VisitorBody').geometry,authored);
  }
  edited.setFaceShape({});
  assert.equal(geometry.geometry,authored);
 }finally{edited.dispose();plain.dispose();}
});

test('a partial prop reach samples once and its release follows the visitor into a run',async()=>{
 const asset=await readRigWithoutImageDecoding('../assets/world-v1/day-visitor/action-reference-03.glb',68,2);
 const actors=[createDayVisitor(asset),createDayVisitor(asset)];
 const localPalm=actor=>actor.group.worldToLocal(actor.getHandPosition('right'));
 const dt=1/60,target=new Vector3(.22,1.05,-.3);
 try{
  const hold={handTargets:{right:target},handWeight:.4};
  for(let frame=0;frame<60;frame++)
   for(const actor of actors)actor.update(dt,{time:frame*dt,...hold});
  const pose={time:1,...hold};
  for(const actor of actors)actor.update(dt,pose);
  const palm=localPalm(actors[0]);
  for(let i=0;i<10;i++)actors[0].update(0,pose);
  assert.ok(localPalm(actors[0]).distanceTo(palm)<1e-7,'a repeated sample accumulated grip rotations');
  for(let step=1;step<=18;step++){
   actors[0].group.position.z-=8*dt;
   actors[0].group.rotation.y=step*.04;
   for(const actor of actors)actor.update(dt,{time:1+step*dt,moving:true,running:true,moveDistance:8*dt});
   assert.ok(localPalm(actors[0]).distanceTo(localPalm(actors[1]))<1e-6,'released hand stayed attached to a point in the world');
  }
 }finally{for(const actor of actors)actor.dispose();}
});

test('main park jump keeps the hands to either side of the shirt through takeoff',async()=>{
 const asset=await readRigWithoutImageDecoding('../assets/world-v1/day-visitor/action-reference-03.glb',68,2);
 const mixer=new AnimationMixer(asset.scene),clip=asset.clips.get('jump');
 mixer.clipAction(clip).play();
 const center=new Vector3(),finger=new Vector3();
 for(let i=0;i<=20;i++){
  mixer.setTime(i/120);
  asset.scene.updateMatrixWorld(true);
  asset.scene.getObjectByName('Chest').getWorldPosition(center);
  for(const side of ['L','R']){
   asset.scene.getObjectByName('MiddleTip_'+side).getWorldPosition(finger);
   assert.ok(Math.abs(finger.x-center.x)>.17,`Hand crossed the torso centre at ${i}/120 s`);
  }
 }
 mixer.stopAllAction();
});

for(const profile of ['preview','reference-03'])test(`third-person jump (${profile}) keeps a low arm swing and distinct knee tuck`,async()=>{
 const asset=profile==='preview'?await readRigWithoutImageDecoding():
  await readRigWithoutImageDecoding('../assets/world-v1/day-visitor/action-reference-03.glb',68,2);
 const actor=createDayVisitor(asset),jump=createAction('jump',.5),step=1/120;
 const at=name=>actor.group.getObjectByName(name).getWorldPosition(new Vector3());
 const bend=side=>Math.PI-at('Thigh_'+side).sub(at('Shin_'+side)).angleTo(at('Foot_'+side).sub(at('Shin_'+side)));
 const initialWrist=at('Hand_L').y;
 let rise=0,split=0;
 try{
  for(let frame=0;frame<190;frame++){
   const time=frame*step,airborne=time>=jump.effectAt&&time<jump.recoverAt;
   actor.update(step,{time,grounded:!airborne,action:time>=jump.startAt?jump:null});
   if(!airborne)continue;
   const left=at('Hand_L').y,right=at('Hand_R').y;
   assert.ok(Math.max(left,right)<at('Chest').y+.04,'the wrists rose to the shoulders');
   rise=Math.max(rise,left-initialWrist);
   split=Math.max(split,Math.abs(bend('L')-bend('R')));
  }
  assert.ok(rise>.10,'the wrists stayed pinned to the hips');
  assert.ok(split>Math.PI/12,'the legs held the same pose throughout the jump');
 }finally{actor.dispose();}
});

for(const profile of ['preview','reference-03'])test(`first-person jumps (${profile}) clear the lens and the previous grip`,async()=>{
 const asset=profile==='preview'?await readRigWithoutImageDecoding():
  await readRigWithoutImageDecoding('../assets/world-v1/day-visitor/action-reference-03.glb',68,2);
 const camera=new PerspectiveCamera(62,1.91,.06,100),comparisonCamera=camera.clone();
 const plain=createDayVisitor(asset,{camera}),releasing=createDayVisitor(asset,{camera:comparisonCamera});
 const mesh=plain.group.getObjectByName('VisitorArms'),point=new Vector3(),compare=new Vector3();
 const step=1/120,action=createAction('jump',1),held={left:new Vector3(-.12,-.05,-.3)};
 let visibleSamples=0,minDepth=Infinity;
 try{
  for(let i=0;i<120;i++){
   plain.update(step,{time:i*step,active:true,grounded:true,mode:'walk',handTargets:{}});
   releasing.update(step,{time:i*step,active:true,grounded:true,mode:'walk',handTargets:held});
  }
  for(let i=0;i<=Math.ceil((action.endAt-action.startAt)/step);i++){
   const time=action.startAt+i*step,airborne=time>=action.effectAt&&time<action.recoverAt;
   const pose={time,active:true,action,moving:true,running:true,grounded:!airborne,mode:'walk'};
   plain.update(step,pose);releasing.update(step,pose);
   camera.updateMatrixWorld(true);comparisonCamera.updateMatrixWorld(true);
   if(time<action.endAt)for(const hand of ['left','right']){
    plain.getHandPosition(hand,point);releasing.getHandPosition(hand,compare);
    assert.ok(point.distanceTo(compare)<1e-6,'a released grip dragged a hand during the jump');
   }
   if(!airborne)continue;
   const count=mesh.geometry.getAttribute('position').count;
   for(let vertex=0;vertex<count;vertex++){
    mesh.getVertexPosition(vertex,point).applyMatrix4(mesh.matrixWorld);
    const depth=-point.z;
    if(depth<=camera.near)continue;
    point.project(camera);
    if(Math.abs(point.x)>1||Math.abs(point.y)>1)continue;
    visibleSamples++;
    minDepth=Math.min(minDepth,depth);
    assert.ok(Math.abs(point.x)>.16||point.y<-.32,'arm entered the central sightline');
   }
  }
  assert.ok(visibleSamples>1000,`the jump should show the arm swing (${visibleSamples} samples)`);
  assert.ok(minDepth>.49,'visible arm geometry got too close to the camera');
  assert.deepEqual(camera.position.toArray(),[0,0,0]);
 }finally{plain.dispose();releasing.dispose();}
});

test('the broom view fits both arms below the camera while keeping authored palms on the same shaft',async()=>{
 const asset=await readRigWithoutImageDecoding(referenceBroomPath,68,2),camera=new PerspectiveCamera(62,16/9,.03,100);
 const actor=createDayVisitor(asset),hands=createDayVisitor(asset,{camera});
 const takeoff=createAction('broom-takeoff',1,{effectAt:1.96,recoverAt:2.48,endAt:2.66});
 const landing=createAction('broom-land',3.4,{effectAt:4.36,recoverAt:4.54,endAt:5.04});
 const actors=[actor,hands],dt=1/120;
 const meshes=actors.map(actor=>actor.group.getObjectByName('VisitorArms'));
 const preserved=meshes[0].skeleton.bones.map(bone=>bone.name)
  .filter(name=>/^(ForeArm_|ElbowSupport|WristSupport|Knu_|Index|Middle|Ring|Pinky|Thumb)/.test(name));
 const {bones,boneInverses}=meshes[0].skeleton;
 const wristCenters=['Hand_L','Hand_R'].map(name=>new Vector3().setFromMatrixPosition(boneInverses[bones.findIndex(bone=>bone.name===name)].clone().invert()));
 const bindVertex=meshes[0].geometry.getAttribute('position'),point=new Vector3(),wristVertices=[];
 for(let vertex=0;vertex<bindVertex.count;vertex++){
  point.fromBufferAttribute(bindVertex,vertex).applyMatrix4(meshes[0].bindMatrix);
  if(wristCenters.some(wrist=>point.distanceToSquared(wrist)<.078**2))wristVertices.push(vertex);
 }
 try{
  assert.equal(hands.authoredBroom,true);
  assert.ok(preserved.length>24&&wristVertices.length>30);
  let visibleFrames=0;
  for(let i=0;i<=Math.round(5.16/dt);i++){
   const time=i*dt,broom=time>=takeoff.effectAt&&time<landing.effectAt;
   const action=time>=takeoff.startAt&&time<takeoff.endAt?takeoff:time>=landing.startAt&&time<landing.endAt?landing:null;
   camera.rotation.set(.6*Math.sin(time*3.2),1.8*Math.cos(time*2.4),.08*Math.sin(time*4),'YXZ');
   camera.updateMatrixWorld(true);
   for(const actor of actors)actor.update(dt,{active:true,time,action,broom,flightBank:action?.kind==='broom-land'?.55*Math.sin(time*9):0});
   const props=actors.map(actor=>actor.group.getObjectByName('skeleton-broom'));
   assert.deepEqual(props.map(p=>p.scale.toArray()),[[1,1,1],[1,1,1]]);
   assert.equal(props[0].visible,props[1].visible);
   if(!props[0].visible)continue;
   visibleFrames++;
   for(const side of ['left','right']){
    const [fullPalm,viewPalm]=actors.map((actor,n)=>props[n].worldToLocal(actor.getHandPosition(side)));
    assert.ok(fullPalm.distanceTo(viewPalm)<.006,`${side} left the authored grip at ${time}`);
    const relative=actors.map((actor,n)=>props[n].getWorldQuaternion(new Quaternion()).invert().multiply(actor.getHandQuaternion(side)).normalize());
    assert.ok(relative[0].angleTo(relative[1])<.0001,`${side} wrist changed relative to the shaft`);
   }
   if(i%6===0){
    for(const name of preserved){
     const nodes=actors.map(actor=>actor.group.getObjectByName(name));
     const relative=nodes.map((bone,n)=>props[n].getWorldQuaternion(new Quaternion()).invert().multiply(bone.getWorldQuaternion(new Quaternion())).normalize());
     const positions=nodes.map((bone,n)=>props[n].worldToLocal(bone.getWorldPosition(new Vector3())));
     assert.ok(relative[0].angleTo(relative[1])<.0001,`${name} rotated away from the authored grip`);
     assert.ok(positions[0].distanceTo(positions[1])<.006,`${name} moved away from the authored grip`);
    }
    for(const actor of actors)actor.group.updateMatrixWorld(true);
    const matrices=props.map((prop,n)=>new Matrix4().copy(prop.matrixWorld).invert().multiply(meshes[n].matrixWorld));
    for(const id of wristVertices.filter((_,n)=>n%5===0)){
     const [native,view]=meshes.map((mesh,n)=>mesh.getVertexPosition(id,new Vector3()).applyMatrix4(matrices[n]));
     assert.ok(native.distanceTo(view)<.006,`skinned wrist vertex ${id} warped at ${time}`);
    }
   }
   if(!action&&broom){
    for(const side of ['L','R']){
     const upper=hands.group.getObjectByName('UpperArm_'+side).getWorldPosition(new Vector3()).project(camera);
     assert.ok(upper.y<-.9,`${side} shoulder interrupted the view`);
    }
   }
  }
  assert.ok(visibleFrames>250);
 }finally{actor.dispose();hands.dispose();}
});

test('visitor assets keep human hands through running, cast, takeoff, landing and both ride views',async()=>{
 const asset=await readRigWithoutImageDecoding(),camera=new PerspectiveCamera(),actor=createDayVisitor(asset),hands=createDayVisitor(asset,{camera}),prop=createDayVisitorBroomView(camera);
 try{
  for(const [kind,options,clip] of [
   ['walk',{moving:true},'walk'],['run',{moving:true,running:true},'run'],['jump',{action:createAction('jump',10)},'jump'],
   ['cast',{action:createAction('element-fire',10)},'cast'],
   ['takeoff',{action:createAction('broom-takeoff',10)},'mount'],['flight',{broom:true},'broom'],
   ['swimming',{mode:'swim'},'swim'],['seated',{seated:true},'sit'],
  ]){
   actor.update(1/60,{time:10.15,...options});
   assert.equal(actor.activeClip,clip,kind);
   assert.ok(actor.getHandPosition('right').toArray().every(Number.isFinite),kind);
  }
  camera.position.set(4,7,-6);
  camera.rotation.set(.18,.87,0,'YXZ');
  const broom=actor.group.getObjectByName('skeleton-broom');
  for(let i=0;i<90;i++){
   const time=20+i/60;
   prop.update(true,time);
   actor.update(1/60,{time,broom:true});
   hands.update(1/60,{time,active:true,broom:true,handTargets:prop.getHandTargets(),gripAxis:prop.getGripAxis()});
  }
  for(const side of ['left','right']){
   const marker=broom.getObjectByName('broom-grip-'+side);
   const target=prop.root.getObjectByName('broom-grip-'+side);
   assert.ok(actor.getHandPosition(side).distanceTo(marker.getWorldPosition(new Vector3()))<.045,side+' third-person grip');
   assert.ok(hands.getHandPosition(side).distanceTo(target.getWorldPosition(new Vector3()))<.045,side+' first-person grip');
  }
  for(let i=0;i<35;i++)hands.update(1/60,{time:22+i/60,active:true});
  assert.equal(hands.group.visible,false);
  assert.equal(hands.group.getObjectByName('VisitorBody').visible,false);
 }finally{actor.dispose();hands.dispose();prop.dispose();}
});

test('a running cast preserves legs and free-arm swing while re-aiming the authored casting chain',async()=>{
 const asset=await readRigWithoutImageDecoding(),straight=createDayVisitor(asset),aimed=createDayVisitor(asset),gait=createDayVisitor(asset);
 const action=createAction('element-fire',4),dt=1/120,forearm='ForeArm_R',hand='Hand_R';
 const bone=(actor,name)=>actor.group.getObjectByName(name);
 try{
  for(let i=-12;i<82;i++){
   const time=action.effectAt+i*dt,controls={time,moving:true,running:true,grounded:true,moveDistance:8*dt};
   straight.update(dt,{...controls,action});
   aimed.update(dt,{...controls,action:{...action,aimYawOffset:i< -7?0:.88,aimPitch:.18}});
   gait.update(dt,controls);
   for(const name of ['Hips','Thigh_L','Shin_L','Foot_L','Thigh_R','Shin_R','Foot_R','ForeArm_L']){
    assert.deepEqual(bone(straight,name).quaternion.toArray(),bone(gait,name).quaternion.toArray(),name);
    assert.deepEqual(bone(aimed,name).position.toArray(),bone(straight,name).position.toArray(),name);
   }
   assert.deepEqual(bone(straight,forearm).quaternion.toArray(),bone(aimed,forearm).quaternion.toArray());
   assert.deepEqual(bone(straight,hand).quaternion.toArray(),bone(aimed,hand).quaternion.toArray());
   if(i===0){
    const released=aimed.getHandPosition('right');
    assert.ok(released.toArray().every(Number.isFinite));
    assert.ok(released.distanceTo(straight.getHandPosition('right'))>.25);
   }
   if(time>action.effectAt+.57)assert.ok(aimed.getHandPosition('right').distanceTo(gait.getHandPosition('right'))<1e-7);
  }
  assert.equal(aimed.activeClip,'run');
  const frozen={time:action.effectAt+.24,moving:true,running:true,grounded:true,moveDistance:0,action:{...action,aimYawOffset:.88,aimPitch:.18}};
  aimed.update(0,frozen);
  const handAtRest=aimed.getHandPosition('right');
  for(let i=0;i<15;i++)aimed.update(0,frozen);
  assert.ok(handAtRest.distanceTo(aimed.getHandPosition('right'))<1e-7,'repeat pose sampling cannot accumulate hand rotation');
 }finally{straight.dispose();aimed.dispose();gait.dispose();}
});

test('the reference visitor keeps intermediate fingers and volume joints in sync after a cast',async()=>{
 const asset=await readRigWithoutImageDecoding(referenceAssetPath,68,2);
 assert.equal(asset.authoredActionPhases,true);
 const actor=createDayVisitor(asset),action=createAction('element-fire',2);
 try{
  for(let frame=0;frame<80;frame++)actor.update(1/120,{
   time:Math.min(action.effectAt,action.startAt+frame/120),moving:true,running:true,grounded:true,
   moveDistance:8/120,action:{...action,aimYawOffset:.36},
  });
  const mesh=actor.group.getObjectByName('VisitorArms'),{bones,boneInverses}=mesh.skeleton;
  const rest=name=>{
   const index=bones.findIndex(bone=>bone.name===name),bone=bones[index],local=boneInverses[index].clone().invert();
   const parent=bones.indexOf(bone.parent);
   if(parent>=0)local.premultiply(boneInverses[parent]);
   const result=bone.quaternion.clone();
   local.decompose(new Vector3(),result,new Vector3());
   return result;
  };
  const finger=actor.group.getObjectByName('IndexMid_R'),clip=asset.clips.get('cast');
  const values=clip.tracks.find(track=>track.name==='IndexMid_R.quaternion').createInterpolant().evaluate(clip.duration*.42);
  assert.ok(finger.quaternion.clone().normalize().angleTo(finger.quaternion.clone().fromArray(values).normalize())<1e-6);
  const supports=JSON.parse(mesh.userData.visitor_joint_supports);
  assert.equal(supports.length,16);
  for(const [name,driver,fraction] of supports){
   const support=bones.find(bone=>bone.name===name),current=bones.find(bone=>bone.name===driver);
   const delta=rest(driver).invert().multiply(current.quaternion).normalize();
   const expected=rest(name).multiply(delta.clone().identity().slerp(delta,fraction));
   assert.ok(support.quaternion.clone().normalize().angleTo(expected.normalize())<1e-6,name);
  }
 }finally{actor.dispose();}
});

test('the reference hand returns to a running swing without reversing to re-aim a released fireball',async()=>{
 const asset=await readRigWithoutImageDecoding(referenceAssetPath,68,2);
 const action=createAction('element-fire',2),dt=1/120;
 for(const aimYawOffset of [-1.42,1.42]){
  for(const offset of [0,5,10,15,20,25,30,35]){
   const actor=createDayVisitor(asset);
   const palm=new Vector3(),previous=new Vector3();
   try{
    for(let frame=0;frame<140+offset;frame++){
     const time=action.startAt+(frame-offset)*dt;
     actor.update(dt,{time,grounded:true,moving:true,running:true,moveDistance:8*dt,action:{...action,aimYawOffset}});
     actor.getHandPosition('right',palm);
     if(time>action.effectAt+.3&&time<action.effectAt+.55){
      assert.ok(palm.distanceTo(previous)<.062,'return to gait should not cause an arm snap');
     }
     previous.copy(palm);
    }
   }finally{actor.dispose();}
  }
 }
});

test('walking and running place the opposite wrist forward throughout each clear step',async()=>{
 const asset=await readRigWithoutImageDecoding();
 for(const [speed,stride,running] of [[3.8,VISITOR_WALK_STRIDE,false],[8,VISITOR_RUN_STRIDE,true]]){
  const actor=createDayVisitor(asset);
  const point=new Vector3(),z=name=>actor.group.getObjectByName(name).getWorldPosition(point).z;
  const samples=96,delta=stride/samples,dt=delta/speed;
  try{
   let clearSamples=0;
   for(let i=1;i<=samples*2;i++){
    actor.group.position.z-=delta;
    actor.update(dt,{time:i*dt,moving:true,running,moveDistance:delta,grounded:true});
    if(i<=samples)continue;
    const feet=z('Foot_L')-z('Foot_R');
    if(Math.abs(feet)<.12)continue;
    clearSamples++;
    assert.ok((z('Hand_L')-z('Hand_R'))*feet<0,'same-side wrist and ankle lead together');
   }
   assert.ok(clearSamples>samples/2,'expected a full gait cycle');
  }finally{actor.dispose();}
 }
});

test('a sprint follows actual travel with a planted leg, including the first step after a running jump',async()=>{
 const actor=createDayVisitor(await readRigWithoutImageDecoding(referenceAssetPath,68,2));
 const left=actor.group.getObjectByName('Toe_L'),right=actor.group.getObjectByName('Toe_R');
 const ankle=actor.group.getObjectByName('Foot_L'),foot=new Vector3(),sample=new Vector3();
 const dt=1/120,travel=8*dt;
 try{
  let distance=0,contactOrigin=null,contactCycle=-1,maxSlip=0,contactSamples=0;
  for(let i=1;i<=180;i++){
   distance+=travel;
   actor.group.position.z=-distance;
   actor.update(dt,{time:i*dt,grounded:true,moving:true,running:true,moveDistance:travel});
   const cycle=distance/VISITOR_RUN_STRIDE,phase=cycle%1;
   if(distance<3||phase<.025||phase>VISITOR_RUN_SUPPORT-.018)continue;
   ankle.getWorldPosition(foot);
   if(Math.floor(cycle)!==contactCycle){contactOrigin=foot.clone();contactCycle=Math.floor(cycle);}
   contactSamples++;
   maxSlip=Math.max(maxSlip,Math.abs(foot.z-contactOrigin.z));
  }
  assert.ok(contactSamples>=14);
  assert.ok(maxSlip<.025,`support foot slid ${maxSlip.toFixed(4)} m`);

  const jump=createAction('jump',2);
  const landing=jump.recoverAt;
  let landed=false;
  for(let i=0;i<160;i++){
   const time=2+i*dt,airborne=time>=jump.effectAt&&time<landing;
   distance+=travel;
   actor.group.position.set(0,airborne?6*(time-jump.effectAt)-8*(time-jump.effectAt)**2:0,-distance);
   actor.update(dt,{time,action:time<jump.endAt?jump:null,grounded:!airborne,moving:true,running:true,moveDistance:travel});
   if(time>=landing&&!landed){
    landed=true;
    assert.ok(Math.min(left.getWorldPosition(foot).y,right.getWorldPosition(sample).y)<.09,
     'the next running foot should be at ground height on touchdown');
   }
  }
  assert.ok(landed);
  assert.equal(actor.activeClip,'run');
 }finally{actor.dispose();}
});

test('production shoes stay planted through a running turn, jumping contact and a standing cast',async()=>{
 const asset=await readRigWithoutImageDecoding('../assets/world-v1/day-visitor/action-reference-03.glb',68,2);
 const actor=createDayVisitor(asset),body=actor.group.getObjectByName('VisitorBody');
 const point=new Vector3(),sole=[],attrs=body.geometry.attributes,dt=1/120;
 for(let vertex=0;vertex<attrs.position.count;vertex++){
  const drive=body.skeleton.bones[attrs.skinIndex.getX(vertex)].name;
  if(/^(Foot|Toe)_[LR]$/.test(drive)&&body.localToWorld(body.getVertexPosition(vertex,point)).y<.10)sole.push(vertex);
 }
 assert.ok(sole.length>1000);
 const floor=()=>{
  actor.group.updateMatrixWorld(true);
  let low=Infinity;
  for(const vertex of sole)low=Math.min(low,body.localToWorld(body.getVertexPosition(vertex,point)).y);
  return low;
 };
 const ankle=['L','R'].map(side=>actor.group.getObjectByName('Foot_'+side));
 const toe=['L','R'].map(side=>actor.group.getObjectByName('Toe_'+side));
 const origins=[new Vector3(),new Vector3()],cycles=[-1,-1];
 const jump=createAction('jump',1.5),cast=createAction('element-fire',3.5);
 const hip=actor.group.getObjectByName('Hips'),travel=7*dt;
 let distance=0,highestHip=0,drop=0,middleAir=false,firstLanding=false;
 try{
  for(let frame=0;frame<550;frame++){
   const time=frame*dt,moving=time<2.9;
   const action=time>=jump.startAt&&time<jump.endAt?jump:time>=cast.startAt&&time<cast.endAt?cast:null;
   const height=getJumpMotion(action,time,0)?.offset??0;
   if(moving){
    distance+=travel;
    const yaw=1.8*Math.min(time,1.4);
    actor.group.rotation.y=yaw;
    actor.group.position.x-=Math.sin(yaw)*travel;
    actor.group.position.z-=Math.cos(yaw)*travel;
   }
   actor.group.position.y=height;
   const expectedRoot=actor.group.position.clone();
   actor.update(dt,{time,action,grounded:height<=0,moving,running:moving,moveDistance:moving?travel:0});
   assert.deepEqual(actor.group.position.toArray(),expectedRoot.toArray());
   if(time>.4&&time<1.42){
    assert.ok(floor()>-.001,'a skinned shoe crossed the ground');
    for(let i=0;i<2;i++){
     const cycle=distance/VISITOR_RUN_STRIDE+i*.5,phase=cycle%1;
     if(phase<.025||phase>.18)continue;
     toe[i].getWorldPosition(point);
     if(cycles[i]!==Math.floor(cycle)){origins[i].copy(point);cycles[i]=Math.floor(cycle);}
     assert.ok(Math.hypot(point.x-origins[i].x,point.z-origins[i].z)<.019,'support toe skidded around the turn');
    }
   }
   if(frame===240){
    const [left,right]=ankle.map(node=>actor.group.worldToLocal(node.getWorldPosition(new Vector3())));
    assert.ok(Math.abs(left.z-right.z)>.19,'the airborne feet collapsed onto the same fore/aft line');
    middleAir=true;
   }
   if(!firstLanding&&time>=jump.recoverAt){
    assert.ok(Math.abs(floor())<.009,'a shoe must accept weight on the first grounded update');
    firstLanding=true;
   }
   if(Math.abs(time-cast.startAt)<dt/2){
    highestHip=hip.getWorldPosition(point).y;
    ankle.forEach((node,i)=>node.getWorldPosition(origins[i]));
   }
   if(time>=cast.startAt&&time<cast.effectAt+.09){
    drop=Math.max(drop,highestHip-hip.getWorldPosition(point).y);
    assert.ok(Math.abs(floor())<.004);
    ankle.forEach((node,i)=>{
     node.getWorldPosition(point);
     assert.ok(Math.hypot(point.x-origins[i].x,point.z-origins[i].z)<.003,'a planted casting ankle slid');
    });
   }
  }
  assert.ok(middleAir&&firstLanding&&drop>.037);
 }finally{actor.dispose();}
});
