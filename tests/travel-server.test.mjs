import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { TRAVEL_DESTINATIONS, getTravelDestination } from '../src/travel-rules.js';
import { ALL_TICKET_NPCS, RIDE_DEFS } from '../src/ride-state.js';
import { RELIC, RELIC_CLUES } from '../src/relic-rules.js';
import { isInOceanCityAir, OCEAN_SITES } from '../src/ocean-rules.js';
import { ARCADE_STALLS } from '../src/expansion-rules.js';
import { SITES } from '../src/adventure-rules.js';
import { QUESTS } from '../src/quest-rules.js';
import { ZONES, ZONE_POOLS, ZONE_NPCS, ZONE_TRAIN } from '../src/world-zone-rules.js';
import { canUseBroomAt, BROOM } from '../src/broom-rules.js';
import { REALM_DISCOVERIES } from '../src/realm-discoveries-rules.js';

function connect(app, name, room = 'TRAVEL') {
  const ws = new WebSocket(`${app.url.replace('http:', 'ws:')}/ws?room=${room}&name=${name}`), queue = [], waiters = [], events = [];
  ws.on('message', raw => {
    const message = JSON.parse(raw); events.push(message);
    const index = waiters.findIndex(waiter => waiter.predicate(message));
    if (index < 0) queue.push(message);
    else { const [waiter] = waiters.splice(index, 1); clearTimeout(waiter.timer); waiter.resolve(message); }
  });
  const next = predicate => {
    const index = queue.findIndex(predicate);
    if (index >= 0) return Promise.resolve(queue.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, timer: setTimeout(() => { waiters.splice(waiters.indexOf(waiter), 1); reject(new Error('Timed out waiting for travel response')); }, 2500) };
      waiters.push(waiter);
    });
  };
  return { ws, events, next, send: data => ws.send(JSON.stringify(data)), close: () => new Promise(resolve => { if (ws.readyState === WebSocket.CLOSED) return resolve(); ws.once('close', resolve); ws.close(); }) };
}

async function barrier(client) { client.send({ type: 'ping' }); await client.next(message => message.type === 'pong'); }
const position = player => ({ x: player.x, y: player.y, z: player.z });
const teleport = (client, destination, requestId, extra = {}) => client.send({ type: 'teleport', destination, requestId, ...extra });
const relic = (client, action, extra = {}) => client.send({ type: 'relic', action, ...extra });

test('the shared catalog preserves legacy entries and adds immutable seven-zone, pool and academy transport landings', () => {
  const count = 42 + Object.keys(ZONES).length + Object.keys(ZONE_POOLS).length + 2 + 9;
  assert.equal(TRAVEL_DESTINATIONS.length, count);
  assert.equal(new Set(TRAVEL_DESTINATIONS.map(destination => destination.key)).size, count);
  assert.deepEqual(getTravelDestination('home:home').position, { x: -2.4, y: 0, z: 78 });
  const npcPositions = new Map([
    ...Object.entries(ALL_TICKET_NPCS).map(([id, npc]) => [`${RIDE_DEFS[id].transport ? 'transport' : 'ride'}:${id}`, npc.position]),
    ...ARCADE_STALLS.map(stall => [`game:${stall.id}`, stall.position]),
    ...QUESTS.map(quest => [`quest:${quest.id}`, quest.position]),
    ...Object.entries(SITES).map(([id, site]) => [`lake:${id}`, site]),
    ['ocean:ocean-diving', OCEAN_SITES.diving], ['ocean:city-temple', { x: 530, y: -42, z: -31 }], ['ocean:city-market', { x: 494, y: -42, z: 9 }],
    ['train:academy-express', ZONE_NPCS.find(npc => npc.zoneId === 'train').position], ['quidditch:academy-field', ZONE_NPCS.find(npc => npc.zoneId === 'quidditch').position],
  ]);
  for (const destination of TRAVEL_DESTINATIONS) {
    assert.equal(destination.key, `${destination.kind}:${destination.id}`);
    const landing = getTravelDestination(destination.key);
    assert.equal(landing.mode, 'walk');
    if (destination.kind === 'zone') { const zone = ZONES[destination.id] || ZONE_POOLS[destination.id]; assert.equal(landing.yaw, Math.atan2(-(zone.origin.x - zone.spawn.x), -(zone.origin.z - zone.spawn.z)) || 0); }
    else if(destination.kind==='discovery')assert.equal(landing.yaw,REALM_DISCOVERIES[destination.id].yaw);else assert.equal(landing.yaw, 0);
    assert.ok(['x', 'y', 'z'].every(axis => Number.isFinite(landing.position[axis])));
    assert.ok(Object.isFrozen(destination) && Object.isFrozen(destination.position));
    if (destination.kind === 'zone') {
      assert.deepEqual(landing.position, (ZONES[destination.id] || ZONE_POOLS[destination.id]).spawn); assert.equal(landing.area, destination.id);
    } else if(destination.kind==='discovery'){assert.deepEqual(landing.position,REALM_DISCOVERIES[destination.id].stand);assert.equal(landing.area,destination.id==='ocean'?'city':destination.id);} else if (destination.area === 'city') {
      assert.equal(landing.position.y, -42);
      assert.ok(isInOceanCityAir(landing.position) && isInOceanCityAir({ ...landing.position, y: landing.position.y + 1.8 }));
    } else assert.ok([0, 0.29,0.385].includes(landing.position.y));
    if (npcPositions.has(destination.key)) {
      const npc = npcPositions.get(destination.key), distance = Math.hypot(landing.position.x - npc.x, landing.position.y - npc.y, landing.position.z - npc.z);
      if(destination.key==='lake:fishing')assert.deepEqual(landing.position,{x:-8.8,y:.385,z:24.8},'fishing uses the authored pier stance, clear of the guide');
      else { const expected = destination.kind === 'quidditch' ? Math.hypot(2, 1.3) : destination.kind === 'train' ? 1.1 : 1.3; assert.ok(Math.abs(distance - expected) < 1e-9, `${destination.key}: fixed arrival must clear its NPC and nearby buildings`); }
      assert.ok(distance > .7 && distance <= 3.5, `${destination.key}: arrival must clear the NPC and remain within interaction range`);
    }
    landing.position.x = Infinity;
    assert.ok(Number.isFinite(getTravelDestination(destination.key).position.x), 'callers cannot mutate the server landing table');
  }
  const field = getTravelDestination('quidditch:academy-field').position;
  assert.equal(field.x, 568); assert.ok(Math.abs(field.z - -522.7) < 1e-9);
  assert.equal(canUseBroomAt(field), true, 'the referee arrival must permit summoning a broom outside the greenhouse clearance');
  assert.equal(canUseBroomAt({ ...field, y: field.y + BROOM.takeoffHeight }), true, 'the complete broom takeoff must remain outside the building');
  const conductor = ZONE_NPCS.find(npc => npc.zoneId === 'train').position, station = getTravelDestination('train:academy-express').position;
  assert.deepEqual(conductor, { x: 3, y: 0, z: -118.3 }); assert.deepEqual(station, { x: 3, y: 0, z: -117.2 });
  assert.ok(Math.hypot(conductor.x - ZONE_TRAIN.boarding.x, conductor.z - ZONE_TRAIN.boarding.z) <= 7, 'the platform conductor remains inside the existing boarding authority radius');
  assert.ok(Math.hypot(station.x - ZONE_TRAIN.boarding.x, station.z - ZONE_TRAIN.boarding.z) <= 7, 'the fixed arrival can really board without a server fixture teleport');
  assert.equal(canUseBroomAt(station), true, 'the open platform is a physical canopy, not a ground-to-roof indoor prohibition');
  for (const key of [undefined, null, {}, '__proto__', 'ride:unknown', 'home:home/../../']) assert.equal(getTravelDestination(key), null);
});

test('fixed map travel rejects arbitrary input, exits deep water, gates stale movement and synchronizes all destinations', async t => {
  let now = Date.parse('2026-11-12T01:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'Traveler'), wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'Observer'), wb = await b.next(m => m.type === 'welcome');
  const outside = connect(app, 'OtherRoom', 'OTHER'), wo = await outside.next(m => m.type === 'welcome');
  const room = app.rooms.get('TRAVEL'), p = room.players.get(wa.id);
  assert.equal(wa.players.find(player => player.id === wa.id).travelEpoch, 0);
  teleport(a, 'home:home', 0); assert.equal((await a.next(m => m.type === 'error' && m.requestId === 0)).code, 'BAD_TELEPORT_REQUEST');
  teleport(a, { x: 0, y: 0, z: 0 }, 1); assert.equal((await a.next(m => m.type === 'error' && m.requestId === 1)).code, 'BAD_DESTINATION');
  teleport(a, 'home:home', 2, { position: { x: 600, y: 20, z: 0 } }); assert.equal((await a.next(m => m.type === 'error' && m.requestId === 2)).code, 'BAD_DESTINATION');
  teleport(a, 'home:home', 3, { room: 'OTHER' }); assert.equal((await a.next(m => m.type === 'error' && m.requestId === 3)).code, 'BAD_DESTINATION');
  Object.assign(p, { x: 650, y: -55, z: -100, mode: 'dive', giantUntil: now / 1000 + 10, giantReadyAt: now / 1000 + 25, fishing: { escapeAt: now / 1000 + 99 } });
  room.events.photo = { id: 'photo', startAt: now / 1000, captureAt: now / 1000 + 6, participants: [wa.id, wb.id] };
  const giantReadyAt = p.giantReadyAt;
  teleport(a, 'home:home', 4);
  const home = await a.next(m => m.type === 'teleport' && m.requestId === 4);
  assert.deepEqual(home.position, getTravelDestination('home:home').position); assert.equal(home.mode, 'walk'); assert.equal(home.yaw, 0); assert.equal(home.travelEpoch, 1);
  assert.equal(p.giantUntil, 0); assert.equal(p.giantReadyAt, giantReadyAt); assert.equal(p.flightType, null); assert.equal(p.fishing, null);
  assert.deepEqual(room.events.photo.participants, [wb.id]);
  const observed = await b.next(m => m.type === 'state' && m.players.some(player => player.id === wa.id && player.travelEpoch === 1));
  assert.deepEqual(position(observed.players.find(player => player.id === wa.id)), home.position);
  assert.equal('lastTeleportAt' in observed.players.find(player => player.id === wa.id), false);
  assert.equal('lastTeleportRequestId' in observed.players.find(player => player.id === wa.id), false);
  const stale = { type: 'move', x: 650, y: -55, z: -100, yaw: 1, mode: 'dive', moving: true };
  a.send(stale); a.send({ ...stale, travelEpoch: 0 });
  a.send({ type: 'move', x: -2, y: 0, z: 78, yaw: 1, mode: 'walk' });
  await barrier(a); assert.deepEqual(position(p), home.position); assert.equal(p.yaw, 0);
  now += 50;
  a.send({ type: 'move', x: -2.15, y: 0, z: 78, yaw: 0, mode: 'walk', travelEpoch: 1 });
  await barrier(a); assert.equal(p.x, -2.15);
  now += 949; teleport(a, 'explore:city-square', 5);
  assert.equal((await a.next(m => m.type === 'error' && m.requestId === 5)).code, 'TELEPORT_COOLDOWN'); assert.equal(p.travelEpoch, 1);
  now += 1; teleport(a, 'explore:city-square', 6);
  assert.equal((await a.next(m => m.type === 'teleport' && m.requestId === 6)).travelEpoch, 2);
  teleport(a, 'home:home', 6); assert.equal((await a.next(m => m.type === 'error' && m.requestId === 6)).code, 'BAD_TELEPORT_REQUEST');
  let requestId = 6;
  for (const destination of TRAVEL_DESTINATIONS) {
    now += 1000; teleport(a, destination.key, ++requestId);
    const ack = await a.next(m => m.type === 'teleport' && m.requestId === requestId);
    assert.deepEqual(ack.position, destination.position); assert.equal(ack.destination, destination.key); assert.equal(ack.name, destination.name);
    await b.next(m => m.type === 'state' && m.players.some(player => player.id === wa.id && player.travelEpoch === ack.travelEpoch));
  }
  await barrier(outside);
  assert.equal(app.rooms.size, 2); assert.equal(app.rooms.get('OTHER').players.size, 1);
  assert.ok(outside.events.filter(m => m.type === 'state').every(m => m.players.every(player => player.id === wo.id)));
  assert.equal(b.events.some(m => m.type === 'teleport'), false); assert.equal(a.events.some(m => m.completed === true), false);
  await Promise.all([a.close(), b.close(), outside.close()]);
});

test('travel releases only the travelers seat and stows authorized broom flight', async t => {
  let now = Date.parse('2026-11-12T01:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'A', 'TRAVEL-RIDE'), wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'B', 'TRAVEL-RIDE'), wb = await b.next(m => m.type === 'welcome');
  const room = app.rooms.get('TRAVEL-RIDE'), pa = room.players.get(wa.id), pb = room.players.get(wb.id);
  for (const p of [pa, pb]) Object.assign(p, ALL_TICKET_NPCS.ferris.position);
  for (const client of [a, b]) {
    client.send({ type: 'ride', action: 'board', rideId: 'ferris' });
    const reservation = await client.next(m => m.type === 'ride' && m.phase === 'boarding');
    now = (reservation.action.endAt + .001) * 1000; await barrier(client);
    await client.next(m => m.type === 'ride' && m.seated);
  }
  const session = room.rideSessions.ferris, seatA = pa.seatIndex, seatB = pb.seatIndex;
  now += 5000; teleport(a, 'home:home', 1); await a.next(m => m.type === 'teleport');
  assert.equal(room.seats.ferris[seatA], null); assert.equal(room.seats.ferris[seatB], wb.id);
  assert.equal(room.rideSessions.ferris, session); assert.equal(pb.seated, true); assert.equal(pa.seated, false); assert.equal(pa.rideId, null);
  assert.equal(b.events.some(m => m.type === 'ride' && !m.seated && m.position), false);
  a.send({ type: 'mode', mode: 'fly', flightType: 'broom' }); const mount = (await a.next(m => m.type === 'action' && m.action?.kind === 'broom-takeoff')).action; now = mount.endAt * 1000; await barrier(a); await a.next(m => m.type === 'mode' && m.mode === 'fly');
  now += 1000; teleport(a, 'ocean:ocean-diving', 2);
  const landed = await a.next(m => m.type === 'teleport' && m.requestId === 2);
  assert.equal(landed.position.y, 0.29); assert.equal(pa.mode, 'walk'); assert.equal(pa.flightType, null); assert.equal(landed.travelEpoch, 2);
  await Promise.all([a.close(), b.close()]);
});

test('leaving an active relic by map travel preserves teammates progress and excludes old instance movement', async t => {
  let now = Date.parse('2026-11-12T01:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'Leader', 'TRAVEL-RELIC'), wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'Teammate', 'TRAVEL-RELIC'), wb = await b.next(m => m.type === 'welcome');
  const spectator = connect(app, 'Spectator', 'TRAVEL-RELIC'); await spectator.next(m => m.type === 'welcome');
  const room = app.rooms.get('TRAVEL-RELIC'), pa = room.players.get(wa.id), pb = room.players.get(wb.id);
  for (const p of [pa, pb]) Object.assign(p, RELIC.entrance);
  relic(a, 'create'); const lobby = await a.next(m => m.type === 'state' && m.relic?.status === 'lobby');
  const partyId = lobby.relic.id; relic(b, 'join', { partyId }); await b.next(m => m.type === 'state' && m.relic?.members.length === 2);
  relic(a, 'start'); await a.next(m => m.type === 'state' && m.relic?.status === 'active');
  const party = room.relicParties.get(partyId), oldWarp = party.members.get(wa.id).warp;
  Object.assign(pa, RELIC_CLUES[0].position); relic(a, 'interact', { target: RELIC_CLUES[0].id });
  const touching = (await a.next(m => m.type === 'action' && m.action?.kind === 'contact')).action;
  now = touching.endAt * 1000; await barrier(a);
  await a.next(m => m.type === 'state' && m.relic?.collected.length === 1); party.guard.hp -= 30;
  teleport(a, 'home:home', 1); await a.next(m => m.type === 'teleport' && m.travelEpoch === 1);
  assert.equal(party.leaderId, wb.id); assert.equal(party.status, 'active'); assert.equal(party.collected.size, 1); assert.equal(party.guard.maxHp - party.guard.hp, 30);
  assert.deepEqual([...party.members.keys()], [wb.id]); assert.equal(pa.relicPartyId, null);
  const teammate = await b.next(m => m.type === 'state' && m.relic?.leaderId === wb.id && m.relic.members.length === 1);
  assert.deepEqual(teammate.players.map(p => p.id), [wb.id]);
  await spectator.next(m => m.type === 'state' && m.players.some(p => p.id === wa.id && p.travelEpoch === 1));
  const stale = { type: 'move', x: 530, y: -94, z: -27, yaw: 0, mode: 'dive', relicId: partyId, relicWarp: oldWarp };
  a.send(stale); a.send({ ...stale, travelEpoch: 1 }); await barrier(a);
  assert.deepEqual(position(pa), getTravelDestination('home:home').position);
  now += 1000; teleport(a, 'ocean:city-temple', 2); await a.next(m => m.type === 'teleport' && m.travelEpoch === 2);
  relic(a, 'join', { partyId }); const rejoined = await a.next(m => m.type === 'state' && m.relic?.self.warp > oldWarp);
  const checkpoint = position(pa);
  a.send({ ...stale, travelEpoch: 1, relicWarp: rejoined.relic.self.warp }); await barrier(a); assert.deepEqual(position(pa), checkpoint);
  teleport(b, 'home:home', 1); await b.next(m => m.type === 'teleport'); assert.equal(party.members.size, 1);
  now += 1000; teleport(a, 'home:home', 3); await a.next(m => m.type === 'teleport'); assert.equal(room.relicParties.size, 0);
  await Promise.all([a.close(), b.close(), spectator.close()]);
});
