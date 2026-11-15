import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readNativeTranscript} from './k3-extract-motion-metrics.mjs';

const [input,output]=process.argv.slice(2);
if(!input||!output||!input.startsWith('output/')||!output.startsWith('output/'))throw Error('Explicit workspace output paths required');
const bytes=fs.readFileSync(input),r=readNativeTranscript(bytes.toString('utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(r.completed,true);assert.equal(r.qaLeft,true);
for(const key of ['errors','consoleErrors','routeErrors'])assert.deepEqual(r[key],[]);
assert.deepEqual(r.runs.map(run=>run.label),['A1','B1','A2','B2']);
assert.equal(new Set(r.runs.map(run=>run.htmlSha256)).size,1);
assert.equal(new Set(r.runs.map(run=>run.assetManifestSignature)).size,1);
const baseline=fs.readFileSync('.runtime/world-v1-published/20261115K3/src/world-v1/scene.js','utf8');
assert.equal(sha(baseline),r.baselineSceneSha256);
assert.equal(baseline.split(r.overlay.needle).length-1,1);
assert.equal(sha(baseline.replace(r.overlay.needle,r.overlay.replacement)),r.candidateSceneSha256);
const summaries=[],references=new Map();
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
for(const run of r.runs){
 assert.equal(run.completed,true);assert.deepEqual(run.networkErrors,[]);
 assert.equal(run.sceneRequests.length,1);
 const request=run.sceneRequests[0];
 assert.equal(request.upstreamSha256,r.baselineSceneSha256);
 assert.equal(request.servedSha256,run.variant==='A'?r.baselineSceneSha256:r.candidateSceneSha256);
 assert.equal(request.replacements,run.variant==='A'?0:1);
 assert.deepEqual(run.phases.map(p=>p.mode),['day','night']);
 for(const p of run.phases){
  const m=p.measured,frames=m.frames,rafs=m.rafs.filter(row=>row.intervalMs!==null);
  assert.equal(m.completed,true);assert.equal(m.restored,true);assert.equal(m.reason,'complete');
  assert.equal(m.droppedFrames,0);assert.equal(m.droppedRafs,0);assert.deepEqual(m.renderErrors,[]);
  assert.ok(frames.length>=120);assert.ok(m.finishedAt-m.measureAt>=3000);
  assert.equal(p.viewCheck.maxPositionError,0);assert.equal(p.viewCheck.maxRotationError,0);
  assert.equal(p.network.players,1);assert.equal(p.network.parade,null);assert.equal(p.network.fireworks,null);assert.equal(p.network.lakeShow,null);
  assert.deepEqual(p.before.loaded,p.after.loaded);assert.deepEqual(p.after.loading,[]);
  assert.deepEqual(p.after.viewport,{width:1280,height:720,canvasWidth:1280,canvasHeight:720,pixelRatio:1});
  assert.equal(p.after.quality,'medium');assert.equal(p.after.visibleLightSlots,6);assert.equal(p.after.postprocessing.antialiasSamples,2);
  assert.ok(p.mode==='day'?p.after.nightBlend<1e-5:p.after.nightBlend>1-1e-5);
  const roots=p.after.actualRoots.filter(root=>root.asset==='seasonal');
  assert.equal(roots.find(root=>root.mode==='day').effectiveVisible,p.mode==='day');
  assert.equal(roots.find(root=>root.mode==='night').effectiveVisible,p.mode==='night');
  assert.equal(p.after.spatialInstances.seasonal.cellSize,run.variant==='A'?64:96);
  if(!references.has(p.mode))references.set(p.mode,{loaded:p.after.loaded,roots:p.after.actualRoots});
  assert.deepEqual(p.after.loaded,references.get(p.mode).loaded);
  assert.deepEqual(p.after.actualRoots,references.get(p.mode).roots);
  for(const frame of frames){
   for(const key of ['sampleAt','submitCpuMs','calls','triangles','programs','bookkeepingMs'])assert.ok(Number.isFinite(frame[key]),key);
   assert.ok(frame.cameraPosition.every((v,i)=>Math.abs(v-r.fixedView.position[i])<1e-12),'fixed camera position');
   // Rebuilding lookAt normalizes the quaternion: retain a machine-precision
   // tolerance, rather than confusing a 3e-17 component roundoff with motion.
   assert.ok(frame.cameraQuaternion.every((v,i)=>Math.abs(v-r.fixedView.quaternion[i])<1e-12),'fixed camera orientation');
  }
  const cpu=frames.map(f=>f.submitCpuMs),calls=frames.map(f=>f.calls),triangles=frames.map(f=>f.triangles),raf=rafs.map(f=>f.intervalMs);
  const stats={renderMeanMs:mean(cpu),renderP95Ms:[...cpu].sort((a,b)=>a-b)[Math.floor((cpu.length-1)*.95)],renderMaxMs:Math.max(...cpu),calls:mean(calls),triangles:mean(triangles),rafMeanMs:mean(raf),rafMaxMs:Math.max(...raf)};
  assert.ok(Math.abs(stats.renderMeanMs-m.summary.stageRenderCpuMs.mean)<1e-8);
  assert.ok(Math.abs(stats.calls-m.summary.renderCalls.mean)<1e-8);
  assert.ok(Math.abs(stats.rafMeanMs-m.summary.rafIntervalMs.mean)<1e-8);
  summaries.push({run:run.label,mode:p.mode,frames:frames.length,rafSamples:raf.length,...stats,screenshot:p.screenshot.path});
 }
}
const contrasts=[];
for(const mode of ['day','night'])for(const pair of [['A1','B1'],['A2','B2']]){
 const a=summaries.find(x=>x.run===pair[0]&&x.mode===mode),b=summaries.find(x=>x.run===pair[1]&&x.mode===mode);
 assert.ok(b.calls<a.calls);
 contrasts.push({mode,pair,drawCallsSaved:a.calls-b.calls,renderMeanChangeMs:b.renderMeanMs-a.renderMeanMs,renderP95ChangeMs:b.renderP95Ms-a.renderP95Ms,rafMeanChangeMs:b.rafMeanMs-a.rafMeanMs});
}
const result={checkedAt:new Date().toISOString(),raw:input,rawSha256:sha(bytes),baselineSceneSha256:r.baselineSceneSha256,candidateSceneSha256:r.candidateSceneSha256,
 summaries,contrasts,allRawWindowsRetained:true,geometryEvidence:'output/K3-seasonal-64-96-exactness-verification.json',
 sourceIntegrationDecision:'Accept the reproducible entry-view draw reduction with unchanged authored occurrence/geometry/material data. Day timing gain is not consistent, night mean/P95 improved in both pairs; warm/cache/NPC/clock differences prevent a strict causal FPS claim.',
 wholeParkOrMovementAccepted:false,largeFrameRateGainClaimed:false,limits:r.limits};
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({windows:summaries.length,contrasts,decision:result.sourceIntegrationDecision}));
