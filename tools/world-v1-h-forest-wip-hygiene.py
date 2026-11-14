"""Inspect only authored H source views selected for backup, preserving pixels."""
from pathlib import Path
import base64,hashlib,json,urllib.request
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-h'
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def request(path,body=None):
 req=urllib.request.Request('http://127.0.0.1:8765'+path,data=json.dumps(body).encode()if body else None,headers={'Content-Type':'application/json'});return json.load(opener.open(req,timeout=60))
health=request('/health');assert health['ok'];capabilities=request('/capabilities')
manifest=json.loads((BASE/'forest-h-wip-delivery.json').read_text(encoding='utf-8'));records=[]
for row in manifest['files']:
 if not any('source image' in r for r in row['roles']):continue
 path=ROOT/row['path'];data=path.read_bytes();assert hashlib.sha256(data).hexdigest()==row['sha256'];inspection=request('/inspect',{'file':base64.b64encode(data).decode(),'name':'input.png'});assert inspection['ok'];flag=inspection.get('suspicious',False);flag=flag.get('verdict',False)if isinstance(flag,dict)else flag
 records.append({'path':row['path'],'sha256':row['sha256'],'inspection':inspection,'suspiciousVerdict':bool(flag),'pixelsAndNonAIMetadataPreserved':True})
out={'scope':'Inspect only project-authored actually viewed H source PNGs selected for WIP backup; official reference artwork is preserved untouched and excluded. No cleaned copy was necessary or written.','health':health,'capabilities':capabilities,'files':records,'inspectedCount':len(records),'suspiciousCount':sum(r['suspiciousVerdict']for r in records),'limitations':['C2PA-specific inspection unavailable when c2patool is absent; no claim to erase all invisible or pixel-level provenance.','This is metadata inspection only, not a judgment of authorship or original-character art acceptance.'],'userApproved':False}
(BASE/'forest-h-wip-hygiene.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'inspected':len(records),'suspicious':out['suspiciousCount']}))
