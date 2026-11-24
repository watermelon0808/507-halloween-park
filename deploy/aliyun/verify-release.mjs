import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';

const checkResults = [];
const clients = [];
const CLIENT_COUNT = 7;
const RANGE_BYTES = 4096;
let origin;
let root;
let build;

async function get(route, options = {}) {
  const response = await fetch(new URL(route, origin), {
    ...options,
    redirect: 'manual',
    headers: { 'Accept-Encoding': 'identity', ...options.headers },
    signal: AbortSignal.timeout(20_000),
  });
  return response;
}

async function compareFile(route, localPath, type) {
  const expected = await fs.readFile(path.join(root, localPath));
  assert.ok(expected.length > 0, `Empty release file ${localPath}`);
  const response = await get(route);
  assert.equal(response.status, 200, route);
  assert.match(response.headers.get('content-type') ?? '', type, route);
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected), `File does not match release: ${route}`);
  checkResults.push({ check: 'release-file', route, bytes: expected.length });
}

async function verifyModel(assets) {
  const asset = assets.find(entry => /^\/assets\/(?:world-v1|park)\/[\w./-]+\.glb$/.test(entry.url)
    && !entry.url.split('/').some(segment => segment === '.' || segment === '..') && entry.bytes >= RANGE_BYTES);
  assert.ok(asset, 'No real GLB in release catalog');
  const file = await fs.open(path.join(root, asset.url.slice(1)), 'r');
  const expected = Buffer.alloc(RANGE_BYTES);
  try {
    assert.equal((await file.stat()).size, asset.bytes, `Model length differs: ${asset.url}`);
    assert.equal((await file.read(expected, 0, RANGE_BYTES, 0)).bytesRead, RANGE_BYTES);
    assert.equal(expected.toString('ascii', 0, 4), 'glTF', `Invalid GLB or unresolved Git LFS pointer: ${asset.url}`);
  } finally {
    await file.close();
  }
  const response = await get(asset.url, { headers: { Range: `bytes=0-${RANGE_BYTES - 1}` } });
  assert.equal(response.status, 206, asset.url);
  assert.equal(response.headers.get('content-range'), `bytes 0-${RANGE_BYTES - 1}/${asset.bytes}`, asset.url);
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected), `Model bytes do not match release: ${asset.url}`);
  checkResults.push({ check: 'model-range', route: asset.url, bytes: RANGE_BYTES });
}

async function verifyClients(WebSocket, serverInstanceId) {
  const room = `DEPLOY_${crypto.randomBytes(10).toString('hex')}`;
  const url = new URL('/ws', origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  for (let index = 0; index < CLIENT_COUNT; index++) {
    const protocols = url.protocol === 'wss:' ? ['twilight-gzip-v1'] : [];
    const socket = new WebSocket(url, protocols, {
      origin: origin.origin,
      perMessageDeflate: false,
      handshakeTimeout: 10_000,
      maxPayload: 8 * 1024 * 1024,
    });
    const client = { socket };
    clients.push(client);
    socket.on('error', error => { client.error = error; });
    socket.on('open', () => {
      if (protocols.length && socket.protocol !== protocols[0]) {
        client.error = new Error('Public WebSocket did not negotiate game compression');
        return;
      }
      socket.send(JSON.stringify({ type: 'join', room, name: `DeployCheck${index + 1}` }));
    });
    socket.on('message', (bytes, binary) => {
      try {
        assert.ok(!binary || socket.protocol === 'twilight-gzip-v1', 'Unexpected binary frame on plain WebSocket');
        const message = JSON.parse((binary ? gunzipSync(bytes, { maxOutputLength: 16 * 1024 * 1024 }) : bytes).toString());
        if (message.type === 'welcome') client.welcome = message;
        if (message.type === 'state') client.state = message;
        if (message.type === 'notice' && !client.welcome) client.error = new Error(message.message);
      } catch (error) {
        client.error = error;
      }
    });
  }
  const deadline = Date.now() + 20_000;
  while (!clients.every(client => client.welcome && client.state?.players?.length === CLIENT_COUNT)) {
    for (const client of clients) {
      if (client.error) throw client.error;
      assert.ok(client.socket.readyState < WebSocket.CLOSING, 'WebSocket closed before receiving the game state');
    }
    assert.ok(Date.now() < deadline, 'Timed out waiting for seven players in the same room');
    await delay(25);
  }
  const ids = new Set(clients.map(client => client.welcome.id));
  assert.equal(ids.size, CLIENT_COUNT, 'Each connection must have a separate player identity');
  const hosts = clients.filter(client => client.state.isHost === true);
  assert.equal(hosts.length, 1, 'There must be one room host');
  const hostId = hosts[0].welcome.id;
  for (const { welcome, state, error } of clients) {
    if (error) throw error;
    assert.equal(welcome.room, room);
    assert.equal(state.room, room);
    assert.equal(typeof welcome.id, 'string');
    assert.equal(welcome.selfId, welcome.id);
    assert.equal(state.selfId, welcome.id);
    assert.equal(state.serverInstanceId, serverInstanceId, 'HTTP and WebSocket are on different servers');
    assert.equal(state.hostId, hostId);
    assert.equal(state.isHost, welcome.id === hostId);
    assert.deepEqual(new Set(state.players.map(player => player.id)), ids, 'Clients see different player lists');
  }
  checkResults.push({ check: 'shared-room', players: CLIENT_COUNT, hosts: 1 });
}

async function main() {
  assert.equal(process.argv.length, 4, 'Usage: node verify-release.mjs <http[s]://host:port> <candidateRoot>');
  origin = new URL(process.argv[2]);
  assert.ok(['http:', 'https:'].includes(origin.protocol) && origin.pathname === '/'
    && !origin.username && !origin.password && !origin.search && !origin.hash, 'Expected an HTTP or HTTPS origin');
  root = path.resolve(process.argv[3]);
  const require = createRequire(path.join(root, 'package.json'));
  const WebSocket = require('ws');
  const manifest = JSON.parse(await fs.readFile(path.join(root, 'assets/world-v1/world.json'), 'utf8'));
  build = manifest.build;
  assert.ok(typeof build === 'string' && build.length > 0, 'Missing world build in release');

  await compareFile('/public/world-v1.html', 'public/world-v1.html', /^text\/html\b/i);
  await compareFile('/src/world-v1/client.js', 'src/world-v1/client.js', /^(?:text|application)\/javascript\b/i);
  await compareFile('/src/world-v1/world.css', 'src/world-v1/world.css', /^text\/css\b/i);
  await compareFile('/vendor/three/build/three.module.js', 'node_modules/three/build/three.module.js', /^(?:text|application)\/javascript\b/i);
  await compareFile('/assets/world-v1/preview/access.json', 'assets/world-v1/preview/access.json', /^application\/json\b/i);

  const response = await get('/api/world');
  assert.equal(response.status, 200);
  const api = await response.json();
  assert.equal(api.world?.build, build, 'World API is serving a different release');
  assert.ok(typeof api.serverInstanceId === 'string' && api.serverInstanceId.length > 0, 'Missing server identity');
  assert.ok(api.limits?.roomCapacity >= CLIENT_COUNT, 'Room capacity is below seven players');
  assert.ok(Array.isArray(manifest.assets) && manifest.assets.length > 0, 'Release catalog is empty');
  assert.deepEqual(api.assets, manifest.assets, 'Live asset catalog differs from the release');
  checkResults.push({ check: 'world-api', build, assets: manifest.assets.length });

  await verifyModel(manifest.assets);
  for (const route of ['/.env', '/AGENTS.md', '/package.json', '/world-v1-server.mjs', '/.deploy-release.json']) {
    assert.equal((await get(route, { method: 'HEAD' })).status, 404, `Private route exposed: ${route}`);
  }
  checkResults.push({ check: 'private-paths' });
  await verifyClients(WebSocket, api.serverInstanceId);
}

try {
  await main();
  console.log(JSON.stringify({ passed: true, origin: origin.origin, build, checks: checkResults }));
} catch (error) {
  console.error(JSON.stringify({ passed: false, origin: origin?.origin, build, checks: checkResults, error: error.message }));
  process.exitCode = 1;
} finally {
  for (const { socket } of clients) socket.terminate();
}
