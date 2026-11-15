import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const WORKSPACE = fileURLToPath(new URL('../', import.meta.url));
const NODE = 'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe';
const SOURCE_DIRS = ['src', 'tests', 'tools', 'dev', 'public'];
const PROTECTED = [
  { file: 'docs/下次改版清单-佩罗娜幽灵.md', restore: false },
  { file: 'docs/下次改版问题清单.md', restore: false },
  { file: 'output/J-backup-staging-refresh-03.log', restore: false },
  { file: 'output/world-v1-seasonal-instance-cpu-verification.json', restore: false },
  { file: 'output/indoor-g-handoff-verification.json', restore: true },
  { file: 'output/indoor-games-g-server-verification.json', restore: true },
  { file: 'output/template-texture-sharing-verification.json', restore: true },
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const stamp = () => new Date().toISOString().replace(/[-:.]/g, '') + '-' + process.pid + '-' + randomBytes(3).toString('hex');
const json = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
function inside(root, relative) {
  const target = path.resolve(root, relative), rel = path.relative(root, target);
  if (!rel || rel.startsWith('..' + path.sep) || rel === '..' || path.isAbsolute(rel)) throw Error('Path leaves named workspace: ' + relative);
  return target;
}
function read(root, file) {
  const full = inside(root, file);
  if (!fs.existsSync(full)) return { file, exists: false };
  if (!fs.lstatSync(full).isFile()) throw Error('Expected a regular file, not a symlink/directory: ' + file);
  const bytes = fs.readFileSync(full); return { file, exists: true, bytes: bytes.length, sha256: hash(bytes) };
}
function snapshot(root) {
  const rows = [];
  function visit(relative) {
    const full = inside(root, relative), stat = fs.lstatSync(full);
    if (stat.isSymbolicLink()) { const target = fs.readlinkSync(full); rows.push({ file: relative, type: 'symlink', target, sha256: hash(target) }); }
    else if (stat.isDirectory()) for (const name of fs.readdirSync(full).sort()) visit(relative + '/' + name);
    else if (stat.isFile()) rows.push({ ...read(root, relative), type: 'file' });
    else throw Error('Unsupported source entry: ' + relative);
  }
  for (const directory of SOURCE_DIRS) { if (!fs.existsSync(inside(root, directory))) throw Error('Missing source directory: ' + directory); visit(directory); }
  for (const name of fs.readdirSync(root).sort()) if (/^(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$/.test(name)) visit(name);
  return { observedAt: new Date().toISOString(), files: rows.sort((a, b) => a.file.localeCompare(b.file)) };
}
function differences(before, after) {
  const a = new Map(before.files.map(row => [row.file, row])), b = new Map(after.files.map(row => [row.file, row]));
  return [...new Set([...a.keys(), ...b.keys()])].sort().flatMap(file => {
    const old = a.get(file), current = b.get(file);
    return old?.sha256 === current?.sha256 && old?.type === current?.type ? [] : [{ file, change: !old ? 'added' : !current ? 'deleted' : 'changed', before: old ?? null, after: current ?? null }];
  });
}
function countsFromTap(text) {
  const result = {};
  for (const key of ['tests', 'suites', 'pass', 'fail', 'cancelled', 'skipped', 'todo', 'duration_ms']) {
    const matches = [...text.matchAll(new RegExp('^# ' + key + ' ([0-9]+(?:\\.[0-9]+)?)\\s*$', 'gm'))];
    result[key] = matches.length ? Number(matches.at(-1)[1]) : null;
  }
  return result;
}
function testFiles(root) {
  // Match the existing package script's tests/*.test.mjs scope, without shell glob expansion.
  return fs.readdirSync(inside(root, 'tests')).filter(name => name.endsWith('.test.mjs')).sort().map(name => inside(root, 'tests/' + name));
}

export async function runProtected(root, { timeoutMs = 600_000 } = {}) {
  root = fs.realpathSync(root);
  if (!fs.statSync(NODE).isFile()) throw Error('Fixed Node executable is missing');
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw Error('Positive timeout required');
  const output = inside(root, 'output'); fs.mkdirSync(output, { recursive: true });
  if (fs.realpathSync(output) !== output) throw Error('Refuse a redirected output directory');
  const runDir = inside(root, 'output/K3-regression-' + stamp()); fs.mkdirSync(runDir);
  const errors = [], protectedRows = [], originals = new Map(), summary = { startedAt: new Date().toISOString(), root, runDir, node: NODE, concurrency: 4, timeoutMs, child: null, timedOut: false, interrupted: null, errors };
  let before = null, child = null, timer = null, terminating = false;
  const stop = reason => {
    if (!child || child.exitCode !== null || child.signalCode !== null || terminating) return;
    terminating = true;
    const record = { requestedAt: new Date().toISOString(), reason, ownedPid: child.pid };
    if (process.platform === 'win32') {
      // Only this runner's own still-live Node child tree; never a port/process-name search.
      const killed = spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, encoding: 'utf8', timeout: 15_000, maxBuffer: 1024 * 1024 });
      record.exitCode = killed.status; record.signal = killed.signal; record.stdout = killed.stdout; record.stderr = killed.stderr; record.error = killed.error?.message ?? null;
      if (killed.status !== 0 && child.exitCode === null) child.kill('SIGTERM');
    } else { record.killRequested = child.kill('SIGTERM'); }
    summary.termination = record;
  };
  const onInterrupt = signal => { summary.interrupted = signal; stop(signal); };
  const onInt = () => onInterrupt('SIGINT'), onTerm = () => onInterrupt('SIGTERM');
  process.on('SIGINT', onInt); process.on('SIGTERM', onTerm);
  try {
    for (const entry of PROTECTED) {
      const original = read(root, entry.file); if (!original.exists) throw Error('Protected original is missing: ' + entry.file);
      const bytes = fs.readFileSync(inside(root, entry.file)); originals.set(entry.file, bytes);
      if (hash(bytes) !== original.sha256) throw Error('Protected original changed while backing up: ' + entry.file);
      const backup = inside(runDir, 'originals/' + entry.file); fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.writeFileSync(backup, bytes, { flag: 'wx' });
      protectedRows.push({ ...entry, before: original, backup: path.relative(root, backup).replaceAll('\\', '/') });
    }
    json(inside(runDir, 'protected-before.json'), protectedRows);
    before = snapshot(root); json(inside(runDir, 'sources-before.json'), before);
    const files = testFiles(root); if (!files.length) throw Error('No test files discovered');
    if (summary.interrupted) throw Error('Interrupted before the test child was started');
    summary.testFiles = files.map(file => path.relative(root, file).replaceAll('\\', '/'));
    const args = ['--test', '--test-concurrency=4', '--test-reporter=tap', ...files]; summary.command = { executable: NODE, args, cwd: root };
    const descriptors = Object.fromEntries(['node-test.log', 'stdout.log', 'stderr.log'].map(name => [name, fs.openSync(inside(runDir, name), 'wx')]));
    try {
      summary.child = await new Promise(resolve => {
        child = spawn(NODE, args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', NODE_DISABLE_COLORS: '1' } });
        summary.ownedPid = child.pid ?? null;
        const save = (name, bytes) => { try { fs.writeSync(descriptors[name], bytes); fs.writeSync(descriptors['node-test.log'], bytes); } catch (error) { errors.push({ where: 'child-log', message: error.message }); stop('log write failure'); } };
        child.stdout.on('data', bytes => save('stdout.log', bytes));
        child.stderr.on('data', bytes => save('stderr.log', bytes));
        let spawnError = null; child.on('error', error => { spawnError = { message: error.message, code: error.code }; });
        child.on('close', (exitCode, signal) => resolve({ exitCode, signal, spawnError, closedAt: new Date().toISOString() }));
        timer = setTimeout(() => { summary.timedOut = true; stop('timeout'); }, timeoutMs);
      });
    } finally { clearTimeout(timer); for (const fd of Object.values(descriptors)) fs.closeSync(fd); }
    summary.counts = countsFromTap(fs.readFileSync(inside(runDir, 'stdout.log'), 'utf8'));
  } catch (error) { errors.push({ where: 'run', message: error.message, stack: error.stack }); }
  finally {
    clearTimeout(timer); process.off('SIGINT', onInt); process.off('SIGTERM', onTerm);
    // Archive every known automatic output BEFORE restoring only these three paths.
    for (const row of protectedRows) {
      let generatedBytes = null;
      try {
        row.afterTest = read(root, row.file);
        if (row.afterTest.exists && (row.restore || row.afterTest.sha256 !== row.before.sha256)) {
          generatedBytes = fs.readFileSync(inside(root, row.file));
          const file = inside(runDir, (row.restore ? 'generated-reports/' : 'unexpected-protected-after/') + row.file);
          fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, generatedBytes, { flag: 'wx' });
          row.generatedOrUnexpectedCopy = path.relative(root, file).replaceAll('\\', '/');
        }
      } catch (error) {
        errors.push({ where: 'archive-generated', file: row.file, message: error.message });
        if (generatedBytes) row.generatedReportFallbackBase64 = generatedBytes.toString('base64');
      }
      try {
        if (row.restore) {
          const full = inside(root, row.file);
          if (fs.realpathSync(output) !== output || fs.existsSync(full) && !fs.lstatSync(full).isFile()) throw Error('Refuse unexpected report directory/symlink redirection');
          fs.writeFileSync(full, originals.get(row.file));
        }
        row.final = read(root, row.file); row.originalBytesPreserved = row.final.exists && row.final.sha256 === row.before.sha256 && row.final.bytes === row.before.bytes;
        if (!row.originalBytesPreserved) errors.push({ where: 'protected-file', file: row.file, message: 'Original bytes differ; this path was not silently rolled back.' });
      } catch (error) { errors.push({ where: 'restore-or-verify', file: row.file, message: error.message }); }
    }
    summary.protected = protectedRows;
    try { const after = snapshot(root); json(inside(runDir, 'sources-after.json'), after); summary.sourceDifferences = before ? differences(before, after) : null; } catch (error) { errors.push({ where: 'source-after', message: error.message }); }
    summary.allCountsPresent = !!summary.counts && Object.values(summary.counts).every(Number.isFinite);
    summary.sourcesUnchanged = Array.isArray(summary.sourceDifferences) && summary.sourceDifferences.length === 0;
    summary.sevenOriginalsUnchanged = protectedRows.length === 7 && protectedRows.every(row => row.originalBytesPreserved);
    summary.passed = summary.child?.exitCode === 0 && !summary.child.spawnError && !summary.timedOut && !summary.interrupted && !errors.length
      && summary.allCountsPresent && summary.counts.tests === summary.counts.pass && !summary.counts.fail && !summary.counts.cancelled && !summary.counts.skipped && !summary.counts.todo
      && summary.sourcesUnchanged && summary.sevenOriginalsUnchanged;
    // Keep the actual child exit/signal above. A separate nonzero runner code also exposes guard failures with a child exit0.
    summary.runnerExitCode = summary.passed ? 0 : summary.interrupted === 'SIGINT' ? 130 : summary.interrupted ? 143 : summary.timedOut ? 124 : Number.isInteger(summary.child?.exitCode) && summary.child.exitCode > 0 && summary.child.exitCode < 256 ? summary.child.exitCode : 1;
    summary.finishedAt = new Date().toISOString(); summary.policy = 'No skipped/todo/cancelled tests qualify as a complete pass. Child code/signal remain verbatim. Unknown source/immutable-file changes are preserved and reported, never restored. No automatic retry.';
    json(inside(runDir, 'summary.json'), summary);
  }
  return summary;
}

async function selfCheck() {
  const root = inside(WORKSPACE, 'output/K3-regression-runner-selfcheck-' + stamp()); fs.mkdirSync(root, { recursive: true });
  for (const dir of [...SOURCE_DIRS, 'docs', 'output']) fs.mkdirSync(inside(root, dir));
  for (const row of PROTECTED) fs.writeFileSync(inside(root, row.file), Buffer.from('ORIGINAL ' + row.file + '\u0000\r\n\u00ff', 'utf8'));
  fs.writeFileSync(inside(root, 'package.json'), '{"type":"module"}\n'); fs.writeFileSync(inside(root, 'package-lock.json'), '{}\n');
  fs.writeFileSync(inside(root, 'src/probe.js'), 'export const original=true;\n');
  const writes = PROTECTED.filter(row => row.restore).map(row => `fs.writeFileSync(${JSON.stringify(row.file)},'NEW REPORT');`).join('\n');
  const prefix = "import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';\n";
  fs.writeFileSync(inside(root, 'tests/probe.test.mjs'), prefix + `test('fixture writes known reports',()=>{${writes}assert.ok(true);});\n`);
  const passed = await runProtected(root, { timeoutMs: 10_000 }); assert.equal(passed.passed, true); assert.equal(passed.child.exitCode, 0); assert.equal(passed.counts.pass, 1);
  for (const row of passed.protected.filter(row => row.restore)) assert.notEqual(row.afterTest.sha256, row.before.sha256);
  fs.writeFileSync(inside(root, 'tests/probe.test.mjs'), prefix + `test('fixture fails and changes an unknown source',()=>{${writes}fs.writeFileSync('src/probe.js','UNEXPECTED SOURCE');assert.fail('intentional fixture failure');});\n`);
  const failed = await runProtected(root, { timeoutMs: 10_000 }); assert.equal(failed.passed, false); assert.equal(failed.child.exitCode, 1); assert.equal(failed.runnerExitCode, 1); assert.equal(failed.sevenOriginalsUnchanged, true); assert.equal(failed.sourcesUnchanged, false); assert.equal(fs.readFileSync(inside(root, 'src/probe.js'), 'utf8'), 'UNEXPECTED SOURCE');
  fs.writeFileSync(inside(root, 'tests/probe.test.mjs'), prefix + `test('fixture timeout',async()=>{${writes}await new Promise(()=>{setInterval(()=>{},1000);});});\n`);
  const timeout = await runProtected(root, { timeoutMs: 1000 }); assert.equal(timeout.passed, false); assert.equal(timeout.timedOut, true); assert.equal(timeout.runnerExitCode, 124); assert.equal(timeout.sevenOriginalsUnchanged, true);
  const report = { checkedAt: new Date().toISOString(), scope: 'Tiny owned fixture workspace only; the actual game suite and seven real originals were never run or modified.', root, normal: passed.runDir, failure: failed.runDir, timeout: timeout.runDir, checks: ['real built-in Node test success and full TAP counts', 'known three report copies retained then byte-restored', 'real failure exit1 retained', 'unknown source edit detected and not restored', 'real timeout124 exposed with raw child exit/signal', 'seven fixture originals preserved'], passed: true };
  json(inside(root, 'self-check.json'), report); return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-check')) console.log(JSON.stringify(await selfCheck()));
  else { const summary = await runProtected(WORKSPACE); console.log(JSON.stringify({ summary: path.join(summary.runDir, 'summary.json'), passed: summary.passed, child: summary.child, counts: summary.counts, runnerExitCode: summary.runnerExitCode })); process.exitCode = summary.runnerExitCode; }
}
