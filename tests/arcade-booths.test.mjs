import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadArcadeBooths } from '../src/arcade-booths.js';
import { ARCADE_STALLS } from '../src/expansion-rules.js';

async function asset() {
  const bytes=await readFile(new URL('../assets/park/arcade-booths.glb',import.meta.url)),length=bytes.readUInt32LE(12);
  const original=JSON.parse(bytes.subarray(20,20+length)),json=structuredClone(original);
  const remove=value=>{if(!value||typeof value!=='object')return;for(const key of Object.keys(value))if(key.endsWith('Texture'))delete value[key];else remove(value[key]);};
  json.materials.forEach(remove);json.images=[];json.textures=[];json.buffers[0].uri=`data:application/octet-stream;base64,${bytes.subarray(length+28).toString('base64')}`;
  globalThis.ProgressEvent??=class{constructor(type,values){Object.assign(this,{type},values);}};
  return {gltf:await new GLTFLoader().parseAsync(JSON.stringify(json),''),original};
}

test('six original Blender booths retain their real NPC positions, themed dressing and clear eye lines',async()=>{
  const {gltf,original}=await asset(),manifest=JSON.parse(original.scenes[0].extras.sevenZoneManifest);
  assert.equal(manifest.id,'arcade-booths');assert.equal(manifest.arcadeBooths.length,6);
  assert.ok(original.images.length>10&&original.images.every(i=>Number.isInteger(i.bufferView)));
  assert.ok(!original.cameras?.length&&!original.extensions?.KHR_lights_punctual);
  assert.ok(original.meshes.length<100&&manifest.triangles<130000);
  gltf.scene.updateMatrixWorld(true);
  for(const d of ARCADE_STALLS){
    const b=manifest.arcadeBooths.find(b=>b.id===d.id),side=d.district==='west'||d.id==='maze'?-1:1;
    assert.deepEqual(b.npc,d.position);assert.equal(b.position.x,d.position.x+side*4.2);assert.equal(b.rotation,side*-Math.PI/2);
    const origin=new THREE.Vector3(d.position.x,1.65,d.position.z+1.3),ray=new THREE.Raycaster(origin,new THREE.Vector3(0,0,-1),0,1.3);
    assert.equal(ray.intersectObject(gltf.scene,true).length,0,`${d.id} NPC face and normal landing must be unobstructed`);
  }
  gltf.scene.traverse(o=>{if(o.isMesh){assert.ok(o.geometry.attributes.uv);for(const v of o.geometry.attributes.position.array)assert.ok(Number.isFinite(v));}});
});

test('successful attachment replaces six old booth visuals only and restores resources/occluders once',async()=>{
  const root=new THREE.Group(),old=ARCADE_STALLS.map(d=>{const group=new THREE.Group();group.name=`arcade-stall-${d.id}`;const marker=new THREE.Object3D();group.add(marker);root.add(group);return group;});
  const unrelated=new THREE.Object3D();root.add(unrelated);const camera=[unrelated,...old.map(o=>o.children[0])],before=[...camera];
  const {gltf}=await asset(),refs=new Set();gltf.scene.traverse(o=>{if(o.isMesh)refs.add(o.geometry);});let disposed=0;refs.forEach(g=>g.addEventListener('dispose',()=>disposed++));
  const loader={loadAsync:async()=>gltf},pending=loadArcadeBooths({root,cameraOccluders:camera,loader});
  assert.equal(loadArcadeBooths({root,cameraOccluders:camera,loader}),pending);
  const result=await pending;assert.ok(old.every(o=>!o.visible));assert.equal(unrelated.visible,true);assert.deepEqual(camera,[unrelated,result.root]);
  result.update(10,1);result.update(11,0);assert.equal(result.root.parent,root);
  result.dispose();result.dispose();assert.ok(old.every(o=>o.visible));assert.deepEqual(camera,before);assert.equal(disposed,refs.size);
});
