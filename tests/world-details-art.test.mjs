import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWorld } from '../src/world.js';
import { createLakeLife } from '../src/lake-life.js';
import { attachWorldDetails } from '../src/world-details-art.js';
async function model() {
  const bytes = await readFile(new URL('../assets/park/world-details.glb', import.meta.url)), length = bytes.readUInt32LE(12), json = JSON.parse(bytes.subarray(20, 20 + length)), original = structuredClone(json);
  json.images = []; json.textures = [];
  for (const m of json.materials) { delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.pbrMetallicRoughness.baseColorTexture; delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  json.buffers[0].uri = `data:application/octet-stream;base64,${bytes.subarray(28 + length).toString('base64')}`;
  globalThis.ProgressEvent ??= class { constructor(type, values) { Object.assign(this, { type }, values); } };
  return { asset: await new GLTFLoader().parseAsync(JSON.stringify(json), ''), original };
}
function fixture() {
  const doc = globalThis.document; globalThis.document = { createElement() { return { getContext() { return { fillRect() {}, strokeRect() {}, fillText() {} }; } }; } };
  try { const scene = new THREE.Scene(), world = createWorld(scene), lakeLife = createLakeLife(scene); return { scene, world, lakeLife }; }
  finally { if (doc) globalThis.document = doc; else delete globalThis.document; }
}
function meshes(root) { const found = []; root.traverse(n => { if (n.isMesh) found.push(n); }); return found; }
test('an authored escort ghost is independently placeable and stays visible in daytime without mutating ambient ghosts',async()=>{
  const {asset}=await model(),f=fixture(),art=attachWorldDetails({...f,asset});
  const a=art.getTemplate('ghost-water'),b=art.getTemplate('ghost-water');assert.ok(a&&b);assert.notEqual(a,b);assert.equal(a.parent,null);assert.equal(a.userData.authoring,'Blender');
  const am=meshes(a)[0],bm=meshes(b)[0];assert.equal(am.geometry,bm.geometry,'authored mesh is shared');const opacity=[am.material].flat()[0].opacity;
  a.position.set(10,-45,-40);art.update(100,0);assert.equal([am.material].flat()[0].opacity,opacity,'daytime fading only belongs to ambient instances');assert.deepEqual(b.position.toArray(),[0,0,0]);
  assert.equal(art.getTemplate('arbitrary-missing-model'),null);art.dispose();assert.equal(art.getTemplate('ghost-water'),null);f.lakeLife.dispose();
});
test('world details export keeps UV/PBR and split source templates for living sea/lake scenery', async () => {
  const { asset, original } = await model(); assert.equal(original.images.length, 3);
  for (const key of ['ocean-environment','ocean-dome-carrier','fish','shark-body','shark-tail','jelly','ghost-air','ghost-land','ghost-water','lake-environment','district-gate','photo-set','cemetery']) assert.ok(asset.scene.getObjectByName(key), key);
  assert.ok(original.materials.filter(m => m.pbrMetallicRoughness.baseColorTexture && m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture).length >= 5);
  for (const mesh of meshes(asset.scene)) { assert.ok(mesh.geometry.attributes.uv && mesh.geometry.attributes.normal); assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite)); }
  const wave=meshes(asset.scene.getObjectByName('ocean-water-carrier'))[0].geometry,p=wave.attributes.position,uv=wave.attributes.uv;
  assert.ok(p.count>10000&&(wave.index.count/3)>20000,'authored ocean carrier has enough vertices for actual wave displacement');
  for(let i=0;i<p.count;i++){assert.ok(Math.abs(uv.getX(i)-(.5+(p.getX(i)-530)/460))<1e-6);assert.ok(Math.abs(uv.getY(i)-(.5-(p.getZ(i)+10)/380))<1e-6,'runtime vUv matches the former planar water shader');}
});
test('new bodies retain fish instances, sharks/ghost routes, player collision and the exact dome shader', async () => {
  const f = fixture(), l = f.lakeLife.artHooks, o = f.world.oceanScenery.artHooks, { asset } = await model();
  const colliderCount = f.world.colliders.length, originalCollider = JSON.stringify(f.world.colliders), water = o.water, shader = o.dome.material;
  f.lakeLife.update(.016, 100, 1); f.world.oceanScenery.update(100, 1);
  const points = l.sharks.map(s => s.group.position.toArray()), ghosts = f.lakeLife.interactables.map(g => g.position.toArray()), fish = [...l.fish.instanceMatrix.array];
  const art = attachWorldDetails({ ...f, asset });
  assert.equal(art.lightMarkers.length,20);
  const fixtureGlow=meshes(o.root.getObjectByName('authored-world-detail-ocean-environment')).flatMap(n=>[n.material].flat()).find(m=>m.name==='WorldDetail_Restrained_Seafoam');
  const creatureGlow=meshes(o.jellies[0].getObjectByName('authored-world-detail-jelly')).flatMap(n=>[n.material].flat()).find(m=>m.name==='WorldDetail_Restrained_Seafoam');
  assert.notEqual(fixtureGlow,creatureGlow);const fixtureBase=fixtureGlow.emissiveIntensity,creatureBase=creatureGlow.emissiveIntensity;art.update(100,0);assert.ok(Math.abs(fixtureGlow.emissiveIntensity-fixtureBase*.05)<1e-10);assert.equal(creatureGlow.emissiveIntensity,creatureBase,'biological glow is independent from daytime fixtures');
  f.lakeLife.update(.016, 100, 1); f.world.oceanScenery.update(100, 1); art.update(100, 1); f.scene.updateMatrixWorld(true);
  assert.equal(JSON.stringify(f.world.colliders.slice(0,colliderCount)), originalCollider); assert.equal(o.water, water); assert.equal(o.dome.material, shader);
  const solids=f.world.colliders.slice(colliderCount);assert.ok(solids.length>40&&solids.every(b=>Object.values(b).every(v=>typeof v!=='number'||Number.isFinite(v))));
  const blocked=(x,y,z)=>solids.some(b=>x>b.minX&&x<b.maxX&&z>b.minZ&&z<b.maxZ&&y+1.8>b.minY&&y<b.maxY);
  assert.equal(blocked(0,0,30),false,'photo NPC and central walkway remain clear');assert.equal(blocked(292,.29,43.3),false,'harbor NPC landing remains clear');
  assert.equal(blocked(291.5,.29,38.7),true,'new canopy post is solid');
  assert.deepEqual(l.sharks.map(s => s.group.position.toArray()), points); assert.deepEqual(f.lakeLife.interactables.map(g => g.position.toArray()), ghosts); assert.deepEqual([...l.fish.instanceMatrix.array], fish);
  assert.ok(l.fish.geometry.attributes.uv && Array.isArray(l.fish.material)); assert.equal(l.fish.count, 64); assert.equal(o.fish.count, 128);
  const shaderProbe={uniforms:{},vertexShader:'#include <begin_vertex>'};o.fish.material[0].onBeforeCompile(shaderProbe);art.update(1794460000,1);assert.ok(shaderProbe.uniforms.uFishTime.value>=0&&shaderProbe.uniforms.uFishTime.value<20*Math.PI,'epoch time is wrapped before reaching GPU float');
  assert.deepEqual(o.dome.position.toArray(), [0,0,0]); assert.deepEqual(o.dome.scale.toArray(), [1,1,1]);
  const authored = l.sharks[0].tail.getObjectByName('authored-world-detail-shark-tail'); assert.ok(authored);
  f.lakeLife.update(.016, 101, 1); assert.notEqual(l.sharks[0].tail.rotation.y, 0);
  for (const t of [0, 16, 1000, NaN]) { art.update(t, .5); f.scene.updateMatrixWorld(true); f.scene.traverse(n => assert.ok(n.matrixWorld.elements.every(Number.isFinite), n.name)); }
  art.update(100, 0); const body = l.ghosts[0].group.getObjectByName('authored-world-detail-ghost-air'); assert.ok(meshes(body).every(n => n.material.opacity === 0));
  art.dispose(); f.lakeLife.dispose();
});
test('shared derivative geometry and materials dispose once while former rigs/meshes/shader remain restorable', async () => {
  const f = fixture(), { asset } = await model(), l = f.lakeLife.artHooks, oldGeometry = l.fish.geometry, dome = f.world.oceanScenery.dome, pos = dome.position.clone(), scale = dome.scale.clone();
  const geometries = new Set(meshes(asset.scene).map(n => n.geometry)); let released = 0, oldReleased = 0;
  geometries.forEach(g => g.addEventListener('dispose', () => released++)); oldGeometry.addEventListener('dispose', () => oldReleased++);
  const art = attachWorldDetails({ ...f, asset }); art.dispose(); art.dispose();
  assert.equal(released, geometries.size); assert.equal(oldReleased, 0); assert.equal(l.fish.geometry, oldGeometry); assert.ok(dome.position.equals(pos) && dome.scale.equals(scale));
  f.lakeLife.dispose();
});
