import {Mesh,InstancedMesh,SkinnedMesh,Vector3,Matrix4,Box3,Sphere,Ray,FrontSide,BackSide} from 'three';
import {MeshBVH,ExtendedTriangle,CONTAINED} from './vendor/three-mesh-bvh-0.9.18/index.module.js';

// three-mesh-bvh 0.9.18, Copyright (c) 2018 Garrett Johnson, MIT.
// Unmodified upstream module and complete permission/warranty notice are
// distributed beside it in vendor/three-mesh-bvh-0.9.18/license.json.
const cameraRays=new WeakSet();
const allHitCameraRays=new WeakSet();
const preparedCameraMeshes=new WeakMap();
export function markCameraRaycaster(ray){cameraRays.add(ray);return ray;}
export function withCameraRaycastAllHits(ray,query){
 if(!cameraRays.has(ray))return query();
 const already=allHitCameraRays.has(ray);allHitCameraRays.add(ray);
 try{return query();}finally{if(!already)allHitCameraRays.delete(ray);}
}

// Sweep the whole sight segment, not just future time samples. Its four-point
// convex hull contains both linear endpoint motion and the head-only fan to a
// stationary camera. Planned extension cannot outrun the early warning, and a
// thin detail between two clear forecast rays cannot disappear between samples.
// This query has private scratch state and never touches ray hits or soft fade.
export function createCameraSightSweep({maxTriangleTests=32768,maxBvhNodes=4096,maxInstances=2048,maxMeshes=4096}={}){
 const world=[new Vector3(),new Vector3(),new Vector3(),new Vector3()],local=world.map(()=>new Vector3()),box=new Box3(),localBox=new Box3(),sphere=new Sphere(),matrix=new Matrix4(),inverse=new Matrix4(),instance=new Matrix4(),direction=new Vector3(),futureDirection=new Vector3(),stationaryDirection=new Vector3(),extendedDirection=new Vector3(),normal=new Vector3(),edge=new Vector3(),point=new Vector3(),lineRay=new Ray(),first=new ExtendedTriangle(),second=new ExtendedTriangle(),third=new ExtendedTriangle(),fourth=new ExtendedTriangle(),triangle=new ExtendedTriangle(),faces=[first,second,third,fourth];
 const counts={queries:0,meshes:0,instances:0,boundsRejected:0,bvhQueries:0,bvhNodes:0,triangleBoundsTests:0,triangles:0,unknowns:0,budgetLimited:0,ms:0},countNames=Object.keys(counts),opposites=[3,0,1,2];let layers=null,started=0,degenerate=false,volume=false,lineLength=0,exhausted=false;
 const limit=()=>{if(!exhausted)counts.budgetLimited++;exhausted=true;return true;};
 function begin(from,to,translation,queryLayers,cameraMotion=null){
  for(const key of countNames)counts[key]=0;counts.queries=1;started=performance.now();layers=queryLayers;exhausted=false;
  world[0].copy(from);world[1].copy(to);world[2].copy(from).add(translation);world[3].copy(to).add(translation);if(cameraMotion)world[3].add(cameraMotion);box.makeEmpty();for(const p of world)box.expandByPoint(p);
  let magnitude=0;for(const p of world)magnitude=Math.max(magnitude,Math.abs(p.x),Math.abs(p.y),Math.abs(p.z));box.expandByScalar(1e-7*(1+magnitude));
 }
 function materialAt(mesh,offset){
  const g=mesh.geometry,draw=g.drawRange;if(offset<Math.max(0,draw.start)||offset>=draw.start+draw.count)return null;
  if(!Array.isArray(mesh.material))return mesh.material;
  for(const group of g.groups)if(offset>=group.start&&offset<group.start+group.count&&mesh.material[group.materialIndex])return mesh.material[group.materialIndex];return null;
 }
 function triangleIntersects(t,index){
  if(exhausted||++counts.triangles>maxTriangleTests)return limit();const material=materialAt(currentMesh,index*3);if(!material)return false;
  normal.subVectors(t.b,t.a).cross(edge.subVectors(t.c,t.a));const facing=normal.dot(direction),futureFacing=normal.dot(futureDirection),minFacing=Math.min(facing,futureFacing,normal.dot(stationaryDirection),normal.dot(extendedDirection)),maxFacing=Math.max(facing,futureFacing,normal.dot(stationaryDirection),normal.dot(extendedDirection)),allows=m=>m&&(m.side!==FrontSide||minFacing<0)&&(m.side!==BackSide||maxFacing>0);if(minFacing===0&&maxFacing===0)return false;
  if(Array.isArray(currentMesh.material)){if(!currentMesh.geometry.groups.some(g=>index*3>=g.start&&index*3<g.start+g.count&&allows(currentMesh.material[g.materialIndex])))return false;}else if(!allows(material))return false;
  if(degenerate){const hit=lineRay.intersectTriangle(t.a,t.b,t.c,false,point);return !!hit&&point.distanceToSquared(lineRay.origin)<=lineLength*lineLength+1e-10;}
  if(first.intersectsTriangle(t,null,true)||second.intersectsTriangle(t,null,true)||third.intersectsTriangle(t,null,true)||fourth.intersectsTriangle(t,null,true))return true;
  if(!volume)return false;
  // A nearly coplanar hull can have a rounded nonzero determinant. Any real
  // convex-hull intersection must overlap its projection on every finite axis;
  // reject a separated interval before the ill-conditioned inside-face tests.
  normal.subVectors(local[1],local[0]).cross(edge.subVectors(local[2],local[0]));const planeLength=normal.length();
  if(Number.isFinite(planeLength)&&planeLength>0){
   normal.multiplyScalar(1/planeLength);let low=Infinity,high=-Infinity,magnitude=1;for(const p of local){const value=normal.dot(p);low=Math.min(low,value);high=Math.max(high,value);magnitude=Math.max(magnitude,Math.abs(p.x),Math.abs(p.y),Math.abs(p.z));}
   const pa=normal.dot(t.a),pb=normal.dot(t.b),pc=normal.dot(t.c);magnitude=Math.max(magnitude,Math.abs(t.a.x),Math.abs(t.a.y),Math.abs(t.a.z),Math.abs(t.b.x),Math.abs(t.b.y),Math.abs(t.b.z),Math.abs(t.c.x),Math.abs(t.c.y),Math.abs(t.c.z));const padding=1e-10*(1+magnitude);
   if(Math.min(pa,pb,pc)>high+padding||Math.max(pa,pb,pc)<low-padding)return false;
  }
  // A small source triangle can be wholly inside the forecast tetrahedron.
  for(let j=0;j<3;j++){const p=j===0?t.a:j===1?t.b:t.c;let inside=true;for(let i=0;i<4;i++){const f=faces[i],opposite=local[opposites[i]];normal.subVectors(f.b,f.a).cross(edge.subVectors(f.c,f.a));if(normal.dot(edge.subVectors(p,f.a))*normal.dot(point.subVectors(opposite,f.a))<0){inside=false;break;}}if(inside)return true;}return false;
 }
 let currentMesh=null;
 function instanceIntersects(mesh,transform){
  const determinant=transform.determinant();if(!Number.isFinite(determinant)||Math.abs(determinant)<1e-15){counts.unknowns++;return true;}
  inverse.copy(transform).invert();localBox.makeEmpty();for(let i=0;i<4;i++){local[i].copy(world[i]).applyMatrix4(inverse);localBox.expandByPoint(local[i]);}
  direction.subVectors(local[1],local[0]);futureDirection.subVectors(local[3],local[2]);stationaryDirection.subVectors(local[1],local[2]);extendedDirection.subVectors(local[3],local[0]);if(direction.lengthSq()===0&&futureDirection.lengthSq()===0&&stationaryDirection.lengthSq()===0&&extendedDirection.lengthSq()===0)return false;
  first.set(local[0],local[1],local[2]);second.set(local[1],local[3],local[2]);third.set(local[0],local[2],local[3]);fourth.set(local[0],local[3],local[1]);for(const f of faces)f.needsUpdate=true;
  normal.subVectors(local[1],local[0]).cross(edge.subVectors(local[2],local[0]));volume=normal.dot(edge.subVectors(local[3],local[0]))!==0;const firstArea=normal.lengthSq();normal.subVectors(local[2],local[0]).cross(edge.subVectors(local[3],local[0]));const thirdArea=normal.lengthSq();normal.subVectors(local[3],local[0]).cross(edge.subVectors(local[1],local[0]));degenerate=!volume&&firstArea===0&&thirdArea===0&&normal.lengthSq()===0;
  if(degenerate){if(direction.lengthSq()===0)direction.copy(futureDirection.lengthSq()?futureDirection:stationaryDirection);direction.normalize();let min=Infinity,max=-Infinity;for(const p of local){const d=p.dot(direction);min=Math.min(min,d);max=Math.max(max,d);}lineRay.origin.copy(local[0]).addScaledVector(direction,min-local[0].dot(direction));lineRay.direction.copy(direction);lineLength=max-min;}
  currentMesh=mesh;const prepared=preparedCameraMeshes.get(mesh),g=mesh.geometry;
  if(prepared?.geometry===g&&prepared.raycast===mesh.raycast){counts.bvhQueries++;return prepared.tree.shapecast({intersectsBounds:b=>{if(++counts.bvhNodes>maxBvhNodes){limit();return CONTAINED;}return b.intersectsBox(localBox);},intersectsTriangle:triangleIntersects});}
  const index=g.index,total=index?.count||g.attributes.position.count;
  for(let i=0;i+2<total;i+=3){
   if(++counts.triangleBoundsTests>maxTriangleTests)return limit();
   if(!materialAt(mesh,i))continue;
   mesh.getVertexPosition(index?index.getX(i):i,triangle.a);mesh.getVertexPosition(index?index.getX(i+1):i+1,triangle.b);mesh.getVertexPosition(index?index.getX(i+2):i+2,triangle.c);
   if(Math.max(triangle.a.x,triangle.b.x,triangle.c.x)<localBox.min.x||Math.min(triangle.a.x,triangle.b.x,triangle.c.x)>localBox.max.x||Math.max(triangle.a.y,triangle.b.y,triangle.c.y)<localBox.min.y||Math.min(triangle.a.y,triangle.b.y,triangle.c.y)>localBox.max.y||Math.max(triangle.a.z,triangle.b.z,triangle.c.z)<localBox.min.z||Math.min(triangle.a.z,triangle.b.z,triangle.c.z)>localBox.max.z)continue;
   triangle.needsUpdate=true;if(triangleIntersects(triangle,i/3))return true;
  }
  return false;
 }
 function intersects(mesh,cachedSphere=null){
  if(exhausted||++counts.meshes>maxMeshes)return limit();for(let n=mesh;n;n=n.parent)if(!n.visible)return false;if(layers&&!layers.test(mesh.layers))return false;
  const g=mesh.geometry;if(!mesh.isMesh||!g?.attributes.position){counts.unknowns++;return true;}
  const prepared=preparedCameraMeshes.get(mesh),native=mesh.raycast===Mesh.prototype.raycast||mesh.isInstancedMesh&&mesh.raycast===InstancedMesh.prototype.raycast||mesh.isSkinnedMesh&&mesh.raycast===SkinnedMesh.prototype.raycast;
  if(mesh.isBatchedMesh||!native&&prepared?.raycast!==mesh.raycast||g.drawRange.start%3||Number.isFinite(g.drawRange.count)&&g.drawRange.count%3||g.groups.some(group=>group.start%3||group.count%3)){counts.unknowns++;return true;}
  if(cachedSphere){if(!box.intersectsSphere(cachedSphere)){counts.boundsRejected++;return false;}}
  else if(!mesh.isInstancedMesh&&!mesh.isSkinnedMesh&&!mesh.morphTargetInfluences){
   if(!g.boundingSphere)g.computeBoundingSphere();if(g.boundingSphere)sphere.copy(g.boundingSphere).applyMatrix4(mesh.matrixWorld);else sphere.radius=Infinity;
   if(Number.isFinite(sphere.radius)&&!box.intersectsSphere(sphere)){counts.boundsRejected++;return false;}
  }
  if(mesh.isInstancedMesh){
   if(!g.boundingSphere)g.computeBoundingSphere();for(let i=0;i<mesh.count;i++){if(++counts.instances>maxInstances)return limit();mesh.getMatrixAt(i,instance);matrix.multiplyMatrices(mesh.matrixWorld,instance);if(g.boundingSphere&&!box.intersectsSphere(sphere.copy(g.boundingSphere).applyMatrix4(matrix)))continue;if(instanceIntersects(mesh,matrix))return true;}return false;
  }
  return instanceIntersects(mesh,mesh.matrixWorld);
 }
 return{begin,intersects,stats:()=>({...counts,ms:performance.now()-started})};
}
// Historical five-mesh diagnostic baseline; scene registration is generic.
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

// Each eligible static camera mesh receives an exact local-space tree, shared
// by source geometry within this manager; no render geometry,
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
  bindings.set(mesh,{original,hadOwn,raycast});mesh.raycast=raycast;preparedCameraMeshes.set(mesh,{geometry,tree:entry.tree,raycast});counts.acceleratedMeshes++;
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
  for(const[mesh,b]of bindings){if(preparedCameraMeshes.get(mesh)?.raycast===b.raycast)preparedCameraMeshes.delete(mesh);if(mesh.raycast===b.raycast){if(b.hadOwn)mesh.raycast=b.original;else delete mesh.raycast;}}
  bindings.clear();entries.clear();
 }
 return{prepare,stats,dispose};
}
