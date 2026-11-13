import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { SWIM_Y } from '../src/adventure-rules.js';
import { RELIC } from '../src/relic-rules.js';
import { getJumpMotion } from '../src/action-rules.js';

function connect(app, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=JUMP-WATER&name=' + name), queue = [], waits = [];
  ws.on('message', raw => {
    const m = JSON.parse(raw), i = waits.findIndex(w => w.test(m));
    if (i < 0) queue.push(m); else { const [w] = waits.splice(i, 1); clearTimeout(w.timer); w.resolve(m); }
  });
  return { send: data => ws.send(JSON.stringify(data)), next(test) {
    const i = queue.findIndex(test); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => { const w = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('Jump/water response timeout: ' + test)); }, 2000) }; waits.push(w); });
  } };
}

async function fixture(t) {
  let now = Date.parse('2026-11-12T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'Jumper'), wa = await a.next(m => m.type === 'welcome'), b = connect(app, 'Peer'), wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('JUMP-WATER'), p = room.players.get(wa.id), q = room.players.get(wb.id);
  const flush = async () => { a.send({ type: 'ping' }); await a.next(m => m.type === 'pong' && m.time === now / 1000); };
  const advance = async time => { now = time * 1000; await flush(); };
  const jump = async () => { a.send({ type: 'action', kind: 'jump' }); return (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'jump')).action; };
  return { a, b, p, q, room, flush, advance, jump };
}

test('an authorized jump into the lake cancels its action for both clients and keeps the new surface-water position', async t => {
  const { a, b, p, flush, advance, jump } = await fixture(t);
  Object.assign(p, { x: 13.1, y: 0, z: 7 });
  const action = await jump(), time = action.effectAt + .15;
  await advance(time);
  a.send({ type: 'move', mode: 'swim', x: 12.8, y: getJumpMotion(action, time, 0).y, z: 7, yaw: .2, moving: true }); await flush();
  const canceled = await b.next(m => m.type === 'action' && m.id === p.id && m.actionId === action.id && !m.action);
  assert.equal(canceled.reason, 'water-entry'); assert.equal(p.action, null);
  assert.equal(p.mode, 'swim'); assert.equal(p.x, 12.8); assert.equal(p.y, SWIM_Y); assert.equal(p.z, 7);
  const mode = await a.next(m => m.type === 'mode' && m.mode === 'swim'); assert.deepEqual(mode.position, { x: 12.8, y: SWIM_Y, z: 7 });
  await advance(action.endAt + .1);
  assert.deepEqual({ x: p.x, y: p.y, z: p.z }, mode.position, 'finishing the old jump never restores its land origin');
  const state = await b.next(m => m.type === 'state' && m.time >= action.endAt && m.players.some(v => v.id === p.id && v.mode === 'swim'));
  assert.equal(state.players.find(v => v.id === p.id).action, null);
});

test('relic dry-to-wet movement cancels the shared jump without altering the accepted dive position or warp epoch', async t => {
  const { a, b, p, q, room, flush, advance, jump } = await fixture(t);
  Object.assign(p, RELIC.entrance); Object.assign(q, RELIC.entrance);
  a.send({ type: 'relic', action: 'create' }); const lobby = await a.next(m => m.type === 'state' && m.relic?.status === 'lobby');
  b.send({ type: 'relic', action: 'join', partyId: lobby.relic.id }); await b.next(m => m.type === 'state' && m.relic?.members.length === 2);
  a.send({ type: 'relic', action: 'start' }); await a.next(m => m.type === 'state' && m.relic?.status === 'active');
  const party = room.relicParties.get(lobby.relic.id), warp = party.members.get(p.id).warp;
  Object.assign(p, { x: RELIC.x, y: RELIC.floor, z: -13.8, mode: 'walk' });
  const action = await jump(), time = action.effectAt + .1; await advance(time);
  a.send({ type: 'move', relicId: party.id, relicWarp: warp, mode: 'walk', x: RELIC.x, y: getJumpMotion(action, time, RELIC.floor).y, z: -14.2, yaw: 0, moving: true }); await flush();
  const canceled = await b.next(m => m.type === 'action' && m.id === p.id && m.actionId === action.id && !m.action);
  assert.equal(canceled.reason, 'water-entry'); assert.equal(p.action, null); assert.equal(p.mode, 'dive');
  assert.equal(p.x, RELIC.x); assert.equal(p.z, -14.2); assert.equal(p.y, RELIC.water.surface - 1.7);
  assert.equal(p.relicWarp, warp, 'entry is a valid movement, not a checkpoint failure');
  const accepted = { x: p.x, y: p.y, z: p.z };
  await advance(action.endAt + .1); assert.deepEqual({ x: p.x, y: p.y, z: p.z }, accepted);
  const state = await b.next(m => m.type === 'state' && m.time >= action.endAt && m.players.some(v => v.id === p.id && v.mode === 'dive'));
  assert.equal(state.players.find(v => v.id === p.id).action, null);
});
