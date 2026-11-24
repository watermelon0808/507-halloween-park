import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import traceback
import urllib.request
from pathlib import Path

ROOT=Path('/srv/twilight-park')
OPS=ROOT/'ops'
STATE=OPS/'tls-order.json'
SITE=Path('/www/server/panel/vhost/nginx/denghaonan.cn.conf')
EXTENSION=Path('/www/server/panel/vhost/nginx/extension/denghaonan.cn/00-twilight-park.conf')
BASE=sys.argv[1].rstrip('/') if len(sys.argv)>1 and sys.argv[1]!='--renew' else None
RENEW='--renew' in sys.argv

def run(args,**kwargs):
    result=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,universal_newlines=True,**kwargs)
    if result.returncode:
        raise RuntimeError(args[0]+': '+result.stderr[-3000:])
    return result.stdout

def report(stage,**fields):
    data=dict(stage=stage,**fields)
    OPS.joinpath('publish-status.json').write_text(json.dumps(data),encoding='utf-8')
    print(json.dumps(data),flush=True)
    if BASE:
        try:
            request=urllib.request.Request(BASE+'/report',data=json.dumps(data).encode(),headers={'Content-Type':'application/json'})
            urllib.request.urlopen(request,timeout=30).close()
        except Exception as error:
            print('Progress delivery failed: '+str(error),flush=True)

def certificate():
    if STATE.exists():
        saved=json.loads(STATE.read_text())
        certificate=Path(saved['save_path'])/'fullchain.pem'
        valid=subprocess.call(['openssl','x509','-in',str(certificate),'-noout','-checkend','2592000'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)==0
        if valid:
            return saved
    report('requesting-certificate',domains=['denghaonan.cn','www.denghaonan.cn'])
    code="""import os,sys,json
os.chdir('/www/server/panel')
sys.path.insert(0,'/www/server/panel')
sys.path.insert(0,'/www/server/panel/class')
from acme_v2 import acme_v2
result=acme_v2().apply_cert(['denghaonan.cn','www.denghaonan.cn'],auth_type='http',auth_to='/www/wwwroot/denghaonan.cn')
if not result or result.get('status') is not True:
    raise RuntimeError(str((result or {}).get('msg','Certificate request failed')))
print('TWILIGHT_CERTIFICATE='+json.dumps({key:result.get(key) for key in ['save_path','index','cert_timeout']}))
"""
    output=run(['/www/server/panel/pyenv/bin/python3','-c',code],cwd='/www/server/panel',timeout=600)
    line=next(line for line in output.splitlines() if line.startswith('TWILIGHT_CERTIFICATE='))
    saved=json.loads(line.split('=',1)[1])
    folder=Path(saved['save_path'])
    if not folder.is_absolute():
        folder=Path('/www/server/panel')/folder
    folder=folder.resolve()
    assert str(folder).startswith('/www/server/panel/')
    assert (folder/'fullchain.pem').is_file() and (folder/'privkey.pem').is_file()
    saved['save_path']=str(folder)
    (folder/'privkey.pem').chmod(0o600)
    temporary=STATE.with_suffix('.next')
    temporary.write_text(json.dumps(saved),encoding='utf-8')
    temporary.chmod(0o600)
    os.replace(str(temporary),str(STATE))
    return saved

def configure(saved):
    certdir=Path(saved['save_path'])
    cert=str(certdir/'fullchain.pem')
    key=str(certdir/'privkey.pem')
    original=SITE.read_bytes()
    assert b'server_name denghaonan.cn www.denghaonan.cn;' in original
    backup=ROOT/'backups'/('domain-'+time.strftime('%Y%m%d-%H%M%S'))
    backup.mkdir(parents=True,mode=0o700)
    (backup/'site.conf').write_bytes(original)
    previous_extension=EXTENSION.read_bytes() if EXTENSION.exists() else None
    if previous_extension is not None:
        (backup/'game-extension.conf').write_bytes(previous_extension)
        assert previous_extension.startswith(b'# Twilight Park deployment')
    content=original
    start=b'    #TWILIGHT-TLS-START\n'
    finish=b'    #TWILIGHT-TLS-END\n'
    if start in content:
        left=content.index(start)
        right=content.index(finish,left)+len(finish)
        content=content[:left]+content[right:]
    assert b'listen 443' not in content, 'Existing TLS configuration needs inspection'
    tls=('    #TWILIGHT-TLS-START\n    listen 443 ssl http2;\n    ssl_certificate '+cert+';\n    ssl_certificate_key '+key+';\n    ssl_protocols TLSv1.2 TLSv1.3;\n    ssl_session_cache shared:TwilightParkTLS:10m;\n    ssl_session_timeout 1d;\n    #TWILIGHT-TLS-END\n').encode()
    assert content.count(b'    listen 80;')==1
    content=content.replace(b'    listen 80;\n',b'    listen 80;\n'+tls,1)
    common='''        proxy_pass http://127.0.0.1:18796;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Range $http_range;
        proxy_set_header If-Range $http_if_range;
        proxy_cache off;
        proxy_force_ranges on;
        proxy_read_timeout 120s;
        proxy_buffering off;
'''
    extension='# Twilight Park deployment, S2 runtime.\nlocation = / { return 302 https://denghaonan.cn/public/world-v1.html?room=CLASS507&v=20261119S2; }\n'
    for prefix in ['/public/','/src/','/assets/','/vendor/','/api/']:
        extension+='location ^~ '+prefix+' {\n'+common+'}\n'
    extension+='''location = /ws {
    proxy_pass http://127.0.0.1:18797;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 75s;
    proxy_send_timeout 75s;
    proxy_buffering off;
}
'''
    extension+='location / {\n'+common+'}\n'
    EXTENSION.parent.mkdir(parents=True,exist_ok=True)
    EXTENSION.write_text(extension,encoding='utf-8')
    SITE.write_bytes(content)
    try:
        validation=run(['/www/server/nginx/sbin/nginx','-t'])
        run(['/www/server/nginx/sbin/nginx','-s','reload'])
    except Exception:
        SITE.write_bytes(original)
        if previous_extension is None:
            EXTENSION.rename(backup/'rejected-game-extension.conf')
        else:
            EXTENSION.write_bytes(previous_extension)
        raise
    return {'backup':str(backup),'siteSha256':hashlib.sha256(content).hexdigest(),'extensionSha256':hashlib.sha256(extension.encode()).hexdigest()}

def main():
    assert os.getuid()==0
    OPS.mkdir(mode=0o700,exist_ok=True)
    for attempt in range(60):
        try:
            with urllib.request.urlopen('http://127.0.0.1:18796/api/world',timeout=15) as response:
                api=json.load(response)
            break
        except Exception:
            if attempt==59:
                raise
            time.sleep(1)
    assert api['world']['build']=='20261119S2'
    assert run(['systemctl','is-active','twilight-park-gateway']).strip()=='active'
    if RENEW and STATE.exists():
        saved=json.loads(STATE.read_text())
        existing=Path(saved['save_path'])/'fullchain.pem'
        if subprocess.call(['openssl','x509','-in',str(existing),'-noout','-checkend','2592000'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)==0:
            report('certificate-valid',renewalNeeded=False)
            return
    saved=certificate()
    configuration=configure(saved)
    if not RENEW:
        own=OPS/'publish-domain-s2.py'
        if Path(__file__).resolve()!=own.resolve():
            shutil.copyfile(__file__,str(own))
            own.chmod(0o700)
        unit=Path('/etc/systemd/system/twilight-park-certificate.service')
        timer=Path('/etc/systemd/system/twilight-park-certificate.timer')
        service_text='[Unit]\nDescription=Renew Twilight Park HTTPS certificate when needed\nAfter=network.target\n\n[Service]\nType=oneshot\nExecStart=/usr/bin/python3 '+str(own)+' --renew\n'
        timer_text='[Unit]\nDescription=Daily Twilight Park certificate check\n\n[Timer]\nOnCalendar=daily\nRandomizedDelaySec=3600\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n'
        for file,content in [(unit,service_text),(timer,timer_text)]:
            if file.exists():
                assert file.read_text()==content, 'Unrelated certificate unit exists'
            else:
                file.write_text(content)
        run(['systemctl','daemon-reload'])
        run(['systemctl','enable','--now','twilight-park-certificate.timer'])
    certificate_info=run(['openssl','x509','-in',str(Path(saved['save_path'])/'fullchain.pem'),'-noout','-subject','-issuer','-dates'])
    report('published',build=api['world']['build'],url='https://denghaonan.cn/',
           certificate=certificate_info,configuration=configuration,
           renewal=run(['systemctl','is-enabled','twilight-park-certificate.timer']).strip(),
           services=run(['systemctl','is-active','twilight-park','twilight-park-gateway']).strip())

try:
    main()
except Exception as error:
    OPS.mkdir(mode=0o700,exist_ok=True)
    report('publish-failed',error=str(error),traceback=traceback.format_exc()[-5000:])
    raise
