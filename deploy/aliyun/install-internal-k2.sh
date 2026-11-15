#!/bin/sh
# Prepared for the inspected Alibaba Cloud Linux 4 host. Not executed locally.
# Installs a new loopback-only service; does not touch Caddy, AI, DNS or firewall.
set -eu
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH
umask 022
[ "$(id -u)" = 0 ] || { echo 'Run as root through the authorized command assistant.' >&2; exit 1; }
base=/srv/twilight-park
release=$base/releases/20261115K2-domain-01
unit=/etc/systemd/system/twilight-park.service
for program in python3 tar sha256sum runuser useradd systemctl ss curl readlink date sleep; do command -v "$program" >/dev/null; done
/usr/bin/python3 -I -c 'import sys; assert sys.version_info >= (3,9), "Python 3.9+ required"'
[ "$(/usr/local/bin/node --version)" = v24.22.1 ]
[ -x /usr/local/bin/npm ]
[ -x /sbin/nologin ]
[ "$(readlink -f /srv)" = /srv ]
[ ! -e "$base" ] && [ ! -L "$base" ] || { echo 'Game base exists; preserve it and review manually.' >&2; exit 1; }
if [ -e "$unit" ] || [ -L "$unit" ]; then echo 'Game unit exists; preserve it.' >&2; exit 1; fi
if id twilight-park >/dev/null 2>&1; then echo 'Game user exists; preserve it.' >&2; exit 1; fi
[ "$(systemctl show twilight-park.service -p LoadState --value 2>/dev/null || true)" = not-found ]
[ -z "$(ss -H -lnt 'sport = :18796')" ]

# Verify all three uploads, join without overwriting, validate the exact archive,
# then extract only regular files/directories and verify every runtime payload.
/usr/bin/python3 -I - <<'PY'
from pathlib import Path, PurePosixPath
import hashlib,json,os,stat,tarfile
parts=[('world-v1-20261115K2.tar.gz.part01',805306368,'3e767f0dbc2fb46e83f48536f4987b755d66ae5509551f098ebe9512d02add04'),('world-v1-20261115K2.tar.gz.part02',805306368,'aed1058109f1e453de24d865c45c0a020136cff6715be39e8ba2ce77410ed181'),('world-v1-20261115K2.tar.gz.part03',782140271,'c683cfaf22834b0337876716417865fd26abc2dd4857a2884b5b241080accbad')]
def stream_digest(src,dst=None):
 h=hashlib.sha256()
 for data in iter(lambda:src.read(4*1024*1024),b''):
  h.update(data)
  if dst is not None:dst.write(data)
 return h.hexdigest()
def digest(file):
 with file.open('rb') as src:return stream_digest(src)
def open_part(name,size):
 fd=os.open(Path('/home/admin')/name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC)
 try:
  s=os.fstat(fd)
  assert stat.S_ISREG(s.st_mode) and s.st_uid==1000 and s.st_size==size, 'Upload descriptor mismatch: '+name
  return os.fdopen(fd,'rb')
 except:
  os.close(fd);raise
for name,size,sha in parts:
 with open_part(name,size) as src:assert stream_digest(src)==sha, 'Upload mismatch: '+name
base=Path('/srv/twilight-park');base.mkdir(mode=0o755)
incoming=base/'incoming';incoming.mkdir(mode=0o700)
archive=incoming/'world-v1-20261115K2.tar.gz'
with os.fdopen(os.open(archive,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_CLOEXEC,0o600),'wb') as dst:
 for name,size,sha in parts:
  with open_part(name,size) as src:assert stream_digest(src,dst)==sha, 'Upload changed during merge: '+name
assert archive.stat().st_size==2392753007 and digest(archive)=='1206d6200cf0ec53805b5c030c48b3aa800bc3e52cd9525880a5d88590003955', 'Archive mismatch'
release=base/'releases/20261115K2-domain-01';release.mkdir(parents=True,mode=0o755)
seen=set()
with tarfile.open(archive,'r|gz') as tf:
 for entry in tf:
  name=entry.name.removeprefix('./')
  if name in ['', '.'] and entry.isdir():continue
  p=PurePosixPath(name)
  assert name and not p.is_absolute() and '..' not in p.parts and '\\' not in name and ':' not in name, 'Unsafe archive path'
  target=release.joinpath(*p.parts)
  if entry.isdir():target.mkdir(parents=True,exist_ok=True,mode=0o755);continue
  assert entry.isfile() and name not in seen, 'Nonregular/duplicate archive member'
  target.parent.mkdir(parents=True,exist_ok=True,mode=0o755)
  with tf.extractfile(entry) as src,target.open('xb') as dst:
   for data in iter(lambda:src.read(4*1024*1024),b''):dst.write(data)
  target.chmod(0o644);os.utime(target,(entry.mtime,entry.mtime));seen.add(name)
m=json.loads((release/'cloud-deployment.json').read_text('utf-8'))
pin='5a38258c4dce2ce15a43fb3a6169387e1f43fd3a61258acd0ae6e4016449cdac'
assert m['completed'] and m['build']=='20261115K2' and m['sourcePublicationSha256']==pin and m['publicOrigin']=='https://denghaonan.cn'
assert digest(release/'source-publication.json')==pin and len(m['payloads'])==777
assert seen=={row['file'] for row in m['payloads']}|{'cloud-deployment.json','source-publication.json'}
for row in m['payloads']:
 p=release/row['file'];assert p.stat().st_size==row['bytes'] and digest(p)==row['sha256'], 'Payload mismatch: '+row['file']
print('VERIFIED: 3 uploads, archive SHA256, 777 payload hashes; original uploads retained.')
PY

useradd --system --user-group --home-dir "$base" --shell /sbin/nologin twilight-park
mkdir "$base/npm-cache"
chown twilight-park:twilight-park "$base/npm-cache"
chown -R twilight-park:twilight-park "$release"
cd "$release"
lock_before=$(sha256sum package.json package-lock.json)
runuser -u twilight-park -- env PATH=/usr/local/bin:/usr/bin:/bin /usr/local/bin/npm ci --omit=dev --ignore-scripts --no-audit --no-fund --cache "$base/npm-cache"
[ "$lock_before" = "$(sha256sum package.json package-lock.json)" ]
chown -R root:root "$release"
ln -s releases/20261115K2-domain-01 "$base/current"
# Noclobber also protects a concurrently created unit file.
(set -C; cat > "$unit" <<'UNIT'
[Unit]
Description=Twilight Park frozen world-v1 classroom game
After=network.target

[Service]
Type=simple
User=twilight-park
Group=twilight-park
WorkingDirectory=/srv/twilight-park/current
Environment=NODE_ENV=production
Environment=WORLD_V1_HOST=127.0.0.1
Environment=WORLD_V1_PORT=18796
ExecStart=/usr/local/bin/node /srv/twilight-park/current/world-v1-server.mjs
Restart=on-failure
RestartSec=5
TimeoutStopSec=20
KillSignal=SIGTERM
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadOnlyPaths=/srv/twilight-park

[Install]
WantedBy=multi-user.target
UNIT
)
systemctl daemon-reload
started=0
stop_new_game_on_failure(){
 game_install_status=$?
 trap - 0
 if [ "$game_install_status" -ne 0 ] && [ "$started" -eq 1 ]; then
  if systemctl stop twilight-park.service; then
   echo 'FAILED: stopped only the new twilight-park.service; retained files, user and uploads for diagnosis.' >&2
  else
   echo 'FAILED: could not stop the new twilight-park.service; inspect it manually. Files and uploads retained.' >&2
  fi
 fi
 exit "$game_install_status"
}
trap stop_new_game_on_failure 0
started=1
systemctl start twilight-park.service
ready_deadline=$(( $(date +%s)+60 ))
while :; do
 ready_remaining=$(( ready_deadline-$(date +%s) ))
 [ "$ready_remaining" -gt 0 ] || { echo 'Internal readiness did not succeed within 60 seconds; preserving the installation for diagnosis.' >&2; exit 1; }
 ready_request_timeout=3
 [ "$ready_remaining" -ge 3 ] || ready_request_timeout=$ready_remaining
 if curl --fail --silent --max-time "$ready_request_timeout" http://127.0.0.1:18796/public/world-v1.html -o /dev/null; then break; fi
 sleep 1
done
curl --compressed --fail --silent --show-error --max-time 20 http://127.0.0.1:18796/api/world -o /dev/null
systemctl show twilight-park.service --no-pager -p ActiveState -p SubState -p MainPID -p MemoryCurrent
ss -H -lnt 'sport = :18796'
printf 'INTERNAL ONLY: HTTP/API responded; no boot enable, public proxy, DNS, TLS, firewall or AI changes. WSS/browser/multiplayer checks remain pending.\n'
