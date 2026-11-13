import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import * as THREE from 'three';

const flags = Object.fromEntries(process.argv.slice(2).map(value => { const i = value.indexOf('='); return i < 0 ? [value, true] : [value.slice(0, i), value.slice(i + 1)]; }));
const modulePath = path.resolve(flags['--module'] || 'src/world-v1/effects.js');
const { createWorldEffects, buildFireworkScore, ELEMENT_TIMINGS } = await import(pathToFileURL(modulePath));
globalThis.ProgressEvent ||= class ProgressEvent { constructor(type, values = {}) { this.type = type; Object.assign(this, values); } };
// No browser or image decoding is measured here. Geometry/UVs are parsed from
// the exact GLB; embedded bitmap decoding is deliberately stubbed for Node.
globalThis.self ||= globalThis;
globalThis.createImageBitmap ||= async () => ({ width: 1, height: 1, close() {} });
const artPath = 'assets/world-v1/vfx.glb';
const artUrl = flags['--art-url'] || 'data:model/gltf-binary;base64,' + fs.readFileSync(artPath).toString('base64');
const quality = 'high', frames = Number(flags['--frames'] || 30000), repetitions = Number(flags['--shows'] || 60);
const percentile = (values, fraction) => values.slice().sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * fraction))];
const camera = new THREE.PerspectiveCamera(68, 16 / 9, .1, 1200), context = { camera, viewportHeight: 900 };
const controller = createWorldEffects(new THREE.Scene(), { quality, seed: 'fx-cpu-measurement' });
await controller.loadArt(artUrl);
const samples = [];
function measure(name, sample) {
  for (let i = 0; i < 3000; i++) sample(i);
  globalThis.gc?.();
  const blocks = [], heapBefore = process.memoryUsage().heapUsed;
  const blockSize = 500;
  for (let i = 0; i < frames; i += blockSize) {
    const start = performance.now();
    for (let j = i; j < Math.min(frames, i + blockSize); j++) sample(j);
    blocks.push((performance.now() - start) / Math.min(blockSize, frames - i));
  }
  const heapAfter = process.memoryUsage().heapUsed;
  samples.push({ name, frames, updateMeanMs: blocks.reduce((a, b) => a + b, 0) / blocks.length, updateP50Ms: percentile(blocks, .5), updateP95Ms: percentile(blocks, .95), blockSize, heapDeltaBytesWithoutForcedGc: heapAfter - heapBefore });
}
measure('idle-no-casts', frame => controller.update(frame / 60, context));
controller.reset();
const origins = [], directions = [], elements = Object.keys(ELEMENT_TIMINGS);
for (let i = 0; i < 24; i++) {
  const origin = new THREE.Vector3(i * 2, 2, -10), direction = new THREE.Vector3(0, 0, -1);
  origins.push(origin); directions.push(direction);
  controller.cast({ id: 'cpu-cast-' + i, actorId: i, element: elements[i % elements.length], startAt: 0, effectAt: .55, recoverAt: 2.05, endAt: 3, position: origin, direction, getOrigin: () => origin, getDirection: () => direction });
}
measure('24-loaded-art-casts-stationary-all-phases', frame => controller.update(.05 + frame % 170 / 60, context));
measure('24-loaded-art-casts-moving-and-steering', frame => {
  const angle = frame * .001, x = Math.sin(angle), z = -Math.cos(angle);
  for (let i = 0; i < origins.length; i++) { origins[i].x = i * 2 + x * 3; origins[i].y = 2 + Math.sin(angle * 1.7); directions[i].set(x, Math.sin(angle * .7) * .3, z).normalize(); }
  controller.update(.05 + frame % 170 / 60, context);
});
controller.reset();
const showTimes = [];
for (let i = 0; i < repetitions; i++) {
  const start = performance.now();
  controller.fireworks({ id: 'cpu-show-' + i, startAt: 100, duration: 38, seed: 'same-show-score', span: 230, position: { x: 0, y: 4, z: 0 } });
  showTimes.push(performance.now() - start);
}
const fireworks = controller.root.getObjectByName('fireworks-3d-ballistics');
const drawSamples = [];
for (let i = 0; i <= 44 * 60; i++) {
  const elapsed = i / 60; controller.update(100 + elapsed, context);
  drawSamples.push({ elapsed, visible: fireworks.visible, drawStart: fireworks.geometry.drawRange.start, drawCount: fireworks.visible ? fireworks.geometry.drawRange.count : 0 });
}
const reference = buildFireworkScore({ quality, seed: 'same-show-score', duration: 38, span: 230 });
const scoreDigest = crypto.createHash('sha256');
for (const key of ['position', 'velocity', 'color', 'timing', 'shape']) scoreDigest.update(Buffer.from(reference[key].buffer));
const result = {
  checkedAt: new Date().toISOString(), scope: 'Node CPU-only microbenchmark of real loaded Blender VFX geometry. It excludes WebGL rendering, browser animation-frame cadence, client callback allocations and the rest of the game. Per-frame times are batch timings, not FPS.',
  modulePath, moduleSha256: crypto.createHash('sha256').update(fs.readFileSync(modulePath)).digest('hex'), runtime: process.version, quality, artSource: flags['--art-url'] || artPath, bitmapDecodeStubbedForCpuOnly: true,
  samples, showBuild: { repetitions, meanMs: showTimes.reduce((a, b) => a + b, 0) / showTimes.length, p50Ms: percentile(showTimes, .5), p95Ms: percentile(showTimes, .95), maxMs: Math.max(...showTimes) },
  fireworkScore: { count: reference.count, duration: reference.duration, shells: reference.shells.length, trajectoryArraySha256: scoreDigest.digest('hex') },
  fireworkDraw: { samples: drawSamples.length, meanVerticesPerSample: drawSamples.reduce((a, s) => a + s.drawCount, 0) / drawSamples.length, maxVertices: Math.max(...drawSamples.map(s => s.drawCount)), windows: [0, 1, 5, 15, 30, 37, 42].map(time => drawSamples.find(s => s.elapsed === time)) },
  stats: controller.getStats(), browserRenderingMeasured: false, multiDeviceMeasured: false,
};
controller.dispose();
const output = flags['--output'] || 'output/world-v1-fx-cpu-benchmark.json';
fs.mkdirSync(path.dirname(output), { recursive: true }); fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ output, samples, showBuild: result.showBuild, fireworkScore: result.fireworkScore, fireworkDraw: result.fireworkDraw }));
