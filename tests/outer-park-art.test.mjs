import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createWorld} from '../src/world.js';
import {createOuterEnvironmentHooks,loadOuterParkArt} from '../src/outer-park-art.js';
import {getTrainRailSamples} from '../src/train-track.js';

async function readModel(){
  const bytes=await fs.readFile(new URL('../assets/park/outer-park-environment.glb',import.meta.url)),length=bytes.readUInt32LE(12),original=JSON.parse(bytes.subarray(20,20+length)),json=structuredClone(original);
  const strip=value=>{if(!value||typeof value!=='object')return;for(const key of Object.keys(value))if(key.endsWith('Texture'))delete value[key];else strip(value[key]);};json.materials.forEach(strip);json.images=[];json.textures=[];json.buffers[0].uri='data:application/octet-stream;base64,'+bytes.subarray(length+28).toString('base64');
  globalThis.ProgressEvent??=class{constructor(type,value){Object.assign(this,{type},value);}};
  return{gltf:await new GLTFLoader().parseAsync(JSON.stringify(json),''),original,bytes:bytes.length};
}
test('outer park authored library reuses UV/PBR buffers and replaces static scenery without changing rides/mist/collisions',async()=>{
  const{gltf,original,bytes}=await readModel();assert.ok(bytes<12_000_000);assert.ok(original.images.length>=6&&original.images.every(i=>Number.isInteger(i.bufferView)));
  assert.ok(!original.cameras?.length&&!original.extensions?.KHR_lights_punctual);
  assert.ok(!original.nodes.some(n=>/PREVIEW|SCENERY_LANTERN_LOD/.test(n.name||'')));
  gltf.scene.traverse(o=>{if(!o.isMesh)return;assert.ok(o.geometry.attributes.uv);for(const x of o.geometry.attributes.position.array)assert.ok(Number.isFinite(x));});
  const previous=globalThis.document;globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})};
  let scene,world;try{scene=new THREE.Scene();world=createWorld(scene);}finally{if(previous)globalThis.document=previous;else delete globalThis.document;}
  const root=scene.getObjectByName('Halloween Park'),hooks=createOuterEnvironmentHooks({root}),colliders=world.colliders.slice(),mist=root.getObjectByName('festival-mist-bank');
  assert.ok(hooks.targets.length>30);assert.ok(!hooks.targets.includes(mist));
  const rides=world.attractions.map(r=>[r.id,r.getSeatPose?.(0,0)]),camera=[];
  const art=await loadOuterParkArt({root,hooks,cameraOccluders:camera,loader:{loadAsync:async()=>gltf}});
  assert.ok(hooks.targets.every(o=>!o.visible));assert.ok(mist.visible);assert.deepEqual(world.colliders,colliders);
  assert.ok(art.root.children.some(o=>o.isInstancedMesh),'shared authored buffers are instanced');assert.ok(camera.every(o=>!o.isInstancedMesh),'camera boxes never use a whole instanced cell as a wall');
  assert.ok(art.lightMarkers.length>=40);
  const train=getTrainRailSamples().map(s=>s.position);
  for(const p of art.manifest.sourcePlacements)assert.ok(Math.min(...train.map(q=>Math.hypot(q.x-p.x,q.z-p.z)))>=p.sourceRadius+2.7,'authored crowns leave the real curved train corridor clear');
  for(const[id,pose]of rides){const current=world.attractions.find(r=>r.id===id).getSeatPose?.(0,0);assert.deepEqual(current,pose,`${id} ride pose untouched`);}
  art.update(15,1);for(const o of hooks.targets)o.visible=true;art.update(16,1);assert.ok(hooks.targets.every(o=>!o.visible),'world updates cannot reveal old static overlays');
  let disposed=0;const geometries=new Set();art.root.traverse(o=>{if(o.isMesh)geometries.add(o.geometry);});for(const g of geometries)g.addEventListener('dispose',()=>disposed++);
  art.dispose();art.dispose();assert.equal(disposed,geometries.size);assert.equal(art.root.parent,null);assert.ok(mist.visible);assert.deepEqual(world.colliders,colliders);
});
