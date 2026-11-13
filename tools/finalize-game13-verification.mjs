import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const root=new URL('../',import.meta.url),json=async file=>JSON.parse(await readFile(new URL(file,root),'utf8'));
const sha=async file=>createHash('sha256').update(await readFile(new URL(file,root))).digest('hex');
const logs={match:'output/quidditch13-final-browser-log.txt',playerShot:'output/quidditch13-player-shot-browser-log.txt',layers:'output/world13-layers-browser-log.txt',train:'output/train13-final-browser-log.txt',broom:'output/broom13-final-browser-log.txt',coreUI:'output/game13-final-ui-browser-log.txt',entry:'output/game13-entry-browser-log.txt'};
const browser={};
for(const [key,file] of Object.entries(logs)){
  const log=(await readFile(new URL(file,root),'utf8')).replaceAll('\r\n','\n'),match=log.match(/### Result\n([^\n]+)/);
  if(!match)throw Error(`No successful browser result: ${file}`);
  browser[key]=JSON.parse(match[1]);await writeFile(new URL(`output/game13-${key}-browser.json`,root),JSON.stringify(browser[key],null,2)+'\n');
}
const tests=await readFile(new URL('output/game13-final-tests.txt',root),'utf8'),passed=Number(tests.match(/ℹ pass (\d+)/)?.[1]),failed=Number(tests.match(/ℹ fail (\d+)/)?.[1]);
if(!passed||failed!==0)throw Error('Final regression checks did not pass');
const master='assets/production/entrance-lake-v1/entrance-lake-v1.blend',masterHash=await sha(master);
if(masterHash!=='6dedc2392d9cbd080b2c3dee87f2e85dfbe20ad0c8e534b2945162824ee459a2')throw Error('Original entrance/lake master changed');
const delivery=await json('output/runtime-delivery-verification.json');if(!delivery.allPassed)throw Error('Model delivery verification failed');
for(const item of delivery.files)if(await sha(item.file)!==item.sha256)throw Error(`Model changed after delivery verification: ${item.file}`);
if(browser.broom.thirdPersonOverlay!=='false'||browser.broom.landingOverlay!=='false'||browser.broom.authored!=='Blender')throw Error('The broom regression is not verified');
const evidence=['output/world-zone-qa.json','output/expanded-rides-browser.json','output/submarine-browser-verification.json','output/booths13-browser-qa.json'];
for(const file of evidence)await json(file);
const report={version:'0.13.0',createdAt:new Date().toISOString(),stage:'playable-first-pass-under-review',visualApproved:false,regression:{passed,failed,log:'output/game13-final-tests.txt'},browserResults:browser,evidence,originalMaster:{file:master,sha256:masterHash,unchanged:true},delivery:{verifiedFiles:delivery.files.length,allPassed:true,report:'output/runtime-delivery-verification.json'},limits:['Twenty-device classroom performance has not been measured.','Characters remain the authorized skeleton placeholder; wardrobe remains planned.','New zones and models still need art review and further refinement; legacy highland/relic art is not all replaced.','Internal QA PNG metadata audit remains pending because the required local service was unavailable and its startup was blocked; no cleanup is claimed.']};
await writeFile(new URL('output/game13-integration-verification.json',root),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({version:report.version,passed,failed,masterUnchanged:true,verifiedModels:delivery.files.length,stage:report.stage}));
