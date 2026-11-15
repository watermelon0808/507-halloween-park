import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync, gunzipSync, brotliDecompressSync } from 'node:zlib';
import { K3_SOURCE_PATCHES } from '../tools/freeze-world-v1-k3.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file));
const fixture = JSON.parse(read('tests/fixtures/k3-freeze-avatar-eighteenth-source.json'));
const reviewer = read('dev/k3-review-freeze.mjs').toString();
const freezer = read('tools/freeze-world-v1-k3.mjs').toString();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const base = JSON.parse(read('.runtime/world-v1-published/20261115K2/publication.json'));
const boundedName = 'K3-bounded-change-and-precise-inherited-time-policy';
const sourceName = 'K3-eighteen-runtime-and-attribution-sources-exactly-match-reviewed-working-source';
const compressionName = 'K3-thirty-six-compression-sidecars-round-trip-without-byte-loss';
const section = (name, next) => {
  const start = reviewer.indexOf(`await check('${name}'`), end = reviewer.indexOf(`await check('${next}'`, start);
  assert.ok(start >= 0 && end > start); return reviewer.slice(start, end);
};
const context = extra => ({ assert, path, sources: K3_SOURCE_PATCHES, root: '/fixture', sha,
  frozen: build => '/fixture/' + build, check: async (_name, fn) => fn(), ...extra });
const run = (code, extra) => vm.runInNewContext('(async()=>{' + code + '})()', context(extra));
const bounded = section(boundedName, sourceName);
const sourceGate = section(sourceName, compressionName);
const compressionGate = section(compressionName, 'K3-world-keeps-all-art-and-game-data-except-approved-build-metadata');
const allowed = new Set([...K3_SOURCE_PATCHES.flatMap(file => [file, file + '.gz', file + '.br']), 'public/world-v1.html', 'assets/world-v1/world.json']);
function candidate() {
  const files = new Map(base.files.map(row => [row.file, { ...row }]));
  for (const file of allowed) files.set(file, { file, sha256: 'patched-' + file, bytes: 1 });
  return { baseBuild: '20261115K2', basePublicationSha256: fixture.baselines['20261115K2'].publicationSha256, files: [...files.values()] };
}
function boundedContext(value, mtimeDelta = 0) {
  return { base, candidate: value, baselines: { '20261115K2': { publication: fixture.baselines['20261115K2'].publicationSha256 } },
    fs: { stat: async file => ({ mtimeMs: file.includes('20261115K3') ? mtimeDelta : 0 }) } };
}
function sourceCandidate() {
  const hashes = { 'src/avatar.js': fixture.approvedAvatarSha256, 'src/world-v1/game-rules.js': fixture.approvedGameRulesSha256,
    'src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js': 'bdfb3f6f69fd1a33a6c02e4ea3e24977c402335d9aba86d1b8f2853fafa7df1f' };
  return { sourcePatches: K3_SOURCE_PATCHES.map(file => ({ file, sha256: hashes[file] ?? 'a'.repeat(64) })) };
}
const sourceContext = value => ({ candidate: value, digest: async file => value.sourcePatches.find(row => file.replaceAll('\\', '/').endsWith('/' + row.file))?.sha256 });

test('K3 freezer and independent reviewer append only the approved eighteenth avatar source', () => {
  assert.deepEqual(K3_SOURCE_PATCHES, [...fixture.oldSourcePatches, fixture.addedSource]);
  assert.equal(K3_SOURCE_PATCHES.length, 18); assert.equal(new Set(K3_SOURCE_PATCHES).size, 18);
  const line = reviewer.match(/^const sources=(\[.*\]);$/m); assert.ok(line);
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInNewContext(line[1]))), K3_SOURCE_PATCHES);
  assert.match(freezer, /assert\.equal\(planned\.length,810,/);
});

test('fixed K/K1/K2 publication hashes and actual K2 raw-only avatar yield 810 payloads and 3128 total', () => {
  let oldCount = 0;
  const gate = reviewer.match(/const baselines=(\{[\s\S]*?\n\});/); assert.ok(gate);
  const baselines = vm.runInNewContext('(' + gate[1] + ')');
  for (const [build, expected] of Object.entries(fixture.baselines)) {
    const bytes = read('.runtime/world-v1-published/' + build + '/publication.json'), p = JSON.parse(bytes);
    assert.equal(sha(bytes), expected.publicationSha256); assert.equal(p.files.length, expected.files);
    assert.equal(baselines[build].publication, expected.publicationSha256); assert.equal(baselines[build].files, expected.files); oldCount += p.files.length;
  }
  const raw = read('.runtime/world-v1-published/20261115K2/src/avatar.js');
  assert.equal(raw.length, fixture.k2Avatar.bytes); assert.equal(sha(raw), fixture.k2Avatar.sha256);
  for (const suffix of ['.gz', '.br']) assert.equal(fs.existsSync(path.join(root, '.runtime/world-v1-published/20261115K2/src/avatar.js' + suffix)), false);
  for (const file of allowed) assert.equal(base.files.some(row => row.file === file), fs.existsSync(path.join(root, '.runtime/world-v1-published/20261115K2', file)), file);
  const plan = candidate(), newFiles = plan.files.filter(row => !base.files.some(old => old.file === row.file));
  assert.equal(allowed.size, 56); assert.equal(newFiles.length, 33); assert.equal(plan.files.length, 810); assert.equal(oldCount + plan.files.length, 3128);
  assert.equal(K3_SOURCE_PATCHES.length * 2, 36);
});

test('the actual bounded reviewer accepts the 18-source plan and rejects missing, extra, inherited or timestamp changes', async () => {
  await assert.doesNotReject(run(bounded, boundedContext(candidate())));
  for (const mutate of [
    p => { p.files = p.files.filter(row => row.file !== 'src/avatar.js.br'); },
    p => { p.files.push({ file: 'src/unreviewed.js', bytes: 1, sha256: 'x' }); },
    p => { p.files.find(row => !allowed.has(row.file)).sha256 = 'unapproved'; },
    p => { p.files = p.files.filter(row => row.file !== base.files.find(row => !allowed.has(row.file)).file); },
  ]) { const p = candidate(); mutate(p); await assert.rejects(run(bounded, boundedContext(p))); }
  await assert.rejects(run(bounded, boundedContext(candidate(), .002)));
});

test('actual source reviewer retains d068 and vendor gates and rejects an unapproved avatar or reordered whitelist', async () => {
  await assert.doesNotReject(run(sourceGate, sourceContext(sourceCandidate())));
  for (const file of ['src/avatar.js', 'src/world-v1/game-rules.js', 'src/world-v1/vendor/three-mesh-bvh-0.9.18/index.module.js']) {
    const p = sourceCandidate(); p.sourcePatches.find(row => row.file === file).sha256 = 'c'.repeat(64);
    await assert.rejects(run(sourceGate, sourceContext(p)));
  }
  const p = sourceCandidate(); [p.sourcePatches[0], p.sourcePatches[17]] = [p.sourcePatches[17], p.sourcePatches[0]];
  await assert.rejects(run(sourceGate, sourceContext(p)));
});

test('actual compression reviewer verifies all 36 fixture sidecars and rejects mismatched avatar bytes', async () => {
  const files = new Map();
  for (const file of K3_SOURCE_PATCHES) {
    const raw = Buffer.from('isolated compression fixture: ' + file);
    files.set(file, raw); files.set(file + '.gz', gzipSync(raw)); files.set(file + '.br', brotliCompressSync(raw));
  }
  const io = { readFile: async file => { const key = [...files.keys()].find(key => file.replaceAll('\\', '/').endsWith('/' + key)); assert.ok(key, file); return files.get(key); } };
  await assert.doesNotReject(run(compressionGate, { fs: io, Buffer, gunzipSync, brotliDecompressSync }));
  files.set('src/avatar.js.gz', gzipSync(Buffer.from('wrong avatar bytes')));
  await assert.rejects(run(compressionGate, { fs: io, Buffer, gunzipSync, brotliDecompressSync }));
});

test('old failed-run evidence gates remain present and the reviewer still computes total payloads', () => {
  assert.match(reviewer, /initial-before-ledge/); assert.match(reviewer, /K3-full-tests-initial\.log/);
  assert.match(reviewer, /pass 1030/); assert.match(reviewer, /fail 3/);
  assert.match(reviewer, /filesChecked:Object\.values\(payloadResults\)\.reduce/);
});
