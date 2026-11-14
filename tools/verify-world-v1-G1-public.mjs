import fs,{createReadStream} from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import WebSocket from 'ws';
import {DELIVERY_NAMES} from '../src/world-v1/npcs.js';

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url))),args=parseArgs({options:{origin:{type:'string'},report:{type:'string'}}}).values;
if(!args.origin||!args.report)throw Error('Usage: node tools/verify-world-v1-G1-public.mjs --origin URL --report output/world-v1-visitor-G1-<scope>-verification.json');
const supplied=new URL(args.origin);if(!['http:','https:'].includes(supplied.protocol)||supplied.username||supplied.password)throw Error('Origin must use HTTP(S) without credentials');
const origin=supplied.origin,reportPath=path.resolve(root,args.report),outputRoot=path.join(root,'output'),relativeReport=path.relative(outputRoot,reportPath);
const strictLocalIdentityLength=/^(?:localhost|127(?:\.\d{1,3}){3}|\[?::1\]?)$/i.test(supplied.hostname);
if(relativeReport.startsWith('..')||path.isAbsolute(relativeReport)||!/^world-v1-visitor-G1-[\w-]+-verification\.json$/.test(path.basename(reportPath)))throw Error('Use a new world-v1-visitor-G1-<scope>-verification.json report inside output; historical reports are not overwritten');
if(fs.existsSync(reportPath))throw Error('Report already exists; choose a new path. No verification report is overwritten.');
const manifestRaw=fs.readFileSync(path.join(root,'assets/world-v1/world.json')),manifest=JSON.parse(manifestRaw),checks=[],requests=[],sockets=[];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const canonical=value=>JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const equal=(a,b)=>canonical(a)===canonical(b);
const check=(id,passed,evidence={})=>checks.push({id,passed:!!passed,...evidence});
async function digest(file){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
function localPath(url){const p=new URL(url,origin).pathname;let relative=p.slice(1);if(p.startsWith('/vendor/three/'))relative='node_modules/three/'+p.slice('/vendor/three/'.length);const file=path.resolve(root,relative),within=path.relative(root,file);if(within.startsWith('..')||path.isAbsolute(within))throw Error('Resource path leaves workspace');return file;}
async function request(url,{method='GET',headers={},body=true}={}){
 const target=new URL(url,origin);if(target.origin!==origin)throw Error('External dependency request refused: '+target.href);
 const started=performance.now(),response=await fetch(target,{method,redirect:'manual',headers:{'Cache-Control':'no-cache',...headers},signal:AbortSignal.timeout(45000)}),bytes=body&&method!=='HEAD'?Buffer.from(await response.arrayBuffer()):null;
 if(!bytes)await response.body?.cancel();const row={url:target.pathname+target.search,method,status:response.status,mime:response.headers.get('content-type'),encoding:response.headers.get('content-encoding'),contentLength:response.headers.get('content-length'),contentRange:response.headers.get('content-range'),etag:response.headers.get('etag'),finalURL:response.url,elapsedMs:performance.now()-started,bodyBytes:bytes?.length??0,...(!body&&method==='GET'?{bodyConsumption:'Cancelled immediately after headers; transport buffering is not measured.'}:{})};requests.push(row);
 return{response,bytes,row};
}
async function batch(values,work,limit=6){const results=[];for(let i=0;i<values.length;i+=limit)results.push(...await Promise.allSettled(values.slice(i,i+limit).map(work)));return results;}
function inspectResults(id,values,results){return results.map((result,i)=>{if(result.status==='rejected'){check(id,false,{item:typeof values[i]==='string'?values[i]:values[i].id,error:result.reason.message});return null;}return result.value;});}
const javascript=mime=>/javascript|ecmascript/i.test(mime??'');
const htmlBody=bytes=>/^\s*(?:<!doctype\s+html|<html)/i.test(bytes?.toString('utf8')??'');
const comments=source=>source.replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|[\r\n])\s*\/\/[^\r\n]*/g,'$1');
function dependencies(source){const clean=comments(source),values=[];for(const re of[/\b(?:import|export)\s*(?:[^;]*?\bfrom\s*)?(['"])([^'"]+)\1/g,/\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g])for(const m of clean.matchAll(re))values.push(m[2]);return [...new Set(values)];}
function resolveModule(specifier,from,imports){let spec=specifier;if(!/^(?:\.{0,2}\/|[a-z][\w+.-]*:)/i.test(spec)){const key=Object.keys(imports).sort((a,b)=>b.length-a.length).find(k=>k===spec||k.endsWith('/')&&spec.startsWith(k));if(!key)throw Error('Unmapped bare module: '+specifier);spec=imports[key]+(key.endsWith('/')?spec.slice(key.length):'');}const url=new URL(spec,from);if(url.origin!==origin)throw Error('External module dependency: '+specifier);url.hash='';return url.href;}

const build='20261114G1',assetCount=manifest.assets?.length??0;
const localCast=manifest.paradeCast?.characters??[],localCastIds=localCast.map(d=>d.id),haku=localCast.find(d=>d.id==='haku');
const bodySampleIds=[...new Set(['npc-noface','npc-nyanko','npc-hagrid','ambient-spirits-f','lake-life-g',haku?.assetId].filter(Boolean))];
let failure=null,catalog=null,moduleGraph=[],pageGraphs=[],stylesheetGraph=[],assetHeaders=[],sampledBodies=[],sourceProtection=[],welcomeEvidence=null,rangeProbe=null,rangeProbePromise=null;
const moduleCache=new Map();
async function verifyPage(url,{game=false}={}){
 const entry=await request(url),html=entry.bytes.toString('utf8'),localHTML=fs.readFileSync(localPath(url));
 check(game?'game-G-HTML-mime-local-SHA-and-build':'cast-review-HTML-mime-and-local-SHA',entry.response.status===200&&/^text\/html/i.test(entry.row.mime??'')&&htmlBody(entry.bytes)&&sha(entry.bytes)===sha(localHTML)&&(!game||html.includes(build)),{url,status:entry.response.status,mime:entry.row.mime,build:game?build:null,sha256:sha(entry.bytes),localSha256:sha(localHTML)});
 if(game)check('visitor-passport-compact-countdown-and-QF-HUD',html.includes('id="passport"')&&html.includes('id="passport-button"')&&html.includes('id="activity-status"')&&html.includes('id="skill-countdown"')&&!html.includes('id="skill-help"')&&html.includes('id="quidditch-hud"'));
 else check('cast-review-controls-and-draft-disclosure',html.includes('id="cast-canvas"')&&html.includes('id="cast-list"')&&html.includes('id="cast-search"')&&html.includes('id="cast-region"')&&['idle','walk','greet','parade'].every(role=>html.includes(`data-clip="${role}"`))&&['day','night'].every(mode=>html.includes(`data-light="${mode}"`))&&html.includes('尚未完成最终还原验收'));
 const importText=html.match(/<script\b[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];if(!importText)throw Error('Missing import map on '+url);const imports=JSON.parse(importText).imports??{};
 check('page-import-map-is-local',Object.values(imports).every(value=>new URL(value,origin).origin===origin),{page:url,imports});
 const pageURL=new URL(url,origin),moduleRoots=[...html.matchAll(/<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>/gi)].map(m=>resolveModule(m[1],pageURL,imports));
 const cssRoots=[...html.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi)].map(m=>new URL(m[1],pageURL).href);
 check('page-module-and-style-entrypoints-are-local',moduleRoots.length>0&&cssRoots.length>0&&[...moduleRoots,...cssRoots].every(value=>new URL(value).origin===origin),{page:url,moduleRoots,cssRoots});
 return{page:url,imports,moduleRoots,cssRoots};
}
async function verifyModuleGraph(page){
 const queue=[...page.moduleRoots],seen=new Set(),unresolved=[];
 while(queue.length){
  const urls=[...new Set(queue.splice(0,8))].filter(url=>!seen.has(url));for(const url of urls)seen.add(url);if(seen.size>320)throw Error('Unexpected module graph exceeds 320 resources: '+page.page);
  const rows=inspectResults('module-fetch',urls,await batch(urls,async url=>{
   if(!moduleCache.has(url))moduleCache.set(url,(async()=>{
    const r=await request(url),file=localPath(url),local=fs.existsSync(file)?fs.readFileSync(file):null;
    const record={url:new URL(url).pathname,status:r.response.status,mime:r.row.mime,bytes:r.bytes.length,sha256:sha(r.bytes),localSha256:local?sha(local):null,bodyIsHTML:htmlBody(r.bytes)};
    moduleGraph.push(record);check('module-200-javascript-not-html-and-local-SHA',r.response.status===200&&javascript(r.row.mime)&&!record.bodyIsHTML&&local&&record.sha256===record.localSha256,record);
    return{url,source:r.bytes.toString('utf8')};
   })());
   return moduleCache.get(url);
  },8));
  for(const row of rows.filter(Boolean))for(const specifier of dependencies(row.source))try{const url=resolveModule(specifier,row.url,page.imports);if(!seen.has(url))queue.push(url);}catch(error){unresolved.push({from:new URL(row.url).pathname,specifier,error:error.message});}
 }
 const graph={page:page.page,roots:page.moduleRoots,modules:[...seen].map(url=>new URL(url).pathname),unresolved};pageGraphs.push(graph);
 check('page-module-graph-has-no-external-or-unmapped-imports',unresolved.length===0,{...graph,scope:'Static imports/re-exports and literal dynamic imports only; no browser execution or arbitrary runtime expressions.'});
}
async function verifyStyles(pages){
 const queue=[...new Set(pages.flatMap(page=>page.cssRoots))],seen=new Set(),linkedSeen=new Set();
 while(queue.length){
  const urls=[...new Set(queue.splice(0,6))].filter(url=>!seen.has(url));for(const url of urls)seen.add(url);if(seen.size>80)throw Error('Unexpected stylesheet graph exceeds 80 resources');
  const rows=inspectResults('css-fetch',urls,await batch(urls,async url=>{
   const r=await request(url),local=fs.readFileSync(localPath(url)),source=r.bytes.toString('utf8');
   const references=[...source.matchAll(/url\(\s*['"]?([^'"\)]+)['"]?\s*\)/gi)].map(m=>m[1].trim());
   const imports=[...source.matchAll(/@import\s+(['"])([^'"]+)\1/gi)].map(m=>m[2]);
   const refs=[...new Set([...references,...imports])].filter(ref=>!ref.startsWith('data:')&&!ref.startsWith('#'));
   const record={url:new URL(url).pathname,status:r.response.status,mime:r.row.mime,sha256:sha(r.bytes),localSha256:sha(local),references:refs};stylesheetGraph.push(record);
   check('css-200-mime-local-SHA-no-external-urls',r.response.status===200&&/^text\/css/i.test(r.row.mime??'')&&!htmlBody(r.bytes)&&record.sha256===record.localSha256&&refs.every(ref=>new URL(ref,url).origin===origin),record);
   return{url,refs};
  }));
  for(const row of rows.filter(Boolean))for(const ref of row.refs){
   const url=new URL(ref,row.url);if(url.origin!==origin){check('css-external-resource-refused',false,{from:row.url,reference:ref});continue;}
   if(/\.css$/i.test(url.pathname)){if(!seen.has(url.href))queue.push(url.href);continue;}
   if(linkedSeen.has(url.href))continue;linkedSeen.add(url.href);const r=await request(url),local=fs.readFileSync(localPath(url));check('css-linked-resource-200-and-local-SHA',r.response.status===200&&sha(r.bytes)===sha(local),{url:url.pathname,status:r.response.status,mime:r.row.mime,sha256:sha(r.bytes),localSha256:sha(local)});
  }
 }
}
try{
 check('local-G-prerequisites',assetCount>0&&new Set(manifest.assets.map(a=>a.id)).size===assetCount&&manifest.namedNPCs?.characters?.length===3&&manifest.life?.components?.length===8&&localCast.length===100&&new Set(localCastIds).size===100&&bodySampleIds.length===6&&bodySampleIds.every(id=>manifest.assets.some(a=>a.id===id)),{assets:assetCount,characters:manifest.namedNPCs?.characters?.map(d=>d.id),paradeTotal:localCast.length,paradeUnique:new Set(localCastIds).size,bodySampleIds,hakuAssetId:haku?.assetId,life:manifest.life?.components,destinations:manifest.park?.destinations?.map(d=>d.id)});
 const pages=[await verifyPage('/public/world-v1.html',{game:true}),await verifyPage('/public/world-v1-cast.html')];
 for(const page of pages)await verifyModuleGraph(page);
 await verifyStyles(pages);

 const api=await request('/api/world');catalog=JSON.parse(api.bytes);check('api-json-200',api.response.status===200&&/application\/json/i.test(api.row.mime??''),{status:api.response.status,mime:api.row.mime});
 const remote=catalog.world,assets=remote?.assets??[],characters=remote?.namedNPCs?.characters??[],life=remote?.life?.components??[],destinations=remote?.park?.destinations??[];
 check('G-shared-lake-and-verified-walk-in-rooms',remote.build===build&&remote.indoorGamesG.rooms.length===54&&remote.indoorResidents.length===54&&new Set(remote.indoorResidents.map(r=>r.castId)).size===54&&destinations.filter(d=>d.id.startsWith('lake:')).length===6&&remote.lakeLife.art.source.endsWith('lake-life-g-06/editable.blend'),{rooms:remote.indoorGamesG.rooms.length,residents:remote.indoorResidents.length,lakeStops:destinations.filter(d=>d.id.startsWith('lake:')).length,characterCandidatesIntegrated:false});
 check('dynamic-G-asset-manifest-matches-local',assets.length===assetCount&&equal(assets,manifest.assets),{count:assets.length,expectedCount:assetCount,remoteDeclarationSha256:sha(Buffer.from(canonical(assets))),localDeclarationSha256:sha(Buffer.from(canonical(manifest.assets))),remoteMeshBodiesVerified:false});
 const cast=remote?.paradeCast?.characters??[],castIds=cast.map(d=>d.id);
 check('one-hundred-unique-parade-characters-match-local',cast.length===100&&new Set(castIds).size===100&&equal(remote.paradeCast,manifest.paradeCast)&&cast.every(d=>assets.some(a=>a.id===d.assetId)&&d.art?.characterRoot),{count:cast.length,unique:new Set(castIds).size,localCount:localCast.length,declaredUnique:remote.paradeCast?.uniqueReady,hakuAssetId:cast.find(d=>d.id==='haku')?.assetId,scope:'Declaration and local-manifest identity, not a new visual or gameplay acceptance of all 100 bodies. The three original named characters retain their original metadata schema.'});
 check('three-named-guests-and-authored-creature-layouts',characters.length===3&&equal(remote.namedNPCs,manifest.namedNPCs)&&['noface','nyanko','hagrid','hagrid-creature'].every(id=>catalog.npcs.some(n=>n.id===id&&n.role==='named-character'))&&remote.namedNPCs.layouts.hagrid.creature.root==='HAGRID_CREATURE_ROOT',{characters:characters.map(c=>({id:c.id,assetId:c.assetId,home:c.home})),creature:remote.namedNPCs?.layouts?.hagrid?.creature?.root});
 const quidditchDestinationId='quidditch:mirror-lake',baseDestinations=(manifest.park?.destinations??[]).filter(d=>d.id!==quidditchDestinationId),remoteBaseDestinations=destinations.filter(d=>d.id!==quidditchDestinationId),qfDestinations=destinations.filter(d=>d.id===quidditchDestinationId),qf=qfDestinations[0],qfArt=manifest.quidditch?.art??manifest['quidditch-f'],qfLanding=qfArt?.landing,qfReferee=catalog.npcs.find(n=>n.id==='academy-quidditch');
 check('original-park-destinations-match-with-one-server-added-QF',destinations.length===baseDestinations.length+1&&new Set(destinations.map(d=>d.id)).size===destinations.length&&equal(remoteBaseDestinations,baseDestinations)&&qfDestinations.length===1,{count:destinations.length,originalCount:baseDestinations.length,serverAdded:quidditchDestinationId,ids:destinations.map(d=>d.id)});
 const qfPositionMatches=Array.isArray(qf?.position)&&qf.position.length===3&&qfLanding&&['x','y','z'].every((axis,i)=>Number.isFinite(qf.position[i])&&Math.abs(qf.position[i]-qfLanding[axis])<.001),qfDistance=qfPositionMatches&&qfReferee?Math.hypot(...['x','y','z'].map((axis,i)=>qf.position[i]-qfReferee.position[axis])):null;
 check('QF-destination-asset-and-safe-referee-landing-match-local',qfPositionMatches&&qf.assetId===(manifest.quidditch?.assetId??'quidditch-f')&&qf.regionId==='academy'&&qfReferee?.role==='quidditch-referee'&&qfDistance>1.2&&qfDistance<=qfReferee.interactionRadius+.15&&remote.quidditch?.art?.sourceSha256===qfArt?.sourceSha256&&remote.quidditch?.art?.runtimeSha256===qfArt?.runtimeSha256,{destination:qf,expectedLanding:qfLanding,referee:qfReferee?{id:qfReferee.id,position:qfReferee.position,interactionRadius:qfReferee.interactionRadius}:null,distance:qfDistance,sourceSha256:remote.quidditch?.art?.sourceSha256,runtimeSha256:remote.quidditch?.art?.runtimeSha256});
 check('eight-lived-in-park-packs-match-local',life.length===8&&equal(life,manifest.life.components)&&life.every(id=>remote[id]?.sourceSha256===manifest[id]?.sourceSha256&&remote[id]?.runtimeSha256===manifest[id]?.runtimeSha256&&equal(remote[id]?.featureMarkers,manifest[id]?.featureMarkers)),{components:life.map(id=>({id,sourceSha256:remote[id]?.sourceSha256,runtimeSha256:remote[id]?.runtimeSha256,featureMarkerCount:remote[id]?.featureMarkers?.length}))});
 const deliveries=catalog.npcs.filter(n=>n.regionId==='ancient'&&n.role==='delivery');check('ancient-three-deliveries-use-Chinese-reader-names',deliveries.length===3&&Object.entries(DELIVERY_NAMES).every(([markerId,name])=>deliveries.some(n=>n.markerId===markerId&&n.name===name&&n.choices?.some(c=>c.id==='deliver'))),{deliveries:deliveries.map(n=>({id:n.id,markerId:n.markerId,name:n.name}))});

 console.log(JSON.stringify({phase:'local-hashes-and-GLB-headers',origin,assets:assetCount,bodySampleIds}));
 const heads=inspectResults('asset-header-check',manifest.assets,await batch(manifest.assets,async asset=>{
  const file=localPath(asset.url),localBytes=fs.statSync(file).size,localSha256=await digest(file),gzipFile=file+'.gz',gzipBytes=fs.statSync(gzipFile).size;
  const both=await Promise.allSettled([request(asset.url,{method:'HEAD',headers:{'Accept-Encoding':'identity'},body:false}),request(asset.url,{method:'HEAD',headers:{'Accept-Encoding':'gzip'},body:false})]);if(both.some(r=>r.status==='rejected'))throw Error(both.filter(r=>r.status==='rejected').map(r=>r.reason.message).join('; '));const identity=both[0].value,gzip=both[1].value,etag=gzip.row.etag;
  const conditional=await request(asset.url,{headers:{'Accept-Encoding':'gzip','If-None-Match':etag??''},body:false});
  const hasIdentityLength=identity.row.contentLength!==null,identityLengthVerified=hasIdentityLength&&/^\d+$/.test(identity.row.contentLength)&&Number(identity.row.contentLength)===localBytes,etagSizeHex=identity.row.etag?.match(/^(?:W\/)?"([0-9a-f]+)-[0-9a-f]+"$/i)?.[1],etagDeclaredBytes=etagSizeHex?Number.parseInt(etagSizeHex,16):null,etagSizeDeclarationMatches=Number.isSafeInteger(etagDeclaredBytes)&&etagDeclaredBytes===localBytes;
  let range=null,identityRangeTotalVerified=false;
  if(!strictLocalIdentityLength&&!hasIdentityLength){
   if(!rangeProbePromise)rangeProbePromise=(async()=>{const sample=manifest.assets.find(a=>a.id==='npc-noface');try{const r=await request(sample.url,{headers:{'Accept-Encoding':'identity',Range:'bytes=0-0'},body:false}),total=r.row.contentRange?.match(/^bytes 0-0\/(\d+)$/i)?.[1];rangeProbe={assetId:sample.id,url:sample.url,...r.row,supportsByteRange:r.response.status===206&&!r.row.encoding&&Number(total)===sample.bytes,rangeTotalBytes:total?Number(total):null,fullBodyDownloaded:false};}catch(error){rangeProbe={supportsByteRange:false,error:error.message,fullBodyDownloaded:false};}return rangeProbe;})();
   const probe=await rangeProbePromise;
   if(probe.supportsByteRange){const r=asset.id===probe.assetId?{row:probe}:await request(asset.url,{headers:{'Accept-Encoding':'identity',Range:'bytes=0-0'},body:false});range=r.row;const total=range.contentRange?.match(/^bytes 0-0\/(\d+)$/i)?.[1];identityRangeTotalVerified=range.status===206&&!range.encoding&&Number(total)===localBytes&&range.etag===etag;}
  }
  const sameOriginETag=!!etag&&identity.row.etag===etag&&conditional.row.etag===etag&&new URL(identity.row.finalURL).origin===origin&&new URL(gzip.row.finalURL).origin===origin;
  const gzipLengthVerified=gzip.response.status===200&&gzip.row.encoding==='gzip'&&Number(gzip.row.contentLength)===gzipBytes,conditional304Verified=conditional.response.status===304;
  const identityReachabilityVerified=identity.response.status===200&&/model\/gltf-binary/i.test(identity.row.mime??'')&&!identity.row.encoding;
  // A proxy may omit identity HEAD Content-Length. Its size-shaped ETag is
  // only a same-origin declaration, never proof of actual remote mesh bytes.
  const identityEvidenceAccepted=identityLengthVerified||!strictLocalIdentityLength&&!hasIdentityLength&&sameOriginETag&&etagSizeDeclarationMatches;
  const row={id:asset.id,url:asset.url,declaredBytes:asset.bytes,declaredSha256:asset.sha256,localBytes,localSha256,localGzipBytes:gzipBytes,strictLocalIdentityLength,identityLengthVerified,identityRangeTotalVerified,etagDeclaredBytes,etagSizeDeclarationMatches,sameOriginETag,gzipLengthVerified,conditional304Verified,identityReachabilityVerified,identityLengthEvidence:identityLengthVerified?'identity-HEAD-Content-Length':identityRangeTotalVerified?'Range-Content-Range-total':etagSizeDeclarationMatches&&!hasIdentityLength?'same-origin-ETag-size-declaration-only':'missing-or-mismatch',identity:identity.row,gzip:gzip.row,conditional:conditional.row,range,remoteBodyDownloaded:false,remoteBodyVerified:false};assetHeaders.push(row);
  check('GLB-reachability-gzip-length-ETag-and-conditional304',localBytes===asset.bytes&&localSha256===asset.sha256&&identityReachabilityVerified&&identityEvidenceAccepted&&/model\/gltf-binary/i.test(gzip.row.mime??'')&&gzipLengthVerified&&sameOriginETag&&conditional304Verified,{...row,scope:'Local actual GLB SHA and public metadata only. Missing public identity Content-Length remains explicitly unverified; matching ETag size is a declaration, not remote body validation.'});return row;
 },4));
 check('all-declared-GLB-header-results-present',heads.filter(Boolean).length===assetCount,{count:heads.filter(Boolean).length,expectedCount:assetCount});
 const sampled=manifest.assets.filter(a=>bodySampleIds.includes(a.id));
 console.log(JSON.stringify({phase:'selected-actual-GLB-bodies',assets:sampled.map(a=>({id:a.id,bytes:a.bytes}))}));
 inspectResults('sampled-GLB-body-fetch',sampled,await batch(sampled,async asset=>{
  const r=await request(asset.url,{headers:{'Accept-Encoding':'gzip'}}),validContainer=r.bytes.length>=12&&r.bytes.readUInt32LE(0)===0x46546c67&&r.bytes.readUInt32LE(4)===2&&r.bytes.readUInt32LE(8)===r.bytes.length;
  const record={id:asset.id,url:asset.url,status:r.response.status,mime:r.row.mime,bytes:r.bytes.length,sha256:sha(r.bytes),expectedSha256:asset.sha256,validGLB2Container:validContainer,actualRemoteBodyDownloaded:true};record.remoteBodyVerified=r.response.status===200&&/model\/gltf-binary/i.test(r.row.mime??'')&&validContainer&&r.bytes.length===asset.bytes&&record.sha256===asset.sha256;
  sampledBodies.push(record);check('selected-actual-remote-GLB-body-SHA',record.remoteBodyVerified,record);return record;
 },3));
 check('all-five-selected-actual-GLB-bodies-verified',sampledBodies.length===bodySampleIds.length&&bodySampleIds.length===6&&sampledBodies.every(r=>r.remoteBodyVerified),{expectedIds:bodySampleIds,verifiedIds:sampledBodies.filter(r=>r.remoteBodyVerified).map(r=>r.id),hakuAssetId:haku?.assetId});
 const newSources=[...new Set([...Object.values(manifest).filter(d=>d&&typeof d==='object').map(d=>d.source),...Object.values(manifest.namedNPCs.layouts).map(d=>d.source),...manifest.life.components.map(id=>manifest[id].source),...localCast.map(d=>d.art?.source),manifest.quidditch?.art?.source,manifest.indoorGames?.art?.source])].filter(source=>typeof source==='string'&&/^assets\/production\/.+\.blend$/i.test(source));
 inspectResults('source-protection-fetch',newSources,await batch(newSources,async source=>{const r=await request('/'+source,{method:'HEAD',body:false}),row={source,localFileExists:fs.existsSync(path.join(root,source)),status:r.response.status};sourceProtection.push(row);check('new-Blender-sources-remain-404',row.localFileExists&&r.response.status===404,row);return row;}));

 const endpoint=new URL('/ws',origin);endpoint.protocol=supplied.protocol==='https:'?'wss:':'ws:';const qaRoom='VISITOR_F_READ_'+Date.now().toString(36),ws=new WebSocket(endpoint,{handshakeTimeout:20000}),messages=[],errors=[];sockets.push(ws);ws.on('message',raw=>{try{messages.push(JSON.parse(raw));}catch(error){errors.push(error.message);}});ws.on('error',e=>errors.push(e.message));
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});ws.send(JSON.stringify({type:'join',room:qaRoom,name:'公开F只读验收'}));const deadline=Date.now()+25000;let welcome;while(!(welcome=messages.find(m=>m.type==='welcome'))&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,20));if(!welcome)throw Error('Timed out waiting for read-only F welcome');
 const activity=welcome.activities,named=Array.isArray(welcome.namedNPCs)?welcome.namedNPCs:Object.values(welcome.namedNPCs??{}),guestIds=named.map(n=>n.id);welcomeEvidence={room:qaRoom,protocol:endpoint.protocol,serverTime:welcome.time,guestIds,activity:activity,commandsSent:['join'],noHostOrMovementActions:true};
 check('real-WS-welcome-has-guest-creature-and-coop-white-list',named.length===4&&['noface','nyanko','hagrid','hagrid-creature'].every(id=>guestIds.includes(id))&&activity?.duet?.pads?.length===2&&activity.duet.rounds===3&&activity.parade?.photo?.id==='parade-photo'&&!['owners','pending','rewardedShows'].some(key=>JSON.stringify(activity).includes('"'+key+'"'))&&errors.length===0,welcomeEvidence);
 const welcomedCast=welcome.parkCast??[],welcomedIds=welcomedCast.map(d=>d.id),originalGuestIds=manifest.namedNPCs.characters.map(d=>d.id),expectedAdditionalIds=localCastIds.filter(id=>!originalGuestIds.includes(id)),combinedWelcomedIds=[...welcomedIds,...guestIds.filter(id=>originalGuestIds.includes(id))],allowedCastKeys=new Set(['id','position','yaw','phase','phaseAt','clip','clipAt','opacity']);
 check('real-WS-welcome-has-one-hundred-unique-public-cast',Array.isArray(welcomedCast)&&welcomedCast.length===expectedAdditionalIds.length&&new Set(welcomedIds).size===welcomedIds.length&&welcomedIds.every(id=>expectedAdditionalIds.includes(id))&&combinedWelcomedIds.length===100&&new Set(combinedWelcomedIds).size===100&&combinedWelcomedIds.every(id=>localCastIds.includes(id))&&welcomedCast.every(d=>Object.keys(d).every(key=>allowedCastKeys.has(key))),{additionalCastCount:welcomedCast.length,expectedAdditionalCastCount:expectedAdditionalIds.length,originalNamedGuestIds:originalGuestIds,combinedUnique:new Set(combinedWelcomedIds).size,publicFields:[...new Set(welcomedCast.flatMap(d=>Object.keys(d)))],commandsSent:['join'],scope:'The three original named guests use namedNPCs; the other cast members use parkCast. The extra Hagrid creature is not counted as another of the frozen 100 identities.'});
}catch(error){failure=error.stack??error.message;}
finally{
 await Promise.allSettled(sockets.map(ws=>new Promise(resolve=>{if(ws.readyState===WebSocket.CLOSED)return resolve();const timer=setTimeout(()=>{ws.terminate();resolve();},3000);ws.once('close',()=>{clearTimeout(timer);resolve();});ws.close(1000,'Read-only F verification complete');})));
}
const verifiedBodyIds=sampledBodies.filter(body=>body.remoteBodyVerified).map(body=>body.id);
const report={
 checkedAt:new Date().toISOString(),build,origin,passed:!failure&&checks.every(c=>c.passed),localManifestSha256:sha(manifestRaw),
 scope:'HTTP GET/HEAD/conditional GET for both game and character-review pages, their local module/style graphs, declared GLB headers and six selected complete GLB bodies, plus one ephemeral WebSocket welcome. No host commands, player movement, service changes or GPU use.',
 expected:{assets:assetCount,paradeCharacters:100,bodySampleIds,hakuAssetId:haku?.assetId},
 identityHeaderPolicy:{strictLocalIdentityLength,publicMissingLengthAcceptedOnlyWith:'Same-origin matching size-shaped ETag declaration, exact gzip HEAD length, conditional GET304, correct status/MIME, local actual SHA and matching manifest. This does not verify an absent identity Content-Length or an unsampled remote mesh body.'},rangeProbe,
 headerVerificationSummary:{assets:assetHeaders.length,expectedAssets:assetCount,identityHEADLengthVerified:assetHeaders.filter(a=>a.identityLengthVerified).length,identityHEADLengthUnverified:assetHeaders.filter(a=>!a.identityLengthVerified).length,identityRangeTotalVerified:assetHeaders.filter(a=>a.identityRangeTotalVerified).length,etagSizeDeclarationsMatch:assetHeaders.filter(a=>a.etagSizeDeclarationMatches).length,gzipLengthsVerified:assetHeaders.filter(a=>a.gzipLengthVerified).length,conditional304Verified:assetHeaders.filter(a=>a.conditional304Verified).length},
 bodyVerificationSummary:{requestedAssetIds:bodySampleIds,completedFullBodyDownloads:sampledBodies.length,actualRemoteBodyHashesVerified:verifiedBodyIds.length,verifiedAssetIds:verifiedBodyIds,headerOnlyAssetIds:manifest.assets.filter(a=>!bodySampleIds.includes(a.id)).map(a=>a.id),scope:'Asset-header rows record header evidence only. Actual complete remote body proof is recorded exclusively in sampledBodies.'},
 checks,requests,moduleGraph,pageGraphs,stylesheetGraph,assetHeaders,sampledBodies,sourceProtection,welcomeEvidence,socketsClosed:sockets.every(ws=>ws.readyState===WebSocket.CLOSED),...(failure?{failure}:{}),
 limits:[
  'Only the six declared sample asset IDs are requested as complete GLB bodies. All remaining assets receive header/conditional checks only; local SHA and matching metadata do not prove their actual remote bytes.',
  'If a public proxy omits identity Content-Length, identityLengthVerified remains false. An ETag-encoded size is only the same-origin server declaration.',
  'The optional one-byte Range request is cancelled at headers; a 200 response means Range is ignored and no further per-asset Range requests are made. Transport buffering is not measured.',
  'The 100-character check verifies unique IDs and equality with the local manifest. It is not a new geometry, likeness, animation or gameplay acceptance of all 100 characters.',
  'Each page has its own import-map and ESM graph check, covering static imports/re-exports and literal dynamic imports. Arbitrary runtime expressions are not executed.',
  'Review HTML/CSS/module SHA checks verify delivery, not WebGL rendering, individual actor loading, UI interaction or browser execution.',
  'One socket on this machine is not a different-network, twenty-device, graphics, gameplay or performance acceptance test.',
  'Temporary public reachability still depends on the host computer, server and tunnel staying online.'
 ]
};
fs.mkdirSync(path.dirname(reportPath),{recursive:true});fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({passed:report.passed,checks:checks.length,pages:pageGraphs.length,modules:moduleGraph.length,stylesheets:stylesheetGraph.length,assetHeaders:assetHeaders.length,expectedAssets:assetCount,actualBodySHA:verifiedBodyIds.length,verifiedBodyIds,source404:sourceProtection.length,socketsClosed:report.socketsClosed,report:path.relative(root,reportPath),failure}));if(!report.passed)process.exitCode=1;
