"""Local metadata/Layer-A audit for only current owned G delivery copies."""
from pathlib import Path
import base64,concurrent.futures,datetime,hashlib,json,os,urllib.request
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-g'
index=json.loads((BASE/'forest-current-candidates.json').read_text(encoding='utf-8'));headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def call(route,data=None):
 req=urllib.request.Request('http://127.0.0.1:8765'+route,data=json.dumps(data).encode()if data is not None else None,headers=headers)
 with urllib.request.urlopen(req,timeout=40)as r:return json.load(r)
health=call('/health');caps=call('/capabilities');assert health.get('ok')
paths=sorted({ROOT/file for file in index['files']if file.endswith('.png')})
def inspect(path):
 data=path.read_bytes();digest=hashlib.sha256(data).hexdigest();result=call('/inspect',{'name':'input.png','file':base64.b64encode(data).decode()});assert result.get('ok');report=result.get('report',{});assert hashlib.sha256(path.read_bytes()).hexdigest()==digest
 return {'path':path.relative_to(ROOT).as_posix(),'sha256':digest,'hasAiMetadata':report.get('has_ai_metadata',False),'findings':report.get('findings',[]),'notes':report.get('notes',[]),'bytesUnchanged':True}
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as pool:records=list(pool.map(inspect,paths))
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Only PNG views in the current G source/comparison deliverable manifest. Neutral input.png HTTP names; inspect only, no pixel or metadata rewriting.','health':health,'capabilities':caps,'checkedImages':len(records),'confirmedAiMetadata':sum(bool(row['hasAiMetadata'])for row in records),'records':records,'limitations':['C2PA coverage depends on reported c2patool capability; unavailable validator is not verified absence.','No pixel, secret-key or statistical fingerprint detection/removal performed.','.blend and GLB are not supported containers of this metadata service and were not rewritten; original source/exporter/copyright credits retained.']}
assert report['confirmedAiMetadata']==0,'Confirmed AI-specific metadata needs selective handling; preserve originals.'
(BASE/'forest-hygiene-current-source-views.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
prose=[]
for batch in index['batches']+index['comparisonBatches']:
 for row in batch['characters']:
  prose.extend([row['name'],row.get('specificRevision')or'',*row.get('remaining',[]),*row.get('sourceFindings',[])])
(BASE/'forest-prose-for-hygiene.txt').write_text('\n'.join(dict.fromkeys(prose))+'\n',encoding='utf-8')
print(json.dumps({'images':len(records),'confirmedAiMetadata':0,'allBytesUnchanged':True,'proseExtractedForLayerA':True}))
