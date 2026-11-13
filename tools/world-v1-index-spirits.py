"""Freeze a handoff index only after actual source render and internal viewing."""
from pathlib import Path
import datetime,hashlib,json,struct
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/spirits-v1'
def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()
report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));verification=json.loads((ROOT/'output/world-v1-spirits-verification.json').read_text(encoding='utf-8'))
assert report.get('internalVisualReviewComplete')is True
assert verification['passed']is True
assert sha(ROOT/report['source'])==report['sourceSha256']==verification['sourceSha256']==layout['sourceSha256']
assert sha(ROOT/report['runtime'])==report['runtimeSha256']==verification['runtimeSha256']==layout['runtimeSha256']
assert len(report['rendered'])==1 and len(layout['templates'])==8
for row in report['rendered']:
 image=ROOT/row['path'];raw=image.read_bytes();assert raw[:8]==b'\x89PNG\r\n\x1a\n'
 assert struct.unpack_from('>II',raw,16)==(row['width'],row['height'])
 assert row['captureSourceSha256']==report['sourceSha256']and row['sha256']==sha(image)
 assert row['actualBlenderRender']is True and row.get('internalVisualReviewComplete')is True
assert (OUT/'layout.json').read_bytes()==(OUT/'staging/layout.json').read_bytes()
index={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'Eight original model templates and actual two-angle Blender contact sheet internally reviewed; gameplay flight, parade and user approval remain separate','models':[{'id':'spirits-v1','source':report['source'],'sourceSha256':report['sourceSha256'],'stagedRuntime':report['runtime'],'runtimeSha256':report['runtimeSha256'],'runtimeBytes':report['runtimeBytes'],'layout':(OUT/'layout.json').relative_to(ROOT).as_posix(),'layoutSha256':sha(OUT/'layout.json'),'stagedLayout':(OUT/'staging/layout.json').relative_to(ROOT).as_posix(),'templateIds':[t['id']for t in layout['templates']],'triangles':report['triangles']}],'images':report['rendered'],'verification':'output/world-v1-spirits-verification.json','hygieneVerification':'output/world-v1-spirits-hygiene-verification.json','localCoordinates':'X/Y-up/Z; roots at zero; front -Z; lowest tail/foot Y=0','runtimeMaterialPolicy':layout['runtimeMaterialPolicy'],'reservedLeaderSlot':layout['reservedLeaderSlot'],'userApproved':False,'runtimeIntegratedByThisAgent':False}
(OUT/'index.json').write_text(json.dumps(index,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'models':1,'templates':8,'images':1,'sourceSha256':report['sourceSha256'],'runtimeSha256':report['runtimeSha256']}))
