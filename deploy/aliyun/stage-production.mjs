import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cloudPayloadPath } from '../../tools/package-world-v1-cloud.mjs';
import { fastGitDirectory, planFastGitObjects } from './fast-git-objects.mjs';

const repository = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const runtime = path.join(repository, '.runtime');
const worktree = path.join(runtime, 'production-worktree');
const lock = path.join(runtime, 'production-worktree.lock');
const branch = 'production';
const baselineBuild = '20261119S2';
const baselinePath = path.join(runtime, 'world-v1-cloud', '20261119S2-domain-20261124');
const baselineSha = '616430fb2c35702d4a43cf100b0d27856dc891d67367ca2754f2ed3fa65b36b4';
const baselineReleaseSha = 'ab193c4dfa14141d432a3a5ee6212f15eed7cbeb9f2a3e21e774ed19bcd36a17';
const shaPattern = /^[0-9a-f]{64}$/;
const lfsAttributes = 'objects/* filter=lfs diff=lfs merge=lfs -text\nrelease.json -text\n';
const fastGitAttributes = fastGitDirectory + '/* -text -filter -diff -merge\n';
const requiredPayloads = [
  'package.json', 'package-lock.json', 'world-v1-server.mjs', 'public/world-v1.html',
  'assets/world-v1/world.json', 'assets/world-v1/preview/access.json',
  'assets/world-v1/preview/join.png', 'src/world-v1/client.js', 'src/world-v1/world.css',
];

function git(cwd, args, inherit = false) {
  // Inherit the standard Git credential helper, but never smudge a whole release's LFS objects.
  const env = { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' };
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: inherit ? 'inherit' : 'pipe' });
}

function gitRef(ref) {
  try { return git(repository, ['rev-parse', '--verify', ref]).trim(); }
  catch (error) { if (error.status === 128) return null; throw error; }
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}

async function regularFile(root, relative) {
  let current = root;
  const parts = relative.split('/');
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = await fs.lstat(current);
    if (stat.isSymbolicLink() || (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())) {
      throw new Error(`Not a regular release path: ${relative}`);
    }
  }
  return current;
}

function productionPath(file) {
  cloudPayloadPath(file);
  if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(file) ||
      file.split('/').some(part => part.startsWith('.'))) {
    throw new Error(`Path is incompatible with production: ${file}`);
  }
  if (file.startsWith('assets/') &&
      !/^assets\/(?:world-v1|park)\//.test(file) &&
      !/^assets\/production\/world-v1\/regions\/(?:common|sky|forest|underground|ocean|academy|ancient|anime)\/layout\.json$/.test(file)) {
    throw new Error(`Asset is outside the runtime directories: ${file}`);
  }
  return file;
}

function asRelease(build, rows) {
  if (typeof build !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(build) ||
      !Array.isArray(rows) || rows.length === 0 || rows.length > 10000) {
    throw new Error('Release requires a valid build ID and payload list');
  }
  const paths = new Set();
  const exactPaths = new Set();
  const sizes = new Map();
  const files = rows.map(({ file, bytes, sha256: hash }) => {
    productionPath(file);
    const key = file.toLowerCase();
    if (paths.has(key) || !Number.isSafeInteger(bytes) || bytes < 0 || !shaPattern.test(hash) ||
        (sizes.has(hash) && sizes.get(hash) !== bytes)) {
      throw new Error(`Invalid or duplicate release entry: ${file}`);
    }
    paths.add(key);
    exactPaths.add(file);
    sizes.set(hash, bytes);
    return { file, bytes, sha256: hash };
  }).sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
  for (const required of requiredPayloads) if (!exactPaths.has(required)) throw new Error(`Missing ${required}`);
  return { schema: 1, build, files };
}

function releaseBytes(release) {
  return JSON.stringify(release, null, 2) + '\n';
}

async function baselineHashes() {
  try {
    const raw = await fs.readFile(await regularFile(baselinePath, 'cloud-deployment.json'));
    if (sha256(raw) !== baselineSha) throw new Error('The original S2 cloud staging manifest changed');
    const manifest = JSON.parse(raw);
    const release = asRelease(manifest.build, manifest.payloads);
    if (sha256(releaseBytes(release)) !== baselineReleaseSha) throw new Error('S2 release manifest mismatch');
    return new Map(release.files.map(row => [row.sha256, row.bytes]));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // A second computer can verify the same baseline from the orphan branch's pinned root commit.
    const roots = git(repository, ['rev-list', '--max-parents=0', branch]).trim().split('\n');
    if (roots.length !== 1) throw new Error('Production branch must have exactly one S2 baseline');
    const raw = git(repository, ['show', `${roots[0]}:release.json`]);
    if (sha256(raw) !== baselineReleaseSha) throw new Error('Production branch root does not contain the S2 baseline');
    return new Map(JSON.parse(raw).files.map(row => [row.sha256, row.bytes]));
  }
}

async function readPackage(packagePath) {
  const supplied = path.resolve(packagePath);
  if (!(await fs.lstat(supplied)).isDirectory()) throw new Error('Cloud package must be a real directory');
  const root = await fs.realpath(supplied);
  const manifest = JSON.parse(await fs.readFile(await regularFile(root, 'cloud-deployment.json'), 'utf8'));
  if (manifest.completed !== true || manifest.applied !== true || manifest.publicOrigin !== 'https://denghaonan.cn') {
    throw new Error('Select a completed cloud staging package for https://denghaonan.cn');
  }
  const release = asRelease(manifest.build, manifest.payloads);
  if (release.files.reduce((total, row) => total + row.bytes, 0) !== manifest.bytes) {
    throw new Error('Cloud staging byte total does not match its manifest');
  }
  const sources = new Map();
  for (const row of release.files) {
    const source = await regularFile(root, row.file);
    if ((await fs.stat(source)).size !== row.bytes || await digest(source) !== row.sha256) {
      throw new Error(`Payload does not match the staging manifest: ${row.file}`);
    }
    sources.set(row.sha256, source);
  }
  const world = JSON.parse(await fs.readFile(await regularFile(root, 'assets/world-v1/world.json'), 'utf8'));
  if (world.build !== release.build) throw new Error('World build does not match its cloud staging manifest');
  const access = JSON.parse(await fs.readFile(await regularFile(root, 'assets/world-v1/preview/access.json'), 'utf8'));
  if (access.publicOrigin !== manifest.publicOrigin || access.qrUrl !== '/assets/world-v1/preview/join.png') {
    throw new Error('Invitation configuration does not match the cloud staging manifest');
  }
  return { release, sources };
}

async function prepareWorktree() {
  try {
    await regularFile(worktree, '.git');
    if ((await fs.lstat(worktree)).isSymbolicLink()) throw new Error('Production worktree is redirected');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const local = gitRef(`refs/heads/${branch}`);
    const remote = gitRef(`refs/remotes/origin/${branch}`);
    if (local) git(repository, ['worktree', 'add', worktree, branch]);
    else if (remote) git(repository, ['worktree', 'add', '-b', branch, worktree, `origin/${branch}`]);
    else {
      git(repository, ['worktree', 'add', '--detach', '--no-checkout', worktree, 'HEAD']);
      git(worktree, ['switch', '--orphan', branch]);
    }
  }
  const common = git(worktree, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
  const expectedCommon = git(repository, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
  if (await fs.realpath(common) !== await fs.realpath(expectedCommon) ||
      git(worktree, ['symbolic-ref', '--short', 'HEAD']).trim() !== branch) {
    throw new Error('Production worktree belongs to a different repository or branch');
  }
  if (git(worktree, ['status', '--porcelain=v1', '--untracked-files=all']).trim()) {
    throw new Error(`Resolve the local changes in the separate production worktree: ${worktree}`);
  }
}

function objectPointers() {
  const tracked = git(worktree, ['ls-files', '-z', 'objects']).split('\0').filter(Boolean);
  return new Map(tracked.map(relative => {
    const hash = relative.split('/')[1];
    if (!relative.startsWith('objects/') || relative !== `objects/${hash}` || !shaPattern.test(hash)) {
      throw new Error(`Unexpected path under production objects: ${relative}`);
    }
    const pointer = git(worktree, ['show', `:${relative}`]);
    const match = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([a-f0-9]{64})\nsize (\d+)\n$/.exec(pointer);
    if (!match || match[1] !== hash) throw new Error(`Invalid LFS pointer for ${relative}`);
    return [hash, Number(match[2])];
  }));
}

function rollbackRelease(revision) {
  const commit = git(worktree, ['rev-parse', '--verify', `${revision}^{commit}`]).trim();
  try {
    git(worktree, ['merge-base', '--is-ancestor', commit, 'HEAD']);
  } catch (error) {
    if (error.status === 1) throw new Error('Rollback commit is outside the production history');
    throw error;
  }
  const raw = git(worktree, ['show', `${commit}:release.json`]);
  const { build, files } = JSON.parse(raw);
  const release = asRelease(build, files);
  if (releaseBytes(release) !== raw) throw new Error('Rollback target does not contain a canonical release manifest');
  return release;
}

function fastMirrorExclusions(baseline, commit) {
  if (!commit) return baseline;
  const tip = gitRef(`refs/heads/${branch}`) ?? gitRef(`refs/remotes/origin/${branch}`);
  if (!tip || gitRef(`${commit}^{commit}`) !== commit) throw new Error('Fast base requires a known production commit');
  try {
    git(repository, ['merge-base', '--is-ancestor', commit, tip]);
  } catch (error) {
    if (error.status === 1) throw new Error('Fast base commit is outside the production history');
    throw error;
  }
  const raw = git(repository, ['show', `${commit}:release.json`]);
  const { build, files } = JSON.parse(raw);
  const release = asRelease(build, files);
  if (releaseBytes(release) !== raw) throw new Error('Fast base does not contain a canonical release manifest');
  return new Map([...baseline, ...release.files.map(row => [row.sha256, row.bytes])]);
}

export function parseStageArgs(argv) {
  const options = { push: false, verifyOnly: false };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--push') options.push = true;
    else if (value === '--verify-only') options.verifyOnly = true;
    else if (value === '--fast-transport') options.fastTransport = true;
    else if (value === '--fast-base' && !options.fastBase) {
      options.fastBase = argv[++index] ?? '';
      if (!/^[0-9a-f]{40}$/.test(options.fastBase)) throw new Error('Fast base requires a full 40-character commit SHA');
    }
    else if (value === '--rollback' && !options.rollback) {
      options.rollback = argv[++index] ?? '';
      if (!/^[0-9a-f]{7,64}$/.test(options.rollback)) throw new Error('Rollback requires a production commit SHA');
    }
    else if (value.startsWith('-') || options.packagePath) throw new Error(`Unexpected argument: ${value}`);
    else options.packagePath = value;
  }
  if (Boolean(options.packagePath) === Boolean(options.rollback) ||
      (options.verifyOnly && (options.rollback || options.push || (options.fastBase && !options.fastTransport))) ||
      (options.rollback && (options.fastTransport || options.fastBase))) {
    throw new Error('Usage: node deploy/aliyun/stage-production.mjs <cloud-package-directory> [--push | --verify-only] [--fast-transport] [--fast-base <production-commit>]\n' +
      '   or: node deploy/aliyun/stage-production.mjs --rollback <production-commit> [--push]');
  }
  // Existing read-only checks need no baseline checkout unless the caller
  // asks for a fast transport estimate. Normal releases always include it.
  return { ...options, fastTransport: options.fastTransport === true || (!options.rollback && !options.verifyOnly) };
}

function releaseReport(release, manifest) {
  return { build: release.build, files: release.files.length, sha256: sha256(manifest), worktree };
}

function stagePaths(command, paths) {
  // Batches avoid the Windows process command-line length limit on a large update.
  for (let index = 0; index < paths.length; index += 100) {
    git(worktree, [...command, '--', ...paths.slice(index, index + 100)]);
  }
}

async function stage({ packagePath, rollback, push, verifyOnly, fastTransport, fastBase: fastBaseCommit }) {
  const staged = packagePath ? await readPackage(packagePath) : null;
  const fastBase = fastTransport ? await baselineHashes() : null;
  const { blobs, compressedBytes } = fastTransport
    ? await planFastGitObjects(staged.release, staged.sources, fastMirrorExclusions(fastBase, fastBaseCommit))
    : { blobs: new Map(), compressedBytes: 0 };
  const fastReport = fastTransport ? { fastObjects: blobs.size, fastCompressedBytes: compressedBytes } : {};
  if (verifyOnly) return { ...releaseReport(staged.release, releaseBytes(staged.release)), ...fastReport, verifiedOnly: true };
  const stat = await fs.lstat(runtime);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('The repository runtime directory is redirected');
  await fs.mkdir(lock);
  try {
    await prepareWorktree();
    const release = rollback ? rollbackRelease(rollback) : staged.release;
    const manifest = releaseBytes(release);
    const report = releaseReport(release, manifest);
    const base = fastBase ?? await baselineHashes();
    const previousCommit = gitRef(`refs/heads/${branch}`);
    const previous = previousCommit ? git(worktree, ['show', 'HEAD:release.json']) : null;
    if (!previous && report.sha256 !== baselineReleaseSha) {
      throw new Error(`Stage the exact ${baselineBuild} baseline before a new build`);
    }
    if (previous && previous !== manifest && JSON.parse(previous).build === release.build) {
      throw new Error('Choose a new build ID for changed release files');
    }
    const retained = objectPointers();
    const missing = new Map();
    for (const row of release.files) {
      const existing = retained.get(row.sha256) ?? base.get(row.sha256);
      if (existing === undefined) missing.set(row.sha256, row.bytes);
      else if (existing !== row.bytes) throw new Error(`Object size mismatch for ${row.sha256}`);
    }

    if (rollback && missing.size) {
      throw new Error('Rollback manifest depends on missing production objects');
    }
    const metadata = ['.gitattributes', 'release.json'];
    const createdObjects = [];
    const previousFast = new Set(git(worktree, ['ls-files', '-z', fastGitDirectory]).split('\0').filter(Boolean));
    for (const relative of previousFast) {
      const name = relative.slice(fastGitDirectory.length + 1);
      if (relative !== `${fastGitDirectory}/${name}` || !name.endsWith('.gz') || !shaPattern.test(name.slice(0, -3))) {
        throw new Error('Unexpected tracked path under fast Git transport: ' + relative);
      }
    }
    try {
      if (missing.size) await fs.mkdir(path.join(worktree, 'objects'), { recursive: true });
      for (const [hash, bytes] of missing) {
        const relative = `objects/${hash}`;
        const destination = path.join(worktree, relative);
        const placeholder = await fs.open(destination, 'wx');
        createdObjects.push(relative);
        await placeholder.close();
        await fs.copyFile(staged.sources.get(hash), destination);
        if ((await fs.stat(destination)).size !== bytes || await digest(destination) !== hash) {
          throw new Error(`Source changed while staging ${relative}`);
        }
      }
      if (blobs.size) await fs.mkdir(path.join(worktree, fastGitDirectory), { recursive: true });
      for (const [relative, bytes] of blobs) {
        const destination = path.join(worktree, relative);
        if (previousFast.has(relative)) {
          if (!(await fs.readFile(await regularFile(worktree, relative))).equals(bytes)) {
            await fs.writeFile(destination, bytes);
          }
        } else {
          const handle = await fs.open(destination, 'wx');
          createdObjects.push(relative);
          try { await handle.writeFile(bytes); }
          finally { await handle.close(); }
        }
      }
      await fs.writeFile(path.join(worktree, metadata[0]), lfsAttributes + (blobs.size ? fastGitAttributes : ''));
      await fs.writeFile(path.join(worktree, metadata[1]), manifest);
      stagePaths(['rm'], [...previousFast].filter(relative => !blobs.has(relative)));
      stagePaths(['add'], [...new Set([...metadata, ...createdObjects, ...blobs.keys()])]);
      for (const relative of blobs.keys()) {
        const regularBlob = git(worktree, ['hash-object', '--no-filters', '--', relative]).trim();
        if (git(worktree, ['rev-parse', ':' + relative]).trim() !== regularBlob) {
          throw new Error('Fast transport must remain an ordinary Git blob: ' + relative);
        }
      }
      const pointers = objectPointers();
      for (const [hash, bytes] of missing) {
        if (pointers.get(hash) !== bytes) throw new Error(`Git did not stage the expected LFS pointer for ${hash}`);
      }
      if (git(worktree, ['diff', '--cached', '--name-only']).trim()) {
        git(worktree, ['commit', '-m', `release: ${rollback ? 'restore' : 'stage'} ${release.build}`]);
      }
    } catch (error) {
      // Preserve a completed commit if a later step failed. The next run can retry pushing it.
      if (gitRef(`refs/heads/${branch}`) === previousCommit) {
        if (previousCommit) {
          git(worktree, ['reset', '--mixed', '--quiet', previousCommit]);
          stagePaths(['restore', '--source', previousCommit, '--worktree'], [...metadata, ...previousFast]);
        } else {
          stagePaths(['rm', '--cached', '--quiet', '--force', '--ignore-unmatch'], [...metadata, ...createdObjects]);
          for (const relative of metadata) await fs.rm(path.join(worktree, relative), { force: true });
        }
        for (const relative of createdObjects) await fs.rm(path.join(worktree, relative), { force: true });
      }
      throw error;
    }
    const commit = git(worktree, ['rev-parse', 'HEAD']).trim();
    if (push) {
      git(worktree, ['push', 'origin', `HEAD:refs/heads/${branch}`], true);
      const remote = git(worktree, ['ls-remote', '--exit-code', 'origin', `refs/heads/${branch}`]).split('\t')[0];
      if (remote !== commit) throw new Error('Remote production branch differs after push');
    }
    return {
      ...report, commit, pushed: push,
      ...fastReport,
      newObjects: missing.size,
      newObjectBytes: [...missing.values()].reduce((sum, bytes) => sum + bytes, 0),
    };
  } finally {
    await fs.rmdir(lock);
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const report = await stage(parseStageArgs(process.argv.slice(2)));
    console.log(JSON.stringify(report, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
