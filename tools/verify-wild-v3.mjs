import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {ZONES,getZoneColliders} from '../src/seven-zone-layout.js';
import {ZONE_GAMEPLAY,MINECART_PATH} from '../src/world-zone-rules.js';
import {sampleActionPath} from '../src/action-rules.js';
import {REALM_DISCOVERIES} from '../src/realm-discoveries-rules.js';
const base=new URL('../',import.meta.url),records=[];
const read=p=>fs.readFile(new URL(p,base)),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const blocked=(p,boxes,r=.35)=>boxes.filter(b=>p.y<b.maxY&&p.y+1.8>b.minY&&p.x>b.minX-r&&p.x<b.maxX+r&&p.z>b.minZ-r&&p.z<b.maxZ+r);
async function parse(bytes){
  const size=bytes.readUInt32LE(12),original=JSON.parse(bytes.subarray(20,20+size)),json=structuredClone(original);
  const remove=v=>{if(!v||typeof v!=='object')return;for(const k of Object.keys(v))if(k.endsWith('Texture'))delete v[k];else remove(v[k]);};
  json.materials.forEach(remove);json.images=[];json.textures=[];json.buffers[0].uri='data:application/octet-stream;base64,'+bytes.subarray(size+28).toString('base64');
  globalThis.ProgressEvent??=class{constructor(type,v){Object.assign(this,{type},v);}};
  return{original,gltf:await new GLTFLoader().parseAsync(JSON.stringify(json),'')};
}
for(const id of ['forest','sky','underground','anime']){
  const bytes=await read(`assets/production/seven-zones-v3/runtime/${id}.glb`),{original,gltf}=await parse(bytes),manifest=JSON.parse(original.scenes[0].extras.sevenZoneManifest),zone=ZONES[id],boxes=manifest.polishColliders;
  assert.equal(manifest.generation,3);assert.deepEqual(manifest.colliders,getZoneColliders(id));assert.deepEqual(manifest.buildings,zone.buildings);assert.deepEqual(manifest.paths,zone.paths);assert.equal(manifest.floor,zone.floor);
  assert.ok(original.images.every(i=>Number.isInteger(i.bufferView)),'PBR images remain embedded');
  for(const b of boxes)for(const axis of ['X','Y','Z'])assert.ok(Number.isFinite(b['min'+axis])&&b['min'+axis]<b['max'+axis],b.id);
  let samples=0;const failures=[];
  for(const path of zone.paths)for(let i=1;i<path.points.length;i++){
    const a=path.points[i-1],b=path.points[i],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);if(length<1e-8)continue;
    const n=Math.ceil(length/.45);
    for(let j=0;j<=n;j++)for(const offset of [0,-Math.min(1.4,path.width*.35),Math.min(1.4,path.width*.35)]){
      const p={x:a.x+dx*j/n-dz/length*offset,y:zone.floor,z:a.z+dz*j/n+dx/length*offset};samples++;
      const hit=blocked(p,boxes);if(hit.length)failures.push({path:path.id,position:p,boxes:hit.map(b=>b.id)});
    }
  }
  for(const p of [zone.spawn,REALM_DISCOVERIES[id].stand,...ZONE_GAMEPLAY[id].targets.map(t=>t.position)]){
    const hit=blocked(p,boxes);if(hit.length)failures.push({target:p,boxes:hit.map(b=>b.id)});
  }
  assert.equal(failures.length,0,JSON.stringify({id,failures:failures.slice(0,5)}));
  const roots=[];gltf.scene.traverse(o=>{if(o.userData.runtime_template===`discovery-${id}`)roots.push(o);if(o.isMesh){assert.ok(o.geometry.attributes.uv);for(const v of o.geometry.attributes.position.array)assert.ok(Number.isFinite(v));}});
  const device=new THREE.Group();roots.forEach(o=>device.add(o.clone()));device.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(device),size=bounds.getSize(new THREE.Vector3()),contract=REALM_DISCOVERIES[id];
  assert.ok(size.x<=2.8+.01&&size.y<=2.3+.01&&size.z<=1.9+.01,`${id} device max size ${size.toArray()}`);
  const parts=[];device.traverse(o=>{if(o.userData.modelPart)parts.push(o);});
  assert.deepEqual([...new Set(parts.map(o=>o.userData.modelPart))].sort(),Object.keys(contract.model.parts).sort());
  for(const o of parts){const p=contract.model.parts[o.userData.modelPart].pivot;assert.ok(o.position.distanceTo(new THREE.Vector3(p.x,p.y,p.z))<1e-5,'keeper hinge/axle retained');assert.equal(o.userData.keep_dynamic,true);assert.deepEqual(o.userData.template_origin,[0,0,0]);}
  const hand=new THREE.Raycaster(new THREE.Vector3(.22,1.2,1.25),new THREE.Vector3(0,0,-1),0,.3).intersectObject(device,true)[0];assert.ok(hand&&hand.object.userData.modelPart==='trigger','the shared hand contact has a real moving cap');
  assert.deepEqual(manifest.polish.discovery.station,contract.position,'preview/metadata uses the current approved station');
  if(id==='underground'){
    const cart=new THREE.Group();gltf.scene.traverse(o=>{if(o.userData.runtime_template==='mission-minecart')cart.add(o.clone());});cart.updateMatrixWorld(true);
    for(const x of[-.22,.22]){const hit=new THREE.Raycaster(new THREE.Vector3(x,1.4,-.36),new THREE.Vector3(0,-1,0),0,.1).intersectObject(cart,true)[0];assert.ok(hit&&Math.abs(hit.point.y-1.38)<1e-4,'minecart real handrail preserved');}
    for(let j=0;j<=512;j++)assert.equal(blocked(sampleActionPath(MINECART_PATH,j/512),boxes,.7).length,0,'minecart corridor retains clearance');
  }
  const old=JSON.parse((await read(`assets/production/seven-zones-v2/${id}/report.json`)).toString()),live=await read(`assets/park/zones/${id}.glb`);
  records.push({id,status:'authored-v3-under-review',runtime:`assets/production/seven-zones-v3/runtime/${id}.glb`,sha256:hash(bytes),bytes:bytes.length,oldLiveUnchanged:hash(live)===old.glbSha256,extraSolids:boxes.length,pathSamples:samples,deviceParts:parts.length,deviceSize:size.toArray(),contactMesh:hand.object.name,addedTriangles:manifest.polish.approxAddedTriangles,budget:manifest.polish.budgetTriangles});
}
const report={status:'authored-v3-under-review',userApproved:false,records,tests:['old floor/buildings/paths/colliders unchanged','extra solids finite and original routes/targets clear','UV/embedded PBR/finite exported geometry','five motion parts preserve exact shared pivots','real hand-contact mesh and local +Z control','minecart true handrail and path unchanged'],limits:['No browser or classroom performance claim. Runtime publication and final style review remain with the parent.']};
await fs.writeFile(new URL('output/zones15-wild-verification.json',base),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
