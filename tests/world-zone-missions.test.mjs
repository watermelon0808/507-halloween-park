import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZONES, ZONE_NPCS, WORLD_ZONE_MISSIONS, getZoneMissionTargets, getZoneHazardState, canUseZoneMagic } from '../src/world-zone-rules.js';
import { getZoneColliders } from '../src/seven-zone-layout.js';
import { createZoneProgress, startZoneMission, interactZoneTarget, learnZoneElement, tickZoneProgress, drainZoneEvents, zoneProgressSnapshot, resolveZoneEncounterStep, zoneElementRayHit } from '../src/world-zone-state.js';
import { missionPresentation, getMinecartPose, getMinecartSeatPose, createZonePresentation, createRemoteMinecarts } from '../src/world-zone-presentation.js';

function fixture(id) {
  const p = { id: 'student', name: 'Student', mode: 'walk', seated: false, travelEpoch: 0, zoneProgress: createZoneProgress(), ...ZONE_NPCS.find(n => n.zoneId === id).position };
  const m = startZoneMission(p, id, 100); drainZoneEvents(p);
  return { p, m, definition: WORLD_ZONE_MISSIONS[id] };
}
function near(p, target, mode = 'walk') { Object.assign(p, target.position, { mode, z: target.position.z + 3 }); }
function cast(p, target, element, time) { near(p, target); return learnZoneElement(p, element, { x: 0, y: .05, z: -1 }, time); }

test('sky demands ordered swept flight at the ring height, rejects touch, wrong height, stationary presence and teleport epochs', () => {
  const { p, m, definition } = fixture('sky'), first = definition.targets[0];
  Object.assign(p, first.position);
  assert.throws(() => interactZoneTarget(p, first.id, 101), e => e.code === 'ZONE_TARGET');
  p.mode = 'fly'; p.flightType = 'broom'; tickZoneProgress(p, 101); tickZoneProgress(p, 101.2); assert.deepEqual(m.completed, []);
  function cross(target, time, offset = 0, mode = 'fly', epoch = false) {
    Object.assign(p, { x: target.position.x - target.normal.x, y: target.position.y - 1 + offset, z: target.position.z - target.normal.z, mode });
    tickZoneProgress(p, time);
    p.x += target.normal.x * 2; p.z += target.normal.z * 2; if (epoch) p.travelEpoch++;
    tickZoneProgress(p, time + .2);
  }
  cross(first, 102, 8); assert.deepEqual(m.completed, []);
  cross(first, 103, 0, 'walk'); assert.deepEqual(m.completed, []);
  cross(first, 104, 0, 'fly', true); assert.deepEqual(m.completed, []);
  for (const [i, target] of definition.targets.filter(t => t.kind === 'flight').entries()) cross(target, 106 + i * 2);
  assert.equal(m.phase, 1); assert.equal(m.completed.length, 6); assert.ok(m.checkpointCompleted.length >= 3);
  const end = definition.targets.at(-1); Object.assign(p, end.position, { mode: 'walk' }); interactZoneTarget(p, end.id, 120);
  assert.equal(m.status, 'complete'); assert.ok(m.reward.score > 0);
});

test('ocean samples require real diving at three depths and the city wheel requires its actual timing window', () => {
  const { p, m, definition } = fixture('ocean');
  for (const target of definition.targets.filter(t => t.kind === 'collect')) {
    Object.assign(p, target.position, { mode: 'walk' }); assert.throws(() => interactZoneTarget(p, target.id, 102), e => e.code === 'ZONE_TARGET_TOO_FAR');
    p.mode = 'dive'; assert.equal(interactZoneTarget(p, target.id, 103), true);
  }
  assert.equal(m.phase, 1); const wheel = definition.targets.at(-1); Object.assign(p, wheel.position, { mode: 'walk' });
  assert.throws(() => interactZoneTarget(p, wheel.id, m.stageStartedAt + .1), e => e.code === 'ZONE_TIMING');
  assert.equal(m.completed.length, 3);
  assert.equal(interactZoneTarget(p, wheel.id, m.stageStartedAt + wheel.period * .6), true); assert.equal(m.status, 'complete');
});

test('the mine requires a brake, aimed water, a quiet lava window and a real twelve-second vehicle trip before settling', () => {
  const { p, m, definition } = fixture('underground'), [brake, cooler, ore, cart] = definition.targets;
  assert.ok(Math.hypot(ore.position.x - cart.position.x, ore.position.z - cart.position.z) >= 4, 'the visible ore must not intersect the persistent cart seat');
  Object.assign(p, brake.position); interactZoneTarget(p, brake.id, 101);
  assert.equal(cast(p, cooler, 'fire', 102), false); assert.equal(cast(p, cooler, 'water', 103), true);
  Object.assign(p, ore.position, { mode: 'walk' }); assert.equal(getZoneHazardState(definition.hazards[0], m.startedAt, 107.4).active, true);
  assert.throws(() => interactZoneTarget(p, ore.id, 107.4), e => e.code === 'ZONE_HAZARD');
  tickZoneProgress(p, 107.4); assert.equal(m.health, 75);
  interactZoneTarget(p, ore.id, 110); assert.equal(m.phase, 3); Object.assign(p, cart.position);
  const result = interactZoneTarget(p, cart.id, 111); assert.ok(result.minecart); assert.equal(m.status, 'active');
  const vehicle = m.vehicle; p.action = { kind: 'minecart-ride' };
  tickZoneProgress(p, vehicle.endAt - .1); assert.equal(m.status, 'active', 'a timer alone cannot complete while still at the departure point');
  Object.assign(p, vehicle.path.at(-1)); tickZoneProgress(p, vehicle.endAt); assert.equal(m.status, 'complete');
  const state = { action: { kind: 'minecart-ride', effectAt: vehicle.effectAt, movementEndAt: vehicle.endAt, path: vehicle.path } };
  assert.deepEqual(getMinecartPose(state, vehicle.effectAt).position, vehicle.path[0]); assert.deepEqual(getMinecartPose(state, vehicle.endAt).position, vehicle.path.at(-1));
  const mid = getMinecartPose(state, (vehicle.effectAt + vehicle.endAt) / 2), seat = getMinecartSeatPose(state, (vehicle.effectAt + vehicle.endAt) / 2);
  assert.ok(mid.position.x !== vehicle.path[0].x); assert.equal(seat.position.y, mid.position.y + 1.2);
});

test('forest traces unlock a bait windup, flight cannot bypass the chase and a real pursued run reaches shelter', () => {
  const { p, m, definition } = fixture('forest');
  for (const target of definition.targets.slice(0, 2)) { Object.assign(p, target.position); interactZoneTarget(p, target.id, 101); }
  const bait = definition.targets[2], shelter = definition.targets[3]; Object.assign(p, bait.position); interactZoneTarget(p, bait.id, 102);
  assert.equal(m.phase, 2); assert.ok(m.beast.startsAt > 102); p.mode = 'fly'; const failed = tickZoneProgress(p, 103);
  assert.equal(failed.warp, true); assert.equal(m.phase, 1); assert.equal(m.completed.length, 2, 'discovered tracks survive failure');
  Object.assign(p, bait.position, { mode: 'walk' }); interactZoneTarget(p, bait.id, 105);
  const o = ZONES.forest.origin, route = [{ x: o.x + 70, y: 0, z: bait.position.z }, { x: o.x + 70, y: 0, z: o.z - 45 }, { x: o.x + 29, y: 0, z: o.z - 76 }, shelter.position];
  let now = 107, index = 0;
  while (now < 175 && m.status === 'active') {
    const target = route[index], dx = target.x - p.x, dz = target.z - p.z, length = Math.hypot(dx, dz), step = Math.min(length, .57);
    if (length > .001) { p.x += dx / length * step; p.z += dz / length * step; } else if (index < route.length - 1) index++;
    tickZoneProgress(p, now); now += .1;
  }
  assert.equal(m.status, 'complete'); assert.equal(m.mistakes, 1);
});

test('ancient clues reveal a concrete identity and element order; wrong exorcism warns before hurting, correct casts complete', () => {
  const { p, m, definition } = fixture('ancient');
  for (const clue of definition.targets.slice(0, 2)) { Object.assign(p, clue.position); interactZoneTarget(p, clue.id, 101); }
  assert.equal(m.notes.length, 2); assert.match(m.notes[0], /纸伞/); assert.match(m.notes[1], /水/);
  const ghosts = definition.targets.slice(2); assert.equal(cast(p, ghosts[2], 'fire', 102), false); assert.equal(m.health, 100); assert.ok(m.encounter.attack.hitAt > 102);
  tickZoneProgress(p, 103.3); assert.equal(m.health, 75); assert.equal(m.completed.length, 2);
  for (const [i, ghost] of ghosts.entries()) assert.equal(cast(p, ghost, ghost.element, 105 + i * 7), true);
  assert.equal(m.status, 'complete'); assert.ok(drainZoneEvents(p).some(e => e.kind === 'hit' && e.element));
});

test('anime requires actual aimed weak-element hits, gives a dodge window, preserves damaged guards at checkpoints and never grants off-axis hits', () => {
  const { p, m, definition } = fixture('anime'), barrier = definition.targets[0];
  near(p, barrier); assert.equal(learnZoneElement(p, 'water', { x: 0, y: 0, z: 1 }, 101), false);
  assert.equal(cast(p, barrier, 'water', 102), true); const first = definition.targets[1];
  assert.equal(cast(p, first, 'water', 103), false); assert.equal(m.guards[first.id].hp, 45);
  assert.equal(cast(p, first, 'fire', 104), true); assert.equal(m.guards[first.id].hp, 30);
  tickZoneProgress(p, 106); const attack = m.encounter.attack; assert.ok(attack && attack.hitAt > 106);
  p.x += 5; tickZoneProgress(p, attack.hitAt); assert.equal(m.health, 100, 'walking out of the warning circle prevents damage');
  let now = attack.hitAt + 5;
  for (let i = 0; i < 4; i++) { near(p, first); tickZoneProgress(p, now); const strike = m.encounter.attack; assert.ok(strike); tickZoneProgress(p, strike.hitAt); now += 6; }
  assert.equal(m.health, 100); assert.equal(m.mistakes, 1); assert.equal(m.guards[first.id].hp, 30, 'guard damage is not erased by a player failure');
  for (const enemy of definition.targets.slice(1)) {
    while (!m.completed.includes(enemy.id)) {
      const guard = m.guards[enemy.id], weak = enemy.weakSequence[(guard?.hits || 0) % enemy.weakSequence.length];
      assert.equal(cast(p, enemy, weak, now), true); now += 7;
    }
  }
  assert.equal(m.status, 'complete'); assert.equal(p.zoneProgress.completed.includes('anime'), true);
});

test('spell line of sight cannot pass an authored wall and live guard bodies reject swept movement', () => {
  const { p, m, definition } = fixture('anime'), house = ZONES.anime.buildings[1], edge = house.position.x - house.width / 2;
  const origin = { x: edge - 1, y: house.position.y + 2, z: house.position.z }, hidden = { kind: 'enemy', position: { ...house.position, x: edge + 2 } };
  assert.ok(getZoneColliders('anime').length); assert.equal(zoneElementRayHit(p, hidden, { x: 1, y: 0, z: 0 }, origin), null);
  m.phase = 1; const enemy = definition.targets[1], a = { ...enemy.position, z: enemy.position.z + 3 }, b = { ...enemy.position, z: enemy.position.z - 3 };
  assert.equal(resolveZoneEncounterStep(a, b, m).blocked, true); m.guards[enemy.id] = { hp: 0 }; assert.equal(resolveZoneEncounterStep(a, b, m).blocked, false);
  const dormant = definition.targets[3]; assert.equal(resolveZoneEncounterStep({ ...dormant.position, z: dormant.position.z + 3 }, { ...dormant.position, z: dormant.position.z - 3 }, m).blocked, true, 'visible later-stage guardians are solid even before their attacks unlock');
});

test('day magic is scoped to an active local trial and public mission UI exposes stage, health, reward and absolute warning', () => {
  const { p, m, definition } = fixture('anime'); assert.equal(canUseZoneMagic(p, m), true); assert.equal(canUseZoneMagic(p), false);
  assert.equal(canUseZoneMagic({ x: 0, y: 0, z: 78 }, m), false); m.status = 'complete'; assert.equal(canUseZoneMagic(p, m), false); m.status = 'active';
  cast(p, definition.targets[0], 'water', 102); near(p, definition.targets[1]); tickZoneProgress(p, 105); tickZoneProgress(p, 108);
  const snapshot = zoneProgressSnapshot(p); assert.ok(!('_events' in snapshot) && !('_previous' in snapshot.mission));
  const view = missionPresentation(snapshot.mission, 108); assert.match(view.stage, /守卫/); assert.match(view.action, /瞄准|Z/); assert.equal(view.health, 100); assert.ok(view.warning.includes('范围攻击'));
  assert.ok(getZoneMissionTargets(m).length > 0);
});

function secondGuard() {
  const f = fixture('anime'); cast(f.p, f.definition.targets[0], 'water', 102);
  for (const [i, element] of ['fire', 'water', 'lightning'].entries()) cast(f.p, f.definition.targets[1], element, 110 + i * 7);
  return { ...f, target: f.definition.targets[2] };
}
test('water followed by lightning during the real wet window stuns and interrupts a pending guard strike without bonus or cooldown bypass', () => {
  const { p, m, target } = secondGuard();
  assert.equal(cast(p, target, 'water', 140), true); const guard = m.guards[target.id]; assert.equal(guard.wetUntil, 146);
  tickZoneProgress(p, 142); const warning = guard.attack; assert.ok(warning && warning.hitAt > 142.5);
  const next = guard.nextAttackAt; assert.equal(cast(p, target, 'lightning', 142.5), true);
  assert.equal(guard.hp, target.health - 30, 'the combination keeps the same two base hits');
  assert.equal(guard.stunnedUntil, 143.7); assert.equal(guard.attack, null); assert.ok(guard.nextAttackAt > next);
  tickZoneProgress(p, warning.hitAt); assert.equal(m.health, 100, 'the interrupted warning cannot later hurt the player');
  assert.ok(drainZoneEvents(p).some(event => event.title === '水雷连锁·打断'));
  const view = missionPresentation(zoneProgressSnapshot(p).mission, 143); assert.match(view.detail, /湿润/); assert.match(view.warning, /眩晕/);
});
test('lightning after wetness expires remains a normal weak hit and cannot erase a queued enemy attack', () => {
  const { p, m, target } = secondGuard(); cast(p, target, 'water', 140);
  tickZoneProgress(p, 146.1); const guard = m.guards[target.id], attack = guard.attack;
  assert.ok(attack && attack.hitAt > 146.2); assert.equal(cast(p, target, 'lightning', 146.2), true);
  assert.ok(!guard.stunnedUntil); assert.equal(guard.attack, attack); assert.equal(guard.hp, target.health - 30);
  assert.ok(!drainZoneEvents(p).some(event => event.title === '水雷连锁·打断'));
});

test('authored machinery stays present, its lever moves continuously to a held stop, and a completed wheel freezes rather than disappearing', () => {
  const scene = new THREE.Scene(), getTemplate = name => { const group = new THREE.Group(), hinge = new THREE.Object3D(); hinge.matrixAutoUpdate = false; hinge.userData.mission_part = name === 'mission-lever' ? 'lever-handle' : name === 'mission-valve' ? 'valve-handle' : 'decor'; group.add(hinge); return group; };
  const view = createZonePresentation({ scene, getTemplate }), { p, m, definition } = fixture('underground');
  view.update(m, 100, p); const lever = scene.getObjectByName('zone-objective-mine-brake'); assert.equal(lever.visible, true);
  assert.equal(scene.getObjectByName('zone-objective-mine-cart').visible, true, 'later machinery is already present');
  Object.assign(p, definition.targets[0].position); interactZoneTarget(p, definition.targets[0].id, 101);
  view.update(m, 101, p); assert.ok(Math.abs(lever.children[0].rotation.x) < 1e-9);
  view.update(m, 101.3, p); assert.ok(lever.children[0].rotation.x < 0 && lever.children[0].rotation.x > -.65);
  scene.updateMatrixWorld(true); assert.equal(lever.children[0].matrixAutoUpdate, true); assert.ok(Math.abs(lever.children[0].matrix.elements[6]) > .1, 'the authored loader freezes static matrices; hinge quaternion changes must reach the real render transform');
  view.update(m, 102, p); assert.ok(Math.abs(lever.children[0].rotation.x + .65) < 1e-9); assert.equal(lever.visible, true); assert.equal(lever.scale.x, 1);
  const ocean = fixture('ocean'); for (const target of ocean.definition.targets.slice(0, 3)) { Object.assign(ocean.p, target.position, { mode: 'dive' }); interactZoneTarget(ocean.p, target.id, 103); }
  const wheel = ocean.definition.targets.at(-1); Object.assign(ocean.p, wheel.position, { mode: 'walk' }); const stop = ocean.m.stageStartedAt + wheel.period * .6; interactZoneTarget(ocean.p, wheel.id, stop);
  view.update(ocean.m, stop + 1, ocean.p); const object = scene.getObjectByName('zone-objective-ocean-tide-wheel'), orientation = object.children[0].quaternion.clone();
  view.update(ocean.m, stop + 2, ocean.p); assert.ok(object.children[0].quaternion.angleTo(orientation) < 1e-9); assert.equal(object.visible, true); assert.equal(object.scale.x, 1);
  view.dispose(); assert.equal(scene.children.length, 0);
});

test('another student sees the authored minecart and true rolling wheels on the shared absolute path, without needing the same private mission', () => {
  const scene = new THREE.Scene(), template = new THREE.Group(), wheel = new THREE.Object3D(); wheel.userData = { mission_part: 'wheel', wheel_radius: .3 }; wheel.matrixAutoUpdate = false; template.add(wheel);
  const carts = createRemoteMinecarts({ scene, getTemplate: name => name === 'mission-minecart' ? template.clone(true) : null });
  const path = WORLD_ZONE_MISSIONS.underground.minecart.path, action = { kind: 'minecart-ride', effectAt: 101.2, movementEndAt: 113.2, path };
  const peer = { id: 'peer', ...path[0], action }; carts.update([peer], 106, 'self', path[0]);
  const object = scene.getObjectByName('remote-minecart-peer'), pose = getMinecartPose(peer, 106);
  assert.ok(object?.visible); assert.ok(object.position.distanceTo(new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z)) < 1e-9);
  scene.updateMatrixWorld(true); assert.equal(object.children[0].matrixAutoUpdate, true); assert.ok(object.children[0].quaternion.angleTo(new THREE.Quaternion()) > .01);
  Object.assign(peer, path.at(-1), { action: null }); carts.update([peer], 114, 'self', path.at(-1)); assert.equal(scene.children.length, 1, 'the cart remains while its rider dismounts nearby');
  carts.update([], 115, 'self', path.at(-1)); assert.equal(scene.children.length, 0); carts.dispose();
});

test('completion removes old danger and interaction prompts and clearly names the earned reward', () => {
  const { m } = fixture('sky'); m.status = 'complete'; m.completedAt = 180; m.reward = { title: '风廊印章', score: 900 };
  const view = missionPresentation(m, 182); assert.equal(view.warning, ''); assert.equal(view.target, null); assert.match(view.instruction, /风廊印章/); assert.ok(!view.action.includes('E 互动'));
});
