import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import WebSocket from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';
import { createWorldPlayer, createWorldAction, advanceWorldPlayerToTime, getRideSeatPose, WORLD_SPAWN, WORLD_LIMITS, worldDistance } from '../src/world-v1/game-rules.js';

const epoch = 1.79e9;
const input = (change = {}) => ({ seq: 1, forward: 1, strafe: 0, lift: 0, yaw: 0, pitch: 0, sprint: false, ...change });

test('irregular real elapsed intervals preserve flight, dive and giant nominal speed with <=50ms collision steps', () => {
  for (const [mode, start, speed, liftSpeed, giant, sprint] of [
    ['fly', { x: 0, y: 40, z: -80 }, WORLD_LIMITS.flySpeed, WORLD_LIMITS.flyLiftSpeed, false, false],
    ['fly', { x: 0, y: 40, z: -80 }, WORLD_LIMITS.flySprintSpeed, WORLD_LIMITS.flySprintLiftSpeed, false, true],
    ['dive', { x: 50, y: -5, z: -345 }, WORLD_LIMITS.swimSprintSpeed, -WORLD_LIMITS.swimSprintLiftSpeed, false, true],
    ['walk', { ...WORLD_SPAWN }, WORLD_LIMITS.sprintSpeed, 0, true, true],
  ]) {
    let p = createWorldPlayer(mode, mode, epoch, start), time = epoch;
    p.mode = mode; if (giant) p.giantUntil = epoch + 15;
    for (const elapsed of [.0625, .061, .064, .093, .049, .181]) {
      time += elapsed;
      p = advanceWorldPlayerToTime(p, input({ sprint, lift: Math.sign(liftSpeed) }), time);
      assert.equal(p.updatedAt, time);
    }
    assert(Math.abs((start.z - p.position.z) / (time - epoch) - speed) < 1e-6);
    if (liftSpeed) assert(Math.abs((p.position.y - start.y) / (time - epoch) - liftSpeed) < 1e-6);
  }
  const wall = { id: 'thin', minX: -2, maxX: 2, minY: 0, maxY: 100, minZ: -82.01, maxZ: -82 };
  let p = createWorldPlayer('blocked', 'blocked', epoch, { x: 0, y: 40, z: -80 }); p.mode = 'fly';
  p = advanceWorldPlayerToTime(p, input({ sprint: true }), epoch + .25, { colliders: [wall] });
  assert(p.position.z > wall.maxZ); assert.equal(p.blocked, wall.id);
});

test('timestamped controls split at actual receipt and timeout, without backdating turn or sprint', () => {
  const p = createWorldPlayer('history', 'history', epoch, { x: 0, y: 40, z: -80 }); p.mode = 'fly';
  const events = [
    { at: epoch, input: input() },
    { at: epoch + .03, input: input({ seq: 2, forward: 0, strafe: 1, sprint: true }) },
  ];
  const turned = advanceWorldPlayerToTime(p, events, epoch + .0625);
  assert(Math.abs(turned.position.z - (-80 - WORLD_LIMITS.flySpeed * ((epoch + .03) - epoch))) < 1e-6);
  assert(Math.abs(turned.position.x - WORLD_LIMITS.flySprintSpeed * ((epoch + .0625) - (epoch + .03))) < 1e-6);
  assert.equal(turned.lastSeq, 2);
  let q = p;
  for (const elapsed of [.125, .25, .4]) q = advanceWorldPlayerToTime(q, [{ at: epoch, input: input() }], epoch + elapsed);
  assert(Math.abs((p.position.z - q.position.z) - WORLD_LIMITS.flySpeed * ((epoch + .35) - epoch)) < 1e-6);
  const stopped = advanceWorldPlayerToTime(q, [{ at: epoch, input: input() }], epoch + .5);
  assert.deepEqual(stopped.position, q.position);
});

test('hours-long suspension is bounded while native ride pose and recall use the actual absolute time', () => {
  const p = createWorldPlayer('suspend', 'suspend', epoch, { x: 0, y: 40, z: -80 }); p.mode = 'fly';
  const late = advanceWorldPlayerToTime(p, input({ sprint: true }), epoch + 3600 * 6);
  assert.equal(late.updatedAt, epoch + 3600 * 6); assert(Math.abs(p.position.z - late.position.z - WORLD_LIMITS.flySprintSpeed * .25) < 1e-6);
  const timedOut = advanceWorldPlayerToTime(p, [{ at: epoch, input: input({ sprint: true }) }], epoch + 3600 * 6);
  assert.deepEqual(timedOut.position, p.position);
  const definition = JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json', import.meta.url))).rides.carousel;
  p.ride = { id: 'carousel', seatIndex: 0, phase: 'running', startAt: epoch };
  const sample = advanceWorldPlayerToTime(p, input({ forward: 0 }), epoch + 31.75, { rides: { carousel: definition } });
  assert(worldDistance(sample.position, getRideSeatPose(definition, 0, 31.75).position) < 1e-6);
  p.action = createWorldAction('ride-recall', epoch, { windup: .35, active: .35, recovery: .4 }, { target: { ...WORLD_SPAWN } });
  const recalled = advanceWorldPlayerToTime(p, [{ at: epoch, input: input() }], epoch + 3600, { rides: { carousel: definition } });
  assert.equal(recalled.ride, null); assert.equal(recalled.action, null); assert.equal(recalled.travelEpoch, 1); assert.deepEqual(recalled.position, WORLD_SPAWN);
});

test('real sockets at irregular injected intervals retain authoritative movement and input timeout', async t => {
  let time = epoch;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time }); t.after(() => app.close());
  const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`), messages = [];
  ws.on('message', raw => messages.push(JSON.parse(raw))); t.after(() => ws.close());
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  async function wait(predicate) {
    const end = Date.now() + 3000;
    while (Date.now() < end) { const row = messages.find(predicate); if (row) return row; await new Promise(resolve => setTimeout(resolve, 5)); }
    throw new Error('Clock socket wait timed out');
  }
  const send = value => ws.send(JSON.stringify(value));
  send({ type: 'join', room: 'clock-irregular', name: 'Clock fixture' });
  const welcome = await wait(m => m.type === 'welcome'), room = app.rooms.get('clock-irregular');
  const p = room.players.get(welcome.id); Object.assign(p, { mode: 'fly', position: { x: 0, y: 40, z: -80 } });
  send({ type: 'input', ...input({ sprint: true }) }); send({ type: 'ping', echo: 1 }); await wait(m => m.type === 'pong' && m.echo === 1);
  for (const offset of [.0625, .125, .1875, .25, .3, .4, .5]) { time = epoch + offset; app.tick(); }
  const state = room.players.get(welcome.id);
  assert.equal(state.updatedAt, time); assert(Math.abs(-80 - state.position.z - WORLD_LIMITS.flySprintSpeed * ((epoch + .35) - epoch)) < 1e-6);
  assert.equal(state.mode, 'fly');
});
