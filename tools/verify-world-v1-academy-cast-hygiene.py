"""Inspect only newly produced character review copies with the local service."""
from pathlib import Path
import base64,json,urllib.request,datetime
ROOT=Path(__file__).resolve().parents[1];URL='http://127.0.0.1:8765'
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def call(path,data=None):
 req=urllib.request.Request(URL+path,data=json.dumps(data).encode()if data is not None else None,headers={'Content-Type':'application/json'})
 with opener.open(req,timeout=15)as r:return json.load(r)
health=call('/health');capabilities=call('/capabilities');records=[]
base=ROOT/'assets/production/world-v1/parade-cast-f'
paths=[ROOT/'docs/学院与亡灵嘉宾模型F验收.md']
for folder in [base/'academy-cast',base/'coco-coraline']:
 paths.extend(sorted(folder.glob('*-source-review.png')))
 paths.extend(folder.glob('review-contact-sheet.png'))
for path in paths:
 result=call('/inspect',{'file':base64.b64encode(path.read_bytes()).decode(),'name':'input'+path.suffix})
 records.append({'path':path.relative_to(ROOT).as_posix(),'ok':result.get('ok'),'kind':result.get('kind'),'suspicious':result.get('suspicious'),'report':result.get('report')})
flagged=sum(bool(r['suspicious'].get('verdict'))if isinstance(r['suspicious'],dict)else bool(r['suspicious'])for r in records)
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'health':health,'capabilityKeys':list(capabilities),'files':len(records),'flaggedVerdicts':flagged,'records':records,'scope':'Local service metadata/Layer A audit of these new copies only. Original references, Blender source/exporter credits and image pixels preserved; no statistical rewrite or pixel watermark claim.'}
out=ROOT/'output/world-v1-academy-cast-hygiene.json';out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'files':len(records),'suspicious':flagged}))
