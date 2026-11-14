import fs from'node:fs/promises';import path from'node:path';import{pathToFileURL}from'node:url';
import{registerAuthoredAsset}from'./register-world-v1-g-asset.mjs';
const ROOT=path.resolve(import.meta.dirname,'..');
const json=async p=>JSON.parse(await fs.readFile(path.join(ROOT,p),'utf8'));
export async function registerCastCandidates(world,{activate=false}={}){
 const baseline=world.castReviewG?.baseline??structuredClone(world.paradeCast.characters),identities=new Map(baseline.map(d=>[d.id,d])),characters=new Map(),batches=[];
 for(const file of['forest-index.json','art-index.json']){
  const index=await json('assets/production/world-v1/cast-detail-g/'+file),owned=new Set(index.requestedIds),seen=new Set();
  for(const batch of index.batches){
   const layout=await registerAuthoredAsset(world,batch.layout,{kind:'character-candidate-g'}),reviews=new Map((batch.characters||[]).map(d=>[d.id,d]));
   for(const d of layout.characters){if(!batch.characterIds.includes(d.id))continue;if(!owned.has(d.id)||seen.has(d.id)||characters.has(d.id))throw Error('Unexpected/duplicate character '+d.id);seen.add(d.id);
    const identity=identities.get(d.id),review=reviews.get(d.id)??{},art={...d,...d.art,source:layout.source,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256};
    characters.set(d.id,{...identity,...d,source:identity?.source??d.sourceWork??d.source,regionId:d.regionId??d.region??identity?.regionId,assetId:layout.id,art,sourceReviewed:review.sourceReviewed===true,originalLikenessAccepted:review.originalLikenessAccepted===true,specificRevision:review.specificRevision??d.specificRevision,remaining:review.remaining??d.remaining??['原作还原与动作细节尚未完成审阅'],visualReview:'G-candidate-not-final',userApproved:false});
   }batches.push({id:layout.id,layout:batch.layout,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256});
  }
  if(seen.size!==owned.size||[...owned].some(id=>!seen.has(id)))throw Error('Incomplete '+index.owner+' candidate coverage');
 }
 if(characters.size!==100||baseline.some(d=>!characters.has(d.id)))throw Error('Candidate roster does not match actual F identities');
 world.castReviewG={baselineBuild:'20261114F',baseline,characters:[...characters.values()],batches,geometryCandidates:characters.size,originalLikenessAccepted:[...characters.values()].filter(d=>d.originalLikenessAccepted).length,userApproved:false,status:'Editable G candidates. Geometry and clipping checks do not constitute original-character fidelity acceptance.'};
 if(activate){
  world.paradeCast={...world.paradeCast,characters:world.castReviewG.characters,uniqueReady:characters.size,status:'G development candidates; remaining likeness/detail issues retained, not final art'};
  for(const d of world.namedNPCs?.characters??[]){const next=characters.get(d.id);if(!next)continue;d.assetId=next.assetId;d.height=next.height;d.art=next.art;world.namedNPCs.layouts[d.id]=next.art;}
 }
 return world.castReviewG;
}
export async function registerWalkInInteriors(world,{layoutFile='assets/production/world-v1/interiors-g/layout.json'}={}){
 const raw=await json(layoutFile),verification=await json('assets/production/world-v1/interiors-g/route-verification.json'),stairs=await json('assets/production/world-v1/interiors-g/stairs-verification.json'),verifiedRooms=await json('assets/production/world-v1/interiors-g/verified-rooms.json');
 if(verification.sourceSha256!==raw.sourceSha256||!verification.passed||stairs.sourceSha256!==raw.sourceSha256||!stairs.passed||verifiedRooms.length!==raw.rooms.length||verifiedRooms.some(r=>!r.available||!raw.rooms.some(a=>a.id===r.id)))throw Error('All actual G rooms, stairs and routes must pass for this exact source revision');
 const l={...raw,rooms:verifiedRooms.map(r=>({...r,samples:r.verifiedRoute}))};
 const patches=await json('assets/production/world-v1/interiors-g/patches.json');
 for(const p of patches){
  if(!p.replacePhysics)throw Error('A replacement shell must replace its old solid physics');
  const registered=await registerAuthoredAsset(world,{...p,id:p.newAssetId},{kind:'walk-in-shell-replacement'}),oldAsset=world.assets.find(a=>a.id===p.oldAssetId),newAsset=world.assets.find(a=>a.id===p.newAssetId);
  if(!oldAsset)throw Error('Unknown replaced shell '+p.oldAssetId);Object.assign(oldAsset,{url:newAsset.url,bytes:newAsset.bytes,sha256:newAsset.sha256,sourceAssetId:p.newAssetId});
  const region=world.regions.find(r=>r.id===p.oldAssetId),old=region??world[p.oldAssetId];if(!old)throw Error('Missing original shell metadata '+p.oldAssetId);
  const changed={...old,source:registered.source,sourceSha256:registered.sourceSha256,runtime:newAsset.url,runtimeSha256:newAsset.sha256,colliders:p.colliders,walkSurfaces:p.walkSurfaces,sharedNodes:p.sharedNodes??old.sharedNodes,dayNodes:p.dayNodes??old.dayNodes,nightNodes:p.nightNodes??old.nightNodes,physicalShellRevision:p.newAssetId};
  if(region)Object.assign(region,changed);else world[p.oldAssetId]=changed;
 }
 const templateIds=[];
 for(const [i,p]of l.packs.entries()){
  // The physics collection is shared once, not copied into all eight packs.
  const entry={...l,...p,id:p.id,source:l.source,sourceSha256:l.sourceSha256,rooms:l.rooms.filter(r=>p.rooms.includes(r.id)),colliders:i===0?l.colliders:[],walkSurfaces:i===0?l.walkSurfaces:[]};delete entry.packs;delete entry.assetIds;
  await registerAuthoredAsset(world,entry,{kind:'walk-in-furnishings-template'});templateIds.push(p.id);
 }
 world.templateAssetIds=[...new Set([...(world.templateAssetIds||[]),...templateIds])];
 const {colliders,walkSurfaces,...appearance}=l;
 world.indoorGamesG={assetId:l.assetId,assetIds:l.assetIds,rooms:l.rooms,art:appearance,patches:patches.map(p=>({oldAssetId:p.oldAssetId,newAssetId:p.newAssetId,replacePhysics:true,sourceSha256:p.sourceSha256,runtimeSha256:p.runtimeSha256}))};
 const assigned=new Set(),pool=world.paradeCast.characters.filter(d=>!['noface','nyanko','hagrid'].includes(d.id)&&(d.locomotion??'land')==='land'&&d.height<3.1&&d.radius<1.3);
 world.indoorResidents=[];for(const r of l.rooms){const preferred=pool.find(d=>d.id===r.npcCastId&&!assigned.has(d.id)),regional=pool.filter(d=>(d.regionId??d.region)===r.regionId&&!assigned.has(d.id)).sort((a,b)=>a.radius-b.radius),cast=preferred??regional[0]??pool.find(d=>!assigned.has(d.id));if(!cast)throw Error('Not enough distinct eligible residents');assigned.add(cast.id);world.indoorResidents.push({roomId:r.id,castId:cast.id,requestedCastId:r.npcCastId});r.npcCastId=cast.id;}
 world.indoorDestinations=(world.indoorDestinations||[]).filter(d=>!d.id.startsWith('room-g:'));
 for(const r of l.rooms){const first=r.samples?.[0];if(!first)throw Error('No verified door route '+r.id);world.indoorDestinations.push({id:'room-g:'+r.id,regionId:r.regionId,name:r.name,assetId:r.assetId,position:[first.x,first.y,first.z],yaw:r.samples[1]?Math.atan2(first.x-r.samples[1].x,first.z-r.samples[1].z):0,brief:r.roomFunction});}
 return world.indoorGamesG;
}
export async function registerLakeLife(world){
 const l=await registerAuthoredAsset(world,'assets/production/world-v1/lake-life-g-06/layout.json',{kind:'authored-lake-life'});world.lakeLife={assetId:l.id,showPosition:{x:0,y:.2,z:-365},fishingNPCPosition:{x:-128,y:8.05,z:-355},art:l};
 world.park.components=[...new Set([...world.park.components,l.id])];world.park.landmarks=[...world.park.landmarks.filter(d=>d.assetId!==l.id),{id:'lake-life',assetId:l.id,regionId:'common',position:[0,4,-330]}];
 world.park.destinations=[...world.park.destinations.filter(d=>!d.id.startsWith('lake:')),...l.destinations.map(d=>({...d,id:'lake:'+d.id,regionId:'common',assetId:l.id,yaw:d.id==='lake-cafe-room'?0:d.id==='lake-waterstage'?Math.PI/2:Math.atan2(d.position[0],d.position[2]+330)}))];return l;
}
export async function registerSkyDistrictLOD(world){const l=await registerAuthoredAsset(world,'assets/production/world-v1/sky-landmark-lod-g-02/layout.json',{kind:'distant-district'});world.distantLandmarks=[...world.distantLandmarks.filter(d=>d.regionId!=='sky'),{assetId:l.id,nearAssetId:'landmark-sky',parts:l.parts,regionId:'sky',position:[30,100,-790]}];return l;}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const flags=new Set(process.argv.slice(2));if([...flags].some(f=>!['--candidates','--activate-candidates','--interiors','--lake','--sky-lod'].includes(f)))throw Error('Unknown registration option');
 const file=path.join(ROOT,'assets/world-v1/world.json'),world=await json('assets/world-v1/world.json');
 if(flags.has('--candidates')||flags.has('--activate-candidates'))await registerCastCandidates(world,{activate:flags.has('--activate-candidates')});
 if(flags.has('--sky-lod'))await registerSkyDistrictLOD(world);if(flags.has('--lake'))await registerLakeLife(world);if(flags.has('--interiors'))await registerWalkInInteriors(world);
 world.build='20261114G-candidate';await fs.writeFile(file+'.tmp',JSON.stringify(world,null,2)+'\n');await fs.rename(file+'.tmp',file);console.log(JSON.stringify({build:world.build,candidates:world.castReviewG?.geometryCandidates,accepted:world.castReviewG?.originalLikenessAccepted,rooms:world.indoorGamesG?.rooms.length,publicServiceUnchanged:true}));
}
