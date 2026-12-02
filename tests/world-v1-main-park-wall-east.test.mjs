// The east flank: a 504 m sea wall on the boundary, with the waterfront stretches
// founded below the waterline and the south-east corner patched to the entrance front.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {resolveWorldStep} from '../src/world-v1/game-rules.js';
import {installMainParkWall, installMainParkWallRun} from '../src/world-v1/main-park-service.js';

const asset = name => new URL(`../assets/world-v1/main-park-wall/${name}`, import.meta.url);
const front = JSON.parse(readFileSync(asset('layout.json'), 'utf8'));
const east = JSON.parse(readFileSync(asset('perimeter-east.json'), 'utf8'));

function world() {
  return {world: {parkMarket: null}, environment: {colliders: [], walkSurfaces: []}};
}

test('the east flank is a continuous sea wall from the entrance corner to the north', () => {
  const data = world();
  installMainParkWall(data, front);
  installMainParkWallRun(data, east);
  const run = data.world.mainParkWall.runs.at(-1);
  assert.equal(run.id, 'east');
  assert.equal(run.url, '/assets/world-v1/main-park-wall/perimeter-east.glb');
  assert.ok(Math.abs(run.lengthM - 504) < 1);
  assert.equal(run.colliders, 43);
  const sorted = [...east.colliders].sort((a, b) => b.gameBounds.maxZ - a.gameBounds.maxZ);
  assert.ok(Math.abs(sorted[0].gameBounds.maxZ - 25.86) < 0.2, 'meets the entrance front at z=25.5');
  assert.ok(Math.abs(sorted.at(-1).gameBounds.minZ + 480.36) < 0.5, 'reaches the north-west line');
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i - 1].gameBounds.minZ - sorted[i].gameBounds.maxZ <= 0.05, 'no gap along the east wall');
  }
});

test('walking out over the east boundary is blocked on land and over water', () => {
  const data = world();
  installMainParkWall(data, front);
  installMainParkWallRun(data, east);
  const env = data.environment;
  for (const z of [20, -60, -140, -200, -300, -420, -470]) {
    const blocked = resolveWorldStep({x: 176, y: 4.2, z}, {x: 182, y: 4.2, z}, env).blocked;
    assert.equal(blocked, true, `east wall stops a walk at z=${z}`);
  }
  // The waterfront sections are founded below the waterline.
  const wet = east.segments.filter(s => s.water);
  assert.ok(wet.length > 20, 'the sea-wall stretches are recorded');
  for (const s of wet) assert.ok(s.bottomY <= -2, 'sea wall reaches below the water');
});

test('the south-east corner patch closes the notch to the entrance front', () => {
  const patch = east.colliders.find(c => c.id === 'main-park-wall:east:corner');
  assert.ok(patch, 'the corner collider exists');
  assert.ok(patch.gameBounds.maxZ >= 25.5 - 0.01, 'it reaches the front line');
  const data = world();
  installMainParkWall(data, front);
  installMainParkWallRun(data, east);
  const blocked = resolveWorldStep({x: 177, y: 4.2, z: 25.2}, {x: 181, y: 4.2, z: 25.2}, data.environment).blocked;
  assert.equal(blocked, true, 'no squeezing through the corner');
});
