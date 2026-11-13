import fs from 'node:fs';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import WebSocket from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';

const phase = process.argv.includes('--before') ? 'before' : 'after';
const output = `output/world-v1-authoritative-clock-${phase}-verification.json`;
if (phase === 'before' && fs.existsSync(output)) throw new Error('Preserve the recorded pre-fix baseline; it must not be overwritten');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const app = await createWorldV1Server({ port: 0, host: '127.0.0.1' });
const ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`), messages = [], rows = [];
ws.on('message', raw => messages.push(JSON.parse(raw)));
ws.on('error', () => {});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate) {
  const end = Date.now() + 5000;
  while (Date.now() < end) { const result = predicate(); if (result) return result; await pause(5); }
  throw new Error('Real-clock fixture timed out');
}
let controls = null, seq = 0, inputTimer, stallTimer;
const sendInput = () => { if (controls) ws.send(JSON.stringify({ type: 'input', seq: ++seq, forward: 1, strafe: 0, lift: 0, yaw: 0, pitch: 0, ...controls })); };
const stats = values => {
  const ordered = [...values].sort((a, b) => a - b);
  return { min: ordered[0], median: ordered[Math.floor(ordered.length / 2)], mean: values.reduce((a, b) => a + b, 0) / values.length, p95: ordered[Math.min(ordered.length - 1, Math.floor(ordered.length * .95))], max: ordered.at(-1) };
};
try {
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ws.send(JSON.stringify({ type: 'join', room: 'REAL_CLOCK_QA', name: 'Clock fixture' }));
  const welcome = await until(() => messages.find(m => m.type === 'welcome'));
  inputTimer = setInterval(sendInput, 75);
  for (const jitter of [false, true]) for (const sprint of [false, true]) {
    // The ordinary run uses the real unmodified setInterval. The separate
    // bounded 18ms stall fixture deliberately makes a late timer observable.
    if (jitter) stallTimer = setInterval(() => { const end = performance.now() + 18; while (performance.now() < end) {} }, 42);
    const p = app.rooms.get('REAL_CLOCK_QA').players.get(welcome.id);
    Object.assign(p, { position: { x: 0, y: 40, z: -80 }, mode: 'fly', action: null, ride: null, giantUntil: 0, velocity: { x: 0, y: 0, z: 0 }, updatedAt: Date.now() / 1000 });
    controls = { sprint }; sendInput(); await pause(250);
    const start = Date.now() / 1000; await pause(1500); const end = Date.now() / 1000;
    controls = { sprint: false, forward: 0 }; sendInput(); clearInterval(stallTimer);
    const states = messages.filter(m => m.type === 'state' && m.time >= start && m.time <= end).map(m => ({ time: m.time, player: m.players.find(q => q.id === welcome.id) }));
    if (states.length < 10) throw new Error('Insufficient real-clock samples');
    const first = states[0], last = states.at(-1), elapsed = last.player.updatedAt - first.player.updatedAt;
    const nominal = sprint ? 20 : 13, observed = (first.player.position.z - last.player.position.z) / elapsed;
    rows.push({ fixture: jitter ? 'bounded-event-loop-jitter' : 'unmodified-real-clock', sprint, nominalMetresPerSecond: nominal, observedMetresPerSecond: observed,
      nominalRatio: observed / nominal, elapsedSeconds: elapsed, samples: states.length,
      stateIntervalMilliseconds: stats(states.slice(1).map((m, i) => (m.time - states[i].time) * 1000)),
      first: { time: first.time, updatedAt: first.player.updatedAt, position: first.player.position }, last: { time: last.time, updatedAt: last.player.updatedAt, position: last.player.position },
      speedWithinHalfPercent: Math.abs(observed / nominal - 1) < .005 });
    await pause(100);
  }
} finally {
  clearInterval(inputTimer); clearInterval(stallTimer);
  ws.close(); await app.close();
}
const report = { checkedAt: new Date().toISOString(), phase,
  scope: 'One real loopback WebSocket and an isolated server using its default real wall clock/setInterval. Mode/clear-space positions are authoritative fixtures; no browser FPS or external-device claim. Jitter fixture deliberately stalls only this isolated Node process for 18ms per 42ms, not the live server.',
  serverSHA256: sha(fs.readFileSync('world-v1-server.mjs')), rulesSHA256: sha(fs.readFileSync('src/world-v1/game-rules.js')), rows,
  allSpeedsWithinHalfPercent: rows.every(row => row.speedWithinHalfPercent) };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (phase === 'after' && !report.allSpeedsWithinHalfPercent) process.exitCode = 1;
