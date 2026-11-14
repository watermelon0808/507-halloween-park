import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createGunzip} from 'node:zlib';

const root=process.cwd(),out='docs/project-history/G当前备份候选清单.json',startedAt=new Date().toISOString();
const lakeRevision=process.argv.includes('--lake')?process.argv[process.argv.indexOf('--lake')+1]:'05';if(!/^\d\d$/.test(lakeRevision))throw Error('Select one explicit two-digit lake revision');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const inputs={interiors:'output/interiors-g-current-deliverables.json',forest:'assets/production/world-v1/cast-detail-g/forest-delivery-g.json',art:'assets/production/world-v1/cast-detail-g/art-selected-current-deliverables.json'};
const manifests=Object.fromEntries(Object.entries(inputs).map(([k,p])=>[k,read(p)]));
const forest=read(manifests.forest.currentSourceAndComparisonManifest),occurrences=[],issues=[],optionalAbsent=[];
function normalize(p){
 const relative=path.relative(root,path.resolve(root,p)).replaceAll('\\','/');
 if(!relative||relative.startsWith('../')||path.isAbsolute(relative))throw Error('Candidate path leaves repository: '+p);
 return relative;
}
function add(p,groups,origin,expected={}){
 const relative=normalize(p);if(relative===out)return;
 if(/\.blend\d+$|\.blend@|\.autosave|\.tmp$/i.test(relative)){issues.push({type:'excluded-recovery-file',path:relative,origin});return;}
 occurrences.push({path:relative,groups:[...new Set(groups)],origin,expectedBytes:expected.bytes??null,expectedSha256:expected.sha256??expected.sourceSha256??null});
}
const under=(p,dir)=>p===dir||p.startsWith(dir.replace(/\/$/,'')+'/');
const latestDirs=manifests.forest.newSourceDirectories,comparisonDirs=manifests.forest.comparisonSourceDirectories;
for(const row of manifests.interiors.files)add(row.path,['interiors'],inputs.interiors,row);
for(const row of manifests.forest.files){const groups=['forest-explicit-delivery'];if(latestDirs.some(d=>under(row.path,d)))groups.push('forest-latest-46-candidates');if(comparisonDirs.some(d=>under(row.path,d)))groups.push('forest-comparison-38-evidence');add(row.path,groups,inputs.forest,row);}
for(const row of manifests.art.files)add(row.path,['art-selected-54-candidates'],inputs.art,row);
for(const [kind,p]of Object.entries(inputs))add(p,['producer-manifests'],kind+' explicit manifest');
add(manifests.forest.currentSourceAndComparisonManifest,['forest-candidate-index'],'forest source/comparison contract');

const selectedRootLayouts=new Map();
for(const [dir,group]of [[`assets/production/world-v1/lake-life-g-${lakeRevision}`,`root-lake-life-g-${lakeRevision}`],['assets/production/world-v1/sky-landmark-lod-g-02','root-sky-landmark-lod-g-02']]){
 const layout=read(dir+'/layout.json');add(dir+'/layout.json',[group],'Explicit selected root revision');add(layout.source,[group],'Selected editable root source',{sha256:layout.sourceSha256});add(layout.runtime,[group],'Selected root runtime',{sha256:layout.runtimeSha256,bytes:layout.bytes});
 selectedRootLayouts.set(layout.id,layout);
 // Only this exact selected revision is inventoried. Its explicit PNGs are
 // retained even where already packed; no old-revision texture glob occurs.
 for(const name of fs.readdirSync(dir))if(/\.(png|jpe?g|webp|exr|hdr)$/i.test(name))add(dir+'/'+name,[group,'selected-root-textures'],'Texture in the exact selected root revision');
 for(const p of layout.parts??[])add(p.source,[group,'root-source-trace'],'LOD actual original input',{sha256:p.sourceSha256});
}

const world=read('assets/world-v1/world.json'),assetIds=new Set([...Object.values(world.indoorGamesG.assetIds),...world.indoorGamesG.patches.map(p=>p.oldAssetId),'lake-life-g','sky-landmark-lod-g-02']);
for(const id of assetIds){
 const asset=world.assets.find(a=>a.id===id);if(!asset){issues.push({type:'missing-selected-runtime-asset',id});continue;}
 const selected=selectedRootLayouts.get(id);if(selected&&asset.sha256!==selected.runtimeSha256)issues.push({type:'selected-root-vs-serving-runtime-mismatch',id,selectedSha256:selected.runtimeSha256,servingSha256:asset.sha256});
 const p=asset.url.replace(/^\//,'');add(p,['current-public-G-runtimes'],'Current manifest asset '+id,{sha256:asset.sha256,bytes:asset.bytes});add(p+'.gz',['current-public-G-runtimes','gzip-serving-copy'],'Selected manifest runtime gzip '+id);
}
const modified=execFileSync('git',['diff','--name-only','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const untracked=execFileSync('git',['ls-files','--others','--exclude-standard','-z','--','src','tools','tests','dev','docs'],{encoding:'utf8',maxBuffer:4*1024*1024}).split('\0').filter(Boolean);
for(const p of modified)if(/^(?:src|public|tools|tests|dev|docs)\//.test(p)||p==='world-v1-server.mjs'||p==='assets/world-v1/world.json')add(p,['working-root-integration'],'Tracked current working-tree change');
for(const p of untracked){
 if(p.startsWith('src/')||p.startsWith('tests/')&&(/-g\d*(?:[-.]|$)|indoor-interaction-choice|lake-show/i.test(p))||p.startsWith('tools/')&&(/(?:-|_)g\d*(?:[-_.]|$)|interior.*g/i.test(p))||p.startsWith('dev/')&&/world-v1-g\d*-/i.test(p)||p.startsWith('docs/')&&/g\d*(?:[-_.\u4e00-\u9fff]|$)/i.test(path.basename(p)))add(p,['related-G-source-tools-tests'],'Explicit current G implementation/tool naming scope');
}
for(const name of ['README.md','开发过程.md','创作总结.md','迭代日志.md','备份记录.md','版本记录与备份规则.md'])add('docs/project-history/'+name,['current-project-history'],'Explicit project history documentation');
add('docs/室内G接线与验收.md',['interiors-documentation'],'Current room integration contract');
add('tools/build-world-v1-g-backup-candidate-list.mjs',['backup-list-tool'],'This candidate inventory tool');
for(const p of ['output/G-node-regression-summary.json','output/G-full-node-tests-20261114-154458.json','output/G-full-node-tests-20261114-154458.log','output/G-targeted-final-20261114-155816.json','output/G-targeted-final-20261114-155816.log','output/G-fishing-final-20261114-160055.json','output/G-fishing-final-20261114-160055.log','output/G-catalog-equivalence-verification.json','output/G-local-api-size-verification.json','output/G-architecture-regression-diagnostics.json','output/indoor-g-handoff-verification.json','output/indoor-residents-g-server-audit.json','output/indoor-residents-g-route-overrides.json','output/G-backup-candidate-prose.txt','output/G-backup-candidate-prose-hygiene.txt'])add(p,['current-functional-evidence'],'Explicit actual G CPU/HTTP/WS or selected-prose hygiene evidence');
for(const name of ['G-books-native-w.png','G-lake-actual-night.png','G-lake-final-night.png','G-lake-final-day.png','G-book-carry-third.png','G-book-carry-first.png','G-book-placed-first.png','G-actual-lake-after.png','G-passport-after.png']){
 const p='output/playwright/'+name;if(fs.existsSync(p))add(p,['root-native-browser-evidence'],'Actual current root browser evidence');else optionalAbsent.push(p);
}
const grouped=new Map();for(const row of occurrences){const key=row.path.toLowerCase(),entry=grouped.get(key)??{path:row.path,groups:new Set(),origins:[]};row.groups.forEach(g=>entry.groups.add(g));entry.origins.push({origin:row.origin,expectedBytes:row.expectedBytes,expectedSha256:row.expectedSha256});grouped.set(key,entry);}
async function digest(p){const hash=createHash('sha256');for await(const chunk of fs.createReadStream(p))hash.update(chunk);return hash.digest('hex');}
const files=[];
for(const entry of [...grouped.values()].sort((a,b)=>a.path.localeCompare(b.path))){
 if(!fs.existsSync(entry.path)){issues.push({type:'missing-file',path:entry.path,origins:entry.origins});continue;}
 const before=fs.statSync(entry.path);if(!before.isFile()){issues.push({type:'not-a-file',path:entry.path});continue;}const sha256=await digest(entry.path),after=fs.statSync(entry.path);
 const changes=entry.origins.filter(o=>o.expectedBytes!==null&&o.expectedBytes!==after.size||o.expectedSha256&&o.expectedSha256.toLowerCase()!==sha256);
 if(changes.length)issues.push({type:'producer-manifest-file-changed',path:entry.path,currentBytes:after.size,currentSha256:sha256,expectations:changes});
 if(before.size!==after.size||before.mtimeMs!==after.mtimeMs)issues.push({type:'changed-during-hash',path:entry.path,beforeBytes:before.size,afterBytes:after.size});
 files.push({path:entry.path,bytes:after.size,sha256,modifiedAt:after.mtime.toISOString(),groups:[...entry.groups].sort(),producerExpectationStatus:changes.length?'changed':'matched-or-current-snapshot',origins:entry.origins});
}
const latestIds=forest.batches.flatMap(b=>b.characterIds??b.characters.map(c=>c.id)),comparisonIds=forest.comparisonBatches.flatMap(b=>b.characterIds??b.characters.map(c=>c.id)),artIds=Object.keys(manifests.art.uniqueCharacterSelection),latestUnique=new Set(latestIds),artUnique=new Set(artIds),overlap=artIds.filter(id=>latestUnique.has(id));
if(latestUnique.size!==46||new Set(comparisonIds).size!==38||artUnique.size!==54||overlap.length)issues.push({type:'character-selection-count-or-overlap',latest:latestUnique.size,comparison:new Set(comparisonIds).size,art:artUnique.size,overlap});
const candidateAssets=new Set([...forest.batches.map(b=>b.id),...forest.comparisonBatches.map(b=>b.id),...Object.values(manifests.art.uniqueCharacterSelection)]),activated=(world.paradeCast.characters??[]).filter(c=>candidateAssets.has(c.assetId)).map(c=>({id:c.id,assetId:c.assetId}));
if(activated.length)issues.push({type:'G-candidate-unexpectedly-active-in-game',characters:activated});
if(forest.sourceOriginalLikenessAccepted||manifests.forest.originalLikenessAccepted||manifests.art.originalLikenessAccepted)issues.push({type:'unexpected-original-likeness-acceptance-count',forest:forest.sourceOriginalLikenessAccepted,art:manifests.art.originalLikenessAccepted});
const gzipBodyChecks=[];for(const id of assetIds){const asset=world.assets.find(a=>a.id===id),p=asset?.url.replace(/^\//,'')+'.gz';if(!asset||!fs.existsSync(p))continue;const hash=createHash('sha256');for await(const chunk of fs.createReadStream(p).pipe(createGunzip()))hash.update(chunk);const decodedSha256=hash.digest('hex'),matched=decodedSha256===asset.sha256;gzipBodyChecks.push({id,path:p,decodedSha256,expectedSha256:asset.sha256,matched});if(!matched)issues.push({type:'gzip-body-differs-from-selected-runtime',id,path:p,decodedSha256,expectedSha256:asset.sha256});}
const byPath=new Map(files.map(f=>[f.path.toLowerCase(),f])),bytesBeforePathDedup=occurrences.reduce((n,r)=>n+(byPath.get(r.path.toLowerCase())?.bytes??0),0),bytesAfterPathDedup=files.reduce((n,f)=>n+f.bytes,0),content=new Map();for(const file of files){const rows=content.get(file.sha256)??[];rows.push(file);content.set(file.sha256,rows);}
const contentUniqueBytes=[...content.values()].reduce((n,rows)=>n+rows[0].bytes,0),contentDuplicates=[...content.entries()].filter(([,rows])=>rows.length>1).map(([sha256,rows])=>({sha256,bytesEach:rows[0].bytes,paths:rows.map(r=>r.path)}));
const groupSummary=[...new Set(files.flatMap(f=>f.groups))].sort().map(id=>{const rows=files.filter(f=>f.groups.includes(id));return{id,files:rows.length,bytes:rows.reduce((n,f)=>n+f.bytes,0)};});
const report={schemaVersion:1,status:issues.length?'candidate-with-reported-issues-not-frozen':'consistent-candidate-not-frozen',startedAt,finishedAt:new Date().toISOString(),scope:'Local CPU backup candidate inventory only. No Git staging/commit/push, no remote backup claim, no game activation. Root UI, lighting and documentation may still change; rehash before an eventual commit.',manifestExcludesItself:true,inputs,selectedLakeRevision:lakeRevision,characterStatus:{latestForestCandidates:latestUnique.size,forestComparisonEvidenceCharacters:new Set(comparisonIds).size,artSelectedCandidates:artUnique.size,totalUniqueCandidateCharacters:latestUnique.size+artUnique.size,originalLikenessAccepted:0,userApproved:false,activatedGCharacters:activated.length,forestLatestBatches:forest.batches.map(b=>({id:b.id,source:b.source,runtime:b.runtime,characterIds:b.characterIds??b.characters.map(c=>c.id)})),forestComparisonBatches:forest.comparisonBatches.map(b=>({id:b.id,source:b.source,runtime:b.runtime,characterIds:b.characterIds??b.characters.map(c=>c.id)})),artSelection:manifests.art.uniqueCharacterSelection},totals:{inputPathOccurrences:occurrences.length,uniquePaths:files.length,bytesBeforePathDedup,bytesAfterPathDedup,pathDuplicateBytes:bytesBeforePathDedup-bytesAfterPathDedup,uniqueContentHashes:content.size,contentUniqueBytes,identicalContentDuplicateBytes:bytesAfterPathDedup-contentUniqueBytes},deduplicationPolicy:'Only duplicate path references are merged in the file list. Different selected paths with identical SHA remain listed and physically untouched; content-unique bytes are informational. Explicit producer texture selections remain as selected, including packed/external duplicates.',groupSummary,gzipBodyChecks,issues,optionalBrowserEvidenceNotPresent:optionalAbsent,identicalContentGroups:contentDuplicates,files};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({out,status:report.status,totals:report.totals,issues:issues.map(i=>({type:i.type,path:i.path,id:i.id})),characterStatus:{latestForestCandidates:46,forestComparison:38,artCandidates:54,approved:0,activated:activated.length}},null,2));
if(issues.length)process.exitCode=1;
