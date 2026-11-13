import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createParkServer } from '../server.mjs';
import { RELIC, RELIC_CLUES, RELIC_RUNES, RELIC_RUNE_SEQUENCE, RELIC_PADS, RELIC_TREASURE } from '../src/relic-rules.js';

function connect(app, name, room = 'RELIC-TEST') {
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
      const waiter = { predicate, resolve, timer: setTimeout(() => { waiters.splice(waiters.indexOf(waiter), 1); reject(new Error('Timed out waiting for relic response')); }, 2500) };
      waiters.push(waiter);
    });
  };
  return { ws, events, next, send: data => ws.send(JSON.stringify(data)), close: () => new Promise(resolve => { if (ws.readyState === WebSocket.CLOSED) return resolve(); ws.once('close', resolve); ws.close(); }) };
}

async function barrier(client) { client.send({ type: 'ping' }); await client.next(message => message.type === 'pong'); }
async function finishInteraction(client, setNow) {
  const action = (await client.next(m => m.type === 'action' && m.action?.kind === 'contact')).action;
  setNow(action.endAt * 1000); await barrier(client); return action;
}
const relic = (client, action, extra = {}) => client.send({ type: 'relic', action, ...extra });

test('a short water-to-dry step applies the validated floor snap atomically without bypassing speed or gates', async t => {
  let now = Date.parse('2026-11-11T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'Shore', 'RELIC-SHORE'); const welcome = await client.next(m => m.type === 'welcome');
  const room = app.rooms.get('RELIC-SHORE'), p = room.players.get(welcome.id);
  Object.assign(p, RELIC.entrance); relic(client, 'create');
  const lobby = await client.next(m => m.type === 'state' && m.relic?.status === 'lobby');
  const party = room.relicParties.get(lobby.relic.id); relic(client, 'start');
  await client.next(m => m.type === 'state' && m.relic?.status === 'active');
  Object.assign(p, { x: 530, y: -94, z: -38.4, mode: 'dive', lastMove: now });
  const move = async (x, y, z, mode) => {
    now += 50;
    client.send({ type: 'move', x, y, z, mode, yaw: 0, moving: true, relicId: party.id, relicWarp: party.members.get(p.id).warp });
    await barrier(client);
  };
  for (const z of [-38.9, -39.4, -39.9]) {
    await move(530, -94, z, 'dive'); assert.ok(Math.abs(p.z - z) < 1e-9); assert.equal(p.mode, 'dive');
  }
  await move(530, RELIC.floor, -40.1, 'walk');
  assert.equal(p.mode, 'walk'); assert.equal(p.y, RELIC.floor); assert.equal(p.z, -40.1);
  await move(535, RELIC.floor, -40.1, 'walk');
  assert.ok(Math.abs(p.x - 530.5) < 1e-9, 'dry movement remains limited to 0.5m per 50ms');
  const beforeGate = { x: p.x, y: p.y, z: p.z };
  await move(p.x, RELIC.floor, -42, 'walk');
  assert.equal((await client.next(m => m.type === 'error')).code, 'RELIC_MOVE');
  assert.deepEqual({ x: p.x, y: p.y, z: p.z }, beforeGate);
  Object.assign(p, { x: 530, y: -94, z: -38.4, mode: 'dive', lastMove: now });
  await move(530, RELIC.floor, -40.5, 'walk');
  assert.ok(Math.abs(p.z - -38.9) < 1e-9, 'a distant shore request cannot skip the remaining water');
  assert.equal(p.y, -94); assert.equal(p.mode, 'dive');
  await client.close();
});

test('simultaneous parties isolate players, progress and daytime spells while warp epochs prevent escapes', async t => {
  let now = Date.parse('2026-11-11T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const a = connect(app, 'Alice'), wa = await a.next(m => m.type === 'welcome');
  const b = connect(app, 'Bob'), wb = await b.next(m => m.type === 'welcome');
  const c = connect(app, 'Carol'), wc = await c.next(m => m.type === 'welcome');
  const d = connect(app, 'Dan'), wd = await d.next(m => m.type === 'welcome');
  const room = app.rooms.get('RELIC-TEST'), pa = room.players.get(wa.id), pb = room.players.get(wb.id), pc = room.players.get(wc.id), pd = room.players.get(wd.id);
  relic(a, 'create'); assert.equal((await a.next(m => m.type === 'error')).code, 'RELIC_ENTRANCE');
  for (const p of [pa, pb, pc]) Object.assign(p, RELIC.entrance);
  relic(a, 'create'); const lobby = await a.next(m => m.type === 'state' && m.relic?.status === 'lobby');
  const partyId = lobby.relic.id;
  relic(b, 'join', { partyId }); await b.next(m => m.type === 'state' && m.relic?.members.length === 2);
  relic(b, 'start'); assert.equal((await b.next(m => m.type === 'error')).code, 'RELIC_LEADER_ONLY');
  relic(c, 'create'); const otherLobby = await c.next(m => m.type === 'state' && m.relic?.status === 'lobby'); const otherId = otherLobby.relic.id;
  relic(a, 'start'); const started = await a.next(m => m.type === 'state' && m.relic?.status === 'active');
  assert.equal(started.playerCount, 4); assert.deepEqual(started.players.map(p => p.id).sort(), [wa.id, wb.id].sort());
  assert.deepEqual(started.relic.self.position, RELIC.spawn); assert.equal(started.relic.self.warp, 1);
  relic(c, 'start'); await c.next(m => m.type === 'state' && m.relic?.status === 'active');
  const outside = await d.next(m => m.type === 'state' && m.players.length === 1 && m.playerCount === 4);
  assert.equal(outside.players[0].id, wd.id); assert.equal(outside.relic, null);
  Object.assign(pd, RELIC.entrance); relic(d, 'list');
  const list = await d.next(m => m.type === 'relic-list'); assert.equal(list.parties.length, 2); assert.ok(list.parties.every(p => p.status === 'active'));
  a.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } });
  const fireAction = (await a.next(m => m.type === 'action' && m.action?.kind === 'element-fire')).action;
  now = fireAction.endAt * 1000; await barrier(a);
  assert.equal((await b.next(m => m.type === 'element')).id, wa.id);
  await barrier(c); await barrier(d);
  assert.equal(c.events.some(m => m.type === 'element' && m.id === wa.id), false);
  assert.equal(d.events.some(m => m.type === 'element' && m.id === wa.id), false);
  a.send({ type: 'element', element: 'fire', direction: { x: 0, y: 0, z: -1 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'ELEMENT_COOLDOWN');
  relic(d, 'join', { partyId });
  const late = await d.next(m => m.type === 'state' && m.relic?.status === 'active');
  assert.deepEqual(late.relic.self.position, RELIC.spawn); assert.equal(late.relic.members.length, 3);
  const party = room.relicParties.get(partyId), member = party.members.get(wa.id);
  const move = { type: 'move', mode: 'walk', x: 531, y: -90, z: 6, yaw: 0, moving: true, relicId: partyId, relicWarp: member.warp };
  a.send({ ...move, relicWarp: 0 }); await barrier(a); assert.equal(pa.x, 530);
  a.send({ ...move, mode: 'fly' }); assert.equal((await a.next(m => m.type === 'error')).code, 'RELIC_MOVE');
  const corrected = await a.next(m => m.type === 'state' && m.relic?.self.warp > move.relicWarp);
  assert.equal(corrected.relic.self.mode, 'walk');
  a.send(move); await barrier(a); assert.equal(pa.x, 530);
  now += 500;
  a.send({ ...move, x: 530.5, relicWarp: member.warp }); await a.next(m => m.type === 'state' && m.time === now / 1000 && m.relic?.self.position.x === 530.5);
  Object.assign(pa, { x: 530, y: -94, z: -27, mode: 'dive' });
  a.send({ ...move, x: 600, y: -94, z: -27, mode: 'dive', relicWarp: member.warp }); assert.equal((await a.next(m => m.type === 'error')).code, 'RELIC_MOVE');
  const wetCorrection = await a.next(m => m.type === 'state' && m.relic?.self.warp === member.warp && m.relic?.self.position.y === -94);
  assert.equal(wetCorrection.relic.self.mode, 'dive');
  relic(a, 'interact', { target: 'clue-0' }); await finishInteraction(a, value => now = value); assert.equal((await a.next(m => m.type === 'error')).code, 'RELIC_TOO_FAR');
  Object.assign(pa, RELIC_CLUES[0].position); relic(a, 'interact', { target: 'clue-0' });
  await finishInteraction(a, value => now = value);
  await a.next(m => m.type === 'state' && m.relic?.collected.includes('clue-0'));
  assert.equal(room.relicParties.get(otherId).collected.size, 0);
  for (const blocked of [
    { type: 'ride', action: 'board', rideId: 'ferris' }, { type: 'event', event: 'photo' },
    { type: 'fishing', action: 'cast' }, { type: 'ability', ability: 'giant' }, { type: 'mode', mode: 'fly', flightType: 'broom' },
  ]) { a.send(blocked); assert.equal((await a.next(m => m.type === 'error')).code, 'RELIC_ACTIVE'); }
  const oldWarp = member.warp; relic(a, 'leave');
  const exit = await a.next(m => m.type === 'mode' && m.reason === 'relic-exit'); assert.deepEqual(exit.position, RELIC.exit);
  await a.next(m => m.type === 'state' && m.relic === null && m.players.some(p => p.id === wa.id));
  a.send({ ...move, relicWarp: oldWarp }); await barrier(a); assert.deepEqual({ x: pa.x, y: pa.y, z: pa.z }, RELIC.exit);
  a.send({ type: 'element', element: 'water', direction: { x: 0, y: 0, z: -1 } }); assert.equal((await a.next(m => m.type === 'error')).code, 'NIGHT_ONLY');
  relic(a, 'join', { partyId });
  const rejoined = await a.next(m => m.type === 'state' && m.relic?.id === partyId && m.relic.self.warp > oldWarp);
  assert.deepEqual(rejoined.relic.self.position, party.checkpoint);
  a.send({ ...move, relicWarp: oldWarp }); await barrier(a); assert.equal(pa.x, party.checkpoint.x);
  relic(a, 'leave'); await a.next(m => m.type === 'mode' && m.reason === 'relic-exit');
  assert.equal(party.leaderId, wb.id); assert.equal(party.collected.size, 1);
  await b.close();
  await d.next(m => m.type === 'state' && m.relic?.leaderId === wd.id && m.relic.members.length === 1);
  relic(d, 'leave'); await d.next(m => m.type === 'mode' && m.reason === 'relic-exit');
  assert.equal(room.relicParties.has(partyId), false); assert.equal(room.relicParties.has(otherId), true);
  await c.close(); await barrier(a); assert.equal(room.relicParties.size, 0);
  await Promise.all([a.close(), d.close()]);
});

test('the server can complete a solo relic run, preserve checkpoints and apply cooldown-authorized elemental guard damage', async t => {
  let now = Date.parse('2026-11-11T12:00:00+08:00');
  const app = await createParkServer({ port: 0, host: '127.0.0.1', now: () => now }); t.after(() => app.close());
  const client = connect(app, 'Solo', 'RELIC-SOLO'); const welcome = await client.next(m => m.type === 'welcome');
  const room = app.rooms.get('RELIC-SOLO'), p = room.players.get(welcome.id);
  Object.assign(p, RELIC.entrance); relic(client, 'create'); const lobby = await client.next(m => m.type === 'state' && m.relic?.status === 'lobby');
  const party = room.relicParties.get(lobby.relic.id); relic(client, 'start'); await client.next(m => m.type === 'state' && m.relic?.status === 'active');
  for (const clue of RELIC_CLUES) {
    Object.assign(p, clue.position); relic(client, 'interact', { target: clue.id }); await finishInteraction(client, value => now = value); await client.next(m => m.type === 'state' && m.relic?.collected.includes(clue.id));
  }
  assert.equal(party.phase, 1);
  for (const [index, id] of RELIC_RUNE_SEQUENCE.entries()) {
    Object.assign(p, RELIC_RUNES.find(rune => rune.id === id).position); relic(client, 'interact', { target: id });
    await finishInteraction(client, value => now = value);
    await client.next(m => m.type === 'state' && m.relic?.runeProgress === index + 1);
  }
  Object.assign(p, RELIC_PADS[0].position); now += 1000;
  await client.next(m => m.type === 'state' && m.time === now / 1000 && m.relic?.phase === 2);
  now += 2001; await client.next(m => m.type === 'state' && m.relic?.phase === 3);
  assert.equal(party.runeProgress, 3); assert.equal(party.collected.size, 3);
  now = Math.ceil(now / 4000) * 4000 + 100;
  Object.assign(p, { x: 530, y: -90, z: -67, mode: 'walk', lastMove: now - 500 });
  const oldWarp = party.members.get(p.id).warp;
  client.send({ type: 'move', mode: 'walk', x: 530, y: -90, z: -69, yaw: 0, relicId: party.id, relicWarp: oldWarp });
  const failed = await client.next(m => m.type === 'state' && m.relic?.self.warp > oldWarp);
  assert.deepEqual(failed.relic.self.position, party.checkpoint); assert.equal(failed.relic.phase, 3);
  Object.assign(p, { x: 538, y: -90, z: -84.4 }); now += 500;
  await client.next(m => m.type === 'state' && m.relic?.phase === 4);
  while (party.phase === 4) {
    const element = party.guard.weakElement, hp = party.guard.hp;
    now = Math.max(now + 1, (p.elementReadyAt[element] || 0) * 1000 + 1);
    Object.assign(p, { x: 530, y: -90, z: -93, mode: 'walk' });
    client.send({ type: 'element', element, direction: { x: 0, y: 0.65, z: -7 } });
    const action = (await client.next(m => m.type === 'action' && m.action?.kind === `element-${element}`)).action;
    now = action.endAt * 1000; await barrier(client);
    await client.next(m => m.type === 'state' && m.relic?.guard.hp < hp);
  }
  assert.equal(party.guard.hp, 0); assert.equal(party.phase, 5);
  Object.assign(p, RELIC_TREASURE.position); relic(client, 'interact', { target: RELIC_TREASURE.id });
  const opening = await finishInteraction(client, value => now = value);
  const complete = await client.next(m => m.type === 'state' && m.relic?.status === 'complete');
  assert.equal(complete.relic.completedAt, opening.effectAt); assert.equal(complete.relic.self.health > 0, true);
  relic(client, 'leave'); assert.deepEqual((await client.next(m => m.type === 'mode' && m.reason === 'relic-exit')).position, RELIC.exit);
  assert.equal(room.relicParties.size, 0); await client.close();
});
