import * as THREE from 'three';
import {STATIC_CAMERA_PROXY_LAYER} from './static-batches.js';

// Hidden engine-only picking geometry. Derive one local AABB from the actual
// glTF mesh bounds; parenting it to the placed source preserves its root scale.
export function createPhotoCameraProxy(root){
 root.updateMatrixWorld(true);
 const inverse=root.matrixWorld.clone().invert(),bounds=new THREE.Box3(),part=new THREE.Box3(),local=new THREE.Matrix4(),sources=[];
 root.traverse(n=>{
  if(!n.isMesh)return;
  if(n.isInstancedMesh){if(!n.boundingBox)n.computeBoundingBox();part.copy(n.boundingBox);}else{if(!n.geometry.boundingBox)n.geometry.computeBoundingBox();part.copy(n.geometry.boundingBox);}
  local.multiplyMatrices(inverse,n.matrixWorld);bounds.union(part.applyMatrix4(local));
  sources.push({mesh:n,hadFlag:Object.hasOwn(n.userData,'runtime_camera_occluder'),flag:n.userData.runtime_camera_occluder});n.userData.runtime_camera_occluder=false;
 });
 if(bounds.isEmpty())throw new Error('合照模型缺少可用几何包围盒');
 const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3()),geometry=new THREE.BoxGeometry(size.x,size.y,size.z),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),proxy=new THREE.Mesh(geometry,material);
 proxy.name='camera-only:'+root.name;proxy.position.copy(center);proxy.layers.set(STATIC_CAMERA_PROXY_LAYER);proxy.castShadow=false;proxy.receiveShadow=false;
 proxy.userData={runtime_photo_camera_proxy:true,runtime_camera_occluder:true,runtime_cast_shadow:false};root.add(proxy);root.updateMatrixWorld(true);
 let disposed=false;
 return{proxy,stats:{triangles:12,sourceMeshes:sources.length,boundsLocal:{min:bounds.min.toArray(),max:bounds.max.toArray()}},dispose(){if(disposed)return;disposed=true;proxy.removeFromParent();geometry.dispose();material.dispose();for(const{mesh,hadFlag,flag}of sources){if(hadFlag)mesh.userData.runtime_camera_occluder=flag;else delete mesh.userData.runtime_camera_occluder;}}};
}
