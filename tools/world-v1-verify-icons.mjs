import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3, Quaternion } from 'three';

const source='assets/production/world-v1/icons/layout.json';
const layout=JSON.parse(fs.readFileSync(source,'utf8'));
const bytes=fs.readFileSync(layout.runtime);
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(bytes),layout.runtimeSha256);
assert.equal(sha(fs.readFileSync(layout.source)),layout.sourceSha256);
const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
const boxes=new Map(),seen=new Set(),names=new Map(),roots=[];
const parentless=new Set(gltf.nodes.map((_,i)=>i));
for(const n of gltf.nodes)for(const c of n.children||[])parentless.delete(c);
for(const i of parentless)roots.push(i);
function visit(index,parent=new Matrix4()){
 const n=gltf.nodes[index],local=new Matrix4();names.set(n.name,n);
 if(n.matrix)local.fromArray(n.matrix);
 else local.compose(new Vector3(...(n.translation||[0,0,0])),new Quaternion(...(n.rotation||[0,0,0,1])),new Vector3(...(n.scale||[1,1,1])));
 const matrix=parent.clone().multiply(local);
 if(n.mesh!==undefined){
  const region=n.extras?.w1_icon_region;assert(region,'missing per-landmark source ownership');
  const all=boxes.get(region)||new Box3();
  for(const p of gltf.meshes[n.mesh].primitives){
   assert(p.attributes.TEXCOORD_0!==undefined,'missing authored UV map');
   const a=gltf.accessors[p.attributes.POSITION];assert(a.min&&a.max);
   const box=new Box3(new Vector3(...a.min),new Vector3(...a.max)).applyMatrix4(matrix);all.union(box);
  }
  boxes.set(region,all);seen.add(region);
 }
 for(const child of n.children||[])visit(child,matrix);
}
for(const i of roots)visit(i);
const comparisons=[];
for(const l of layout.landmarks){
 assert.equal(l.id,l.region);assert(seen.has(l.id));const box=boxes.get(l.id),b=l.bounds;
 const expected=new Box3(new Vector3(b.minX,b.minH,-b.maxN),new Vector3(b.maxX,b.maxH,-b.minN));
 const error=Math.max(...box.min.toArray().map((x,i)=>Math.abs(x-expected.min.getComponent(i))),...box.max.toArray().map((x,i)=>Math.abs(x-expected.max.getComponent(i))));
 assert(error<.1,`${l.id} source/export placement mismatch ${error}`);
 assert(box.max.x-box.min.x<35&&box.max.z-box.min.z<35,`${l.id} possible repeated-origin transform`);
 assert(box.max.y-box.min.y<45,`${l.id} unexpected vertical scale`);
 if(l.id==='sky')assert(box.max.y<=140);
 if(l.id==='underground')assert(box.max.y<=-15);
 comparisons.push({region:l.id,name:l.name,sourceExportBoundsMaxError:error,gameMin:box.min.toArray(),gameMax:box.max.toArray(),height:box.max.y-box.min.y});
}
assert.equal(seen.size,8);
for(const a of layout.animations){
 const n=names.get(a.node);assert(n,`missing animation pivot ${a.node}`);
 const [x,y,z]=n.translation;assert(Number.isFinite(x+y+z));
 for(const child of n.children||[]){
  const mesh=gltf.meshes[gltf.nodes[child].mesh];if(!mesh)continue;
  for(const p of mesh.primitives){const a=gltf.accessors[p.attributes.POSITION];assert(Math.max(...a.min.map(Math.abs),...a.max.map(Math.abs))<20,'animated child vertices must be local to their authored pivot');}
 }
}
const reference=JSON.parse(fs.readFileSync('assets/production/world-v1/regions/ground-reference.json','utf8'));
const roadHits=[];let roadSamples=0;
for(const road of reference.sampledRoads)for(const [index,p]of road.points.entries()){
 const before=road.points[Math.max(0,index-1)],after=road.points[Math.min(road.points.length-1,index+1)],dx=after.x-before.x,dz=after.z-before.z,length=Math.hypot(dx,dz)||1;
 for(const side of[-1,-.5,0,.5,1]){
  roadSamples++;const x=p.x-dz/length*side*road.width/2,z=p.z+dx/length*side*road.width/2;
  for(const c of layout.colliders){
   const b=c.gameBounds;
   if(p.y+1.8>b.minY&&p.y+.1<b.maxY&&x>b.minX-.5&&x<b.maxX+.5&&z>b.minZ-.5&&z<b.maxZ+.5)roadHits.push({road:road.id,collider:c.id,point:{x,y:p.y,z}});
  }
 }
}
if(roadHits.length)console.error(JSON.stringify({roadHits:roadHits.slice(0,8),roads:[...new Set(roadHits.map(x=>x.road))]}));
assert.equal(roadHits.length,0,'new icon physics must not obstruct an existing through road');
const report={checkedAt:new Date().toISOString(),passed:true,scope:'Actual exported GLB transforms, UVs, source hash, pivot locality and through-road clearance; not visual approval or browser gameplay',source,sourceSha256:layout.sourceSha256,runtime:layout.runtime,runtimeSha256:layout.runtimeSha256,landmarks:comparisons,animatedPivots:layout.animations.map(x=>x.node),meshCount:gltf.meshes.length,images:gltf.images.length,roadSamplesChecked:roadSamples,roadHits,visualApproved:false};
fs.writeFileSync('output/world-v1-icons-geometry-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,landmarks:8,meshCount:gltf.meshes.length,roadSamples,animatedPivots:layout.animations.length,maxBoundsError:Math.max(...comparisons.map(x=>x.sourceExportBoundsMaxError))}));
