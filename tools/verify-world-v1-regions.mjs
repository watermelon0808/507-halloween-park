import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {Matrix4,Quaternion,Vector3,Box3} from 'three';

const base=process.cwd(),ids=['sky','forest','underground','ocean','academy','ancient','anime'];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const dataSha=sha(fs.readFileSync('assets/production/world-v1/terrain/shared-terrain.json'));
const rulesSha=sha(fs.readFileSync('src/world-v1/terrain-rules.js'));
function parse(file){
 const bytes=fs.readFileSync(file);
 if(bytes.toString('ascii',0,4)!=='glTF'||bytes.readUInt32LE(4)!==2)throw Error('Not glTF2: '+file);
 let json,bin;
 for(let offset=12;offset<bytes.length;){const n=bytes.readUInt32LE(offset),kind=bytes.toString('ascii',offset+4,offset+8),part=bytes.subarray(offset+8,offset+8+n);if(kind==='JSON')json=JSON.parse(part.toString());else if(kind.startsWith('BIN'))bin=part;offset+=8+n;}
 if(!json||!bin)throw Error('Missing GLB JSON/BIN');return {bytes,json,bin};
}
const records=[];
for(const id of ids){
 const dir=path.join('assets/production/world-v1/regions',id),report=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8')),layout=JSON.parse(fs.readFileSync(path.join(dir,'layout.json'),'utf8'));
 const {bytes,json:g,bin}=parse(report.runtime),errors=[];let triangles=0,draws=0,uvPrimitives=0,finitePositions=0;const globalBox=new Box3();
 const componentSizes={5121:1,5123:2,5125:4,5126:4},counts={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
 function accessor(index,inspect=true){
  const a=g.accessors[index],view=g.bufferViews[a.bufferView],width=counts[a.type],size=componentSizes[a.componentType],stride=view.byteStride??width*size,start=(view.byteOffset??0)+(a.byteOffset??0),end=start+(a.count-1)*stride+width*size;
  if(end>bin.length||end>(view.byteOffset??0)+view.byteLength)errors.push('Accessor out of buffer '+index);
  if(inspect&&a.componentType===5126)for(let i=0;i<a.count;i++)for(let j=0;j<width;j++)if(!Number.isFinite(bin.readFloatLE(start+i*stride+j*size)))errors.push('Non-finite float accessor '+index);
  return a;
 }
 function values(index,i){const a=accessor(index,false),v=g.bufferViews[a.bufferView],width=counts[a.type],stride=v.byteStride??width*4,start=(v.byteOffset??0)+(a.byteOffset??0)+i*stride;if(a.componentType!==5126)throw Error('Expected finite float instance transform');return Array.from({length:width},(_,j)=>bin.readFloatLE(start+j*4));}
 const local=g.nodes.map(n=>n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3().fromArray(n.translation??[0,0,0]),new Quaternion().fromArray(n.rotation??[0,0,0,1]),new Vector3().fromArray(n.scale??[1,1,1])));
 function visit(index,parent){
  const node=g.nodes[index],matrix=parent.clone().multiply(local[index]);
  const attrs=node.extensions?.EXT_mesh_gpu_instancing?.attributes,instanceMatrices=[];
  if(attrs){const count=accessor(attrs.TRANSLATION).count;for(const index of Object.values(attrs))accessor(index);for(let i=0;i<count;i++)instanceMatrices.push(matrix.clone().multiply(new Matrix4().compose(new Vector3().fromArray(values(attrs.TRANSLATION,i)),new Quaternion().fromArray(attrs.ROTATION!==undefined?values(attrs.ROTATION,i):[0,0,0,1]),new Vector3().fromArray(attrs.SCALE!==undefined?values(attrs.SCALE,i):[1,1,1]))));}else instanceMatrices.push(matrix);
  if(node.mesh!==undefined)for(const primitive of g.meshes[node.mesh].primitives){
   draws++;const p=accessor(primitive.attributes.POSITION);finitePositions+=p.count;
   if(primitive.attributes.NORMAL===undefined)errors.push('Missing normals');else accessor(primitive.attributes.NORMAL);
   if(primitive.attributes.TEXCOORD_0===undefined)errors.push('Missing UV');else{const uv=accessor(primitive.attributes.TEXCOORD_0);if(uv.count!==p.count)errors.push('UV vertex count mismatch');uvPrimitives++;}
   if(!p.min||!p.max)errors.push('Missing authored bounds');else for(const world of instanceMatrices)globalBox.union(new Box3(new Vector3().fromArray(p.min),new Vector3().fromArray(p.max)).applyMatrix4(world));
   triangles+=(primitive.indices!==undefined?accessor(primitive.indices,false).count:p.count)/3*instanceMatrices.length;
  }
  for(const child of node.children??[])visit(child,matrix);
 }
 for(const node of g.scenes[g.scene??0].nodes)visit(node,new Matrix4());
 const images=(g.images??[]).map(image=>{const view=g.bufferViews[image.bufferView],b=bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);if(image.uri||!b.length)errors.push('External/missing texture');let width=null,height=null;if(b.subarray(1,4).toString()==='PNG'){width=b.readUInt32BE(16);height=b.readUInt32BE(20);}if(width!==null&&Math.max(width,height)>1024)errors.push('Runtime image exceeds authored derivative limit');return {name:image.name,bytes:b.length,width,height,mimeType:image.mimeType};});
 if(report.runtimeSha256!==sha(bytes)||report.sourceSha256!==sha(fs.readFileSync(report.source)))errors.push('Asset SHA mismatch');
 if(report.sharedTerrainSha256!==dataSha||layout.sharedTerrainSha256!==dataSha)errors.push('Shared terrain data changed since build');
 if(report.sharedSurfaceRulesSha256!==rulesSha||layout.sharedSurfaceRulesSha256!==rulesSha)errors.push('Shared terrain rules changed since build');
 if(report.triangles!==triangles)errors.push('Triangle report mismatch');
 if(report.meshUVCount!==report.sourceMeshObjects)errors.push('Source mesh missing UV');
 for(const solid of layout.colliders){const b=solid.gameBounds;if(!['minX','maxX','minY','maxY','minZ','maxZ'].every(k=>Number.isFinite(b[k]))||b.minX>b.maxX||b.minY>b.maxY||b.minZ>b.maxZ)errors.push('Invalid collision '+solid.id);}
 if(!g.asset.generator?.includes('Blender'))errors.push('Missing ordinary Blender exporter attribution');
 records.push({id,passed:errors.length===0,errors:[...new Set(errors)],source:report.source,runtime:report.runtime,sourceSha256:report.sourceSha256,runtimeSha256:sha(bytes),bytes:bytes.length,triangles,draws,uvPrimitives,finitePositions,gameBounds:{min:globalBox.min.toArray(),max:globalBox.max.toArray()},images,scope:'CPU export/UV/PBR data integrity only; no renderer or visual approval.'});
}
const result={timestamp:new Date().toISOString(),passed:records.every(r=>r.passed),sharedTerrainSha256:dataSha,sharedSurfaceRulesSha256:rulesSha,records};
fs.mkdirSync('output',{recursive:true});fs.writeFileSync('output/world-v1-regions-export-verification.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({passed:result.passed,records:records.map(({id,passed,errors,bytes,triangles,draws})=>({id,passed,errors,bytes,triangles,draws}))},null,2));
if(!result.passed)process.exitCode=1;
