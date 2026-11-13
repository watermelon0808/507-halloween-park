"""Inspect only this update's browser PNGs via the authorized local service."""
import base64,hashlib,json,os,urllib.request
from pathlib import Path
root=Path(__file__).resolve().parents[1]
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def request(path,payload=None):
    body=None if payload is None else json.dumps(payload).encode()
    return json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8765'+path,data=body,headers=headers),timeout=40))
health=request('/health');caps=request('/capabilities');assert health.get('ok')
records=[]
for path in sorted((root/'output/playwright').glob('motion151-*.png')):
    data=path.read_bytes();before=hashlib.sha256(data).hexdigest()
    response=request('/inspect',{'name':'input.png','file':base64.b64encode(data).decode()});assert response.get('ok')
    report=response.get('report',{});assert not report.get('has_ai_metadata'),report
    records.append({'path':path.relative_to(root).as_posix(),'sha256':before,'unchanged':hashlib.sha256(path.read_bytes()).hexdigest()==before,'report':report})
assert all(r['unchanged']for r in records)
out={'version':'0.15.1','service':health,'tools':caps.get('tools'),'files':records,'confirmedAiMetadata':0,'action':'Inspection only; all image bytes and legitimate metadata preserved. No pixel-domain or secret-key watermark absence claim.'}
(root/'output/motion151-metadata-audit.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'files':len(records),'aiMetadataReported':0,'allBytesUnchanged':True}))
