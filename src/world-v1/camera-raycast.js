import {Mesh} from 'three';
import {MeshBVH} from './vendor/three-mesh-bvh-0.9.18/index.module.js';

// three-mesh-bvh 0.9.18, Copyright (c) 2018 Garrett Johnson, MIT.
// Unmodified upstream module and complete permission/warranty notice are
// distributed beside it in vendor/three-mesh-bvh-0.9.18/license.json.
const cameraRays=new WeakSet();
const allHitCameraRays=new WeakSet();
export function markCameraRaycaster(ray){cameraRays.add(ray);return ray;}
export function withCameraRaycastAllHits(ray,query){
 if(!cameraRays.has(ray))return query();
 const already=allHitCameraRays.has(ray);allHitCameraRays.add(ray);
 try{return query();}finally{if(!already)allHitCameraRays.delete(ray);}
}
// Captured camera CPU profiles justify these five exact source meshes only.
export const CAMERA_RAYCAST_TARGETS=Object.freeze({
 'arrival-landmarks':Object.freeze(['ARRIVAL_arrival-gate_shared_1','ARRIVAL_arrival-gate_shared_11','ARRIVAL_arrival-gate_shared_9']),
 common:Object.freeze(['G_SHELL_common_SHARED_E2_bronze_0_-1','G_SHELL_common_SHARED_E2_wood_dark_0_-1'])
});

function isStaticTriangleMesh(mesh,minTriangles){
 const g=mesh?.geometry;
 return !!(mesh?.isMesh&&!mesh.isSkinnedMesh&&!mesh.isInstancedMesh&&!mesh.isBatchedMesh&&
  mesh.raycast===Mesh.prototype.raycast&&mesh.matrixAutoUpdate===false&&mesh.matrixWorldAutoUpdate===false&&
  !mesh.morphTargetInfluences&&!mesh.userData.runtime_dynamic&&!mesh.userData.runtime_no_batch&&
  g?.index&&g.attributes.position&&!Object.keys(g.morphAttributes).length&&
  !Object.values(g.attributes).some(a=>a.isInstancedBufferAttribute)&&g.index.count>=minTriangles*3);
}
function packedBytes(tree){
 const serialized=MeshBVH.serialize(tree,{cloneBuffers:false}),buffers=new Set(serialized.roots);
 if(serialized.indirectBuffer)buffers.add(serialized.indirectBuffer.buffer);
 return [...buffers].reduce((sum,b)=>sum+b.byteLength,0);
}
function yieldBeforeBuild(){
 return new Promise(resolve=>{
  if(typeof requestIdleCallback==='function')requestIdleCallback(resolve,{timeout:100});
  else setTimeout(resolve,0);
 });
}

// Only the measured gate/common blockers are registered by scene.js. Each
// exact local-space tree is shared by its source geometry; no render geometry,
// geometry.boundsTree, global prototype or non-camera picking path is changed.
export function createCameraRaycastAcceleration({minTriangles=8192,yieldTask=yieldBeforeBuild}={}){
 const entries=new Map(),bindings=new Map(),counts={builtGeometries:0,acceleratedMeshes:0,packedBytes:0,buildMs:0,maxBuildMs:0,longBuilds:0,failedBuilds:0,cameraQueries:0};
 let tail=Promise.resolve(),disposed=false;
 function attach(mesh,entry){
  if(disposed||bindings.has(mesh)||!isStaticTriangleMesh(mesh,minTriangles))return;
  const original=mesh.raycast,hadOwn=Object.hasOwn(mesh,'raycast'),geometry=mesh.geometry;
  function raycast(ray,hits){
   if(!cameraRays.has(ray)||this.geometry!==geometry)return original.call(this,ray,hits);
   const hadFirst=Object.hasOwn(ray,'firstHitOnly'),first=ray.firstHitOnly;
   ray.firstHitOnly=!allHitCameraRays.has(ray);counts.cameraQueries++;
   try{return entry.tree.raycastObject3D(this,ray,hits);}
   finally{if(hadFirst)ray.firstHitOnly=first;else delete ray.firstHitOnly;}
  }
  bindings.set(mesh,{original,hadOwn,raycast});mesh.raycast=raycast;counts.acceleratedMeshes++;
 }
 async function prepare(meshes,{assetId=''}={}){
  if(disposed)return;
  const tasks=[];
  for(const mesh of meshes){
   if(bindings.has(mesh)||!isStaticTriangleMesh(mesh,minTriangles))continue;
   let entry=entries.get(mesh.geometry);
   if(!entry){
    entry={geometry:mesh.geometry,tree:null,assetId,name:mesh.name,buildMs:0,packedBytes:0,state:'queued'};entries.set(mesh.geometry,entry);
    const queued=entry;
    tail=tail.then(async()=>{
     await yieldTask();if(disposed){queued.state='cancelled';return;}
     const start=performance.now();
     try{
      // indirect preserves original indices, UVs, attributes and face identity.
      queued.tree=new MeshBVH(queued.geometry,{indirect:true,targetLeafSize:16,setBoundingBox:false,verbose:false});
      queued.buildMs=performance.now()-start;queued.packedBytes=packedBytes(queued.tree);queued.state='ready';
      counts.builtGeometries++;counts.packedBytes+=queued.packedBytes;counts.buildMs+=queued.buildMs;counts.maxBuildMs=Math.max(counts.maxBuildMs,queued.buildMs);if(queued.buildMs>50)counts.longBuilds++;
     }catch(error){queued.tree=null;queued.state='failed';queued.error=String(error?.message??error);counts.failedBuilds++;}
    });
    queued.ready=tail;
   }
   tasks.push(entry.ready.then(()=>{if(entry.tree)attach(mesh,entry);}));
  }
  await Promise.all(tasks);
 }
 function stats(){return {...counts,queuedGeometries:[...entries.values()].filter(e=>e.state==='queued').length,entries:[...entries.values()].map(e=>({assetId:e.assetId,name:e.name,state:e.state,buildMs:e.buildMs,packedBytes:e.packedBytes,...(e.error?{error:e.error}:{})})),scope:'Camera-only exact triangle BVH. Build occurs before this asset reports ready, one synchronous build per yielded task; >50ms builds are counted. Packed bytes exclude existing source vertex/index buffers and are not process RSS.'};}
 function dispose(){
  if(disposed)return;disposed=true;
  for(const[mesh,b]of bindings)if(mesh.raycast===b.raycast){if(b.hadOwn)mesh.raycast=b.original;else delete mesh.raycast;}
  bindings.clear();entries.clear();
 }
 return{prepare,stats,dispose};
}
