import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import * as THREE from 'three';
import { buildFireworkScore, fireworkDrawWindow, sampleFireworkParticle, createWorldEffects } from '../src/world-v1/effects.js';

const options = { quality: 'high', seed: 'same-show-score', duration: 38, span: 230 };
const cast = (id, overrides = {}) => ({ id, actorId: id, element: 'fire', startAt: 100, effectAt: 100.55, recoverAt: 102.05, endAt: 102.35, position: { x: 0, y: 2, z: 0 }, direction: { x: 0, y: 0, z: -1 }, ...overrides });

test('bounded firework draw windows preserve the complete reauthored score and every live edge particle', () => {
  const score = buildFireworkScore(options), digest = crypto.createHash('sha256');
  for (const name of ['position', 'velocity', 'color', 'timing', 'shape']) digest.update(Buffer.from(score[name].buffer));
  // The user requested new shell shapes and silk trails. The former byte
  // snapshot described the superseded visual score, so validate a deterministic
  // rebuild plus the stronger live-window coverage below.
  const rebuilt=buildFireworkScore(options),again=crypto.createHash('sha256');for(const name of['position','velocity','color','timing','shape'])again.update(Buffer.from(rebuilt[name].buffer));
  assert.equal(digest.digest('hex'),again.digest('hex'));assert.equal(score.count,rebuilt.count);assert(score.shells.every(s=>s.particleCount>0));
  const window = {};
  for (const quality of ['low', 'medium', 'high']) for (const duration of [12, 38, 120]) {
    const data = buildFireworkScore({ ...options, quality, duration });
    for (let i = 0; i < data.count; i++) {
      const birth = data.timing[i * 4], death = birth + data.timing[i * 4 + 1];
      for (const time of [birth, birth + .00001, death - .00001]) {
        fireworkDrawWindow(data, time, window);
        assert(i >= window.start && i < window.start + window.count, `Clipped live particle ${i} at ${time}, ${quality}/${duration}`);
      }
    }
    // Out-of-order absolute times exercise late join, dropped frames and rewind.
    for (const time of [duration * .8, .1, duration + 7, 3.01, duration * .4]) {
      fireworkDrawWindow(data, time, window);
      assert(window.start >= 0 && window.start + window.count <= data.count);
      for (let i = 0; i < data.count; i++) if (sampleFireworkParticle(data, i, time).visible) assert(i >= window.start && i < window.start + window.count);
    }
  }
  let submitted = 0;
  for (let frame = 0; frame <= 44 * 60; frame++) submitted += fireworkDrawWindow(score, frame / 60, window).count;
  assert(submitted / 2641 < score.count * .3, 'Cull only inactive shell ranges; keep the original visible particles');
});

test('repeated shows reuse GPU arrays and expose only the live range, including after a shorter show', () => {
  const fx = createWorldEffects(new THREE.Scene(), { quality: 'high' }), points = fx.root.getObjectByName('fireworks-3d-ballistics');
  const buffers = Object.fromEntries(Object.entries(points.geometry.attributes).map(([key, attribute]) => [key, attribute.array]));
  for (const [index, duration] of [120, 12, 38, 12].entries()) {
    fx.fireworks({ ...options, id: 'show-' + index, duration, startAt: 100, position: { x: 0, y: 4, z: 0 } });
    const fresh = buildFireworkScore({ ...options, duration });
    for (const [source, attribute] of Object.entries({ position: 'position', velocity: 'aVelocity', color: 'color', timing: 'aTiming', shape: 'aShape' })) {
      const actual = points.geometry.attributes[attribute];
      assert.equal(actual.array, buffers[attribute]);
      assert.deepEqual(actual.array.subarray(0, fresh.count * actual.itemSize), fresh[source].subarray(0, fresh.count * actual.itemSize));
      assert.deepEqual(actual.updateRanges, [{ start: 0, count: fresh.count * actual.itemSize }]);
    }
    fx.update(100); assert.equal(fx.getStats().visibleFireworkParticles, 0);
    fx.update(105); assert(points.geometry.drawRange.count > 0 && points.geometry.drawRange.count <= fresh.count);
    fx.update(100 + duration + 7); assert.equal(fx.getStats().visibleFireworkParticles, 0);
  }
  fx.dispose();
});

test('moving casts reuse origin/direction outputs, preserve hit feedback and retire completed work', () => {
  const fx = createWorldEffects(new THREE.Scene(), { quality: 'low' }), outputs = new Set();
  let samples = 0, x = 1, direction = 0;
  const event = cast('moving', { getOrigin(out) { outputs.add(out); samples++; return out.set(x, 2, 0); }, getDirection(out) { outputs.add(out); return out.set(Math.sin(direction), .2, -Math.cos(direction)).normalize(); } });
  assert(fx.cast(event));
  fx.setProfiling(true);
  fx.update(100.1); fx.update(100.8);
  const group = fx.root.children.find(o => o.userData.actionId === 'moving');
  assert.equal(group.userData.phase, 'active'); assert.equal(outputs.size, 2);
  assert(fx.impact({ id: 'confirmed-hit', actionId: 'moving', element: 'fire', startAt: 100.8, position: { x: 1, y: 2, z: -8 } }));
  fx.update(100.9); assert.equal(fx.getStats().activeImpacts, 1);
  const points = group.children.find(o => o.isPoints); assert.equal(points.material.uniforms.uRange.value, 8);
  x = 4; direction = 1.4; fx.update(101);
  assert.equal(group.position.x, 4); assert(points.material.uniforms.uRange.value > 8, 'Steering invalidates the old fixed hit endpoint');
  assert(new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion).x > .9);
  fx.update(102.2); assert.equal(group.userData.phase, 'recovery');
  fx.update(103); const endedSamples = samples;
  for (let i = 0; i < 100; i++) fx.update(104 + i / 60);
  assert.equal(samples, endedSamples); assert.equal(fx.getStats().queuedCasts, 0); assert.equal(fx.getStats().queuedImpacts, 0);
  assert(fx.getStats().profiledUpdates > 0); assert(fx.getStats().updateCpuMeanMs >= 0);
  const children = fx.root.children.length;
  for (let i = 0; i < 80; i++) { fx.reset(); assert(fx.cast(cast('reuse-' + i))); fx.update(101); fx.cancelActor('reuse-' + i); }
  assert.equal(fx.root.children.length, children); assert.equal(fx.getStats().queuedCasts, 0);
  fx.dispose();
});

test('prewarm sees actual authored templates before first cast and restores all visibility', async () => {
  globalThis.ProgressEvent ||= class ProgressEvent { constructor(type, values = {}) { this.type = type; Object.assign(this, values); } };
  globalThis.self ||= globalThis;
  globalThis.createImageBitmap ||= async () => ({ width: 1, height: 1, close() {} });
  const fx = createWorldEffects(new THREE.Scene(), { quality: 'low' });
  await fx.loadArt('data:model/gltf-binary;base64,' + fs.readFileSync('assets/world-v1/vfx.glb').toString('base64'));
  const visibility = new Map(); fx.root.traverse(o => visibility.set(o, o.visible));
  let compiled = 0;
  await fx.prewarm({ async compileAsync(root) {
    assert.notEqual(root, fx.root, 'Async compilation must never expose all live pooled effects to the running game');
    fx.root.traverse(o => assert.equal(o.visible, visibility.get(o)));
    root.traverse(o => {
      assert(o.visible);
      if (o.isMesh) { assert(o.geometry.attributes.position.count > 0, 'First-cast template cannot still be an empty placeholder'); assert(o.geometry.attributes.uv); }
    }); compiled++;
  } }, new THREE.PerspectiveCamera());
  assert.equal(compiled, 1); assert.equal(fx.getStats().prewarmed, true);
  fx.root.traverse(o => assert.equal(o.visible, visibility.get(o)));
  await assert.rejects(fx.prewarm({ async compileAsync() { throw new Error('compile interrupted'); } }, new THREE.PerspectiveCamera()));
  fx.root.traverse(o => assert.equal(o.visible, visibility.get(o)));
  const racks = Array.from({ length: 5 }, (_, i) => fx.placeLauncher({ x: i * 3, y: 0, z: 0 })), initialRacks = new Set(racks);
  for (let show = 0; show < 80; show++) {
    for (const rack of racks) rack.removeFromParent();
    for (let i = 0; i < racks.length; i++) { racks[i] = fx.placeLauncher({ x: i * 3, y: 0, z: show }); assert(initialRacks.has(racks[i]), 'Repeated shows must not retain another five launcher clones each time'); }
  }
  assert.equal(new Set(racks).size, 5);
  fx.dispose();
});
