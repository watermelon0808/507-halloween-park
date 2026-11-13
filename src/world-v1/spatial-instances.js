import * as THREE from 'three';

// Repartition existing instance buffers, without changing any authored vertex,
// material, texture, or matrix. Each cell receives a tight bound, so all normal,
// shadow and reflection frusta reject only instances outside their own view.
export function partitionStaticInstances(root,{cellSize=64,minCount=12,minSpan=96,excludedNodes=new Set()}={}){
 const candidates=[];root.updateMatrixWorld(true);
 root.traverse(n=>{
  if(!n.isInstancedMesh||n.count<minCount||n.children.length||n.morphTexture||Object.keys(n.geometry.morphAttributes).length)return;
  if([n.material].flat().some(m=>m.transparent||m.transmission>0))return;
  for(let p=n;p;p=p.parent)if(excludedNodes.has(p.name))return;
  if(Object.values(n.geometry.attributes).some(a=>a.isInstancedBufferAttribute))return;
  candidates.push(n);
 });
 const matrix=new THREE.Matrix4(),world=new THREE.Matrix4(),point=new THREE.Vector3(),span=new THREE.Vector3();
 let sourceMeshes=0,chunkMeshes=0,instances=0;
 for(const source of candidates){
  const geometry=source.geometry;if(!geometry.boundingSphere)geometry.computeBoundingSphere();
  const cells=new Map(),bounds=new THREE.Box3();
  for(let i=0;i<source.count;i++){
   source.getMatrixAt(i,matrix);world.multiplyMatrices(source.matrixWorld,matrix);point.copy(geometry.boundingSphere.center).applyMatrix4(world);bounds.expandByPoint(point);
   const key=[point.x,point.y,point.z].map(v=>Math.floor(v/cellSize)).join(':');if(!cells.has(key))cells.set(key,[]);cells.get(key).push(i);
  }
  bounds.getSize(span);if(Math.max(span.x,span.y,span.z)<minSpan||cells.size<2)continue;
  const wrapper=new THREE.Group().copy(source,false);wrapper.name=source.name;
  for(const[key,indices]of cells){
   const chunk=new THREE.InstancedMesh(geometry,source.material,indices.length);
   chunk.name=source.name+'::cell:'+key;chunk.userData={...source.userData,spatialSource:source.name};
   chunk.castShadow=source.castShadow;chunk.receiveShadow=source.receiveShadow;chunk.visible=source.visible;chunk.layers.mask=source.layers.mask;chunk.renderOrder=source.renderOrder;chunk.frustumCulled=source.frustumCulled;
   chunk.customDepthMaterial=source.customDepthMaterial;chunk.customDistanceMaterial=source.customDistanceMaterial;
   chunk.instanceMatrix.setUsage(source.instanceMatrix.usage);
   for(const[local,index]of indices.entries())chunk.instanceMatrix.array.set(source.instanceMatrix.array.subarray(index*16,index*16+16),local*16);
   if(source.instanceColor){
    const attribute=source.instanceColor,values=new attribute.array.constructor(indices.length*attribute.itemSize);
    for(const[local,index]of indices.entries())values.set(attribute.array.subarray(index*attribute.itemSize,(index+1)*attribute.itemSize),local*attribute.itemSize);
    chunk.instanceColor=new THREE.InstancedBufferAttribute(values,attribute.itemSize,attribute.normalized).setUsage(attribute.usage);
   }
   chunk.computeBoundingBox();chunk.computeBoundingSphere();wrapper.add(chunk);
  }
  const parent=source.parent,slot=parent.children.indexOf(source);parent.remove(source);parent.add(wrapper);parent.children.splice(parent.children.indexOf(wrapper),1);parent.children.splice(slot,0,wrapper);
  sourceMeshes++;chunkMeshes+=cells.size;instances+=source.count;
 }
 root.updateMatrixWorld(true);
 return {sourceMeshes,chunkMeshes,instances,cellSize};
}
