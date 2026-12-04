// Bake the visible GLB rest silhouette to narrow, vertical collision columns.
// Triangle/cell intersection (not nearest vertex) retains the backpack and fingers.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';import * as T from 'three';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const source=fs.readFileSync(path.join(root,'assets/world-v1/main-park-boss/hero-court-8m.glb'));
const glb=JSON.parse(source.subarray(20,20+source.readUint32LE(12))),bin=source.subarray(28+source.readUint32LE(12));
function read(i){const a=glb.accessors[i],b=glb.bufferViews[a.bufferView],offset=(b.byteOffset??0)+(a.byteOffset??0),num=({VEC3:3,VEC4:4,MAT4:16,SCALAR:1})[a.type],sz={5121:1,5123:2,5125:4,5126:4}[a.componentType],fun={5121:'readUInt8',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType];return Array.from({length:a.count},(_,j)=>Array.from({length:num},(_,k)=>bin[fun](offset+(b.byteStride??sz*num)*j+k*sz)));}
const tri=[],min=new T.Vector3(),max=new T.Vector3();let total=0;
const world=new Map();
function visit(i,parent){const n=glb.nodes[i],m=n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(new T.Vector3(...(n.translation??[0,0,0])),new T.Quaternion(...(n.rotation??[0,0,0,1])),new T.Vector3(...(n.scale??[1,1,1])));m.premultiply(parent);
 world.set(i,m);
 for(const c of n.children??[])visit(c,m);}
for(const i of glb.scenes[glb.scene??0].nodes)visit(i,new T.Matrix4());
const dimensions=new T.Box3();
for(const [i,m] of world){
 const n=glb.nodes[i];if(n.mesh==null)continue;
 const skin=glb.skins[n.skin],inv=skin&&read(skin.inverseBindMatrices),bind=skin?.joints.map((j,k)=>new T.Matrix4().multiplyMatrices(world.get(j),new T.Matrix4().fromArray(inv[k])));
 for(const p of glb.meshes[n.mesh].primitives){
  const joints=skin&&read(p.attributes.JOINTS_0),weights=skin&&read(p.attributes.WEIGHTS_0);
  const points=read(p.attributes.POSITION).map((xyz,j)=>{
    const source=new T.Vector3(...xyz);
    if(!skin)return source.applyMatrix4(m);
    const v=new T.Vector3();for(let k=0;k<4;k++){const w=weights[j][k];if(w)v.addScaledVector(source.clone().applyMatrix4(bind[joints[j][k]]),w);}
    dimensions.expandByPoint(v);return v;
  });
  const indices=read(p.indices).flat();for(let j=0;j<indices.length;j+=3)tri.push(new T.Triangle(points[indices[j]],points[indices[j+1]],points[indices[j+2]]));
 }
}
console.log('rest bounds',dimensions.min.toArray(),dimensions.max.toArray());
if(Math.abs(dimensions.min.x+1.9505)>.02||Math.abs(dimensions.max.y-8)>.02)throw Error('Rigged GLB does not match approved measured bounds');
const step=.25,cellIds=new Set(),box=new T.Box3();
for(const t of tri){min.copy(t.a).min(t.b).min(t.c);max.copy(t.a).max(t.b).max(t.c);
 for(let x=Math.floor(min.x/step);x<=Math.floor(max.x/step);x++)for(let y=Math.max(0,Math.floor(min.y/step));y<=Math.min(31,Math.floor(max.y/step));y++)for(let z=Math.floor(min.z/step);z<=Math.floor(max.z/step);z++){
 const key=x+','+z+','+y;if(cellIds.has(key))continue;box.min.set(x*step,y*step,z*step);box.max.set((x+1)*step,(y+1)*step,(z+1)*step);if(box.intersectsTriangle(t))cellIds.add(key);
 }}
const columns=[];for(let x=-12;x<=12;x++)for(let z=-12;z<=12;z++){let y=0;while(y<32){if(!cellIds.has([x,z,y].join(','))){y++;continue;}const y0=y;
 while(++y<32&&cellIds.has([x,z,y].join(','))){}columns.push([x,z,y0,y]);}}
const header='// Generated from the actual 8 m BOSS GLB, SHA-256 '+crypto.createHash('sha256').update(source).digest('hex')+'.\n// x/z cell, inclusive lower and exclusive upper y, 0.25 m units.\nexport const BOSS_COLUMNS = [\n';
const lines=[];for(let i=0;i<columns.length;i+=8)lines.push('  '+columns.slice(i,i+8).map(x=>JSON.stringify(x)).join(', ')+',');
fs.writeFileSync(path.join(root,'candidates/507-vfx-001/overlay/src/world-v1/boss-collision-columns.js'),header+lines.join('\n')+'\n];\n');
console.log({triangles:tri.length,occupied:cellIds.size,columns:columns.length,range:[Math.min(...columns.map(a=>a[0]))*step,Math.max(...columns.map(a=>a[0]+1))*step,Math.min(...columns.map(a=>a[2]))*step,Math.max(...columns.map(a=>a[3]))*step]});
