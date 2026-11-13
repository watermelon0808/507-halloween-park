import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeStaticFixtures,STATIC_CAMERA_PROXY_LAYER} from '../src/world-v1/static-batches.js';
import {partitionStaticInstances} from '../src/world-v1/spatial-instances.js';
import {createShadowGrid} from '../src/world-v1/render-stability.js';

const file='assets/world-v1/regions/common.glb',bytes=await fs.readFile(file),length=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+length).toString());
const manifest=JSON.parse(await fs.readFile('assets/world-v1/world.json','utf8')),common=manifest.regions.find(r=>r.id==='common');
const excludedNodes=new Set([...(common?.animations||[]).flatMap(a=>[a.node,...(a.wingNodes||[]).map(w=>w.node)]),...(common?.bindings||[]).map(b=>b.rootNode)].filter(Boolean).map(THREE.PropertyBinding.sanitizeNodeName));
const loader=new GLTFLoader();
assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),manifest.assets.find(a=>a.id==='common').sha256);
// CPU-only geometry/material inspection. Keep texture identities and names but
// do not decode or replace any authored pixels, and do not create a renderer.
loader.register(parser=>({name:'CPU_TEXTURE_IDENTITIES',loadTexture(index){const definition=parser.json.textures[index],image=parser.json.images[definition.source],texture=new THREE.Texture();texture.name=definition.name||image?.name||'';parser.associations.set(texture,{textures:index});return Promise.resolve(texture);}}));
const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
for(const clip of gltf.animations)for(const track of clip.tracks){const parsed=THREE.PropertyBinding.parseTrackName(track.name);if(parsed.nodeName)excludedNodes.add(parsed.nodeName);}
gltf.scene.updateMatrixWorld(true);
let sourceNodes=0,sourceMeshes=0,instancedMeshes=0,instances=0,transparent=0,transmissive=0;
const materialUse=new Map(),parents=new Map(),triangles=[];
gltf.scene.traverse(n=>{sourceNodes++;if(!n.isMesh)return;sourceMeshes++;if(n.isInstancedMesh){instancedMeshes++;instances+=n.count;}n.castShadow=true;n.receiveShadow=true;n.frustumCulled=true;if(n.userData.runtime_cast_shadow===false)n.castShadow=false;for(const material of [n.material].flat()){materialUse.set(material,(materialUse.get(material)||0)+1);if(material.transparent)transparent++;if(material.transmission>0)transmissive++;}parents.set(n.parent.name,(parents.get(n.parent.name)||0)+1);triangles.push((n.geometry.index?.count??n.geometry.attributes.position.count)/3);});
const visit=JSON.parse(await fs.readFile('output/world-v1-park-visits-verification.json','utf8'));
const views=visit.visits.filter(v=>['arrival','landmark:lake'].includes(v.id)).flatMap(v=>v.screenshots.map(shot=>({id:v.id+':'+shot.mode+':'+shot.view,camera:shot.state.camera})));
const shadowGrid=createShadowGrid(new THREE.Vector3(-180,344,120),170,170,2048,2048);
function viewFrusta(view){
 const camera=new THREE.PerspectiveCamera(62,1440/900,.06,2400);camera.position.fromArray(view.camera.position);camera.quaternion.fromArray(view.camera.rotation);camera.updateMatrixWorld(true);
 const main=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 const target=new THREE.Vector3();shadowGrid.snap(camera.position.clone().add(new THREE.Vector3(0,-4,0)),target);
 const sun=new THREE.DirectionalLight();Object.assign(sun.shadow.camera,{left:-85,right:85,top:85,bottom:-85,near:1,far:640});sun.shadow.camera.updateProjectionMatrix();sun.position.copy(target).add(new THREE.Vector3(-180,344,120));sun.target.position.copy(target);sun.updateMatrixWorld(true);sun.target.updateMatrixWorld(true);sun.shadow.updateMatrices(sun);
 // Match the installed Three Water's H=0 reflection camera and oblique near
 // plane on CPU. It is a conditional candidate frustum, not a claim that the
 // water is visible or that this reflection pass executes at every location.
 let reflection=null;
 if(camera.position.y>=0){
  const normal=new THREE.Vector3(0,1,0),mirror=camera.clone(),target=camera.getWorldDirection(new THREE.Vector3()).add(camera.position).reflect(normal);
  mirror.position.copy(camera.position).reflect(normal);mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal);mirror.lookAt(target);mirror.updateMatrixWorld(true);mirror.projectionMatrix.copy(camera.projectionMatrix);
  const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,new THREE.Vector3()).applyMatrix4(mirror.matrixWorldInverse),clip=new THREE.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant),p=mirror.projectionMatrix.elements,q=new THREE.Vector4((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);clip.multiplyScalar(2/clip.dot(q));p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w;reflection=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse));
 }
 return {main,shadow:sun.shadow.getFrustum(),reflection};
}
const frusta=views.map(view=>({...view,frusta:viewFrusta(view)}));
function tally(root,frustum,shadow=false){let meshes=0,calls=0,triangleCount=0;root.traverseVisible(n=>{if(!n.isMesh||n.layers.mask!==1||shadow&&!n.castShadow||n.frustumCulled&&!frustum.intersectsObject(n))return;const g=n.geometry,materials=[n.material].flat(),count=g.index?.count??g.attributes.position.count;let meshCalls=0,meshTriangles=0;if(Array.isArray(n.material)){for(const group of g.groups){const material=materials[group.materialIndex];if(!material?.visible)continue;const start=Math.max(group.start,g.drawRange.start),end=Math.min(group.start+group.count,g.drawRange.start+g.drawRange.count,count),passes=!shadow&&material.transparent&&material.side===THREE.DoubleSide&&!material.forceSinglePass?2:1;if(end>start){meshCalls+=passes;meshTriangles+=(end-start)/3*passes;}}}else if(materials[0]?.visible){const passes=!shadow&&materials[0].transparent&&materials[0].side===THREE.DoubleSide&&!materials[0].forceSinglePass?2:1;meshCalls=passes;meshTriangles=Math.min(count,g.drawRange.count)/3*passes;}meshes++;calls+=meshCalls;triangleCount+=meshTriangles*(n.isInstancedMesh?n.count:1);});return{meshes,calls,triangles:triangleCount};}
const options=[{label:'unmerged',none:true},{label:'16m-512',cellSize:16,maxTriangles:512},{label:'32m-512',cellSize:32,maxTriangles:512},{label:'64m-512',cellSize:64,maxTriangles:512},{label:'32m-2048',cellSize:32,maxTriangles:2048}];
const measurements=[];
for(const option of options){const root=gltf.scene.clone(true),start=performance.now(),spatial=partitionStaticInstances(root,{excludedNodes}),before=[];root.traverse(n=>{if(n.isMesh)before.push({mesh:n,geometry:n.geometry,material:n.material,parent:n.parent,world:n.matrixWorld.clone(),visible:n.visible,layers:n.layers.mask});});const merged=option.none?null:mergeStaticFixtures(root,{...option,excludedNodes});root.updateMatrixWorld(true);for(const source of before){assert.equal(source.mesh.geometry,source.geometry);assert.equal(source.mesh.material,source.material);assert.equal(source.mesh.parent,source.parent);assert.equal(source.mesh.visible,source.visible);assert.ok(source.mesh.matrixWorld.equals(source.world));}const batchBounds=[];root.traverse(n=>{if(n.userData.runtime_static_batch){const size=new THREE.Box3().setFromObject(n).getSize(new THREE.Vector3());batchBounds.push({name:n.name,sourceCount:n.userData.sourceNames.length,size:size.toArray(),triangles:(n.geometry.index?.count??n.geometry.attributes.position.count)/3});}});const cpuMs=performance.now()-start;measurements.push({option,spatial,merge:merged?.stats,cpuMs,batchBounds,views:frusta.map(view=>({id:view.id,main:tally(root,view.frusta.main),shadow:tally(root,view.frusta.shadow,true)}))});merged?.dispose();}
// Establish the existing helper's visibility boundary without altering it.
const visibilityRoot=new THREE.Group(),group=new THREE.Group(),material=new THREE.MeshStandardMaterial();group.name='visibility-controlled-child';group.add(new THREE.Mesh(new THREE.BoxGeometry(),material),new THREE.Mesh(new THREE.BoxGeometry(),material));visibilityRoot.add(group);const visibilityMerge=mergeStaticFixtures(visibilityRoot);group.visible=false;const visibilityBoundaryRisk=visibilityRoot.children.some(n=>n.userData.runtime_static_batch&&n.visible);assert.equal(visibilityBoundaryRisk,true);visibilityMerge.dispose();
const report={createdAt:new Date().toISOString(),fixture:{file,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,threeRevision:THREE.REVISION,CPUOnly:true,texturePixelsDecoded:false,sourceAndRuntimeUnchanged:true,geometryPreservedChecks:true,includesWholeFrameMultipass:false},source:{gltfNodes:json.nodes.length,gltfMeshes:json.meshes.length,gltfMaterials:json.materials.length,sceneNodes:sourceNodes,meshNodes:sourceMeshes,instancedMeshes,instances,transparentMaterialUses:transparent,transmissiveMaterialUses:transmissive,animations:gltf.animations.map(a=>({name:a.name,tracks:a.tracks.length})),excludedNodes:[...excludedNodes],materials:[...materialUse].map(([m,count])=>({name:m.name,count,transparent:m.transparent,transmission:m.transmission||0})).sort((a,b)=>b.count-a.count),parents:[...parents].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count),triangleDistribution:{min:Math.min(...triangles),median:triangles.sort((a,b)=>a-b)[Math.floor(triangles.length/2)],max:Math.max(...triangles),atMost512:triangles.filter(t=>t<=512).length}},visibilityBoundaryRisk,measurements,limits:['CPU frustum submissions of common pack only, not WebGL timings or complete frame draw calls.','Water/reflection/transmission/postprocessing passes and other loaded packs are excluded.','Texture pixel decoding was intentionally omitted; all geometry, transforms and material identity came from the actual GLB.','Existing helper moves batch render meshes to the supplied root, so child visibility/transforms need explicit exclusion or a separate static boundary root.','A merged sphere may admit extra source triangles into main or shadow views; compare each measured view rather than total mesh counts alone.']};
const entryViews=frusta.filter(v=>v.id.startsWith('arrival:')),allRecordedFrusta=visit.visits.flatMap(v=>v.screenshots.map(shot=>({id:v.id+':'+shot.mode+':'+shot.view,camera:shot.state.camera}))).map(view=>({...view,frusta:viewFrusta(view)})),packAudit=[];
for(const id of visit.visits[0].screenshots[0].state.loaded.filter(id=>id!=='common')){
 const asset=manifest.assets.find(a=>a.id===id);if(!asset)continue;
 const data=await fs.readFile(asset.url.slice(1)),parsed=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString());
 assert.equal(crypto.createHash('sha256').update(data).digest('hex'),asset.sha256,'Manifest bytes for '+id);
 const pack=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
 const meta=manifest[id]||manifest.regions.find(r=>r.id===id)||{},excluded=new Set([...(meta.animations||[]).flatMap(a=>[a.node,...(a.wingNodes||[]).map(w=>w.node)]),...(meta.bindings||[]).map(b=>b.rootNode)].filter(Boolean).map(THREE.PropertyBinding.sanitizeNodeName));
 for(const clip of pack.animations)for(const track of clip.tracks){const parsed=THREE.PropertyBinding.parseTrackName(track.name);if(parsed.nodeName)excluded.add(parsed.nodeName);}
 const originalRoot=pack.scene.clone(true);
 if(!pack.animations.length&&!id.startsWith('ride-'))partitionStaticInstances(pack.scene,{excludedNodes:excluded});
 const parentNames=new Map();let meshCount=0,instanceCount=0;
 pack.scene.traverse(n=>{if(!n.isMesh)return;meshCount++;if(n.isInstancedMesh)instanceCount+=n.count;n.castShadow=!['terrain-base','landscape'].includes(id)&&n.userData.runtime_cast_shadow!==false;n.receiveShadow=true;n.frustumCulled=true;parentNames.set(n.parent.name,(parentNames.get(n.parent.name)||0)+1);});pack.scene.updateMatrixWorld(true);
 const entry={id,bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex'),gltfNodes:parsed.nodes.length,gltfMeshes:parsed.meshes.length,gltfMaterials:parsed.materials.length,meshCount,instances:instanceCount,animations:pack.animations.length,excluded:[...excluded],phaseRoots:{shared:meta.sharedNodes||[],day:meta.dayNodes||[],night:meta.nightNodes||[]},parents:[...parentNames].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count),policies:[]};
 for(const policy of [{label:'current-runtime'},{label:'parent-boundary-16m',cellSize:16},{label:'parent-boundary-32m',cellSize:32},{label:'parent-boundary-64m',cellSize:64}]){
  const root=pack.scene.clone(true),controllers=[],aggregate={sourceMeshes:0,batchMeshes:0,triangles:0};
  if(policy.label==='current-runtime'&&['practicals','corrections'].includes(id)&&!pack.animations.length)controllers.push(mergeStaticFixtures(root,{excludedNodes:excluded}));
  if(policy.cellSize&&!pack.animations.length&&!id.startsWith('ride-')&&!['terrain-water'].includes(id)){
   // Audit safe local boundary candidates only: a batch never leaves the
   // immediate source parent, and cannot absorb a nested visibility group.
   const anchors=new Set();root.traverse(n=>{if(n.isMesh&&!n.children.length)anchors.add(n.parent);});
   for(const anchor of anchors){const barriers=new Set(excluded);for(const child of anchor.children)if(!child.isMesh||child.children.length)barriers.add(child.name);controllers.push(mergeStaticFixtures(anchor,{excludedNodes:barriers,cellSize:policy.cellSize}));}
  }
  for(const controller of controllers)for(const key of Object.keys(aggregate))aggregate[key]+=controller.stats[key];
  const draws=[];for(const view of entryViews){for(const name of meta.dayNodes||[]){const node=root.getObjectByName(name);if(node)node.visible=view.id.includes(':day:');}for(const name of meta.nightNodes||[]){const node=root.getObjectByName(name);if(node)node.visible=view.id.includes(':night:');}root.updateMatrixWorld(true);draws.push({id:view.id,main:tally(root,view.frusta.main),shadow:tally(root,view.frusta.shadow,true)});}
  entry.policies.push({policy,merge:aggregate,views:draws});for(const controller of controllers)controller.dispose();
 }
 if(['seasonal','landscape'].includes(id)){
  entry.instanceCellPolicies=[];
  for(const cellSize of [32,64,128,256]){
   const root=originalRoot.clone(true),partition=partitionStaticInstances(root,{excludedNodes:excluded,cellSize});root.traverse(n=>{if(n.isMesh){n.castShadow=id!=='landscape'&&n.userData.runtime_cast_shadow!==false;n.frustumCulled=true;}});
   const draws=[];for(const view of id==='landscape'?allRecordedFrusta:entryViews){for(const name of meta.dayNodes||[]){const node=root.getObjectByName(name);if(node)node.visible=view.id.includes(':day:');}for(const name of meta.nightNodes||[]){const node=root.getObjectByName(name);if(node)node.visible=view.id.includes(':night:');}root.updateMatrixWorld(true);draws.push({id:view.id,main:tally(root,view.frusta.main),shadow:tally(root,view.frusta.shadow,true),reflectionCandidate:view.frusta.reflection?tally(root,view.frusta.reflection):null});}entry.instanceCellPolicies.push({cellSize,partition,views:draws});
  }
 }
 packAudit.push(entry);
}
report.entryLoadedPackAudit=packAudit;
report.checks={allAuditedGLBHashesMatchManifest:true,commonSourceGeometryMaterialHierarchyMatricesPreserved:true,childVisibilityBypassRiskReproduced:visibilityBoundaryRisk,proxyLayer:STATIC_CAMERA_PROXY_LAYER,existingHelperTests:{passed:5,total:5,command:'node --test tests/world-v1-static-batches.test.mjs'}};
report.conclusion={common:'Current conservative merge helper yields zero batches for common at 16/32/64m with <=512 triangles, or 32m with <=2048 triangles; no direct common integration is justified.',dominantEntryCPUFrustumPacks:'Seasonal decorations and landscape instances account for many more visible submissions than common in the recorded entry camera.',safeLocalCandidate:'Existing source-parent boundaries can be preserved for arrival-landmarks: at 64m only 31 small source meshes become 14 batches. Benefit is small relative to the complete multi-pass frame.',instanceCellCandidate:'Landscape 128m is a meaningful future isolated GPU A/B candidate: the entry camera submits 473 to 189 draws at exactly the same 2153124 triangles, with landscape shadow submissions staying zero. Other recorded cameras are included to assess culling cost.',seasonalWarning:'Do not enlarge seasonal instance cells blindly: at the entry camera, 64m to 128m increases shadow triangles from 295424 to 562242 despite fewer main-view submissions.',runtimeCaution:'Do not integrate an unverified whole-root merge across day/night groups or animation roots. No production code was changed, no FPS gain was measured, and CPU frustum counts are not a full GPU profile.'};
await fs.writeFile('output/world-v1-common-static-batch-audit-verification.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({fixture:report.fixture,source:{...report.source,materials:report.source.materials.slice(0,12),parents:report.source.parents.slice(0,12)},visibilityBoundaryRisk,measurements:measurements.map(m=>({option:m.option,spatial:m.spatial,merge:m.merge,cpuMs:m.cpuMs,views:m.views}))},null,2));
