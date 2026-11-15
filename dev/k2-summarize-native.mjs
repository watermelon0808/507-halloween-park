import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const sha=b=>createHash('sha256').update(b).digest('hex');
const names={
 baseline:'output/K2-jump-native-K1-baseline.txt',
 firstCandidate:'output/K2-jump-native-third-person.txt',
 observedBacklog:'output/K2-jump-native-observed-alone.txt',
 memoryThirdPerson:'output/K2-jump-native-memory-third-person.txt',
 memoryFirstPerson:'output/K2-jump-native-memory-first-person.txt',
 finalThirdPerson:'output/K2-jump-native-final-third-person.txt',
 controlsBeforeExplicitDescent:'output/K2-native-memory-wan-controls-before-landing-descent.txt',
 controls:'output/K2-native-memory-wan-controls.txt',
};
const observations={};
for(const [name,file] of Object.entries(names)){
 const bytes=await fs.readFile(file),lines=bytes.toString('utf8').split(/\r?\n/),i=lines.indexOf('### Result');assert.ok(i>=0,file);const r=JSON.parse(lines[i+1]);
 observations[name]={rawLocalFile:file,rawSha256:sha(bytes),rawBackedUp:false,before:r.before,after:r.after,summary:r.summary,ready:r.ready,error:r.error,notice:r.notice,checkpoints:r.checkpoints,errors:r.errors,consoleErrors:r.consoleErrors,qaLeft:r.qaLeft,scope:r.scope};
}
const checks=[];
function check(id,passed){checks.push({id,passed:!!passed});}
for(const name of ['memoryThirdPerson','memoryFirstPerson','finalThirdPerson']){
 const r=observations[name],s=r.summary,p=r.after.prediction;
 check(name+'-visible-jump',s.firstVisibleRiseDelayMs>0&&s.firstVisibleRiseDelayMs<500&&s.maximumCameraRise>1);
 check(name+'-no-repeated-busy-notices-or-walk-lift',s.busyNotices===0&&s.walkLiftEdges===0);
 check(name+'-correlated-acknowledgement',s.jumpRequests>0&&p.jumpConfirmations===s.jumpRequests&&p.jumpTimeouts===0&&p.pendingJumpRequestId===null);
 check(name+'-no-large-backward-frame',s.maxBackwardStep<.1&&s.maxCameraBackwardStep<.1);
 check(name+'-no-browser-errors-and-QA-left',r.errors.length===0&&r.consoleErrors.length===0&&r.qaLeft);
}
check('native-first-person-selected',observations.memoryFirstPerson.before.firstPerson===true);
check('native-third-person-selected',observations.finalThirdPerson.before.firstPerson===false);
const controls=observations.controls;
check('native-flight-cast-land-jump-cycle',controls.ready&&!controls.error&&controls.qaLeft&&controls.checkpoints.some(p=>p.mode==='fly')&&controls.checkpoints.some(p=>p.action?.element==='fire')&&controls.checkpoints.at(-1).mode==='walk');
check('native-reticle-subpixel-and-no-sprint-backstep',controls.summary.maxReticleCentreError<1&&controls.summary.maxSprintBackwardStep<.1);
const publication=await fs.readFile('.runtime/world-v1-published/20261115K2/publication.json');
const report={build:'20261115K2',checkedAt:new Date().toISOString(),passed:checks.every(c=>c.passed),checks,publicationSha256:sha(publication),sourcePatches:JSON.parse(publication).sourcePatches,observations,
 limits:['Only the final third-person run was repeated after adding the close-during-decode guard. The two prior successful perspective runs used the same memory codec without this close guard; both are retained rather than relabelled as fresh runs.',
 'Public HTML origin and actual native public WSS from the host PC; scenery/code/API routed to loopback. Not a public cold-load or independent mainland/Hong Kong device test.',
 'Checks cover repeated-jump visibility, request acknowledgements, notice spam and large backward steps in the sampled runs. They do not establish full movement stability or sustained frame-rate acceptance.',
 'Turning/stopping observation still includes about 1.06 metres of stop drift and transient flight correction. Complex third-person rendering still has long frames.',
 'Raw CLI transcripts remain locally with their SHA256; this compact report preserves measured results, failures and limits. Original K and K1 remain immutable.'],
 formalRelease:false,userVisualApproval:false,fullMovementStabilityAccepted:false,fullWorldAcceptance:false,twentyDeviceCapacityAccepted:false};
await fs.writeFile('output/K2-native-jump-verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,checks:checks.length,final:observations.finalThirdPerson.summary,stopDrift:controls.summary.stopDrift}));
if(!report.passed)process.exitCode=1;
