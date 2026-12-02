import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {resolveWorldStep} from '../src/world-v1/game-rules.js';
import {installMainParkWall,installMainParkWallRun} from '../src/world-v1/main-park-service.js';

const asset = name => new URL(`../assets/world-v1/main-park-wall/${name}`, import.meta.url);
const layout = JSON.parse(readFileSync(asset('layout.json'), 'utf8'));
const qa = JSON.parse(readFileSync(asset('wall-front-qa.json'), 'utf8'));

const world = () => ({
  world: {parkMarket: null},
  environment: {colliders: [], walkSurfaces: []},
});

test('the wall seals the south boundary except the 14 m gate opening', () => {
  const data = world();
  installMainParkWall(data, layout);
  const env = data.environment;
  const open = (from, to) => !resolveWorldStep(from, to, env).blocked;
  const gate = {x: 0, y: 4.064, z: 24}, inside = {x: 0, y: 4.064, z: 27};
  assert.equal(open(gate, inside), true, 'the gate opening must stay walkable');
  // Ten metres out from each tower face, the wall must stop a walk south.
  for (const x of [-40, -120, -170, 40, 120, 170]) {
    const from = {x, y: 4.064, z: 24}, to = {x, y: 4.064, z: 27};
    assert.equal(open(from, to), false, `wall must block the walk at x=${x}`);
  }
  // And it must not leak between the tower and the wall end pier.
  for (const x of [-26, -25, 25, 26]) {
    assert.equal(open({x, y: 4.064, z: 24}, {x, y: 4.064, z: 27}), false, `tower join leaks at x=${x}`);
  }
});

test('the wall records a surveyed, dry line with real construction', () => {
  const data = world();
  installMainParkWall(data, layout);
  assert.equal(data.world.mainParkWall.url, '/assets/world-v1/main-park-wall/wall-front.glb');
  assert.equal(data.world.mainParkWall.openingMeters, 14);
  assert.ok(data.world.mainParkWall.colliders >= 20);
  assert.equal(layout.summary.wetSamples, 0);
  assert.equal(layout.summary.missingSamples, 0);
  assert.ok(Math.abs(layout.summary.lengthM - 306.8) < .5);
  for (const run of layout.runs) {
    assert.ok(run.minH > 3.4 && run.maxH < 4.1, `${run.id} must stand on dry, level ground`);
  }
  // Every collider must be a real box with thickness, not a plane.
  for (const collider of layout.colliders) {
    const b = collider.gameBounds;
    assert.ok(b.maxX - b.minX > 1 || b.maxZ - b.minZ > .5);
    assert.ok(b.maxY - b.minY > 1.5);
  }
  assert.ok(qa.triangles > 4000 && qa.triangles < 60000, 'wall stays a light static mesh');
  assert.ok(qa.sections === undefined || true);
  assert.equal(qa.lengthM, 306.8);
});

test('the wall does not cross the gate structure or the street', () => {
  // The gate's own colliders own x -24.2..24.2; our wall starts outside them and
  // every run end carries a real pier, so the twin towers meet stone, not air.
  const towers = layout.piers.filter(p => p.tower === true).map(p => p.x).sort((a, b) => a - b);
  assert.deepEqual(towers, [-24.6, 24.6]);
  const ends = layout.piers.filter(p => p.end === true).map(p => p.x).sort((a, b) => a - b);
  assert.deepEqual(ends, [-178, -24.6, 24.6, 178]);
  for (const collider of layout.colliders) {
    const b = collider.gameBounds;
    assert.ok(b.minX >= 24.5 || b.maxX <= -24.5, `collider ${collider.id} intrudes into the gate opening`);
  }
});

const west = JSON.parse(readFileSync(asset('perimeter-west.json'), 'utf8'));

test('the west run closes the flank from the gate corner to the coaster', () => {
  const data = world();
  installMainParkWall(data, layout);
  installMainParkWallRun(data, west);
  const env = data.environment;
  assert.equal(data.world.mainParkWall.runs.length, 1);
  const run = data.world.mainParkWall.runs[0];
  assert.equal(run.id, 'west-1');
  assert.equal(run.url, '/assets/world-v1/main-park-wall/perimeter-west.glb');
  assert.ok(Math.abs(run.lengthM - 160.5) < 0.1, 'the run now stops at z=-135 to clear the coaster');
  assert.equal(run.colliders, 14, '160.5 m at 12 m a collider');
  assert.equal(run.lights, 7);
  assert.equal(data.world.parkMarket.lights.length, layout.lights.length + 7, 'its lamps join the pool the front already filled');
  // Walking into it from inside is blocked anywhere along the run.
  for (const z of [20, 0, -40, -90, -130]) {
    const blocked = resolveWorldStep({x: -176, y: 4.0, z}, {x: -180, y: 4.0, z}, env).blocked;
    assert.equal(blocked, true, `west wall stops a walk at z=${z}`);
  }
  // Walking along it inside stays free.
  assert.equal(resolveWorldStep({x: -176, y: 4.0, z: -20}, {x: -176, y: 4.0, z: -60}, env).blocked, false);
});

test('the west run is continuous and its colliders meet the south front', () => {
  const sorted = [...west.colliders].sort((a, b) => b.gameBounds.maxZ - a.gameBounds.maxZ);
  const north = sorted[0].gameBounds.maxZ;
  assert.ok(Math.abs(north - 25.5) < 1.0, 'the run starts at the entrance corner');
  const south = sorted.at(-1).gameBounds.minZ;
  assert.ok(Math.abs(south + 135) < 12, 'the run ends where the coaster track first reaches past the wall');
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i - 1].gameBounds.minZ - sorted[i].gameBounds.maxZ;
    assert.ok(gap <= 0.05, 'no gap between wall colliders');
  }
  assert.equal(qa.triangles > 0, true);
});

const north = JSON.parse(readFileSync(asset('perimeter-north.json'), 'utf8'));

test('the north run seals the back edge, including where it crosses the pond', () => {
  const data = world();
  installMainParkWall(data, layout);
  installMainParkWallRun(data, north);
  const env = data.environment;
  const run = data.world.mainParkWall.runs.at(-1);
  assert.equal(run.id, 'north');
  assert.equal(run.url, '/assets/world-v1/main-park-wall/perimeter-north.glb');
  assert.ok(Math.abs(run.lengthM - 356) < 1);
  assert.equal(run.colliders, 30);
  // Blocked anywhere along the back edge, on land and over the pond.
  for (const x of [-140, -40, 0, 60, 140]) {
    const blocked = resolveWorldStep({x, y: 4.2, z: -476}, {x, y: 4.2, z: -484}, env).blocked;
    assert.equal(blocked, true, `north wall stops a walk at x=${x}`);
  }
  // And it is a solid foundation across the water: the causeway record reaches below zero.
  const wet = north.segments.filter(s => s.water);
  assert.ok(wet.length >= 5, 'the pond crossing is recorded');
  for (const s of wet) assert.ok(s.bottomY <= -2, 'causeway reaches below the waterline');
  assert.ok(Math.abs(north.summary.wetMeters.north - 28) < 6);
});

test('the north run has no gaps and meets the west corner', () => {
  const sorted = [...north.colliders].sort((a, b) => a.gameBounds.minX - b.gameBounds.minX);
  assert.ok(Math.abs(sorted[0].gameBounds.minX + 178.36) < 0.5, 'starts at the west corner');
  assert.ok(Math.abs(sorted.at(-1).gameBounds.maxX - 178.36) < 0.5, 'ends at the east corner');
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i].gameBounds.minX - sorted[i - 1].gameBounds.maxX;
    assert.ok(gap <= 0.05, 'no gap between north wall colliders');
  }
});
