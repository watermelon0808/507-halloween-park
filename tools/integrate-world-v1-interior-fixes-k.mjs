// Prepare and verify a private K world clone. Deliberately no live apply mode.
import fs from'node:fs';import path from'node:path';import assert from'node:assert/strict';import{createHash}from'node:crypto';import{spawnSync}from'node:child_process';
process.chdir(path.resolve(import.meta.dirname,'..'));
assert.ok(process.argv.slice(2).every(a=>a==='--check'),'Only --check is supported; root owns live integration.');
const base='assets/production/world-v1/interior-fixes-k',skyFolder=base+'/sky-wind-tea-01',animeFolder=base+'/anime-house3-01',read=p=>JSON.parse(fs.readFileSync(p)),sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex'),hash=v=>createHash('sha256').update(JSON.stringify(v)??'undefined').digest('hex');
const sourceWorld='assets/world-v1/world.json',worldHash=sha(sourceWorld),before=read(sourceWorld),world=structuredClone(before),sky=read(skyFolder+'/migration-patch.json'),anime=read(animeFolder+'/migration-patch.json'),journal=[],files=new Map();
const get=(obj,parts)=>parts.reduce((v,k)=>v?.[k],obj),set=(parts,value,reason)=>{const parent=get(world,parts.slice(0,-1)),key=parts.at(-1);assert.ok(parent);journal.push({path:parts,beforeSha256:hash(parent[key]),afterSha256:hash(value),reason});parent[key]=structuredClone(value);};
const file=(p,expected)=>{const h=sha(p);assert.equal(h,expected,p+' provenance');files.set(p,h);return fs.statSync(p).size;};
for(const p of[skyFolder+'/migration-patch.json',animeFolder+'/migration-patch.json'])file(p,sha(p));
assert.equal(before.build,'20261115J');assert.ok(!before.localAcceptanceK);
// Scope-specific exact before records allow unrelated J acceptance metadata.
for(const r of sky.exactRecordReplacements){assert.deepEqual(get(before,r.path),r.before);set(r.path,r.after,'Exact sky source/runtime/data migration');}
assert.deepEqual(before['life-sky'].walkSurfaces,sky.appendActualSurfaces.before);assert.deepEqual(sky.appendActualSurfaces.after,[...sky.appendActualSurfaces.before,...sky.appendActualSurfaces.added]);set(['life-sky','walkSurfaces'],sky.appendActualSurfaces.after,'Register only visible raw GLB paving triangles');
file(sky.source,sky.sourceSha256);file(sky.terrainDataReplacement.livePath,sky.terrainDataReplacement.beforeSha256);file(sky.terrainDataReplacement.candidate,sky.terrainDataReplacement.candidateSha256);
const skyLayout=read(skyFolder+'/layout.json');file(skyLayout.runtime,skyLayout.runtimeSha256);
const oldRoom=before.indoorGamesG.rooms.find(r=>r.id===anime.roomReplacement.id),oldArtRoom=before.indoorGamesG.art.rooms.find(r=>r.id===anime.roomReplacement.id);assert.deepEqual(oldRoom,anime.roomBeforeRecord);assert.deepEqual(oldArtRoom,anime.artRoomBeforeRecord);
assert.deepEqual(before[anime.legacyAssetReplacement.assetId],anime.legacyAssetReplacement.before);
for(const entry of anime.sourcePreconditions)file(entry.path,entry.sha256);
for(const layout of[anime.newAsset,anime.legacyAssetReplacement.layout]){file(layout.source,layout.sourceSha256);file(layout.runtime,layout.runtimeSha256);assert.equal(fs.readFileSync(layout.source).subarray(0,4).toString('hex'),'28b52ffd','Actual compressed Blender source');}
const removed=[];
for(const[field,records]of[['colliders',anime.removeColliderRecords],['walkSurfaces',anime.removeWalkSurfaceRecords]]){
 const assetIds=[...new Set(records.map(r=>r.sourceAsset))];
 for(const assetId of assetIds){const selected=records.filter(r=>r.sourceAsset===assetId),array=world[assetId][field],removeIndices=new Set();for(const r of selected){const matches=array.map((v,i)=>({v,i})).filter(({v})=>hash(v)===hash(r.record));assert.equal(matches.length,1,'Unique full physics record '+assetId+'/'+field+'/'+r.record.id);assert.deepEqual(matches[0].v,r.record);assert.ok(!removeIndices.has(matches[0].i));removeIndices.add(matches[0].i);}const kept=array.filter((r,i)=>!removeIndices.has(i));set([assetId,field],kept,'Remove exact original house3 physics records; shared IDs preserved');removed.push({assetId,field,count:removeIndices.size,sharedIdRecordsPreserved:kept.filter(r=>selected.some(s=>s.record.id===r.id)).length});}
}
const replacement=structuredClone(anime.roomReplacement),newLayout={...structuredClone(anime.newAsset),room:replacement,rooms:[replacement],runtimeIntegrated:true,status:'independent K candidate; native acceptance pending'};
assert.equal(replacement.interiorAssetId,newLayout.id);assert.ok(!world[newLayout.id]);set([newLayout.id],newLayout,'Register actual new house3 interior');set([anime.legacyAssetReplacement.assetId],anime.legacyAssetReplacement.layout,'Conserved old regional pack without exactly this room');
for(const parts of[['indoorGamesG','rooms'],['indoorGamesG','art','rooms']])set(parts,get(world,parts).map(r=>r.id===replacement.id?replacement:r),'Replace only the prechecked house3 room');
set(['indoorGamesG','art','additionalRoomAssets'],{...world.indoorGamesG.art.additionalRoomAssets,[replacement.id]:newLayout.id},'Use explicit room interior asset');
assert.ok(!before.park.components.includes(newLayout.id));set(['park','components'],[...world.park.components,newLayout.id],'Register exactly one new interior physics/light component');
const assets=structuredClone(world.assets),changedIds=new Set(['sky-island-H-08',anime.legacyAssetReplacement.assetId,newLayout.id]),staleKeys=['deliverySource','deliverySourceSha256','deliveryTransform','deliveryVerification','deliveryState'];
const skyIndex=assets.findIndex(a=>a.id===sky.assetReplacement.id);assert.ok(skyIndex>=0);assert.deepEqual(assets[skyIndex],sky.assetReplacement.before);assets[skyIndex]=structuredClone(sky.assetReplacement.after);
function mapAsset(id,layout){const old=assets.find(a=>a.id===id),next={...old,id,url:'/'+layout.runtime,bytes:file(layout.runtime,layout.runtimeSha256),sha256:layout.runtimeSha256,kind:old?.kind??'authored-walk-in-interior',authoringSource:layout.source,authoringSourceSha256:layout.sourceSha256};for(const k of staleKeys){delete next[k];if(old)delete old[k];}if(old)Object.assign(old,next);else assets.push(next);}
mapAsset(anime.legacyAssetReplacement.assetId,anime.legacyAssetReplacement.layout);mapAsset(newLayout.id,newLayout);set(['assets'],assets,'Update only the two target runtimes and add one interior');
const sourceViews=[...(skyLayout.rendered??[]),...(anime.newAsset.rendered??[])],sourceViewsPending=sourceViews.length<4;
set(['build'],'20261115K','Independent next-build candidate');set(['localAcceptanceK'],{formalRelease:false,sourceBuild:before.build,patches:[skyFolder+'/migration-patch.json',animeFolder+'/migration-patch.json'],sourceViewsPending,sourceVisualAccepted:false,nativeBrowserAcceptancePending:true,userApproved:false},'Explicit pending review state');
// Independent protection checks cover sensitive parents changed as arrays.
const maskedBefore=structuredClone(before),maskedAfter=structuredClone(world);for(const op of journal)for(const value of[maskedBefore,maskedAfter]){const parent=get(value,op.path.slice(0,-1));if(parent)delete parent[op.path.at(-1)];}assert.deepEqual(maskedAfter,maskedBefore);
assert.deepEqual(world.assets.filter(a=>!changedIds.has(a.id)),before.assets.filter(a=>!changedIds.has(a.id)));
for(const parts of[['indoorGamesG','rooms'],['indoorGamesG','art','rooms']])assert.deepEqual(get(world,parts).filter(r=>r.id!==replacement.id),get(before,parts).filter(r=>r.id!==replacement.id));
for(const field of['indoorResidents','indoorDestinations','externalTextures'])assert.deepEqual(world[field],before[field]);
for(const id of['shop-books-h2','shop-apothecary-h2','shop-clockwork-h2','shop-lanterns-h2','shop-curios-h2','shop-tailor-h2'])assert.deepEqual(world[id],before[id]);
const candidate='output/K-interior-world-candidate.json';fs.writeFileSync(candidate,JSON.stringify(world,null,2)+'\n');
const checks=[];
for(const[tool,args,log]of[
 ['tools/verify-world-v1-sky-wind-tea-access-k.mjs',['--check','--candidate-world='+candidate],'output/K-sky-combined-check.log'],
 ['tools/verify-world-v1-anime-house3-clearance-k.mjs',['--environment-world='+candidate],'output/K-house3-combined-check.log'],
 ['tools/verify-world-v1-five-shop-routes-h2.mjs',['--version=five-05','--world='+candidate,'--output=output/K-preserved-J-five-shop-routes.json'],'output/K-preserved-J-five-shop-routes.log']
]){const toolSha256=sha(tool);file(tool,toolSha256);const r=spawnSync(process.execPath,[tool,...args],{encoding:'utf8',maxBuffer:5*1024*1024});fs.writeFileSync(log,(r.stdout||'')+(r.stderr||''));checks.push({tool,toolSha256,args,exit:r.status,log});assert.equal(r.status,0,'Actual combined candidate route/model check '+tool+'; see '+log);}
assert.equal(sha(sourceWorld),worldHash,'Current world changed during candidate check');for(const[p,h]of files)assert.equal(sha(p),h,'Candidate input changed during check '+p);
const report={schemaVersion:1,passed:true,defaultCheckOnly:true,applied:false,worldWritten:false,liveTerrainWritten:false,baseWorld:{path:sourceWorld,build:before.build,sha256:worldHash},candidate:{path:candidate,build:world.build,sha256:sha(candidate)},terrainDataMigration:sky.terrainDataReplacement,removed,paths:journal,protectedRemainderSha256:hash(maskedBefore),allOtherRoomsResidentsDestinationsAndExternalTexturesExact:true,sixJShopsAndLightingCalibrationExact:true,files:[...files].map(([path,sha256])=>({path,sha256})),actualCombinedChecks:checks,sourceViews,sourceViewsPending,sourceVisualAccepted:false,nativeBrowserAcceptancePending:true,userApproved:false};
fs.writeFileSync('output/K-interior-integration-check.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,worldWritten:false,liveTerrainWritten:false,candidate,changedPaths:journal.length,removed,actualCombinedChecks:checks.map(c=>({tool:c.tool,exit:c.exit}))}));
