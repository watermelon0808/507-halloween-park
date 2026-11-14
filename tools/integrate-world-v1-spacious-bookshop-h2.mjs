import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const folder='assets/production/world-v1/shops-h2/books-04';
const read=p=>JSON.parse(fs.readFileSync(path.join(ROOT,p),'utf8'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const worldFile=path.join(ROOT,'assets/world-v1/world.json'),before=fs.readFileSync(worldFile),world=JSON.parse(before);
const patch=read(folder+'/migration-patch.json');
assert.equal(digest(before),patch.baseWorldSha256,'Apply only to the audited H1 source; do not overwrite newer world edits');
const conservation=read('assets/production/world-v1/shops-h2/books-02/legacy-conservation.json');
assert.equal(conservation.passed,true,'Old surrounding geometry must be preserved');
assert.equal(patch.legacyAssetReplacements.length,2);
const roomId=patch.roomReplacement.id,removedIds=new Set(patch.removeColliderIds),removedSurfaces=new Set(patch.removeWalkSurfaceRecords.map(r=>canonical(r.surface)));
const seenIds=new Set(),pruned=[];
function prune(obj,at=''){
 if(!obj||typeof obj!=='object')return;
 for(const [key,value] of Object.entries(obj)){
  if(!Array.isArray(value)){prune(value,at+'/'+key);continue;}
  if(['colliders','dayColliders','nightColliders'].includes(key)){
   obj[key]=value.filter(c=>{if(!removedIds.has(c.id))return true;seenIds.add(c.id);return false;});
  }else if(['walkSurfaces','dayWalkSurfaces','nightWalkSurfaces'].includes(key))obj[key]=value.filter(s=>!removedSurfaces.has(canonical(s)));
  else for(let i=0;i<value.length;i++)prune(value[i],at+'/'+key+'/'+i);
  if(obj[key].length!==value.length)pruned.push({path:at+'/'+key,removed:value.length-obj[key].length});
 }
}
prune(world);assert.equal(seenIds.size,removedIds.size,'Every obsolete collision ID must be accounted for');
const assetUpdates=[];
function asset(id,layout){
 const file=path.join(ROOT,layout.runtime),bytes=fs.readFileSync(file);assert.equal(digest(bytes),layout.runtimeSha256,id+' runtime hash');
 assert.equal(digest(fs.readFileSync(path.join(ROOT,layout.source))),layout.sourceSha256,id+' source hash');
 const old=world.assets.find(a=>a.id===id),entry={...old,id,url:'/'+layout.runtime,kind:old?.kind??'authored-walk-in-shop',bytes:bytes.length,sha256:layout.runtimeSha256};
 delete entry.deliverySource;delete entry.deliveryTransform;
 if(old)Object.assign(old,entry);else world.assets.push(entry);
 assetUpdates.push({id,url:entry.url,bytes:entry.bytes,sha256:entry.sha256});return entry;
}
for(const replacement of patch.legacyAssetReplacements){
 assert.match(replacement.runtime,/-preserved-without-books\.glb$/,'Use the byte-preserving derivative, not the provisional re-export');
 world[replacement.assetId]=replacement.layout;asset(replacement.assetId,replacement.layout);
 if(replacement.assetId==='common-interiors-g'){
  asset('common',replacement.layout);const r=world.regions.find(r=>r.id==='common');
  for(const key of ['source','sourceSha256','runtime','runtimeSha256','colliders','walkSurfaces'])r[key]=structuredClone(replacement.layout[key]);
  r.layoutSource=replacement.runtime.replace(/[^/]+$/,'layout.json');
  const p=world.indoorGamesG.patches.find(p=>p.newAssetId===replacement.assetId);Object.assign(p,{sourceSha256:replacement.layout.sourceSha256,runtimeSha256:replacement.layout.runtimeSha256});
 }
}
const layout=structuredClone(patch.newAsset),room={...patch.roomReplacement,available:true,interiorAssetId:layout.id,userApproved:false};
assert.equal(layout.room.id,roomId);assert.equal(room.width,14);assert.equal(room.depth,13);
layout.room=room;layout.rooms=[room];layout.runtimeIntegrated=true;layout.userApproved=false;layout.status='integrated-under-review; native entrance/stairs/game loop acceptance pending';
world[layout.id]=layout;asset(layout.id,layout);
world.park.components=[...new Set([...world.park.components,layout.id])];
world.indoorGamesG.rooms=world.indoorGamesG.rooms.map(r=>r.id===roomId?room:r);
world.indoorGamesG.art.rooms=world.indoorGamesG.art.rooms.map(r=>r.id===roomId?room:r);
world.indoorGamesG.art.additionalRoomAssets={...world.indoorGamesG.art.additionalRoomAssets,[roomId]:layout.id};
world.indoorResidents=world.indoorResidents.map(r=>r.roomId===roomId?patch.residentReplacement:r);
const destination=world.indoorDestinations.find(d=>d.id==='room-g:'+roomId);assert.ok(destination);
Object.assign(destination,{name:room.name,assetId:layout.id,position:[room.entry.x,room.entry.y,room.entry.z],yaw:Math.atan2(room.entry.x-room.console.x,room.entry.z-room.console.z),brief:'宽敞双层故事书馆：按线索取书、搬运归档、压印；步行楼梯通往阅读室'});
world.build='20261114I';
world.localAcceptanceI={formalRelease:false,roomId,source:layout.source,patch:folder+'/migration-patch.json',legacyConservation:'assets/production/world-v1/shops-h2/books-02/legacy-conservation.json',nativeWalkPending:true,userApproved:false};
const output=Buffer.from(JSON.stringify(world,null,2)+'\n');
const report={checkedAt:new Date().toISOString(),applied:process.argv.includes('--apply'),formalRelease:false,beforeSha256:digest(before),afterSha256:digest(output),pruned,assetUpdates,room:{id:room.id,width:room.width,depth:room.depth,levels:room.levels,interiorAssetId:room.interiorAssetId},scope:'Only this room and its proven legacy source subsets are migrated. H1 freeze, other buildings and source masters remain preserved; browser acceptance is separate.'};
if(report.applied){assert.equal(digest(fs.readFileSync(worldFile)),digest(before),'Concurrent world edit');fs.writeFileSync(worldFile,output);}
fs.writeFileSync(path.join(ROOT,'output/I-bookshop-migration-verification.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({applied:report.applied,assets:assetUpdates.map(a=>({id:a.id,bytes:a.bytes})),pruned:pruned.map(p=>({path:p.path,removed:p.removed})),worldSha256:report.afterSha256}));
