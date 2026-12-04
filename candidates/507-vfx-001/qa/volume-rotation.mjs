import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import * as THREE from 'three';
import { ParkFogPass } from '../../../.runtime/507-vfx-001-playable/src/world-v1/vfx-001-fog.js';
import { createVfxLayout } from '../../../.runtime/507-vfx-001-playable/src/world-v1/vfx-001-layout.js';

const origin = 'http://127.0.0.1:9031';
const { world, version } = await (await fetch(origin + '/api/world')).json();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 16 / 9, .08, 1800);
const pass = new ParkFogPass(camera);
const layout = createVfxLayout(world, scene);
const authoredLights = Object.values(world).flatMap(v =>
  [...(v?.lightMarkers ?? []), ...(Array.isArray(v?.lights) ? v.lights : [])]
).filter(l => Array.isArray(l.game ?? l.position)).map(l => ({
  ...l, position: new THREE.Vector3(...(l.game ?? l.position)), intensity: l.candela ?? 25
}));
function updateLayout(nightBlend) {
  layout.update({ time: 10, scene, camera, nightBlend, lights: [], washLights: [], authoredLights });
  pass.update({ time: 10, nightBlend, quality: 'medium', enabled: true, reducedMotion: true });
}
updateLayout(1);
pass.setLayout(layout);
const degree = Math.PI / 180;
const limits = { low: [9, 3], medium: [17, 5], high: [26, 8] };
const seeds = new Map();
let sampledTime = 10;
const rounded = n => Number(n.toFixed(5));
const regions = [['gate', 1, 5.7, 48], ['street', 2, 5.72, -73],
  ['lake', -30, 6.2, -235], ['aerial', 18, 48, -103]];
const rows = [];
for (const [area, x, y, z] of regions) {
  camera.position.set(x, y, z);
  for (const [quality, limit] of Object.entries(limits)) {
    let last, first;
    let transitions = 0, maxTransition = 0, maxVisibleDelta = 0;
    const sampleStep = .25;
    for (let frame = 0; frame <= (360 / sampleStep) + 40; frame++) {
      const yaw = Math.min(360, frame * sampleStep);
      camera.rotation.set(-.07, yaw * degree, 0, 'YXZ');
      camera.updateMatrixWorld(true);
      pass.update({ time: sampledTime += 1 / 60, nightBlend: 1, quality, enabled: true, reducedMotion: true });
      pass.frustum.setFromProjectionMatrix(pass.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      pass.select(layout.volumes, pass.volumeList, limit[0], false);
      pass.select(layout.lights, pass.lightList, limit[1], true);
      const now = new Map();
      for (const rec of [...pass.volumeList, ...pass.lightList]) {
        const id = rec.r.id;
        if (seeds.has(id)) assert.equal(seeds.get(id), rec.seed, id);
        else seeds.set(id, rec.seed);
        now.set(id, rec.fade);
      }
      if (!first) first = now;
      if (last) for (const id of new Set([...now.keys(), ...last.keys()])) {
        const delta = Math.abs((last.get(id) ?? 0) - (now.get(id) ?? 0));
        if (now.has(id) !== last.has(id)) {
          transitions++;
          maxTransition = Math.max(maxTransition, delta);
        }
        maxVisibleDelta = Math.max(maxVisibleDelta, delta);
      }
      last = now;
    }
    for (const [id, fade] of first) assert.ok(Math.abs((last.get(id) ?? 0) - fade) < .00001, id);
    assert.ok(maxTransition <= .0751 && maxVisibleDelta <= .0751);
    rows.push({ area, quality, sampleStepDegrees: sampleStep, transitions,
      maxFadeJumpOnInsertOrDrop: rounded(maxTransition), maxFadeDelta: rounded(maxVisibleDelta) });
  }
}
updateLayout(0);
const dayLights = layout.lights.filter(l => l.visible !== false && l.intensity > 0).length;
assert.equal(dayLights, 0);
assert.equal(Boolean(pass.active()), false);
const data = { date: new Date().toISOString(), origin, version,
  method: 'CPU replay using live candidate world, same candidate layout, actual authored lamp markers and production frustum selection; 60 selection updates per second, wind frozen, 1440 angular intervals per region and tier, then a stationary settle. No GPU timing in this test.',
  volumes: layout.volumes.length, sources: layout.lights.length, uniqueStableSeeds: seeds.size, activeDaySources: dayLights, rows };
await writeFile(new URL('volume-rotation.json', import.meta.url), JSON.stringify(data, null, 2));
console.log(JSON.stringify(data, null, 2));
pass.dispose();
