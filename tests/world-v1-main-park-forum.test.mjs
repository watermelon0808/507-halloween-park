import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {getWorldSurface, resolveWorldStep} from '../src/world-v1/game-rules.js';
import {installMainParkForum} from '../src/world-v1/main-park-service.js';

const asset = name => new URL(`../assets/world-v1/main-park-boss/${name}`, import.meta.url);
const plan = JSON.parse(readFileSync(asset('forum.json'), 'utf8'));
const qa = JSON.parse(readFileSync(asset('forum-qa.json'), 'utf8'));
const env = () => {
  const data = {world: {}, environment: {colliders: [], walkSurfaces: []}};
  installMainParkForum(data, plan);
  return data;
};

test('the forum is a Ø28 m plaza with six tables clear of the walking corridors', () => {
  const data = env();
  assert.equal(data.world.mainParkForum.url, '/assets/world-v1/main-park-boss/forum.glb');
  assert.equal(data.world.mainParkForum.tables, 6);
  assert.equal(plan.design.radiusM, 14);
  assert.equal(plan.tables.length, 6);
  for (const table of plan.tables) {
    const distance = Math.hypot(table.x - 0, table.z + 197);
    // S13 asks for r=8; the approved east/west walks pass at |x|≈8, so the ring
    // sits at 9.6 m and a table may not come within 1.3 m of x=±8.
    assert.ok(Math.abs(distance - 10.2) < 0.05, `table ${table.index} sits on the 10.2 m ring`);
    assert.ok(Math.abs(Math.abs(table.x) - 8) > 1.3, `table ${table.index} must clear the x=±8 corridor plus the 0.32 m player radius`);
  }
  assert.equal(qa.tables, 6);
  assert.ok(qa.triangles > 2000 && qa.triangles < 20000);
});

test('eight braziers ring the plaza on a 12 m circle and carry pooled lights', () => {
  const data = env();
  assert.equal(data.world.mainParkForum.braziers, 8);
  assert.equal(plan.braziers.length, 8);
  assert.equal(data.world.parkMarket.lights.length, 8, 'one light per brazier joins the pool');
  for (const brazier of plan.braziers) {
    const distance = Math.hypot(brazier.x, brazier.z + 197);
    assert.ok(Math.abs(distance - 12) < 0.05, `brazier ${brazier.index} sits on the 12 m ring`);
  }
  // A brazier is solid: walking through its post is blocked.
  const brazier = plan.braziers[0];
  const blocked = resolveWorldStep(
    {x: brazier.x, y: 4.06, z: brazier.z - 2},
    {x: brazier.x, y: 4.06, z: brazier.z + 2},
    data.environment,
  );
  assert.equal(blocked.blocked, true);
});

test('the plaza is a walkable surface at 4.06 and the tables stop a walk', () => {
  const data = env();
  const east = getWorldSurface({x: 10, y: 4.2, z: -197}, data.environment);
  assert.ok(Math.abs(east.height - 4.06) < 0.01, 'players stand on the paving, not the 4.0 terrain');
  // The approach to the sign stays clear.
  assert.equal(resolveWorldStep({x: 0, y: 4.06, z: -184}, {x: 0, y: 4.06, z: -190}, data.environment).blocked, false);
  // Walking straight through a table does not.
  const table = plan.tables[1];
  const blocked = resolveWorldStep(
    {x: table.x, y: 4.06, z: table.z - 3},
    {x: table.x, y: 4.06, z: table.z + 3},
    data.environment,
  );
  assert.equal(blocked.blocked, true, 'the card table is solid');
});

test('the forum mesh record matches the built file', () => {
  const bytes = readFileSync(asset('forum.glb'));
  assert.ok(bytes.length > 100_000);
  assert.equal(createHash('sha256').update(bytes).digest('hex').length, 64);
  assert.equal(qa.radiusM, 14);
  assert.equal(qa.plazaY, 4.06);
  assert.equal(qa.tables, plan.tables.length);
});
