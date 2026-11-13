import fs from 'node:fs';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';
import { WORLD_LIMITS, WORLD_SPAWN, getWorldSurface } from '../src/world-v1/game-rules.js';
import { getWaterFootprint, getWaterVolume } from '../src/world-v1/terrain-rules.js';
const output = 'output/world-v1-locomotion-tuning-verification.json';
const app = await createWorldV1Server({ port: 0, host: '127.0.0.1' }), ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`);
const messages = [], rows = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
ws.on('message', raw => messages.push(JSON.parse(raw))); ws.on('error', () => {});
async function until(predicate) { const end = Date.now() + 5000; while (Date.now() < end) { const row = predicate(); if (row) return row; await pause(5); } throw new Error('Locomotion tuning socket timeout'); }
let seq = 0, held = false, lift = 0, moving = false, timer;
const controls = () => ws.send(JSON.stringify({ type: 'input', seq: ++seq, forward: Number(moving), strafe: 0, lift, yaw: 0, pitch: 0, sprint: held }));
try {
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ws.send(JSON.stringify({ type: 'join', room: 'TUNED_REAL_CLOCK_QA', name: 'Held Shift fixture' }));
  const welcome = await until(() => messages.find(m => m.type === 'welcome')), room = app.rooms.get('TUNED_REAL_CLOCK_QA');
  const catalog = await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r => r.json());
  const ground = getWorldSurface(WORLD_SPAWN, { colliders: catalog.worldColliders, walkSurfaces: catalog.walkSurfaces });
  const water = getWaterFootprint(50, -345); timer = setInterval(controls, 75);
  for (const [label, mode, start, giant, vertical] of [
    ['walk', 'walk', { ...WORLD_SPAWN, y: ground.height }, false, 0],
    ['giant', 'walk', { ...WORLD_SPAWN, y: ground.height }, true, 0],
    ['fly', 'fly', { x: 0, y: 40, z: -80 }, false, 1],
    ['swim', 'swim', { x: 50, y: water.surface - 1.25, z: -345 }, false, 0],
    ['dive', 'dive', { x: 40, y: getWaterFootprint(40, -300).surface - 2.2, z: -300 }, false, -1],
  ]) {
    if (mode === 'dive' && !getWaterVolume(start)) throw new Error('Dive fixture must lie inside the actual water volume');
    const p = room.players.get(welcome.id);
    Object.assign(p, { position: { ...start }, mode, action: null, ride: null, giantUntil: giant ? Date.now() / 1000 + 30 : 0, velocity: { x: 0, y: 0, z: 0 }, updatedAt: Date.now() / 1000 });
    moving = true; lift = Number(vertical);
    for (const stage of ['normal', 'held', 'released']) {
      held = stage === 'held'; controls(); await pause(200);
      const from = Date.now() / 1000; await pause(750); const end = Date.now() / 1000;
      const states = messages.filter(m => m.type === 'state' && m.time >= from && m.time <= end).map(m => ({ time: m.time, player: m.players.find(q => q.id === welcome.id) }));
      if (states.length < 8) throw new Error('Not enough actual clock samples');
      const first = states[0], last = states.at(-1), elapsed = last.player.updatedAt - first.player.updatedAt;
      const observedHorizontal = Math.hypot(last.player.position.x - first.player.position.x, last.player.position.z - first.player.position.z) / elapsed;
      const observedVertical = (last.player.position.y - first.player.position.y) / elapsed;
      const expectedHorizontal = mode === 'fly' ? held ? WORLD_LIMITS.flySprintSpeed : WORLD_LIMITS.flySpeed : mode === 'walk' ? held ? WORLD_LIMITS.sprintSpeed : WORLD_LIMITS.walkSpeed : held ? WORLD_LIMITS.swimSprintSpeed : WORLD_LIMITS.swimSpeed;
      const expectedVertical = !vertical ? null : (mode === 'fly' ? held ? WORLD_LIMITS.flySprintLiftSpeed : WORLD_LIMITS.flyLiftSpeed : held ? WORLD_LIMITS.swimSprintLiftSpeed : WORLD_LIMITS.swimLiftSpeed) * vertical;
      rows.push({ label, mode, giant, stage, heldShift: held, expectedHorizontal, observedHorizontal, expectedVertical, observedVertical,
        samples: states.length, elapsedSeconds: elapsed,
        actualTickMeanMilliseconds: states.slice(1).reduce((sum, row, i) => sum + (row.time - states[i].time) * 1000, 0) / (states.length - 1),
        start: first.player.position, end: last.player.position, endMode: last.player.mode, blocked: last.player.blocked,
        passed: last.player.mode === mode && Math.abs(observedHorizontal - expectedHorizontal) < .015 && (expectedVertical === null || Math.abs(observedVertical - expectedVertical) < .015) });
    }
    moving = false; lift = 0; held = false; controls(); await pause(80);
  }
} finally { clearInterval(timer); ws.close(); await app.close(); }
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const report = { checkedAt: new Date().toISOString(), passed: rows.every(r => r.passed), limits: WORLD_LIMITS,
  scope: 'An isolated default real-clock server and real loopback WebSocket, continuously held/released controls. Each mode has explicit authority fixture positions/modes; no injected clock. Three measurement windows per mode exclude the first 200ms of a control transition. No browser FPS or external-device claim.',
  actualElapsedTimeFixRetained: true, toggleSprintAdded: false,
  fixtureRevision: 3, priorFixtureReports: ['output/world-v1-locomotion-tuning-fixture-failure.json', 'output/world-v1-locomotion-tuning-bottom-contact-fixture.json'],
  fixtureCorrection: 'The first tool fixture started below the lakebed; the second reached the ordinary bottom limit during its final continuous descent. Both diagnostic reports are retained. The final dive line starts inside measured water at x40,z-300 and heads toward deeper water, so all three full-speed windows stay clear of bottom/surface limits.',
  serverSHA256: sha(fs.readFileSync('world-v1-server.mjs')), rulesSHA256: sha(fs.readFileSync('src/world-v1/game-rules.js')),
  previousClockReportsPreserved: ['before', 'after', 'fix'].map(phase => { const path = `output/world-v1-authoritative-clock-${phase}-verification.json`; return { path, sha256: sha(fs.readFileSync(path)) }; }), rows };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed: report.passed, rows: rows.map(({ label, stage, expectedHorizontal, observedHorizontal, expectedVertical, observedVertical, passed }) => ({ label, stage, expectedHorizontal, observedHorizontal, expectedVertical, observedVertical, passed })) }));
if (!report.passed) process.exitCode = 1;
