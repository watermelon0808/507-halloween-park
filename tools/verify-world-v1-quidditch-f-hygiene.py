"""Local metadata and reader-text audit of these new review copies only."""
from pathlib import Path
import base64,json,urllib.request,datetime
ROOT=Path(__file__).resolve().parents[1];URL='http://127.0.0.1:8765';opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def call(path,data=None):
 req=urllib.request.Request(URL+path,data=json.dumps(data).encode()if data is not None else None,headers={'Content-Type':'application/json'})
 with opener.open(req,timeout=15)as r:return json.load(r)
health=call('/health');capabilities=call('/capabilities');base=ROOT/'assets/production/world-v1/quidditch-f';images=json.loads((base/'render-index.json').read_text(encoding='utf-8'));paths=[ROOT/'docs/镜湖魁地奇F接线与验收.md',*[ROOT/r['path']for r in images]];records=[]
for path in paths:
 result=call('/inspect',{'file':base64.b64encode(path.read_bytes()).decode(),'name':'input'+path.suffix});records.append({'path':path.relative_to(ROOT).as_posix(),'ok':result.get('ok'),'kind':result.get('kind'),'suspicious':result.get('suspicious'),'report':result.get('report')})
flagged=sum(bool(r['suspicious'].get('verdict'))if isinstance(r['suspicious'],dict)else bool(r['suspicious'])for r in records)
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'health':health,'capabilityKeys':list(capabilities),'files':len(records),'flaggedVerdicts':flagged,'records':records,'scope':'Local service inspection of the new reader document and nine actual source review PNG copies only. No Layer B, pixel editing, source file or Blender attribution deletion; GLB/BLEND are outside this metadata service format support.'};out=ROOT/'output/world-v1-quidditch-f-hygiene.json';out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'files':len(records),'suspicious':flagged}))
