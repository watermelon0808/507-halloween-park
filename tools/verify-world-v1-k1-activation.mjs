import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';

const root=path.resolve(import.meta.dirname,'..'),build='20261115K1',relativeRoot='.runtime/world-v1-published/'+build;
const candidate=path.join(root,relativeRoot),base=path.join(root,'.runtime/world-v1-published/20261115K');
const sha=b=>createHash('sha256').update(b).digest('hex');
async function digest(file){const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex');}
async function read(file){return JSON.parse(await fs.readFile(path.join(root,file),'utf8'));}
async function native(file){const raw=await fs.readFile(path.join(root,file),'utf8'),match=raw.match(/^### Result\r?\n([^\r\n]+)/m);assert.ok(match,'Missing browser result');return JSON.parse(match[1]);}
const tapFile='output/K1-full-tests-with-transport.log',tap=await fs.readFile(path.join(root,tapFile),'utf8'),totals={};
for(const key of['tests','pass','fail','cancelled','skipped']){const found=[...tap.matchAll(new RegExp('^# '+key+' (\\d+)$','gm'))];assert.ok(found.length,'Incomplete TAP');totals[key]=Number(found.at(-1)[1]);}
assert.equal(totals.tests,995);assert.equal(totals.pass,totals.tests);for(const key of['fail','cancelled','skipped'])assert.equal(totals[key],0);
const protocol=await read('output/K1-public-protocol-verification.json'),compression=await read('output/K1-public-application-gzip-verification.json');
assert.equal(protocol.passed,true);assert.equal(protocol.checks.length,26);assert.equal(protocol.socketsClosed,true);assert.equal(compression.passed,true);assert.ok(compression.gzipBinaryFrames>0);
assert.ok(compression.socketReadBytes>0&&compression.socketReadBytes<compression.decodedJsonBytes);assert.ok(compression.savedSocketPercent>70);
const browserFile='output/K1-native-application-gzip-browser.txt',browser=await native(browserFile);
assert.equal(browser.ready,true);assert.equal(browser.error,undefined);assert.deepEqual(browser.errors,[]);assert.deepEqual(browser.consoleErrors,[]);assert.equal(browser.qaLeft,true);
assert.equal(browser.jumpCompleted,true);assert.equal(browser.landed.mode,'walk');assert.equal(browser.afterCast.action,null);assert.equal(browser.after.playing,true);assert.equal(browser.after.mode,'walk');assert.equal(browser.cast.action.element,'fire');
assert.ok(browser.summary.maxReticleCentreError<1);assert.ok(browser.summary.maxSprintBackwardStep<.01);assert.ok(browser.transport.binaryFrames>0);assert.equal(browser.transport.error,null);
const earlier=await native('output/K1-native-application-gzip-browser-first-run.txt'),first=await native('output/K1-native-public-origin-browser.txt');
const stopObservations=[first.summary.stopDrift,earlier.summary.stopDrift,browser.summary.stopDrift],fullMovementStabilityAccepted=stopObservations.every(m=>m<=.3);
const baseBytes=await fs.readFile(path.join(base,'publication.json')),baseline=JSON.parse(baseBytes);assert.equal(sha(baseBytes),'0ce1a9cae8c267589b473358b4f2db8c5eed45359fbc32c8fecd19bc3cfbdfce');
const publicationFile=path.join(candidate,'publication.json'),publicationBytes=await fs.readFile(publicationFile),publication=JSON.parse(publicationBytes);
assert.equal(publication.build,build);assert.equal(publication.completed,true);assert.equal(publication.files.length,774);
for(const [directory,records]of[[base,baseline.files],[candidate,publication.files]])for(const row of records){assert.ok(!path.isAbsolute(row.file)&&!row.file.includes('..')&&!row.file.includes('\\'));assert.equal(await digest(path.join(directory,row.file)),row.sha256,'Frozen bytes changed '+row.file);}
for(const row of publication.sourcePatches)assert.equal(await digest(path.join(root,row.file)),row.sha256,'Source changed after tested freeze '+row.file);
const references=[tapFile,browserFile,'output/K1-public-protocol-verification.json','output/K1-public-application-gzip-verification.json','output/K1-network-motion-verification.json','output/K-gateway-ws-verification.json'];
const evidence=[];for(const file of references)evidence.push({file,sha256:await digest(path.join(root,file))});
const report={checkedAt:new Date().toISOString(),build,activationChecksPassed:true,fullMovementStabilityAccepted,allNetworkLagResolved:false,formalRelease:false,userVisualApproval:false,codeRegression:{file:tapFile,...totals},publicProtocolChecks:protocol.checks.length,originalKFilesVerified:baseline.files.length,candidateFilesVerified:publication.files.length,sourcePatches:publication.sourcePatches,native:{file:browserFile,summary:browser.summary,jumpCompleted:true,landingCompleted:true,castCompleted:true,qaLeft:true,errors:browser.errors,scope:browser.scope},allPublicStopObservationsMetres:stopObservations,compression:{file:'output/K1-public-application-gzip-verification.json',decodedJsonBytes:compression.decodedJsonBytes,socketBytes:compression.socketReadBytes,savedPercent:compression.savedSocketPercent},evidence,limits:['Public tests originate from the hosting computer, not independent mainland/Hong Kong devices.','Native operation tests use real public HTML/WSS but loopback scenery/code/API; not a cold-load benchmark.','A public stop observation exceeded1.5m under jitter; stable movement at all network conditions is not accepted.','No20-device capacity, uptime, final art or complete-world collision approval.']};
const previousSeal=path.join(root,'output/K1-publication-preseal.json');try{await fs.writeFile(previousSeal,publicationBytes,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;}
publication.acceptance={codePending:false,nativePending:false,codePassed:totals.pass,publicProtocolChecks:protocol.checks.length,nativeActionsVerified:true,fullMovementStabilityAccepted,allNetworkLagResolved:false,knownPublicStopObservationsMetres:stopObservations,evidence};
const sealed=Buffer.from(JSON.stringify(publication,null,2)+'\n'),temporary=publicationFile+'.'+randomUUID()+'.tmp';await fs.writeFile(temporary,sealed,{flag:'wx'});await fs.rename(temporary,publicationFile);await fs.writeFile(path.join(root,'output/K1-freeze.json'),sealed);
execFileSync(process.execPath,[path.join(root,'tools/select-world-v1-local.mjs'),build,'--previous='+build],{cwd:root,windowsHide:true,stdio:'pipe'});
report.publicationSha256=sha(sealed);report.localPointerUpdated=true;await fs.writeFile(path.join(root,'output/K1-activation-verification.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({activationChecksPassed:true,fullMovementStabilityAccepted,allNetworkLagResolved:false,tests:totals.pass,protocolChecks:protocol.checks.length,candidateFilesVerified:publication.files.length,originalKUnchanged:true,publicStopObservationsMetres:stopObservations}));
