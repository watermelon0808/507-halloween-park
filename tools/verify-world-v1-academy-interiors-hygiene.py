"""Audit only the newly authored academy/interior review copies, locally."""
from pathlib import Path
import base64,json,urllib.request,datetime
ROOT=Path(__file__).resolve().parents[1];URL='http://127.0.0.1:8765'
def call(path,data=None):
 req=urllib.request.Request(URL+path,data=json.dumps(data).encode()if data is not None else None,headers={'Content-Type':'application/json'})
 with urllib.request.urlopen(req,timeout=30)as r:return json.load(r)
health=call('/health');capabilities=call('/capabilities');records=[]
folders=[ROOT/'assets/production/world-v1/academy-adventure-f',ROOT/'assets/production/world-v1/interiors-f']
paths=[ROOT/'docs/学院与室内F接线验收.md']+[p for folder in folders for p in folder.glob('*.png')if p.name!='review-contact-sheet.png']
for path in paths:
 result=call('/inspect',{'file':base64.b64encode(path.read_bytes()).decode(),'name':'input'+path.suffix})
 records.append({'path':path.relative_to(ROOT).as_posix(),'ok':result.get('ok'),'kind':result.get('kind'),'suspicious':result.get('suspicious'),'report':result.get('report')})
flagged=sum(bool(r['suspicious'].get('verdict'))if isinstance(r['suspicious'],dict)else bool(r['suspicious'])for r in records)
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'health':health,'capabilityKeys':list(capabilities),'files':len(records),'flaggedVerdicts':flagged,'records':records,'scope':'Local service metadata/Layer A audit only; original sources, Blender/exporter credits and image pixels preserved. No statistical rewrite or pixel watermark claim.'};out=ROOT/'output/world-v1-academy-interiors-hygiene.json';out.parent.mkdir(exist_ok=True);out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'files':len(records),'suspicious':flagged}))
