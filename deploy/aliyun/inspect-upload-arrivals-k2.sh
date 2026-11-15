#!/bin/sh
# Read-only upload inspection; no extraction, installation or service changes.
set -eu
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export PATH
/usr/bin/python3 -I - <<'PY'
import hashlib,json,os,stat,sys
from datetime import datetime,timezone
from pathlib import Path
parts=[('world-v1-20261115K2.tar.gz.part01',805306368,'3e767f0dbc2fb46e83f48536f4987b755d66ae5509551f098ebe9512d02add04'),('world-v1-20261115K2.tar.gz.part02',805306368,'aed1058109f1e453de24d865c45c0a020136cff6715be39e8ba2ce77410ed181'),('world-v1-20261115K2.tar.gz.part03',782140271,'c683cfaf22834b0337876716417865fd26abc2dd4857a2884b5b241080accbad')]
rows=[]
for name,size,pin in parts:
 row={'file':name,'expectedBytes':size}
 try:
  with os.fdopen(os.open(Path('/home/admin')/name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC),'rb') as src:
   s=os.fstat(src.fileno());row.update(bytes=s.st_size,uid=s.st_uid,mode=oct(stat.S_IMODE(s.st_mode)),regular=stat.S_ISREG(s.st_mode))
   row['readyBySizeAndOwner']=row['regular'] and s.st_uid==1000 and s.st_size==size
 except FileNotFoundError:row['missing']=True
 except OSError as e:row['errorCode']=e.errno
 rows.append(row)
complete=all(r.get('readyBySizeAndOwner',False) for r in rows)
if complete:
 for row,(name,size,pin) in zip(rows,parts):
  h=hashlib.sha256()
  with os.fdopen(os.open(Path('/home/admin')/name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC),'rb') as src:
   for data in iter(lambda:src.read(4*1024*1024),b''):h.update(data)
  row.update(sha256=h.hexdigest(),hashMatches=h.hexdigest()==pin)
print('UTC='+datetime.now(timezone.utc).isoformat())
print('Python='+sys.version.split()[0])
for i,row in enumerate(rows,1):
 brief={k:row[k] for k in ['missing','bytes','uid','regular','hashMatches','errorCode'] if k in row}
 print('part%02d='%i+json.dumps(brief,separators=(',',':')))
print('allThreeArrived='+str(complete))
print('allUploadHashesMatch='+str(all(r.get('hashMatches',False) for r in rows)))
print('servicesChanged=False')
PY
