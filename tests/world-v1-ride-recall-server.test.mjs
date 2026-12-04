import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';
import { WORLD_LIMITS, WORLD_SPAWN, getWorldSurface, resolveWorldStep, getRideSeatPose, worldDistance } from '../src/world-v1/game-rules.js';
import { getWaterFootprint } from '../src/world-v1/terrain-rules.js';
import { getWorldEnvironment } from '../src/world-v1/environment.js';
import { rideDisplayPose } from '../src/world-v1/ride-display.js';
import { getRideClipElapsed } from '../src/world-v1/ride-playback.js';

async function connect(port, room, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), messages = [];
  ws.on('message', data => messages.push(JSON.parse(data)));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const wait = async predicate => {
    const until = Date.now() + 5000;
    while (Date.now() < until) { const message = messages.find(predicate); if (message) return message; await new Promise(resolve => setTimeout(resolve, 5)); }
    throw new Error('WebSocket wait timed out: ' + JSON.stringify(messages.slice(-2)));
  };
  const send = message => ws.send(JSON.stringify(message));
  send({ type: 'join', room, name });
  const welcome = await wait(message => message.type === 'welcome');
  let sequence = 0;
  return { ws, messages, wait, send, welcome, async controls(change = {}) {
    const seq = ++sequence;
    send({ type: 'input', seq, forward: 0, strafe: 0, lift: 0, yaw: 0, pitch: 0, sprint: false, ...change });
    send({ type: 'ping', echo: seq });
    await wait(message => message.type === 'pong' && message.echo === seq); // Ordered after the input on this real socket.
    return seq;
  } };
}
const baseEnvironment = catalog => ({ colliders: catalog.worldColliders, walkSurfaces: catalog.walkSurfaces, dayColliders: catalog.dayColliders, nightColliders: catalog.nightColliders, rides: catalog.rideDefs });

test('real sockets accelerate flight, surface swim, dive and giant walking through the shared authority rules', async t => {
  let time = 1.79e9;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time }); t.after(() => app.close());
  const catalog = await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r => r.json()), client = await connect(app.port, 'speed-boost', 'Runner');
  const room = app.rooms.get('speed-boost'), self = () => room.players.get(client.welcome.id), env = getWorldEnvironment(baseEnvironment(catalog), 'night');
  client.send({ type: 'host', action: 'night' }); await client.wait(m => m.type === 'state' && m.timeMode === 'night');
  client.send({ type: 'action', kind: 'broom' }); const broom = await client.wait(m => m.type === 'action' && m.action.kind === 'broom-takeoff');
  time = broom.action.endAt + .01; app.tick(); assert.equal(self().mode, 'fly');
  const measurements = [];
  async function measure(label, mode, start, sprint, lift = 0, giant = false) {
    const p = self(); p.position = { ...start }; p.mode = mode; p.action = null; p.ride = null; p.velocity = { x: 0, y: 0, z: 0 }; p.giantUntil = giant ? time + 10 : 0; p.updatedAt = time;
    const seq = await client.controls({ forward: 1, lift, sprint, speed: 999999, position: { x: 999, y: 999, z: 999 }, role: 'host' });
    for (let i = 0; i < 5; i++) { time += .05; app.tick(); }
    await client.wait(m => m.type === 'state' && m.time === time);
    const result = self(); assert.equal(result.lastSeq, seq); assert.equal(result.mode, mode);
    const horizontal = Math.hypot(result.position.x - start.x, result.position.z - start.z) / .25, vertical = (result.position.y - start.y) / .25;
    measurements.push({ label, sprint, horizontal, vertical }); return { horizontal, vertical };
  }
  const flyStart = { x: 0, y: self().position.y, z: -100 };
  for (const sprint of [false, true]) { const actual = await measure('fly', 'fly', flyStart, sprint, 1); assert(Math.abs(actual.horizontal - (sprint ? WORLD_LIMITS.flySprintSpeed : WORLD_LIMITS.flySpeed)) < .0001); assert(Math.abs(actual.vertical - (sprint ? WORLD_LIMITS.flySprintLiftSpeed : WORLD_LIMITS.flyLiftSpeed)) < .0001); }
  const water = getWaterFootprint(50, -345); assert(water?.depth > 3);
  self().position = { x: 50, y: water.surface - 1.25, z: -345 }; self().mode = 'swim'; self().action = null;
  client.send({ type: 'action', kind: 'dive' }); const diving = await client.wait(m => m.type === 'action' && m.action.kind === 'dive');
  time = diving.action.endAt + .01; app.tick(); assert.equal(self().mode, 'dive');
  for (const mode of ['swim', 'dive']) for (const sprint of [false, true]) {
    const point = { x: 50, y: mode === 'swim' ? water.surface - 1.25 : -5, z: -345 }, actual = await measure(mode, mode, point, sprint, mode === 'dive' ? -1 : 0);
    assert(Math.abs(actual.horizontal - (sprint ? WORLD_LIMITS.swimSprintSpeed : WORLD_LIMITS.swimSpeed)) < .0001); if (mode === 'dive') assert(Math.abs(actual.vertical + (sprint ? WORLD_LIMITS.swimSprintLiftSpeed : WORLD_LIMITS.swimLiftSpeed)) < .0001);
  }
  const ground = { ...WORLD_SPAWN, y: getWorldSurface(WORLD_SPAWN, env).height };
  Object.assign(self(), { position: { ...ground }, mode: 'walk', action: null, giantUntil: 0, grounded: true });
  client.send({ type: 'action', kind: 'giant' }); const giant = await client.wait(m => m.type === 'action' && m.action.kind === 'giant');
  time = giant.action.endAt + .01; app.tick(); assert(self().giantUntil > time);
  for (const sprint of [false, true]) { const actual = await measure('giant', 'walk', ground, sprint, 0, true); assert(Math.abs(actual.horizontal - (sprint ? WORLD_LIMITS.sprintSpeed : WORLD_LIMITS.walkSpeed)) < .0001); }
  t.diagnostic(JSON.stringify({ realWebSocketSpeedMeasurementsMetresPerSecond: measurements, injectedFixturePositions: true, realTakeoffDiveGiantActions: true }));
  client.ws.close();
});

test('quick return on all four moving rides is delayed, owner-only and leaves other passengers and shared cycles running', async t => {
  let time = 1.79e9;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time }); t.after(() => app.close());
  const catalog = await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r => r.json()), base = baseEnvironment(catalog);
  for (const [id, def] of Object.entries(catalog.rideDefs)) {
    const roomName = 'recall-' + id, a = await connect(app.port, roomName, 'Leaving'), b = await connect(app.port, roomName, 'Continuing'), room = app.rooms.get(roomName);
    // The legacy full-world Ferris has one boardable seat. Exercise the
    // unaffected passenger on a separate ride when the first ride is full.
    const otherId = def.boarding.boardableSeatIndices.length > 1 ? id : 'carousel', otherDef = catalog.rideDefs[otherId];
    for (const [client, rideId, rideDef] of [[a, id, def], [b, otherId, otherDef]]) {
      const player = room.players.get(client.welcome.id); player.position = { ...rideDef.boarding.entrance };
      client.send({ type: 'interact', npcId: 'ride:' + rideId, choice: 'ride-board' });
      await client.wait(m => m.type === 'action' && m.playerId === client.welcome.id && m.action.kind === 'ride-board');
    }
    const commonStart = room.rides[id].startAt, otherStart = room.rides[otherId].startAt; time = Math.max(commonStart, otherStart) + Math.min(def.duration, otherDef.duration) * .35; app.tick(); time += .05; app.tick();
    const aBefore = structuredClone(room.players.get(a.welcome.id)), bBefore = structuredClone(room.players.get(b.welcome.id));
    assert.equal(aBefore.ride.phase, 'running'); assert.equal(bBefore.ride.phase, 'running');
    a.send({ type: 'interact', npcId: 'ride:__proto__', choice: 'ride-leave', role: 'ride-ticket', playerId: b.welcome.id });
    await a.wait(m => m.type === 'notice' && m.message.includes('自己正在乘坐'));
    assert.notEqual(room.players.get(a.welcome.id).action?.kind, 'ride-recall');
    a.send({ type: 'interact', npcId: 'ride:' + id, choice: 'ride-leave', playerId: b.welcome.id, target: { x: 999, y: 999, z: 999 }, recoverAt: time, role: 'host' });
    const recall = (await a.wait(m => m.type === 'action' && m.playerId === a.welcome.id && m.action.kind === 'ride-recall')).action;
    assert.equal(recall.actorId, a.welcome.id); assert.equal(recall.rideId, id); assert.equal(recall.startAt, time);
    assert(Math.abs(recall.effectAt - time - .35) < .000001); assert(Math.abs(recall.recoverAt - time - .7) < .000001); assert(Math.abs(recall.endAt - time - 1.1) < .000001);
    const env = getWorldEnvironment(base, 'day'); assert.equal(resolveWorldStep(recall.target, recall.target, env).blocked, false); assert.equal(getWorldSurface(recall.target, env).height, recall.target.y);
    assert(Math.min(worldDistance(recall.target, def.boarding.exit), worldDistance(recall.target, def.boarding.entrance)) < 2.3);
    a.send({ type: 'interact', npcId: 'ride:' + id, choice: 'ride-leave' }); await a.wait(m => m.type === 'notice' && m.message.includes('正在安全返回'));
    a.send({ type: 'cancel' }); a.send({ type: 'travel', destination: 'sky' }); await a.controls(); assert.equal(room.players.get(a.welcome.id).action.id, recall.id);
    time = recall.recoverAt - .01; app.tick();
    const attached = room.players.get(a.welcome.id); assert(attached.ride); assert(worldDistance(attached.position, getRideSeatPose(def, attached.ride.seatIndex, time - commonStart).position) < .0001);
    time = recall.recoverAt + .01; app.tick();
    const left = room.players.get(a.welcome.id), continuing = room.players.get(b.welcome.id);
    assert.equal(left.ride, null); assert.deepEqual(left.position, recall.target); assert.deepEqual(left.velocity, { x: 0, y: 0, z: 0 }); assert.equal(left.mode, 'walk'); assert.equal(left.travelEpoch, 1);
    assert.equal(room.rides[id].phase, 'running'); assert.equal(room.rides[id].startAt, commonStart); assert.equal(room.rides[id].seats[aBefore.ride.seatIndex], undefined);
    assert.equal(continuing.ride.id, otherId); assert.equal(continuing.ride.seatIndex, bBefore.ride.seatIndex); assert.equal(room.rides[otherId].seats[bBefore.ride.seatIndex], b.welcome.id); assert.equal(room.rides[otherId].startAt, otherStart); assert(worldDistance(continuing.position, bBefore.position) > .001);
    a.send({ type: 'interact', npcId: 'ride:' + id, choice: 'ride-leave', playerId: b.welcome.id }); await a.controls(); assert.equal(room.players.get(b.welcome.id).ride.id, otherId);
    time = recall.endAt + .01; app.tick(); assert.equal(room.players.get(a.welcome.id).action, null);
    time = Math.max(commonStart + def.duration, otherStart + otherDef.duration) + .01; app.tick(); assert.equal(room.players.get(b.welcome.id).ride.phase, 'exiting');
    t.diagnostic(id + ': requester returned after 0.7s under fade; other ' + otherId + ' passenger kept original run/normal exit');
    a.ws.close(); b.ws.close(); time += 1;
  }
});

test('main park acknowledges the first arrival before announcing a scheduled parade',async t=>{
  const time=Date.parse('2026-11-24T22:15:05+08:00')/1000;
  const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main',now:()=>time});
  t.after(()=>app.close());
  const guest=await connect(app.port,'parade-first-entry','visitor');
  try{
    assert.equal(guest.messages[0].type,'welcome');
    assert.equal(guest.welcome.parade?.source,'scheduled');
    const notice=await guest.wait(m=>m.type==='notice'&&m.message.includes('百鬼巡游'));
    assert.ok(guest.messages.indexOf(notice)>guest.messages.indexOf(guest.welcome));
  }finally{guest.ws.close();}
});

test('main park allows immediate ticketing once transfer has landed',async t=>{
  let time=1.79e9;
  const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main',now:()=>time});
  t.after(()=>app.close());
  const room='pirate-transfer-tickets',guest=await connect(app.port,room,'visitor');
  try{
    guest.send({type:'travel',destination:'ride:pirate'});
    const travel=await guest.wait(m=>m.type==='action'&&m.action.kind==='zone-transit');
    time=travel.action.recoverAt+.01;
    app.tick();
    const p=app.rooms.get(room).players.get(guest.welcome.id);
    assert.equal(p.action?.applied,true);
    assert.ok(p.grounded&&p.action.endAt>time);
    guest.send({type:'interact',npcId:'ride:pirate',choice:'ride-board'});
    const boarding=await guest.wait(m=>m.type==='action'&&m.action.kind==='ride-board');
    assert.equal(boarding.playerId,guest.welcome.id);
  }finally{guest.ws.close();}
});

test('main park seats early arrivals promptly and starts each moving ride after the shared sales window', async t => {
  let time = 1.79e9;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', parkScope: 'main', now: () => time }); t.after(() => app.close());
  const {rideDefs} = await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r => r.json());
  // The enlarged wheel has a longer physically walked path to its cabin.
  const seatingBudget = {ferris:9,carousel:8,pirate:6,coaster:11,drop:6}, measurements = {};
  for(const [id,def] of Object.entries(rideDefs)){
    const roomName = 'quick-station-' + id, guest = await connect(app.port, roomName, id);
    const room = app.rooms.get(roomName), player = () => room.players.get(guest.welcome.id);
    const entrance = def.boarding.entrance, clipStart = def.animation?.glTFStart??def.animation?.start??0;
    const beforePurchase = rideDisplayPose(def,null,time);
    assert.notEqual(beforePurchase.clipTime,rideDisplayPose(def,null,time+.42).clipTime);
    player().position = {...entrance};
    const acceptedAt = time;
    guest.send({type:'interact',npcId:'ride:'+id,choice:'ride-board'});
    await guest.wait(m=>m.type==='action'&&m.action.kind==='ride-board');
    const {boardAt,sitAt,readyAt,startAt,seatIndex,path,walkSpeed} = player().ride;
    assert.ok(boardAt>=acceptedAt+.119 && sitAt>=room.rides[id].emptyRunEndAt+.79);
    assert.ok(readyAt-acceptedAt<seatingBudget[id],id);
    assert.equal(startAt,acceptedAt+120);
    measurements[id] = Math.round((readyAt-acceptedAt)*100)/100;
    assert.ok(walkSpeed< WORLD_LIMITS.sprintSpeed);
    assert.deepEqual(path.slice(1),def.boarding.paths?.[seatIndex]??def.boarding.path);
    assert.ok(Math.abs(rideDisplayPose(def,room.rides[id],acceptedAt).clipTime-beforePurchase.clipTime)<1e-5,id+' purchase pose');
    time = boardAt+.15; app.tick();
    assert.ok(worldDistance(entrance,player().position)>.4,id+' already walking');
    time = sitAt; app.tick();
    assert.ok(worldDistance(path.at(-1),player().position)<.001);
    time = readyAt+.01; app.tick();
    assert.equal(player().ride.phase,'seated');
    assert.ok(worldDistance(getRideSeatPose(def,seatIndex,0).position,player().position)<.001);
    time = startAt+.04; app.tick();
    assert.equal(room.rides[id].phase,'running');
    assert.equal(rideDisplayPose(def,room.rides[id],time).gateOpen,0);
    const offset=room.rides[id].stationOffset??0,raw=getRideClipElapsed(def,time-startAt);
    // The carousel docks after a full turn. Ferris keeps the cabin that
    // physically arrived at its door, even when that is another index.
    const clip=id==='ferris'&&offset?(raw+offset)%def.animation.end:raw;
    assert.ok(Math.abs(rideDisplayPose(def,room.rides[id],time).clipTime-clipStart-clip)<1e-5);
    const state = await guest.wait(m=>m.type==='state'&&m.time===time);
    assert.equal(state.parkBalance,100-({ferris:5,carousel:3,pirate:6,coaster:8,drop:6}[id]));
    guest.ws.close(); time += 1;
  }
  t.diagnostic(JSON.stringify({secondsFromTicketToSeatAtEntrance:measurements}));
});

test('main park next-trip queue is owner-cancellable and collects the ticket only when seated capacity opens', async t => {
  let time = 1.79e9;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', parkScope: 'main', now: () => time }); t.after(() => app.close());
  const {rideDefs:{ferris:def}} = await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r => r.json());
  const roomName = 'ferris-next-trip', first = await connect(app.port,roomName,'First'), second = await connect(app.port,roomName,'Second');
  const room = app.rooms.get(roomName), self = g => room.players.get(g.welcome.id), start = {type:'interact',npcId:'ride:ferris',choice:'ride-board'};
  self(first).position = {...def.boarding.entrance};
  first.send(start);
  await first.wait(m=>m.type==='action'&&m.action.kind==='ride-board');
  time = self(first).ride.startAt+.05; app.tick();
  self(second).position = {...def.boarding.entrance};
  second.send(start); second.send(start);
  await second.controls();
  assert.deepEqual(room.rides.ferris.queue,[second.welcome.id]);
  assert.equal(self(second).ride,null);
  time += .05; app.tick();
  assert.equal((await second.wait(m=>m.type==='state'&&m.time===time)).parkBalance,100);
  const cancel = {...start,choice:'ride-queue-cancel'};
  first.send(cancel); await first.controls();
  assert.deepEqual(room.rides.ferris.queue,[second.welcome.id]);
  second.send(cancel); await second.controls();
  assert.deepEqual(room.rides.ferris.queue,[]);
  second.send(start); await second.controls();
  assert.deepEqual(room.rides.ferris.queue,[second.welcome.id]);
  time = room.rides.ferris.startAt+def.duration+.02; app.tick();
  assert.equal(room.rides.ferris.phase,'exiting');
  assert.equal(self(second).ride,null);
  time = self(first).ride.exitEndAt+.05; app.tick();
  assert.ok(self(second).ride, 'next visitor starts boarding on safe exit completion');
  assert.deepEqual(room.rides.ferris.queue,[]);
  assert.equal((await second.wait(m=>m.type==='state'&&m.time===time)).parkBalance,95);
  time += .05; app.tick();
  assert.equal((await second.wait(m=>m.type==='state'&&m.time===time)).parkBalance,95);
  first.ws.close(); second.ws.close();
});

test('quick return also finishes safely during boarding, normal exit and the exact ride-end boundary', async t => {
  let time = 1.79e9;
  const app = await createWorldV1Server({ port: 0, host: '127.0.0.1', now: () => time }); t.after(() => app.close());
  const catalog = await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r => r.json()), def = catalog.rideDefs.carousel;
  for (const phase of ['boarding', 'exiting', 'run-end']) {
    const client = await connect(app.port, 'recall-edge-' + phase, phase), room = app.rooms.get('recall-edge-' + phase);
    room.players.get(client.welcome.id).position = { ...def.boarding.entrance };
    client.send({ type: 'interact', npcId: 'ride:carousel', choice: 'ride-board' });
    await client.wait(m => m.type === 'action' && m.action.kind === 'ride-board');
    const ride = room.players.get(client.welcome.id).ride;
    if (phase === 'boarding') { time += .15; app.tick(); }
    else if (phase === 'exiting') {
      time = ride.startAt + def.duration + .01; app.tick();
      time = room.players.get(client.welcome.id).ride.exitEndAt - .1; app.tick();
    } else { time = ride.startAt + def.duration - .1; app.tick(); }
    client.send({ type: 'interact', npcId: 'ride:carousel', choice: 'ride-leave' });
    const action = (await client.wait(m => m.type === 'action' && m.action.kind === 'ride-recall')).action;
    time = action.recoverAt - .01; app.tick();
    assert(room.players.get(client.welcome.id).ride, phase + ' prematurely detached');
    assert.equal(room.players.get(client.welcome.id).action.id, action.id);
    time = action.recoverAt + .01; app.tick();
    const arrived = room.players.get(client.welcome.id); assert.equal(arrived.ride, null); assert.deepEqual(arrived.position, action.target); assert.equal(arrived.travelEpoch, 1);
    time = action.endAt + .01; app.tick(); assert.equal(room.players.get(client.welcome.id).action, null);
    client.ws.close(); time += 1;
  }
});
