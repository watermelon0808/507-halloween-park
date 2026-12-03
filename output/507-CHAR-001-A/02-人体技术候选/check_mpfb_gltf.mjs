import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Box3, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Node checks GLTFLoader, geometry, skin and morph data. Browser and Blender
// preview runs check the actual textures independently.
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({width:1,height:1,close(){}});
const loaded = [];
for (const variant of ['male', 'female']) {
  const input = await fs.readFile(new URL(variant + '.glb',import.meta.url));
  const {scene, animations} = await new GLTFLoader().parseAsync(input.buffer.slice(input.byteOffset,input.byteOffset+input.byteLength),'');
  scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(scene,true);
  const meshes = [];
  scene.traverse(node=>{if(node.isSkinnedMesh) meshes.push(node)});
  assert.equal(meshes.length,7);
  assert.ok(meshes.every(mesh=>mesh.skeleton.bones.length===53));
  const body = meshes.find(mesh=>'ChinWidth' in (mesh.morphTargetDictionary||{}));
  const clothing = meshes.find(mesh=>mesh!==body&&'WaistGirth' in (mesh.morphTargetDictionary||{}));
  assert.ok(body && clothing);
  const names = ['ChinWidth','WaistGirth'];
  const measurements = {};
  for (const [part,mesh] of [['body',body], ['clothes',clothing]]) {
    const count = mesh.geometry.getAttribute('position').count;
    const weights = mesh.geometry.getAttribute('skinWeight');
    let weighted = 0;
    for (let i=0;i<count;i++) {
      const sum = weights.getX(i)+weights.getY(i)+weights.getZ(i)+weights.getW(i);
      if (sum>.98&&sum<1.02) weighted++;
    }
    assert.ok(weighted>=count*.999);
    measurements[part] = {count,weighted};
    const before = new Vector3(), after = new Vector3();
    for (const target of names.filter(name=>name in mesh.morphTargetDictionary)) {
      mesh.morphTargetInfluences.fill(0);
      const targetIndex = mesh.morphTargetDictionary[target];
      let maximum=0, affected=0;
      for (let index=0;index<count;index++) {
        mesh.morphTargetInfluences[targetIndex]=0;
        mesh.getVertexPosition(index,before);
        mesh.morphTargetInfluences[targetIndex]=1;
        mesh.getVertexPosition(index,after);
        const shift = before.distanceTo(after);
        assert.ok(Number.isFinite(shift));
        maximum = Math.max(maximum,shift);
        if (shift>1e-5) affected++;
      }
      assert.ok(maximum>.003 && affected>20, JSON.stringify({variant,part,target,maximum,affected}));
      measurements[part][target] = {affected, maxShiftMetres:maximum};
    }
    mesh.morphTargetInfluences.fill(0);
  }
  assert.ok(box.max.y > 1.45 && box.max.y < 2.04);
  assert.ok(Math.abs(box.min.y)<.08);
  const shoulder = body.skeleton.bones.find(bone=>bone.name==='upperarm_l');
  assert.ok(shoulder);
  const restPose = shoulder.quaternion.clone();
  const restPoints = [body,clothing].map(mesh=>Array.from({length:mesh.geometry.getAttribute('position').count},
    (_,i)=>mesh.getVertexPosition(i,new Vector3())));
  const sample = new Vector3();
  shoulder.rotateZ(.6);
  scene.updateMatrixWorld(true);
  const [rotatedBodyVertices,rotatedClothingVertices] = [body,clothing].map((mesh,index)=>
    restPoints[index].filter((rest,i)=>mesh.getVertexPosition(i,sample).distanceTo(rest)>.01).length);
  shoulder.quaternion.copy(restPose);
  scene.updateMatrixWorld(true);
  assert.ok(rotatedClothingVertices>20 && rotatedBodyVertices>20,
    JSON.stringify({variant,rotatedClothingVertices,rotatedBodyVertices}));
  loaded.push({variant, boundsMin:box.min.toArray(),boundsMax:box.max.toArray(),
    skinnedMeshes:meshes.length,joints:meshes[0].skeleton.bones.length,
    animations:animations.length,measurements,poseProbe:{bone:shoulder.name,rotationRadians:.6,rotatedClothingVertices,rotatedBodyVertices}});
}
await fs.writeFile(new URL('three-loader-qa.json',import.meta.url),JSON.stringify(loaded,null,2));
