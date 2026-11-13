import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createQuests } from '../src/quests.js';
import { QUESTS, RING_OFFSETS, GHOST_OFFSETS, PAD_OFFSETS, RUNE_SEQUENCE, LANTERN_OFFSETS, ROCK_OFFSETS, ALTAR_SEQUENCE, QUEST_MAZE, aimedAtAltar, createQuestSession, questPoint, ghostVisible, tickQuest, actQuest, mazePoints, questResult, getQuestContact } from '../src/quest-rules.js';
import { createAction } from '../src/action-rules.js';

const definition = id => QUESTS.find(quest => quest.id === id);
const playerAt = position => ({ position: { y: 0, ...position }, mode: 'walk', night: true, scale: 1 });
const point = (id, offset) => questPoint(definition(id), offset);
function contact(run, state, time) {
  const target = getQuestContact(run, state, time);
  return !!target && actQuest(run, { type: 'contact', target: target.id, kind: target.kind }, state, time);
}
function won(session, time) {
  assert.equal(session.status, 'won', session.id);
  const result = questResult(session, time);
  assert.equal(result.success, true);
  assert.ok(result.score >= session.definition.goal * 100 + 200);
}

test('six rings require ordered south-to-north airborne crossings', () => {
  const run = createQuestSession('rings', 100);
  const first = point('rings', RING_OFFSETS[0]);
  tickQuest(run, playerAt({ ...first, z: first.z + 0.3 }), 100.1);
  tickQuest(run, playerAt({ ...first, z: first.z - 0.3 }), 100.2);
  assert.equal(run.progress, 0, 'walking through must not count');
  for (let index = 0; index < RING_OFFSETS.length; index++) {
    const target = point('rings', RING_OFFSETS[index]);
    tickQuest(run, playerAt({ ...target, y: 0.5, z: target.z + 0.3 }), 101 + index);
    tickQuest(run, playerAt({ ...target, y: 0.5, z: target.z - 0.3 }), 101.2 + index);
  }
  won(run, 107);
  const physics = createQuestSession('rings', 100);
  const speed = 4.8, crossingAt = 0.375;
  for (let frame = 0; frame <= 45; frame++) {
    const time = frame / 60;
    const footHeight = Math.max(0, 6 * time - 0.5 * 16 * time * time);
    tickQuest(physics, playerAt({ x: first.x, y: footHeight, z: first.z + (crossingAt - time) * speed }), 100 + time);
  }
  assert.equal(physics.progress, 1, 'the actual v=6, g=16 jump must pass the first ring');
});

test('ghosts can only be captured nearby while they are visible and each counts once', () => {
  const run = createQuestSession('ghosts', 100);
  let time = 100;
  assert.equal(contact(run, playerAt(definition('ghosts').position), time), false);
  for (let index = 0; index < GHOST_OFFSETS.length; index++) {
    while (!ghostVisible(index, time)) time += 0.1;
    const state = playerAt(point('ghosts', GHOST_OFFSETS[index]));
    assert.equal(contact(run, state, time), true);
    assert.equal(contact(run, state, time), false);
  }
  won(run, time);
});

test('memory pads wait for the demonstration, accept re-entry, and fail after three wrong steps', () => {
  const run = createQuestSession('runes', 100);
  const away = playerAt(point('runes', [0, 6]));
  tickQuest(run, playerAt(point('runes', PAD_OFFSETS[0])), 101);
  assert.equal(run.progress, 0);
  let time = 107;
  for (const index of RUNE_SEQUENCE) {
    tickQuest(run, away, time);
    tickQuest(run, playerAt(point('runes', PAD_OFFSETS[index])), time + 0.1);
    const progress = run.progress;
    tickQuest(run, playerAt(point('runes', PAD_OFFSETS[index])), time + 0.2);
    assert.equal(run.progress, progress, 'standing on a pad must not repeat it');
    time += 0.5;
  }
  won(run, time);
  const wrong = createQuestSession('runes', 100);
  for (let i = 0; i < 3; i++) {
    tickQuest(wrong, away, 107 + i);
    tickQuest(wrong, playerAt(point('runes', PAD_OFFSETS[3])), 107.1 + i);
  }
  assert.equal(wrong.status, 'lost');
  assert.equal(wrong.mistakes, 3);
});

test('lanterns reward nine unique walking pickups and flying does not collect', () => {
  const run = createQuestSession('lanterns', 100);
  const first = playerAt(point('lanterns', LANTERN_OFFSETS[0]));
  tickQuest(run, { ...first, mode: 'fly' }, 101);
  assert.equal(run.progress, 0);
  LANTERN_OFFSETS.forEach((offset, index) => {
    tickQuest(run, playerAt(point('lanterns', offset)), 101 + index);
    assert.equal(run.progress, index, 'mere proximity cannot collect before a contact event');
    contact(run, playerAt(point('lanterns', offset)), 101 + index);
    const progress = run.progress;
    tickQuest(run, playerAt(point('lanterns', offset)), 101.1 + index);
    assert.equal(run.progress, progress);
  });
  won(run, 110);
});

test('sealed rocks require confirmed giant scale at night rather than a key press', () => {
  const run = createQuestSession('giant', 100);
  ROCK_OFFSETS.forEach((offset, i) => tickQuest(run, playerAt(point('giant', offset)), 100 + i));
  assert.equal(run.progress, 0);
  tickQuest(run, { ...playerAt(point('giant', ROCK_OFFSETS[0])), scale: 3, night: false }, 106);
  assert.equal(run.progress, 0);
  ROCK_OFFSETS.forEach((offset, i) => contact(run, { ...playerAt(point('giant', offset)), scale: 3 }, 107 + i));
  won(run, 112);
});

test('altar sequence requires aim, distance and night and resets on an incorrect element', () => {
  const def = definition('altar'), target = { x: def.center.x, y: 1.65, z: def.center.z };
  const state = playerAt({ x: def.center.x, z: def.center.z + 3 });
  const direction = { x: 0, y: 0, z: -1 };
  assert.ok(aimedAtAltar(state.position, direction, target));
  assert.ok(!aimedAtAltar({ ...state.position, z: target.z + 10 }, direction, target));
  assert.ok(!aimedAtAltar(state.position, { x: 0, y: 0, z: 1 }, target));
  const run = createQuestSession('altar', 100);
  assert.equal(actQuest(run, { type: 'element', element: 'fire', direction }, { ...state, night: false }, 100), false);
  assert.equal(run.progress, 0);
  actQuest(run, { type: 'element', element: 'fire', direction }, state, 101);
  assert.equal(run.progress, 1);
  actQuest(run, { type: 'element', element: 'lightning', direction }, state, 102);
  assert.equal(run.progress, 0);
  ALTAR_SEQUENCE.forEach((element, i) => actQuest(run, { type: 'element', element, direction }, state, 103 + i * 5));
  won(run, 120);
});

test('the solid maze admits a walking route through three runes to its exit', () => {
  const { rows, cell, x, z } = QUEST_MAZE;
  const start = { x: 5, z: 7, mask: 0, route: [] };
  assert.equal(rows[start.z][start.x], 'S');
  const queue = [start], seen = new Set(['5,7,0']), runeCells = [];
  rows.forEach((row, iz) => [...row].forEach((tile, ix) => { if (tile === 'R') runeCells.push(`${ix},${iz}`); }));
  let route;
  for (let i = 0; i < queue.length && !route; i++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const from = queue[i], px = from.x + dx, pz = from.z + dz, tile = rows[pz]?.[px];
    if (!tile || tile === '#') continue;
    const rune = runeCells.indexOf(`${px},${pz}`), mask = rune < 0 ? from.mask : from.mask | 1 << rune;
    const id = `${px},${pz},${mask}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const next = { x: px, z: pz, mask, route: [...from.route, { x: x + (px + 0.5) * cell, y: 0, z: z + (pz + 0.5) * cell }] };
    queue.push(next);
    if (tile === 'E' && mask === 7) route = next.route;
  }
  assert.ok(route);
  const run = createQuestSession('maze', 100);
  tickQuest(run, playerAt(mazePoints().exit), 100.1);
  assert.notEqual(run.status, 'won', 'the exit must remain locked until all runes are collected');
  route.forEach((position, i) => { tickQuest(run, playerAt(position), 101 + i * .1); contact(run, playerAt(position), 101 + i * .1); });
  won(run, 110);
});

test('all seven challenge timers fail without completing their objectives', () => {
  for (const def of QUESTS) {
    const run = createQuestSession(def.id, 100);
    tickQuest(run, playerAt(def.position), run.endsAt);
    assert.equal(run.status, 'lost', def.id);
    assert.equal(questResult(run, run.endsAt).success, false);
  }
});

test('3D module reports command completion once, resets on replay, keeps finite debris and disposes', () => {
  const scene = new THREE.Scene(), results = [], sent = [];
  let time = 100, scale = 1;
  const selfState = { action: null };
  const player = { position: new THREE.Vector3(133, 0, -115), mode: 'walk', seated: false };
  const quests = createQuests({ scene, getState: () => ({ player, myId: 'self', selfState, dayMode: 'night', time, scale, yaw: 0, pitch: 0 }), send: message => sent.push(message), onResult: result => results.push(result) });
  const confirm = () => {
    const request = sent.at(-1), action = createAction(request.kind, time, { id: String(request.requestId), requestId: request.requestId }); selfState.action = action;
    quests.handle({ type: 'action', id: 'self', action });
    time = action.effectAt; quests.handle({ type: 'action-effect', id: 'self', actionId: action.id, requestId: request.requestId, time }); quests.update(.01, time);
    time = action.endAt; selfState.action = null; quests.handle({ type: 'action', id: 'self', action: null, actionId: action.id, reason: 'complete' });
  };
  assert.equal(quests.start('ghosts'), true);
  assert.equal(quests.id, 'ghosts');
  for (let i = 0; i < GHOST_OFFSETS.length; i++) {
    while (!ghostVisible(i, time) || !ghostVisible(i, time + .28)) time += 0.1;
    const p = point('ghosts', GHOST_OFFSETS[i]); player.position.set(p.x, 0, p.z);
    quests.command('KeyH'); confirm(); quests.update(0.1, time);
  }
  quests.update(1, time + 1);
  assert.equal(results.length, 1); assert.equal(results[0].success, true); assert.equal(quests.active, false);
  assert.equal(quests.start('ghosts'), true); assert.equal(quests.active, true);
  assert.equal(quests.command('KeyJ'), true); assert.equal(quests.active, false);
  assert.equal(quests.id, null);
  const giant = definition('giant'); player.position.set(giant.position.x, 0, giant.position.z); time += 2;
  assert.equal(quests.start('giant'), true); scale = 3;
  const p = point('giant', ROCK_OFFSETS[0]); player.position.set(p.x, 0, p.z);
  quests.update(0.1, time); confirm(); quests.update(0.1, time + 0.1);
  const root = scene.getObjectByName('highland-quests'); root.updateMatrixWorld(true);
  root.traverse(object => {
    assert.ok(object.matrixWorld.elements.every(Number.isFinite));
    if (object.instanceMatrix) assert.ok([...object.instanceMatrix.array].every(Number.isFinite), 'all unbroken debris must stay finite');
  });
  assert.ok(quests.colliders.length > 20);
  assert.ok(quests.colliders.every(collider => collider.minX >= -8.3 && collider.maxX <= 8.3 && collider.minZ >= -222 && collider.maxZ <= -207));
  const resources = new Set();
  root.traverse(object => { if (object.geometry) resources.add(object.geometry); if (object.material) resources.add(object.material); if (object.isInstancedMesh) resources.add(object); });
  const counts = new Map();
  resources.forEach(resource => resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) || 0) + 1)));
  quests.dispose(); quests.dispose();
  assert.equal(scene.children.length, 0);
  assert.ok([...resources].every(resource => counts.get(resource) === 1));
  assert.equal(sent.length, 4); assert.ok(sent.every(message => message.type === 'action' && ['contact', 'strike'].includes(message.kind) && Number.isSafeInteger(message.requestId) && !('position' in message)), 'contacts request gestures, never arbitrary movement');
});

test('altar commands use the existing element protocol, honor cooldowns and report a real win', () => {
  const scene = new THREE.Scene(), sent = [], results = [];
  let time = 100, dayMode = 'day';
  const player = { position: new THREE.Vector3(133, 0, -173), mode: 'walk', seated: false };
  const quests = createQuests({ scene, getState: () => ({ player, myId: 'self', dayMode, time, yaw: 0, pitch: 0, scale: 1, selfState: { elementReadyAt: {} } }), send: message => sent.push(message), onResult: result => results.push(result) });
  const release = () => {
    const request = sent.at(-1), action = createAction(`element-${request.element}`, time, { id: String(sent.length), element: request.element });
    quests.handle({ type: 'action', id: 'self', action });
    time = action.effectAt; quests.handle({ type: 'element', id: 'self', actionId: action.id, element: request.element, direction: request.direction, position: { x: player.position.x, y: player.position.y, z: player.position.z }, startAt: time });
  };
  assert.equal(quests.start('altar'), false);
  dayMode = 'night';
  assert.equal(quests.start('altar'), true);
  player.position.set(133, 0, -180);
  assert.equal(quests.command('KeyZ'), true);
  quests.command('KeyZ');
  assert.equal(sent.length, 1, 'a held or repeated element must not bypass its cooldown');
  assert.equal(results.length, 0, 'keypress is not a confirmed cast'); release();
  time = 106; quests.command('KeyX'); release();
  time = 109; quests.command('KeyC'); release();
  time = 112; quests.command('KeyX'); release();
  quests.update(0.1, time);
  assert.deepEqual(sent.map(message => message.element), ['fire', 'water', 'lightning', 'water']);
  assert.ok(sent.every(message => message.type === 'element' && Math.abs(message.direction.x) < 1e-12 && message.direction.y === 0 && message.direction.z === -1));
  assert.equal(results.length, 1); assert.equal(results[0].success, true);
  assert.equal(quests.active, false); assert.equal(quests.id, null);
  quests.dispose();
});

test('contacts require an acknowledged release, cancel safely and recheck reach at the actual contact time', () => {
  const scene = new THREE.Scene(), sent = []; let time = 100;
  const target = point('lanterns', LANTERN_OFFSETS[0]), player = { position: new THREE.Vector3(133, 0, -143), mode: 'walk' }, selfState = { action: null };
  const quests = createQuests({ scene, getState: () => ({ player, myId: 'self', selfState, dayMode: 'night', time }), send: m => sent.push(m) });
  quests.start('lanterns'); player.position.set(target.x, 0, target.z);
  const object = scene.getObjectByName('quest-star-lantern-0');
  quests.update(.01, time); const request = sent.at(-1);
  assert.equal(request.kind, 'contact'); assert.ok(!('position' in request));
  const action = createAction('contact', time, { id: 'contact-1', requestId: request.requestId });
  selfState.action = action; quests.handle({ type: 'action', id: 'self', action });
  time = action.effectAt; quests.update(.28, time);
  assert.equal(object.visible, true, 'a clock crossing without server release must not collect');
  quests.handle({ type: 'action', id: 'self', action: null, actionId: action.id, reason: 'teleport' }); selfState.action = null;
  player.position.set(133, 0, -143); time = action.endAt; quests.update(.1, time); assert.equal(object.visible, true);
  player.position.set(target.x, 0, target.z); quests.update(.01, time);
  const secondRequest = sent.at(-1), second = createAction('contact', time, { id: 'contact-2', requestId: secondRequest.requestId }); selfState.action = second;
  quests.handle({ type: 'action', id: 'self', action: second });
  player.position.x += 4; time = second.effectAt;
  quests.handle({ type: 'action-effect', id: 'self', actionId: second.id, requestId: secondRequest.requestId, time }); quests.update(.01, time); assert.equal(object.visible, true, 'leaving reach before contact cannot grant a pickup');
  time = second.endAt; selfState.action = null; player.position.set(target.x, 0, target.z); quests.update(.01, time);
  const thirdRequest = sent.at(-1), third = createAction('contact', time, { id: 'contact-3', requestId: thirdRequest.requestId }); selfState.action = third;
  quests.handle({ type: 'action', id: 'self', action: third });
  time = third.effectAt;
  quests.handle({ type: 'action-effect', id: 'other', actionId: third.id, requestId: thirdRequest.requestId, time }); quests.update(.01, time); assert.equal(object.visible, true);
  quests.handle({ type: 'action-effect', id: 'self', actionId: third.id, requestId: thirdRequest.requestId, time }); quests.update(.01, time); assert.equal(object.visible, false);
  quests.dispose();
});

test('rejected or cancelled altar casts never progress, and an old or foreign release cannot finish a new attempt', () => {
  const sent = [], results = []; let time = 100;
  const player = { position: new THREE.Vector3(133, 0, -173), mode: 'walk' };
  const quests = createQuests({ scene: new THREE.Scene(), getState: () => ({ player, myId: 'self', dayMode: 'night', time, yaw: 0, pitch: 0, selfState: {} }), send: m => sent.push(m), onResult: r => results.push(r) });
  quests.start('altar'); player.position.z = -180; quests.command('KeyZ');
  quests.handle({ type: 'error', code: 'ACTION_BUSY' });
  const event = { type: 'element', id: 'self', actionId: 'rejected', element: 'fire', direction: { x: 0, y: 0, z: -1 }, position: { x: 133, y: 0, z: -180 }, startAt: 100.55 };
  quests.handle(event); quests.update(.1, time); assert.equal(results.length, 0);
  time = 106; quests.command('KeyZ');
  quests.handle({ type: 'action', id: 'self', action: createAction('element-fire', 106, { id: 'cancelled', element: 'fire' }) });
  quests.handle({ type: 'action', id: 'self', action: null, actionId: 'cancelled', reason: 'daylight' });
  quests.handle({ ...event, actionId: 'cancelled', startAt: 106.55 });
  time = 112;
  for (const element of ALTAR_SEQUENCE) {
    quests.command({ fire: 'KeyZ', water: 'KeyX', lightning: 'KeyC' }[element]);
    const action = createAction(`element-${element}`, time, { id: `valid-${time}`, element });
    quests.handle({ type: 'action', id: 'self', action });
    quests.handle(event); quests.handle({ ...event, id: 'other', actionId: action.id, startAt: action.effectAt });
    quests.handle({ ...event, actionId: action.id, element, startAt: action.effectAt });
    quests.handle({ ...event, actionId: action.id, element, startAt: action.effectAt });
    time += 7; quests.update(.1, time);
  }
  assert.equal(results.length, 1); assert.equal(results[0].success, true); assert.equal(sent.length, 6); quests.dispose();
});
