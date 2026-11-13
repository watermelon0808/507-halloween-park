import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRelicClient } from '../src/relic-client.js';
import { RELIC } from '../src/relic-rules.js';
import { createAction, getJumpMotion, JUMP_MOTION } from '../src/action-rules.js';

function setup(t) {
  const sent = [], state = { myId: 'me', time: 100, selfState: { action: null }, player: {
    position: new THREE.Vector3(), mode: 'walk', yaw: 0, moving: false,
  } };
  const client = createRelicClient({ scene: new THREE.Scene(), getState: () => state,
    send: message => sent.push(message), onWarp: ({ position, mode }) => {
      state.player.position.copy(position); state.player.mode = mode;
    } });
  const party = { id: 'jump-test', leaderId: 'me', status: 'active', phase: 0,
    members: [{ id: 'me', health: 100 }], collected: [],
    self: { health: 100, warp: 1, mode: 'walk', position: { ...RELIC.spawn } } };
  const snapshot = () => client.handle({ type: 'state', relic: structuredClone(party) });
  snapshot(); t.after(() => client.dispose());
  const move = (time, keys = [], dt = .05) => {
    state.time = time; client.move(dt, { keys: new Set(keys), yaw: 0, pitch: 0 });
  };
  const acknowledge = () => (state.selfState.action = createAction('jump', state.time,
    { id: `jump-${state.time}`, origin: { ...state.player.position } }));
  return { client, state, sent, party, snapshot, move, acknowledge };
}

test('relic Space requests one authoritative jump; windup, flight and recovery preserve walking', t => {
  const { client, state, sent, move, acknowledge } = setup(t);
  client.command('Space'); client.command('Space');
  assert.deepEqual(sent, [{ type: 'action', kind: 'jump' }]);
  move(100.05, ['KeyW']);
  assert.equal(state.player.position.y, RELIC.floor, 'no local Euler jump before server acknowledgement');
  const action = acknowledge(), z = state.player.position.z;
  move(action.startAt + .06, ['KeyW']);
  assert.equal(state.player.position.y, RELIC.floor);
  assert.ok(state.player.position.z < z, 'horizontal travel stays live during anticipation');
  client.command('Space');
  move(action.effectAt + .3, ['KeyW']);
  assert.equal(state.player.position.y, getJumpMotion(action, state.time, RELIC.floor).y);
  assert.ok(state.player.position.y > RELIC.floor + 1);
  const airborneZ = state.player.position.z;
  client.command('Space');
  move(action.effectAt + JUMP_MOTION.flightDuration + .03, ['KeyW']);
  assert.equal(state.player.position.y, RELIC.floor);
  assert.ok(state.player.position.z < airborneZ);
  assert.equal(sent.length, 1, 'repeat Space cannot restart an acknowledged action');
  move(action.endAt + .01);
  client.command('Space');
  assert.equal(sent.length, 2, 'a new press after recovery may request the next jump');
});

test('relic jump height is absolute-clock deterministic at coarse and fine frame rates', t => {
  const coarse = setup(t), fine = setup(t);
  for (const item of [coarse, fine]) { item.client.command('Space'); item.acknowledge(); }
  const at = 100.495;
  coarse.move(at, [], .05);
  for (let time = 100 + 1 / 120; time < at; time += 1 / 120) fine.move(time, [], 1 / 120);
  fine.move(at, [], 1 / 120);
  assert.equal(coarse.state.player.position.y, fine.state.player.position.y);
  assert.equal(coarse.state.player.position.y, RELIC.floor + JUMP_MOTION.maxHeight);
  for (const item of [coarse, fine]) {
    item.move(102);
    assert.equal(item.state.player.position.y, RELIC.floor, 'a delayed frame lands without accumulated velocity');
  }
});

test('wet-room entry cancels the old jump and surfacing cannot replay it', t => {
  const { client, state, sent, move, acknowledge } = setup(t);
  state.player.position.z = -13.95;
  client.command('Space'); const action = acknowledge();
  move(action.effectAt + .2, ['KeyW']);
  assert.equal(state.player.mode, 'dive');
  client.command('Space');
  assert.equal(sent.length, 1, 'Space in water is swimming input, not a jump request');
  move(action.effectAt + .21, ['KeyS']);
  move(action.effectAt + .22, ['KeyS']);
  assert.equal(state.player.mode, 'walk');
  assert.equal(state.player.position.y, RELIC.floor);
  move(action.effectAt + .23);
  assert.equal(state.player.position.y, RELIC.floor, 'still-live jump snapshot must not relaunch the swimmer');
});

test('checkpoint warp, death and leaving invalidate pending or acknowledged relic jumps', t => {
  const { client, state, sent, party, snapshot, move, acknowledge } = setup(t);
  client.command('Space'); const action = acknowledge();
  move(action.effectAt + .2);
  assert.ok(state.player.position.y > RELIC.floor);
  party.self.warp++; snapshot();
  move(action.effectAt + .25);
  assert.equal(state.player.position.y, RELIC.floor);
  state.selfState.action = null;
  client.command('Space'); const next = acknowledge();
  party.self.health = 0; snapshot(); move(next.effectAt + .1);
  party.self.health = 100; snapshot(); move(next.effectAt + .2);
  assert.equal(state.player.position.y, RELIC.floor, 'reviving does not inherit the old trajectory');
  state.selfState.action = null;
  client.openInfo(); client.command('Space');
  assert.equal(sent.filter(message => message.kind === 'jump').length, 2, 'modal does not trigger a jump');
  client.close(); client.command('Space');
  client.command('KeyJ');
  acknowledge(); move(state.time + .3);
  assert.equal(state.player.position.y, RELIC.floor, 'pending leave cannot accept a late acknowledgement');
});

test('an action rejection permits retry but an unacknowledged request never creates lift', t => {
  const { client, state, sent, move } = setup(t);
  client.command('Space');
  move(100.2);
  assert.equal(state.player.position.y, RELIC.floor);
  client.handle({ type: 'error', message: 'busy' }); client.command('Space');
  assert.equal(sent.length, 2);
  move(103); client.command('Space');
  assert.equal(sent.length, 3, 'lost acknowledgement does not lock the input indefinitely');
});
