"""Audit selected new I images through the existing loopback service only."""
from pathlib import Path
import base64, datetime, hashlib, json, urllib.request

ROOT = Path(__file__).resolve().parents[1]
def call(route, payload=None):
    req=urllib.request.Request('http://127.0.0.1:8765'+route,data=json.dumps(payload).encode() if payload is not None else None,headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=30) as response:return json.load(response)

health, capabilities = call('/health'), call('/capabilities')
selection=json.loads((ROOT/'output/I-backup-selection.json').read_text(encoding='utf-8'))
cache, records = {}, []
for row in selection['files']:
    file=ROOT/row['file']
    if file.suffix.lower() not in ['.png','.jpg','.jpeg','.webp']:continue
    data=file.read_bytes();digest=hashlib.sha256(data).hexdigest()
    if digest not in cache:cache[digest]=call('/inspect',{'file':base64.b64encode(data).decode(),'name':'input'+file.suffix.lower()})
    result=cache[digest];flag=result.get('suspicious',False);verdict=bool(flag.get('verdict',False)) if isinstance(flag,dict) else bool(flag)
    records.append({'file':row['file'],'sha256':digest,'ok':result.get('ok'),'flagged':verdict,'kind':result.get('kind'),'report':result.get('report')})

report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'health':health,'capabilityKeys':list(capabilities),'files':len(records),'uniquePayloads':len(cache),'flagged':sum(r['flagged'] for r in records),'records':records,'scope':'Local metadata inspection of explicitly selected new delivery copies. No pixel editing, statistical rewriting or claims about secret-key/pixel watermarks. Source attribution and ordinary Blender/exporter metadata retained; originals unchanged.'}
(ROOT/'output/I-image-hygiene-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({k:report[k] for k in ['files','uniquePayloads','flagged']}))
if report['flagged']:raise SystemExit(1)
