import concurrent.futures
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import time
import traceback
import urllib.request
from pathlib import Path, PurePosixPath

BASE = sys.argv[1].rstrip('/')
ROOT = Path('/srv/twilight-park')
INCOMING = ROOT / 'incoming' / '20261124-S2'
RELEASE = ROOT / 'releases' / '20261119S2-domain-20261124'
NODE_HOME = ROOT / 'runtime' / 'node-v24.22.3-linux-x64'
NODE = str(NODE_HOME / 'bin' / 'node')
NPM = str(NODE_HOME / 'lib' / 'node_modules' / 'npm' / 'bin' / 'npm-cli.js')
started = time.time()

def run(args, **kwargs):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            universal_newlines=True, **kwargs)
    if result.returncode:
        raise RuntimeError('Command failed: '+args[0]+' '+result.stderr[-2400:])
    return result.stdout

def report(stage, **fields):
    data = dict(stage=stage, elapsedSeconds=round(time.time()-started), **fields)
    print(json.dumps(data), flush=True)
    (INCOMING / 'status.json').write_text(json.dumps(data))
    try:
        request = urllib.request.Request(BASE+'/report', data=json.dumps(data).encode(), headers={'Content-Type':'application/json'})
        urllib.request.urlopen(request, timeout=30).close()
    except Exception as error:
        print('Progress delivery failed: '+str(error), flush=True)

def sha(file):
    digest = hashlib.sha256()
    with file.open('rb') as source:
        for block in iter(lambda: source.read(4*1024*1024), b''):
            digest.update(block)
    return digest.hexdigest()

def fetch(name, destination, expected=None):
    if destination.exists() and expected and sha(destination)==expected:
        return
    for attempt in range(5):
        result = subprocess.run(['curl','-fSL','--retry','3','--retry-delay','2','--connect-timeout','20',
                    '--max-time','900','-C','-','-o',str(destination),BASE+'/'+name],
                    stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, universal_newlines=True)
        if result.returncode==0 and (not expected or sha(destination)==expected):
            return
        if expected and result.returncode==0:
            destination.rename(destination.with_name(destination.name+'.mismatch-'+str(attempt)))
    raise RuntimeError('Download failed: '+name)

def main():
    assert os.getuid()==0
    assert not Path('/etc/systemd/system/twilight-park.service').exists(), 'Existing game service requires inspection'
    assert not RELEASE.exists(), 'Release already exists, inspect the previous attempt'
    assert shutil.disk_usage('/').free > 12*1024**3, 'Insufficient staging disk space'
    INCOMING.mkdir(parents=True, exist_ok=True)
    fetch('release.json', INCOMING/'release.json')
    release = json.loads((INCOMING/'release.json').read_text())
    assert release['build']=='20261119S2'
    assert release['archiveSha256']=='a2b78176a1bc49db445333ca857b98fa1455c60ae88b9a48a31a8d59a79501ca'
    report('downloading', chunksTotal=len(release['chunks']), chunksComplete=0)
    def chunk(row):
        file = INCOMING / row['name']
        fetch(row['name'], file, row['sha256'])
        assert file.stat().st_size==row['bytes']
        return row['bytes']
    complete = 0
    downloaded = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        jobs = [pool.submit(chunk, row) for row in release['chunks']]
        for job in concurrent.futures.as_completed(jobs):
            downloaded += job.result()
            complete += 1
            report('downloading', chunksTotal=len(jobs), chunksComplete=complete, verifiedBytes=downloaded)
    archive = INCOMING/'twilight-S2.tar.gz'
    with archive.open('xb') as target:
        for row in release['chunks']:
            with (INCOMING/row['name']).open('rb') as source:
                shutil.copyfileobj(source,target,4*1024*1024)
    assert archive.stat().st_size==release['archiveBytes'] and sha(archive)==release['archiveSha256']
    report('extracting', archiveSha256=release['archiveSha256'])
    RELEASE.mkdir(parents=True)
    seen=set()
    with tarfile.open(str(archive),'r|gz') as source:
        for member in source:
            name=member.name[2:] if member.name.startswith('./') else member.name
            if name in ['', '.'] and member.isdir():
                continue
            parts=PurePosixPath(name)
            assert not parts.is_absolute() and '..' not in parts.parts and '\\' not in name and ':' not in name
            destination=RELEASE.joinpath(*parts.parts)
            if member.isdir():
                destination.mkdir(parents=True,exist_ok=True)
                continue
            assert member.isfile() and name not in seen
            destination.parent.mkdir(parents=True,exist_ok=True)
            with source.extractfile(member) as input_file, destination.open('xb') as output_file:
                shutil.copyfileobj(input_file,output_file,4*1024*1024)
            destination.chmod(0o644)
            os.utime(str(destination),(member.mtime,member.mtime))
            seen.add(name)
    manifest=json.loads((RELEASE/'cloud-deployment.json').read_text())
    assert manifest['completed'] and manifest['build']=='20261119S2'
    assert manifest['sourcePublicationSha256']==release['sourcePublicationSha256']
    assert seen==set(row['file'] for row in manifest['payloads'])|{'cloud-deployment.json','source-publication.json'}
    for row in manifest['payloads']:
        file=RELEASE/row['file']
        assert file.stat().st_size==row['bytes'] and sha(file)==row['sha256'], row['file']
    report('runtime-install', verifiedPayloads=len(manifest['payloads']))
    ROOT.joinpath('runtime').mkdir(exist_ok=True)
    fetch('node.tar.xz',INCOMING/'node.tar.xz',release['nodeSha256'])
    run(['tar','-xJf',str(INCOMING/'node.tar.xz'),'-C',str(ROOT/'runtime')])
    assert run([NODE,'--version']).strip()=='v24.22.3'
    environment=dict(os.environ)
    environment['PATH']=str(NODE_HOME/'bin')+':/usr/bin:/bin'
    run([NODE,NPM,'ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund','--cache',str(ROOT/'npm-cache')],cwd=str(RELEASE),env=environment,timeout=600)
    cloud=RELEASE/'cloud'
    cloud.mkdir()
    fetch('gateway.mjs',cloud/'gateway.mjs',release['gatewaySha256'])
    (cloud/'start-gateway.mjs').write_text("import {createKPublicGateway} from './gateway.mjs';\nconst gateway=await createKPublicGateway({port:18797,backendPort:18796});\nconsole.log('Cloud game compression gateway listening on loopback 18797');\nfor(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{await gateway.close();process.exit(0);});\n")
    if subprocess.call(['id','twilight-park'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL):
        run(['useradd','--system','--user-group','--home-dir',str(ROOT),'--shell','/sbin/nologin','twilight-park'])
    current=ROOT/'current'
    assert not current.exists() and not current.is_symlink()
    current.symlink_to(RELEASE)
    for service,script in [('twilight-park','world-v1-server.mjs'),('twilight-park-gateway','cloud/start-gateway.mjs')]:
        unit=Path('/etc/systemd/system')/(service+'.service')
        assert not unit.exists()
        unit.write_text('[Unit]\nDescription=Twilight Park '+service+'\nAfter=network.target\n\n[Service]\nType=simple\nUser=twilight-park\nGroup=twilight-park\nWorkingDirectory='+str(current)+'\nEnvironment=NODE_ENV=production\nEnvironment=WORLD_V1_HOST=127.0.0.1\nEnvironment=WORLD_V1_PORT=18796\nExecStart='+NODE+' '+str(RELEASE/script)+'\nRestart=on-failure\nRestartSec=5\nNoNewPrivileges=true\nPrivateTmp=true\nProtectSystem=strict\nProtectHome=true\nReadOnlyPaths='+str(ROOT)+'\n\n[Install]\nWantedBy=multi-user.target\n')
    run(['systemctl','daemon-reload'])
    run(['systemctl','enable','--now','twilight-park.service','twilight-park-gateway.service'])
    for attempt in range(60):
        try:
            with urllib.request.urlopen('http://127.0.0.1:18796/api/world',timeout=5) as response:
                api=json.load(response)
            assert api['world']['build']=='20261119S2'
            break
        except Exception:
            if attempt==59: raise
            time.sleep(1)
    acme=Path('/www/server/panel/class/acme_v2.py')
    report('internal-ready',build=api['world']['build'],capacity=api['limits']['roomCapacity'],
           service=run(['systemctl','is-active','twilight-park','twilight-park-gateway']).strip(),
           listeners=run(['ss','-lnt']),
           memory=run(['systemctl','show','twilight-park','twilight-park-gateway','-p','MemoryCurrent']),
           acmeEntry=acme.read_text()[-12000:] if acme.exists() else '',
           panelPython=Path('/www/server/panel/pyenv/bin/python3').exists())

try:
    main()
except Exception as error:
    INCOMING.mkdir(parents=True,exist_ok=True)
    report('failed',error=str(error),traceback=traceback.format_exc()[-5000:])
    raise
