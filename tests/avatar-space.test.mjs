import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAvatarSpace } from '../src/avatar-space.js';
import { PARK_BOUNDS } from '../src/expansion-rules.js';

const overlaps = (p, radius, colliders) => colliders.some(c =>
  p.x > c.minX - radius && p.x < c.maxX + radius &&
  p.z > c.minZ - radius && p.z < c.maxZ + radius);

test('growing beside a wall pushes the avatar out along the minimum axis and leaves room to walk', () => {
  const colliders = [{ minX: 0, maxX: 4, minZ: -4, maxZ: 4 }];
  const p = { x: -0.36, y: 0, z: 0 };
  resolveAvatarSpace(p, 0.35, colliders);
  assert.equal(p.x, -0.36);
  resolveAvatarSpace(p, 1.05, colliders);
  assert.equal(p.x, -1.05);
  assert.equal(p.z, 0);
  assert.equal(p.y, 0);
  assert.ok(!overlaps(p, 1.05, colliders));
  p.x -= 0.1;
  assert.ok(!overlaps(p, 1.05, colliders), 'walking away must be possible');
});

test('open ground does not drift as the avatar changes size', () => {
  const p = { x: 12, y: 3, z: 16 };
  const colliders = [{ minX: -10, maxX: -5, minZ: -10, maxZ: -5 }];
  for (const radius of [0.35, 0.7, 1.05, 0.7, 0.35]) assert.equal(resolveAvatarSpace(p, radius, colliders), p);
  assert.deepEqual(p, { x: 12, y: 3, z: 16 });
});

test('overlapping walls and park corners resolve within the finite park boundary', () => {
  const cases = [
    { p: { x: 0, z: 0 }, radius: 1, colliders: [
      { minX: -10, maxX: 1, minZ: -10, maxZ: 10 },
      { minX: -1, maxX: 10, minZ: -10, maxZ: 10 },
    ] },
    { p: { x: 61.8, z: 61.8 }, radius: 1.05, colliders: [
      { minX: 59, maxX: 65, minZ: 58, maxZ: 61 },
      { minX: 58, maxX: 61, minZ: 59, maxZ: 65 },
    ] },
    { p: { x: 145, z: -145 }, radius: 1.05, colliders: [] },
  ];
  for (const { p, radius, colliders } of cases) {
    resolveAvatarSpace(p, radius, colliders);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z));
    assert.ok(p.x>=PARK_BOUNDS.minX&&p.x<=PARK_BOUNDS.maxX&&p.z>=PARK_BOUNDS.minZ&&p.z<=PARK_BOUNDS.maxZ);
    assert.ok(!overlaps(p, radius, colliders));
    const settled = { ...p };
    resolveAvatarSpace(p, radius, colliders);
    assert.deepEqual(p, settled, 'resolved points must stay settled');
  }
});

test('walking and growing retain positions beyond the original park edge',()=>{
  const point={x:91,y:0,z:-78};resolveAvatarSpace(point,1.05,[]);assert.deepEqual(point,{x:91,y:0,z:-78});
});

test('stacked surface and underwater walls only constrain avatars on the matching floor',()=>{
  const underseaWall={minX:48,maxX:52,minZ:-3,maxZ:3,minY:-42,maxY:-36};
  const surfaceWall={minX:48,maxX:52,minZ:-3,maxZ:3,minY:0,maxY:7};
  const surface={x:50,y:0,z:0};resolveAvatarSpace(surface,.35,[underseaWall]);assert.deepEqual(surface,{x:50,y:0,z:0});
  const deep={x:50,y:-42,z:0};resolveAvatarSpace(deep,.35,[surfaceWall]);assert.deepEqual(deep,{x:50,y:-42,z:0});
  resolveAvatarSpace(deep,.35,[underseaWall]);assert.equal(deep.y,-42);assert.ok(deep.x!==50||deep.z!==0,'a real wall at the city floor must still block');
});
