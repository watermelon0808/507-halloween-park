import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createGrounds, landHeight } from '../../src/main-park-v5/grounds.js';
import { lakeBoardwalkPoint } from '../../src/main-park-v5/lakeside.js';

const scene = new THREE.Scene(), day = new THREE.Group(), night = new THREE.Group();
scene.add(day,night);
const updates = [], assets = [];
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(()=>({ name:'CPU_GEOMETRY', loadTexture:()=>Promise.resolve(new THREE.Texture()) }));
const ctx = {THREE,scene,day,night,registerUpdate:fn=>updates.push(fn),load:async url=>{
  assets.push(url);
  const buffer=await readFile(new URL('../..'+url,import.meta.url));
  return (await loader.parseAsync(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.length),'')).scene;
}};
await createGrounds(ctx);
scene.updateMatrixWorld(true);
const ray = new THREE.Raycaster(), down = new THREE.Vector3(0,-1,0);
function heights(meshes,x,z,maxY=9,minY=-4){
  ray.set(new THREE.Vector3(x,maxY,z),down);
  ray.far=maxY-minY;
  return ray.intersectObjects(meshes,false).map(hit=>hit.point.y);
}
const terrain=scene.getObjectByName('Moon Lake basin and planted park terrain');
const island=scene.getObjectByName('Moon theatre island, weathered shore ledges');
const water=scene.getObjectByName('Moon Lake, shoreline and Ferris reflection');
const stone=scene.getObjectByName('Garden walks | compacted mineral aggregate');
const curb=scene.getObjectByName('Garden walks | inset quarried edging');
const bed=scene.getObjectByName('V5 | Recessed, continuous mortar beds');
assert.ok(terrain&&island&&water&&stone&&curb&&bed);
assert.ok(Math.abs(heights([island],-4.1,-330.1)[0]-8)<.001);
assert.ok(Math.abs(heights([water],-61.7,-311.3)[0]-3.2)<.001);
assert.ok(heights([terrain],-61.7,-311.3)[0]<2);
assert.ok(landHeight(0,49)<4.064 && landHeight(-81,-144)<4.064);
const board=lakeBoardwalkPoint(Math.atan2(57.956/97.4,-107.3/133.54946011582427));
assert.ok(Math.hypot(board[0]+107.3,board[2]+272.044)<.05);
assert.ok(Math.abs(board[1]-4.5037)<.001);
let circuit=0,previousPoint=lakeBoardwalkPoint(0);
for(let i=1;i<=8192;i++){
  const point=lakeBoardwalkPoint(i*2*Math.PI/8192);
  circuit+=Math.hypot(point[0]-previousPoint[0],point[2]-previousPoint[2]);
  previousPoint=point;
}
assert.ok(Math.abs(circuit-730)<.0002);
assert.ok(scene.getObjectByName('Moon tea courtyard')?.userData.teaCourt.clearAisle>=3);
for(const [x,z] of [[0,49],[1.09,51.21]]){
  assert.equal(heights([bed],x,z).length,0,'Planter aperture');
}
const branches=[[-12.3549,6],[-83.11,-40.22],[16,-118],[60.3,-165],[86.25,-428.65]];
let checked=0;
for(const [x,z] of branches){
  const layers=heights([stone,curb],x,z);
  assert.ok(layers.length>0,`Garden branch surface ${x},${z}`);
  assert.ok(layers.every(y=>Math.abs(y-4.064)<1e-4));
}
for (let z=-227.11;z<65;z+=2.46){
  for(const x of [-5.29,-4.051,-1.2,.87,4.21,5.30]){
    assert.equal(heights([stone,curb],x,z).length,0,`Avenue cannot share a branch tile ${x},${z}`);
    checked++;
  }
}
const avenueMaterial=scene.getObjectByName('V5 | Hand-cut bindings and radial setts — entry court').material;
const boulevard=await ctx.load('/assets/world-v1/main-park-v5/architecture/boulevard.glb');
scene.add(boulevard);
for(const mode of [false,true,false]){
  day.visible=!mode;night.visible=mode;
  updates.forEach(fn=>fn(7,mode,.016));
  assert.equal(water.material.uniforms.night.value,Number(mode));
  assert.equal(avenueMaterial.roughness,mode?.385:.81);
  assert.equal(avenueMaterial.metalness,0);
  assert.equal(bed.material.roughness,.97);
}
assert.equal(avenueMaterial.userData.reflectedFixtureMeshes,11);
assert.ok(assets.some(x=>x.endsWith('/carved-setts.glb')));
console.log(JSON.stringify({assets,avenueOverlapSamples:checked,branchSamples:branches.length,
  islandTop:heights([island],-4.1,-330.1)[0],waterTop:heights([water],-61.7,-311.3)[0],
  westBoardwalk:board,planCircuitMetres:circuit,dayNightDay:true,reflectedBoulevardSources:avenueMaterial.userData.reflectedFixtureMeshes,
  gardenSurfaces:[stone,curb].map(mesh=>mesh.geometry.index.count/3)}));
