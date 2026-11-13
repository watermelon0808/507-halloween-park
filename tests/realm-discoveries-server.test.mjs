import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { REALM_DISCOVERIES } from '../src/realm-discoveries-rules.js';
import { ACTION_DEFS } from '../src/action-rules.js';

function connect(app, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=DISCOVERIES&name=' + name), queue = [], waits = [], events = [];
  ws.on('message', raw => { const m = JSON.parse(raw); events.push(m); const i = waits.findIndex(w => w.test(m)); if (i < 0) queue.push(m); else { const [w] = waits.splice(i, 1); clearTimeout(w.timer); w.resolve(m); } });
  return { events, send: m => ws.send(JSON.stringify(m)), next(test) { const i = queue.findIndex(test); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]); return new Promise((resolve, reject) => { const w = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('Discovery response timeout: ' + test)); }, 2200) }; waits.push(w); }); } };
}
async function fixture(t) {
  let now = Date.parse('2026-11-12T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'A'), wa = await a.next(m => m.type === 'welcome'), b = connect(app, 'B'), wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('DISCOVERIES'), p = room.players.get(wa.id), q = room.players.get(wb.id);
  const flush = async c => { c.send({ type: 'ping' }); await c.next(m => m.type === 'pong' && m.time === now / 1000); };
  const advance = async seconds => { now = seconds * 1000; await flush(a); };
  const command = async (action, requestId, extra = {}) => { a.send({ type: 'discovery', action, zoneId: 'sky', requestId, ...extra }); return (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.requestId === requestId)).action; };
  const finish = async action => { await advance(action.endAt); return a.next(m => m.type === 'discovery-result' && m.requestId === action.requestId); };
  return { app, a, b, p, q, advance, command, finish, flush, time: () => now / 1000 };
}

test('real WS authority delays discovery effects, validates both receipt/effect distances, keeps progress private and rejects spoofed IDs/modes', async t => {
  const { a, b, p, q, command, finish, advance, flush, time } = await fixture(t), d = REALM_DISCOVERIES.sky;
  a.send({ type: 'discovery', action: 'start', zoneId: 'sky', requestId: 1 }); assert.equal((await a.next(m => m.type === 'error')).code, 'DISCOVERY_TOO_FAR');
  a.send({ type: 'discovery', action: 'start', zoneId: '__proto__', requestId: 2 }); assert.equal((await a.next(m => m.type === 'error')).code, 'DISCOVERY_UNKNOWN');
  Object.assign(p, d.stand, { z: d.stand.z + 1 });
  a.send({ type: 'discovery', action: 'start', zoneId: 'sky', requestId: 2 }); assert.equal((await a.next(m => m.type === 'error')).code, 'DISCOVERY_STAND'); assert.equal(p.action, null, 'nearby UI range cannot authorize a distant hand press');
  Object.assign(p, d.stand); const start = await command('start', 3);
  assert.equal(p.realmDiscoveries.entries.sky, undefined);
  assert.equal((await b.next(m => m.type === 'action' && m.id === p.id && m.action?.id === start.id)).action.effectAt, start.effectAt);
  a.send({ type: 'discovery', action: 'interact', zoneId: 'sky', requestId: 4 }); assert.equal((await a.next(m => m.type === 'error')).code, 'ACTION_BUSY');
  await advance(start.effectAt - .001); assert.equal(p.realmDiscoveries.entries.sky, undefined);
  await finish(start); assert.equal(p.realmDiscoveries.entries.sky.stage, 0);
  const observe = await command('interact', 5); Object.assign(p, { x: p.x + 10 });
  await advance(observe.effectAt); const distant = await a.next(m => m.type === 'error' && m.requestId === 5); assert.equal(distant.code, 'DISCOVERY_TOO_FAR');
  assert.equal(p.realmDiscoveries.entries.sky.stage, 0);
  await advance(observe.endAt); Object.assign(p, d.stand); const valid = await command('interact', 6); await finish(valid);
  assert.equal(p.realmDiscoveries.entries.sky.stage, 1); assert.equal(q.realmDiscoveries.entries.sky, undefined);
  await flush(b); const state = await b.next(m => m.type === 'state' && m.time === time());
  assert.deepEqual(state.discoveries.entries, {}); assert.ok(state.players.every(player => !('realmDiscoveries' in player) && !('lastDiscoveryRequestId' in player)));
  assert.equal((await b.next(m => m.type === 'discovery-operation' && m.actionId === valid.id)).at, valid.effectAt);
  p.mode = 'fly'; p.flightType = 'broom'; a.send({ type: 'discovery', action: 'select', zoneId: 'sky', value: 1, requestId: 7 }); assert.equal((await a.next(m => m.type === 'error' && m.requestId === 7)).code, 'DISCOVERY_WALK');
  p.mode = 'walk'; p.flightType = null; a.send({ type: 'discovery', action: 'select', zoneId: 'sky', value: 1, requestId: 6 }); assert.equal((await a.next(m => m.type === 'error' && m.requestId === 6)).code, 'DISCOVERY_REQUEST');
});

test('timing is adjudicated at the shared strike contact time, one score per cycle, and completion leaves the original mission alone', async t => {
  const { a, b, p, command, finish, advance } = await fixture(t), d = REALM_DISCOVERIES.sky;
  Object.assign(p, d.stand); await finish(await command('start', 1)); await finish(await command('interact', 2));
  for (const [i, value] of [1, 3, 2].entries()) await finish(await command('select', i + 3, { value }));
  const entry = p.realmDiscoveries.entries.sky, stage = d.stages[2], start = entry.stageStartedAt;
  const hitTime = start + (1 + stage.target) * stage.period;
  await advance(hitTime - ACTION_DEFS.strike.windup); const strike = await command('pulse', 6);
  assert.ok(Math.abs(strike.effectAt - hitTime) < 1e-5); assert.equal(entry.timingHits, 0);
  await advance(strike.effectAt - .001); assert.equal(entry.timingHits, 0);
  await finish(strike); assert.equal(entry.timingHits, 1);
  const feedback = await b.next(m => m.type === 'world-feedback' && m.actionId === strike.id); assert.equal(feedback.source, 'discovery'); assert.equal(feedback.startAt, strike.effectAt);
  await finish(await command('pulse', 7)); assert.equal(entry.timingHits, 1, 'repeated contact in the same turn cannot complete');
  const nextHit = hitTime + stage.period;
  await advance(nextHit - ACTION_DEFS.strike.windup); await finish(await command('pulse', 8));
  assert.equal(entry.status, 'complete'); assert.deepEqual(p.realmDiscoveries.completed, ['sky']); assert.deepEqual(p.zoneProgress.completed, []); assert.equal(p.zoneProgress.mission, null);
});

test('teleport cancels a pending side-story effect without losing completed stages, and real station solids reject walking/flying sweeps', async t => {
  const { a, p, command, finish, advance, flush, time } = await fixture(t), d = REALM_DISCOVERIES.sky;
  Object.assign(p, d.stand); await finish(await command('start', 1));
  const originalStartedAt = p.realmDiscoveries.entries.sky.startedAt;
  const observe = await command('interact', 2);
  a.send({ type: 'teleport', destination: 'home:home', requestId: 1 }); await a.next(m => m.type === 'teleport');
  await advance(observe.endAt); assert.equal(p.realmDiscoveries.entries.sky.stage, 0); assert.equal(p.action, null); assert.equal(p.z, 78);
  Object.assign(p, d.stand); const resume = await command('start', 3); await finish(resume); assert.equal(p.realmDiscoveries.entries.sky.startedAt, originalStartedAt);
  const before = { x: d.position.x, y: d.position.y, z: d.bounds.maxZ + 2 };
  Object.assign(p, before); p.lastMove = (time() - 1) * 1000;
  a.send({ type: 'move', x: p.x, y: p.y, z: d.bounds.minZ - 2, yaw: 0, mode: 'walk', travelEpoch: p.travelEpoch });
  const solid = await a.next(m => m.type === 'error' && m.code === 'DISCOVERY_SOLID'); assert.ok(solid); await flush(a); assert.equal(p.z, before.z);
  Object.assign(p, before, { mode: 'fly', flightType: 'broom', y: d.position.y + 1.3 }); p.lastMove = (time() - 1) * 1000;
  a.send({ type: 'move', x: p.x, y: p.y, z: d.bounds.minZ - 2, yaw: 0, mode: 'fly', travelEpoch: p.travelEpoch });
  await a.next(m => m.type === 'error' && m.code === 'DISCOVERY_SOLID'); assert.equal(p.z, before.z);
  a.send({ type: 'discovery', action: 'leave', requestId: 4 }); await a.next(m => m.type === 'discovery-result' && m.requestId === 4); assert.equal(p.realmDiscoveries.activeId, null); assert.equal(p.realmDiscoveries.entries.sky.stage, 0);
});
