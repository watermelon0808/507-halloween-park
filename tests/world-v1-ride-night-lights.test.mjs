import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {Matrix4,PointLight,PropertyBinding,Texture,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createMainParkRideLighting} from '../src/world-v1/main-park-ride-lights.js';

const EXPECTED={
 'ride-carousel':{fixtures:120,accents:1,pooledSources:4},
 'ride-pirate':{fixtures:45,accents:0,pooledSources:2},
 'ride-ferris':{fixtures:96,accents:3,pooledSources:0},
 'ride-coaster':{fixtures:8,accents:0,pooledSources:0},
 'ride-coaster-track-main':{fixtures:4,accents:2,pooledSources:0},
 'ride-drop':{fixtures:0,accents:2,pooledSources:2},
};
const hosts={
 'ride-carousel':['rotor-carousel'],
 'ride-pirate':['hull-pirate','ride-pirate'],
 'ride-coaster':['car-coaster-00-00','car-coaster-00-01'],
 'ride-coaster-track-main':['W1 coaster passenger station'],
};

test('night lighting attaches to real ride nodes, remains bounded, and uses the existing light pool',async()=>{
 const lighting=createMainParkRideLighting(),loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 loader.register(()=>({name:'CPU_RIDE_LIGHTS',loadTexture:()=>Promise.resolve(new Texture())}));
 const manifest=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url)));
 async function readScene(id){
  // The workspace adds the new facilities during packing; shipped models
  // can also be relocated (e.g. the streamed, compressed carousel).
  const url=manifest.assets.find(entry=>entry.id===id)?.url??'/assets/world-v1/rides/'+id.slice(5)+'.glb';
  const bytes=fs.readFileSync(new URL('..'+url,import.meta.url));
  return (await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
 }
 const template=await readScene('ride-night-fixture');
 for(const [id,expected] of Object.entries(EXPECTED)){
  const scene=await readScene(id);
  const sources=lighting.install(id,scene,template);
  assert.deepEqual(lighting.stats().at(-1),{id,...expected});
  assert.deepEqual(lighting.install(id,scene),[]);
  for(const source of sources){
   assert.ok(source.node);
   assert.equal(source.day,0);
   assert.equal(source.mode,'night');
   assert.ok(source.intensity<40&&source.range<=11);
  }
  const lenses=[];
  if(id==='ride-carousel'){
   const lining=scene.getObjectByName('W1_rotor-carousel__E2_cloth').material;
   assert.equal(lining.name,'Carousel backlit woven canopy');
   assert.ok(lining.normalMap&&lining.roughnessMap);
   const crown=scene.getObjectByName('Night fixtures · carousel crown ribs');
   assert.equal(crown.parent.name,'rotor-carousel');
   assert.equal(crown.children[1].count,48);
  }
  if(id==='ride-ferris'){
   const front=scene.getObjectByName('W1_rotor__E2_LIGHT_glow'),rear=scene.getObjectByName('Ferris outer rear lenses');
   const shader={vertexShader:'#include <fog_vertex>',uniforms:{}};
   front.material[0].onBeforeCompile(shader);
   lighting.update(1);assert.equal(shader.uniforms.ferrisNight.value,1);
   lighting.update(0);assert.equal(shader.uniforms.ferrisNight.value,0);
   assert.ok(shader.vertexShader.includes('#include <fog_vertex>'));
   for(const m of front.material){assert.equal(m.depthTest,true);assert.equal(m.fog,true);}
   assert.equal(rear.parent,front.parent);
   assert.equal(rear.geometry,front.geometry);
   assert.equal(rear.geometry.groups.length,2);
   assert.ok(rear.scale.z<0);
   const rail=scene.getObjectByName('W1_rotor__E2_iron');
   assert.equal(rail.material[2].name,'Ferris eight illuminated spokes');
   assert.ok(rail.geometry.groups[2].count>0);
   lenses.push(front.material[1]);
  }
  for(const anchorName of hosts[id]??[]){
   const anchor=scene.getObjectByName(PropertyBinding.sanitizeNodeName(anchorName));
   const groups=anchor.children.filter(n=>n.name.startsWith('Night fixtures'));
   assert.ok(groups.length>0);
   for(const group of groups){
    const [rim,lens]=group.children;
    assert.equal(rim.isInstancedMesh,true);
    assert.equal(lens.isInstancedMesh,true);
    assert.equal(rim.geometry,template.getObjectByName(PropertyBinding.sanitizeNodeName('Ride Light Housing')).geometry);
    assert.equal(lens.geometry,template.getObjectByName(PropertyBinding.sanitizeNodeName('Ride Light Lens')).geometry);
    assert.equal(rim.count,lens.count);
    const initial=new Vector3(),moved=new Vector3(),frame=new Matrix4();
    lens.getMatrixAt(0,frame);
    lens.localToWorld(initial.setFromMatrixPosition(frame));
    anchor.rotation.y+=.25;
    lens.localToWorld(moved.setFromMatrixPosition(frame));
    anchor.rotation.y-=.25;
    assert.ok(initial.distanceTo(moved)>.01);
    lenses.push(lens.material);
   }
  }
  const surfaces=new Set();
  scene.traverse(node=>{
   assert.ok(!(node instanceof PointLight),'emissives must not allocate new render-time light uniforms');
   if(node.isMesh)for(const material of [node.material].flat()){
    if(['E2_LIGHT_glow','Ferris moonlit outer rail','Ferris eight illuminated spokes','Carousel backlit woven canopy','Sealed bronze marker glass','Enamel oxide maroon','Expanded_Controlled_Amber','Expanded_Blackened_Iron'].includes(material.name))surfaces.add(material);
   }
  });
  assert.equal(surfaces.size,expected.accents);
  lighting.update(0);
  for(const material of [...lenses,...surfaces])assert.equal(material.emissiveIntensity,0);
  lighting.update(1);
  for(const material of [...lenses,...surfaces])assert.ok(material.emissiveIntensity>0&&material.emissiveIntensity<=1.8);
 }
 lighting.dispose();
 assert.deepEqual(lighting.stats(),[]);
});
