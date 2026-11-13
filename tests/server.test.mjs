import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { RIDE_DEFS, TICKET_NPCS, ALL_TICKET_NPCS, getRidePhase, getRideProgress, getRideClock } from '../src/ride-state.js';
import { EXPANSION_RIDES, PARK_BOUNDS } from '../src/expansion-rules.js';
import { GIANT_SKILL, getBeijingDayMode, getGiantScale } from '../src/park-rules.js';
import { BROOM, canUseBroomAt, resolveBroomStep } from '../src/broom-rules.js';
import { OCEAN, OCEAN_CITY, OCEAN_SITES, OCEAN_TRANSPORTS } from '../src/ocean-rules.js';
import { LAKE,LAKE_DOCKS,LAKE_DOCK_HEIGHT, SWIM_Y, SITES, DIVE_SPAWN, DIVE_EXIT, ELEMENTS, isInLake, isOnDock, isSurfaceWater, lakeFloor } from '../src/adventure-rules.js';

test('lake geometry includes its boundary and expands with a positive margin', () => {
  assert.equal(isInLake(0, 7), true); assert.equal(isInLake(13, 7), true);
  assert.equal(isInLake(13.01, 7), false); assert.equal(isInLake(13.01, 7, 0.1), true);
  assert.equal(isInLake(0, 23), true); assert.equal(isInLake(0, 23.1), false);
  assert.equal(lakeFloor(0, 7), -9); assert.equal(SWIM_Y, -1.4);
});

test('authored Blender piers include plank edges and exclude adjacent water at the physical deck height', () => {
  assert.equal(LAKE_DOCK_HEIGHT,.3+.17/2);
  for (const [id, box] of Object.entries(LAKE_DOCKS)) {
    for(const x of [box.minX,box.maxX])for(const z of [box.minZ,box.maxZ])assert.equal(isOnDock(x,z,id),true);
    const x=(box.minX+box.maxX)/2;
    for(const p of [{x:box.minX-.001,z:18},{x:box.maxX+.001,z:18},{x,z:box.minZ-.001},{x,z:box.maxZ+.001}])assert.equal(isOnDock(p.x,p.z,id),false);
    assert.equal(isOnDock(x,18), true); assert.equal(isInLake(x,18),true);assert.equal(isSurfaceWater(x,18),false);
    assert.equal(isSurfaceWater(x-Math.sign(x)*1.7,18),true);
  }
  assert.equal(isOnDock(0, 7), false); assert.equal(isSurfaceWater(0, 7), true);
  assert.equal(isOnDock(-7.8, 18, 'diving'), false); assert.equal(isOnDock(-7.8, 18, 'unknown'), false);
});

test('Beijing day boundaries and giant expiry do not depend on the machine timezone', () => {
  for (const [date, mode] of [
    ['2026-11-11T19:59:59.999+08:00', 'day'],
    ['2026-11-11T20:00:00.000+08:00', 'night'],
    ['2026-11-11T20:00:00.001+08:00', 'night'],
    ['2026-11-11T23:59:59.999+08:00', 'night'],
    ['2026-11-12T00:00:00.000+08:00', 'night'],
    ['2026-11-12T05:59:59.999+08:00', 'night'],
    ['2026-11-12T06:00:00.000+08:00', 'day'],
    ['2026-11-12T06:00:00.001+08:00', 'day'],
  ]) assert.equal(getBeijingDayMode(Date.parse(date)), mode, date);
  assert.deepEqual(GIANT_SKILL, { scale: 3, duration: 10, cooldown: 25 });
  assert.equal(getGiantScale({ giantUntil: 110 }, 109.999), 3);
  assert.equal(getGiantScale({ giantUntil: 110 }, 110), 1);
  assert.equal(getGiantScale({ giantUntil: 0 }, 100), 1);
});

test('ride clock starts at rest, runs once and finishes at its closed-loop endpoint', () => {
  const session = { startAt: 100, duration: 40, runId: 'clock-test' };
  assert.equal(getRidePhase(null, 100), 'idle');
  assert.equal(getRidePhase(session, 99.999), 'boarding');
  assert.equal(getRidePhase(session, 100), 'running');
  assert.equal(getRidePhase(session, 139.999), 'running');
  assert.equal(getRidePhase(session, 140), 'finished');
  assert.equal(getRideProgress(null, 100), 0);
  assert.equal(getRideProgress(session, 99), 0);
  assert.equal(getRideProgress(session, 120), 0.5);
  assert.equal(getRideProgress(session, 150), 1);
  for (const rideId of Object.keys(RIDE_DEFS)) {
    assert.equal(getRideClock(rideId, null, 120), 0);
    assert.equal(getRideClock(rideId, session, 99), 0);
    assert.equal(getRideClock(rideId, session, 140), RIDE_DEFS[rideId].period);
    assert.equal(getRideClock(rideId, session, 150), RIDE_DEFS[rideId].period);
    assert.ok(Math.abs(getRideClock(rideId, session, 120) - RIDE_DEFS[rideId].period / 2) < 1e-10);
    assert.ok(getRideClock(rideId, session, 100.01) < RIDE_DEFS[rideId].period * 0.00001);
  }
});

function connect(app, room = 'TEST', name = '测试同学') {
  const ws = new WebSocket(`${app.url.replace('http:', 'ws:')}/ws?room=${room}&name=${encodeURIComponent(name)}`);
  const queue = [], waiters = []; let playerId;
  ws.on('message', raw => {
    const message = JSON.parse(raw);
    if (message.type === 'welcome') playerId = message.id;
    const index = waiters.findIndex(entry => entry.predicate(message));
    if (index === -1) queue.push(message);
    else { const [waiter] = waiters.splice(index, 1); clearTimeout(waiter.timer); waiter.resolve(message); }
  });
  const next = predicate => {
    const index = queue.findIndex(predicate);
    if (index !== -1) return Promise.resolve(queue.splice(index, 1)[0]);
    const failure = new Error(`Timed out waiting for websocket message: ${predicate}`);
    return new Promise((resolve, reject) => { const waiter = { predicate, resolve, timer: setTimeout(() => { waiters.splice(waiters.indexOf(waiter), 1); reject(failure); }, 2500) }; waiters.push(waiter); });
  };
  return { ws, next, discard: predicate => { for (let i = queue.length - 1; i >= 0; i--) if (predicate(queue[i])) queue.splice(i, 1); }, getPlayer: () => app.rooms.get(room)?.players.get(playerId), send: data => ws.send(JSON.stringify(data.type === 'move' ? { ...data, travelEpoch: app.rooms.get(room)?.players.get(playerId)?.travelEpoch } : data)), close: () => new Promise(resolve => { if (ws.readyState === WebSocket.CLOSED) return resolve(); ws.once('close', resolve); ws.close(); }) };
}

function standAtTicket(app, roomId, playerId, rideId = 'ferris') {
  Object.assign(app.rooms.get(roomId).players.get(playerId), ALL_TICKET_NPCS[rideId].position);
}

// Legacy integration cases advance the injected game clock through the new
// visible action; action-server tests assert the intermediate timings directly.
async function finishAction(client, setNow, kind) {
  client.send({ type: 'ping' }); await client.next(m => m.type === 'pong');
  const action = client.getPlayer().action;
  if (!action) return null;
  if (kind) assert.equal(action.kind, kind);
  setNow(action.endAt * 1000);
  client.send({ type: 'ping' }); await client.next(m => m.type === 'pong' && m.time >= action.endAt);
  client.discard(m => m.type === 'mode' && m.reason === `${action.kind}-effect`);
  client.discard(m => m.type === 'fishing' && m.actionId === action.id);
  return action;
}

async function clearRideAction(client) {
  const action = client.getPlayer().action;
  if (!action) return;
  await new Promise(resolve => setTimeout(resolve, Math.max(0, action.endAt * 1000 - Date.now()) + 55));
}

// Older broad integration cases now await the same authoritative transfers as
// the dedicated lifecycle suite; they no longer treat a reservation as seating.
async function boardedRide(client, setNow) {
  client.send({ type: 'ping' }); await client.next(m => m.type === 'pong');
  if (setNow) await finishAction(client, value => setNow(value + .001), 'ride-board');
  const rideId = client.getPlayer().rideId;
  client.discard(m => m.type === 'ride' && m.phase === 'boarding');
  return client.next(m => m.type === 'ride' && m.rideId === rideId && m.seated && m.phase !== 'exiting');
}

async function leftRide(client, setNow) {
  const reply = await client.next(m => m.type === 'ride' && (m.phase === 'exiting' || !m.seated && m.position));
  if (reply.phase !== 'exiting') return reply;
  if (setNow) await finishAction(client, value => setNow(value + .001), 'ride-leave');
  return client.next(m => m.type === 'ride' && !m.seated && m.position);
}

async function completedRide(client, setNow) {
  await client.next(m => m.type === 'ride' && m.phase === 'exiting');
  if (setNow) await finishAction(client, value => setNow(value + .001), 'ride-leave');
  return client.next(m => m.type === 'ride' && m.completed);
}

test('two-lap and three-drop sessions keep peers seated for the complete run while short rides remain interruptible', async t => {
  let now = Date.parse('2026-11-12T21:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'MOTION-RUNS', 'A'), wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'MOTION-RUNS', 'B'), wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('MOTION-RUNS');
  a.send({ type: 'ride', action: 'board', rideId: 'coaster' });
  assert.equal((await a.next(m => m.type === 'error')).code, 'NPC_TOO_FAR');
  for (const [id, duration, milestones] of [['coaster', 42, [22, 41.99]], ['drop', 30, [12.5, 19.3, 29.99]]]) {
    standAtTicket(app, 'MOTION-RUNS', wa.id, id); standAtTicket(app, 'MOTION-RUNS', wb.id, id);
    a.send({ type: 'ride', action: 'board', rideId: id }); const first = await boardedRide(a, value => now = value);
    b.send({ type: 'ride', action: 'board', rideId: id }); const second = await boardedRide(b, value => now = value);
    assert.deepEqual(first.session, second.session); assert.equal(first.session.duration, duration);
    for (const seconds of milestones) {
      now = (first.session.startAt + seconds) * 1000;
      const state = await b.next(m => m.type === 'state' && m.time === now / 1000 && m.rideSessions[id]?.runId === first.session.runId);
      assert.ok(state.players.every(player => player.seated && player.rideId === id));
      assert.equal(getRidePhase(first.session, state.time), 'running');
    }
    now = (first.session.startAt + duration) * 1000;
    const [doneA, doneB] = await Promise.all([completedRide(a, value => now = value), completedRide(b, value => now = value)]);
    assert.ok(doneA.completed && doneB.completed); assert.equal(room.rideSessions[id], null); assert.ok(room.seats[id].every(seat => seat === null));
    now += 1000;
  }
  for (const id of ['carousel', 'cups']) {
    standAtTicket(app, 'MOTION-RUNS', wa.id, id); standAtTicket(app, 'MOTION-RUNS', wb.id, id);
    a.send({ type: 'ride', action: 'board', rideId: id }); const first = await boardedRide(a, value => now = value);
    b.send({ type: 'ride', action: 'board', rideId: id }); await boardedRide(b, value => now = value);
    assert.equal(first.session.duration, id === 'carousel' ? 16 : 18);
    now = (first.session.startAt + 5) * 1000;
    a.send({ type: 'ride', action: 'leave' }); await leftRide(a, value => now = value);
    assert.equal(room.players.get(wa.id).seated, false); assert.equal(room.players.get(wb.id).seated, true);
    assert.equal(room.rideSessions[id].runId, first.session.runId);
    now = (first.session.startAt + first.session.duration) * 1000;
    assert.equal((await completedRide(b, value => now = value)).completed, true); now += 1000;
  }
  await Promise.all([a.close(), b.close()]);
});

test('giants need full dome clearance while ordinary city walking and the tall west gate remain usable', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'OCEAN-GIANT'); const welcome = await client.next(m => m.type === 'welcome');
  const player = app.rooms.get('OCEAN-GIANT').players.get(welcome.id);
  Object.assign(player, { x: 601, y: -42, z: -10 });
  client.send({ type: 'ability', ability: 'giant' }); assert.equal((await client.next(m => m.type === 'error')).code, 'GIANT_SPACE');
  assert.equal(player.giantUntil, 0); assert.equal(player.giantReadyAt, 0);
  player.x = 600;
  client.send({ type: 'ability', ability: 'giant' }); await finishAction(client, value => now = value, 'giant'); const giant = await client.next(m => m.type === 'ability');
  now += 500;
  client.send({ type: 'move', mode: 'walk', x: 601, y: -42, z: -10, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'OCEAN_GLASS');
  assert.deepEqual((await client.next(m => m.type === 'mode' && m.reason === 'ocean-blocked')).position, { x: 600, y: -42, z: -10 });
  Object.assign(player, { x: 457, y: -40, z: -10, mode: 'dive', lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'walk', x: 460, y: -40, z: -10, yaw: 0 });
  assert.deepEqual((await client.next(m => m.type === 'mode' && m.mode === 'walk')).position, { x: 460, y: -42, z: -10 });
  assert.equal(player.giantUntil, giant.until);
  Object.assign(player, { x: 600, y: -42, z: -10, lastMove: now }); now = giant.until * 1000 + 1;
  client.send({ type: 'move', mode: 'walk', x: 601, y: -42, z: -10, yaw: 0 });
  await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].x === 601);
  assert.equal(player.giantReadyAt, giant.readyAt);
  await client.close();
});

test('two-way submarine runs share seats, cancel at departure and complete at the other port', async t => {
  let now = Date.parse('2026-11-11T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'OCEAN-BOATS'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'OCEAN-BOATS'); const wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('OCEAN-BOATS');
  for (const [rideId, definition] of Object.entries(OCEAN_TRANSPORTS)) {
    assert.equal(wa.seats[rideId].length, 8);
    a.send({ type: 'ride', action: 'board', rideId }); assert.equal((await a.next(m => m.type === 'error')).code, 'NPC_TOO_FAR');
    standAtTicket(app, 'OCEAN-BOATS', wa.id, rideId); standAtTicket(app, 'OCEAN-BOATS', wb.id, rideId);
    const requestedAt = now / 1000;
    a.send({ type: 'ride', action: 'board', rideId }); b.send({ type: 'ride', action: 'board', rideId });
    const sa = await boardedRide(a, value => now = value), sb = await boardedRide(b, value => now = value);
    assert.equal(sa.session.startAt, requestedAt + 4); assert.deepEqual(sa.session, sb.session);
    assert.equal(sa.session.duration, 42); assert.notEqual(sa.seatIndex, sb.seatIndex);
    a.send({ type: 'ride', action: 'leave' });
    assert.deepEqual((await leftRide(a, value => now = value)).position, definition.boarding);
    now = (sb.session.startAt + sb.session.duration) * 1000;
    const finished = await completedRide(b, value => now = value);
    assert.equal(finished.completedRideId, rideId); assert.deepEqual(finished.position, definition.destination);
    assert.equal(room.players.get(wb.id).mode, 'walk'); assert.equal(room.players.get(wb.id).flightType, null);
    assert.ok(room.seats[rideId].every(seat => seat === null)); assert.equal(room.rideSessions[rideId], null); now += 600;
  }
  await Promise.all([a.close(), b.close()]);
});

test('ocean diving, guarded airlock transitions and city walking preserve authority and old flight limits', async t => {
  let now = Date.parse('2026-11-11T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'OCEAN-MODES'); const welcome = await client.next(m => m.type === 'welcome');
  const player = app.rooms.get('OCEAN-MODES').players.get(welcome.id);
  client.send({ type: 'mode', mode: 'dive' }); assert.equal((await client.next(m => m.type === 'error')).code, 'DIVE_TOO_FAR');
  client.send({ type: 'move', mode: 'dive', x: 400, y: -2.2, z: 50, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'MODE_NOT_AUTHORIZED');
  Object.assign(player, OCEAN_SITES.harbor);
  client.send({ type: 'mode', mode: 'dive' }); await finishAction(client, value => now = value); assert.deepEqual((await client.next(m => m.type === 'mode' && m.mode === 'dive')).position, OCEAN_SITES.diveSpawn);
  Object.assign(player, { x: 400, y: -57.6, z: 70, lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'dive', x: 400, y: -57.65, z: 70, yaw: 0 }); await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].y === -57.65);
  client.send({ type: 'move', mode: 'dive', x: 400, y: -57.66, z: 70, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'BAD_MOVE');
  client.send({ type: 'mode', mode: 'walk' }); assert.equal((await client.next(m => m.type === 'error')).code, 'NEED_SURFACE');
  Object.assign(player, { x: 457, y: -40, z: -10, mode: 'dive', lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'walk', x: 459, y: -40, z: -10, yaw: 0 });
  const entered = await client.next(m => m.type === 'mode' && m.mode === 'walk'); assert.deepEqual(entered.position, { x: 459, y: -42, z: -10 });
  now += 500;
  client.send({ type: 'move', mode: 'walk', x: 460, y: -41, z: -10, yaw: 0 }); await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].y === -41);
  Object.assign(player, { x: 530, y: OCEAN_CITY.floor, z: -10 });
  client.send({ type: 'mode', mode: 'dive' }); assert.equal((await client.next(m => m.type === 'error')).code, 'DIVE_TOO_FAR');
  client.send({ type: 'mode', mode: 'swim' }); assert.equal((await client.next(m => m.type === 'error')).code, 'NEED_GATE');
  client.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); assert.equal((await client.next(m => m.type === 'error')).code, 'OCEAN_INDOORS');
  Object.assign(player, { x: 530, y: -42, z: 61, lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'walk', x: 530, y: -42, z: 63, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'OCEAN_GLASS');
  assert.deepEqual((await client.next(m => m.type === 'mode' && m.reason === 'ocean-blocked')).position, { x: 530, y: -42, z: 61 });
  Object.assign(player, { x: 459, y: -42, z: -10, mode: 'walk', lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'dive', x: 457, y: -40, z: -10, yaw: 0 });
  assert.deepEqual((await client.next(m => m.type === 'mode' && m.mode === 'dive')).position, { x: 457, y: -40, z: -10 });
  Object.assign(player, { x: 530, y: -38, z: -86, mode: 'dive', lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'dive', x: 530, y: -38, z: -80, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'OCEAN_GLASS');
  await client.next(m => m.type === 'mode' && m.reason === 'ocean-blocked'); assert.equal(player.z, -86);
  Object.assign(player, { x: 468, y: -42, z: -10, mode: 'walk' });
  client.send({ type: 'mode', mode: 'dive' }); await finishAction(client, value => now = value); assert.deepEqual((await client.next(m => m.type === 'mode' && m.mode === 'dive')).position, OCEAN_SITES.gateWet);
  Object.assign(player, { x: 308, y: 0, z: 50, mode: 'walk', lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'walk', x: 312, y: 0, z: 50, yaw: 0 }); await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].x === 312);
  assert.equal(player.mode, 'walk'); assert.equal(player.y, 0.29); now += 500;
  client.send({ type: 'move', mode: 'swim', x: 316, y: 0.29, z: 50, yaw: 0 }); assert.equal((await client.next(m => m.type === 'mode' && m.mode === 'swim')).position.y, SWIM_Y);
  Object.assign(player, { ...OCEAN_SITES.harbor, mode: 'walk' });
  client.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'fly'); player.y = 29.9; now += 500;
  client.send({ type: 'move', mode: 'fly', x: 292, y: 30, z: 42, yaw: 0 }); await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].y === 30);
  client.send({ type: 'move', mode: 'fly', x: 292, y: 30.01, z: 42, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'BAD_MOVE');
  assert.equal(player.flightType, 'broom'); assert.equal(OCEAN.bottom, -58);
  await client.close();
});

test('broom collision uses finite building volumes, including overhangs and crossed segments', () => {
  assert.equal(BROOM.maxHeight, 30); assert.equal(BROOM.speed, 9); assert.equal(BROOM.boostSpeed, 12);
  for (const point of [{ x: 0, y: 0, z: -41 }, { x: 0, y: 9, z: -34 }, { x: -10, y: 18, z: -40 }, { x: 28, y: 2.5, z: -196 }, { x: -11, y: 20, z: -22 }, { x: 11, y: 12, z: 56 }, { x: 11.7, y: 2.5, z: 43.5 }]) {
    assert.equal(canUseBroomAt(point), false, JSON.stringify(point));
  }
  for (const point of [{ x: 0, y: 16, z: -41 }, { x: 0, y: 0, z: -29 }, { x: 16, y: 2.5, z: -41 }, { x: -16, y: 2.5, z: -41 }, { x: 28, y: 0, z: -182 }, { x: 31, y: 0, z: -182 }, { x: 0, y: 25, z: -18 }, { x: 0, y: 2.5, z: 56 }]) {
    assert.equal(canUseBroomAt(point), true, JSON.stringify(point));
  }
  const current = { x: 0, y: 5, z: -30 }, next = { x: 0, y: 5, z: -50 };
  assert.equal(canUseBroomAt(current), true); assert.equal(canUseBroomAt(next), true);
  assert.deepEqual(resolveBroomStep(current, next), { blocked: true, position: current });
  const highCurrent = { ...current, y: 16.5 }, highNext = { ...next, y: 16.5 };
  assert.deepEqual(resolveBroomStep(highCurrent, highNext), { blocked: false, position: highNext });
  assert.equal(resolveBroomStep({x:-16,y:12,z:-22},{x:-7,y:12,z:-22}).blocked,true,'new clock walls block crossed flight segments');
  assert.equal(resolveBroomStep({x:0,y:2.5,z:52},{x:0,y:2.5,z:60}).blocked,false,'central entrance remains open for broom riders');
  assert.equal(canUseBroomAt({ x: 0, y: 30.01, z: 48 }), false);
  assert.equal(canUseBroomAt({ x: NaN, y: 2, z: 48 }), false);
});

test('everyone owns a broom and its daylight flight, giant restriction and stowing synchronize', async t => {
  let now = Date.parse('2026-11-11T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'BROOM'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'BROOM'); const wb = await b.next(m => m.type === 'welcome');
  const player = app.rooms.get('BROOM').players.get(wa.id), peer = app.rooms.get('BROOM').players.get(wb.id);
  assert.equal(wa.players[0].broomOwned, true); assert.equal(wa.players[0].flightType, null);
  a.send({ type: 'mode', mode: 'fly', flightType: 'dragon' }); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_FLIGHT_TYPE');
  a.send({ type: 'mode', mode: 'fly' }); assert.equal((await a.next(m => m.type === 'error')).code, 'NIGHT_ONLY');
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' });
  await finishAction(a, value => now = value, 'broom-takeoff');
  const takeoff = await a.next(m => m.type === 'mode' && m.mode === 'fly');
  assert.equal(takeoff.flightType, 'broom'); assert.equal(takeoff.broomOwned, true); assert.equal(takeoff.position.y, BROOM.takeoffHeight);
  await b.next(m => m.type === 'state' && m.dayMode === 'day' && m.players.some(p => p.id === wa.id && p.flightType === 'broom'));
  a.send({ type: 'setTime', mode: 'night' }); await a.next(m => m.type === 'state' && m.dayMode === 'night');
  a.send({ type: 'mode', mode: 'walk' }); await finishAction(a, value => now = value); assert.equal((await a.next(m => m.type === 'mode' && m.mode === 'walk')).flightType, null);
  a.send({ type: 'ability', ability: 'giant' }); await finishAction(a, value => now = value, 'giant'); const giant = await a.next(m => m.type === 'ability');
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'fly');
  assert.equal(player.giantUntil, 0); assert.equal(player.giantReadyAt, giant.readyAt);
  a.send({ type: 'ability', ability: 'giant' }); assert.equal((await a.next(m => m.type === 'error')).code, 'FLYING');
  a.send({ type: 'setTime', mode: 'day' });
  await b.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'day' && m.players.some(p => p.id === wa.id && p.flightType === 'broom' && p.giantReadyAt === giant.readyAt));
  assert.equal(player.mode, 'fly');
  a.send({ type: 'setTime', mode: 'auto' }); await a.next(m => m.type === 'state' && m.timeMode === 'auto' && m.time === now / 1000);
  now = Date.parse('2026-11-11T20:00:00+08:00'); await b.next(m => m.type === 'state' && m.time === now / 1000);
  now = Date.parse('2026-11-12T06:00:00+08:00'); await b.next(m => m.type === 'state' && m.time === now / 1000 && m.dayMode === 'day');
  assert.equal(player.mode, 'fly'); assert.equal(player.flightType, 'broom');
  a.send({ type: 'mode', mode: 'walk' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'walk');
  for (const mode of ['swim', 'dive', 'walk']) {
    Object.assign(player, { x: 0, y: mode === 'walk' ? 0 : SWIM_Y, z: 7, mode });
    a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); assert.equal((await a.next(m => m.type === 'error')).code, 'BROOM_WATER');
  }
  Object.assign(player, { x: -7.8, y: 0, z: 18, mode: 'walk' });
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'fly');
  a.send({ type: 'mode', mode: 'walk' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'walk');
  standAtTicket(app, 'BROOM', wa.id); a.send({ type: 'ride', action: 'board', rideId: 'ferris' }); await boardedRide(a, value => now = value);
  await finishAction(a, value => now = value, 'ride-board');
  assert.equal(player.flightType, null);
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); assert.equal((await a.next(m => m.type === 'error')).code, 'SEATED');
  a.send({ type: 'ride', action: 'leave' }); await leftRide(a, value => now = value);
  await finishAction(a, value => now = value, 'ride-leave');
  assert.equal(player.flightType, null);
  a.send({ type: 'setTime', mode: 'night' }); await b.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'night' && m.time === now / 1000);
  b.send({ type: 'mode', mode: 'fly' }); await finishAction(b, value => now = value); assert.equal((await b.next(m => m.type === 'mode' && m.mode === 'fly')).flightType, 'ghost');
  a.send({ type: 'setTime', mode: 'day' }); assert.equal((await b.next(m => m.type === 'mode' && m.mode === 'walk')).flightType, null);
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'fly');
  Object.assign(peer, SITES.photo);
  b.send({ type: 'event', event: 'photo' }); await b.next(m => m.type === 'mode' && m.reason === 'photo');
  a.send({ type: 'event', event: 'joinPhoto' }); const photo = await a.next(m => m.type === 'mode' && m.reason === 'photo');
  assert.equal(photo.mode, 'walk'); assert.equal(photo.flightType, null); assert.equal(photo.broomOwned, true);
  await Promise.all([a.close(), b.close()]);
});

test('broom moves reject indoor traversal and roof landing atomically while allowing flight above roofs', async t => {
  let now = Date.parse('2026-11-11T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'BROOM-BUILDINGS'); const welcome = await client.next(m => m.type === 'welcome');
  const player = app.rooms.get('BROOM-BUILDINGS').players.get(welcome.id);
  Object.assign(player, { x: 0, y: 0, z: -41 });
  client.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); assert.equal((await client.next(m => m.type === 'error')).code, 'BROOM_INDOORS');
  assert.equal(player.mode, 'walk'); assert.equal(player.y, 0);
  Object.assign(player, { x: 0, y: 0, z: -29 });
  client.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'fly');
  Object.assign(player, { x: 0, y: 5, z: -30, lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'fly', flightType: 'ghost', x: 0, y: 5, z: -50, yaw: 0 });
  assert.equal((await client.next(m => m.type === 'error')).code, 'BROOM_INDOORS');
  const corrected = await client.next(m => m.type === 'mode' && m.reason === 'broom-blocked');
  assert.deepEqual(corrected.position, { x: 0, y: 5, z: -30 }); assert.equal(corrected.flightType, 'broom');
  assert.equal(player.z, -30); assert.equal(player.y, 5); assert.equal(player.flightType, 'broom');
  Object.assign(player, { x: 0, y: 17, z: -30 }); now += 500;
  client.send({ type: 'move', mode: 'fly', x: 0, y: 17, z: -36, yaw: 0 });
  await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].z === -36);
  client.send({ type: 'mode', mode: 'walk' }); assert.equal((await client.next(m => m.type === 'error')).code, 'BROOM_INDOORS');
  assert.equal(player.y, 17); assert.equal(player.mode, 'fly');
  Object.assign(player, { x: 16, y: 13, z: -41 });
  client.send({ type: 'mode', mode: 'walk' }); await finishAction(client, value => now = value); const landed = await client.next(m => m.type === 'mode' && m.mode === 'walk');
  assert.equal(landed.position.y, 0); assert.equal(landed.flightType, null);
  Object.assign(player, { x: 31, y: 0, z: -182 });
  client.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'fly');
  Object.assign(player, { x: 28, y: 9, z: -182, lastMove: now }); now += 500;
  client.send({ type: 'move', mode: 'fly', x: 28, y: 9, z: -188, yaw: 0 });
  await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].z === -188);
  client.send({ type: 'move', mode: 'fly', x: 28, y: 8, z: -188, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'BROOM_INDOORS');
  assert.deepEqual((await client.next(m => m.type === 'mode' && m.reason === 'broom-blocked')).position, { x: 28, y: 9, z: -188 });
  assert.equal(player.y, 9); assert.equal(player.z, -188);
  await client.close();
});

test('recent real mode transitions ignore stale special-mode packets without moving or granting authority', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now });
  t.after(() => app.close());
  const a = connect(app, 'TRANSITIONS'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'TRANSITIONS'); await b.next(m => m.type === 'welcome');
  const player = app.rooms.get('TRANSITIONS').players.get(wa.id), errors = [];
  assert.equal(Object.hasOwn(wa.players[0], 'modeHistory'), false);
  a.ws.on('message', raw => { const message = JSON.parse(raw); if (message.type === 'error') errors.push(message); });
  const staleFly = { type: 'move', mode: 'fly', x: 100, y: 12, z: -150, yaw: 1.2, moving: true };
  const assertIgnored = async packet => {
    const before = { x: player.x, y: player.y, z: player.z, yaw: player.yaw, mode: player.mode, lastMove: player.lastMove };
    const previousErrors = errors.length;
    a.send(packet); a.send({ type: 'ping' });
    await a.next(m => m.type === 'pong');
    assert.equal(errors.length, previousErrors);
    assert.deepEqual({ x: player.x, y: player.y, z: player.z, yaw: player.yaw, mode: player.mode, lastMove: player.lastMove }, before);
  };
  b.send(staleFly); assert.equal((await b.next(m => m.type === 'error')).code, 'MODE_NOT_AUTHORIZED');
  a.send({ type: 'mode', mode: 'fly' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'fly');
  a.send({ type: 'mode', mode: 'walk' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'walk');
  now += 500;
  await assertIgnored(staleFly);
  now += 1;
  a.send(staleFly); assert.equal((await a.next(m => m.type === 'error')).code, 'MODE_NOT_AUTHORIZED');
  a.send({ type: 'mode', mode: 'fly' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'fly');
  a.send({ type: 'setTime', mode: 'day' }); await a.next(m => m.type === 'mode' && m.mode === 'walk');
  now += 500;
  await assertIgnored(staleFly);
  b.send(staleFly); assert.equal((await b.next(m => m.type === 'error')).code, 'MODE_NOT_AUTHORIZED');
  a.send({ type: 'setTime', mode: 'auto' }); await a.next(m => m.type === 'state' && m.timeMode === 'auto' && m.time === now / 1000);
  a.send({ type: 'mode', mode: 'fly' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'fly');
  now = Date.parse('2026-11-12T06:00:00+08:00');
  a.send({ type: 'ping' }); await a.next(m => m.type === 'mode' && m.mode === 'walk'); await a.next(m => m.type === 'pong');
  await assertIgnored(staleFly);
  const transitionAt = player.modeHistory.changedAt;
  now += 400;
  a.send({ type: 'mode', mode: 'walk' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'walk');
  assert.equal(player.modeHistory.changedAt, transitionAt, 'repeating a mode acknowledgement cannot extend the grace period');
  now += 101;
  a.send(staleFly); assert.equal((await a.next(m => m.type === 'error')).code, 'MODE_NOT_AUTHORIZED');
  Object.assign(player, SITES.diving);
  a.send({ type: 'mode', mode: 'dive' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'dive');
  a.send({ type: 'mode', mode: 'walk' }); await finishAction(a, value => now = value); await a.next(m => m.type === 'mode' && m.mode === 'walk');
  now += 250;
  await assertIgnored({ ...staleFly, mode: 'dive', ...DIVE_SPAWN });
  await Promise.all([a.close(), b.close()]);
});

test('each expansion ride shares one run and returns both passengers to its boarding point', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now });
  t.after(() => app.close());
  const a = connect(app, 'EXPANSION'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'EXPANSION'); const wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('EXPANSION');
  for (const [rideId, ride] of Object.entries(EXPANSION_RIDES)) {
    assert.equal(wa.seats[rideId].length, ride.seats);
    assert.equal(wa.rideSessions[rideId], null);
    const board = { type: 'ride', action: 'board', rideId };
    a.send(board);
    assert.equal((await a.next(m => m.type === 'error')).code, 'NPC_TOO_FAR');
    standAtTicket(app, 'EXPANSION', wa.id, rideId);
    standAtTicket(app, 'EXPANSION', wb.id, rideId);
    a.send(board); b.send(board);
    const sa = await boardedRide(a, value => now = value);
    const sb = await boardedRide(b, value => now = value);
    assert.equal(sa.rideId, rideId); assert.equal(sb.rideId, rideId);
    assert.notEqual(sa.seatIndex, sb.seatIndex);
    assert.equal(room.seats[rideId][sa.seatIndex], wa.id);
    assert.equal(room.seats[rideId][sb.seatIndex], wb.id);
    assert.deepEqual(sa.session, sb.session);
    assert.equal(sa.session.duration, ride.duration);
    a.send({ type: 'ride', action: 'leave' });
    const left = await leftRide(a, value => now = value);
    assert.deepEqual(left.position, ride.boarding);
    assert.equal(room.rideSessions[rideId].runId, sb.session.runId);
    now = (sb.session.startAt + sb.session.duration) * 1000;
    const finished = await completedRide(b, value => now = value);
    assert.equal(finished.completedRideId, rideId);
    assert.deepEqual(finished.position, ride.boarding);
    assert.equal(room.rideSessions[rideId], null);
    assert.ok(room.seats[rideId].every(seat => seat === null));
    now += 600;
  }
  await Promise.all([a.close(), b.close()]);
});

test('walk movement accepts each expanded edge and rejects positions outside it', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now });
  t.after(() => app.close());
  const client = connect(app, 'PARK-EDGES'); const welcome = await client.next(m => m.type === 'welcome');
  const player = app.rooms.get('PARK-EDGES').players.get(welcome.id);
  const { minX, maxX, minZ, maxZ } = PARK_BOUNDS;
  for (const [axis, edge, outward] of [['x', minX, -1], ['x', maxX, 1], ['z', minZ, -1], ['z', maxZ, 1]]) {
    const target = { x: 35, y: 0, z: 35, [axis]: edge };
    Object.assign(player, target, { [axis]: edge - outward * 0.2, lastMove: now });
    now += 100;
    const move = { type: 'move', mode: 'walk', ...target, yaw: 0 };
    client.send(move);
    const accepted = await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0][axis] === edge);
    assert.equal(accepted.players[0].mode, 'walk');
    client.send({ ...move, [axis]: edge + outward * 0.01 });
    assert.equal((await client.next(m => m.type === 'error')).code, 'BAD_MOVE');
    assert.equal(player[axis], edge);
  }
  await client.close();
});

test('players can walk each dock, land on it and fish at the fishing dock endpoint', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'DOCKS'); const welcome = await client.next(m => m.type === 'welcome');
  const player = app.rooms.get('DOCKS').players.get(welcome.id);
  for (const [id, end] of [['fishing', { x: -9, z: 17.4 }], ['diving', { x: 9, z: 17.4 }]]) {
    const start = {x:end.x,z:25.2}, dx = end.x - start.x, dz = end.z - start.z;
    Object.assign(player, start, { mode: 'walk', y: 0, lastMove: now });
    for (let step = 1; step <= 10; step++) {
      now += 100;
      const x = start.x + dx * step / 10, z = start.z + dz * step / 10;
      client.send({ type: 'move', x, y: 0, z, yaw: step / 10, mode: 'walk' });
      const state = await client.next(m => m.type === 'state' && m.time === now / 1000 && Math.abs(m.players[0].x - x) < 1e-8 && Math.abs(m.players[0].z - z) < 1e-8);
      assert.equal(state.players[0].mode, 'walk'); assert.equal(state.players[0].y,LAKE_DOCK_HEIGHT);
    }
    client.send({ type: 'fishing', action: 'cast' });
    if (id === 'fishing') {
      const cast = await client.next(m => m.type === 'fishing' && m.fishing);
      await finishAction(client, value => now = value, 'fishing-cast');
      assert.ok(Math.hypot(end.x - start.x, end.z - start.z) > 5);
      now += 100; client.send({ type: 'move', x: end.x, y: 0, z: end.z, yaw: 0.7, mode: 'walk' });
      await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].yaw === 0.7);
      assert.equal(player.fishing.biteAt, cast.fishing.biteAt);
      now = cast.fishing.biteAt * 1000;
      client.send({ type: 'fishing', action: 'reel' }); await finishAction(client, value => now = value, 'fishing-reel'); assert.equal((await client.next(m => m.type === 'catch' && m.phase === 'stored')).total, 1);
    } else assert.equal((await client.next(m => m.type === 'error')).code, 'FISHING_TOO_FAR');
    now += 500;
    client.send({ type: 'move', x: end.x-Math.sign(end.x)*1.7, y: 0, z:end.z, yaw: 0, mode: 'walk' });
    const swam = await client.next(m => m.type === 'mode' && m.mode === 'swim'); assert.equal(swam.position.y, SWIM_Y);
    Object.assign(player, end, { mode: 'walk', y: 0 });
    client.send({ type: 'mode', mode: 'fly' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'fly');
    client.send({ type: 'mode', mode: 'walk' }); await finishAction(client, value => now = value); assert.equal((await client.next(m => m.type === 'mode' && m.mode === 'walk')).position.y,LAKE_DOCK_HEIGHT);
    client.send({ type: 'mode', mode: 'fly' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'fly');
    client.send({ type: 'setTime', mode: 'day' }); assert.equal((await client.next(m => m.type === 'mode' && m.mode === 'walk')).position.y,LAKE_DOCK_HEIGHT);
    client.send({ type: 'setTime', mode: 'night' }); await client.next(m => m.type === 'state' && m.time === now / 1000 && m.timeMode === 'manual' && m.dayMode === 'night');
  }
  await client.close();
});

test('movement modes require authorization, enforce bounds and return safely to shore', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'MODES'); const welcome = await client.next(m => m.type === 'welcome');
  const player = app.rooms.get('MODES').players.get(welcome.id);
  assert.equal(player.mode, 'walk'); assert.deepEqual(player.elementReadyAt, { fire: 0, water: 0, lightning: 0 });
  client.send({ type: 'move', x: player.x, y: 10, z: player.z, yaw: 0, mode: 'fly' });
  assert.equal((await client.next(m => m.type === 'error')).code, 'MODE_NOT_AUTHORIZED');
  client.send({ type: 'mode', mode: 'dive' }); assert.equal((await client.next(m => m.type === 'error')).code, 'DIVE_TOO_FAR');
  client.send({ type: 'mode', mode: 'swim' }); assert.equal((await client.next(m => m.type === 'error')).code, 'NEED_WATER');
  client.send({ type: 'setTime', mode: 'day' }); await client.next(m => m.type === 'state' && m.dayMode === 'day');
  client.send({ type: 'mode', mode: 'fly' }); assert.equal((await client.next(m => m.type === 'error')).code, 'NIGHT_ONLY');
  client.send({ type: 'setTime', mode: 'night' }); await client.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'night');
  client.send({ type: 'mode', mode: 'fly' }); await finishAction(client, value => now = value); assert.equal((await client.next(m => m.type === 'mode')).position.y, 2.5);
  player.y = 29.9;
  client.send({ type: 'move', x: player.x, y: 30, z: player.z, yaw: 0, mode: 'fly' });
  await client.next(m => m.type === 'state' && m.players[0].y === 30);
  client.send({ type: 'move', x: player.x, y: 30.01, z: player.z, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'BAD_MOVE');
  standAtTicket(app, 'MODES', welcome.id);
  client.send({ type: 'ride', action: 'board', rideId: 'ferris' }); assert.equal((await client.next(m => m.type === 'error')).code, 'WALK_ONLY');
  client.send({ type: 'setTime', mode: 'day' });
  const landed = await client.next(m => m.type === 'mode' && m.mode === 'walk'); assert.equal(landed.position.y, 0);
  Object.assign(player, { x: 13.1, y: 0, z: 7 });
  client.send({ type: 'move', x: 12.9, y: 0, z: 7, yaw: 0, mode: 'swim' });
  assert.equal((await client.next(m => m.type === 'mode' && m.mode === 'swim')).position.y, SWIM_Y);
  client.send({ type: 'move', x: player.x, y: -3, z: player.z, yaw: 0, mode: 'dive' }); assert.equal((await client.next(m => m.type === 'error')).code, 'MODE_NOT_AUTHORIZED');
  Object.assign(player, { x: 12.99, y: SWIM_Y, z: 7 });
  client.send({ type: 'move', x: 13.01, y: SWIM_Y, z: 7, yaw: 0, mode: 'walk' });
  assert.equal((await client.next(m => m.type === 'mode' && m.mode === 'walk')).position.y, 0);
  Object.assign(player, SITES.diving);
  client.send({ type: 'mode', mode: 'dive' }); await finishAction(client, value => now = value); assert.deepEqual((await client.next(m => m.type === 'mode' && m.mode === 'dive')).position, DIVE_SPAWN);
  player.y = -8.6;
  client.send({ type: 'move', x: player.x, y: -8.65, z: player.z, yaw: 0, mode: 'dive' });
  await client.next(m => m.type === 'state' && m.players[0].y === -8.65);
  client.send({ type: 'move', x: player.x, y: -8.66, z: player.z, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'BAD_MOVE');
  client.send({ type: 'move', x: 60, y: -2, z: 60, yaw: 0 }); assert.equal((await client.next(m => m.type === 'error')).code, 'BAD_MOVE');
  client.send({ type: 'mode', mode: 'swim' }); await finishAction(client, value => now = value); assert.equal((await client.next(m => m.type === 'mode' && m.mode === 'swim')).position.y, SWIM_Y);
  client.send({ type: 'mode', mode: 'dive' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'dive');
  client.send({ type: 'mode', mode: 'walk' }); await finishAction(client, value => now = value); assert.deepEqual((await client.next(m => m.type === 'mode' && m.mode === 'walk')).position, DIVE_EXIT);
  standAtTicket(app, 'MODES', welcome.id); client.send({ type: 'ride', action: 'board', rideId: 'ferris' }); await boardedRide(client, value => now = value);
  await finishAction(client, value => now = value, 'ride-board');
  client.send({ type: 'mode', mode: 'fly' }); assert.equal((await client.next(m => m.type === 'error')).code, 'SEATED');
  await client.close();
});

test('fishing has a timed catch window, deterministic rewards and movement cancellation', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'FISH'); const welcome = await client.next(m => m.type === 'welcome');
  const player = app.rooms.get('FISH').players.get(welcome.id);
  client.send({ type: 'fishing', action: 'cast' }); assert.equal((await client.next(m => m.type === 'error')).code, 'FISHING_TOO_FAR');
  Object.assign(player, SITES.fishing);
  client.send({ type: 'fishing', action: 'cast' }); const early = await client.next(m => m.type === 'fishing' && m.fishing);
  assert.ok(Math.abs(early.fishing.biteAt - early.fishing.castAt - 4.05) < 1e-6);
  await finishAction(client, value => now = value, 'fishing-cast');
  client.send({ type: 'fishing', action: 'reel' }); await finishAction(client, value => now = value, 'fishing-reel'); assert.equal((await client.next(m => m.type === 'error')).code, 'TOO_EARLY'); assert.equal(player.fishing, null);
  for (let count = 1; count <= 4; count++) {
    client.send({ type: 'fishing', action: 'cast' }); const cast = await client.next(m => m.type === 'fishing' && m.fishing);
    await finishAction(client, value => now = value, 'fishing-cast');
    now = cast.fishing.biteAt * 1000;
    client.send({ type: 'fishing', action: 'reel' }); await finishAction(client, value => now = value, 'fishing-reel'); const caught = await client.next(m => m.type === 'catch' && m.phase === 'stored');
    assert.equal(caught.total, count); assert.equal(caught.count, 1);
    if (count === 4) assert.deepEqual(caught.fish, { id: 'ghost', name: '幽灵鱼', rarity: '稀有' });
  }
  assert.equal(player.fishBag.ghost, 1);
  client.send({ type: 'fishing', action: 'cast' }); const late = await client.next(m => m.type === 'fishing' && m.fishing);
  await finishAction(client, value => now = value, 'fishing-cast');
  now = late.fishing.escapeAt * 1000;
  client.send({ type: 'fishing', action: 'reel' }); await finishAction(client, value => now = value, 'fishing-reel'); assert.equal((await client.next(m => m.type === 'error')).code, 'FISH_ESCAPED'); assert.equal(player.fishing, null);
  client.send({ type: 'fishing', action: 'cast' }); await client.next(m => m.type === 'fishing' && m.fishing);
  await finishAction(client, value => now = value, 'fishing-cast');
  client.send({ type: 'mode', mode: 'fly' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'fly'); assert.equal(player.fishing, null);
  client.send({ type: 'mode', mode: 'walk' }); await finishAction(client, value => now = value); await client.next(m => m.type === 'mode' && m.mode === 'walk');
  Object.assign(player, SITES.fishing);
  client.send({ type: 'fishing', action: 'cast' }); await client.next(m => m.type === 'fishing' && m.fishing); now += 1000;
  client.send({ type: 'move', x: SITES.fishing.x + 6, y: 0, z: SITES.fishing.z, yaw: 0, mode: 'walk' });
  await client.next(m => m.type === 'state' && m.time === now / 1000 && m.players[0].fishing === null); assert.equal(player.fishing, null);
  Object.assign(player, SITES.fishing);
  client.send({ type: 'fishing', action: 'cast' }); await client.next(m => m.type === 'fishing' && m.fishing);
  await finishAction(client, value => now = value, 'fishing-cast');
  standAtTicket(app, 'FISH', welcome.id); client.send({ type: 'ride', action: 'board', rideId: 'ferris' }); assert.equal((await client.next(m => m.type === 'error')).code, 'FISHING_ACTIVE'); assert.ok(player.fishing);
  client.send({ type: 'fishing', action: 'cancel' }); await finishAction(client, value => now = value, 'fishing-stow');
  client.send({ type: 'ride', action: 'board', rideId: 'ferris' }); await boardedRide(client, value => now = value); assert.equal(player.fishing, null);
  assert.equal(Object.values(player.fishBag).reduce((sum, count) => sum + count, 0), 4);
  await client.close();
});

test('elements validate direction, synchronize and enforce separate cooldowns', async t => {
  let now = Date.parse('2026-11-11T21:10:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'ELEMENTS'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'ELEMENTS'); await b.next(m => m.type === 'welcome');
  a.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: 0 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_DIRECTION');
  for (const element of Object.keys(ELEMENTS)) {
    a.send({ type: 'element', element, direction: { x: 3, y: 0, z: 4 } }); await finishAction(a, value => now = value, `element-${element}`); const effect = await b.next(m => m.type === 'element' && m.element === element);
    assert.equal(effect.id, wa.id); assert.deepEqual(effect.direction, { x: 0.6, y: 0, z: 0.8 });
    assert.ok(Math.abs(effect.until - effect.startAt - ELEMENTS[element].duration) < 1e-6);
    a.send({ type: 'element', element, direction: { x: 1, y: 0, z: 0 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'ELEMENT_COOLDOWN');
  }
  now += 5000;
  a.send({ type: 'element', element: 'fire', direction: { x: 1, y: 0, z: 0 } }); const cast = await finishAction(a, value => now = value, 'element-fire'); await b.next(m => m.type === 'element' && m.element === 'fire' && m.startAt === cast.effectAt);
  a.send({ type: 'setTime', mode: 'day' }); await b.next(m => m.type === 'state' && m.dayMode === 'day');
  a.send({ type: 'element', element: 'water', direction: { x: 1, y: 0, z: 0 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'NIGHT_ONLY');
  a.send({ type: 'setTime', mode: 'night' }); await b.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'night');
  standAtTicket(app, 'ELEMENTS', wa.id); a.send({ type: 'ride', action: 'board', rideId: 'ferris' }); await boardedRide(a, value => now = value);
  await finishAction(a, value => now = value, 'ride-board');
  a.send({ type: 'element', element: 'water', direction: { x: 1, y: 0, z: 0 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'SEATED');
  await Promise.all([a.close(), b.close()]);
});

test('hourly fireworks run once and photo queues include only consenting players', async t => {
  let now = Date.parse('2026-11-11T21:59:59.999+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'EVENTS'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'EVENTS'); const wb = await b.next(m => m.type === 'welcome');
  const c = connect(app, 'EVENTS'); const wc = await c.next(m => m.type === 'welcome');
  assert.equal(wa.events.fireworks, null); now += 1;
  const hourly = await b.next(m => m.type === 'state' && m.events.fireworks);
  assert.equal(hourly.events.fireworks.startAt, now / 1000);
  now += 1000; const same = await b.next(m => m.type === 'state' && m.time === now / 1000);
  assert.equal(same.events.fireworks.id, hourly.events.fireworks.id);
  now += 18000; await b.next(m => m.type === 'state' && m.time === now / 1000 && m.events.fireworks === null);
  b.send({ type: 'event', event: 'fireworks' }); assert.equal((await b.next(m => m.type === 'error')).code, 'HOST_ONLY');
  a.send({ type: 'event', event: 'fireworks' }); const manual = await b.next(m => m.type === 'state' && m.events.fireworks && m.events.fireworks.id !== hourly.events.fireworks.id);
  assert.equal(manual.events.fireworks.duration, 18);
  b.send({ type: 'event', event: 'photo' }); assert.equal((await b.next(m => m.type === 'error')).code, 'PHOTO_TOO_FAR');
  Object.assign(app.rooms.get('EVENTS').players.get(wb.id), SITES.photo);
  b.send({ type: 'event', event: 'photo' }); const firstMode = await b.next(m => m.type === 'mode' && m.reason === 'photo');
  assert.deepEqual(firstMode.position, { x: -3.75, y: 0, z: 30 }); assert.equal(firstMode.yaw, Math.PI);
  const started = await c.next(m => m.type === 'state' && m.events.photo);
  assert.deepEqual(started.events.photo.participants, [wb.id]); assert.equal(started.events.photo.captureAt, started.events.photo.startAt + 6);
  assert.equal(started.players.find(p => p.id === wc.id).z, wc.players.find(p => p.id === wc.id).z);
  standAtTicket(app, 'EVENTS', wa.id); a.send({ type: 'ride', action: 'board', rideId: 'ferris' }); await boardedRide(a, value => now = value);
  await finishAction(a, value => now = value, 'ride-board');
  a.send({ type: 'event', event: 'joinPhoto' }); await leftRide(a, value => now = value);
  const joined = await a.next(m => m.type === 'mode' && m.reason === 'photo'); assert.deepEqual(joined.position, { x: -2.25, y: 0, z: 30 });
  const queue = await c.next(m => m.type === 'state' && m.events.photo?.participants.length === 2);
  assert.deepEqual(queue.events.photo.participants, [wb.id, wa.id]); assert.equal(queue.players.find(p => p.id === wa.id).seated, false);
  assert.ok(queue.seats.ferris.every(seat => seat === null));
  now = started.events.photo.captureAt * 1000;
  c.send({ type: 'event', event: 'joinPhoto' }); assert.equal((await c.next(m => m.type === 'error')).code, 'NO_PHOTO');
  now += 4000; await b.next(m => m.type === 'state' && m.time === now / 1000 && m.events.photo === null);
  now = hourly.events.fireworks.startAt * 1000 + 40000;
  await b.next(m => m.type === 'state' && m.time === now / 1000 && m.events.fireworks === null);
  await Promise.all([a.close(), b.close(), c.close()]);
});

test('automatic Beijing time, host overrides and empty-room reset synchronize to peers', async t => {
  let now = Date.parse('2026-11-11T19:59:59.999+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now });
  t.after(() => app.close());
  const a = connect(app, 'TIME'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'TIME'); const wb = await b.next(m => m.type === 'welcome');
  assert.equal(wa.timeMode, 'auto'); assert.equal(wa.dayMode, 'day'); assert.equal(wa.time, now / 1000);
  assert.equal((await (await fetch(`${app.url}/api/info`)).json()).serverTime, now);
  b.send({ type: 'setTime', mode: 'auto' }); assert.equal((await b.next(m => m.type === 'error')).code, 'HOST_ONLY');
  now += 1;
  await b.next(m => m.type === 'state' && m.time === now / 1000 && m.timeMode === 'auto' && m.dayMode === 'night');
  a.send({ type: 'setTime', mode: 'day' });
  await b.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'day');
  now = Date.parse('2026-11-11T22:00:00+08:00');
  await b.next(m => m.type === 'state' && m.time === now / 1000 && m.timeMode === 'manual' && m.dayMode === 'day');
  a.send({ type: 'setTime', mode: 'auto' });
  await b.next(m => m.type === 'state' && m.timeMode === 'auto' && m.dayMode === 'night');
  a.send({ type: 'setTime', mode: 'night' });
  await b.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'night');
  now = Date.parse('2026-11-12T06:00:00+08:00');
  await b.next(m => m.type === 'state' && m.time === now / 1000 && m.timeMode === 'manual' && m.dayMode === 'night');
  a.send({ type: 'setTime', mode: 'auto' });
  await b.next(m => m.type === 'state' && m.timeMode === 'auto' && m.dayMode === 'day');
  a.send({ type: 'setTime', mode: 'invalid' }); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_MODE');
  a.send({ type: 'setTime', mode: 'night' });
  await b.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'night');
  const serverClosed = new Promise(resolve => app.rooms.get('TIME').players.get(wb.id).ws.once('close', resolve));
  await a.close(); await b.close(); await serverClosed;
  assert.equal(app.rooms.has('TIME'), false);
  const c = connect(app, 'TIME'); const wc = await c.next(m => m.type === 'welcome');
  assert.equal(wc.timeMode, 'auto'); assert.equal(wc.dayMode, 'day'); await c.close();
});

test('giant ability synchronizes, expires, cools down and cancels on boarding or daylight', async t => {
  let now = Date.parse('2026-11-11T21:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now });
  t.after(() => app.close());
  const a = connect(app, 'GIANT'); const wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'GIANT'); const wb = await b.next(m => m.type === 'welcome');
  assert.equal(wa.players[0].giantUntil, 0); assert.equal(wa.players[0].giantReadyAt, 0);
  a.send({ type: 'ability', ability: 'invalid' }); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_ABILITY');
  a.send({ type: 'setTime', mode: 'day' }); await a.next(m => m.type === 'state' && m.dayMode === 'day');
  a.send({ type: 'ability', ability: 'giant' }); assert.equal((await a.next(m => m.type === 'error')).code, 'NIGHT_ONLY');
  a.send({ type: 'setTime', mode: 'night' }); await a.next(m => m.type === 'state' && m.timeMode === 'manual' && m.dayMode === 'night');
  a.send({ type: 'ability', ability: 'giant' });
  const firstAction = await finishAction(a, value => now = value, 'giant');
  const first = await b.next(m => m.type === 'ability' && m.id === wa.id);
  assert.equal(first.until, firstAction.effectAt + 10); assert.equal(first.readyAt, firstAction.effectAt + 25);
  const activeState = await b.next(m => m.type === 'state' && m.players.some(p => p.id === wa.id && p.giantUntil === first.until));
  assert.equal(getGiantScale(activeState.players.find(p => p.id === wa.id), activeState.time), 3);
  a.send({ type: 'ability', ability: 'giant' }); assert.equal((await a.next(m => m.type === 'error')).code, 'ABILITY_COOLDOWN');
  now += 10000;
  const expiredState = await b.next(m => m.type === 'state' && m.time === now / 1000);
  assert.equal(getGiantScale(expiredState.players.find(p => p.id === wa.id), expiredState.time), 1);
  a.send({ type: 'ability', ability: 'giant' }); assert.equal((await a.next(m => m.type === 'error')).code, 'ABILITY_COOLDOWN');
  now += 15000;
  a.send({ type: 'ability', ability: 'giant' });
  await finishAction(a, value => now = value, 'giant');
  const second = await b.next(m => m.type === 'ability' && m.id === wa.id && m.until > first.until);
  standAtTicket(app, 'GIANT', wa.id);
  a.send({ type: 'ride', rideId: 'ferris', action: 'board' }); await boardedRide(a, value => now = value);
  await finishAction(a, value => now = value, 'ride-board');
  const seated = await b.next(m => m.type === 'state' && m.players.some(p => p.id === wa.id && p.seated));
  assert.equal(seated.players.find(p => p.id === wa.id).giantUntil, 0);
  assert.equal(seated.players.find(p => p.id === wa.id).giantReadyAt, second.readyAt);
  a.send({ type: 'ability', ability: 'giant' }); assert.equal((await a.next(m => m.type === 'error')).code, 'SEATED');
  a.send({ type: 'ride', action: 'leave' }); await leftRide(a, value => now = value);
  await finishAction(a, value => now = value, 'ride-leave');
  a.send({ type: 'ability', ability: 'giant' }); assert.equal((await a.next(m => m.type === 'error')).code, 'ABILITY_COOLDOWN');
  b.send({ type: 'ability', ability: 'giant' });
  await finishAction(b, value => now = value, 'giant');
  const peerAbility = await b.next(m => m.type === 'ability' && m.id === wb.id);
  a.send({ type: 'setTime', mode: 'day' });
  const day = await b.next(m => m.type === 'state' && m.time === now / 1000 && m.dayMode === 'day' && m.players.every(p => p.giantUntil === 0));
  assert.equal(day.players.find(p => p.id === wa.id).giantReadyAt, second.readyAt);
  assert.equal(day.players.find(p => p.id === wb.id).giantReadyAt, peerAbility.readyAt);
  now = Date.parse('2026-11-12T05:59:55+08:00');
  a.send({ type: 'setTime', mode: 'auto' }); await b.next(m => m.type === 'state' && m.time === now / 1000 && m.timeMode === 'auto' && m.dayMode === 'night');
  b.send({ type: 'ability', ability: 'giant' });
  await finishAction(b, value => now = value, 'giant');
  const dawnAbility = await b.next(m => m.type === 'ability' && m.id === wb.id && m.until > peerAbility.until);
  now += 5000;
  const dawn = await b.next(m => m.type === 'state' && m.time === now / 1000 && m.dayMode === 'day');
  assert.ok(dawnAbility.until > dawn.time);
  assert.equal(dawn.players.find(p => p.id === wb.id).giantUntil, 0);
  assert.equal(dawn.players.find(p => p.id === wb.id).giantReadyAt, dawnAbility.readyAt);
  await Promise.all([a.close(), b.close()]);
});

test('classroom server protects files, synchronizes rooms and controls shared seats', async t => {
  const app = await createParkServer({ port: 0, host: '127.0.0.1' });
  t.after(() => app.close());
  await t.test('HTTP routes and QR encoding', async () => {
    const response = await fetch(`${app.url}/api/info`), info = await response.json();
    assert.match(response.headers.get('content-security-policy'), /connect-src 'self' blob: ws: wss:/, 'Three ImageBitmapLoader must fetch embedded GLB blob textures');
    assert.equal(info.port, app.port); assert.equal(info.roomLimit, 20);
    for (const forbidden of ['/server.mjs', '/package.json', '/node_modules/ws/index.js', '/src/%2e%2e/server.mjs', '/public/%2e%2e/server.mjs', '/src/%2eenv', '/vendor/three/../../../server.mjs']) assert.equal((await fetch(app.url + forbidden)).status, 404, forbidden);
    const qr = await fetch(`${app.url}/api/qr?url=${encodeURIComponent(app.url + '/?room=TEST')}`);
    assert.equal(qr.status, 200); assert.match(qr.headers.get('content-type'), /svg/); assert.match(await qr.text(), /<svg/);
    assert.equal((await fetch(`${app.url}/api/qr?url=javascript:alert(1)`)).status, 400);
    assert.equal((await fetch(`${app.url}/api/info`, { method: 'POST' })).status, 405);
  });
  await t.test('two independent clients, host permissions and unique seats', async () => {
    const a = connect(app);
    const wa = await a.next(m => m.type === 'welcome');
    const b = connect(app);
    const wb = await b.next(m => m.type === 'welcome');
    assert.equal(wa.hostId, wa.id); assert.equal(wb.players.length, 2);
    b.send({ type: 'setTime', mode: 'night' }); assert.equal((await b.next(m => m.type === 'error')).code, 'HOST_ONLY');
    a.send({ type: 'setTime', mode: 'night' }); assert.equal((await b.next(m => m.type === 'state' && m.dayMode === 'night')).dayMode, 'night');
    a.send({ type: 'move', x: wa.players[0].x + 0.1, y: 0, z: wa.players[0].z, yaw: 1, moving: true });
    const moved = await b.next(m => m.type === 'state' && m.players.some(p => p.id === wa.id && p.yaw === 1));
    assert.equal(moved.players.find(p => p.id === wa.id).moving, true);
    a.send({ type: 'move', x: Infinity, y: 0, z: 0, yaw: 0 }); assert.equal((await a.next(m => m.type === 'error')).code, 'BAD_MOVE');
    standAtTicket(app, 'TEST', wa.id); standAtTicket(app, 'TEST', wb.id);
    a.send({ type: 'ride', rideId: 'ferris', action: 'board' }); b.send({ type: 'ride', rideId: 'ferris', action: 'board' });
    const sa = await boardedRide(a), sb = await boardedRide(b);
    assert.notEqual(sa.seatIndex, sb.seatIndex);
    a.send({ type: 'emote', emote: 'wave' }); assert.equal((await b.next(m => m.type === 'emote')).id, wa.id);
    a.send({ type: 'ride', action: 'leave' }); await leftRide(a);
    await clearRideAction(a);
    a.send({ type: 'ride', rideId: 'ferris', action: 'board' }); assert.equal((await boardedRide(a)).seatIndex, sa.seatIndex);
    await a.close();
    const remaining = await b.next(m => m.type === 'state' && m.players.length === 1 && m.hostId === wb.id);
    assert.equal(remaining.seats.ferris[sa.seatIndex], null);
    const serverClosed = new Promise(resolve => app.rooms.get('TEST').players.get(wb.id).ws.once('close', resolve));
    await b.close(); await serverClosed; assert.equal(app.rooms.has('TEST'), false);
  });
  await t.test('20-player capacity and room isolation', async () => {
    const clients = [];
    for (let i = 0; i < 20; i++) { const c = connect(app, 'CLASSROOM', `同学${i}`); clients.push(c); await c.next(m => m.type === 'welcome'); }
    const extra = connect(app, 'CLASSROOM'); assert.equal((await extra.next(m => m.type === 'error')).code, 'ROOM_FULL'); await extra.close();
    const other = connect(app, 'OTHER'); assert.equal((await other.next(m => m.type === 'welcome')).players.length, 1);
    await other.close(); await Promise.all(clients.map(c => c.close()));
  });
  await t.test('ticket NPC proximity is required for every ride, with idempotent seated requests', async () => {
    const client = connect(app, 'TICKETS'); const welcome = await client.next(m => m.type === 'welcome');
    const room = app.rooms.get('TICKETS'), player = room.players.get(welcome.id);
    for (const rideId of Object.keys(TICKET_NPCS)) {
      Object.assign(player, { x: 0, y: 0, z: 48 });
      client.send({ type: 'ride', rideId, action: 'board' });
      assert.equal((await client.next(m => m.type === 'error')).code, 'NPC_TOO_FAR');
      assert.equal(room.rideSessions[rideId], null);
      assert.ok(room.seats[rideId].every(seat => seat === null));
      standAtTicket(app, 'TICKETS', welcome.id, rideId);
      player.y = 3.51;
      client.send({ type: 'ride', rideId, action: 'board' });
      assert.equal((await client.next(m => m.type === 'error')).code, 'NPC_TOO_FAR');
      player.y = 3.5;
      client.send({ type: 'ride', rideId, action: 'board' });
      const seated = await boardedRide(client);
      Object.assign(player, { x: 0, y: 0, z: 48 });
      client.send({ type: 'ride', rideId, action: 'board' });
      const repeated = await boardedRide(client);
      assert.equal(repeated.seatIndex, seated.seatIndex);
      assert.equal(repeated.session.runId, seated.session.runId);
      client.send({ type: 'ride', action: 'leave' }); await leftRide(client);
      await clearRideAction(client);
    }
    await client.close();
  });
  await t.test('shared ride countdown, running lock, exit and automatic completion', async () => {
    const a = connect(app, 'RIDES'); const wa = await a.next(m => m.type === 'welcome');
    assert.equal(wa.rideSessions.ferris, null);
    standAtTicket(app, 'RIDES', wa.id);
    a.send({ type: 'ride', rideId: 'ferris', action: 'board' });
    const first = await boardedRide(a);
    assert.equal(first.session.duration, 32);
    assert.equal(getRidePhase(first.session, Date.now() / 1000), 'boarding');
    const b = connect(app, 'RIDES'); const wb = await b.next(m => m.type === 'welcome');
    assert.equal(wb.rideSessions.ferris.runId, first.session.runId);
    standAtTicket(app, 'RIDES', wb.id);
    b.send({ type: 'ride', rideId: 'ferris', action: 'board' });
    const joined = await boardedRide(b);
    assert.equal(joined.session.startAt, first.session.startAt);
    assert.notEqual(joined.seatIndex, first.seatIndex);
    const c = connect(app, 'RIDES'); const wc = await c.next(m => m.type === 'welcome');
    standAtTicket(app, 'RIDES', wc.id);
    const room = app.rooms.get('RIDES');
    room.rideSessions.ferris.startAt = Date.now() / 1000 - 1;
    c.send({ type: 'ride', rideId: 'ferris', action: 'board' });
    assert.equal((await c.next(m => m.type === 'error')).code, 'RIDE_RUNNING');
    a.send({ type: 'ride', action: 'leave' });
    const left = await leftRide(a);
    await clearRideAction(a);
    assert.deepEqual(left.position, { x: -25, y: 0, z: -2 });
    assert.equal(room.players.get(wa.id).x, -25);
    assert.equal(room.rideSessions.ferris.runId, first.session.runId);
    a.send({ type: 'move', x: -24.9, y: 0, z: -2, yaw: 0, moving: true });
    await b.next(m => m.type === 'state' && m.players.some(p => p.id === wa.id && p.x === -24.9));
    room.rideSessions.ferris.startAt = Date.now() / 1000 - 41;
    const finished = await completedRide(b);
    assert.equal(finished.completedRideId, 'ferris');
    assert.deepEqual(finished.position, { x: -25, y: 0, z: -2 });
    assert.equal(room.rideSessions.ferris, null);
    assert.ok(room.seats.ferris.every(seat => seat === null));
    assert.equal(room.players.get(wb.id).seated, false);
    const completedState = await c.next(m => m.type === 'state' && m.rideSessions.ferris === null && m.players.every(p => !p.seated));
    assert.equal(completedState.players.find(p => p.id === wb.id).z, -2);
    c.send({ type: 'ride', rideId: 'ferris', action: 'board' });
    const second = await boardedRide(c);
    assert.notEqual(second.session.runId, first.session.runId);
    c.send({ type: 'ride', action: 'leave' }); await leftRide(c);
    assert.equal(room.rideSessions.ferris, null);
    await Promise.all([a.close(), b.close(), c.close()]);
  });
});
