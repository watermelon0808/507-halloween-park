import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

// CPU diagnostic only. Decode image dimensions, never pixels/GPU resources.
export async function loadCameraDiagnosticScene({frozenRoot,capture,snapshot=capture.nearModel,nightBlend=0}){
 const root=path.resolve(frozenRoot),nativeFetch=globalThis.fetch;
 globalThis.self=globalThis;globalThis.ProgressEvent=class{constructor(type,values){this.type=type;Object.assign(this,values);}};
 globalThis.fetch=async input=>{const url=typeof input==='string'?input:input.url;if(url.startsWith('blob:'))return nativeFetch(input);const file=fileURLToPath(url);assert.ok(path.resolve(file).startsWith(root+path.sep));const bytes=await fs.readFile(file);return new Response(bytes,{headers:{'Content-Length':String(bytes.length)}});};
 globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());let width,height;if(b[0]===137){width=b.readUInt32BE(16);height=b.readUInt32BE(20);}else if(b.readUInt16BE(0)===0xffd8)for(let at=2;at<b.length;){if(b[at++]!==255)continue;const m=b[at++];if(m===0xd8||m===0xd9)continue;const n=b.readUInt16BE(at);if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)){height=b.readUInt16BE(at+3);width=b.readUInt16BE(at+5);break;}at+=n;}assert.ok(width&&height);return{width,height,close(){}};};
 const load=name=>import(pathToFileURL(path.join(root,'src/world-v1',name)).href);
 const [{partitionStaticInstances},{createAuthoredAtmosphere},sky,{freezeAuthoredMatrices},camera,{releasePreparedModelParser}]=await Promise.all(['spatial-instances.js','atmosphere.js','sky-world-view-h.js','authored-transforms.js','camera-raycast.js','model-lifetime.js'].map(load));
 const world=JSON.parse(await fs.readFile(path.join(root,'assets/world-v1/world.json'),'utf8')),scene=new THREE.Scene(),packs=new Map(),occluders=[],modeOccluders={day:[],night:[]},assetOf=new WeakMap(),controllers=[],sourceAssets=[],templateSourceAssets=[],skipped=[],loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),acceleration=camera.createCameraRaycastAcceleration({yieldTask:async()=>{}}),indoorTemplates=new Set(Object.values(world.indoorGamesG?.assetIds||world.indoorGamesG?.art?.assetIds||{}));
 function modeOf(mesh,layout){let mode='shared';for(let n=mesh;n;n=n.parent){if(n.userData.runtime_camera_occluder===false||n.userData.w1_occluder===false)return null;if(layout?.dayNodes?.includes(n.name))mode='day';if(layout?.nightNodes?.includes(n.name))mode='night';}return mode;}
 const at=performance.now();
 for(const id of snapshot.loaded){
  const template=world.templateAssetIds?.includes(id);
  if(id.startsWith('npc-')||id.startsWith('parade-cast-')||['spirits','ambient-spirits-f','element-projectiles','terrain-water','landscape','forest-adventure','adventure-academy','quidditch-f'].includes(id)||template&&!indoorTemplates.has(id)){skipped.push(id);continue;}
  const info=world.assets.find(a=>a.id===id);assert.ok(info,id);const bytes=await fs.readFile(path.join(root,info.url.slice(1)));assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256);
  const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),pathToFileURL(path.join(root,path.dirname(info.url.slice(1)))+path.sep).href);sky.removeLegacySkyVisualsH(gltf,id,world.skyWorld,{sanitize:THREE.PropertyBinding.sanitizeNodeName});
  if(template){gltf.scene.visible=false;packs.set(id,gltf);templateSourceAssets.push(info);releasePreparedModelParser(gltf);continue;}
  sourceAssets.push(info);
  gltf.scene.name='authored:'+id;gltf.scene.traverse(n=>{if(!n.userData.role&&typeof n.userData.w1_role==='string')n.userData.role=n.userData.w1_role;});gltf.scene.updateMatrixWorld(true);
  const excludedNodes=new Set([...(world[id]?.bindings||[]).map(b=>b.rootNode),...(world[id]?.animations||[]).flatMap(a=>[a.node,...(a.wingNodes||[]).map(w=>w.node)])].filter(Boolean).map(THREE.PropertyBinding.sanitizeNodeName));gltf.scene.traverse(n=>{if(n.userData.lifeBellPivot||n.userData.lifeContactPivot)excludedNodes.add(n.name);});
  if(!gltf.animations.length&&!id.startsWith('ride-'))partitionStaticInstances(gltf.scene,{excludedNodes,visibilityRoots:new Set([...(world[id]?.dayNodes||[]),...(world[id]?.nightNodes||[])].map(THREE.PropertyBinding.sanitizeNodeName)),cellSize:64,mergeAcrossSources:false});
  const own=[];gltf.scene.traverse(n=>{if(!n.isMesh)return;assetOf.set(n,id);if(!n.geometry.boundingSphere)n.geometry.computeBoundingSphere();if(!n.geometry.boundingBox)n.geometry.computeBoundingBox();const mode=modeOf(n,world[id]||world.seasonal);if(n.userData.role!=='dome-shell'&&mode&&![n.material].flat().some(m=>m.transmission>.3||m.transparent)){own.push(n);if(mode==='shared')occluders.push(n);else modeOccluders[mode].push(n);}});
  scene.add(gltf.scene);packs.set(id,gltf);
  if(world[id]&&(['festival','icons','seasonal'].includes(id)||world.park?.components?.includes(id)||world.life?.components?.includes(id)||world.streets?.components?.includes(id)||world.skyWorld?.bootstrapAssets?.includes(id)||world.skyWorld?.nearAssets?.includes(id)))controllers.push(createAuthoredAtmosphere(gltf.scene,world[id],{hiddenAnimationTypes:world.spirits?['ghost']:[]}));
  if(!gltf.animations.length&&id!==world.indoorGames?.assetId&&id!=='indoor-games-f')freezeAuthoredMatrices(gltf.scene,{excludedNodes});
  const targets=camera.CAMERA_RAYCAST_TARGETS[id];if(targets)await acceleration.prepare(own.filter(n=>targets.includes(n.name)),{assetId:id});releasePreparedModelParser(gltf);
 }
 for(const id of ['practicals','corrections'])for(const b of world[id]?.bindings||[]){const parent=packs.get('ride-'+b.ride)?.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(b.node)),node=packs.get(id)?.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(b.rootNode));if(parent&&node){parent.add(node);node.matrix.fromArray(b.localMatrixGameColumnMajor);node.matrix.decompose(node.position,node.quaternion,node.scale);node.matrixWorldAutoUpdate=true;node.matrixAutoUpdate=true;}}
 const candidates=occluders.concat(modeOccluders[nightBlend>=.5?'night':'day']);
 const {loadIndoorGamesGView}=await load('indoor-games-g-view.js');let indoorView=null;
 async function resetIndoor(){
  indoorView?.dispose();const priorRoot=indoorView?.root;
  indoorView=await loadIndoorGamesGView({stage:{scene,packs,load:async id=>{assert.ok(packs.has(id),'Diagnostic cannot load an asset absent from native snapshot: '+id);return packs.get(id);}},world,deferInitial:true});
  const regional=world.indoorGamesG?.assetIds||world.indoorGamesG?.art?.assetIds||{};
  for(const[region,id]of Object.entries(regional))if(packs.has(id))await indoorView?.ensureRegion(region);
  priorRoot?.removeFromParent();
 }
 await resetIndoor();
 function updateIndoorPose(dt,time,position){indoorView?.update(dt,time,{player:{id:'cpu-diagnostic',position},indoorGamesG:{games:[]},remotePlayers:[]});}
 function updatePose(time,cameraPosition,blend=nightBlend){
  for(const d of world.distantLandmarks||[]){const far=packs.get(d.assetId);if(far){if(d.parts?.length){let any=false;for(const p of d.parts){const n=far.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(p.node));if(n){n.visible=!packs.has(p.nearAssetId);any||=n.visible;}}far.scene.visible=any;}else far.scene.visible=!packs.has(d.nearAssetId);}}
  sky.updateSkyVisibilityH(packs,world.skyWorld,cameraPosition);for(const c of controllers)c.update(time,blend,cameraPosition);scene.updateMatrixWorld(true);
 }
 updatePose(snapshot.camera.time,new THREE.Vector3(...snapshot.camera.position));updateIndoorPose(0,snapshot.camera.time,snapshot.p);
 return{world,scene,packs,occluders,modeOccluders,candidates,assetOf,sourceAssets,templateSourceAssets,skipped,acceleration,updatePose,updateIndoorPose,resetIndoor,parseMs:performance.now()-at,limitations:['No GPU/material pixels. Source camera triangles retained; static draw batches omitted because picking proxies are geometrically unchanged.','Ride clip and live interactive door phases are not recorded by this native capture; their exported pose is retained. Inspect ray relevance before interpreting their timings.','Real G controller registers only already-loaded regional packs and evaluates idle/no-owned-game visibility. Native raw does not carry full private indoor snapshots.','Night blend is not per-frame recorded; this capture is reconstructed as settled day.'],dispose(){indoorView?.dispose();acceleration.dispose();for(const c of controllers)c.dispose();globalThis.fetch=nativeFetch;}};
}
