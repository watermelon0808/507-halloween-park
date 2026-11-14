import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as THREE from 'three';
import {cpuModel,indoorAuditWorld} from './audit-world-v1-indoor-dynamic-ownership-j.mjs';
import {shareWorldMaterial} from '../src/world-v1/material-cache.js';
import {calibrateAuthoredDiffuser} from '../src/world-v1/authored-lighting.js';
import {tuneNightMaterial} from '../src/world-v1/night-lighting.js';
import {calibratedEmission} from '../src/world-v1/render-stability.js';
import {loadIndoorGamesGView} from '../src/world-v1/indoor-games-g-view.js';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const PAPER='H2_BOOKS_parchment_lamp';
const channels=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap'];
export async function freshMaterialPack(file){
 const p=await cpuModel(file),owned=new Map();p.scene.traverse(n=>{if(!n.isMesh)return;const values=[n.material].flat().map(m=>{if(!owned.has(m))owned.set(m,m.clone());return owned.get(m);});n.material=Array.isArray(n.material)?values:values[0];});return p;
}
export function materialAt(pack,roomId,suffix,name){
 const node=pack.scene.getObjectByName('G_ROOM_'+roomId+'_'+suffix),materials=[];node?.traverse(n=>{if(n.isMesh)for(const m of[n.material].flat())if(m.name===name)materials.push(m);});return{node,materials,material:materials[0]};
}
export function prepareMaterialContract(pack,id,world,cache,emissives,ordinary){
 pack.scene.traverse(n=>{if(!n.isMesh)return;const mats=[n.material].flat().map(m=>shareWorldMaterial(cache,m,id,{maxAnisotropy:8,lightingCalibration:world[id]?.lightingCalibration}));n.material=Array.isArray(n.material)?mats:mats[0];
  for(const m of mats){if(m.emissive?.getHex()&&!emissives.has(m))emissives.set(m,m.emissiveIntensity||1);const tuned=tuneNightMaterial(m);if(tuned){emissives.set(m,tuned.baseEmission);if(tuned.ordinaryLamp)ordinary.add(m);}const explicit=calibrateAuthoredDiffuser(m,world[id]?.lightingCalibration);if(explicit){emissives.set(m,explicit.baseEmission);ordinary.add(m);}}
 });
}
export async function materialContractOrder(ids,world=indoorAuditWorld()){
 const cache=new Map(),emissives=new Map(),ordinary=new Set(),packs=new Map();
 for(const id of ids){const asset=world.assets.find(a=>a.id===id),p=await freshMaterialPack(asset.url.slice(1));prepareMaterialContract(p,id,world,cache,emissives,ordinary);packs.set(id,p);}
 const source=new Map(ids.map(id=>[id,materialAt(packs.get(id),world[id].room.id,'STATIC',PAPER).material]));
 const contracts=[];for(const id of ids)for(const[name,declaredBase]of Object.entries(world[id].lightingCalibration.diffusers)){let material;packs.get(id).scene.traverse(n=>{if(n.isMesh)for(const m of[n.material].flat())if(m.name===name)material=m;});if(!material)throw Error('Missing actual calibrated material '+id+' '+name);contracts.push({id,name,declaredBase,material});}
 for(const[m,base]of emissives)m.emissiveIntensity=calibratedEmission(base,0,ordinary.has(m));for(const row of contracts)row.actualDayIntensity=row.material.emissiveIntensity;
 for(const[m,base]of emissives)m.emissiveIntensity=calibratedEmission(base,1,ordinary.has(m));
 return{ids,cache,emissives,ordinary,packs,source,contracts:contracts.map(({material,...row})=>({...row,actualNightIntensity:material.emissiveIntensity})),rows:ids.map(id=>{const m=source.get(id);return{id,declaredBase:world[id].lightingCalibration.diffusers[PAPER],actualNightIntensity:m.emissiveIntensity,textureChannels:channels.filter(c=>m[c]),sameAsBook:m===source.get('shop-books-h2')};})};
}
export async function dynamicSlotProbe(world=indoorAuditWorld()){
 // This retained paper room exercises the same real shared glow material
 // after K moves house3 into its independently authored asset.
 const roomA=world.indoorGamesG.rooms.find(r=>r.id==='service-anime-barrier-market'),roomB=world.indoorGamesG.rooms.find(r=>r.id==='anime-street-house-6'),assetId=world.indoorGamesG.assetIds.anime,asset=world.assets.find(a=>a.id===assetId),pack=await freshMaterialPack(asset.url.slice(1)),scene=new THREE.Scene(),packs=new Map([[assetId,pack]]);let error;
 const original=materialAt(pack,roomA.id,'CARRY_TEMPLATE','INTERIOR_TEA_GLOW'),source=original.material,sourceBefore=source.emissiveIntensity;let sourceDisposals=0;source.addEventListener('dispose',()=>sourceDisposals++);
 // Two CPU fixture uses of the same actual authored mesh exercise same-slot
 // sharing without changing an asset or fabricating another material.
 original.node.add(original.node.children.find(n=>n.isMesh&&[n.material].flat().includes(source)).clone());
 const view=await loadIndoorGamesGView({stage:{scene,packs,load:async id=>{if(id!==assetId)throw Error('Unexpected fixture load '+id);return pack;}},world:{...world,indoorGamesG:{...world.indoorGamesG,rooms:[roomA,roomB]}},deferInitial:true,onError:e=>{error=e;}});if(!await view.ensureRegion('anime'))throw error;
 const name='INTERIOR_TEA_GLOW',carry=materialAt(pack,roomA.id,'CARRY_TEMPLATE',name),guidance=materialAt(pack,roomA.id,'GUIDANCE',name),other=materialAt(pack,roomB.id,'GUIDANCE',name),staticSource=materialAt(pack,roomA.id,'STATIC',name),before=carry.material.emissiveIntensity,staticBefore=staticSource.material?.emissiveIntensity;
 const player={id:'cpu-owner',position:roomA.room,yaw:0},g={roomId:roomA.id,kind:'paper',family:'craft',phase:'craft',startedAt:0,heldProp:{roomId:roomA.id,kind:'lantern',index:0,pickedAt:0},guidance:null,orientations:[0,0,0],orientation:0},samples=[];
 for(const time of[1,2,3]){view.update(1/60,time,{player,indoorGamesG:{games:[g]}});samples.push({time,carryIntensity:carry.material.emissiveIntensity,guidanceIntensity:guidance.material.emissiveIntensity,guidanceVisible:guidance.node.visible,otherRoomIntensity:other.material.emissiveIntensity,sourceIntensity:source.emissiveIntensity,staticIntensity:staticSource.material?.emissiveIntensity});}
 const clones=new Set([carry.material,guidance.material,other.material]),disposals=new Map([...clones].map(m=>[m,0]));for(const m of clones)m.addEventListener('dispose',()=>disposals.set(m,disposals.get(m)+1));
 const result={roomId:roomA.id,otherRoomId:roomB.id,assetId,materialName:name,before,sourceBefore,staticBefore,sameCarryAndGuidance:carry.material===guidance.material,sameCarryAcrossRooms:carry.material===other.material,sameMaterialWithinCarry:carry.materials.every(m=>m===carry.material),carryReferences:carry.materials.length,sameCarryAndSource:carry.material===source,sameCarryAndStatic:carry.material===staticSource.material,samples};view.dispose();result.slotClonesDisposedExactlyOnce=[...disposals.values()].every(n=>n===1);result.authoredSourceDisposed=sourceDisposals!==0;return result;
}
export async function memorySlotProbe(world=indoorAuditWorld()){
 const room=world.indoorGamesG.rooms.find(r=>r.id==='ocean-crown-hall'),assetId=world.indoorGamesG.assetIds[room.regionId],asset=world.assets.find(a=>a.id===assetId),pack=await freshMaterialPack(asset.url.slice(1)),stage={scene:new THREE.Scene(),packs:new Map([[assetId,pack]]),load:async()=>pack};let error;
 const view=await loadIndoorGamesGView({stage,world:{...world,indoorGamesG:{...world.indoorGamesG,rooms:[room]}},deferInitial:true,onError:e=>{error=e;}});if(!await view.ensureRegion(room.regionId))throw error;
 const items=[0,1,2].map(i=>materialAt(pack,room.id,'ITEM_'+i,'INTERIOR_PEARL_GLOW').material),samples=[];
 for(const [time,index]of[[1,0],[2,2]]){view.update(1/60,time,{player:{id:'cpu-owner',position:room.room,yaw:0},indoorGamesG:{games:[{roomId:room.id,kind:'shell',family:'memory',phase:'listen',startedAt:0,sequence:[index],playbackIndex:0,heldProp:null,orientations:[],orientation:0}]}});samples.push({time,selected:index,intensities:items.map(m=>m.emissiveIntensity)});}
 const result={roomId:room.id,assetId,independentItemMaterials:new Set(items).size===3,samples};view.dispose();return result;
}
export async function auditMaterialContracts(){
 const ids=['shop-lanterns-h2','shop-apothecary-h2','shop-clockwork-h2','shop-curios-h2','shop-tailor-h2','shop-books-h2'],orders=[];
 for(const order of[ids,ids.toReversed()]){const r=await materialContractOrder(order);orders.push({ids:order,rows:r.rows,contracts:r.contracts,newShopMaterialShared:r.source.get('shop-lanterns-h2')===r.source.get('shop-apothecary-h2'),bookAndNewShopSeparated:r.source.get('shop-lanterns-h2')!==r.source.get('shop-books-h2')});}
 const slots=await dynamicSlotProbe(),memory=await memorySlotProbe(),passed=orders.every(o=>o.rows.every(r=>Math.abs(r.actualNightIntensity-calibratedEmission(r.declaredBase,1,true))<1e-12)&&o.newShopMaterialShared&&o.bookAndNewShopSeparated)&&!slots.sameCarryAndGuidance&&!slots.sameCarryAcrossRooms&&slots.sameMaterialWithinCarry&&slots.samples.every(s=>s.carryIntensity===slots.before)&&memory.independentItemMaterials;
 return{checkedAt:new Date().toISOString(),passed,scope:'CPU-only actual selected GLBs, actual material cache/calibration/night-update functions and actual indoor controller. Image decoding is stubbed; the H2 paper and legacy tea glow materials under test have no texture channels, so texture UUID stubs do not affect their actual cache keys. No renderer, browser, service, world or authored asset modification.',orders,slots,memory};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){const output=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??'output/J-material-contracts-audit.json',r=await auditMaterialContracts();fs.writeFileSync(path.join(ROOT,output),JSON.stringify(r,null,2)+'\n');console.log(JSON.stringify(r));process.exitCode=r.passed?0:1;}
