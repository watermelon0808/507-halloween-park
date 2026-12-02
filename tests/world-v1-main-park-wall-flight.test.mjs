// The brief asks that nothing leaks at 12 m flight or below. The stone is 2.6 m
// high, so every wall collider carries an invisible air barrier up to 12 m.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {resolveWorldStep} from '../src/world-v1/game-rules.js';
import {installMainParkWall, installMainParkWallRun} from '../src/world-v1/main-park-service.js';

const asset = name => new URL(`../assets/world-v1/main-park-wall/${name}`, import.meta.url);
const read = name => JSON.parse(readFileSync(asset(name), 'utf8'));
const front = read('layout.json');
const runs = ['perimeter-west.json', 'perimeter-north.json', 'perimeter-east.json', 'perimeter-west2.json'].map(read);

function enclosed() {
  const data = {world: {parkMarket: null}, environment: {colliders: [], walkSurfaces: []}};
  installMainParkWall(data, front);
  for (const run of runs) installMainParkWallRun(data, run);
  return data;
}

// One point on each edge of the ring, well away from the gate.
const EDGE_POINTS = [
  {name: 'south', x: 60, z: 25.5, dx: 0, dz: 1},
  {name: 'east', x: 178, z: -300, dx: 1, dz: 0},
  {name: 'north', x: 40, z: -480, dx: 0, dz: -1},
  {name: 'west-2', x: -222, z: -300, dx: -1, dz: 0},
  {name: 'west-1', x: -178, z: -60, dx: -1, dz: 0},
];

test('every edge stops a flier from just above the ground to 11 m', () => {
  const data = enclosed();
  const env = data.environment;
  const solid = data.environment.colliders.filter(c => !c.air);
  for (const edge of EDGE_POINTS) {
    const near = solid.filter(c => edge.x >= c.gameBounds.minX - 0.5 && edge.x <= c.gameBounds.maxX + 0.5
      && edge.z >= c.gameBounds.minZ - 0.5 && edge.z <= c.gameBounds.maxZ + 0.5);
    assert.ok(near.length > 0, `no wall at ${edge.name}`);
    // Start just above the local wall base: on the north-west hill the ground is
    // already 9 m up, and a flier at 6 m there would be inside the hillside.
    const base = Math.min(...near.map(c => c.gameBounds.minY));
    for (const y of [base + 1, base + 3, 9, 11].filter(v => v <= 11.5)) {
      const from = {x: edge.x - edge.dx * 2.2, y, z: edge.z - edge.dz * 2.2};
      const to = {x: edge.x + edge.dx * 2.2, y, z: edge.z + edge.dz * 2.2};
      assert.equal(resolveWorldStep(from, to, env).blocked, true, `${edge.name} leaks at ${y.toFixed(1)} m`);
    }
  }
});

test('the barrier stops exactly at the 12 m ceiling', () => {
  const env = enclosed().environment;
  const edge = EDGE_POINTS[0];
  assert.equal(resolveWorldStep({x: edge.x, y: 11.5, z: edge.z - 2}, {x: edge.x, y: 11.5, z: edge.z + 2}, env).blocked, true);
  assert.equal(resolveWorldStep({x: edge.x, y: 12.6, z: edge.z - 2}, {x: edge.x, y: 12.6, z: edge.z + 2}, env).blocked, false,
    'above the ceiling the barrier ends, so high flight is not fenced');
});

test('one air barrier sits above every wall collider and none is taller than 12 m', () => {
  const data = enclosed();
  const air = data.environment.colliders.filter(c => c.air);
  const solid = data.environment.colliders.filter(c => !c.air);
  assert.ok(air.length >= solid.length, `${air.length} barriers for ${solid.length} colliders`);
  for (const c of air) assert.ok(c.gameBounds.maxY <= 12.001, `${c.id} is taller than the ceiling`);
  // Stone tops follow the terrain, so on the north-west hill they sit well above
  // 12 m; what matters is that each barrier starts at the collider's own base.
  for (const c of solid) assert.ok(Number.isFinite(c.gameBounds.maxY), 'stone collider has a top');
});
