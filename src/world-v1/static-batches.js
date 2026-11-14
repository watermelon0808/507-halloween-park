import * as THREE from 'three';
import {mergeGeometries,deinterleaveGeometry} from 'three/addons/utils/BufferGeometryUtils.js';

// Main/shadow cameras stay on their existing layer. The camera ray also enables
// this layer, retaining the exact named source meshes as picking proxies.
export const STATIC_CAMERA_PROXY_LAYER=31;

export function mergeStaticFixtures(root,{excludedNodes=new Set(),visibilityRoots=new Set(),cellSize=64,maxTriangles=512}={}){
 root.updateMatrixWorld(true);
 const rootPositive=root.matrixWorld.determinant()>0,inverseRoot=root.matrixWorld.clone().invert(),bounds=new THREE.Box3(),point=new THREE.Vector3(),buckets=new Map(),geometries=[],batches=[],proxies=[];
 root.traverse(n=>{
  if(!rootPositive||!n.isMesh||n.isInstancedMesh||n.isSkinnedMesh||n.children.length||Array.isArray(n.material)||n.morphTargetInfluences||n.customDepthMaterial||n.customDistanceMaterial||n.userData.runtime_static_batch||n.userData.runtime_photo_camera_proxy)return;
  const m=n.material,g=n.geometry,count=g.index?.count??g.attributes.position?.count??0;
  if(!n.visible||n.layers.mask!==1||!m?.visible||m.transparent||m.transmission>0||count>maxTriangles*3||!count||Object.keys(g.morphAttributes).length||g.drawRange.start!==0||g.drawRange.count<count)return;
  if(n.matrixWorld.determinant()<=0||Object.values(g.attributes).some(a=>a.isInstancedBufferAttribute))return;
  let scope=root;
  for(let p=n;p;p=p.parent){if(!p.visible||excludedNodes.has(p.name)||p.userData.runtime_no_batch)return;if(scope===root&&p!==n&&p!==root&&(visibilityRoots.has(p.name)||p.renderOrder!==0))scope=p;if(p===root)break;}
  if(scope.matrixWorld.determinant()<=0||Object.hasOwn(n,'onBeforeRender')||Object.hasOwn(n,'onAfterRender'))return;
  if(!g.boundingBox)g.computeBoundingBox();bounds.copy(g.boundingBox).applyMatrix4(n.matrixWorld).getCenter(point);
  const cell=[point.x,point.y,point.z].map(v=>Math.floor(v/cellSize)),layout=Object.keys(g.attributes).sort().map(k=>{const a=g.attributes[k];return[k,a.itemSize,(a.isInterleavedBufferAttribute?a.data.array:a.array).constructor.name,a.normalized,a.gpuType].join(':');}).join('|');
  const key=[scope.uuid,m.uuid,!!g.index,layout,n.castShadow,n.receiveShadow,n.frustumCulled,n.renderOrder,...cell].join(';');
  if(!buckets.has(key))buckets.set(key,{cell,scope,meshes:[]});buckets.get(key).meshes.push(n);
 });
 let triangles=0;
 for(const{cell,scope,meshes}of buckets.values()){
  if(meshes.length<2)continue;
  const inverseScope=scope===root?inverseRoot:scope.matrixWorld.clone().invert(),origin=new THREE.Vector3(...cell.map(v=>(v+.5)*cellSize)).applyMatrix4(inverseScope),batchMatrix=new THREE.Matrix4().multiplyMatrices(scope.matrixWorld,new THREE.Matrix4().makeTranslation(...origin.toArray())),inverseBatch=batchMatrix.clone().invert();
  const copies=meshes.map(n=>{const copy=n.geometry.clone();deinterleaveGeometry(copy);return copy.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverseBatch,n.matrixWorld));});
  const geometry=mergeGeometries(copies,false);for(const copy of copies)copy.dispose();if(!geometry)continue;
  geometry.computeBoundingBox();geometry.computeBoundingSphere();geometries.push(geometry);
  const source=meshes[0],batch=new THREE.Mesh(geometry,source.material);batch.position.copy(origin);batch.name='runtime-static-fixtures:'+source.material.name+':'+cell.join(':');
  batch.castShadow=source.castShadow;batch.receiveShadow=source.receiveShadow;batch.frustumCulled=source.frustumCulled;batch.renderOrder=source.renderOrder;
  batch.userData={runtime_static_batch:true,runtime_camera_occluder:false,visibilityRoot:scope.name,sourceNames:meshes.map(n=>n.name)};scope.add(batch);batches.push(batch);
  for(const n of meshes){proxies.push({mesh:n,layers:n.layers.mask});n.layers.set(STATIC_CAMERA_PROXY_LAYER);triangles+=(n.geometry.index?.count??n.geometry.attributes.position.count)/3;}
 }
 root.updateMatrixWorld(true);
 const stats={sourceMeshes:proxies.length,batchMeshes:batches.length,triangles,cellSize,proxyLayer:STATIC_CAMERA_PROXY_LAYER};
 let disposed=false;
 return {stats,dispose(){if(disposed)return;disposed=true;for(const{mesh,layers}of proxies)mesh.layers.mask=layers;for(const batch of batches)batch.removeFromParent();for(const geometry of geometries)geometry.dispose();}};
}
