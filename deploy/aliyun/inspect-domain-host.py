import glob
import json
import os
import platform
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

base = sys.argv[1].rstrip('/')

if '--recover-start' in sys.argv:
    unit = Path('/etc/systemd/system/twilight-park.service')
    current = unit.read_text()
    old = '/srv/twilight-park/current/world-v1-server.mjs'
    new = '/srv/twilight-park/releases/20261119S2-domain-20261124/world-v1-server.mjs'
    assert old in current and 'User=twilight-park' in current
    backup = Path('/srv/twilight-park/incoming/20261124-S2/service-before-entry-fix.conf')
    with backup.open('x') as target:
        target.write(current)
    unit.write_text(current.replace(old,new))
    subprocess.check_call(['systemctl','daemon-reload'])
    subprocess.check_call(['systemctl','start','twilight-park'])
    import time
    time.sleep(3)

def command(args):
    try:
        result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True, timeout=15)
        return {'code':result.returncode, 'stdout':result.stdout[:24000], 'stderr':result.stderr[:2000]}
    except Exception as error:
        return {'error':str(error)}

config = Path('/www/server/panel/vhost/nginx/denghaonan.cn.conf')
report = {
    'stage':'host-inspection',
    'system':platform.platform(),
    'programs':{name:shutil.which(name) for name in ['node','npm','python3','curl','tar','gzip','xz','openssl','certbot','nginx']},
    'disk':dict(zip(['total','used','free'], shutil.disk_usage('/'))),
    'memory':command(['free','-m']),
    'listeners':command(['ss','-lntp']),
    'gameExists':Path('/srv/twilight-park').exists(),
    'siteConfig':config.read_text() if config.exists() else None,
    'nginxMain':Path('/www/server/nginx/conf/nginx.conf').read_text(),
    'siteFiles':glob.glob('/www/server/panel/vhost/nginx/*denghaonan*'),
    'nodeDirectories':glob.glob('/www/server/nodejs/*'),
    'acmeScripts':glob.glob('/www/server/panel/class/acme*'),
    'acmeEntry':Path('/www/server/panel/class/acme_v2.py').read_text()[-10000:],
    'panelPython':command(['/www/server/panel/pyenv/bin/python3','--version']),
    'pythonVersion':sys.version,
    'gameService':command(['systemctl','show','twilight-park','twilight-park-gateway','-p','ActiveState','-p','SubState','-p','MemoryCurrent']),
    'gameLog':command(['journalctl','-u','twilight-park','-n','30','--no-pager']),
}
data = json.dumps(report).encode()
request = urllib.request.Request(base+'/report',data=data,headers={'Content-Type':'application/json'})
with urllib.request.urlopen(request, timeout=30) as response:
    assert response.status == 200
print('Host inspection delivered to the authorized deployment workstation.')
