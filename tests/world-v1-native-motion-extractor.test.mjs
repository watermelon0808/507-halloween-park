import test from 'node:test';
import assert from 'node:assert/strict';
import {readNativeTranscript,extractMotionMetrics} from '../dev/k3-extract-motion-metrics.mjs';

const p=(x=0,y=4,z=0)=>({x,y,z}),frame=(at,phase,position)=>({at,phase,p:[position.x,position.y,position.z]}),state=(at,phase,more={})=>({at,phase,p:p(),velocity:{x:0,y:0,z:0},mode:'walk',grounded:true,yaw:0,prediction:{jumpPredictions:0,jumpConfirmations:0,jumpRejections:0,jumpTimeouts:0,pendingJumpRequestId:null},...more});
const run=more=>({before:{build:'20261115K3',at:-1,p:p(),prediction:{jumpPredictions:0,jumpConfirmations:0,jumpRejections:0,jumpTimeouts:0}},frames:[],states:[],notices:[],errors:[],qaLeft:true,...more});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('large displacement during a long frame is separated from a genuine time-budget excess',()=>{
 const r=extractMotionMetrics(run({frames:[frame(0,'sprint-jump',p()),frame(100,'sprint-jump',p(0,4,-.8)),frame(116,'sprint-jump',p(0,4,-1.6))],states:[state(0,'sprint-jump'),state(116,'sprint-jump')]})),m=r.phaseMetrics[0];
 near(m.maxTotalStepMeters,.8);near(m.maxHorizontalExcessMeters,.672);assert.equal(m.absoluteHalfMetreDetectorFalsePositiveCount,1);near(m.largestLegalLongFrameStep.dtSeconds,.1);near(m.largestHorizontalExcess.dtSeconds,.016);assert.equal(m.excessAbove10cmFrames,1);
});

test('stop displacement uses its documented post-release marker and keeps vertical jumping separate',()=>{
 const r=extractMotionMetrics(run({frames:[frame(100,'sprint-jump',p(0,4,-.8)),frame(116,'stop-after-jump',p(0,5,-.9)),frame(132,'stop-after-jump',p(0,4.5,-.93)),frame(148,'stop-after-jump',p(0,4,-.94))],states:[state(116,'stop-after-jump',{action:'jump',grounded:false}),state(148,'stop-after-jump')]})),stop=r.stops[0];
 assert.equal(stop.strictKeyUpAt,null);assert.equal(stop.strictKeyUpDisplacementMeters,null);near(stop.maxHorizontalExcursionFromFirstStopFrameMeters,.04);near(stop.preMarkerFrame.displacementToFirstStopFrameMeters,.1);near(stop.verticalEndpointChangeMeters,-1);assert.equal(stop.verticalIsNotCountedAsStopSlide,true);assert.equal(r.jump.jumpActionSamples,1);
});

test('string action samples and jump counters are parsed without pretending UI observations are wire rejections',()=>{
 const r=extractMotionMetrics(run({frames:[frame(0,'idle',p()),frame(400,'idle',p())],states:[state(0,'idle',{action:'jump',prediction:{jumpPredictions:2,jumpConfirmations:1}}),state(200,'idle'),state(400,'idle',{action:'jump',prediction:{jumpPredictions:2,jumpConfirmations:2}})],notices:[{at:300,text:'当前动作尚未结束。'},{at:300,text:'当前动作尚未结束。'}]}));
 assert.equal(r.jump.locallyPredictedAttempts,2);assert.equal(r.jump.confirmedAttempts,2);assert.equal(r.jump.observedJumpSegments,2);assert.equal(r.jump.uniqueActionIds,null);assert.equal(r.busy.observedUiMutationCount,2);assert.equal(r.busy.uniqueExactUiObservations,1);assert.equal(r.busy.wireBusyRejectionCount,null);
});

test('ticket input directions and blocked gravity expose old skin behavior without passing the old source',()=>{
 const point=p(9.057437445494593,4.913502202842096,1.4607951063898088),yaw=-2.9125500000000017,r=extractMotionMetrics(run({afterWallBeforeAway:{at:300,p:point},afterFlight:{at:900,p:p(10,4,7)},frames:[frame(100,'wall-slide',point),frame(300,'wall-slide',point),frame(500,'walk-away-from-wall',point),frame(900,'walk-away-from-wall',p(10,4,7))],states:[state(100,'wall-backpedal',{p:point,yaw}),state(200,'wall-slide',{p:point,yaw,grounded:false,blocked:'arch',velocity:{x:0,y:-30,z:0}}),state(300,'wall-slide',{p:point,yaw,grounded:false,blocked:'arch',velocity:{x:0,y:-30,z:0}}),state(500,'walk-away-from-wall',{p:point,yaw}),state(900,'walk-away-from-wall',{p:p(10,4,7),yaw})]}),{sourceContext:{gameRulesSha256:'old'},referenceGameRulesSha256:'new'});
 const directions=r.wall.phaseDirections;assert.ok(directions[0].projectionOnTicketStreetOutwardNormal<0);assert.ok(directions[1].projectionOnTicketStreetOutwardNormal<0);assert.ok(directions[2].projectionOnTicketStreetOutwardNormal>.97);near(r.wall.exit.outwardMetresAlongPositiveZ,7-point.z);assert.equal(r.blockedGravityAccumulation.sampleIntervals,1);near(r.blockedGravityAccumulation.observedDurationSeconds,.1);assert.equal(r.blockedGravityAccumulation.worstVerticalVelocity,-30);assert.equal(r.acceptance.finalGameAccepted,false);assert.equal(r.acceptance.requiresNewMovementRun,true);
 assert.deepEqual(readNativeTranscript('\ufeff### Result\n{"ok":true}\n### Ran code\n'),{ok:true});
});

test('exact stop starts at the final WASD key-up, including displayed movement before the stop marker',()=>{
 const captured=(at,sampleAt,phase,z,y=4)=>({...frame(at,phase,p(0,y,z)),sampleAt});
 const key=(at,type,code,z)=>({at,phase:'sprint-jump',type,code,repeat:false,trusted:true,p:[0,5,z]});
 const r=extractMotionMetrics(run({
  phaseMarkers:[{at:0,phase:'sprint-jump'},{at:130,phase:'stop-after-jump'}],
  keyEvents:[key(1,'keydown','KeyW',0),key(2,'keydown','KeyD',0),key(110,'keyup','KeyW',-.8),key(120,'keyup','KeyD',-1),key(122,'keyup','ShiftLeft',-1),key(123,'keyup','Space',-1)],
  frames:[captured(80,100,'sprint-jump',-.8),captured(100,125,'sprint-jump',-1.3,4.9),captured(140,150,'stop-after-jump',-1.5,4.5),captured(160,170,'stop-after-jump',-1.6)],
 })),stop=r.stops[0];
 near(stop.strictKeyUpAt,120);near(stop.strictKeyUpDisplacementMeters,.6);near(stop.strictKeyUpEndpointDriftMeters,.6);near(stop.strictKeyUpVerticalEndpointChangeMeters,-1);near(stop.maxHorizontalExcursionFromFirstStopFrameMeters,.1);assert.equal(stop.strictKeyUpEvidence.code,'KeyD');assert.equal(stop.strictKeyUpEvidence.measuredFrames,3);assert.equal(stop.strictKeyUpEvidence.firstMeasuredSampleAt,125);
});

test('missing display origins, missing markers, held keys and stale releases cannot invent exact stops',()=>{
 const base={frames:[{...frame(150,'stop-after-jump',p()),sampleAt:160},{...frame(180,'stop-after-jump',p(.1)),sampleAt:190}],phaseMarkers:[{at:100,phase:'sprint-jump'},{at:140,phase:'stop-after-jump'}],keyEvents:[{at:110,type:'keydown',code:'KeyW'},{at:130,type:'keyup',code:'KeyW'}]};
 const missingOrigin=extractMotionMetrics(run(base)).stops[0];assert.equal(missingOrigin.strictKeyUpAt,130);assert.equal(missingOrigin.strictKeyUpDisplacementMeters,null);
 const noMarker=extractMotionMetrics(run({...base,phaseMarkers:[]})).stops[0];assert.equal(noMarker.strictKeyUpAt,null);
 const held=extractMotionMetrics(run({...base,keyEvents:[...base.keyEvents,{at:135,type:'keydown',code:'KeyD'}]})).stops[0];assert.equal(held.strictKeyUpAt,null);
 const stale=extractMotionMetrics(run({...base,keyEvents:[{at:10,type:'keydown',code:'KeyW'},{at:30,type:'keyup',code:'KeyW',p:[0,4,0]}]})).stops[0];assert.equal(stale.strictKeyUpAt,null);
 const missingObserved=extractMotionMetrics(run({...base,keyEvents:[{at:110,type:'keydown',code:'KeyW'},{at:130,type:'keyup',code:'KeyW',p:[0,4,0]}],frames:base.frames.map(({sampleAt,...f})=>f)})).stops[0];assert.equal(missingObserved.strictKeyUpAt,130);assert.equal(missingObserved.strictKeyUpDisplacementMeters,null);
});

test('RAF labels, observed callback time and simulation time distinguish scheduling from real display excess',()=>{
 const capture=(at,sampleAt,requestedTime,z)=>({...frame(at,'sprint-jump',p(0,4,z)),sampleAt,motion:{sampleAt,position:p(0,4,z),updatedAt:requestedTime,prediction:{requestedTime},action:{kind:'jump',id:'jump-7',requestId:'player:jump:7'}}});
 const inspect=(sampleEnd,simEnd)=>extractMotionMetrics(run({frames:[capture(100,100,1000,0),capture(137.4,sampleEnd,simEnd,-.7656)]})).phaseMetrics[0];
 const mismatch=inspect(195.7,1000.0957),pair=mismatch.largestHorizontalExcess;
 near(pair.rafDtSeconds,.0374);near(pair.sampleDtSeconds,.0957);near(pair.simulationDtSeconds,.0957);near(pair.horizontalExcessMeters,.4664);near(pair.sampleHorizontalExcessMeters,0);near(pair.simulationHorizontalExcessMeters,0);assert.equal(pair.timingClassification,'raf-label-mismatch-consistent-with-simulation-and-observation');assert.equal(mismatch.rafLabelMismatchIntervals,1);
 assert.equal(inspect(137.4,1000.0957).largestHorizontalExcess.timingClassification,'simulation-and-observation-clock-deltas-diverge');
 const real=inspect(137.4,1000.0374);near(real.maxSimulationHorizontalExcessMeters,.4664);assert.equal(real.largestHorizontalExcess.timingClassification,'display-step-exceeds-simulation-time-budget');
 const negative=inspect(137.4,999);assert.equal(negative.largestHorizontalExcess.simulationDtSeconds,null);near(negative.largestHorizontalExcess.rawRequestedTimeDeltaSeconds,-1);
 const zero=inspect(137.4,1000);near(zero.maxSimulationHorizontalExcessMeters,.7656);
});

test('embedded source metadata overrides conflicting context and per-frame counters supplement sparse states',()=>{
 const embedded='a'.repeat(64),external='b'.repeat(64),fixture=run({sourceMetadata:{build:'20261115K3-final',performanceFixesK3:{sourceSha256:{'src/world-v1/game-rules.js':embedded}}},frames:[{...frame(0,'sprint-jump',p()),sampleAt:1,motion:{prediction:{jumpPredictions:1,jumpConfirmations:1},action:{kind:'jump',id:'jump-1'}}},{...frame(20,'sprint-jump',p()),sampleAt:21,motion:{prediction:{jumpPredictions:2,jumpConfirmations:2},action:{kind:'jump',id:'jump-2'}}}]}),r=extractMotionMetrics(fixture,{sourceContext:{gameRulesSha256:external},referenceGameRulesSha256:embedded});
 assert.equal(r.reportedBuild,'20261115K3-final');assert.equal(r.provenance.sourcePinsEmbeddedInRaw,true);assert.equal(r.provenance.externalContextConflictsWithEmbedded,true);assert.equal(r.provenance.matchesReferenceMovementSource,true);assert.equal(r.acceptance.requiresNewMovementRun,false);assert.equal(r.acceptance.finalGameAccepted,false);assert.equal(r.jump.confirmedAttempts,2);assert.equal(r.jump.uniqueActionIds,2);
 const old=extractMotionMetrics(fixture,{sourceContext:{gameRulesSha256:embedded},referenceGameRulesSha256:external});assert.equal(old.acceptance.requiresNewMovementRun,true);assert.equal(old.provenance.effectiveGameRulesSha256,embedded);
});
