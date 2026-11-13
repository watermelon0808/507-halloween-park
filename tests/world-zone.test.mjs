import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZONES, ZONE_POOLS, ZONE_NPCS, ZONE_TRAIN, WORLD_ZONE_MISSIONS, ACADEMY_FIELD, getWorldZone, getWorldZoneFloor, resolveWorldZoneStep, getZoneTrainPose, getSnitchPosition } from '../src/world-zone-rules.js';
import { getBroomFlightRange, canUseBroomAt, resolveBroomStep } from '../src/broom-rules.js';
import { createZoneProgress, startZoneMission, interactZoneTarget, learnZoneElement, createQuidditch, joinQuidditch, leaveQuidditch, startQuidditch, tickQuidditch, throwQuaffle, catchSnitch, quidditchSnapshot, getQuaffleHandOrigin } from '../src/world-zone-state.js';
import { createWorldZoneClient } from '../src/world-zone-client.js';
import { PASSPORT_ENTRIES } from '../src/passport.js';
import { createAction, getActionPose } from '../src/action-rules.js';
import { COMMON_COLLIDERS, COMMON_PORTALS } from '../src/seven-zone-layout.js';

const player = (id = 'p') => ({ id, name: id, x: 0, y: 0, z: 0, yaw: 0, mode: 'walk', seated: false, zoneProgress: createZoneProgress() });
test('all nine mission catalogs expose real stages and distinct operation kinds, and the academy keeps its ordered three-element loop', () => {
  assert.equal(Object.keys(WORLD_ZONE_MISSIONS).length, 9);
  assert.ok(WORLD_ZONE_MISSIONS.sky.targets.some(t => t.kind === 'flight'));
  assert.ok(WORLD_ZONE_MISSIONS.ocean.targets.some(t => t.requireMode === 'dive'));
  assert.ok(WORLD_ZONE_MISSIONS.underground.targets.some(t => t.kind === 'cart'));
  assert.ok(WORLD_ZONE_MISSIONS.forest.targets.some(t => t.kind === 'escape'));
  assert.ok(WORLD_ZONE_MISSIONS.ancient.targets.some(t => t.kind === 'exorcise'));
  assert.ok(WORLD_ZONE_MISSIONS.anime.targets.some(t => t.kind === 'enemy'));
  for (const mission of Object.values(WORLD_ZONE_MISSIONS)) {
    assert.ok(mission.stages.length > 0, `${mission.id}: stage text is part of the mission contract`);
    for (let phase = 0; phase < mission.stages.length; phase++) assert.ok(mission.targets.some(target => (target.stage || 0) === phase), `${mission.id}: stage ${phase} has a real operation`);
    assert.ok(mission.targets.every(target => Object.values(target.position).every(Number.isFinite)));
  }
  const p = player(), mission = WORLD_ZONE_MISSIONS.academy;
  Object.assign(p, ZONE_NPCS.find(npc => npc.zoneId === 'academy').position); startZoneMission(p, 'academy', 100);
  for (const [index, target] of mission.targets.entries()) {
    Object.assign(p, target.position); p.z += 4;
    assert.equal(learnZoneElement(p, target.element, { x: 0, y: 0, z: -1 }, 102 + index), true);
  }
  assert.equal(p.zoneProgress.mission.status, 'complete');
});

test('sky and underground floors, local flight ceilings and opened-door wall sweeps stay authoritative', () => {
  for (const id of ['sky', 'underground']) {
    const zone = ZONES[id], p = { ...zone.spawn };
    assert.equal(getWorldZoneFloor(p), zone.floor); assert.equal(canUseBroomAt(p), true);
    assert.equal(getBroomFlightRange(p).min, zone.floor + .8);
    assert.equal(getBroomFlightRange(p).max, id === 'sky' ? 102 : -8);
    assert.equal(resolveWorldZoneStep(p, { ...p, y: zone.floor - 1 }, 'walk').blocked, true);
    assert.equal(resolveWorldZoneStep(p, { ...p, y: getBroomFlightRange(p).max + .01 }, 'fly').blocked, true);
    const house = zone.buildings[1], edge = house.position.x - house.width / 2;
    const a = { x: edge - 1, y: zone.floor, z: house.position.z }, b = { ...a, x: edge + 1 };
    assert.equal(resolveWorldZoneStep(a, b).blocked, true);
    const door = { x: house.position.x, y: zone.floor, z: house.position.z + house.depth / 2 + 1 };
    assert.equal(resolveWorldZoneStep(door, { ...door, z: door.z - 2 }).blocked, false);
  }
  assert.equal(getWorldZoneFloor({ x: 0, y: 0, z: 78 }), null); assert.equal(getBroomFlightRange({ x: 0, z: 78 }).max, 30);
  const next = { ...ZONES.sky.spawn, y: 0 }; assert.equal(resolveWorldZoneStep({ x: 0, y: 0, z: -310 }, next).blocked, false, 'walking below the island must not assert its elevated floor');
  for (const pool of Object.values(ZONE_POOLS)) assert.ok(pool.buildings.length >= 3);
  const first = getZoneTrainPose(0), last = getZoneTrainPose(1); assert.deepEqual(first.position, { x: 0, y: 0, z: -112 }); assert.deepEqual(last.position, ZONE_TRAIN.path.at(-1));
  for (let p = 0; p <= 1; p += .01) assert.ok([...Object.values(getZoneTrainPose(p).position), getZoneTrainPose(p).yaw].every(Number.isFinite));
});

test('elevated and underground zones use finite height without capturing ground-level travellers or weakening sky flight bounds', () => {
  for (const id of ['sky', 'underground']) {
    const zone = ZONES[id], ground = { x: zone.origin.x, y: 0, z: zone.origin.z };
    assert.equal(getWorldZone(ground), null, `${id} must not claim the surface above or below it`);
    assert.equal(getWorldZoneFloor(ground), null);
    assert.equal(getBroomFlightRange(ground).max, id === 'sky' ? 27 : 30, 'surface flight stays below the island underside instead of acquiring its elevated floor');
    const step = { ...ground, x: ground.x + .2 };
    assert.deepEqual(resolveWorldZoneStep(ground, step), { position: step, mode: 'walk', blocked: false });
    assert.equal(getWorldZone(zone.spawn)?.id, id);
    const low = zone.floor - 2, high = id === 'sky' ? zone.floor + 70 : zone.ceiling + 2;
    for (const y of [low, high]) assert.equal(getWorldZone({ ...zone.origin, y })?.id, id);
    for (const y of [low - .01, high + .01]) assert.equal(getWorldZone({ ...zone.origin, y }), null);
    for (const y of [undefined, NaN, Infinity, -Infinity]) assert.equal(getWorldZone({ ...zone.origin, y }), null);
  }
  const sky = ZONES.sky, rim = { x: sky.origin.x + sky.radius - .1, y: sky.floor + 8, z: sky.origin.z };
  assert.equal(resolveWorldZoneStep(rim, { ...rim, x: rim.x + .2 }, 'fly').blocked, true, 'flight cannot escape the high island edge');
  assert.equal(resolveWorldZoneStep(rim, { ...rim, y: sky.floor + 30.01 }, 'fly').blocked, true, 'flight still obeys the 30-metre local ceiling');
  assert.equal(resolveWorldZoneStep(rim, { ...rim, y: 0 }, 'fly').blocked, true, 'an existing sky flight cannot jump to the ground layer');
  assert.equal(getWorldZone({ ...ZONES.forest.origin, y: 80 })?.id, 'forest', 'surface regions retain planar selection');
  assert.equal(getWorldZone({ ...ZONES.ocean.origin, y: -2 })?.id, 'ocean', 'ocean selection retains its existing water-region semantics');
});

test('surface broom altitude leaves two metres below the shared Blender island underside while its upper layer keeps local flight', () => {
  const sky = ZONES.sky;
  for (const [radius, expected] of [[0, 27], [3, 28.25], [6, 29.5], [12, 30], [95, 30], [96, 30]]) {
    const ground = { x: sky.origin.x + radius, y: 0, z: sky.origin.z };
    assert.equal(getBroomFlightRange(ground).max, expected, `radial offset ${radius}`);
    assert.equal(getBroomFlightRange({ ...ground, y: expected }).floor, 0);
  }
  assert.equal(canUseBroomAt({ ...sky.origin, y: 27 }), true);
  assert.equal(canUseBroomAt({ ...sky.origin, y: 27.01 }), false, 'the rider head must not enter the rock tip at y=29');
  const a = { x: sky.origin.x - 3.5, y: 28.4, z: sky.origin.z }, b = { ...a, x: sky.origin.x + 3.5 };
  assert.equal(canUseBroomAt(a) && canUseBroomAt(b), true);
  assert.equal(resolveBroomStep(a, b).blocked, true, 'a delayed movement packet cannot cut through the tip between two legal endpoints');
  assert.equal(resolveBroomStep(b, a).blocked, true);
  assert.equal(resolveBroomStep({ ...a, y: 27 }, { ...b, y: 27 }).blocked, false);
  assert.equal(resolveBroomStep({ ...a, z: sky.origin.z + 8 }, { ...b, z: sky.origin.z + 8 }).blocked, false);
  assert.equal(getBroomFlightRange(sky.spawn).max, 102);
  assert.equal(getBroomFlightRange(ZONES.underground.spawn).max, -8);
});

test('common portal and station roofs block the rider head and full vertical sweeps while open space below remains usable', () => {
  const openings = [...COMMON_PORTALS.map(portal => ({ id: portal.id, ...portal.position })), { id: 'station', x: 3, y: 0, z: -117.2 }];
  for (const point of openings) {
    const roofs = COMMON_COLLIDERS.filter(box => box.minY > 2 && point.x >= box.minX - .45 && point.x <= box.maxX + .45 && point.z >= box.minZ - .45 && point.z <= box.maxZ + .45);
    assert.ok(roofs.length, `${point.id}: the visible canopy needs real overhead collision`);
    const minY = Math.min(...roofs.map(box => box.minY)), maxY = Math.max(...roofs.map(box => box.maxY));
    const below = { ...point, y: 0 }, above = { ...point, y: maxY + .05 };
    assert.equal(canUseBroomAt(below), true, `${point.id}: the open ground below the actual roof stays usable`);
    assert.equal(canUseBroomAt({ ...point, y: minY - 1.7 }), false, `${point.id}: the head cannot enter before the feet touch`);
    assert.equal(canUseBroomAt(above), true, `${point.id}: flight above the roof remains possible`);
    assert.equal(resolveBroomStep(below, above).blocked, true, `${point.id}: rising cannot cross the whole roof between packets`);
    assert.equal(resolveBroomStep(above, below).blocked, true, `${point.id}: descending cannot pass through the roof`);
  }
});

test('3v3 roles, physical goal crossing, 50-point snitch termination and five-minute draws are real rules', () => {
  const match = createQuidditch(100), p = player(), q = player('q');
  const slot = joinQuidditch(match, p, 'amber', 'chaser'); joinQuidditch(match, q, 'violet', 'seeker');
  assert.equal(match.slots.length, 6); assert.equal(match.slots.filter(s => s.npc).length, 4);
  assert.equal(match.slots.filter(s => s.role === 'seeker').length, 2);
  assert.throws(() => startQuidditch(match, q.id, 100), e => e.code === 'QUIDDITCH_CAPTAIN');
  startQuidditch(match, p.id, 100);
  Object.assign(slot, { x: ACADEMY_FIELD.center.x + 38, y: 14, z: ACADEMY_FIELD.center.z, entered: true });
  Object.assign(p, { x: slot.x, y: slot.y, z: slot.z, mode: 'fly', flightType: 'broom' });
  match.quaffle.ownerId = slot.id; throwQuaffle(match, slot, { x: 1, y: .02, z: 0 }, 105);
  const players = new Map([[p.id, p], [q.id, q]]);
  for (let time = 105; time < 105.3; time += .025) tickQuidditch(match, players, time);
  assert.equal(match.scores.amber, 10);
  const seeker = match.slots.find(s => s.playerId === q.id); Object.assign(seeker, getSnitchPosition(26)); match.snitch = getSnitchPosition(26);
  catchSnitch(match, seeker, match.startAt + 26); assert.equal(match.scores.violet, 50); assert.equal(match.status, 'complete'); assert.equal(match.winner, 'violet');
  const draw = createQuidditch(200); joinQuidditch(draw, p); startQuidditch(draw, p.id, 200); tickQuidditch(draw, players, draw.endAt);
  assert.equal(draw.status, 'complete'); assert.equal(draw.winner, 'draw'); assert.equal(draw.result, 'time');
  const boundary = createQuidditch(300), late = joinQuidditch(boundary, p, 'amber', 'seeker'); startQuidditch(boundary, p.id, 300); Object.assign(late, getSnitchPosition(300));
  assert.throws(() => catchSnitch(boundary, late, boundary.endAt), e => e.code === 'QUIDDITCH_NOT_RUNNING'); assert.equal(boundary.scores.amber, 0); assert.equal(boundary.result, 'time');
  leaveQuidditch(match, p.id, 400); assert.equal(match.slots.filter(s => s.npc).length, 5); assert.equal(quidditchSnapshot(match, q.id).selfSlotId, seeker.id);
});

test('solo matches have five active NPCs, moving chasers and autonomous real scoring without a scripted score timer', () => {
  const p = player(), match = createQuidditch(100); joinQuidditch(match, p, 'amber', 'seeker'); startQuidditch(match, p.id, 100);
  const players = new Map([[p.id, p]]), initial = match.slots.filter(s => s.npc).map(s => s.x);
  for (let time = 104; time < 170 && match.status === 'running'; time += .05) tickQuidditch(match, players, time);
  assert.equal(match.slots.filter(s => s.npc).length, 5); assert.ok(match.slots.filter(s => s.npc).some((s, i) => Math.abs(s.x - initial[i]) > 1));
  assert.ok(match.scores.amber + match.scores.violet >= 10, 'NPC must really carry and throw through a ring');
  for (const s of match.slots) assert.ok([s.x, s.y, s.z, s.yaw].every(Number.isFinite));
});

test('zone client sends gameplay requests and accepts only authoritative progress or completion', () => {
  const sent = [], results = [], p = player(), body = { position: new THREE.Vector3(), mode: 'walk' };
  const client = createWorldZoneClient({ scene: new THREE.Scene(), getState: () => ({ myId: p.id, player: body, selfState: {}, time: 100, yaw: 0, pitch: 0 }), send: m => sent.push(m), onComplete: r => results.push(r) });
  const target = WORLD_ZONE_MISSIONS.forest.targets[0]; body.position.set(target.position.x, target.position.y, target.position.z);
  const mission = { id: 'forest', status: 'active', completed: [], attempt: 1 };
  client.handle({ type: 'welcome', id: p.id, time: 100, worldZone: { mission, completed: [], quidditch: null } });
  assert.equal(client.command('KeyE'), true); assert.equal(sent[0].target, target.id); assert.equal(client.state.mission.completed.length, 0);
  client.handle({ type: 'state', time: 101, worldZone: { mission: { ...mission, status: 'complete' }, completed: ['forest'] } });
  client.handle({ type: 'state', time: 101, worldZone: { mission: { ...mission, status: 'complete' }, completed: ['forest'] } }); assert.equal(results.length, 1);
  client.dispose();
});

test('the passport has nine real zone loops and one entered-match completion stamp, without counting transports as games', () => {
  assert.equal(PASSPORT_ENTRIES.length, 42); assert.equal(new Set(PASSPORT_ENTRIES.map(e => `${e.kind}:${e.id}`)).size, 42);
  assert.equal(PASSPORT_ENTRIES.filter(e => e.kind === 'zone').length, 9); assert.equal(PASSPORT_ENTRIES.filter(e => e.kind === 'match').length, 1);
  assert.ok(!PASSPORT_ENTRIES.some(e => ['academy-express', 'oceanOut', 'oceanBack'].includes(e.id)));
  const results = [], body = { position: new THREE.Vector3(), mode: 'walk' };
  const client = createWorldZoneClient({ getState: () => ({ myId: 'p', player: body }), send: () => {}, onComplete: r => results.push(r) });
  const match = { id: 'match-test', status: 'complete', slots: [{ playerId: 'p', entered: false, team: 'amber' }], scores: { amber: 20, violet: 10 } };
  client.handle({ type: 'state', worldZone: { quidditch: match } }); assert.equal(results.length, 0);
  match.slots[0].entered = true; client.handle({ type: 'state', worldZone: { quidditch: match } }); client.handle({ type: 'state', worldZone: { quidditch: match } });
  assert.deepEqual(results, [{ kind: 'match', id: 'quidditch', score: 20 }]); client.dispose();
});

test('authoritative throws originate at the animated palm rotated by the player yaw, never at the foot', () => {
  const match = createQuidditch(100), p = player(), slot = joinQuidditch(match, p, 'amber', 'chaser'); startQuidditch(match, p.id, 100);
  Object.assign(slot, { x: 570, y: 12, z: -560, yaw: Math.PI / 2, entered: true });
  slot.action = createAction('strike', 104.68); const time = slot.action.effectAt, pose = getActionPose(slot.action, time).right, origin = getQuaffleHandOrigin(slot, slot.action, time);
  assert.ok(Math.abs(origin.x - slot.x - pose[2]) < 1e-10); assert.ok(Math.abs(origin.z - slot.z + pose[0]) < 1e-10); assert.equal(origin.y, slot.y + pose[1]);
  match.quaffle.ownerId = slot.id; throwQuaffle(match, slot, { x: 1, y: 0, z: 0 }, time); assert.deepEqual(match.quaffle.position, origin); assert.ok(origin.y > slot.y + 1);
});

test('held balls use the actual rendered palm, ease into catches in 0.15 seconds and free the hand during a throwing gesture', () => {
  const scene = new THREE.Scene(), ball = new THREE.Object3D(), snitch = new THREE.Object3D(); scene.add(ball, snitch);
  let time = 100; const selfState = {}, body = { position: new THREE.Vector3(570, 12, -560), mode: 'fly' }, hand = new THREE.Vector3(571, 13.32, -560.3);
  const client = createWorldZoneClient({ scene, getState: () => ({ myId: 'p', player: body, selfState, time }), send: () => {}, getBallObjects: () => ({ quaffle: ball, snitch }), getPlayerHand: id => id === 'p' ? hand : null });
  const slot = { id: 'amber-1', playerId: 'p', npc: false, entered: true, team: 'amber', role: 'chaser', x: 570, y: 12, z: -560, yaw: 0 };
  const match = { id: 'held', status: 'running', startAt: 99, endAt: 399, snitchAvailableAt: 124, slots: [slot], scores: { amber: 0, violet: 0 }, quaffle: { ownerId: null, position: { x: 570, y: 12, z: -560 } } };
  client.handle({ type: 'state', time, worldZone: { quidditch: match } }); client.update(.016, time); const before = ball.position.clone();
  time = 100.01; match.quaffle.ownerId = slot.id; client.handle({ type: 'state', time, worldZone: { quidditch: match } }); client.update(.016, time);
  assert.ok(ball.position.distanceTo(before) < 1e-10); assert.deepEqual(client.getHandTargets('p'), { right: { x: .047, y: .985, z: -.56 } }, 'the catching arm begins on the broom instead of snapping upward');
  time = 100.085; client.update(.016, time); assert.ok(ball.position.distanceTo(before) > .1 && ball.position.distanceTo(hand) > .1);
  assert.ok(client.getHandTargets('p').right.y>.985&&client.getHandTargets('p').right.y<1.32,'the palm moves continuously toward the ball');
  time = 100.21; client.update(.016, time); assert.ok(ball.position.distanceTo(hand) < 1e-10);assert.deepEqual(client.getHandTargets('p'),{right:{x:.3,y:1.32,z:-.3}});
  selfState.action = createAction('strike', time); assert.equal(client.getHandTargets('p'), null, 'the throw gesture must own the arm during windup and release');
  client.dispose();
});
