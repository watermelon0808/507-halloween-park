"""Read-only local metadata inspection of this iteration's browser evidence."""
from pathlib import Path
import base64, hashlib, json, urllib.request
ROOT=Path(__file__).resolve().parents[1]
def call(path,data=None):
    body=None if data is None else json.dumps(data).encode()
    req=urllib.request.Request('http://127.0.0.1:8765'+path,body,{'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=30) as response:return json.load(response)
health,capabilities=call('/health'),call('/capabilities')
records=[];cache={}
for file in sorted([*(ROOT/'output/playwright').glob('J-*.png'),*(ROOT/'output/playwright').glob('J06-*.png')]):
    raw=file.read_bytes();digest=hashlib.sha256(raw).hexdigest()
    if digest not in cache:cache[digest]=call('/inspect',{'name':'input.png','file':base64.b64encode(raw).decode()})
    records.append({'file':file.relative_to(ROOT).as_posix(),'sha256':digest,'result':cache[digest],'modified':False})
flagged=[r for r in records if r['result'].get('suspicious',{}).get('verdict') or r['result'].get('report',{}).get('has_ai_metadata') or r['result'].get('report',{}).get('has_c2pa')]
report={'schemaVersion':1,'scope':'Only J browser evidence PNGs from this task. Local metadata inspection; no pixel treatment, external model or statistical rewriting.','health':health,'capabilities':capabilities,'records':records,'flagged':flagged,'filesModified':0,'uniqueImageInputs':len(cache),'ordinaryMetadataAndPixelsPreserved':True,'limits':['Service capability limits apply. No claim of pixel or secret-key watermark removal.','Screenshots remain evidence, not final user art approval.']}
(ROOT/'output/J-browser-metadata-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'inspected':len(records),'uniqueInputs':len(cache),'flagged':len(flagged),'modified':0}))
if flagged:raise SystemExit('Review confirmed provenance fields before any selective removal.')
