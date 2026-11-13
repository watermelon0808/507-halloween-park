import {readFile,writeFile,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const root=new URL('../',import.meta.url);
const read=file=>readFile(new URL(file,root),'utf8');
const json=async file=>JSON.parse(await read(file));
const sha=async file=>createHash('sha256').update(await readFile(new URL(file,root))).digest('hex');
async function browser(file){
  const match=(await read(file)).replaceAll('\r\n','\n').match(/### Result\n([^\n]+)/);
  if(!match)throw Error(`No successful browser result: ${file}`);
  const result=JSON.parse(match[1]);if(result.errors?.length||result.failed?.length)throw Error(`Browser failures: ${file}`);return result;
}
const log='output/game14-final-tests.txt',tests=await read(log),passed=Number(tests.match(/ℹ pass (\d+)/)?.[1]),failed=Number(tests.match(/ℹ fail (\d+)/)?.[1]);
if(!passed||failed!==0)throw Error('Final regression did not pass');
const browserLogs={release:'output/release14-final-browser-log.txt',mapFocus:'output/release14-map-focus-browser-log.txt',broom:'output/root14-broom-final-browser-log.txt',buffer:'output/root14-buffer-browser-log.txt',dialogue:'output/root14-dialogue-browser-log.txt'};
const browserResults={};for(const[key,file]of Object.entries(browserLogs))browserResults[key]=await browser(file);
if(!browserResults.release.version.includes('0.14')||browserResults.release.models.length!==14)throw Error('Final startup does not contain the full current model set');
if(browserResults.broom.space.guideOpen||browserResults.broom.space.height<=2.6||browserResults.broom.state.broomOverlay!=='false')throw Error('Broom focus or landing regression');
if(browserResults.mapFocus.focus!=='world'||browserResults.mapFocus.guideOpen||browserResults.mapFocus.jumpHeight<=.25)throw Error('Walking jump after map travel did not resume');
if(browserResults.buffer.gap<0||browserResults.buffer.gap>.1)throw Error('Queued spell did not respect continuous recovery');
if(!browserResults.dialogue.dialogue.talking||!browserResults.dialogue.closed)throw Error('NPC dialogue feedback not verified');
const missions=await json('output/missions14-browser-verification.json');
for(const id of['sky','underground','anime'])if(!missions[id].completed)throw Error(`Representative mission not completed: ${id}`);
const originals={
  'assets/production/entrance-lake-v1/entrance-lake-v1.blend':'6dedc2392d9cbd080b2c3dee87f2e85dfbe20ad0c8e534b2945162824ee459a2',
  'assets/park/production-scenery.glb':'02a41c66ef1c2bf1f673f152029a31d467eaaeb94633fbe86dcd6a92dca1ccc1'
};
for(const[file,expected]of Object.entries(originals))if(await sha(file)!==expected)throw Error(`Original modified: ${file}`);
const delivery=await json('output/runtime-delivery-verification.json');if(!delivery.allPassed||delivery.files.length!==25)throw Error('All runtime models must pass delivery validation');
for(const item of delivery.files)if(await sha(item.file)!==item.sha256)throw Error(`Runtime changed after HTTP verification: ${item.file}`);
const production=await json('assets/production/seven-zones-v2/production-report.json');
for(const pack of production.packages)if(await sha(pack.runtime)!==pack.sha256)throw Error(`Zone report stale: ${pack.id}`);
const manifest=await json('assets/production/manifest.json');if(manifest.version!=='0.14.0')throw Error('Asset ledger is not current');
for(const item of manifest.assets){for(const file of[...(item.sourceFiles||[]),...(item.runtimeFiles||[])])await access(new URL(file.replaceAll('\\','/'),root));}
const metadataReports=['output/zones14-metadata-audit.json','output/game14-additional-metadata-audit.json'],metadata=[];
for(const file of metadataReports){const report=await json(file);if(report.needsReview||!report.allBytesUnchanged)throw Error(`Metadata review pending: ${file}`);metadata.push({file,images:report.total,confirmedAiMetadataFields:report.confirmedAiMetadataFields,allBytesUnchanged:report.allBytesUnchanged});}
const textReports=['output/game14-index-text-audit.json','output/game14-readme-text-audit.json','output/game14-update-text-audit.json'];
for(const file of textReports)if((await json(file)).suspicious_total)throw Error(`Text hygiene review pending: ${file}`);
const report={
  version:'0.14.0',createdAt:new Date().toISOString(),stage:'playable-regional-representatives-under-review',visualApproved:false,
  regression:{passed,failed,log},browserLogs,browserResults,
  representativeMissions:{report:'output/missions14-browser-verification.json',normalUiFullCompletions:['sky','underground','anime'],otherRegions:'Rules, authored layout, entry and representative visuals verified; no claim that all seven completed a new full normal-UI playthrough.'},
  followupFindings:{
    shallowLakeBasin:{status:'resolved',evidence:['output/lake-basin-v2-ray-verification.json','output/final14-browser-verification.json']},
    firstPersonBroomHands:{status:'resolved with final real browser screenshots',evidence:['output/root14-broom-final-browser-log.txt','output/playwright/root14-broom-fp-corrected.png','output/playwright/root14-broom-casting-open.png']},
    spaceAfterMap:{status:'resolved with keyboard ascent and immediate walking jump after travel',evidence:['output/root14-broom-final-browser-log.txt','output/release14-map-focus-browser-log.txt']},
    cancelledSpellAtOldLocation:{status:'resolved; actor-scoped cancellation and regression',evidence:['tests/element-feedback.test.mjs',log]},
    minecartGripCoordinates:{status:'resolved in code and rotating-frame regression; see optional final browser supplement',evidence:['tests/hand-grip-frame.test.mjs',log]}
  },
  evidence:['output/zones14-final-tests.txt','output/outer-park-browser-verification.json','output/legacy-adventure-browser-verification.json','output/world-details-browser-verification.json','output/skeleton-browser-verification.json','output/final14-browser-verification.json','output/ride-boarding-source-inventory.json'],
  originals:Object.entries(originals).map(([file,sha256])=>({file,sha256,unchanged:true})),
  delivery:{verifiedFiles:delivery.files.length,allPassed:true,report:'output/runtime-delivery-verification.json',compression:'output/runtime-compression.json'},
  assetLedger:{file:'assets/production/manifest.json',assetTypeCount:manifest.assets.length,counts:manifest.assets.reduce((r,a)=>(r[a.stage]=(r[a.stage]||0)+1,r),{})},
  hygiene:{imageReports:metadata,textReports,action:'Read-only audit; no confirmed AI-specific fields required removal. Pixels, normal tool and author metadata preserved. No statistical rewrite.',limits:'C2PA tool unavailable; no claim of exhaustive C2PA, secret-key or pixel-watermark inspection.'},
  server:await(await fetch('http://localhost:8787/api/info')).json(),
  limits:['All new art remains under review, not user approved.','Formal 20-character roster and custom wardrobe remain planned.','18 ride entrances and bases are authored; complete continuous queues, gates and accessibility routes are not finished for every ride.','No 20-device classroom load or performance acceptance test; screenshots and measurements are from one local machine.','No public hosting; this release is for local and LAN classroom play.','Earlier QA has a recorded nonfatal WebGL precision warning; final fresh release page had no errors or warnings.']
};
const minecartFile='output/minecart14-grip-browser-verification.json',minecart=await json(minecartFile);
if(!minecart.firstPerson?.actualHandleContactPassed)throw Error('Real minecart handrail contact is not yet verified');
report.minecartFinalBrowserSupplement={file:minecartFile,result:minecart};
report.followupFindings.minecartGripCoordinates={status:'resolved; authored handrail and real normal-UI contact verified',evidence:['tests/hand-grip-frame.test.mjs','tests/seven-zone-world.test.mjs','output/minecart14-handrail-geometry-tests.txt',minecartFile]};
await writeFile(new URL('output/game14-integration-verification.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({version:report.version,passed,failed,models:delivery.files.length,assetTypes:manifest.assets.length,originalsUnchanged:true,metadataImages:metadata.reduce((n,r)=>n+r.images,0),stage:report.stage}));
