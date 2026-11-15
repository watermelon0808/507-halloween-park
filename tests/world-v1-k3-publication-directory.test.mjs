import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import { k3TargetNameFromArgs, resolveK3PublicationDirectory, createK3PublicationDirectory, freezeK3 } from '../tools/freeze-world-v1-k3.mjs';

const defaultName = '20261115K3', selected = '20261116K3S';
async function fixture(t, parents = true) {
  const workspaceRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'k3-publication-directory-'));
  t.after(async () => {
    const resolved = path.resolve(workspaceRoot);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('k3-publication-directory-'));
    // Only remove the exact, verified temporary fixture made by this test.
    await fs.rm(resolved, { recursive: true, force: true });
  });
  const parent = path.join(workspaceRoot, '.runtime/world-v1-published');
  if (parents) await fs.mkdir(parent, { recursive: true });
  return { workspaceRoot, parent };
}

test('optional target names accept a real date plus K3 revision while default CLI build stays unchanged', () => {
  assert.equal(k3TargetNameFromArgs([]), defaultName);
  assert.equal(k3TargetNameFromArgs(['--apply', '--target-name', selected]), selected);
  assert.equal(k3TargetNameFromArgs(['--target-name=20240229K3-r2']), '20240229K3-r2');
  for (const args of [['--target-name'], ['--target-name', '--apply'], ['--target-name='],
    ['--target-name=' + selected, '--target-name', '20261116K3T'], ['--another-target', selected]])
    assert.throws(() => k3TargetNameFromArgs(args));
});

test('exclusive target creation leaves the old K3 untouched and never overwrites a current directory', async t => {
  const f = await fixture(t), old = path.join(f.parent, defaultName);
  await fs.mkdir(old); await fs.writeFile(path.join(old, 'old-publication-sentinel'), 'old5e0e-do-not-move');
  const target = await createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: selected });
  assert.equal(target, path.join(f.parent, selected)); assert.equal((await fs.lstat(target)).isSymbolicLink(), false);
  assert.deepEqual(await fs.readdir(target), []);
  assert.equal(await fs.readFile(path.join(old, 'old-publication-sentinel'), 'utf8'), 'old5e0e-do-not-move');
  assert.equal(await resolveK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, state: 'either' }), old,
    'read-only default planning may still inspect the existing ordinary K3');
  assert.equal(await resolveK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: selected, state: 'existing' }), target);
  await assert.rejects(createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: selected }), /already exists/);
  await assert.rejects(createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot }), /already exists/);
  await assert.rejects(resolveK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: '20261116K3Missing', state: 'existing' }), /does not exist/);
  assert.deepEqual((await fs.readdir(f.parent)).sort(), [defaultName, selected].sort());
});

test('directory traversal, baseline aliases, invalid dates and Windows special paths fail before any publication work', async t => {
  const f = await fixture(t);
  const bad = ['', '.', '..', '../20261116K3S', '20261116K3S/child', '20261116K3S\\child',
    path.resolve(f.parent, selected), 'C:/20261116K3S', '20261116K3S:stream', '20261116K3S.',
    '20261116K3S ', '20261116K3%2fchild', '20261116K3\0', 'CON',
    '20261115K', '20261115K1', '20261115K2', '20261116k3S', '20260230K3S', '20261301K3'];
  for (const targetName of bad)
    await assert.rejects(createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName }), /Invalid K3 publication directory/);
  // Real production entry rejects the unsafe name before opening/hash-reading
  // the K2 baseline; this test never invokes a large candidate plan or copy.
  await assert.rejects(freezeK3({ apply: true, targetName: '../20261116K3S' }), /Invalid K3 publication directory/);
  assert.deepEqual(await fs.readdir(f.parent), []);
});

test('target symlinks/junctions and existing files are refused for creation and review', async t => {
  const f = await fixture(t), elsewhere = path.join(f.workspaceRoot, 'elsewhere'), target = path.join(f.parent, selected);
  await fs.mkdir(elsewhere);
  await fs.symlink(elsewhere, target, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: selected }), /Linked K3 publication target/);
  await assert.rejects(resolveK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: selected, state: 'existing' }), /Linked K3 publication target/);
  const fileName = '20261116K3File'; await fs.writeFile(path.join(f.parent, fileName), 'keep');
  await assert.rejects(createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: fileName }), /not a directory/);
  assert.deepEqual(await fs.readdir(elsewhere), []);
  assert.equal(await fs.readFile(path.join(f.parent, fileName), 'utf8'), 'keep');
});

test('linked runtime or publication parents cannot redirect a newly selected directory', async t => {
  for (const linkedPart of ['runtime', 'published']) await t.test(linkedPart, async sub => {
    const f = await fixture(sub, false), elsewhere = path.join(f.workspaceRoot, 'elsewhere');
    await fs.mkdir(elsewhere);
    let linked;
    if (linkedPart === 'runtime') {
      await fs.mkdir(path.join(elsewhere, 'world-v1-published')); linked = path.join(f.workspaceRoot, '.runtime');
    } else {
      await fs.mkdir(path.join(f.workspaceRoot, '.runtime')); linked = f.parent;
    }
    await fs.symlink(elsewhere, linked, process.platform === 'win32' ? 'junction' : 'dir');
    await assert.rejects(createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: selected }), /Linked K3 publication parent/);
    await assert.rejects(fs.lstat(path.join(elsewhere, selected)), { code: 'ENOENT' });
  });
});

test('actual independent reviewer redirects only K3; three immutable baseline directories remain fixed', async t => {
  const f = await fixture(t), target = await createK3PublicationDirectory({ workspaceRoot: f.workspaceRoot, targetName: selected });
  const source = await fs.readFile(new URL('../dev/k3-review-freeze.mjs', import.meta.url), 'utf8');
  const line = source.match(/^const frozen=(.*);$/m); assert.ok(line, 'Use the actual reviewer mapping');
  const frozen = vm.runInNewContext('(' + line[1] + ')', { root: f.workspaceRoot, candidateDirectory: target, path });
  assert.equal(frozen(defaultName), target);
  for (const build of ['20261115K', '20261115K1', '20261115K2']) assert.equal(frozen(build), path.join(f.parent, build));
  assert.match(source, /assert\.equal\(p\.relativeRoot,'\.runtime\/world-v1-published\/'\+targetName\)/);
});
