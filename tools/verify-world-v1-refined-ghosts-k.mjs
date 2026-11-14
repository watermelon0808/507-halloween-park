// Independent CPU evidence: actual exported volume/morph/materials and controller.
// Does not render, alter a source asset, or modify the live world.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {pathToFileURL} from 'node:url';
const revision=process.argv[2]||'pearl-04',folder='assets/production/world-v1/ghost-refinement-k/'+revision,out='output/ghost-refinement-k';
const sha=value=>createHash('sha256').update(value).digest('hex'),fileSHA=file=>sha(fs.readFileSync(file));
const layout=JSON.parse(fs.readFileSync(folder+'/layout.json')),morphs=['RushTail','TurnLeft','TurnRight','BrakeBounce','BreathAndHands'];
const baselineFiles=['src/world-v1/spirit-system.js','assets/world-v1/world.json',layout.source],baseline=Object.fromEntries(baselineFiles.map(p=>[p,fileSHA(p)]));
const loader=new GLTFLoader();
async function load(file){const bytes=fs.readFileSync(file);return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');}
function points(node,weights={}){
 const geometry=node.geometry,attribute=geometry.attributes.position,target=geometry.morphAttributes.position||[],dictionary=node.morphTargetDictionary||{},result=[],v=new THREE.Vector3(),delta=new THREE.Vector3();
 for(let i=0;i<attribute.count;i++){v.fromBufferAttribute(attribute,i);for(const [name,weight]of Object.entries(weights)){const at=dictionary[name];assert.ok(at!==undefined);delta.fromBufferAttribute(target[at],i);if(!geometry.morphTargetsRelative)delta.sub(new THREE.Vector3().fromBufferAttribute(attribute,i));v.addScaledVector(delta,weight);}result.push(v.clone().applyMatrix4(node.matrixWorld));}return result;
}
function topology(node){
 const ps=points(node),index=node.geometry.index.array,ids=new Map(),idFor=[],edges=new Map();let volume=0;
 for(const p of ps){const key=p.toArray().map(v=>Math.round(v*1e6)).join(',');if(!ids.has(key))ids.set(key,ids.size);idFor.push(ids.get(key));}
 for(let i=0;i<index.length;i+=3){const a=index[i],b=index[i+1],c=index[i+2];volume+=ps[a].dot(new THREE.Vector3().crossVectors(ps[b],ps[c]))/6;for(const [u,v]of[[a,b],[b,c],[c,a]]){const [x,y]=[idFor[u],idFor[v]].sort((a,b)=>a-b),key=x+':'+y;edges.set(key,(edges.get(key)||0)+1);}}
 return{vertices:ps.length,triangles:index.length/3,geometricVertices:ids.size,boundaryEdges:[...edges.values()].filter(n=>n!==2).length,signedVolume:volume};
}
function volume(node,ps){const ids=node.geometry.index.array;let total=0;for(let i=0;i<ids.length;i+=3)total+=ps[ids[i]].dot(new THREE.Vector3().crossVectors(ps[ids[i+1]],ps[ids[i+2]]))/6;return total;}
const packs=[await load(layout.runtime),await load(layout.guide.runtime)],records=[];
for(const [pack,defs]of[[packs[0],layout.templates],[packs[1],[layout.guide.template]]]){
 pack.scene.updateMatrixWorld(true);
 for(const def of defs){const body=pack.scene.getObjectByName(def.bodyNode),face=pack.scene.getObjectByName(def.faceNode);assert.ok(body&&face);assert.deepEqual(Object.keys(body.morphTargetDictionary),morphs);assert.equal(body.geometry.morphAttributes.position.length,5);assert.equal(body.geometry.morphAttributes.normal.length,5);
  const topo=topology(body);assert.equal(topo.boundaryEdges,0);assert.ok(topo.signedVolume>0);assert.ok(body.material.isMeshBasicMaterial&&face.material.isMeshBasicMaterial);assert.ok(Math.abs(body.material.opacity-.46)<1e-6);assert.ok(Math.abs(face.material.opacity-.82)<1e-6);
  assert.ok(body.morphTargetInfluences.every(w=>w===0));const limits={RushTail:1.85,TurnLeft:.85,TurnRight:.85,BrakeBounce:.50,BreathAndHands:.08};for(const name of morphs){const target=body.geometry.morphAttributes.position[body.morphTargetDictionary[name]],maximum=Math.max(...Array.from({length:target.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(target,i).length()));assert.ok(maximum<=limits[name]*def.height/2.55,def.id+' '+name+' independent target magnitude '+maximum);}
  const base=points(body),head=base.map((p,i)=>p.y>=def.fixedHeadStartY?i:-1).filter(i=>i>=0),cases=[{},...morphs.map(n=>({[n]:1})),{RushTail:.88,TurnLeft:.45,BrakeBounce:.45,BreathAndHands:.12},{RushTail:.88,TurnRight:.45,BrakeBounce:.45,BreathAndHands:.12}],shapes=[];
  for(const weights of cases){const ps=points(body,weights),bounds=new THREE.Box3().setFromPoints(ps),v=volume(body,ps),headDelta=Math.max(...head.map(i=>ps[i].distanceTo(base[i])));assert.equal(headDelta,0);assert.ok(v>0&&Math.min(...bounds.getSize(new THREE.Vector3()).toArray())>.5);shapes.push({weights,bounds:{min:bounds.min.toArray(),max:bounds.max.toArray()},signedVolume:v,maxHeadDelta:headDelta});}
  const color=body.geometry.attributes.color;assert.equal(color.itemSize,4);const alpha=Array.from({length:color.count},(_,i)=>color.getW(i));assert.ok(Math.min(...alpha)<.11&&Math.max(...alpha)>.99);const fb=new THREE.Box3().setFromObject(face).getSize(new THREE.Vector3());assert.ok(fb.z>.025);records.push({id:def.id,...topo,rigidHeadVertices:head.length,bodyOpacity:body.material.opacity,faceOpacity:face.material.opacity,material:'native KHR_materials_unlit / MeshBasicMaterial',vertexAlpha:{min:Math.min(...alpha),max:Math.max(...alpha)},faceThreeDimensionalBounds:fb.toArray(),shapes});
 }
}
fs.mkdirSync(out,{recursive:true});
// Resolve unchanged production dependencies without copying or rewriting them.
const candidate=fs.readFileSync(out+'/spirit-system.js','utf8').replaceAll("from './spirit-motion.js'","from '../../src/world-v1/spirit-motion.js'").replaceAll("from './parade-rules.js'","from '../../src/world-v1/parade-rules.js'").replaceAll("from './terrain-rules.js'","from '../../src/world-v1/terrain-rules.js'");
fs.writeFileSync(out+'/spirit-system.cpu.mjs',candidate);const {createSpiritSystem}=await import(pathToFileURL(process.cwd()+'/'+out+'/spirit-system.cpu.mjs'));
const scene=new THREE.Scene(),system=createSpiritSystem(scene);system.install(packs[0],layout);system.installAmbient(packs[1],layout.guide);
const anchorRoot=new THREE.Group(),animations=[];for(let i=0;i<16;i++){const n=new THREE.Object3D();n.name='K_CPU_ANCHOR_'+i;n.position.set(i%4*4,4,-Math.floor(i/4)*4);anchorRoot.add(n);animations.push({type:'ghost',node:n.name});}system.registerAmbient(anchorRoot,{animations});
const camera=new THREE.Vector3(0,5,-15),parade={id:'K-isolated-legacy-fallback-probe',startAt:0,seed:71};
let instanced=[];scene.traverse(n=>{if(n.isInstancedMesh)instanced.push(n);});assert.equal(instanced.length,18);const bodyInstances=instanced.filter(n=>n.geometry.morphAttributes.position?.length),immutable=bodyInstances.map(n=>({node:n,positionSHA:sha(Buffer.from(n.geometry.attributes.position.array.buffer)),morphSHA:n.geometry.morphAttributes.position.map(a=>sha(Buffer.from(a.array.buffer)))}));
for(const mesh of bodyInstances){assert.equal(mesh.morphTexture.image.height,64);assert.equal(mesh.morphTexture.image.width,6);assert.equal(mesh.morphTexture.image.data.length,384);}
for(let f=0;f<120;f++)system.update(30+f/60,1,camera,parade);
const active=bodyInstances.filter(n=>n.count),weightRows=active.map(n=>({name:n.name,count:n.count,rows:Array.from({length:Math.min(n.count,3)},(_,i)=>Array.from(n.morphTexture.image.data.slice(i*6,i*6+6)))}));assert.ok(active.length===9);assert.ok(weightRows.every(r=>r.rows.every(row=>row.every(Number.isFinite))));assert.ok(new Set(weightRows.flatMap(r=>r.rows.map(row=>row.join(',')))).size>10);
const guideTarget={x:0,y:4,z:-40},waypoints=[{x:0,y:4,z:5},{x:0,y:4,z:-45}];system.setGuideTarget(guideTarget,{waypoints});system.update(32.1,1,camera,null);assert.ok(system.stats().guideVisible);system.setReducedMotion(true);system.update(32.2,1,camera,null);const frozen=bodyInstances.map(n=>Buffer.from(n.morphTexture.image.data.buffer).toString('hex'));system.update(33.1,1,camera,null);assert.deepEqual(bodyInstances.map(n=>Buffer.from(n.morphTexture.image.data.buffer).toString('hex')),frozen);
for(const {node,positionSHA,morphSHA}of immutable){assert.equal(sha(Buffer.from(node.geometry.attributes.position.array.buffer)),positionSHA);assert.deepEqual(node.geometry.morphAttributes.position.map(a=>sha(Buffer.from(a.array.buffer))),morphSHA);}
for(const mesh of instanced){assert.ok(mesh.material.isMeshBasicMaterial);assert.ok(mesh.material.transparent);assert.equal(mesh.material.alphaHash,false);assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.material.side,THREE.FrontSide);const shader={uniforms:{},vertexShader:THREE.ShaderLib.basic.vertexShader,fragmentShader:THREE.ShaderLib.basic.fragmentShader};mesh.material.onBeforeCompile(shader);assert.ok(shader.vertexShader.includes('vGhostViewNormal=normalize'));assert.ok(shader.fragmentShader.includes('kSoftVolume'));}
const stats=system.stats();system.update(33.2,1,camera,{...parade,castIds:Array.from({length:100},(_,i)=>'real-npc-'+i)});assert.equal(system.stats().paradeVisible,0);system.dispose();
for(const [file,hash]of Object.entries(baseline))assert.equal(fileSHA(file),hash);
const report={schemaVersion:1,passed:true,source:folder,assetRecords:records,controller:{candidateSHA:fileSHA(out+'/spirit-system.js'),helperSHA:fileSHA(out+'/ghost-tail-morph-k.js'),stats,instancedMorphTexture:{targets:5,width:6,height:64,bytesPerPart:1536},activeWeightRows:weightRows,headAlwaysRigid:true,geometryBuffersNeverUpdated:true,reducedMotionMorphsFrozen:true,actualHundredNpcParadeNotReplaced:true,shaderTextInjectionVerified:true,gpuShaderCompiled:false},unchangedFiles:baseline,visualApproval:false,runtimeIntegrated:false};
fs.writeFileSync(out+'/cpu-verification-'+revision+'.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,bodies:records.length,closed3D:true,headMorphDelta:0,activeMorphParts:active.length,controllerSHA:report.controller.candidateSHA,gpuShaderCompiled:false}));
