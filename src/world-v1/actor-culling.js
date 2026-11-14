import * as THREE from'three';
export function actorCullingSphere(root){
 root.updateWorldMatrix(true,true);const box=new THREE.Box3().setFromObject(root,true);box.applyMatrix4(root.matrixWorld.clone().invert());const sphere=box.getBoundingSphere(new THREE.Sphere());sphere.radius=sphere.radius*1.65+.3;return sphere;
}
// One conservative full-character bound per mesh is intentionally loose. Each
// main, shadow and reflection camera can cull independently without discarding
// a waving hand or computing all skinned vertices again every animation frame.
export function applyActorCulling(root,sphere){
 root.updateWorldMatrix(true,true);const inverse=new THREE.Matrix4();let count=0;
 root.traverse(mesh=>{if(!mesh.isMesh)return;inverse.copy(mesh.matrixWorld).invert().multiply(root.matrixWorld);mesh.boundingSphere=sphere.clone().applyMatrix4(inverse);mesh.frustumCulled=true;mesh.userData.conservativeCharacterCulling=true;count++;});return count;
}
