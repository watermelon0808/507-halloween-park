import fs from 'node:fs';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';
const phase = process.argv.includes('--before') ? 'before' : 'after';
const output = `output/world-v1-jump-${phase}-verification.json`;
if (phase === 'before' && fs.existsSync(output)) throw new Error('Preserve the original jump reproduction');
const app = await createWorldV1Server({ port: 0, host: '127.0.0.1' }), ws = new WebSocket(`ws://127.0.0.1:${app.port}/ws`);
const messages = [], rows = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
ws.on('message', raw => messages.push(JSON.parse(raw))); ws.on('error', () => {});
const send = message => ws.send(JSON.stringify(message));
async function until(predicate) {
  const end = Date.now() + 6000;
  while (Date.now() < end) { const found = predicate(); if (found) return found; await pause(5); }
  throw new Error('Jump real-clock timeout: ' + JSON.stringify(messages.slice(-2)));
}
let seq = 0, forward = 0, lift = 0, timer, id;
const controls = () => send({ type: 'input', seq: ++seq, forward, strafe: 0, lift, yaw: 0, pitch: 0, sprint: false });
const latest = () => messages.filter(m => m.players?.some(p => p.id === id)).at(-1)?.players.find(p => p.id === id);
try {
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  send({ type: 'join', room: 'JUMP_REAL_CLOCK_QA', name: 'Real jump' });
  const welcome = await until(() => messages.find(m => m.type === 'welcome')); id = welcome.id;
  timer = setInterval(controls, 75); controls(); await pause(150);
  for (const label of ['stand', 'repeat', 'walking', 'giant']) {
    if (label === 'giant') {
      forward = 0; controls(); send({ type: 'host', action: 'night' }); await pause(80);
      const from = messages.length; send({ type: 'action', kind: 'giant' });
      const giant = await until(() => messages.slice(from).find(m => m.type === 'action' && m.action.kind === 'giant'));
      await until(() => latest()?.giantUntil > Date.now() / 1000 && Date.now() / 1000 > giant.action.endAt + .05);
    }
    forward = label === 'walking' ? 1 : 0; lift = 1; controls();
    const initial = structuredClone(latest()), from = messages.length; send({ type: 'action', kind: 'jump' });
    const event = await until(() => messages.slice(from).find(m => m.type === 'action' && m.action.kind === 'jump') || messages.slice(from).find(m => m.type === 'notice'));
    await pause(250); lift = 0; controls(); await pause(1000);
    const samples = messages.slice(from).filter(m => m.type === 'state').map(m => ({ time: m.time, ...m.players.find(p => p.id === id) })).map(p => ({ time: p.time, updatedAt: p.updatedAt, position: p.position, grounded: p.grounded, velocityY: p.velocity.y, mode: p.mode, action: p.action && { kind: p.action.kind, startAt: p.action.startAt, effectAt: p.action.effectAt, recoverAt: p.action.recoverAt, endAt: p.action.endAt } }));
    const peakY = Math.max(initial.position.y, ...samples.map(p => p.position.y)), last = samples.at(-1);
    rows.push({ label, initial: { position: initial.position, grounded: initial.grounded, updatedAt: initial.updatedAt, giantUntil: initial.giantUntil },
      accepted: event.type === 'action', event, peakHeightMetres: peakY - initial.position.y,
      passed: event.type === 'action' && peakY - initial.position.y > .9 && last.grounded && last.action === null,
      samples });
    await pause(100);
  }
} finally { clearInterval(timer); ws.close(); await app.close(); }
const sha = path => crypto.createHash('sha256').update(fs.readFileSync(path)).digest('hex');
const report = { checkedAt: new Date().toISOString(), phase, passed: rows.every(r => r.passed),
  scope: 'Real wall-clock isolated server and real loopback WebSocket. Normal spawn/ground, actual jump and giant requests, held/released input; no forced positions or action clock. Not a browser animation or external-device check.',
  serverSHA256: sha('world-v1-server.mjs'), rulesSHA256: sha('src/world-v1/game-rules.js'), rows };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed: report.passed, rows: rows.map(({ label, accepted, peakHeightMetres, passed, event }) => ({ label, accepted, peakHeightMetres, passed, notice: event.message })) }));
if (phase === 'after' && !report.passed) process.exitCode = 1;
