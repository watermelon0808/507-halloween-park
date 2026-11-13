import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { publicInviteOrigin } from '../src/world-v1/invite.js';
import { getWorldSurface, resolveWorldStep, WORLD_LIMITS } from '../src/world-v1/game-rules.js';
import { getWorldEnvironment } from '../src/world-v1/environment.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wanHudBuild = process.argv.includes('--wan-hud');
const controlsBuild = process.argv.includes('--controls') || wanHudBuild;
if (!controlsBuild && WORLD_LIMITS.flySpeed !== 13) throw new Error('Historical 5a97 speed contract differs; use --controls for the current build.');
const read = relative => fs.readFileSync(path.join(root, relative));
const json = relative => JSON.parse(read(relative).toString('utf8').replace(/^\uFEFF/, ''));
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const access = json('assets/world-v1/preview/access.json'), origin = publicInviteOrigin(access.publicOrigin);
if (!origin || origin !== access.publicOrigin) throw new Error('A current public HTTPS origin is required');
const manifest = json('assets/world-v1/world.json'), localRide = json('assets/world-v1/rides/layout.json').rides.coaster;
const room = 'PUBLIC_PERF_' + Date.now().toString(36), checks = [], clients = [];
const expectedCoasterSHA256 = 'fd416684b4a4ecd74628c0676659a8d86bafc13d86236382f6167dc1dcabb237';
function check(id, passed, detail = {}) {
  checks.push({ id, passed: Boolean(passed), ...detail });
  if (!passed) throw new Error('Public deployment check failed: ' + id);
}
const get = async relative => {
  const response = await fetch(new URL(relative, origin), { signal: AbortSignal.timeout(45000), headers: { 'Accept-Encoding': 'gzip', 'Cache-Control': 'no-cache' } });
  return { response, bytes: Buffer.from(await response.arrayBuffer()) };
};
async function until(predicate, label) {
  const end = Date.now() + 25000;
  while (Date.now() < end) {
    const result = predicate(); if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error('Public WSS wait timed out: ' + label);
}
async function join(name) {
  const endpoint = new URL('/ws', origin); endpoint.protocol = 'wss:';
  const ws = new WebSocket(endpoint, { handshakeTimeout: 20000 }), messages = [], errors = [];
  ws.on('message', raw => { try { messages.push(JSON.parse(raw)); } catch (error) { errors.push(error.message); } });
  ws.on('error', error => errors.push(error.message));
  const client = { ws, messages, errors, name }; clients.push(client);
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ws.send(JSON.stringify({ type: 'join', room, name }));
  client.welcome = await until(() => messages.find(m => m.type === 'welcome'), name + ' welcome');
  return client;
}
async function close(client) {
  if (client.ws.readyState === WebSocket.CLOSED) return client.closeResult;
  client.closeResult = await new Promise(resolve => {
    const timer = setTimeout(() => { client.ws.terminate(); resolve({ graceful: false, reason: 'close timeout' }); }, 6000);
    client.ws.once('close', (code, reason) => { clearTimeout(timer); resolve({ graceful: code === 1000, code, reason: reason.toString() }); });
    client.ws.close(1000, 'Public QA complete');
  });
  return client.closeResult;
}

let failure = null, publicCatalog = null;
try {
  const resources = [
    '/public/world-v1.html', '/api/world', '/assets/world-v1/preview/access.json', access.qrUrl,
    '/assets/production/world-v1/user-photo/source-figure.glb',
    '/assets/production/world-v1/user-photo/source-sofa.glb',
    '/assets/production/world-v1/common/coaster-motion-r2/editable.blend'
  ];
  const results = await Promise.allSettled(resources.map(get));
  // Inspect every independent result before handling dependent API checks.
  const responses = new Map();
  for (let i = 0; i < results.length; i++) {
    const result = results[i], url = resources[i];
    if (result.status === 'rejected') checks.push({ id: 'public-http', url, passed: false, error: result.reason.message });
    else {
      responses.set(url, result.value);
      checks.push({ id: 'public-http', url, status: result.value.response.status, responseBodyBytes: result.value.bytes.length,
        passed: result.value.response.status === (url.startsWith('/assets/production/') ? 404 : 200) });
    }
  }
  if (checks.some(row => !row.passed)) throw new Error('One or more public resource requests failed');
  const html = responses.get('/public/world-v1.html').bytes.toString('utf8');
  if(wanHudBuild)check('published-C-build-and-skill-timing-markup',html.includes('20261114C')&&html.includes('skill-timing')&&html.includes('skill-state'));
  check('html-invite-and-safe-ride-exit-controls', html.includes('id="invite-button"') && html.includes('id="ride-exit"'), { ids: ['invite-button', 'ride-exit'] });
  const remoteAccess = JSON.parse(responses.get('/assets/world-v1/preview/access.json').bytes);
  check('published-access-matches-current-origin', remoteAccess.publicOrigin === origin && remoteAccess.qrUrl === access.qrUrl && remoteAccess.qrRoom === access.qrRoom);
  const qr = responses.get(access.qrUrl).bytes;
  check('published-qr-png-matches-local', qr.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && digest(qr) === digest(read(access.qrUrl.slice(1))), { sha256: digest(qr), bytes: qr.length });

  publicCatalog = JSON.parse(responses.get('/api/world').bytes);
  const limits = publicCatalog.limits;
  const speedKeys=['walkSpeed','sprintSpeed','flySpeed','flySprintSpeed','flyLiftSpeed','flySprintLiftSpeed','swimSpeed','swimSprintSpeed','swimLiftSpeed','swimSprintLiftSpeed'];
  check('published-shift-flight-dive-limits', speedKeys.every(key=>limits[key]===WORLD_LIMITS[key]), { limits });
  const assets = publicCatalog.world?.assets;
  check('published-22-asset-manifest-matches-local', Array.isArray(assets) && assets.length === 22 && JSON.stringify(assets) === JSON.stringify(manifest.assets), { assetCount: assets?.length, manifestSHA256: digest(Buffer.from(JSON.stringify(assets))), interpretation: 'Remote API manifest declaration, not downloaded GLB byte verification.' });
  const photo = publicCatalog.world.photoProps;
  check('published-original-photo-models-and-arrival', JSON.stringify(photo) === JSON.stringify(manifest.photoProps) && JSON.stringify(photo.models.map(m => m.id).sort()) === JSON.stringify(['user-photo-figure', 'user-photo-sofa']) && JSON.stringify(photo.arrival) === JSON.stringify([-25, 4, -212]), { ids: photo.models.map(m => m.id), arrival: photo.arrival, sourceHashes: photo.sourceHashes });
  const arrival = { x: photo.arrival[0], y: photo.arrival[1], z: photo.arrival[2] }, landingChecks = [];
  for (const phase of ['day', 'night']) {
    const env = getWorldEnvironment({ colliders: publicCatalog.worldColliders, walkSurfaces: publicCatalog.walkSurfaces,
      dayColliders: publicCatalog.dayColliders, nightColliders: publicCatalog.nightColliders,
      dayWalkSurfaces: publicCatalog.dayWalkSurfaces, nightWalkSurfaces: publicCatalog.nightWalkSurfaces }, phase);
    const floor = getWorldSurface(arrival, env), blocked = resolveWorldStep(arrival, arrival, env).blocked;
    landingChecks.push({ phase, floorY: floor?.height, blocked, passed: floor && Math.abs(floor.height - arrival.y) < 1e-6 && !blocked });
  }
  check('published-photo-arrival-has-clear-day-night-support', landingChecks.every(row => row.passed), { phases: landingChecks, scope: 'Shared collision solver against the actual downloaded API collision metadata.' });
  const coaster = publicCatalog.rideDefs.coaster, coasterAsset = assets.find(a => a.id === 'ride-coaster');
  check('published-coaster-1081-sample-seats-and-repaired-hash', coaster.duration === 90 && coaster.seats.length === 8 && coaster.seats.every(seat => seat.samples.length === 1081) && JSON.stringify(coaster.seats) === JSON.stringify(localRide.seats) && coasterAsset.sha256 === expectedCoasterSHA256, { durationSeconds: coaster.duration, seats: coaster.seats.length, samplesPerSeat: coaster.seats.map(seat => seat.samples.length), seatTableSHA256: digest(Buffer.from(JSON.stringify(coaster.seats))), declaredRuntimeSHA256: coasterAsset.sha256 });

  const selectedAssets = ['user-photo-figure', 'user-photo-sofa', 'ride-coaster'].map(id => assets.find(a => a.id === id));
  const heads = await Promise.allSettled(selectedAssets.map(async asset => {
    const local = read(asset.url.slice(1)), gzip = read(asset.url.slice(1) + '.gz');
    const response = await fetch(new URL(asset.url, origin), { method: 'HEAD', signal: AbortSignal.timeout(30000), headers: { 'Accept-Encoding': 'gzip', 'Cache-Control': 'no-cache' } });
    return { asset, response, localSHA256: digest(local), localBytes: local.length, localGzipBytes: gzip.length, localGzipSHA256: digest(gzip) };
  }));
  for (let i = 0; i < heads.length; i++) {
    const result = heads[i];
    if (result.status === 'rejected') checks.push({ id: 'public-new-model-gzip-head', assetId: selectedAssets[i].id, passed: false, error: result.reason.message });
    else {
      const { asset, response, ...local } = result.value;
      const encoding = response.headers.get('content-encoding'), length = Number(response.headers.get('content-length'));
      checks.push({ id: 'public-new-model-gzip-head', assetId: asset.id, url: asset.url, status: response.status,
        encoding, publicContentLength: length, ...local, declaredRuntimeSHA256: asset.sha256,
        passed: response.status === 200 && encoding === 'gzip' && length === local.localGzipBytes && local.localBytes === asset.bytes && local.localSHA256 === asset.sha256,
        remoteBodyDownloaded: false, remoteGlbBytesHashVerified: false });
    }
  }
  if (checks.some(row => !row.passed)) throw new Error('One or more public model HEAD checks failed');

  const a = await join('公网验收甲'), b = await join('公网验收乙');
  const ids = [a.welcome.id, b.welcome.id];
  await until(() => [a, b].every(c => c.messages.some(m => m.room === room && ids.every(id => m.players?.some(p => p.id === id)))), 'both clients see both players');
  check('two-real-public-wss-clients-share-isolated-qa-room', a.welcome.room === room && b.welcome.room === room && a.welcome.id !== b.welcome.id, { room, playerIds: ids });
  for (const [sender, receiver, axis] of [[a, b, 'z'], [b, a, 'x']]) {
    const initial = sender.welcome.players.find(p => p.id === sender.welcome.id).position;
    sender.ws.send(JSON.stringify({ type: 'input', seq: 1, forward: axis === 'z' ? 1 : 0, strafe: axis === 'x' ? 1 : 0, lift: 0, yaw: 0, pitch: 0, sprint: false }));
    const observed = await until(() => receiver.messages.flatMap(m => m.type === 'state' ? m.players ?? [] : []).find(p => p.id === sender.welcome.id && p.lastSeq === 1 && (axis === 'z' ? p.position.z < initial.z - .05 : p.position.x > initial.x + .05)), 'peer movement on ' + axis);
    sender.ws.send(JSON.stringify({ type: 'input', seq: 2, forward: 0, strafe: 0, lift: 0, yaw: 0, pitch: 0, sprint: false }));
    check('public-wss-peer-sees-authoritative-movement', true, { senderId: sender.welcome.id, receiverId: receiver.welcome.id, axis, initial, observed: observed.position, lastSeq: observed.lastSeq });
  }
  const closeB = await close(b);
  await until(() => a.messages.some(m => m.type === 'state' && m.room === room && m.players?.length === 1 && m.players[0].id === a.welcome.id), 'leaving peer removed from room');
  const closeA = await close(a);
  check('public-wss-clients-close-cleanly', closeA?.graceful && closeB?.graceful && clients.every(c => c.errors.length === 0), { bRemovedFromRemainingClientState: true, closes: [closeA, closeB], errors: clients.map(c => c.errors) });
} catch (error) {
  failure = error.stack ?? error.message;
} finally {
  await Promise.allSettled(clients.filter(c => c.ws.readyState !== WebSocket.CLOSED).map(close));
}

const report = { checkedAt: new Date().toISOString(), passed: !failure && checks.every(row => row.passed),
  origin, game: new URL('/public/world-v1.html?room=' + access.qrRoom, origin).href, qaRoom: room,
  scope: 'Read-only public HTTPS/API/HEAD and two real WSS clients from this computer. Dedicated QA room only; no GPU, server restart, classroom-room changes, or host actions.',
  localAccessSHA256: digest(read('assets/world-v1/preview/access.json')), localManifestSHA256: digest(read('assets/world-v1/world.json')),
  checks, ...(failure ? { failure } : {}),
  limits: ['Remote large GLBs were checked with HEAD only: declared hash plus compressed response headers match local files, but remote GLB bodies were not downloaded or hashed.',
    'The complete API seat/collision/manifest metadata and the small HTML/access/QR bodies were actually downloaded.',
    'Two WSS clients ran on one computer through the public tunnel. This is not testing separate physical networks, external classmates, twenty devices, gameplay FPS, or classroom capacity.',
    'Temporary public access depends on the current computer, server, and tunnel remaining online.'] };
fs.writeFileSync(path.join(root, wanHudBuild?'output/world-v1-wan-hud-public-verification.json':controlsBuild?'output/world-v1-controls-public-verification.json':'output/world-v1-performance-public-verification.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed: report.passed, checks: checks.length, origin, failure, clientsClosed: clients.every(c => c.ws.readyState === WebSocket.CLOSED) }));
if (!report.passed) process.exitCode = 1;
