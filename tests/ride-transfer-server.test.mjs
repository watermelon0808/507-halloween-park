import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { RIDE_DEFS, ALL_TICKET_NPCS, getRideBoardingClosesAt } from '../src/ride-state.js';
import { RIDE_BOARD_DURATION, RIDE_LEAVE_DURATION, getRideTransferState, canBoardRide } from '../src/ride-transfer-rules.js';
import { SITES } from '../src/adventure-rules.js';

const CORE_LANDINGS = { ferris: { x: -25, y: 0, z: -2 }, carousel: { x: 23, y: 0, z: 31.4 }, pirate: { x: -27, y: 0, z: 33.7 }, coaster: { x: 11, y: 0, z: -6 } };
const landing = id => RIDE_DEFS[id].boarding || CORE_LANDINGS[id];
function connect(app, name) {
  const ws = new WebSocket(app.url.replace('http:', 'ws:') + '/ws?room=TRANSFER&name=' + name), queue = [], waits = [], events = [];
  ws.on('message', raw => { const m = JSON.parse(raw); events.push(m); const i = waits.findIndex(w => w.test(m)); if (i < 0) queue.push(m); else { const [w] = waits.splice(i, 1); clearTimeout(w.timer); w.resolve(m); } });
  return { ws, events, send: data => ws.send(JSON.stringify(data)), next(test) {
    const i = queue.findIndex(test); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
    return new Promise((resolve, reject) => { const w = { test, resolve, timer: setTimeout(() => { waits.splice(waits.indexOf(w), 1); reject(Error('Ride transfer timeout: ' + test)); }, 2000) }; waits.push(w); });
  }, close: () => new Promise(resolve => { if (ws.readyState === WebSocket.CLOSED) return resolve(); ws.once('close', resolve); ws.close(); }) };
}
async function fixture(t) {
  let now = Date.parse('2026-11-12T21:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'A'), wa = await a.next(m => m.type === 'welcome'), b = connect(app, 'B'), wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('TRANSFER'), p = room.players.get(wa.id), q = room.players.get(wb.id);
  const flush = async client => { const first=client.events.length;client.send({ type: 'ping' }); await client.next(m => m.type === 'pong' && m.time === now / 1000 && client.events.indexOf(m)>=first); };
  const advance = async time => { now = time * 1000 + .001; await flush(a); };
  const reserve = async (client, player, id) => { Object.assign(player, ALL_TICKET_NPCS[id].position); client.send({ type: 'ride', action: 'board', rideId: id }); return client.next(m => m.type === 'ride' && m.rideId === id && m.phase === 'boarding'); };
  return { app, a, b, p, q, room, advance, flush, reserve, time: () => now / 1000 };
}

test('reservation precedes real seating, all clients share the action clock, late boarding closes before departure and early exits retain the seat until safe transfer ends', async t => {
  const { app, a, b, p, q, room, advance, flush, reserve } = await fixture(t);
  const first = await reserve(a, p, 'ferris'), action = first.action;
  assert.equal(first.seated, false); assert.equal(first.reserved, true); assert.equal(p.rideState, 'boarding');
  assert.equal(room.seats.ferris[first.seatIndex], p.id); assert.equal(p.seated, false);
  assert.ok(Math.abs(action.endAt - action.startAt - RIDE_BOARD_DURATION) < 1e-6);
  assert.equal((await b.next(m => m.type === 'action' && m.action?.id === action.id)).action.endAt, action.endAt);
  a.send({ type: 'ride', action: 'board', rideId: 'ferris' });
  assert.equal((await a.next(m => m.type === 'ride' && m.phase === 'boarding')).action.id, action.id);
  assert.equal(room.seats.ferris.filter(id => id === p.id).length, 1);
  a.send({ type: 'move', x: 10, y: 20, z: 10, yaw: 0, mode: 'walk' }); await flush(a);
  assert.equal(p.x, ALL_TICKET_NPCS.ferris.position.x, 'preparation cannot authorize arbitrary seat motion');
  await advance(action.endAt - .001); assert.equal(p.seated, false);
  await advance(action.endAt); const waiting = await a.next(m => m.type === 'ride' && m.phase === 'waiting'); assert.equal(waiting.seated, true); assert.equal(p.action, null);
  const closesAt = getRideBoardingClosesAt(first.session);
  assert.equal(canBoardRide(first.session, closesAt), true); assert.equal(canBoardRide(first.session, closesAt + .001), false);
  await advance(closesAt - .01); const second = await reserve(b, q, 'ferris'); assert.equal(second.session.runId, first.session.runId);
  const c = connect(app, 'Late'), wc = await c.next(m => m.type === 'welcome'), r = room.players.get(wc.id); Object.assign(r, ALL_TICKET_NPCS.ferris.position);
  await advance(closesAt + .001); c.send({ type: 'ride', action: 'board', rideId: 'ferris' });
  assert.equal((await c.next(m => m.type === 'error')).code, 'RIDE_BOARDING_CLOSED'); assert.equal(r.rideId, null);
  await advance(first.session.startAt); await a.next(m => m.type === 'ride' && m.phase === 'running');
  assert.equal(p.rideState, 'running'); assert.equal(q.rideState, 'running');
  Object.assign(p, { x: 0, y: 24, z: -10 });
  a.send({ type: 'ride', action: 'leave' }); const leaving = await a.next(m => m.type === 'ride' && m.phase === 'exiting');
  assert.equal(leaving.action.transferStyle, 'fade'); assert.equal(leaving.action.reason, 'early'); assert.equal(leaving.seated, true);
  assert.ok(Math.abs(leaving.action.endAt - leaving.action.startAt - RIDE_LEAVE_DURATION) < 1e-6);
  assert.deepEqual(leaving.action.target, landing('ferris')); assert.equal(p.y, 24, 'beginning a high exit must not teleport before its action');
  a.send({ type: 'ride', action: 'leave' }); assert.equal((await a.next(m => m.type === 'ride' && m.phase === 'exiting')).action.id, leaving.action.id);
  await advance(leaving.action.endAt - .001); assert.equal(p.seated, true); assert.equal(room.seats.ferris[first.seatIndex], p.id);
  await advance(leaving.action.endAt); const left = await a.next(m => m.type === 'ride' && m.phase === 'idle' && m.position);
  assert.equal(left.completed, undefined); assert.equal(left.rideId, null); assert.equal(left.seated, false); assert.deepEqual(left.position, landing('ferris'));
  assert.equal(room.seats.ferris[first.seatIndex], null); assert.equal(q.seated, true); assert.equal(room.rideSessions.ferris.runId, first.session.runId);
  assert.equal(a.events.some(m => m.type === 'ride' && m.completed), false); await c.close();
  assert.equal(left.travelEpoch, 1);
  a.send({ type: 'move', x: 0, y: 0, z: 0, yaw: 0, mode: 'walk', travelEpoch: 0 }); await flush(a);
  assert.deepEqual({ x: p.x, y: p.y, z: p.z }, left.position, 'a late seat packet cannot pull the passenger away after landing');
});

test('all eighteen rides and both submarines reserve, seat, run and disembark before completion; only complete submarine runs use the other port', async t => {
  const { a, b, p, q, room, reserve, advance, time } = await fixture(t);
  assert.equal(Object.values(RIDE_DEFS).filter(ride => !ride.transport).length, 18);
  assert.equal(Object.values(RIDE_DEFS).filter(ride => ride.transport).length, 2);
  for (const [id, definition] of Object.entries(RIDE_DEFS)) {
    const first = await reserve(a, p, id), second = await reserve(b, q, id);
    assert.equal(first.seated, false); assert.notEqual(first.seatIndex, second.seatIndex); assert.deepEqual(first.session, second.session);
    await advance(Math.max(first.action.endAt, second.action.endAt));
    await a.next(m => m.type === 'ride' && m.phase === 'waiting' && m.rideId === id); await b.next(m => m.type === 'ride' && m.phase === 'waiting' && m.rideId === id);
    assert.equal(p.seated, true); assert.equal(q.seated, true);
    await advance(first.session.startAt + definition.duration);
    const exitA = await a.next(m => m.type === 'ride' && m.phase === 'exiting' && m.rideId === id), exitB = await b.next(m => m.type === 'ride' && m.phase === 'exiting' && m.rideId === id);
    const destination = definition.transport ? definition.destination : landing(id);
    assert.deepEqual(exitA.action.target, destination); assert.equal(exitA.action.reason, 'completed');
    assert.equal(exitA.completed, undefined); assert.equal(exitB.completed, undefined); assert.equal(p.seated, true);
    assert.equal(room.seats[id][first.seatIndex], p.id); assert.equal(room.rideSessions[id].runId, first.session.runId);
    await advance(exitA.action.endAt - .001); assert.equal(p.seated, true); assert.equal(q.seated, true);
    await advance(Math.max(exitA.action.endAt, exitB.action.endAt));
    const doneA = await a.next(m => m.type === 'ride' && m.phase === 'finished' && m.completedRideId === id), doneB = await b.next(m => m.type === 'ride' && m.phase === 'finished' && m.completedRideId === id);
    assert.equal(doneA.completed, true); assert.deepEqual(doneA.position, destination); assert.deepEqual(doneB.position, destination);
    assert.equal(p.seated, false); assert.equal(q.seated, false); assert.equal(p.rideState, null); assert.equal(p.action, null);
    assert.equal(room.rideSessions[id], null); assert.ok(room.seats[id].every(seat => seat === null));
    await advance(time() + 1);
  }
});

test('canceling half-mounted reservations reverses the actual pose, and early submarine exits return to departure without a completion award', async t => {
  const { a, p, room, reserve, advance, time } = await fixture(t);
  const notMounted = await reserve(a, p, 'carousel'); await advance(notMounted.action.startAt + .1);
  a.send({ type: 'ride', action: 'leave' }); const fromPlatform = await a.next(m => m.type === 'ride' && m.phase === 'exiting');
  assert.equal(fromPlatform.action.wasAttached, false); assert.equal(fromPlatform.action.initialSeatBlend, 0);
  await advance(fromPlatform.action.endAt); await a.next(m => m.type === 'ride' && m.phase === 'idle' && m.position);
  const reservation = await reserve(a, p, 'carousel'); await advance(reservation.action.effectAt + .2);
  const partial = getRideTransferState(reservation.action, time()); assert.ok(partial.seatBlend > 0 && partial.seatBlend < 1);
  a.send({ type: 'ride', action: 'leave' }); const reverse = await a.next(m => m.type === 'ride' && m.phase === 'exiting');
  assert.equal(reverse.seated, false); assert.equal(reverse.action.initialSeatBlend, partial.seatBlend);
  assert.equal(reverse.action.wasAttached, true);
  assert.equal(getRideTransferState(reverse.action, reverse.action.startAt).seatBlend, partial.seatBlend);
  assert.equal(room.seats.carousel[reservation.seatIndex], p.id);
  await advance(reverse.action.endAt); await a.next(m => m.type === 'ride' && m.phase === 'idle' && m.position); assert.equal(room.rideSessions.carousel, null);
  for (const id of ['oceanOut', 'oceanBack']) {
    const reserved = await reserve(a, p, id); await advance(reserved.action.endAt); await a.next(m => m.type === 'ride' && m.phase === 'waiting' && m.rideId === id);
    a.send({ type: 'ride', action: 'leave' }); const exit = await a.next(m => m.type === 'ride' && m.phase === 'exiting' && m.rideId === id);
    assert.deepEqual(exit.action.target, RIDE_DEFS[id].boarding);
    await advance(exit.action.endAt); const left = await a.next(m => m.type === 'ride' && m.phase === 'idle' && m.position);
    assert.deepEqual(left.position, RIDE_DEFS[id].boarding); assert.equal(left.completed, undefined);
  }
});

test('teleport and disconnection cancel every reservation phase without a phantom result or affecting another passenger', async t => {
  const { app, a, p, room, reserve, advance, time, flush } = await fixture(t); let requestId = 0;
  for (const phase of ['boarding', 'waiting', 'running', 'exiting']) {
    await advance(time() + 1.1);
    const peer = connect(app, 'Peer-' + phase), welcome = await peer.next(m => m.type === 'welcome'), rider = room.players.get(welcome.id);
    const own = await reserve(a, p, 'pirate'), other = await reserve(peer, rider, 'pirate');
    if (phase !== 'boarding') { await advance(own.action.endAt); await a.next(m => m.type === 'ride' && m.phase === 'waiting'); }
    if (['running', 'exiting'].includes(phase)) { await advance(own.session.startAt); await a.next(m => m.type === 'ride' && m.phase === 'running'); }
    if (phase === 'exiting') { a.send({ type: 'ride', action: 'leave' }); await a.next(m => m.type === 'ride' && m.phase === 'exiting'); }
    const oldAction = p.action, previousCompleted = a.events.filter(m => m.type === 'ride' && m.completed).length;
    a.send({ type: 'teleport', destination: 'home:home', requestId: ++requestId }); const arrived = await a.next(m => m.type === 'teleport' && m.requestId === requestId);
    assert.deepEqual({ x: p.x, y: p.y, z: p.z }, arrived.position); assert.equal(p.rideState, null); assert.equal(p.rideId, null); assert.equal(p.action, null);
    assert.equal(room.seats.pirate[own.seatIndex], null); assert.equal(room.seats.pirate[other.seatIndex], rider.id); assert.equal(room.rideSessions.pirate.runId, own.session.runId);
    if (oldAction) await advance(Math.max(time(), oldAction.endAt) + .01);
    assert.equal(a.events.filter(m => m.type === 'ride' && m.completed).length, previousCompleted);
    await peer.close();
    const deadline=Date.now()+2000;while(room.seats.pirate[other.seatIndex]!==null&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
    await flush(a); assert.equal(room.seats.pirate[other.seatIndex], null); assert.equal(room.rideSessions.pirate, null);
  }
});

test('holding a rod cannot reserve a seat or lose the fishing state, and an ordinary timed stow must finish before boarding', async t => {
  const { a, p, room, reserve, advance, flush } = await fixture(t);
  Object.assign(p, SITES.fishing);
  a.send({ type: 'fishing', action: 'cast' });
  const cast = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'fishing-cast')).action;
  await advance(cast.endAt); const heldRod = p.fishing; assert.ok(heldRod); assert.equal(p.action, null);
  // Server-side fixture relocation, not an exposed teleport or movement bypass.
  Object.assign(p, ALL_TICKET_NPCS.ferris.position);
  a.send({ type: 'ride', action: 'board', rideId: 'ferris' });
  assert.equal((await a.next(m => m.type === 'error')).code, 'FISHING_ACTIVE');
  assert.equal(p.fishing, heldRod); assert.equal(p.action, null); assert.equal(p.rideId, null); assert.equal(p.rideState, null);
  assert.equal(room.rideSessions.ferris, null); assert.ok(room.seats.ferris.every(seat => seat === null));
  a.send({ type: 'fishing', action: 'cancel' });
  const stow = (await a.next(m => m.type === 'action' && m.id === p.id && m.action?.kind === 'fishing-stow')).action;
  assert.equal(p.fishing, null, 'the bite window ends immediately, while the visible prop has a timed stow');
  for (const time of [stow.startAt + .1, stow.endAt - .001]) {
    await advance(time); a.send({ type: 'ride', action: 'board', rideId: 'ferris' });
    assert.equal((await a.next(m => m.type === 'error')).code, 'ACTION_BUSY');
    assert.equal(p.action.id, stow.id); assert.equal(room.rideSessions.ferris, null); assert.ok(room.seats.ferris.every(seat => seat === null));
  }
  await advance(stow.endAt); await flush(a);
  const boarding = await reserve(a, p, 'ferris'); assert.equal(boarding.phase, 'boarding'); assert.equal(p.fishing, null);
  await advance(boarding.action.endAt); await a.next(m => m.type === 'ride' && m.phase === 'waiting'); assert.equal(p.seated, true);
});
