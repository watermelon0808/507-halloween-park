import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installMainParkStreetKerbs} from '../src/world-v1/main-park-service.js';

const asset = name => new URL(`../assets/world-v1/main-park-street/${name}`, import.meta.url);
const plan = JSON.parse(readFileSync(asset('kerbs.json'), 'utf8'));
const qa = JSON.parse(readFileSync(asset('kerbs-qa.json'), 'utf8'));

test('street kerbs are a visual edge with no collision', () => {
  const data = {world: {}, environment: {colliders: [], walkSurfaces: []}};
  installMainParkStreetKerbs(data, plan);
  assert.equal(data.world.mainParkStreet.url, '/assets/world-v1/main-park-street/kerbs.glb');
  assert.equal(data.world.mainParkStreet.lengthM, 418);
  assert.equal(data.environment.colliders.length, 0, 'a 13 cm kerb is stepped over, not blocked');
  assert.equal(data.environment.walkSurfaces.length, 0, 'the street keeps its own walk surface');
});

test('the kerb runs both street edges at a real height', () => {
  assert.equal(plan.runs.length, 2);
  const sides = plan.runs.map(r => r.side).sort();
  assert.deepEqual(sides, [-1, 1]);
  for (const run of plan.runs) {
    assert.ok(Math.abs(Math.abs(run.x) - plan.design.streetHalfM) < 0.001, 'sits on the cobble edge');
    const zs = run.segments.flatMap(s => [s.from[1], s.to[1]]);
    assert.ok(Math.abs(Math.max(...zs) - 25) < 0.01, 'starts at the gate end');
    assert.ok(Math.abs(Math.min(...zs) + 184) < 0.01, 'stops where the forum paving begins');
    for (const seg of run.segments) assert.ok(seg.outerX !== run.x, 'each piece knows its outer edge');
  }
  assert.ok(plan.design.topY - 4.06 > 0.1 && plan.design.topY - 4.06 < 0.2, 'a step, not a wall');
  assert.equal(qa.triangles > 400, true);
});

test('a threshold band marks where the court forecourt begins', () => {
  const thresholds = plan.thresholds ?? [];
  assert.equal(thresholds.length, 1);
  const t = thresholds[0];
  assert.ok(Math.abs(t.z0 + 182.2) < 0.05 && Math.abs(t.z1 + 181.4) < 0.05,
    'sits on the forecourt apron edge at z=-181.5');
  assert.ok(t.x0 <= -7 && t.x1 >= 7, 'spans the full forecourt width, wider than the street');
  assert.ok(t.y1 > 4.06 && t.y1 - t.y0 < 0.15, 'a few centimetres proud, so it reads as a joint');
  assert.equal(qa.thresholds, 1);
});
