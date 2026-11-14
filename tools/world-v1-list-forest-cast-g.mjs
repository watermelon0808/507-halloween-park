import fs from 'node:fs';
import path from 'node:path';

const root=path.resolve(import.meta.dirname,'..');
const base=path.join(root,'assets/production/world-v1/cast-detail-g');
const frozen=path.join(root,'assets/production/world-v1/parade-cast-f');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const exists=file=>fs.existsSync(file);
const relative=file=>path.relative(root,file).replaceAll('\\','/');
const requested=[...new Set([...read(path.join(frozen,'ready-batches.json')).batches.flatMap(b=>b.characterIds),'noface','nyanko','hagrid'])];
const libraries=fs.readdirSync(base).filter(name=>name.startsWith('forest-')&&exists(path.join(base,name,'layout.json'))&&Array.isArray(read(path.join(base,name,'layout.json')).characters)).map(name=>{
 const directory=path.join(base,name),layout=read(path.join(directory,'layout.json'));
 const renders=exists(path.join(directory,'render-index.json'))?read(path.join(directory,'render-index.json')).records:[];
 const audit=exists(path.join(directory,'source-review.json'))?read(path.join(directory,'source-review.json')):null;
 const verification=exists(path.join(directory,'geometry-verification.json'))?read(path.join(directory,'geometry-verification.json')):null;
 const verified=verification?.passed===true&&verification.sourceSha256===layout.sourceSha256&&verification.runtimeSha256===layout.runtimeSha256;
 return {id:layout.id,layout:relative(path.join(directory,'layout.json')),source:layout.source,sourceSha256:layout.sourceSha256,runtime:layout.runtime,runtimeSha256:layout.runtimeSha256,characterAssetIds:layout.characterAssetIds??[layout.id],characterIds:layout.characters.map(row=>row.id),sourceModifiedMs:fs.statSync(path.join(root,layout.source)).mtimeMs,userApproved:false,sourceVisualReview:'candidate-with-explicit-per-character-evidence',actualExportVerified:verified,characters:layout.characters.map(row=>{
  const reviewed=audit?.sourceSha256===layout.sourceSha256&&Array.isArray(audit?.characters)?audit.characters.find(item=>item.id===row.id):null;
  return {id:row.id,name:row.name,sourceReviewed:Boolean(reviewed),actualViewsExamined:reviewed?.actualViewsExamined??[],sourceFindings:reviewed?.findings??[],fatalGeometry:reviewed?.fatalGeometry??null,comparisonViewerEligible:verified&&Boolean(reviewed)&&!reviewed.fatalGeometry,gameActivationEligible:false,originalLikenessAccepted:false,specificRevision:row.specificRevision??null,nativeClips:row.clips,views:renders.filter(view=>view.id===row.id&&view.sourceSha256===layout.sourceSha256),remaining:row.remaining??[]};
 }),reviewStatus:layout.reviewStatus,verification,directory};
}).sort((a,b)=>a.sourceModifiedMs-b.sourceModifiedMs);

// Source coverage and review selection are different things. A new CPU-only
// revision cannot silently replace a source that has actually been examined.
const newest=new Map(),viewer=new Map();
for(const batch of libraries)for(const character of batch.characters){
 newest.set(character.id,batch);
 if(character.comparisonViewerEligible)viewer.set(character.id,batch);
}
function subset(batch,ids){
 const {verification,directory,...publicBatch}=batch;
 const selected=verification?.records?.filter(row=>ids.includes(row.id))??[];
 const characters=batch.characters.filter(row=>ids.includes(row.id));
 return {...publicBatch,characterIds:ids,characters,actualExportVerified:batch.actualExportVerified&&ids.every(id=>selected.some(row=>row.id===id)),runtimeBytes:verification?.runtimeBytes??fs.statSync(path.join(root,batch.runtime)).size,triangles:selected.reduce((sum,row)=>sum+row.triangles,0),loadedLibraryTriangles:verification?.loadedLibraryTriangles??verification?.triangles??null,nativeHeroClips:selected.reduce((sum,row)=>sum+row.clips.length,0),loadedLibraryNativeClips:verification?.loadedLibraryNativeClips??verification?.nativeClips??null,textureMaximumPixels:Math.max(0,...selected.flatMap(row=>row.sourcePbrTextures.flatMap(texture=>[texture.width??0,texture.height??0]))),candidateFiles:[batch.source,batch.runtime,batch.layout,...['geometry-verification.json','anatomy-verification.json','source-review.json','render-index.json'].filter(name=>exists(path.join(directory,name))).map(name=>relative(path.join(directory,name))),...characters.flatMap(row=>row.views.map(view=>view.path))]};
}
const batches=libraries.map(batch=>subset(batch,batch.characterIds.filter(id=>viewer.get(id)===batch))).filter(batch=>batch.characterIds.length);
const sourceCandidates=libraries.map(batch=>subset(batch,batch.characterIds.filter(id=>newest.get(id)===batch))).filter(batch=>batch.characterIds.length);
const pendingCandidateBatches=sourceCandidates.map(batch=>({...batch,characterIds:batch.characterIds.filter(id=>viewer.get(id)?.id!==batch.id),characters:batch.characters.filter(row=>viewer.get(row.id)?.id!==batch.id)})).filter(batch=>batch.characterIds.length);
const report={schemaVersion:2,owner:'forest',requestedCount:requested.length,requestedIds:requested,sourceCandidateCoverage:newest.size,comparisonCandidateCount:viewer.size,sourceOriginalLikenessAccepted:0,gameActivationEligibleCount:0,userApproved:false,scope:'Independent G source work. batches contains only CPU-verified sources actually examined, excluding fatal geometry; it is for explicit F/G comparison, not game activation or original-film fidelity approval. New unseen CPU sources stay in pendingCandidateBatches and never replace reviewed candidates automatically.',batches,pendingCandidateBatches,work:requested.map(id=>({id,sourceRevision:newest.get(id)?.id??null,viewerSourceRevision:viewer.get(id)?.id??null,status:newest.has(id)?'G-source-candidate':'G-modelling-pending',gameActivationEligible:false,userApproved:false}))};
fs.writeFileSync(path.join(base,'forest-index.json'),JSON.stringify(report,null,2)+'\n');
const candidates={scope:'Current CPU source candidates and separately reviewed comparison sources; not publication or final original-likeness acceptance. Old failed drafts and recovery copies excluded.',characters:newest.size,comparisonCharacters:viewer.size,nativeHeroClips:sourceCandidates.reduce((n,b)=>n+b.nativeHeroClips,0),additionalHagridCubClips:3,runtimeBytes:sourceCandidates.reduce((n,b)=>n+b.runtimeBytes,0),triangles:sourceCandidates.reduce((n,b)=>n+b.triangles,0),sourceOriginalLikenessAccepted:0,gameActivationEligibleCount:0,batches:sourceCandidates,comparisonBatches:batches,files:[...new Set([...sourceCandidates,...batches].flatMap(batch=>batch.candidateFiles))],userApproved:false};
fs.writeFileSync(path.join(base,'forest-current-candidates.json'),JSON.stringify(candidates,null,2)+'\n');
console.log(JSON.stringify({requested:requested.length,sourceProduced:newest.size,comparisonExamined:viewer.size,newestCpuPending:pendingCandidateBatches.reduce((n,b)=>n+b.characterIds.length,0),originalLikenessAccepted:0,gameActivationEligible:0}));
