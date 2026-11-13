import {readFile,writeFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url),read=file=>readFile(new URL(file,root),'utf8'),json=async file=>JSON.parse(await read(file));
const sha=async file=>createHash('sha256').update(await readFile(new URL(file.replaceAll('\\','/'),root))).digest('hex');
const tests=await read('output/game15-final-tests.txt'),passed=Number(tests.match(/ℹ pass (\d+)/)?.[1]),failed=Number(tests.match(/ℹ fail (\d+)/)?.[1]);
if(passed!==281||failed!==0)throw Error('Final regression has not passed');
const missions=await json('output/realm15-browser-verification.json');if(!missions.result?.passed||missions.result.completed!==9)throw Error('Nine normal-UI stories not verified');
const match=(await read('output/release15-final-browser-log.txt')).replaceAll('\r\n','\n').match(/### Result\n([^\n]+)/);if(!match)throw Error('Fresh public browser verification is missing');
const browser=JSON.parse(match[1]);if(browser.errors.length||!browser.version.includes('0.15')||!browser.discovery.includes('2 / 3'))throw Error('Fresh public observation/graphics failed');
const production=await json('assets/production/seven-zones-v3/production-report.json');if(production.packages.length!==9||!production.published)throw Error('New art has not been published');
for(const pack of production.packages){if(await sha(pack.runtime)!==pack.sha256||await sha(pack.sourceRuntime)!==pack.sha256)throw Error('Published and authored packages differ: '+pack.id);}
const delivery=await json('output/runtime-delivery-verification.json');if(!delivery.allPassed||delivery.files.length!==25)throw Error('Runtime HTTP delivery incomplete');
for(const item of delivery.files)if(await sha(item.file)!==item.sha256)throw Error('Runtime changed after HTTP check: '+item.file);
const publicAccess=await json('output/public-access-verification.json');if(!publicAccess.passed||publicAccess.checkedAt<(await json('output/game15-publication.json')).committedAt)throw Error('Public protocol check predates the release');
const manifest=await json('assets/production/manifest.json');if(manifest.version!=='0.15.0'||manifest.assets.length!==134||manifest.coverage.publicDiscoveryAssemblies!==9)throw Error('Asset ledger is not current');
for(const asset of manifest.assets){if(asset.userApproved===true)throw Error('Unreviewed art marked approved: '+asset.id);for(const path of [...asset.sourceFiles||[],...asset.runtimeFiles||[]])await access(new URL(path.replaceAll('\\','/'),root));}
const originals={'assets/production/entrance-lake-v1/entrance-lake-v1.blend':'6dedc2392d9cbd080b2c3dee87f2e85dfbe20ad0c8e534b2945162824ee459a2','assets/park/production-scenery.glb':'02a41c66ef1c2bf1f673f152029a31d467eaaeb94633fbe86dcd6a92dca1ccc1'};
for(const[file,expected]of Object.entries(originals))if(await sha(file)!==expected)throw Error('Original main park source changed: '+file);
const hygiene=await json('output/game15-metadata-audit.json');if(hygiene.needsReview||!hygiene.allBytesUnchanged||hygiene.total<88)throw Error('Deliverable metadata audit incomplete');
for(const file of ['output/game15-update-text-audit.json','output/game15-readme-text-audit.json','output/game15-index-text-audit.json'])if((await json(file)).suspicious_total)throw Error('Text hygiene review pending');
const report={version:'0.15.0',createdAt:new Date().toISOString(),stage:'integrated-under-review',visualApproved:false,
  regression:{passed,failed,log:'output/game15-final-tests.txt'},
  art:{report:'assets/production/seven-zones-v3/production-report.json',packages:production.packages.map(p=>({id:p.id,runtime:p.runtime,bytes:p.bytes,triangles:p.triangles,sha256:p.sha256})),sourceCredit:'assets/production/seven-zones-v3/materials/sources.json',styleReview:'pending'},
  gameplay:{normalUiStoriesCompleted:9,originalPassportExperiences:42,report:'output/realm15-browser-verification.json',allUiMechanisms:['observe','sequence','choice','timing'],privateProgress:true},
  publicReleaseBrowser:browser,publicProtocol:publicAccess,
  corrections:{forestHero:'Rebuilt hollow trunk, branching, roots and bark ridges after actual image review.',indoorLighting:'Existing practical fixture pool remains at 8; indoor fixtures now stay on by day.',discoveryFeedback:'Fresh observation image verifies combat burst suppression on discovery success.',travelHint:'Discovery destinations show their actual E/I instructions.',physics:'919 small authored solids share client/server movement; roads, old targets and minecart route verified.'},
  delivery:{files:delivery.files.length,allPassed:true,report:'output/runtime-delivery-verification.json',compression:'output/runtime-compression.json'},
  ledger:{assetTypes:134,counts:manifest.assets.reduce((r,a)=>(r[a.stage]=(r[a.stage]||0)+1,r),{}),file:'assets/production/manifest.json'},
  hygiene:{report:'output/game15-metadata-audit.json',images:hygiene.total,bytesPreserved:hygiene.allBytesUnchanged,confirmedAiFields:hygiene.confirmedAiMetadataFields,limits:hygiene.limits},
  originals:Object.entries(originals).map(([file,sha256])=>({file,sha256,unchanged:true})),
  publication:'output/game15-publication.json',
  limits:['No 20-device classroom load or performance acceptance; browser figures are from one host.','Public routing was tested through the hosting computer; different mainland ISPs still require actual classmates.','Art remains under review; formal 20 characters, wardrobe and all continuous ride queues are not complete.','The existing nonfatal X4122 precision warning in earlier QA is retained in its report.','Nine discovery stories supplement the existing park stamps rather than being counted as nine new full rides.']};
await writeFile(new URL('output/game15-integration-verification.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({version:report.version,passed,failed,stories:9,models:25,assetTypes:134,originalsPreserved:true,publicUrl:publicAccess.publicUrl,stage:report.stage}));
