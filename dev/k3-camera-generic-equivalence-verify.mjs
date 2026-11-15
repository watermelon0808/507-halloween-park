import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const baselinePath='output/K3-camera-generic-baseline-same-input.json',candidatePath='output/K3-camera-generic-candidate-same-input.json',output='output/K3-camera-generic-same-input-verification.json';
const baseline=JSON.parse(await fs.readFile(baselinePath,'utf8')),candidate=JSON.parse(await fs.readFile(candidatePath,'utf8')),frozen=await import(pathToFileURL(path.resolve('.runtime/world-v1-published/20261115K3/src/world-v1/camera-raycast.js'))),current=await import('../src/world-v1/camera-raycast.js');
for(const key of ['createCameraRaycastAcceleration','markCameraRaycaster','withCameraRaycastAllHits'])assert.equal(current[key].toString(),frozen[key].toString(),'Frozen replay uses the identical production indexing algorithm');
assert.equal(candidate.trace.length,baseline.trace.length);
let maxPositionErrorMetres=0,maxAllowedErrorMetres=0,maxAngleErrorRadians=0;
for(let i=0;i<candidate.trace.length;i++){
 const a=candidate.trace[i],b=baseline.trace[i];assert.equal(a.at,b.at);
 maxPositionErrorMetres=Math.max(maxPositionErrorMetres,Math.hypot(...a.position.map((value,j)=>value-b.position[j])));
 maxAllowedErrorMetres=Math.max(maxAllowedErrorMetres,Math.abs(a.allowed-b.allowed));maxAngleErrorRadians=Math.max(maxAngleErrorRadians,Math.abs(a.angle-b.angle));
 for(const key of ['softOccluders','safetyClamped','raycasts','floorSamples'])assert.deepEqual(a[key],b[key],`${key} frame${i}`);
}
assert.ok(maxPositionErrorMetres<1e-7&&maxAllowedErrorMetres<1e-7&&maxAngleErrorRadians<1e-7);
const files=['src/world-v1/scene.js','src/world-v1/camera-raycast.js',baselinePath,candidatePath],sha256={};for(const file of files)sha256[file]=createHash('sha256').update(await fs.readFile(file)).digest('hex');
const report={checkedAt:new Date().toISOString(),scope:'Same-input CPU behavior equivalence, not native rendering/FPS/WAN validation. Both modes use the same actual frozen triangles, terrain callbacks, camera helper and sparse-yaw interpolation. Current and frozen indexing function source strings are asserted identical. Only asset registration changes. Brief process overlap near the end of the baseline run means recorded CPU timings are diagnostic, not a controlled performance comparison.',baselinePath,candidatePath,frames:candidate.trace.length,maxPositionErrorMetres,maxAllowedErrorMetres,maxAngleErrorRadians,softOccludersSafetyRayAndFloorCountsEqual:true,originalTrees:baseline.productionIndexStats.builtGeometries,candidateTrees:candidate.productionIndexStats.builtGeometries,originalPackedBytes:baseline.productionIndexStats.packedBytes,candidatePackedBytes:candidate.productionIndexStats.packedBytes,nativeSparseYawDifferencesAreNotIndexPolicyDifferences:true,sha256};
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
