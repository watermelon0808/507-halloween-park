import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {createAuthoredAtmosphere} from '../src/world-v1/atmosphere.js';

const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const checks=[],packages=[];
const check=(id,pass,evidence)=>checks.push({id,pass:!!pass,evidence});
for(const id of ['festival','icons']){
 const file=`assets/world-v1/${id}.glb`,bytes=await fs.readFile(file),jsonLength=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+jsonLength));
 const layout=JSON.parse(await fs.readFile(`assets/production/world-v1/${id}/layout.json`,'utf8'));
 check(id+':runtime-hash-matches-metadata',layout.runtimeSha256===sha(bytes),{expected:layout.runtimeSha256,actual:sha(bytes)});
 const root=new THREE.Group(),materials=(g.materials||[]).map(m=>new THREE.MeshStandardMaterial({color:new THREE.Color().fromArray(m.pbrMetallicRoughness?.baseColorFactor||[1,1,1]),opacity:m.pbrMetallicRoughness?.baseColorFactor?.[3]??1}));
 // The original exported TRS, hierarchy and accessor bounds are reconstructed.
 // No bitmap decoding/rendering is implied by this independent transform check.
 const nodes=g.nodes.map(n=>{
  const o=new THREE.Group();o.name=THREE.PropertyBinding.sanitizeNodeName(n.name||'');
  if(n.matrix){o.matrix.fromArray(n.matrix);o.matrix.decompose(o.position,o.quaternion,o.scale);}
  else{if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale);}
  if(n.mesh!==undefined)for(const p of g.meshes[n.mesh].primitives){const a=g.accessors[p.attributes.POSITION],geometry=new THREE.BufferGeometry();geometry.boundingBox=new THREE.Box3(new THREE.Vector3(...a.min),new THREE.Vector3(...a.max));o.add(new THREE.Mesh(geometry,materials[p.material]||new THREE.MeshStandardMaterial()));}
  return o;
 });
 for(const [i,n]of g.nodes.entries())for(const c of n.children||[])nodes[i].add(nodes[c]);
 for(const i of g.scenes[g.scene||0].nodes)root.add(nodes[i]);root.updateMatrixWorld(true);
 const records=[];
 for(const a of layout.animations||[]){
  const node=root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(a.node));
  if(!node){check(id+':pivot:'+a.node,false,'Missing real GLB node');continue;}
  const center=new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3()),pivot=node.getWorldPosition(new THREE.Vector3()),distance=center.distanceTo(pivot),size=new THREE.Box3().setFromObject(node).getSize(new THREE.Vector3());
  check(id+':pivot-near-mesh:'+a.node,distance<(id==='icons'?30:5),{worldPivot:pivot.toArray(),worldMeshCenter:center.toArray(),centerDistance:distance,meshSize:size.toArray()});
  const up=new THREE.Vector3(0,1,0);if(node.parent)up.transformDirection(node.parent.matrixWorld);
  check(id+':y-up-parent:'+a.node,up.dot(THREE.Object3D.DEFAULT_UP)>.9999,up.toArray());
  for(const wing of a.wingNodes||[]){const n=root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(wing.node)),span=new THREE.Box3().setFromObject(n).getSize(new THREE.Vector3());check(id+':wing-flap-axis:'+wing.node,(wing.axis||'z')==='y',{axis:wing.axis||'z',worldSpan:span.toArray(),reason:'Authored wing lies in local XY; flap must leave this plane around its Y hinge.'});}
  records.push({node:a.node,pivot:pivot.toArray(),center:center.toArray(),distance});
 }
 const controller=createAuthoredAtmosphere(root,layout);controller.update(1790000000,0);const hidden=layout.nightNodes?.every(name=>!root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)).visible)??true;check(id+':day-hides-night-groups',hidden,controller.stats());
 controller.update(1790000000,1);const initial=nodes.map(n=>n.position.clone());controller.update(1790000001,1);const moving=nodes.filter((n,i)=>n.position.distanceTo(initial[i])>.001).length;check(id+':actual-metadata-bobs-groups',moving>0,{moving,stats:controller.stats()});controller.dispose();
 packages.push({id,file,sha256:sha(bytes),animations:records,metadataRuntimeShaMatched:layout.runtimeSha256===sha(bytes)});
}
const report={time:new Date().toISOString(),scope:'Independent actual GLB transform/accessor bounds and authored metadata review; not texture, rendering or visual approval.',passed:checks.every(c=>c.pass),checks,packages};
await fs.writeFile('output/world-v1-halloween-transform-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,checks:checks.length,failed:checks.filter(c=>!c.pass).map(c=>c.id)}));
process.exitCode=report.passed?0:1;
