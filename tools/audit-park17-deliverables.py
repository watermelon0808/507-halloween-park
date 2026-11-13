"""Inspect only screenshots generated for this content update; preserve bytes."""
import base64,concurrent.futures,datetime,hashlib,json,os,struct,urllib.request
from pathlib import Path
root=Path(__file__).resolve().parents[1]
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def request(route,payload=None):
    return json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8765'+route,data=None if payload is None else json.dumps(payload).encode(),headers=headers),timeout=40))
health=request('/health');caps=request('/capabilities');assert health.get('ok')
paths=sorted(set((root/'output/playwright').glob('park17-*.png'))|set((root/'output/playwright').glob('ride17-*.png')))
assert paths,'No current screenshots to inspect'
def inspect(path):
    data=path.read_bytes();digest=hashlib.sha256(data).hexdigest();response=request('/inspect',{'name':'input.png','file':base64.b64encode(data).decode()});assert response.get('ok')
    report=response.get('report',{});at=8;matches=[];chunks=[]
    while at<len(data):
        length=struct.unpack_from('>I',data,at)[0];kind=data[at+4:at+8].decode();body=data[at+8:at+8+length];chunks.append(kind)
        for marker in (b'cai:',b'c2ma'):
            if marker in body.lower():matches.append({'marker':marker.decode(),'chunk':kind})
        at+=length+12
        if kind=='IEND':break
    false=bool(matches)and all(m['chunk']=='IDAT'for m in matches)and set(chunks)<={'IHDR','IDAT','IEND'}and report.get('findings')in (['byte-scan C2PA markers: cai:'],['byte-scan C2PA markers: c2ma'])
    return {'path':path.relative_to(root).as_posix(),'sha256':digest,'unchanged':hashlib.sha256(path.read_bytes()).hexdigest()==digest,'report':report,'chunkTypes':list(dict.fromkeys(chunks)),'byteMarkerLocations':matches,'classification':'likely_false_positive_compressed_IDAT'if false else'needs_review'if report.get('has_ai_metadata')else'no AI-specific metadata reported'}
with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:records=list(pool.map(inspect,paths))
artifact={'version':'0.17','checkedAt':datetime.datetime.now().astimezone().isoformat(),'service':health,'tools':caps.get('tools'),'files':records,'total':len(records),'needsReview':sum(r['classification']=='needs_review'for r in records),'allBytesUnchanged':all(r['unchanged']for r in records),'action':'Read-only inspect of current update screenshots. No pixel changes or removal of ordinary author/exporter metadata. No claim about pixel-domain, secret-key or unavailable C2PA tools.'}
(root/'output/park17-metadata-audit.json').write_text(json.dumps(artifact,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:artifact[k]for k in['total','needsReview','allBytesUnchanged']}),flush=True)
if artifact['needsReview']:print(json.dumps([r['path']for r in records if r['classification']=='needs_review']),flush=True)
