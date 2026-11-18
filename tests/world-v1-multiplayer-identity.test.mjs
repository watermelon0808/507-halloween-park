import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
async function visitor(port, room, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), messages = [];
  ws.on('message', bytes => messages.push(JSON.parse(bytes.toString())));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const wait = async predicate => {
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      const message = messages.find(predicate);
      if (message) return message;
      await pause(10);
    }
    throw new Error(`No expected message for ${name}: ${JSON.stringify(messages.slice(-2))}`);
  };
  const send = message => ws.send(JSON.stringify(message));
  send({ type: 'join', room, name });
  const welcome = await wait(message => message.type === 'welcome');
  return { ws, send, wait, messages, welcome };
}
const input = (seq, overrides = {}) => ({ type: 'input', seq, forward: 0, strafe: 0, lift: 0, yaw: 0, pitch: 0, sprint: false, ...overrides });
const horizontal = point => ({ x: point.x, z: point.z });

test('seven independent sockets retain one host and cannot move another player by supplying their identity', async t => {
  let time = 1.79e9;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time });
  t.after(() => app.close());
  const clients = [];
  for (let i = 0; i < 7; i++) clients.push(await visitor(app.port, 'IDENTITY_QA', 'Visitor ' + i));
  const ids = clients.map(client => client.welcome.id), host = ids[0];
  assert.equal(new Set(ids).size, 7);
  assert.ok(clients.every(client => client.welcome.hostId === host));
  assert.equal(clients.filter(client => client.welcome.id === client.welcome.hostId).length, 1);
  assert.ok(clients.every(client => client.welcome.selfId === client.welcome.id));
  assert.equal(clients.filter(client => client.welcome.isHost).length, 1);
  assert.equal(new Set(clients.map(client => client.welcome.serverInstanceId)).size, 1);
  assert.equal(new Set(clients.map(client => client.welcome.roomInstanceId)).size, 1);
  const catalog = await (await fetch(`http://127.0.0.1:${app.port}/api/world`)).json();
  assert.equal(catalog.serverInstanceId, clients[0].welcome.serverInstanceId);
  const room = app.rooms.get('IDENTITY_QA');
  const initial = new Map([...room.players].map(([id, player]) => [id, horizontal(player.position)]));
  const spoof = { id: ids[1], playerId: ids[1], actorId: ids[1], hostId: ids[1], room: 'ANOTHER_ROOM' };
  clients[0].send(input(1, { ...spoof, forward: 1 }));
  // Identical sequence numbers on other sockets are independent input streams.
  for (const client of clients.slice(1)) client.send(input(1));
  await pause(25); time += .1; app.tick();
  for (let step = 0; step < 3; step++) { time += .05; app.tick(); }
  assert.ok(room.players.get(ids[0]).position.z < initial.get(ids[0]).z - .25);
  for (const id of ids.slice(1)) assert.deepEqual(horizontal(room.players.get(id).position), initial.get(id));
  for (const id of ids) assert.equal(room.players.get(id).lastSeq, 1);
  for (const client of clients) {
    const message = await client.wait(message => message.type === 'state' && message.time === time);
    assert.equal(message.hostId, host);
    assert.equal(message.selfId, client.welcome.id);
    assert.equal(message.isHost, client.welcome.id === host);
    assert.deepEqual(message.players.map(player => player.id).sort(), ids.slice().sort());
    for (const id of ids.slice(1)) assert.deepEqual(horizontal(message.players.find(player => player.id === id).position), initial.get(id));
  }
  const previousMode = room.dayMode;
  clients[1].send({ type: 'host', action: 'night', id: host, playerId: host, actorId: host, hostId: host });
  await clients[1].wait(message => message.type === 'notice' && message.message.includes('主持人'));
  assert.equal(room.dayMode, previousMode);
  clients[0].send({ type: 'host', action: 'night' });
  await clients[0].wait(message => message.type === 'state' && message.timeMode === 'night');
  assert.equal(room.dayMode, 'night');
  const started = new Map([...room.players].map(([id, player]) => [id, horizontal(player.position)]));
  for (let i = 0; i < clients.length; i++) clients[i].send(input(2, { forward: 1, yaw: i * Math.PI * 2 / clients.length }));
  await pause(25); time += .1; app.tick();
  const directions = ids.map(id => {
    const player = room.players.get(id), before = started.get(id);
    assert.equal(player.lastSeq, 2);
    assert.ok(Math.hypot(player.position.x - before.x, player.position.z - before.z) > .1);
    return Math.atan2(player.position.x - before.x, player.position.z - before.z).toFixed(2);
  });
  assert.equal(new Set(directions).size, 7, 'Each socket retains its own simultaneous movement direction');
  for (const client of clients) client.ws.close();
});

test('disconnect transfers room ownership once, while a replacement connection receives a fresh independent identity', async t => {
  let time = 1.79e9;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time });
  t.after(() => app.close());
  const host = await visitor(app.port, 'REJOIN_QA', 'Host'), guest = await visitor(app.port, 'REJOIN_QA', 'Guest');
  const oldId = host.welcome.id;
  host.ws.close();
  await guest.wait(message => message.type === 'state' && message.hostId === guest.welcome.id && message.players.length === 1);
  const replacement = await visitor(app.port, 'REJOIN_QA', 'Host');
  assert.notEqual(replacement.welcome.id, oldId);
  assert.notEqual(replacement.welcome.id, guest.welcome.id);
  assert.equal(replacement.welcome.hostId, guest.welcome.id);
  assert.equal(replacement.welcome.isHost, false);
  assert.equal(replacement.welcome.selfId, replacement.welcome.id);
  assert.equal(replacement.welcome.roomInstanceId, guest.welcome.roomInstanceId);
  const room = app.rooms.get('REJOIN_QA'), before = horizontal(room.players.get(guest.welcome.id).position);
  replacement.send(input(1, { forward: 1, id: guest.welcome.id, playerId: guest.welcome.id }));
  await pause(25); time += .1; app.tick();
  assert.deepEqual(horizontal(room.players.get(guest.welcome.id).position), before);
  assert.equal(room.players.get(replacement.welcome.id).lastSeq, 1);
  assert.equal(room.players.has(oldId), false);
  await Promise.all([guest, replacement].map(client => new Promise(resolve => {
    client.ws.once('close', resolve); client.ws.close();
  })));
  await pause(15);
  assert.equal(app.rooms.has('REJOIN_QA'), false);
  const freshRoom = await visitor(app.port, 'REJOIN_QA', 'New Room Host');
  assert.equal(freshRoom.welcome.serverInstanceId, replacement.welcome.serverInstanceId);
  assert.notEqual(freshRoom.welcome.roomInstanceId, replacement.welcome.roomInstanceId);
  assert.equal(freshRoom.welcome.selfId, freshRoom.welcome.id);
  assert.equal(freshRoom.welcome.isHost, true);
  freshRoom.ws.close();
});
