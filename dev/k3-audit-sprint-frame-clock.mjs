import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {readNativeTranscript} from './k3-extract-motion-metrics.mjs';

// This audits an existing capture. It does not connect to a browser or server.
const root=path.resolve(import.meta.dirname,'..');
const input=process.argv[2]??'output/K3-native-K3-local-round1.txt';
const publication=process.argv[3]??'.runtime/world-v1-published/20261115K3';
const output=process.argv[4]??'output/K3-sprint-frame-clock-audit-verification.json';
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=await fs.readFile(path.resolve(root,input));
const run=readNativeTranscript(raw.toString('utf8'));
const frames=run.frames.filter(f=>f.phase==='sprint-jump');
const states=run.states.filter(s=>s.phase==='sprint-jump');
const pairs=frames.slice(1).map((b,i)=>{const a=frames[i],dt=(b.at-a.at)/1000,dx=b.p[0]-a.p[0],dz=b.p[2]-a.p[2],distance=Math.hypot(dx,dz);return{a,b,dt,dx,dz,distance,rafBudgetExtra:distance-8*dt};});
const worst=pairs.reduce((a,b)=>b.rafBudgetExtra>a.rafBudgetExtra?b:a);
const before=states.filter(s=>s.at<=worst.a.at).at(-1);
const after=states.find(s=>s.at>=worst.b.at);
assert.ok(before&&after,'Need sampled prediction states bracketing the worst RAF pair');
const nearby=states.filter(s=>s.at>=before.at&&s.at<=after.at);
const counterKeys=['hardSnaps','presentationClamps','boundedCorrections','jumpPredictions','jumpConfirmations','jumpRejections','jumpTimeouts','pendingJumpRequestId','latestAuthorityMotionEdgeSeq','latestAuthorityMotionEdgeAt','acknowledgedEdgeMark','correctionDistance','remainingDisplayError','timelineRebases','edgeTimelineRebases','requestedTime','stateUpdatedAt','lastReplaySteps','lastAdvanceSteps'];
const sample=s=>({at:s.at,p:s.p,velocity:s.velocity,action:s.action??null,grounded:s.grounded,blocked:s.blocked??null,heap:s.heap,prediction:Object.fromEntries(counterKeys.map(k=>[k,s.prediction[k]]))});
const actualDt=after.prediction.requestedTime-before.prediction.requestedTime;
const actualZ=after.p.z-before.p.z;
const statePairs=states.slice(1).map((b,i)=>{const a=states[i],dt=b.prediction.requestedTime-a.prediction.requestedTime;return{fromAt:a.at,toAt:b.at,requestedTimeDeltaSeconds:dt,deltaZ:b.p.z-a.p.z,residualToConstant8mpsMeters:b.p.z-a.p.z+8*dt,firstAction:a.action??null,lastAction:b.action??null};});

// A hypothesis, not a recovered clock: absent per-RAF simulation times, solve
// the times which a constant 8m/s trajectory would need to match each position.
const trace=frames.filter(f=>f.at>=before.at&&f.at<=after.at).map((f,i,a)=>({rafAt:f.at,body:f.p,impliedSimulationTime:before.prediction.requestedTime+(before.p.z-f.p[2])/8,rafDeltaMs:i?f.at-a[i-1].at:null,impliedSimulationDeltaMs:i?(a[i-1].p[2]-f.p[2])/8*1000:null}));
const frozenPath=path.resolve(root,publication),motionBytes=await fs.readFile(path.join(frozenPath,'src/world-v1/motion.js')),rulesBytes=await fs.readFile(path.join(frozenPath,'src/world-v1/game-rules.js'));
const {createWorldPlayer}=await import(pathToFileURL(path.join(frozenPath,'src/world-v1/game-rules.js')));
const {createWorldPrediction}=await import(pathToFileURL(path.join(frozenPath,'src/world-v1/motion.js')));
const prediction=createWorldPrediction(),p=createWorldPlayer('clock-trace','Clock trace',before.prediction.requestedTime,before.p),age=(6-before.velocity.y)/16,effectAt=before.prediction.requestedTime-age;
p.velocity={...before.velocity};p.grounded=before.grounded;
p.action={id:'reconstructed-jump',actorId:p.id,kind:'jump',requestId:before.prediction.pendingJumpRequestId,startAt:effectAt-.12,effectAt,recoverAt:effectAt+.75,endAt:effectAt+.89,origin:{...before.p,y:before.p.y-(6*age-8*age*age)}};
prediction.receive(p,{colliders:[]});
let previous=trace[0],maxReplayResidual=0;
const replay=[];
for(const [i,row] of trace.entries()){
 const state=prediction.advance({seq:i+1,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:true},row.impliedSimulationTime,Math.max(0,(row.rafAt-previous.rafAt)/1000),{colliders:[]});
 const shown=prediction.presentation(),zResidual=shown.z-row.body[2];
 maxReplayResidual=Math.max(maxReplayResidual,Math.abs(zResidual));
 replay.push({rafAt:row.rafAt,simulationTime:state.updatedAt,p:shown,zResidualToRecordedMeters:zResidual});previous=row;
}
assert.ok(maxReplayResidual<.00001,'Legal constant-speed replay must reproduce the misleading RAF-budget excess');
assert.equal(prediction.stats().hardSnaps,0);assert.equal(prediction.stats().presentationClamps,0);
const report={schemaVersion:1,completed:true,createdAt:new Date().toISOString(),scope:'Read-only historical native capture audit and a tiny in-process solver trace. No browser, server, network or stable runtime edits.',input:{file:input,sha256:sha(raw),build:run.before?.build,embeddedSourceSha256:null},replaySources:{publication,gameRulesSha256:sha(rulesBytes),motionSha256:sha(motionBytes),historicalCandidate:true,doesNotValidateCurrentSkinFix:true},
 worstRafPair:{fromAt:worst.a.at,toAt:worst.b.at,rafDeltaSeconds:worst.dt,from:worst.a.p,to:worst.b.p,delta:{x:worst.dx,y:worst.b.p[1]-worst.a.p[1],z:worst.dz},horizontalMeters:worst.distance,extraAgainstRaf8mpsBudgetMeters:worst.rafBudgetExtra,direction:'forward along -Z, not reversal',cameraDeltaZ:worst.b.camera[2]-worst.a.camera[2],cameraQuaternionUnchanged:worst.a.q.every((v,i)=>Math.abs(v-worst.b.q[i])<1e-12)},
 bracketingSamples:{before:sample(before),after:sample(after),actualRequestedTimeDeltaSeconds:actualDt,simulationDeltaZ:actualZ,residualToConstant8mpsMeters:actualZ+8*actualDt,heapDropBytes:before.heap-after.heap,sampledStatePairs:statePairs},
 interpretation:{classification:'Strong evidence for RAF timestamp versus actual game-clock scheduling mismatch, with a real rendering pause. Per-frame causality still requires the next capture.',authorityHardSnapObserved:false,actionRestartOrEndObserved:false,edgeAnchorChangeObserved:false,clampCounterChangeObserved:false,why:['The same correlated jump request and the same held-motion edge span both sides of the worst pair.','The bracketing actual simulation timestamps and position obey 8m/s to micrometre rounding; hard-snap, presentation-clamp and bounded-correction counters do not increase.','The apparent 37.4ms/.7656m interval is followed by a 95.8ms/.1600m interval. A legal two-clock trace recreates this without authority packets or correction.','Heap drops by about163MB across the window. This supports a GC pause but does not by itself prove its exact timing.','client.frame(t) uses RAF t for frameTimer but now() calls performance.now() for motion simulation. The recorder stores t, not callback execution time.'],limits:['Neither actual per-RAF requestedTime nor callback execution time was captured. Inferred times below are a constant-speed hypothesis, not independent timing observations.','Sampled correctionDistance is a last-value gauge at about5Hz; an unobserved temporary correction cannot be excluded solely from this gauge.','A genuine long render pause remains visible jank even when motion speed is legal. This report does not pass smoothness or final K3 acceptance.']},
 minimalTrace:{purpose:'Shows that these RAF-only speed alarms can occur in unchanged frozen physics without any authority correction, action restart or edge-anchor change.',timeSource:'Derived from the constant-speed hypothesis; not a recovered native event trace.',reconstructedVerticalAction:'Jump origin.y/effectAt derived from sampled y/vY; horizontal origin is not used by the solver.',frames:trace,replay,maxZResidualMeters:maxReplayResidual,predictorCounters:prediction.stats()},
 nextCapture:{perRaf:['rafAt','observedAt=performance.now() without calling worldClock.now()','actor.position','prediction.presentation()','predicted.position/velocity/updatedAt','prediction.stats() including requestedTime/counters','predicted.action id/kind/requestId/startAt/effectAt/recoverAt/endAt','grounded/blocked','worldClock.stats()'],decision:'Compare body displacement with requestedTime delta, callback observedAt delta and RAF delta independently. If only RAF delta mismatches, diagnose scheduling. If requestedTime jumps beyond callback time, inspect clock.observe/ping. If display residual jumps with fixed times, inspect authority replay/clamps.',stillRequiresNewNativeRun:true},finalGameAccepted:false};
await fs.writeFile(path.resolve(root,output),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({output,worst:report.worstRafPair,bracketResidualMeters:actualZ+8*actualDt,heapDropBytes:before.heap-after.heap,replayMaxZResidualMeters:maxReplayResidual,finalGameAccepted:false}));
