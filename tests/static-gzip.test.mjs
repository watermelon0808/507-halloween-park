import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, utimes, unlink } from 'node:fs/promises';
import { get } from 'node:http';
import { gzipSync, gunzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { createParkServer } from '../server.mjs';

const request = (url, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
  const req = get(url, { headers, method }, response => { const chunks = []; response.on('data', chunk => chunks.push(chunk)); response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })); }); req.on('error', reject);
});
test('GLB gzip negotiation is byte-equivalent, encoding-specific cached, stale-safe and keeps sidecars private', async t => {
  const name = `gzip-fixture-${randomUUID()}.glb`, file = new URL('../assets/park/' + name, import.meta.url), sidecar = new URL(file.href + '.gz');
  const original = Buffer.from('glTF' + 'classroom-asset-fixture '.repeat(400));
  await writeFile(file, original); await writeFile(sidecar, gzipSync(original)); await utimes(file, 100, 100); await utimes(sidecar, 200, 200);
  t.after(async () => { await Promise.allSettled([unlink(file), unlink(sidecar)]); });
  const app = await createParkServer({ port: 0 }); t.after(() => app.close()); const url = `${app.url}/assets/park/${name}`;
  const compressed = await request(url, { 'Accept-Encoding': 'gzip' });
  assert.equal(compressed.status, 200); assert.equal(compressed.headers['content-encoding'], 'gzip'); assert.equal(compressed.headers['content-type'], 'model/gltf-binary'); assert.equal(compressed.headers.vary, 'Accept-Encoding'); assert.ok(compressed.body.length < original.length); assert.deepEqual(gunzipSync(compressed.body), original);
  const identity = await request(url); assert.equal(identity.headers['content-encoding'], undefined); assert.deepEqual(identity.body, original); assert.notEqual(identity.headers.etag, compressed.headers.etag);
  const cached = await request(url, { 'Accept-Encoding': 'gzip', 'If-None-Match': compressed.headers.etag }); assert.equal(cached.status, 304); assert.equal(cached.body.length, 0);
  const otherEncoding = await request(url, { 'If-None-Match': compressed.headers.etag }); assert.equal(otherEncoding.status, 200); assert.deepEqual(otherEncoding.body, original);
  const head = await request(url, { 'Accept-Encoding': 'gzip' }, 'HEAD'); assert.equal(Number(head.headers['content-length']), compressed.body.length); assert.equal(head.body.length, 0);
  assert.equal((await request(url + '.gz')).status, 404);
  assert.deepEqual((await request(url, { 'Accept-Encoding': 'gzip;q=0, *;q=1' })).body, original);
  await utimes(file, 300, 300); const stale = await request(url, { 'Accept-Encoding': 'gzip' }); assert.equal(stale.headers['content-encoding'], undefined); assert.deepEqual(stale.body, original); assert.notEqual(stale.headers.etag, identity.headers.etag);
  await writeFile(sidecar, Buffer.alloc(original.length + 1)); await utimes(sidecar, 400, 400); const larger = await request(url, { 'Accept-Encoding': 'gzip' }); assert.equal(larger.headers['content-encoding'], undefined); assert.deepEqual(larger.body, original);
});
