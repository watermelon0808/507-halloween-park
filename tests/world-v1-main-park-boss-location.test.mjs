import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {getWorldSurface, resolveWorldStep, worldDistance} from '../src/world-v1/game-rules.js';
import {installMainParkMarket, MAIN_PARK_BOSS_NAME} from '../src/world-v1/main-park-service.js';
import {PARK_BOSS_HOST_ID} from '../src/world-v1/park-boss.js';
import {getWaterVolume} from '../src/world-v1/terrain-rules.js';

const asset = name => new URL(`../assets/world-v1/main-park-boss/${name}`, import.meta.url);
const layout = JSON.parse(readFileSync(asset('layout.json'), 'utf8'));
const point = ([x, y, z]) => ({x, y, z});

test('central boss map arrival and approach reach a working interaction west of the avenue', () => {
  const data = {world: {park: {destinations: []}}, environment: {colliders: [], walkSurfaces: []}, rideDefs: {}, npcs: []};
  installMainParkMarket(data, layout);
  const [arrival] = data.world.park.destinations;
  const actor = data.npcs.find(n => n.id === PARK_BOSS_HOST_ID);
  const at = point(arrival.position);
  assert.equal(arrival.id, 'park:boss-court');
  assert.equal(arrival.name, MAIN_PARK_BOSS_NAME);
  assert.ok(at.x < 0 && at.x > -30 && at.z < -75 && at.z > -115);
  assert.ok(worldDistance(at, actor.position) < actor.interactionRadius - .5);
  assert.ok(!getWaterVolume(at));
  assert.ok(Math.abs(getWorldSurface(at, data.environment).height - at.y) < .01);
  const deckFront = {x: at.x, y: layout.origin[1] + .33, z: layout.origin[2] + 6.6};
  assert.equal(resolveWorldStep(at, deckFront, data.environment).blocked, false);
  assert.equal(resolveWorldStep(at, actor.position, data.environment).blocked, false);
  assert.deepEqual(data.world.parkMarket.court.statueSocket, point(layout.statueSocket));
  assert.ok(Math.abs(layout.statueSocket[1] - layout.origin[1] - 1.658) < 1e-8);
});

test('the authored boss sign exports visible gold lettering and collision without blocking the walk', () => {
  const buffer = readFileSync(asset('court.glb'));
  const json = JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12)));
  assert.ok(json.materials.some(material => material.name.includes('enamel gold lettering')));
  const [left,right,header] = ['main-boss-sign-post-1','main-boss-sign-post-2','main-boss-sign-panel']
    .map(id => layout.colliders.find(collider => collider.id === id));
  assert.ok(right.minX-left.maxX > 5);
  assert.ok(header.minY-layout.origin[1] > 2.5);
});
