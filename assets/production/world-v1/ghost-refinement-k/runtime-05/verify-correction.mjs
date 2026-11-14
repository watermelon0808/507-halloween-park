// Read-only, exact source04 -> runtime05 replay. Run from the repository root.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const folder='assets/production/world-v1/ghost-refinement-k/runtime-05',hash=b=>createHash('sha256').update(b).digest('hex'),read=p=>fs.readFileSync(p),json=p=>JSON.parse(read(p));
export function verifyGhostRuntime05({helperText}={}){
 const patch=json(folder+'/migration-patch.json'),source=json(patch.sourcePatch.file);assert.equal(hash(read(patch.sourcePatch.file)),patch.sourcePatch.sha256);assert.equal(patch.controllerFiles.length,2);
 const expected=[['Math.min(face?.84:.48,source.opacity)','Math.min(face?.70:.30,source.opacity)'],['pow(kFacing,0.38)','pow(kFacing,0.60)'],['ghost-k-native-unlit-soft-volume-v1','ghost-k-native-unlit-soft-volume-v2']];
 for(const file of patch.controllerFiles){const original=source.controllerFiles.find(r=>r.file===file.file);assert.ok(original);assert.equal(original.sha256,file.beforeSha256);const before=read(file.beforeFile),after=read(file.afterFile);assert.equal(hash(before),file.beforeSha256);assert.equal(hash(after),file.afterSha256);
  let replay=before.toString('utf8');if(file.file==='src/world-v1/ghost-tail-morph-k.js'){assert.deepEqual(file.replacements,expected.map(([before,after])=>({before,after})));for(const {before,after}of file.replacements){assert.equal(replay.split(before).length,2);replay=replay.replace(before,after);}const unchangedPrefix='export function makeRefinedGhostMaterial';assert.equal(before.toString().split(unchangedPrefix)[0],after.toString().split(unchangedPrefix)[0]);}else{assert.equal(file.file,'src/world-v1/spirit-system.js');assert.deepEqual(file.replacements,[]);assert.equal(file.beforeSha256,file.afterSha256);}
  assert.equal(replay,after.toString('utf8'),'Exact allowed replacements only');const actual=file.file==='src/world-v1/ghost-tail-morph-k.js'&&helperText!==undefined?helperText:read(file.file).toString('utf8');assert.equal(actual,replay,'Actual current source equals replayed correction');assert.equal(hash(actual),file.afterSha256);
 }
 for(const file of patch.protectedSourceFiles)assert.equal(hash(read(file.file)),file.sha256,'Protected source04 evidence: '+file.file);
 const tap=read(patch.testReport.file).toString('utf8');assert.equal(hash(tap),patch.testReport.sha256);for(const [key,count]of Object.entries({tests:31,pass:31,fail:0,cancelled:0,skipped:0}))assert.match(tap,new RegExp('^# '+key+' '+count+'$','m'));assert.equal(hash(read(patch.testSource.file)),patch.testSource.sha256);
 return{passed:true,sourcePatchSha256:patch.sourcePatch.sha256,controllerFiles:patch.controllerFiles.map(r=>({file:r.file,beforeSha256:r.beforeSha256,afterSha256:r.afterSha256})),source04ProtectedFiles:patch.protectedSourceFiles.length,actualChangedControllerFiles:1,allowedLiteralReplacements:3,targetedTests:31,nativeRuntime05Accepted:false};
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
 const positive=verifyGhostRuntime05(),current=read('src/world-v1/ghost-tail-morph-k.js').toString('utf8'),negative=[];
 for(const [name,text]of[['old-body-opacity',current.replace('face?.70:.30','face?.70:.48')],['wrong-edge-falloff',current.replace('pow(kFacing,0.60)','pow(kFacing,0.38)')],['tail-motion-edit',current.replace('RushTail:.88','RushTail:.50')],['opaque-body',current.replace('material.transparent=true','material.transparent=false')]]){let rejected=false;try{verifyGhostRuntime05({helperText:text});}catch{rejected=true;}assert.equal(rejected,true,name);negative.push({name,rejected:true});}
 const report={schemaVersion:1,checkedAt:new Date().toISOString(),...positive,negative,scope:'CPU-only exact source replay, immutable source04 proof references and targeted TAP verification. No world, source asset, service or GPU writes.',invalidPackedIndexSpeedEstimateExcluded:true,nativeRuntime05Accepted:false,filesModifiedByVerification:['verification-report.json']};fs.writeFileSync(folder+'/verification-report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,changedControllerFiles:1,exactReplacements:3,negativeRejected:negative.length,tests:31,nativePending:true}));
}
