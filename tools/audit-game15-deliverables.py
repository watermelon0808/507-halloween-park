"""Read-only V3/0.15 PNG metadata inspection; safe to rerun incrementally.

Uses the existing localhost service, never writes image files or invokes clean.
If unavailable, use the official Watermarks-Service.cmd -Action start entry.
"""
import base64,concurrent.futures,datetime,hashlib,json,os,struct,urllib.request
from pathlib import Path

BASE=Path(__file__).resolve().parents[1];OUT=BASE/'output/game15-metadata-audit.json';URL='http://127.0.0.1:8765'
REGIONS=['sky','ocean','underground','forest','academy','ancient','anime','trial','expedition']
HEADERS={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):HEADERS['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def get(path):return json.load(urllib.request.urlopen(urllib.request.Request(URL+path,headers=HEADERS),timeout=15))
health=get('/health')
if not health.get('ok'):raise RuntimeError('Existing localhost metadata service is unhealthy; no fallback or new service started')
caps=get('/capabilities')
def sha(data):return hashlib.sha256(data).hexdigest()
def key(path):return str(path.resolve()).replace('\\','/').casefold()
cache={}
for name in['civil-v3-metadata-audit.json','game15-metadata-audit.json']:
    source=BASE/'output'/name
    if not source.exists():continue
    prior=json.loads(source.read_text(encoding='utf-8-sig'))
    if prior.get('service',{}).get('version')!=health.get('version'):continue
    for record in prior.get('images',[]):
        if record.get('path')and record.get('sha256'):cache[key(BASE/record['path'])]={**record,'cachedAudit':'output/'+name}
def collect():
    paths=[p for id in REGIONS for p in(BASE/'assets/production/seven-zones-v3'/id).glob('*.png')]
    paths.extend((BASE/'assets/production/seven-zones-v3/materials').glob('*/game_512/*.png'))
    paths.extend((BASE/'output/playwright').glob('*15*.png'))
    return sorted(set(p for p in paths if p.is_file()))
def inspect(path):
    data=path.read_bytes();digest=sha(data)
    payload=json.dumps({'name':'input.png','file':base64.b64encode(data).decode('ascii')}).encode()
    request=urllib.request.Request(URL+'/inspect',data=payload,headers=HEADERS,method='POST')
    result=json.load(urllib.request.urlopen(request,timeout=40))
    if not result.get('ok'):raise RuntimeError('Metadata inspect rejected a PNG')
    report=result.get('report',{});at=8;chunks=[];matches=[]
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):raise ValueError('Invalid PNG signature')
    while at<len(data):
        if at+12>len(data):raise ValueError('Truncated PNG chunk')
        length=struct.unpack_from('>I',data,at)[0];end=at+12+length
        if end>len(data):raise ValueError('Invalid PNG payload length')
        kind=data[at+4:at+8].decode('ascii');chunks.append(kind);body=data[at+8:at+8+length];start=0
        while(offset:=body.lower().find(b'cai:',start))>=0:
            matches.append({'chunk':kind,'byteOffset':at+8+offset});start=offset+4
        at=end
        if kind=='IEND':break
    false=bool(matches)and all(m['chunk']=='IDAT'for m in matches)and report.get('findings')==['byte-scan C2PA markers: cai:']
    flagged=bool(report.get('has_ai_metadata'))
    return {'path':path.relative_to(BASE).as_posix(),'sha256':digest,'bytes':len(data),'unchanged':sha(path.read_bytes())==digest,
            'has_ai_metadata':report.get('has_ai_metadata'),'has_c2pa':report.get('has_c2pa'),'findings':report.get('findings',[]),'notes':report.get('notes',[]),
            'classification':'likely_false_positive_compressed_IDAT'if false else'needs_review'if flagged else'no AI-specific metadata reported',
            'confirmedAiMetadataFields':[],'chunkAudit':{'chunkTypes':list(dict.fromkeys(chunks)),'rawCaiMatches':matches,'trailingBytes':len(data)-at}}
records={};inspected=0;reused=0
for iteration in range(3):
    todo=[]
    for path in collect():
        k=key(path);digest=sha(path.read_bytes())
        if k in records and records[k]['sha256']==digest:continue
        prior=cache.get(k)
        if prior and prior['sha256']==digest:
            records[k]={**prior,'unchanged':True,'reusedSamePathAndSha256':True,'confirmedAiMetadataFields':prior.get('confirmedAiMetadataFields',[])};reused+=1
        else:todo.append(path)
    if not todo:break
    print('INSPECT_NEW_OR_CHANGED',len(todo),flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:
        for count,(path,record)in enumerate(zip(todo,pool.map(inspect,todo)),1):
            records[key(path)]=record;inspected+=1
            if count%15==0:print('INSPECTED',count,'of',len(todo),flush=True)
images=sorted(records.values(),key=lambda r:r['path'])
for record in images:record['unchanged']=sha((BASE/record['path']).read_bytes())==record['sha256']
coverage={id:sum(r['path'].startswith('assets/production/seven-zones-v3/'+id+'/')for r in images)for id in REGIONS}
artifact={'scope':'All nine V3 regional immediate PNG previews, Blender-generated materials/*/game_512/*.png derivative copies and currently existing output/playwright/*15*.png screenshots. Excludes original CC0 JPG downloads, other textures subfolders, binary sources and unrelated historical files.',
 'auditedAt':datetime.datetime.now().astimezone().isoformat(),'service':{'url':URL,'version':health.get('version'),'exiftool':caps.get('tools',{}).get('exiftool'),'c2patool':caps.get('tools',{}).get('c2patool')},
 'images':images,'total':len(images),'regionalPreviewCounts':coverage,'browserPNGCount':sum(r['path'].startswith('output/playwright/')for r in images),'derivedMaterialPNGCount':sum('/materials/'in r['path']for r in images),
 'serviceInspectCallsThisRun':inspected,'reusedSamePathAndSha256':reused,'rawScannerFlags':sum(bool(r['has_ai_metadata'])for r in images),'confirmedAiMetadataFields':sum(len(r['confirmedAiMetadataFields'])for r in images),
 'likelyFalsePositives':sum(r['classification'].startswith('likely_false_positive')for r in images),'needsReview':sum(r['classification']=='needs_review'for r in images),'allBytesUnchanged':all(r['unchanged']for r in images),
 'action':'No image bytes, pixels or metadata modified. Only inspect called with stable name input.png. Legitimate Blender/tool/source metadata retained.',
 'incremental':'Rerun python tools/audit-game15-deliverables.py after final browser screenshots; only new or hash-changed files require service inspect.',
 'limits':'Service tools availability recorded above. C2PA inspection is limited when c2patool is unavailable. No secret-key or pixel-domain watermark absence claim, no pixel removal, no statistical rewriting and no external service calls.'}
OUT.write_text(json.dumps(artifact,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:artifact[k]for k in['total','browserPNGCount','serviceInspectCallsThisRun','reusedSamePathAndSha256','rawScannerFlags','confirmedAiMetadataFields','likelyFalsePositives','needsReview','allBytesUnchanged']},ensure_ascii=False),flush=True)
