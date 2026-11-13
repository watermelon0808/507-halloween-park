import * as THREE from 'three';

// Only unnamed, direct park children are static scenery. Ride groups and named
// objects stay intact, including objects retained by picking/camera systems.
export function batchParkScenery(root,protectedObjects=[]){
  const protectedSet=new Set(protectedObjects),groups=new Map();
  for(const mesh of [...root.children]){
    if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.name||!mesh.visible||Array.isArray(mesh.material)||protectedSet.has(mesh))continue;
    const key=[mesh.geometry.uuid,mesh.material.uuid,mesh.castShadow,mesh.receiveShadow,mesh.renderOrder,Math.floor(mesh.position.x/40),Math.floor(mesh.position.z/40)].join(':');
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(mesh);
  }
  let before=0,after=0;
  for(const meshes of groups.values()){
    if(meshes.length<3)continue;
    const first=meshes[0],batch=new THREE.InstancedMesh(first.geometry,first.material,meshes.length);
    batch.name='park-static-batch';batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;batch.renderOrder=first.renderOrder;
    meshes.forEach((mesh,index)=>{mesh.updateMatrix();batch.setMatrixAt(index,mesh.matrix);mesh.removeFromParent();});
    batch.computeBoundingSphere();root.add(batch);before+=meshes.length;after++;
  }
  return {before,after};
}
