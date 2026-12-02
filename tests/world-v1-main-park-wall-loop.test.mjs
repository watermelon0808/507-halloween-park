// The whole perimeter: every edge of the loop must stop a walk, the gate is the only
// opening, and the five records together form one closed ring.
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

// The wall line the five records draw, in order, walking the loop.
const RING = [
  [-178, 25.5], [178, 25.5], [178, -480], [-222, -480], [-222, -135], [-178, -135],
];

function outwardSample(a, b, f) {
  const along = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = Math.hypot(dx, dz) || 1;
  // Outward normal for a clockwise ring in XZ.
  // Outward normal for this ring order is the left-hand one.
  return {point: along, normal: [-dz / length, dx / length]};
}

test('the five records form one closed ring', () => {
  const data = enclosed();
  assert.equal(data.world.mainParkWall.closed, true, 'the park reports a closed wall');
  assert.equal(data.world.mainParkWall.runs.length, 4);
  const total = 306.8 + runs.reduce((sum, run) => sum + run.summary.lengthM, 0);
  assert.ok(total > 1750 && total < 1800, `perimeter is ${total.toFixed(1)} m`);
});

test('every edge stops a walk outward, with the gate as the only opening', () => {
  const data = enclosed();
  const env = data.environment;
  // Probe at the wall's own height: the ground rises to ~10 m at the north-west
  // corner, so a fixed eye height would walk over a wall that is really there.
  const wall = [...front.colliders, ...runs.flatMap(run => run.colliders)].map(c => c.gameBounds);
  let probes = 0;
  for (let edge = 0; edge < RING.length; edge++) {
    const a = RING[edge], b = RING[(edge + 1) % RING.length];
    for (const f of [0.08, 0.22, 0.38, 0.5, 0.62, 0.78, 0.92]) {
      const {point, normal} = outwardSample(a, b, f);
      // The gate structure owns x -24.6..24.6 on this line (it has its own
      // colliders and its own test); the wall record only owns the stone outside it.
      if (Math.abs(point[1] - 25.5) < 0.5 && Math.abs(point[0]) < 24.6) continue;
      const [px, pz] = point;
      const near = wall.filter(box => px >= box.minX - 0.5 && px <= box.maxX + 0.5 && pz >= box.minZ - 0.5 && pz <= box.maxZ + 0.5);
      assert.ok(near.length > 0, `no wall record at ${px.toFixed(0)},${pz.toFixed(0)}`);
      const y = Math.min(9, Math.max(4.2, (Math.min(...near.map(b => b.minY)) + Math.max(...near.map(b => b.maxY))) / 2));
      const inside = {x: px - normal[0] * 2.2, y, z: pz - normal[1] * 2.2};
      const outside = {x: px + normal[0] * 2.2, y, z: pz + normal[1] * 2.2};
      assert.equal(resolveWorldStep(inside, outside, env).blocked, true, `edge ${edge} at ${px.toFixed(0)},${pz.toFixed(0)} leaks`);
      probes++;
    }
  }
  assert.ok(probes >= 35, `probed ${probes} outward crossings`);
});

test('the gate stays the way in', () => {
  const data = enclosed();
  const env = data.environment;
  const walk = (from, to) => resolveWorldStep(from, to, env).blocked;
  assert.equal(walk({x: 0, y: 4.064, z: 24}, {x: 0, y: 4.064, z: 27}), false, 'gate opening');
  // Between the gate and the towers the gatehouse carries the collision (its own
  // record: 507-004:gate:jamb-*), so the wall record is only checked outside it.
  assert.equal(walk({x: 30, y: 4.064, z: 24}, {x: 30, y: 4.064, z: 27}), true, 'stone wall outside the gatehouse');
});
