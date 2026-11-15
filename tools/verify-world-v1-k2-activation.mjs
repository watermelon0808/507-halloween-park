import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const sha=b=>createHash('sha256').update(b).digest('hex'),read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
const pointer=await read('.runtime/world-v1-local-current.json'),tunnel=await read('.runtime/world-v1-k-tunnel.json');
assert.equal(pointer.build,'20261115K2');assert.equal(tunnel.build,pointer.build);assert.equal(tunnel.ready,true);
const publicationBytes=await fs.readFile(pointer.relativeRoot+'/publication.json'),publication=JSON.parse(publicationBytes);
assert.equal(pointer.reportSha256,sha(publicationBytes));assert.equal(publication.files.length,777);
for(const row of publication.sourcePatches)assert.equal(sha(await fs.readFile(row.file)),row.sha256,row.file);
const html=await(await fetch(tunnel.localOrigin+'/public/world-v1.html')).text();assert.ok(html.includes(pointer.build));
const invite=await(await fetch(tunnel.localOrigin+'/assets/world-v1/preview/access.json')).json();assert.equal(new URL(tunnel.gameUrl).searchParams.get('v'),pointer.build);assert.equal(new URL(tunnel.gameUrl).searchParams.get('room'),'CLASS507');assert.equal(invite.publicOrigin,tunnel.publicOrigin);assert.equal(invite.qrRoom,'CLASS507');
const evidence={};
for(const [id,file] of Object.entries({native:'output/K2-native-jump-verification.json',publicProtocol:'output/K2-public-protocol-verification.json',frozen:'output/K2-final-freeze-review-verification.json',contract:'output/K2-jump-final-contract-review-verification.json',gateway:'output/K2-gateway-state-allowlist-verification.json'})){
 const bytes=await fs.readFile(file),r=JSON.parse(bytes);assert.equal(r.passed,true,file);evidence[id]={file,sha256:sha(bytes),checks:r.checks.length};
}
const log=await fs.readFile('output/K2-full-tests-final.log'),text=log.toString('utf8'),passed=Number(text.match(/^# pass (\d+)$/m)?.[1]),failed=Number(text.match(/^# fail (\d+)$/m)?.[1]);assert.equal(passed,1011);assert.equal(failed,0);assert.match(text,/^# skipped 0$/m);
const native=await read(evidence.native.file);assert.equal(native.publicationSha256,sha(publicationBytes));
const report={build:pointer.build,checkedAt:new Date().toISOString(),passed:true,publicationSha256:sha(publicationBytes),files:publication.files.length,bytes:publication.bytes,publicUrl:tunnel.gameUrl,tunnelPid:tunnel.pid,publicOriginPreserved:tunnel.publicOrigin==='https://you-screening-clocks-gently.trycloudflare.com',sourcePatches:publication.sourcePatches,regression:{passed,failed,skipped:0,log:'output/K2-full-tests-final.log',sha256:sha(log)},evidence,nativeRepeatedJumpAcceptedInSample:true,fullMovementStabilityAccepted:false,fullFrameRateAccepted:false,independentNetworksVerified:false,fullWorldAcceptance:false,formalRelease:false,userVisualApproval:false,newLfsObjects:0,scope:'Actual native public WSS controls from host PC, loopback large-asset/code/API loads, public protocol and immutable snapshot review. Does not establish independent mainland/HK performance, cold loading, twenty devices or perfect gameplay.'};
await fs.writeFile('output/K2-activation-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,build:report.build,codeTests:passed,publicChecks:evidence.publicProtocol.checks,nativeChecks:evidence.native.checks,originPreserved:report.publicOriginPreserved}));
