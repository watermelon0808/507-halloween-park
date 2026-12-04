"""Pull immutable game releases from GitHub. Runs on the Alibaba Cloud host."""
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import urllib.request
import zlib
from pathlib import Path

ROOT = Path('/srv/twilight-park')
OPS = ROOT / 'ops' / 'production'
RELEASES = ROOT / 'releases'
BASE = RELEASES / '20261119S2-domain-20261124'
REPO = OPS / 'repository'
NODE = ROOT / 'runtime/node-v24.22.3-linux-x64/bin/node'
NPM = NODE.parent.parent / 'lib/node_modules/npm/bin/npm-cli.js'
LIVE = 'https://denghaonan.cn'
PRIVATE_ORIGIN = 'http://127.0.0.1:18805'
STATE = OPS / 'state.json'
TRANSACTION = OPS / 'switch.json'
HEX = re.compile(r'^[a-f0-9]{64}$')
COMMIT = re.compile(r'^[a-f0-9]{40}$')
PATH = re.compile(r'^[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*$')
LAYOUT = re.compile(r'^assets/production/world-v1/regions/(academy|ancient|anime|common|forest|ocean|sky|underground)/layout\.json$')
REQUIRED = {'package.json', 'package-lock.json', 'world-v1-server.mjs', 'public/world-v1.html',
            'assets/world-v1/world.json', 'src/world-v1/client.js', 'src/world-v1/world.css'}
FAST_TREE = 'fast-transfer-v1'
FAST_BLOB = re.compile(rb'100644 blob [a-f0-9]{40} +([0-9]+)\tfast-transfer-v1/([a-f0-9]{64})\.gz')
FAST_MAX_OBJECTS = 64
FAST_MAX_OBJECT_BYTES = 64 * 1024 * 1024
FAST_MAX_RAW = 128 * 1024 * 1024
FAST_MAX_COMPRESSED = 32 * 1024 * 1024
GIT_NETWORK_TIMEOUT = 120
LFS_FETCH_BUDGET = 420


def command(args, **options):
    return subprocess.check_output([str(arg) for arg in args], **options)


def git_transport(args, env, timeout):
    argv = [str(arg) for arg in args]
    if os.name != 'posix':
        return command(argv, env=env, timeout=timeout)
    with subprocess.Popen(argv, env=env, stdout=subprocess.PIPE, start_new_session=True) as process:
        try:
            output, _ = process.communicate(timeout=timeout)
        except subprocess.TimeoutExpired as error:
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                process.communicate(timeout=10)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.communicate()
            raise RuntimeError('Git transfer reached its time limit. The current release is retained.') from error
        if process.returncode:
            raise subprocess.CalledProcessError(process.returncode, argv, output=output)
        return output


def git(*args, timeout=None):
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', GIT_LFS_SKIP_SMUDGE='1',
               GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15 '
               '-o ServerAliveInterval=15 -o ServerAliveCountMax=2 -o IdentitiesOnly=yes '
               '-o StrictHostKeyChecking=yes -o HostKeyAlgorithms=ssh-ed25519 '
               '-o UserKnownHostsFile={} -i {}'.format(OPS / 'known_hosts', OPS / 'deploy-key'))
    argv = ['git', '-C', REPO, '-c', 'core.hooksPath=/dev/null']
    if args[:2] == ('lfs', 'fetch'):
        argv.extend(['-c', 'lfs.activitytimeout=45', '-c', 'lfs.transfer.maxretries=2'])
        return git_transport(argv + list(args), env, timeout or LFS_FETCH_BUDGET)
    if args[0] in ('fetch', 'ls-remote'):
        return git_transport(argv + list(args), env, GIT_NETWORK_TIMEOUT)
    return command(argv + list(args), env=env, timeout=30)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def load(file):
    return json.loads(file.read_text(encoding='utf-8'))


def write(file, data):
    temporary = file.with_suffix('.next')
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    os.replace(str(temporary), str(file))


def sha(file):
    digest = hashlib.sha256()
    with file.open('rb') as handle:
        for data in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(data)
    return digest.hexdigest()


def valid_path(name):
    if not isinstance(name, str) or not PATH.fullmatch(name) or any(p.startswith('.') or p == 'node_modules' for p in name.split('/')):
        return False
    if name in ('package.json', 'package-lock.json') or re.fullmatch(r'(world-v1-)?server\.mjs(\.(gz|br))?', name):
        return True
    if re.fullmatch(r'assets/world-v1/visitor-photo/(face_landmarker\.task|(LICENSE|NOTICE)\.txt|wasm/vision_wasm_(nosimd_)?internal\.wasm)(\.(br|gz))?', name):
        return True
    return bool((name.startswith(('public/', 'src/', 'assets/world-v1/', 'assets/park/')) or LAYOUT.fullmatch(name))
                and re.search(r'\.(html|css|js|mjs|json|glb|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf|mp3|ogg|m4a|wav|mp4|webm)(\.(br|gz))?$', name))


def manifest(data):
    require(data.get('schema') == 1 and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,63}', data.get('build', '')), 'Invalid release manifest version or build')
    entries = data.get('files', [])
    require(isinstance(entries, list) and 0 < len(entries) <= 10000, 'Invalid release file count')
    names = set()
    for row in entries:
        name = row.get('file')
        require(valid_path(name) and name.casefold() not in names, 'Invalid or duplicate release path: {}'.format(name))
        require(isinstance(row.get('bytes'), int) and row['bytes'] >= 0 and HEX.fullmatch(row.get('sha256', '')), 'Invalid file hash or size')
        names.add(name.casefold())
    require(REQUIRED <= names, 'Release is missing a required game file')
    return entries


def release(name):
    require(isinstance(name, str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,79}', name), 'Invalid release directory')
    target = RELEASES / name
    require(target.is_dir() and not target.is_symlink(), 'Retained release does not exist: {}'.format(name))
    return target


def current():
    active = (ROOT / 'current').resolve()
    require(active.parent == RELEASES, 'The active release is outside the release directory')
    return release(active.name)


def rows_for(folder):
    if folder == BASE:
        base = load(folder / 'cloud-deployment.json')
        return manifest({'schema': 1, 'build': base['build'], 'files': base['payloads']})
    return manifest(load(folder / '.deploy-release.json'))


def compare_file(file, row):
    return file.is_file() and not file.is_symlink() and file.stat().st_size == row['bytes'] and sha(file) == row['sha256']


def seed_fast_blob(payload, destination, row):
    # Cache paths use only a manifest SHA. Validate the parent chain before
    # creating any files and publish an object only after verifying raw bytes.
    cache = REPO / '.git' / 'lfs'
    for directory in (cache, cache / 'objects', destination.parent.parent, destination.parent):
        directory.mkdir(exist_ok=True)
        require(directory.is_dir() and not directory.is_symlink(), 'Unexpected LFS cache directory')
    fd, temporary = tempfile.mkstemp(prefix='.fast-', dir=str(destination.parent))
    try:
        digest = hashlib.sha256()
        count = 0
        with os.fdopen(fd, 'wb') as output, gzip.GzipFile(fileobj=io.BytesIO(payload)) as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b''):
                count += len(block)
                require(count <= row['bytes'], 'Fast Git object exceeds declared bytes')
                digest.update(block)
                output.write(block)
        require(count == row['bytes'] and digest.hexdigest() == row['sha256'], 'Fast Git object does not match its SHA256')
        os.replace(temporary, str(destination))
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def seed_fast_git(commit, pending, cache_paths):
    if not pending:
        return set()
    tree = git('ls-tree', '-r', '-l', '-z', commit, '--', FAST_TREE + '/')
    entries = tree.rstrip(b'\0').split(b'\0') if tree else []
    if len(entries) > FAST_MAX_OBJECTS:
        print('Fast Git transport exceeds object limit. Using Git LFS.', flush=True)
        return set()
    loaded_raw = 0
    loaded_compressed = 0
    seeded = set()
    for entry in entries:
        match = FAST_BLOB.fullmatch(entry)
        if not match:
            continue
        size = int(match[1])
        oid = match[2].decode('ascii')
        row = pending.get(oid)
        if not row or not 0 < row['bytes'] <= FAST_MAX_OBJECT_BYTES or not 0 < size <= FAST_MAX_COMPRESSED:
            continue
        if loaded_raw + row['bytes'] > FAST_MAX_RAW or loaded_compressed + size > FAST_MAX_COMPRESSED:
            continue
        loaded_raw += row['bytes']
        loaded_compressed += size
        try:
            payload = git('cat-file', 'blob', '{}:{}/{}.gz'.format(commit, FAST_TREE, oid))
            require(len(payload) == size, 'Fast Git object length differs from Git tree')
            seed_fast_blob(payload, cache_paths[oid], row)
            seeded.add(oid)
        except (subprocess.CalledProcessError, OSError, RuntimeError, EOFError, zlib.error) as error:
            print('Fast Git object {}: {}. Using Git LFS.'.format(oid[:12], error), flush=True)
    return seeded


def fetch_missing(commit, missing):
    cache_paths = {}
    for key, row in missing.items():
        # Preserve the immutable LFS reference even when bytes are locally
        # available or delivered as an ordinary Git blob.
        pointer = git('show', '{}:objects/{}'.format(commit, key)).decode('ascii')
        require(pointer == 'version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize {}\n'.format(key, row['bytes']),
                'Missing or inconsistent LFS pointer for ' + row['file'])
        cache_paths[key] = REPO / '.git' / 'lfs' / 'objects' / key[:2] / key[2:4] / key
    pending = {key: row for key, row in missing.items() if not compare_file(cache_paths[key], row)}
    fast = seed_fast_git(commit, pending, cache_paths)
    keys = [key for key in pending if key not in fast]
    lfs_deadline = time.monotonic() + LFS_FETCH_BUDGET
    for offset in range(0, len(keys), 40):
        include = ','.join('objects/' + key for key in keys[offset:offset + 40])
        remaining = lfs_deadline - time.monotonic()
        require(remaining > 0, 'Git LFS transfer reached its time limit. The current release is retained.')
        output = git('lfs', 'fetch', '--include=' + include, '--exclude=', 'origin', commit, timeout=remaining)
        sys.stdout.write(output.decode('utf-8', 'replace'))
    return cache_paths, keys, len(fast), len(missing) - len(pending)


def prepare(commit, data):
    entries = manifest(data)
    target = RELEASES / commit
    if target.exists():
        require(load(target / '.deploy-release.json') == data, 'Existing immutable release manifest differs')
        for row in entries:
            require(compare_file(target / row['file'], row), 'Retained candidate failed file verification: ' + row['file'])
        return target
    active = current()
    existing = {}
    active_rows = {row['file']: row for row in rows_for(active)}
    entry_rows = {row['file']: row for row in entries}
    # S2 stays pinned and is the common base for future production manifests.
    sources = [(active, active_rows.values())]
    if active != BASE:
        sources.append((BASE, rows_for(BASE)))
    for folder, rows in sources:
        for row in rows:
            if row['sha256'] not in existing:
                existing[row['sha256']] = folder / row['file']
    missing = {}
    for row in entries:
        key = row['sha256']
        file = existing.get(key)
        if file and compare_file(file, row):
            continue
        missing[key] = row
    cached, lfs_keys, seeded, reused = fetch_missing(commit, missing)
    existing.update(cached)
    with tempfile.TemporaryDirectory(prefix='.candidate-', dir=str(RELEASES)) as temp:
        stage = Path(temp) / 'release'
        stage.mkdir(mode=0o755)
        for row in entries:
            source = existing[row['sha256']]
            require(compare_file(source, row), 'Payload verification failed: ' + row['file'])
            destination = stage / row['file']
            destination.parent.mkdir(parents=True, exist_ok=True)
            if RELEASES in source.parents:
                os.link(str(source), str(destination))
            else:
                shutil.copy2(str(source), str(destination))
                destination.chmod(0o644)
        # Validate retained compressed bytes against the exact content they represent.
        for row in entries:
            name = row['file']
            if name.endswith(('.gz', '.br')):
                file = stage / name
                plain = stage / name[:-3]
                require(plain.is_file(), 'Compressed sidecar has no original: ' + name)
                verify_encoding = ('const fs=require("fs"),z=require("zlib"),c=require("crypto");'
                                   'const [file,sha]=process.argv.slice(1);'
                                   'const decode=file.endsWith(".br")?z.createBrotliDecompress():z.createGunzip();'
                                   'const h=c.createHash("sha256");fs.createReadStream(file).pipe(decode);'
                                   'decode.on("data",b=>h.update(b));decode.on("end",()=>{if(h.digest("hex")!==sha)process.exitCode=1});')
                original_hash = entry_rows[name[:-3]]['sha256']
                if (active_rows.get(name, {}).get('sha256') != row['sha256'] or
                        active_rows.get(name[:-3], {}).get('sha256') != original_hash):
                    command([NODE, '-e', verify_encoding, file, original_hash], timeout=90)
                if file.stat().st_mtime_ns < plain.stat().st_mtime_ns:
                    replacement = file.with_name(file.name + '.next')
                    shutil.copyfile(str(file), str(replacement))
                    os.utime(str(replacement), ns=(plain.stat().st_atime_ns, plain.stat().st_mtime_ns))
                    os.replace(str(replacement), str(file))
        if all(sha(stage / name) == sha(active / name) for name in ('package.json', 'package-lock.json')):
            (stage / 'node_modules').symlink_to((active / 'node_modules').resolve(), target_is_directory=True)
        else:
            print(command([NODE, NPM, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', ROOT / 'npm-cache'],
                          cwd=str(stage), env=dict(os.environ, PATH=str(NODE.parent) + ':/usr/bin:/bin'), timeout=600).decode())
        write(stage / '.deploy-release.json', data)
        require(json.loads((stage / 'assets/world-v1/world.json').read_text(encoding='utf-8-sig'))['build'] == data['build'], 'World and manifest builds differ')
        # The scratch directory must be traversable by the game service only after staging is complete.
        os.rename(str(stage), str(target))
    print('Prepared {} files. {} Fast Git objects, {} cached. {} payload hashes required from LFS ({} bytes).'.format(
        len(entries), seeded, reused, len(lfs_keys), sum(missing[key]['bytes'] for key in lfs_keys)), flush=True)
    return target


def wait_ready(origin):
    for _ in range(60):
        try:
            with urllib.request.urlopen(origin + '/api/world', timeout=4) as response:
                require(response.status == 200, 'Game API not ready')
                return
        except (OSError, RuntimeError):
            time.sleep(1)
    raise RuntimeError('Game API never became ready at ' + origin)


def verify(origin, folder):
    wait_ready(origin)
    print(command([NODE, OPS / 'verify-release.mjs', origin, folder], timeout=160).decode('utf-8'), flush=True)


def check_candidate(folder):
    unit = 'twilight-park-candidate.service'
    subprocess.run(['systemctl', 'stop', unit], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(['systemctl', 'reset-failed', unit], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    command(['systemd-run', '--unit=' + unit, '--property=User=twilight-park', '--property=Group=twilight-park',
             '--property=WorkingDirectory=' + str(folder),
             '--property=NoNewPrivileges=yes', '--property=ProtectSystem=strict', '--property=ProtectHome=yes',
             '--property=PrivateTmp=yes', '--property=MemoryMax=750M', '--property=TimeoutStopSec=10s',
             '--setenv=NODE_ENV=production', '--setenv=WORLD_V1_HOST=127.0.0.1', '--setenv=WORLD_V1_PORT=18805',
             NODE, folder / 'world-v1-server.mjs'], timeout=30)
    try:
        verify(PRIVATE_ORIGIN, folder)
    finally:
        command(['systemctl', 'stop', unit], timeout=25)


def point(link, folder):
    temporary = ROOT / ('.' + link + '.next')
    if temporary.is_symlink():
        temporary.unlink()
    temporary.symlink_to(folder, target_is_directory=True)
    os.replace(str(temporary), str(ROOT / link))


def start_active(folder):
    point('current', folder)
    command(['systemctl', 'restart', 'twilight-park.service'], timeout=50)
    verify(LIVE, folder)


def recover():
    if not TRANSACTION.exists():
        return
    transaction = load(TRANSACTION)
    target = release(transaction['from'])
    state = load(STATE) if STATE.exists() else {}
    if state.get('active') == transaction['to'] and current().name == transaction['to']:
        TRANSACTION.unlink()
        return
    start_active(target)
    TRANSACTION.unlink()
    print('Recovered previous release ' + target.name, flush=True)


def switch(folder, state, commit):
    state = {key: value for key, value in state.items() if key != 'rejected'}
    old = current()
    check_candidate(folder)
    if folder == old:
        verify(LIVE, folder)
        write(STATE, dict(state, active=folder.name, handled=commit))
        return
    write(TRANSACTION, {'from': old.name, 'to': folder.name, 'commit': commit})
    try:
        start_active(folder)
        point('previous', old)
        write(STATE, dict(state, active=folder.name, previous=old.name, handled=commit))
    except Exception:
        recover()
        raise
    TRANSACTION.unlink()
    print('Activated release ' + folder.name, flush=True)


def update(state, expected_commit=None):
    git('fetch', '--no-tags', '--depth=1', 'origin', 'refs/heads/production')
    commit = git('rev-parse', 'FETCH_HEAD').decode().strip()
    require(COMMIT.fullmatch(commit), 'Invalid production commit')
    require(expected_commit is None or expected_commit == commit, 'Production branch changed during activation')
    if state.get('handled') == commit:
        return
    if state.get('rejected') == commit and expected_commit is None:
        return
    raw = git('show', commit + ':release.json')
    require(len(raw) <= 4 * 1024 * 1024, 'Production manifest exceeds size limit')
    data = json.loads(raw.decode('utf-8'))
    rows = manifest(data)
    base_rows = sorted((row['file'], row['bytes'], row['sha256']) for row in rows_for(BASE))
    if data['build'] == '20261119S2' and sorted((row['file'], row['bytes'], row['sha256']) for row in rows) == base_rows:
        target = BASE
    else:
        target = next((folder for folder in RELEASES.iterdir() if folder.is_dir() and COMMIT.fullmatch(folder.name)
                       and (folder / '.deploy-release.json').is_file() and load(folder / '.deploy-release.json') == data), None)
        if target is None:
            target = prepare(commit, data)
    for row in rows:
        require(compare_file(target / row['file'], row), 'Candidate payload differs: ' + row['file'])
    upstream = git('ls-remote', '--exit-code', 'origin', 'refs/heads/production').decode('ascii').split('\t', 1)[0]
    require(COMMIT.fullmatch(upstream), 'Invalid current production commit')
    if upstream != commit:
        print('A newer production commit arrived. Retained the validated candidate without switching.', flush=True)
        require(expected_commit is None, 'Production branch changed during activation')
        return
    try:
        switch(target, state, commit)
    except Exception:
        if not TRANSACTION.exists() and current().name == state.get('active', BASE.name):
            write(STATE, dict(state, rejected=commit))
        raise


def main():
    import fcntl

    os.umask(0o022)
    with (OPS / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        recover()
        state = load(STATE) if STATE.exists() else {}
        mode = sys.argv[1] if len(sys.argv) > 1 else 'update'
        if mode == 'update':
            expected_commit = sys.argv[2] if len(sys.argv) > 2 else None
            if expected_commit == '--retry':
                state.pop('rejected', None)
                expected_commit = None
            update(state, expected_commit)
        elif mode == 'rollback':
            previous = sys.argv[2] if len(sys.argv) > 2 else state.get('previous')
            target = release(previous)
            for row in rows_for(target):
                require(compare_file(target / row['file'], row), 'Rollback file failed verification: ' + row['file'])
            switch(target, state, state.get('handled'))
        elif mode == 'status':
            print(json.dumps(dict(state, current=current().name, releases=sorted(p.name for p in RELEASES.iterdir() if not p.name.startswith('.')))))
        else:
            raise RuntimeError('Expected update, rollback, or status')


if __name__ == '__main__':
    main()
