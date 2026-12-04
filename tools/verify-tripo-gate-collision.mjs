import assert from 'node:assert/strict';
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import {getWorldCollidersInBounds, resolveWorldStep, WORLD_LIMITS} from '../src/world-v1/game-rules.js';

const catalog = new URL('../assets/world-v1/main-park-construction/entrance/tripo-gate-collision-v03.json', import.meta.url);
const reportPath = new URL('../output/main-park-v5/asset-generation/gate/crown-light-v03/gate-collision-movement-audit.json', import.meta.url);
const {colliders} = JSON.parse(fs.readFileSync(catalog, 'utf8'));
const {radius, bodyHeight} = WORLD_LIMITS;
const floor = 4.064;
const samplesPerPath = 168;
const walkSurfaces = [{
  id: 'gate-verification-grade',
  gameVertices: [[-31, floor, 8], [31, floor, 8], [31, floor, 33], [-31, floor, 33]],
}];

assert.equal(new Set(colliders.map(c => c.id)).size, colliders.length);
for (const {id, gameBounds} of colliders) {
  assert.match(id, /^v5:tripo-gate-v03:/);
  assert.ok(['X', 'Y', 'Z'].every(axis => Number.isFinite(gameBounds['min' + axis]) &&
    Number.isFinite(gameBounds['max' + axis]) && gameBounds['min' + axis] < gameBounds['max' + axis]));
}

function moveLine(start, end, mode) {
  let position = {...start};
  for (let index = 1; index <= samplesPerPath; ++index) {
    const fraction = index / samplesPerPath;
    const target = Object.fromEntries(['x', 'y', 'z'].map(axis =>
      [axis, start[axis] + (end[axis] - start[axis]) * fraction]));
    const result = resolveWorldStep(position, target, {colliders, walkSurfaces, radius, bodyHeight,
      mode, airborne: mode === 'fly'});
    position = result.position;
    if (result.blocked) return {blocked: true, lastPosition: position, contact: result.reason};
  }
  return {blocked: false, lastPosition: position};
}

const trials = [];
function verify(id, x, y, startZ, endZ, mode, expectBlock) {
  const result = moveLine({x, y, z: startZ}, {x, y, z: endZ}, mode);
  assert.equal(result.blocked, expectBlock, JSON.stringify({id, x, y, mode, ...result}));
  if (expectBlock) assert.match(result.contact, /^v5:tripo-gate-v03:/);
  else assert.ok(Math.abs(result.lastPosition.z - endZ) < 1e-5);
  trials.push({id, x, y, startZ, endZ, mode, ...result});
}

for (const [startZ, endZ] of [[31, 9.5], [9.5, 31]]) {
  for (const x of [-6.66, -5.9, -3.1, 0, 3.1, 5.9, 6.66]) {
    verify('opening', x, floor, startZ, endZ, 'walk', false);
  }
  for (const x of [-24.31, 25.63]) {
    verify('round tower outer clearance', x, floor, startZ, endZ, 'walk', false);
  }
  for (const x of [-19.2, -7.01, 7.01, 20.4]) {
    verify('solid tower or pillar', x, floor, startZ, endZ, 'walk', true);
  }
  for (const y of [6.25, 11.7, 14.85, 15.49]) {
    verify('flight under the vault', 0, y, startZ, endZ, 'fly', false);
  }
  verify('flight contacts the vault above visual clearance', 0, 15.72, startZ, endZ, 'fly', true);
  verify('flight above the crest', 0, 36.5, startZ, endZ, 'fly', false);
}

const timings = [], candidateCounts = [];
for (let index = 0; index < 6000; ++index) {
  const position = {x: -26 + (index * 19 % 113) * .46, y: floor, z: 9.5 + (index * 23 % 109) * .2};
  const bounds = {minX: position.x - radius, maxX: position.x + radius, minY: position.y,
    maxY: position.y + bodyHeight, minZ: position.z - radius, maxZ: position.z + radius};
  const start = performance.now();
  resolveWorldStep(position, {...position, x: position.x + .03, z: position.z - .12}, {colliders, walkSurfaces});
  const elapsed = performance.now() - start;
  if (index >= 1000) {
    timings.push(elapsed);
    candidateCounts.push(getWorldCollidersInBounds(colliders, bounds).length);
  }
}
const summary = (series, digits) => {
  series.sort((a, b) => a - b);
  const point = fraction => Number(series[Math.floor(fraction * (series.length - 1))].toFixed(digits));
  return {p50: point(.5), p95: point(.95), max: point(1)};
};
const report = {passed: true, traversalStepsPerRoute: samplesPerPath, routesVerified: trials.length,
  capsule: {radius, bodyHeight}, trials,
  isolatedSolverBenchmark: {timedSteps: timings.length, elapsedMs: summary(timings, 5), spatialCandidates: summary(candidateCounts, 0),
    description: 'Local single-process shared game-solver microbenchmark for this gate, excluding rendering and multiplayer.'}};
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({passed: report.passed, routesVerified: report.routesVerified,
  isolatedSolverBenchmark: report.isolatedSolverBenchmark}));
