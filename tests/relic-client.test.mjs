import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRelicClient, getRelicInteraction } from '../src/relic-client.js';
import { createAction } from '../src/action-rules.js';
import { RELIC, RELIC_CLUES, RELIC_PHASES, RELIC_RUNES, RELIC_TREASURE } from '../src/relic-rules.js';

function snapshot(overrides = {}) {
  return {
    id: 'team-a', leaderId: 'me', status: 'active', phase: 0,
    members: [{ id: 'me', name: '自己', health: 100 }, { id: 'friend', name: '队友', health: 100 }],
    collected: [], runeProgress: 0, padCharge: 0, requiredPads: 2, activePads: [],
    checkpoint: { ...RELIC.spawn }, guard: { hp: 260, maxHp: 260, weakElement: 'fire', attack: null },
    self: { health: 100, warp: 1, position: { ...RELIC.spawn }, mode: 'walk' },
    ...overrides,
  };
}
function setup(t, { myId = 'me', initial } = {}) {
  const scene = new THREE.Scene(), sent = [], warps = [], completed = [], notices = [];
  const state = { player: { position: new THREE.Vector3(0, 0, 0), mode: 'walk', yaw: 0, moving: false }, myId, time: 100, yaw: 0, pitch: 0, dayMode: 'day' };
  const client = createRelicClient({ scene, getState: () => state, send: message => sent.push(message), toast: text => notices.push(text), onComplete: party => completed.push(party.id), onWarp: warp => {
    warps.push(warp); state.player.position.copy(warp.position); state.player.mode = warp.mode;
  } });
  t.after(() => client.dispose());
  if (initial) client.handle({ type: 'state', relic: initial });
  const move = (keys = [], count = 1, yaw = 0, pitch = 0) => {
    for (let i = 0; i < count; i++) { state.time += 0.05; client.move(0.05, { keys: new Set(keys), yaw, pitch }); }
  };
  return { client, scene, state, sent, warps, completed, notices, move };
}

test('lobby is opened only on request; background state and close never create or leave teams', t => {
  const { client, sent, warps } = setup(t);
  client.handle({ type: 'state', relic: null });
  assert.equal(client.modal, false);
  client.handle({ type: 'state', relic: snapshot({ status: 'lobby' }) });
  assert.equal(client.modal, false);
  assert.equal(client.active, false);
  assert.equal(client.world.root.visible, false);
  assert.equal(warps.length, 0);
  client.open(); client.open();
  assert.deepEqual(sent, [{ type: 'relic', action: 'list' }]);
  assert.equal(client.modal, true);
  client.handle({ type: 'relic-list', parties: [] });
  client.close();
  assert.equal(client.pendingLobby, false);
  assert.equal(sent.some(message => message.action === 'leave'), false);
});

test('personal warp tokens synchronize once and preserve movement prediction between snapshots', t => {
  const { client, state, warps } = setup(t, { initial: snapshot() });
  assert.equal(client.active, true);
  assert.equal(client.world.root.visible, true);
  assert.equal(warps.length, 1);
  const payload = client.movementPayload;
  state.player.position.z = 3;
  client.handle({ type: 'state', relic: snapshot() });
  assert.equal(state.player.position.z, 3);
  assert.equal(warps.length, 1);
  assert.deepEqual(client.movementPayload, { relicId: 'team-a', relicWarp: 1 });
  assert.ok(Object.isFrozen(payload));
  client.handle({ type: 'state', relic: snapshot({ self: { health: 100, warp: 2, position: { ...RELIC_PHASES[1].checkpoint }, mode: 'walk' } }) });
  assert.equal(warps.length, 2);
  assert.equal(state.player.position.z, -44);
  assert.equal(client.movementPayload.relicWarp, 2);
  client.handle({ type: 'state', relic: null });
  assert.equal(client.active, false);
  assert.equal(client.world.root.visible, false);
  assert.deepEqual(client.movementPayload, {});
});

test('welcome identifies the player before main state initialization and ignores foreign completion', t => {
  const { client, warps, completed } = setup(t, { myId: null });
  client.handle({ type: 'welcome', id: 'me', relic: snapshot() });
  assert.equal(client.active, true);
  assert.equal(warps.length, 1);
  client.handle({ type: 'state', relic: snapshot({ status: 'complete', members: [{ id: 'other', name: '其他队员', health: 100 }] }) });
  assert.equal(client.active, false);
  assert.deepEqual(completed, []);
});

test('only authoritative team completion grants once and complete remains explorable', t => {
  const { client, completed, sent } = setup(t, { initial: snapshot({ phase: 5 }) });
  assert.deepEqual(completed, []);
  client.handle({ type: 'state', relic: snapshot({ phase: 5, status: 'complete' }) });
  client.handle({ type: 'state', relic: snapshot({ phase: 5, status: 'complete' }) });
  assert.deepEqual(completed, ['team-a']);
  assert.equal(client.active, true);
  assert.equal(client.world.root.visible, true);
  client.reset();
  client.handle({ type: 'welcome', id: 'me', relic: snapshot({ phase: 5, status: 'complete' }) });
  assert.deepEqual(completed, ['team-a']);
  assert.equal(sent.length, 0);
});

test('closed gates stop forward movement while legal lateral movement slides; authority opens gate', t => {
  const start = { x: 530, y: -90, z: -40.55 };
  const { client, state, move } = setup(t, { initial: snapshot({ self: { health: 100, warp: 1, position: start, mode: 'walk' } }) });
  move(['KeyW', 'KeyD']);
  assert.ok(state.player.position.x > 530, 'blocked north direction must preserve the east step');
  assert.equal(state.player.position.z, start.z);
  assert.equal(client.party.phase, 0);
  client.handle({ type: 'state', relic: snapshot({ phase: 1 }) });
  move(['KeyW'], 10);
  assert.ok(state.player.position.z < -41);
  move(['KeyD'], 400);
  assert.ok(state.player.position.x <= 540);
  assert.ok(['x', 'y', 'z'].every(axis => Number.isFinite(state.player.position[axis])));
});

test('walk jump lands on the floor and modal pauses movement without changing party state', t => {
  const { client, state, move } = setup(t, { initial: snapshot() });
  assert.equal(client.command('Space'), true);
  state.selfState = { action: createAction('jump', state.time, { id: 'relic-jump', origin: { ...RELIC.spawn } }) };
  move([], 6);
  assert.ok(state.player.position.y > RELIC.floor + 0.3);
  move([], 30);
  assert.equal(state.player.position.y, RELIC.floor);
  client.openInfo();
  const before = state.player.position.clone();
  move(['KeyW'], 20);
  assert.ok(state.player.position.equals(before));
  client.close(); move(['KeyW']);
  assert.ok(state.player.position.z < before.z);
  assert.equal(client.party.phase, 0);
});

test('swimming clamps depth, returns to dry floor at stairs, and underwater detection excludes dry rooms', t => {
  const { client, state, move } = setup(t, { initial: snapshot({ self: { health: 100, warp: 1, position: { x: 530, y: -90, z: -14.05 }, mode: 'dive' } }) });
  move(['ControlLeft'], 150);
  assert.equal(state.player.position.y, RELIC.water.bottom + 0.35);
  move(['Space'], 150);
  assert.equal(state.player.position.y, RELIC.water.surface - 1.7);
  assert.equal(client.isUnderwater({ x: 530, y: -90, z: -20 }), true);
  assert.equal(client.isUnderwater({ x: 530, y: -89, z: -50 }), false);
  assert.equal(client.isUnderwater({ x: 530, y: -87.9, z: -20 }), false);
  move(['KeyS'], 2);
  assert.equal(state.player.mode, 'walk');
  assert.equal(state.player.position.y, RELIC.floor);
});

test('T dives together with WASD and respects the same swimming depth limits', t => {
  const { state, move } = setup(t, { initial: snapshot({ self: { health: 100, warp: 1, position: { x: 530, y: -92, z: -27 }, mode: 'dive' } }) });
  move(['KeyT', 'KeyW']);
  assert.ok(state.player.position.y < -92 && state.player.position.z < -27, 'T and W must descend and travel forward together');
  move(['KeyT'], 150);
  assert.equal(state.player.position.y, RELIC.water.bottom + 0.35);
  move(['Space'], 150);
  assert.equal(state.player.position.y, RELIC.water.surface - 1.7);
});

test('interaction requires a nearby current-stage object and never mutates server progress', t => {
  assert.equal(getRelicInteraction(snapshot(), RELIC.spawn), null);
  assert.equal(getRelicInteraction(snapshot(), RELIC_CLUES[0].position).id, 'clue-0');
  assert.equal(getRelicInteraction(snapshot({ collected: ['clue-0'] }), RELIC_CLUES[0].position), null);
  assert.equal(getRelicInteraction(snapshot({ phase: 1 }), RELIC_RUNES[1].position).id, 'rune-water');
  assert.equal(getRelicInteraction(snapshot({ phase: 2 }), RELIC_RUNES[1].position), null);
  assert.equal(getRelicInteraction(snapshot({ phase: 5 }), RELIC_TREASURE.position).id, 'treasure');
  const { client, sent, state } = setup(t, { initial: snapshot({ self: { health: 100, warp: 1, position: { ...RELIC_CLUES[0].position }, mode: 'dive' } }) });
  client.interact(); client.interact();
  assert.deepEqual(sent, [{ type: 'relic', action: 'interact', target: 'clue-0' }]);
  assert.deepEqual(client.party.collected, []);
  state.time += 0.3; client.interact(); assert.equal(sent.length, 2);
  for (const key of ['KeyZ', 'KeyX', 'KeyC']) assert.equal(client.command(key), false);
});

test('leaving waits for authority and rejected requests allow retry', t => {
  const { client, sent, move, state } = setup(t, { initial: snapshot() });
  const before = state.player.position.clone();
  assert.equal(client.command('KeyJ'), true);
  client.command('KeyJ'); move(['KeyW'], 4);
  assert.equal(sent.length, 1);
  assert.equal(client.active, true);
  assert.ok(state.player.position.equals(before));
  client.handle({ type: 'error', message: '稍后重试' });
  client.command('KeyJ'); assert.equal(sent.length, 2);
  client.handle({ type: 'state', relic: null });
  assert.equal(client.active, false);
  assert.equal(client.command('KeyJ'), false);
});

test('independent map uses finite primitives in every phase; disposal is idempotent', t => {
  const { client, scene } = setup(t, { initial: snapshot() });
  let calls = 0;
  const ctx = { canvas: { width: 330, height: 440 } };
  for (const name of ['clearRect', 'fillRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill', 'fillText']) ctx[name] = (...args) => {
    calls++;
    for (const value of args) if (typeof value === 'number') assert.ok(Number.isFinite(value), `${name} needs finite coordinates`);
  };
  for (let phase = 0; phase <= 5; phase++) {
    client.handle({ type: 'state', relic: snapshot({ phase }), players: [{ id: 'friend', x: 531, y: -90, z: -45 }, { id: 'stranger', x: NaN }] });
    assert.equal(client.drawMap(ctx), true); client.update(0.016, 100 + phase);
  }
  assert.ok(calls > 100);
  const root = client.world.root;
  client.dispose(); client.dispose();
  assert.equal(root.parent, null);
  assert.equal(scene.children.includes(root), false);
  assert.equal(client.drawMap(ctx), false);
  assert.equal(client.open(), false);
});
