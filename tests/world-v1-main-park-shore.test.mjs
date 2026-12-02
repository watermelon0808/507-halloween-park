import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {installMainParkShore} from '../src/world-v1/main-park-service.js';

const asset = name => new URL(`../assets/world-v1/main-park-shore/${name}`, import.meta.url);
const plan = JSON.parse(readFileSync(asset('revetment.json'), 'utf8'));
const qa = JSON.parse(readFileSync(asset('revetment-qa.json'), 'utf8'));

test('the shore revetment is a visual skin, not a second walk surface', () => {
  const data = {world: {}, environment: {colliders: [], walkSurfaces: []}};
  installMainParkShore(data, plan);
  assert.equal(data.world.mainParkShore.url, '/assets/world-v1/main-park-shore/revetment.glb');
  assert.equal(data.world.mainParkShore.cells, plan.cells.length);
  assert.equal(data.environment.colliders.length, 0, 'the bank keeps its terrain collision');
  assert.equal(data.environment.walkSurfaces.length, 0, 'the bank keeps its terrain walk surface');
});

test('the scanned bank keeps off the water and off the quay', () => {
  assert.ok(plan.cells.length > 100, 'covers the shore in front of the boardwalk');
  for (const cell of plan.cells) {
    const heights = cell.slice(4);
    assert.equal(heights.length, 4);
    for (const h of heights) {
      assert.ok(Number.isFinite(h));
      assert.ok(h > -0.7, `cell ${cell[0]},${cell[2]} sits above the waterline`);
      assert.ok(h <= 4.25, `cell ${cell[0]},${cell[2]} stays below the quay lip`);
    }
    assert.ok(Math.min(...heights) <= 3.0, 'a cell must start on the slope, not on flat paving');
  }
});

test('the built mesh record matches the scan', () => {
  assert.equal(qa.cells, plan.cells.length);
  assert.ok(qa.triangles >= plan.cells.length, 'at least one triangle per cell');
  assert.ok(readFileSync(asset('revetment.glb')).length > 10_000);
  assert.equal(qa.offset, plan.band.offset);
});
