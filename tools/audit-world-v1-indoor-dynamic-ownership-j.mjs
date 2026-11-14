import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {partitionStaticInstances} from '../src/world-v1/spatial-instances.js';
import {mergeStaticFixtures} from '../src/world-v1/static-batches.js';
import {createAuthoredAtmosphere} from '../src/world-v1/atmosphere.js';
import {loadIndoorGamesGView} from '../src/world-v1/indoor-games-g-view.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const hash=b=>createHash('sha256').update(b).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(path.join(ROOT,file),'utf8').replace(/^\uFEFF/,''));
const models=new Map();
export const indoorAuditWorld=()=>read('assets/world-v1/world.json');
export async function cpuModel(file){
 if(!models.has(file))models.set(file,(async()=>{const bytes=fs.readFileSync(path.join(ROOT,file)),loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);loader.register(()=>({name:'CPU_ONLY_TEXTURE_STUB',loadTexture(){return Promise.resolve(new THREE.Texture());}}));return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');})());
 const model=await models.get(file);return{...model,scene:model.scene.clone(true)};
}
function nodeState(n){
 n.updateWorldMatrix(true,true);const box=new THREE.Box3().setFromObject(n,true),meshes=[];n.traverse(o=>{if(o.isMesh)meshes.push({name:o.name,layers:o.layers.mask,materials:[o.material].flat().map(m=>({name:m.name,emissive:m.emissive?.getHexString(),emissiveIntensity:m.emissiveIntensity}))});});
 return{name:n.name,position:n.position.toArray(),worldPosition:n.getWorldPosition(new THREE.Vector3()).toArray(),quaternion:n.quaternion.toArray(),visible:n.visible,bounds:{min:box.min.toArray(),max:box.max.toArray()},meshes};
}
export async function indoorDynamicFixture(room,world=indoorAuditWorld()){
 const assetId=room.interiorAssetId??world.indoorGamesG.assetIds[room.regionId],layout=world[assetId],asset=world.assets.find(a=>a.id===assetId),pack=await cpuModel(asset.url.slice(1)),scene=new THREE.Scene(),packs=new Map([[assetId,pack]]);
 pack.scene.name='authored:'+assetId;
 const excludedNodes=new Set((layout.animations??[]).flatMap(a=>[a.node,...(a.wingNodes??[]).map(w=>w.node)]).concat((layout.bindings??[]).map(b=>b.rootNode)).filter(Boolean).map(THREE.PropertyBinding.sanitizeNodeName));
 const visibilityRoots=new Set([...(layout.dayNodes??[]),...(layout.nightNodes??[])].map(THREE.PropertyBinding.sanitizeNodeName));
 const instances=partitionStaticInstances(pack.scene,{excludedNodes,visibilityRoots,cellSize:64,mergeAcrossSources:false});
 pack.scene.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true;n.frustumCulled=true;}});
 const batching=mergeStaticFixtures(pack.scene,{excludedNodes,visibilityRoots,maxTriangles:4096});
 // Legacy regional metadata lists bindings from other region exports too.
 // Use its actual present-node subset when exercising that legacy controller;
 // the six current walk-in layouts have no omitted registrations.
 const missing=(layout.animations??[]).filter(a=>!pack.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(a.node))),presentLayout={...layout,animations:(layout.animations??[]).filter(a=>!missing.includes(a))};
 const atmosphere=createAuthoredAtmosphere(pack.scene,presentLayout,{nightEmissionMultiplier:1});
 const regionalId=world.indoorGamesG.assetIds[room.regionId];if(regionalId!==assetId){const regional=world.assets.find(a=>a.id===regionalId);packs.set(regionalId,await cpuModel(regional.url.slice(1)));}
 const stage={scene,packs,load:async id=>{if(!packs.has(id))throw Error('Unexpected CPU fixture load '+id);return packs.get(id);}},definition={...world.indoorGamesG,rooms:[room]};let loadError;
 const view=await loadIndoorGamesGView({stage,world:{...world,indoorGamesG:definition},deferInitial:true,onError:error=>{loadError=error;}});if(!await view.ensureRegion(room.regionId))throw loadError??Error('CPU region load failed');
 const controls=new Map();for(const key of['RESULT','CARRY_TEMPLATE','ITEM_0','ITEM_1','ITEM_2','PRISM','NEEDLE','HAMMER']){const n=pack.scene.getObjectByName('G_ROOM_'+room.id+'_'+key);if(n)controls.set(key,n);}
 return{world,room,assetId,pack,view,atmosphere,controls,missingRegistrations:missing.length,prepare:{instances,batching:batching.stats},frame(time,g,player,dt=1/60){view.update(dt,time,{indoorGamesG:{games:[g]},player,remotePlayers:[]});scene.updateMatrixWorld(true);const before=Object.fromEntries([...controls].map(([key,n])=>[key,nodeState(n)]));atmosphere.update(time,1,new THREE.Vector3(...Object.values(player.position)));scene.updateMatrixWorld(true);const after=Object.fromEntries([...controls].map(([key,n])=>[key,nodeState(n)]));return{before,after};},dispose(){view.dispose();atmosphere.dispose();batching.dispose();}};
}
export function motionPreserved(before,after){return before.position.every((v,i)=>Math.abs(v-after.position[i])<1e-9)&&before.quaternion.every((v,i)=>Math.abs(v-after.quaternion[i])<1e-9)&&before.visible===after.visible;}
export function indoorSnapshot(room,time,extra={}){
 return{roomId:room.id,kind:room.kind,family:{book:'delivery',paper:'craft',costume:'craft',repair:'repair',herb:'care',shell:'memory',prism:'prism',alloy:'alloy'}[room.kind],phase:'craft',startedAt:time-2,completedAt:null,orientations:[0,0,0],orientation:0,heldProp:null,placedProp:null,...extra};
}
export function indoorPlayer(room,time){return{id:'cpu-owner',position:{...room.room},yaw:(room.yawNative??0)+.4,action:null,updatedAt:time};}

export function typedLayoutInventory(){
 const files=[];for(const base of['assets/production/world-v1','assets/world-v1']){const dirs=[base];while(dirs.length){const dir=dirs.pop();for(const item of fs.readdirSync(path.join(ROOT,dir),{withFileTypes:true})){const file=path.posix.join(dir,item.name);if(item.isDirectory())dirs.push(file);else if(item.name==='layout.json')files.push(file);}}}
 const layouts=[];for(const file of files){const layout=read(file),records=(Array.isArray(layout.animations)?layout.animations:[]).filter(a=>a&&typeof a==='object'&&a.type!==undefined);if(records.length)layouts.push({file,layout,records});}
 return{scanned:files.length,layouts};
}
export async function sampleTypedLayout(row){
 const pack=await cpuModel(row.layout.runtime),controller=createAuthoredAtmosphere(pack.scene,row.layout),samples=[];
 for(const time of[0,1.25,14.5,53.75]){controller.update(time,1);pack.scene.updateMatrixWorld(true);samples.push(row.records.map(a=>{const n=pack.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(a.node));return{node:a.node,type:a.type,position:n.position.toArray(),quaternion:n.quaternion.toArray(),visible:n.visible,wings:(a.wingNodes??[]).map(w=>pack.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(w.node)).quaternion.toArray())};}));}
 const result={file:row.file,runtime:row.layout.runtime,records:row.records.length,types:[...new Set(row.records.map(a=>a.type))],motionFingerprint:hash(JSON.stringify(samples)),changedNodes:row.records.filter((a,i)=>JSON.stringify(samples[0][i])!==JSON.stringify(samples.at(-1)[i])).length,animatedNodes:controller.stats().animatedNodes};controller.dispose();return result;
}

export async function auditIndoorDynamicOwnership({nativeRecord}={}){
 const world=indoorAuditWorld(),room=world.indoorGamesG.rooms.find(r=>r.id==='main-street-lanterns'),nativeFile='output/J-lanterns-native-game-01.txt',native=nativeRecord??JSON.parse(fs.readFileSync(path.join(ROOT,nativeFile),'utf8').split(/\r?\n/).find(s=>s.startsWith('{"roomId"'))),fixture=await indoorDynamicFixture(room,world),lanternSamples=[];
 for(const age of[0,.5,1.105,2.47,3.1]){const time=native.finished.g.launchAt+age,g={...native.finished.g,phase:age<1.1?'result':'complete'},p={id:native.finished.g.target.ownerId,position:native.finished.p,yaw:native.finished.yaw,action:null},state=fixture.frame(time,g,p);lanternSamples.push({age,time,preserved:motionPreserved(state.before.CARRY_TEMPLATE,state.after.CARRY_TEMPLATE),carryBeforeAtmosphere:state.before.CARRY_TEMPLATE,carryAfterAtmosphere:state.after.CARRY_TEMPLATE,resultAfterAtmosphere:state.after.RESULT});}
 const bounds=[];for(const [kind,file]of[['raw',world['shop-lanterns-h2'].runtime],['runtime',world.assets.find(a=>a.id==='shop-lanterns-h2').url.slice(1)]]){const pack=await cpuModel(file);for(const suffix of['RESULT','CARRY_TEMPLATE'])bounds.push({kind,file,suffix,...nodeState(pack.scene.getObjectByName('G_ROOM_'+room.id+'_'+suffix))});}
 const heldSamples=[];for(const id of['shop-books-h2','shop-apothecary-h2','shop-tailor-h2']){const room=world[id].room,f=await indoorDynamicFixture(room,world),time=1794677901,kind={book:'book',herb:'seedling',costume:'mask'}[room.kind],state=f.frame(time,indoorSnapshot(room,time,{phase:'carry',heldProp:{roomId:room.id,kind,index:0,pickedAt:time-1}}),indoorPlayer(room,time));heldSamples.push({assetId:id,kind,preserved:motionPreserved(state.before.CARRY_TEMPLATE,state.after.CARRY_TEMPLATE),before:state.before.CARRY_TEMPLATE,after:state.after.CARRY_TEMPLATE});f.dispose();}
 const repairRoom=world['shop-clockwork-h2'].room,repair=await indoorDynamicFixture(repairRoom,world),time=1794677901,repairState=repair.frame(time,indoorSnapshot(repairRoom,time,{phase:'repair',orientations:[2,1,2]}),indoorPlayer(repairRoom,time));
 const repairSample={assetId:repair.assetId,preserved:motionPreserved(repairState.before.ITEM_0,repairState.after.ITEM_0),before:repairState.before.ITEM_0,after:repairState.after.ITEM_0};repair.dispose();
 const prismRoom=world.indoorGamesG.rooms.find(r=>r.kind==='prism'),prism=await indoorDynamicFixture(prismRoom,world),prismState=prism.frame(time,indoorSnapshot(prismRoom,time,{phase:'rotate',orientation:3,wetUntil:time+2,frozenUntil:0}),indoorPlayer(prismRoom,time)),prismSample={roomId:prismRoom.id,assetId:prism.assetId,preserved:motionPreserved(prismState.before.PRISM,prismState.after.PRISM),before:prismState.before.PRISM,after:prismState.after.PRISM,missingRegistrations:prism.missingRegistrations};prism.dispose();
 const alloyRoom=world.indoorGamesG.rooms.find(r=>r.kind==='alloy'),alloy=await indoorDynamicFixture(alloyRoom,world),alloyPlayer=indoorPlayer(alloyRoom,time);alloyPlayer.action={kind:'contact',indoorGRoomId:alloyRoom.id,indoorOperation:'hammer',startAt:time-.37,effectAt:time-.05,endAt:time+.6};
 const alloyState=alloy.frame(time,indoorSnapshot(alloyRoom,time,{phase:'hammer',temperature:.72}),alloyPlayer),alloySamples=['NEEDLE','HAMMER'].map(key=>({key,roomId:alloyRoom.id,assetId:alloy.assetId,preserved:motionPreserved(alloyState.before[key],alloyState.after[key]),before:alloyState.before[key],after:alloyState.after[key]}));alloy.dispose();
 const inventory=typedLayoutInventory(),typed=[];for(const row of inventory.layouts)typed.push(await sampleTypedLayout(row));fixture.dispose();
 return{checkedAt:new Date().toISOString(),passed:lanternSamples.every(s=>s.preserved)&&heldSamples.every(s=>s.preserved)&&repairSample.preserved&&prismSample.preserved&&alloySamples.every(s=>s.preserved),scope:'CPU-only actual GLB decode, scene preparation passes, actual indoor controller then authored-atmosphere frame order. Textures use CPU stubs; no browser, camera control, renderer, GPU, service or product asset mutation.',nativeEvidence:{file:nativeRecord?null:nativeFile,launchAt:native.finished.g.launchAt,completedAt:native.finished.g.completedAt,screenshot:nativeRecord?null:'output/playwright/J-main-street-lanterns-game.png',screenshotWriteAfterLaunchSeconds:nativeRecord?null:fs.statSync(path.join(ROOT,'output/playwright/J-main-street-lanterns-game.png')).mtimeMs/1000-native.finished.g.launchAt,finishedPitch:native.finished.pitch,finishedPosition:native.finished.p,scope:nativeRecord?'A captured public snapshot fixture is supplied; the regression does not require local browser logs or screenshots.':'Native launch/completion timestamps are recorded. PNG modification time is a write-time upper bound, not a precise displayed-frame timestamp.'},prepare:fixture.prepare,rawAndRuntimeBounds:bounds,lanternSamples,heldSamples,repairSample,prismSample,alloySamples,typedLayoutInventory:{scanned:inventory.scanned,layouts:typed}};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){const output=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??'output/J-indoor-dynamic-ownership-audit.json',r=await auditIndoorDynamicOwnership();fs.writeFileSync(path.join(ROOT,output),JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify({passed:r.passed,lantern:r.lanternSamples.map(s=>({age:s.age,beforeY:s.carryBeforeAtmosphere.worldPosition[1],afterY:s.carryAfterAtmosphere.worldPosition[1],preserved:s.preserved})),held:r.heldSamples.map(s=>({asset:s.assetId,preserved:s.preserved})),repair:r.repairSample.preserved,prism:r.prismSample.preserved,typedLayouts:r.typedLayoutInventory.layouts.length,output}));process.exitCode=r.passed?0:1;}
