import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {getWorldSurface, resolveWorldStep, worldDistance} from '../src/world-v1/game-rules.js';
import {installMainParkMarket, MAIN_PARK_BOSS_NAME} from '../src/world-v1/main-park-service.js';
import {PARK_BOSS_HOST_ID} from '../src/world-v1/park-boss.js';
import {getWaterVolume} from '../src/world-v1/terrain-rules.js';

const asset = name => new URL(`../assets/world-v1/main-park-boss/${name}`, import.meta.url);
const layout = JSON.parse(readFileSync(asset('layout.json'), 'utf8'));
const point = ([x, y, z]) => ({x, y, z});

test('central boss plaza faces the main avenue and has a clear direct approach', () => {
  const data = {world: {park: {destinations: []}}, environment: {colliders: [], walkSurfaces: []}, rideDefs: {}, npcs: []};
  installMainParkMarket(data, layout);
  const [arrival] = data.world.park.destinations;
  const actor = data.npcs.find(n => n.id === PARK_BOSS_HOST_ID);
  const at = point(arrival.position);
  assert.equal(arrival.id, 'park:boss-court');
  assert.equal(arrival.name, MAIN_PARK_BOSS_NAME);
  assert.equal(at.x,0);
  assert.deepEqual(layout.origin,[0,4,-197]);
  assert.ok(at.z>layout.origin[2]+8&&at.z< -182);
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

test('the central boss is the 8 m hero derivative standing on the deck socket', () => {
  const data = {world: {park: {destinations: []}}, environment: {colliders: [], walkSurfaces: []}, rideDefs: {}, npcs: []};
  installMainParkMarket(data, layout);
  const court = data.world.parkMarket.court;
  // The retired 13 m memorial statue and its off-stage monumentPosition must not
  // be reachable from the normal game any more.
  assert.equal(court.statueUrl, '/assets/world-v1/main-park-boss/hero-court-8m.glb');
  assert.equal(court.monumentPosition, undefined);
  assert.equal(court.statueYaw, 0);
  // Height is a layout record, so the runtime staging, the footprint and any
  // future collider stay in step instead of a number hidden in the loader.
  assert.equal(layout.statueHeight, 8);
  assert.equal(court.statueHeight, 8);
  assert.deepEqual(court.statueSocket, point(layout.statueSocket));

  const record = JSON.parse(readFileSync(asset('hero-court-8m-qa.json'), 'utf8'));
  const bytes = readFileSync(asset('hero-court-8m.glb'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), record.sha256);
  assert.equal(record.sourceSha256, 'e40c64626f0380b649be4186e40cf3e5847b263258d4743e13a866def0c483b6');
  const source = readFileSync(asset('hero-court-6m.glb'));
  const bin = glb => glb.subarray(20 + glb.readUInt32LE(12));
  assert.deepEqual(bin(bytes), bin(source), 'preserves source skin, geometry and textures');
  assert.equal(record.measured.triangles, 38797);
  assert.ok(Math.abs(record.measured.size[2] - 8) < 1e-3);
  assert.ok(Math.abs(record.measured.min[2]) < 1e-3);
  assert.ok(record.measured.footRadiusAt12cm < 1.95);
  assert.ok(/\+Z/.test(record.facing));
});
