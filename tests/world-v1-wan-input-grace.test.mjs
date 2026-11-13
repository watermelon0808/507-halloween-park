import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';
import { WORLD_LIMITS, WORLD_INPUT_GRACE, getWorldInputLease, createWorldPlayer, advanceWorldPlayerToTime } from '../src/world-v1/game-rules.js';
const epoch = 1.79e9, pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const input = (seq = 1, forward = 1) => ({ seq, forward, strafe: 0, lift: 0, yaw: 0, pitch: 0, sprint: false });
async function until(predicate) { const end = Date.now() + 6000; while (Date.now() < end) { const found = predicate(); if (found) return found; await pause(5); } throw new Error('WAN grace fixture timed out'); }
async function client(app, room, delay = 0) {
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`, { autoPong: false }), messages = [];
  let nativePings = 0, nativePongs = 0, echo = 0;
  ws.on('message', raw => messages.push(JSON.parse(raw))); ws.on('error', () => {});
  ws.on('ping', data => { nativePings++; setTimeout(() => { if (ws.readyState === WebSocket.OPEN) { nativePongs++; ws.pong(data); } }, delay); });
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const send = value => ws.send(JSON.stringify(value)); send({ type: 'join', room, name: delay ? 'Delayed native pong' : 'Local native pong' });
  const welcome = await until(() => messages.find(m => m.type === 'welcome'));
  return { ws, messages, send, welcome, counts: () => ({ nativePings, nativePongs }), async query() {
    const id = ++echo; send({ type: 'ping', echo: id, inputLeaseSeconds: 999999, transportRttMs: 999999 });
    return until(() => messages.find(m => m.type === 'pong' && m.echo === id));
  } };
}

test('WAN grace is bounded, defaults to the shared .35s timeout and does not change speed or sweep safety', () => {
  assert.equal(getWorldInputLease(null), .75); assert.equal(getWorldInputLease(0), .35);
  assert.equal(getWorldInputLease(648), 1.222); assert.equal(getWorldInputLease(10000), 2);
  assert.equal(getWorldInputLease(1, .634), .784); assert.equal(getWorldInputLease(1, 9), 2);
  assert.equal(WORLD_INPUT_GRACE.maximum, 2);
  const start = createWorldPlayer('g', 'g', epoch), frames = [{ at: epoch, input: input() }];
  function advance(environment) { let p = start; for (let i = 1; i <= 48; i++) p = advanceWorldPlayerToTime(p, frames, epoch + i * .0625, environment); return p; }
  const normal = advance(), tolerant = advance({ inputLeaseSeconds: getWorldInputLease(648) }), bounded = advance({ inputLeaseSeconds: 1e99 });
  assert(Math.abs(start.position.z - normal.position.z - WORLD_LIMITS.walkSpeed * ((epoch + .35) - epoch)) < 1e-6);
  assert(Math.abs(start.position.z - tolerant.position.z - WORLD_LIMITS.walkSpeed * ((epoch + 1.222) - epoch)) < 1e-6);
  assert(Math.abs(start.position.z - bounded.position.z - WORLD_LIMITS.walkSpeed * 2) < 1e-6);
  const stamped = [{ at: epoch, input: input(), leaseSeconds: .35 }];
  let expired = start; for (let i = 1; i <= 8; i++) expired = advanceWorldPlayerToTime(expired, stamped, epoch + i * .0625, { inputLeaseSeconds: .35 });
  const beforeLateRtt = { ...expired.position };
  expired = advanceWorldPlayerToTime(expired, stamped, epoch + .75, { inputLeaseSeconds: 2 });
  assert.deepEqual(expired.position, beforeLateRtt, 'A later RTT/pong must not renew an old input frame');
  const wall = { id: 'thin', minX: -2, maxX: 2, minY: 3, maxY: 15, minZ: -81.01, maxZ: -81 };
  assert(advance({ inputLeaseSeconds: 2, colliders: [wall] }).position.z > wall.maxZ);
});

test('trusted held-input receipt gaps provide bounded grace even when native RTT is small, and idle/resume clears learning', async t => {
  let time = epoch;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time }); t.after(() => app.close());
  const c = await client(app, 'grace-small-native', 0); t.after(() => c.ws.close());
  await until(() => c.counts().nativePongs >= 1); await pause(20); assert.equal((await c.query()).inputLeaseSeconds, .35);
  c.send({ type: 'input', ...input(1) }); await c.query();
  for (let i = 1; i <= 10; i++) { time = epoch + i * .0625; app.tick(); }
  c.send({ type: 'input', ...input(2) }); const learned = await c.query();
  assert.equal(learned.inputReceiptGapSeconds, .625); assert.equal(learned.inputLeaseSeconds, .775);
  const room = app.rooms.get('grace-small-native'), from = { ...room.players.get(c.welcome.id).position };
  for (let i = 11; i <= 30; i++) {
    time = epoch + i * .0625;
    if (i === 20 || i === 30) { c.send({ type: 'input', ...input(i) }); await c.query(); }
    app.tick();
    assert(Math.abs(room.players.get(c.welcome.id).velocity.z) > 3.7);
  }
  assert(Math.abs(from.z - room.players.get(c.welcome.id).position.z - WORLD_LIMITS.walkSpeed * 1.25) < 1e-6);
  c.send({ type: 'input', ...input(40, 0) }); const stopped = await c.query();
  assert.equal(stopped.inputReceiptGapSeconds, 0); assert.equal(stopped.inputLeaseSeconds, .35);
  time += 3; app.tick(); c.send({ type: 'input', ...input(41) });
  const resumed = await c.query(); assert.equal(resumed.inputReceiptGapSeconds, 0); assert.equal(resumed.inputLeaseSeconds, .35);
  time += 2.1; app.tick(); c.send({ type: 'input', ...input(42) });
  const absent = await c.query(); assert.equal(absent.inputReceiptGapSeconds, 0); assert.equal(absent.inputLeaseSeconds, .35);
  t.diagnostic(JSON.stringify({ lowNativeRttWithLearnedGap: learned, explicitIdleCleared: stopped, resumedWithoutInflation: resumed, longAbsenceNotLearned: absent }));
});

test('real native ping RTT isolates each session; explicit stop, forged lease and stale inputs remain bounded', async t => {
  let time = epoch;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time }); t.after(() => app.close());
  const slow = await client(app, 'grace-isolation', 600), fast = await client(app, 'grace-isolation', 0);
  t.after(() => { slow.ws.close(); fast.ws.close(); });
  slow.ws.pong(Buffer.from('unmatched')); const warmup = await slow.query();
  assert.equal(warmup.transportRttMs, null); assert.equal(warmup.inputLeaseSeconds, .75);
  await until(() => slow.counts().nativePongs >= 1 && fast.counts().nativePongs >= 1); await pause(30);
  const slowInfo = await slow.query(), fastInfo = await fast.query();
  assert(slowInfo.transportRttMs >= 550 && slowInfo.inputLeaseSeconds > 1.05 && slowInfo.inputLeaseSeconds <= 2);
  assert.equal(fastInfo.inputLeaseSeconds, .35);
  const room = app.rooms.get('grace-isolation'), initial = { ...room.players.get(slow.welcome.id).position };
  slow.send({ type: 'input', ...input(), inputLeaseSeconds: 999999, timestamp: 0, speed: 999999, position: { x: 999, y: 999, z: 999 } }); await slow.query();
  for (let i = 1; i <= 12; i++) { time = epoch + i * .0625; app.tick(); }
  let p = room.players.get(slow.welcome.id);
  assert(Math.abs(initial.z - p.position.z - WORLD_LIMITS.walkSpeed * .75) < 1e-6);
  const beforeStop = { ...p.position }; slow.send({ type: 'input', ...input(2, 0) }); await slow.query(); time += .0625; app.tick();
  assert.deepEqual(room.players.get(slow.welcome.id).position, beforeStop);
  // Keep genuine native pongs alive without sending more movement input.
  const activeAt = time; slow.send({ type: 'input', ...input(3) }); await slow.query();
  await until(() => slow.counts().nativePongs >= 2); await pause(30);
  for (let i = 1; i <= 40; i++) { time = activeAt + i * .0625; app.tick(); }
  p = room.players.get(slow.welcome.id); const stoppedAt = { ...p.position };
  assert(beforeStop.z - p.position.z <= WORLD_LIMITS.walkSpeed * 2 + 1e-6);
  time += .25; app.tick(); assert.deepEqual(room.players.get(slow.welcome.id).position, stoppedAt);
  assert.equal(room.players.get(slow.welcome.id).velocity.z, 0);
  const id = slow.welcome.id; slow.ws.close(); await until(() => !room.players.has(id));
  assert(room.players.has(fast.welcome.id));
  t.diagnostic(JSON.stringify({ slow: slowInfo, fast: fastInfo, nativePongsKeptAlive: slow.counts().nativePongs, explicitStopImmediate: true, staleInputStoppedWithinTwoSeconds: true }));
});

test('real-clock socket keeps nominal held-W through 600ms input gaps after a measured slow native pong', async t => {
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1' }); t.after(() => app.close());
  const c = await client(app, 'grace-real-clock', 650); t.after(() => c.ws.close());
  await until(() => c.counts().nativePongs >= 1); await pause(30); const info = await c.query(); assert(info.inputLeaseSeconds > 1.1);
  let seq = 0; const send = forward => c.send({ type: 'input', ...input(++seq, forward) });
  send(1); const interval = setInterval(() => send(1), 600); t.after(() => clearInterval(interval));
  const started = Date.now() / 1000; await pause(3000); clearInterval(interval); const ended = Date.now() / 1000; send(0);
  const states = c.messages.filter(m => m.type === 'state' && m.time > started + .4 && m.time < ended - .1).map(m => m.players.find(p => p.id === c.welcome.id));
  assert(states.length > 20); const first = states[0], last = states.at(-1), speed = (first.position.z - last.position.z) / (last.updatedAt - first.updatedAt);
  assert(Math.abs(speed - WORLD_LIMITS.walkSpeed) < .001); assert(states.every(p => Math.abs(p.velocity.z) > 3.7 && !p.blocked));
  t.diagnostic(JSON.stringify({ measuredNativeTransportRttMs: info.transportRttMs, serverLeaseSeconds: info.inputLeaseSeconds, inputCadenceMs: 600, actualAuthoritySpeed: speed, samples: states.length }));
});
