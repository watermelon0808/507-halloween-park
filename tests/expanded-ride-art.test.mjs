import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorld } from '../src/world.js';
import { EXPANDED_RIDE_IDS, attachExpandedRideArt } from '../src/expanded-ride-art.js';

async function model(){
  const bytes=await readFile(new URL('../assets/park/expanded-rides.glb',import.meta.url));
  const length=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+length)),original=structuredClone(json);
  json.images=[];json.textures=[];json.materials=[];for(const mesh of json.meshes)for(const primitive of mesh.primitives)delete primitive.material;
  json.buffers[0].uri=`data:application/octet-stream;base64,${bytes.subarray(28+length).toString('base64')}`;
  globalThis.ProgressEvent??=class{constructor(type,values){Object.assign(this,{type},values);}};
  return{asset:await new GLTFLoader().parseAsync(JSON.stringify(json),''),original};
}
function fixture(){
  const previous=globalThis.document;globalThis.document={createElement(){return{getContext(){return{fillRect(){},strokeRect(){},fillText(){}};}};}};
  try{const scene=new THREE.Scene(),world=createWorld(scene);return{scene,world,root:scene.getObjectByName('Halloween Park')};}
  finally{if(previous)globalThis.document=previous;else delete globalThis.document;}
}
function meshes(root){const list=[];root.traverse(node=>{if(node.isMesh)list.push(node);});return list;}
function finite(root){root.updateMatrixWorld(true);root.traverse(node=>assert.ok(node.matrixWorld.elements.every(Number.isFinite),node.name));}
function allPoses(world){return world.attractions.filter(ride=>EXPANDED_RIDE_IDS.includes(ride.id)).flatMap(ride=>[0,.17,.5,.82,.99999].flatMap(p=>ride.seats.flatMap((_,i)=>{const pose=ride.getSeatPose(i,p);return[...pose.position.toArray(),...pose.target.toArray(),...pose.up.toArray()];})));}

test('all fourteen rides have newly authored, textured UV parts in the runtime pack',async()=>{
  const{asset,original}=await model(),report=JSON.parse(await readFile(new URL('../assets/production/expanded-rides-v1/report.json',import.meta.url),'utf8'));
  assert.equal(report.ride_count,14);assert.deepEqual(new Set(report.rides),new Set(EXPANDED_RIDE_IDS));assert.equal(original.images.length,3);
  assert.ok(original.images.every(image=>Number.isInteger(image.bufferView)&&!image.uri));
  assert.equal(original.materials.filter(m=>m.pbrMetallicRoughness?.baseColorTexture&&m.normalTexture&&m.pbrMetallicRoughness.metallicRoughnessTexture).length,6);
  assert.ok(asset.scene.children.length>=35);assert.ok(original.meshes.length<220,'authored surfaces are material-batched');
  for(const id of EXPANDED_RIDE_IDS)assert.ok(asset.scene.getObjectByName(`expanded-${id}-static`));
  for(const node of meshes(asset.scene)){assert.ok(node.geometry.attributes.uv);assert.ok(node.geometry.attributes.normal);assert.ok(node.geometry.attributes.position.array.every(Number.isFinite));}
  const engine=asset.scene.getObjectByName('expanded-train-engine');
  for(const mesh of meshes(engine)){
    const p=mesh.geometry.attributes.position;
    for(let i=0;i<p.count;i++)if(p.getZ(i)<-.55)assert.ok(p.getY(i)<1.4,'locomotive hood/chimney stay below both driver eye levels');
  }
});

test('fourteen existing rigs and seats remain exact while new art follows every full cycle',async()=>{
  const f=fixture(),before=allPoses(f.world),{asset}=await model(),hooks=f.world.expandedRideHooks;
  assert.equal(Object.keys(hooks).length,14);assert.ok(before.length>2000&&before.every(Number.isFinite));
  const oldRod=hooks.jets.movers.rods[0],rodGeometry=oldRod.geometry;
  const attached=attachExpandedRideArt({root:f.root,hooks,asset,cameraOccluders:f.world.cameraOccluders});
  assert.deepEqual(allPoses(f.world),before);assert.notEqual(oldRod.geometry,rodGeometry);assert.equal(oldRod.visible,true);
  const seatsBefore=[];f.root.traverse(node=>{if(node.name.startsWith('ride-seat-'))seatsBefore.push(node);});
  for(const phase of[0,.15,.33,.5,.72,.9,.999999]){
    f.world.update(.016,1000,1,Object.fromEntries(EXPANDED_RIDE_IDS.map(id=>[id,phase])));attached.update(1000,1);finite(f.root);
    for(const id of EXPANDED_RIDE_IDS)assert.equal(hooks[id].staticLegacy.visible,false);
    for(const node of hooks.glider.movers.gliders){
      const bearing=node.children.find(child=>child.name.startsWith('authored-expanded-glider-bogie'));
      const point=bearing.getWorldPosition(new THREE.Vector3()),base=node.getWorldPosition(new THREE.Vector3());
      assert.ok(point.distanceTo(base.add(new THREE.Vector3(0,4.1,0)))<1e-5,'banking seat carrier keeps top bogie on the rail');
    }
  }
  for(const seat of seatsBefore)assert.ok(seat.parent,'original seat Empty survives replacement');
  const plane0=hooks.jets.movers.planes[0].children.find(child=>child.name.startsWith('authored-expanded-jets-plane'));
  const plane1=hooks.jets.movers.planes[1].children.find(child=>child.name.startsWith('authored-expanded-jets-plane'));
  assert.equal(meshes(plane0)[0].geometry,meshes(plane1)[0].geometry);
  assert.deepEqual(allPoses(f.world),before);attached.dispose();attached.dispose();assert.equal(oldRod.geometry,rodGeometry);
  for(const id of EXPANDED_RIDE_IDS)assert.equal(hooks[id].staticLegacy.visible,true);
});

test('actual authored passenger shells leave first-person forward eye lines clear',async()=>{
  const f=fixture(),{asset}=await model(),attached=attachExpandedRideArt({root:f.root,hooks:f.world.expandedRideHooks,asset});
  try{
    const rides=f.world.attractions.filter(ride=>EXPANDED_RIDE_IDS.includes(ride.id));
    for(const p of[0,.25,.5,.75]){
      const clocks=Object.fromEntries(EXPANDED_RIDE_IDS.map(id=>[id,p]));f.world.update(.016,500,1,clocks);attached.update(500,1);f.root.updateMatrixWorld(true);
      for(const ride of rides){
        const surfaces=[];f.root.traverse(node=>{if(node.name.startsWith(`authored-expanded-${ride.id}-`)&&!node.name.includes('-static'))surfaces.push(node);});
        for(let i=0;i<ride.seats.length;i++){
          const pose=ride.getSeatPose(i,p),eye=pose.position.clone().addScaledVector(pose.up,.66),forward=pose.target.clone().sub(pose.position).normalize();
          f.root.updateMatrixWorld(true);const hits=new THREE.Raycaster(eye,forward,.08,2.4).intersectObjects(surfaces,true);
          assert.equal(hits.length,0,`${ride.id} seat${i} phase${p}: ${hits[0]?.object.name}`);
        }
      }
    }
  }finally{attached.dispose();}
});

test('own geometry/material/texture shared across clones disposes once; original assets survive',async()=>{
  const f=fixture(),{asset}=await model(),geometries=new Set(meshes(asset.scene).map(node=>node.geometry));let released=0;
  geometries.forEach(item=>item.addEventListener('dispose',()=>released++));
  const original=f.world.expandedRideHooks.jets.movers.rods[0].geometry;let originalDisposed=0;original.addEventListener('dispose',()=>originalDisposed++);
  const assetArt=attachExpandedRideArt({root:f.root,hooks:f.world.expandedRideHooks,asset});assetArt.dispose();assetArt.dispose();
  assert.equal(released,geometries.size);assert.equal(originalDisposed,0);
});
