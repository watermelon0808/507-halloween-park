import * as THREE from 'three';

// Repartition existing instance buffers, without changing any authored vertex,
// material, texture, or matrix. Each cell receives a tight bound, so all normal,
// shadow and reflection frusta reject only instances outside their own view.
export function partitionStaticInstances(root,{cellSize=64,minCount=12,minSpan=96,excludedNodes=new Set(),mergeAcrossSources=false,visibilityRoots=new Set()}={}){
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
 // The seasonal runtime supplies both independently toggled mode roots and
 // its animated/bound exclusions. Keep this policy local to that known pack.
 const seasonal=root.name==='authored:seasonal'&&['SEASONAL_DAY_ROOT','SEASONAL_NIGHT_ROOT'].every(name=>visibilityRoots.has(name));
 const merged=mergeAcrossSources||seasonal?mergeEquivalentInstanceCells(root,{cellSize,excludedNodes,visibilityRoots}):{};
 return {sourceMeshes,chunkMeshes,instances,cellSize,...merged};
}

// Exact bytes are the authority. Hashes only select comparison candidates, so
// a hash collision cannot substitute a different authored mesh or normal/UV.
function geometryBytes(geometry){
 const parts=[],descriptions=[];
 for(const [name,a]of [['index',geometry.index],...Object.entries(geometry.attributes).sort(([a],[b])=>a.localeCompare(b))]){
  if(!a)continue;
  const source=a.isInterleavedBufferAttribute?a.data.array:a.array,stride=a.isInterleavedBufferAttribute?a.data.stride:a.itemSize,offset=a.isInterleavedBufferAttribute?a.offset:0;
  const values=new source.constructor(a.count*a.itemSize);
  for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)values[i*a.itemSize+k]=source[i*stride+offset+k];
  descriptions.push([name,a.itemSize,a.count,source.constructor.name,a.normalized,a.gpuType].join(':'));parts.push(new Uint8Array(values.buffer));
 }
 descriptions.push(JSON.stringify(geometry.groups),geometry.drawRange.start,geometry.drawRange.count);let hash=2166136261;
 for(const bytes of parts)for(const byte of bytes)hash=Math.imul(hash^byte,16777619);
 return {description:descriptions.join('|'),hash:hash>>>0,parts};
}
const equalParts=(a,b)=>a.length===b.length&&a.every((part,i)=>part.length===b[i].length&&part.every((v,k)=>v===b[i][k]));
function orthogonal(matrix){const e=matrix.elements,columns=[[e[0],e[1],e[2]],[e[4],e[5],e[6]],[e[8],e[9],e[10]]];return matrix.determinant()>0&&columns.every((a,i)=>columns.slice(i+1).every(b=>Math.abs(a.reduce((s,v,k)=>s+v*b[k],0))<1e-6*Math.max(1,Math.hypot(...a)*Math.hypot(...b))));}

/** Cross-source merging is opt-in, including the named seasonal policy above.
 * For these static authored trees, the caller must
 * list every independently toggled day/night root and every animated/bound
 * node. Per-source visibility changes outside that contract are excluded. */
export function mergeEquivalentInstanceCells(root,{cellSize=64,excludedNodes=new Set(),visibilityRoots=new Set()}={}){
 root.updateMatrixWorld(true);const signatures=new WeakMap(),canonical=new Map(),scopes=new Map(),buckets=new Map();let geometryId=0;
 const matrix=new THREE.Matrix4(),world=new THREE.Matrix4(),local=new THREE.Matrix4(),point=new THREE.Vector3();
 const scopeOf=n=>{let scope=root;for(let p=n;p;p=p.parent){if(excludedNodes.has(p.name)||p.userData.runtime_no_batch)return null;if(scope===root&&p!==n&&p!==root&&(visibilityRoots.has(p.name)||p.renderOrder!==0))scope=p;if(p===root)break;}for(let p=n;p&&p!==scope;p=p.parent)if(!p.visible)return null;return scope;};
 function canonicalOf(g){if(signatures.has(g))return signatures.get(g);const content=geometryBytes(g),key=content.description+';'+content.hash,list=canonical.get(key)||[];let match=list.find(c=>equalParts(c.parts,content.parts));if(!match){match={id:geometryId++,geometry:g,parts:content.parts};list.push(match);canonical.set(key,list);}signatures.set(g,match);return match;}
 root.traverse(n=>{
  if(!n.isInstancedMesh||n.children.length||!n.count||n.morphTexture||Object.keys(n.geometry.morphAttributes).length||n.userData.runtime_cross_instance_batch||n.userData.runtime_photo_camera_proxy||(n.layers.mask&0x80000000)||n.instanceMatrix.usage!==THREE.StaticDrawUsage||n.instanceColor&&n.instanceColor.meshPerAttribute!==1)return;
  if([n.material].flat().some(m=>m.transparent||m.transmission>0)||Object.values(n.geometry.attributes).some(a=>a.isInstancedBufferAttribute))return;
  const scope=scopeOf(n);if(!scope||Object.hasOwn(n,'onBeforeRender')||Object.hasOwn(n,'onAfterRender'))return;
  if(!scopes.has(scope))scopes.set(scope,scope.matrixWorld.clone().invert());
  // Folding a sheared ancestor into an instance would change Three's normal
  // approximation. Keep those source trees verbatim instead of losing light.
  for(let i=0;i<n.count;i++){n.getMatrixAt(i,matrix);world.multiplyMatrices(n.matrixWorld,matrix);local.multiplyMatrices(scopes.get(scope),world);if(!orthogonal(local))return;}
  const g=canonicalOf(n.geometry),color=n.instanceColor,attrs=color?[color.itemSize,color.array.constructor.name,color.normalized,color.usage].join(':'):'none';
  const key=[scope.uuid,g.id,...[n.material].flat().map(m=>m.uuid),n.layers.mask,n.castShadow,n.receiveShadow,n.frustumCulled,n.renderOrder,n.customDepthMaterial?.uuid,n.customDistanceMaterial?.uuid,n.userData.runtime_cast_shadow,n.userData.runtime_camera_occluder,n.userData.w1_occluder,n.userData.runtime_photo_camera_proxy,attrs,n.instanceMatrix.usage].join(';');
  if(!buckets.has(key))buckets.set(key,{scope,geometry:g.geometry,sources:[]});buckets.get(key).sources.push(n);
 });
 let sourceMeshes=0,batchMeshes=0,instances=0,savedDraws=0,overlapCells=0,candidateMeshes=0,candidateCells=0;
 for(const {scope,geometry,sources}of buckets.values()){
  if(sources.length<2)continue;if(!geometry.boundingSphere)geometry.computeBoundingSphere();const cells=new Map(),inverse=scopes.get(scope);
  for(const source of sources)for(let i=0;i<source.count;i++){
   source.getMatrixAt(i,matrix);world.multiplyMatrices(source.matrixWorld,matrix);point.copy(geometry.boundingSphere.center).applyMatrix4(world);local.multiplyMatrices(inverse,world);
   const key=[point.x,point.y,point.z].map(v=>Math.floor(v/cellSize)).join(':');if(!cells.has(key))cells.set(key,[]);cells.get(key).push({source,index:i,matrix:local.clone()});
  }
  // No cross-source overlap in a cell means no draw reduction: retain the
  // current hierarchy, tighter source bounds and authored matrix precision.
  const overlap=[...cells.values()].filter(entries=>new Set(entries.map(e=>e.source)).size>1).length;overlapCells+=overlap;candidateMeshes+=sources.length;candidateCells+=cells.size;
  if(!overlap||cells.size>=sources.length)continue;
  const model=sources[0];
  for(const [cell,entries]of cells){
   const batch=new THREE.InstancedMesh(geometry,model.material,entries.length);batch.name='runtime-equivalent-instances:'+cell+':'+geometryId;batch.castShadow=model.castShadow;batch.receiveShadow=model.receiveShadow;batch.frustumCulled=model.frustumCulled;batch.visible=true;batch.layers.mask=model.layers.mask;batch.renderOrder=model.renderOrder;batch.customDepthMaterial=model.customDepthMaterial;batch.customDistanceMaterial=model.customDistanceMaterial;batch.instanceMatrix.setUsage(model.instanceMatrix.usage);batch.userData={...model.userData,runtime_cross_instance_batch:true,sourceNames:[...new Set(entries.map(e=>e.source.userData.spatialSource||e.source.name))]};
   if(model.instanceColor){const c=model.instanceColor;batch.instanceColor=new THREE.InstancedBufferAttribute(new c.array.constructor(entries.length*c.itemSize),c.itemSize,c.normalized).setUsage(c.usage);}
   for(const [i,e]of entries.entries()){batch.setMatrixAt(i,e.matrix);if(batch.instanceColor){const c=e.source.instanceColor;batch.instanceColor.array.set(c.array.subarray(e.index*c.itemSize,(e.index+1)*c.itemSize),i*c.itemSize);}}
   batch.computeBoundingBox();batch.computeBoundingSphere();scope.add(batch);batchMeshes++;
  }
  sourceMeshes+=sources.length;instances+=sources.reduce((sum,n)=>sum+n.count,0);savedDraws+=sources.length-cells.size;
  for(const source of sources){
   // Keep named static wrappers for metadata lookups, without drawing old
   // instance buffers. Animated and picking proxies are excluded above.
   if(source.userData.spatialSource)source.removeFromParent();else{const wrapper=new THREE.Group().copy(source,false);wrapper.name=source.name;source.parent.add(wrapper);source.removeFromParent();}
  }
 }
 root.updateMatrixWorld(true);return {crossSourceMeshes:sourceMeshes,crossSourceBatches:batchMeshes,crossSourceInstances:instances,crossSourceSavedDraws:savedDraws,canonicalGeometries:geometryId,crossSourceCandidateMeshes:candidateMeshes,crossSourceCandidateCells:candidateCells,crossSourceOverlapCells:overlapCells};
}
