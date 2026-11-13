"""Read-only local-service inspection of this batch's remaining PNG deliverables.

No clean/detect endpoint, pixel processing, image writes or service management.
The stable upload name is always input.png; prior audit coverage is hash checked.
"""
import base64, concurrent.futures, datetime, hashlib, json, os, struct, urllib.request, zlib
from pathlib import Path

BASE=Path(__file__).resolve().parents[1]
OUT=BASE/'output/game14-additional-metadata-audit.json'
URL='http://127.0.0.1:8765'
HEADERS={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):
    HEADERS['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def get(endpoint):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL+endpoint,headers=HEADERS),timeout=20))
health=get('/health');caps=get('/capabilities')
if not health.get('ok'):raise RuntimeError('Existing watermark service is not healthy; no fallback or service startup attempted')
def sha(data):return hashlib.sha256(data).hexdigest()
def key(path):return str(path.resolve()).replace('\\','/').casefold()
def report_path(path):return path.relative_to(BASE).as_posix()
def covered(report):
    return {key(BASE/r['path']):r for r in report.get('images',[])if r.get('path')and r.get('sha256')}
zone=BASE/'output/zones14-metadata-audit.json'
zone_coverage=covered(json.loads(zone.read_text(encoding='utf-8-sig')))if zone.exists()else{}
previous=json.loads(OUT.read_text(encoding='utf-8-sig'))if OUT.exists()else{}
previous_coverage=covered(previous)if previous.get('service',{}).get('version')==health.get('version')else{}
requested_release=['output/playwright/release14-entry-day.png','output/playwright/release14-entry-night.png']
def collect():
    paths=[]
    for directory in ['skeleton-v1','world-details-v1','legacy-adventures-v1','lake-basin-v2']:
        paths.extend((BASE/'assets/production'/directory).rglob('*.png'))
    for pattern in ['final14-*.png','legacy14-*.png','root14-*.png','minecart14-*.png']:
        paths.extend((BASE/'output/playwright').glob(pattern))
    paths.extend(BASE/p for p in requested_release if(BASE/p).exists())
    return sorted(set(p for p in paths if p.is_file()))

def chunk_audit(data):
    if not data.startswith(b'\x89PNG\r\n\x1a\n'):raise ValueError('Invalid PNG signature')
    at=8;chunks=[];matches=[];fields=[]
    while at<len(data):
        if at+12>len(data):raise ValueError('Truncated PNG chunk')
        length=struct.unpack_from('>I',data,at)[0];end=at+12+length
        if end>len(data):raise ValueError('Truncated PNG payload')
        kind=data[at+4:at+8].decode('ascii');payload=data[at+8:at+8+length]
        chunks.append(kind)
        for marker in [b'cai:',b'c2pa',b'jumb']:
            start=0
            while(offset:=payload.lower().find(marker,start))>=0:
                matches.append({'marker':marker.decode(),'chunk':kind,'byteOffset':at+8+offset});start=offset+len(marker)
        if kind in ['tEXt','zTXt','iTXt']:
            keyword,rest=payload.split(b'\0',1);text=''
            if kind=='tEXt':text=rest.decode('latin-1','replace')
            elif kind=='zTXt'and rest[:1]==b'\0':text=zlib.decompress(rest[1:]).decode('latin-1','replace')
            elif kind=='iTXt':
                compression,method=rest[:2];remaining=rest[2:];language,remaining=remaining.split(b'\0',1);translated,textbytes=remaining.split(b'\0',1)
                text=(zlib.decompress(textbytes)if compression else textbytes).decode('utf-8','replace')
            fields.append({'chunk':kind,'keyword':keyword.decode('latin-1','replace'),'value':text[:2000],'truncated':len(text)>2000})
        at=end
        if kind=='IEND':break
    return {'chunkTypes':list(dict.fromkeys(chunks)),'markerMatches':matches,'textFields':fields,'trailingBytes':len(data)-at}

def inspect(path):
    data=path.read_bytes();digest=sha(data)
    body=json.dumps({'name':'input.png','file':base64.b64encode(data).decode('ascii')}).encode()
    request=urllib.request.Request(URL+'/inspect',data=body,headers=HEADERS,method='POST')
    result=json.load(urllib.request.urlopen(request,timeout=45))
    if not result.get('ok'):raise RuntimeError('Local inspect failed: '+report_path(path))
    report=result.get('report',{});chunks=chunk_audit(data)
    flags=bool(report.get('has_ai_metadata'));findings=report.get('findings',[])
    cai_matches=[m for m in chunks['markerMatches']if m['marker']=='cai:']
    idat_only=(findings==['byte-scan C2PA markers: cai:']and cai_matches and all(m['chunk']=='IDAT'for m in cai_matches))
    classification='no AI-specific metadata reported'
    if flags:classification='likely_false_positive: cai: occurs only in compressed IDAT pixel data, not a metadata chunk'if idat_only else'needs_review'
    return {'path':report_path(path),'sha256':digest,'bytes':len(data),'unchanged':sha(path.read_bytes())==digest,
            'has_ai_metadata':report.get('has_ai_metadata'),'has_c2pa':report.get('has_c2pa'),'findings':findings,'notes':report.get('notes',[]),
            'classification':classification,'confirmedAiMetadataFields':[],
            'chunkAudit':chunks,'localServiceInspected':True}

records={};excluded={};service_calls=0;cached=0
for iteration in range(3):
    pending=[]
    for path in collect():
        k=key(path);digest=sha(path.read_bytes())
        prior=zone_coverage.get(k)
        if prior and prior['sha256']==digest:
            excluded[k]={'path':report_path(path),'sha256':digest,'audit':'output/zones14-metadata-audit.json'};continue
        if k in records and records[k]['sha256']==digest:continue
        prior=previous_coverage.get(k)
        if prior and prior['sha256']==digest:
            records[k]={**prior,'unchanged':True,'reusedUnchangedPreviousInspection':True};cached+=1
        else:pending.append(path)
    if not pending:break
    print('READ_ONLY_INSPECT',iteration+1,len(pending),flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3)as pool:
        for count,(path,record)in enumerate(zip(pending,pool.map(inspect,pending)),1):
            records[key(path)]=record;service_calls+=1
            if count%10==0:print('INSPECTED',count,'of',len(pending),flush=True)
images=sorted(records.values(),key=lambda r:r['path'])
for record in images:record['unchanged']=sha((BASE/record['path']).read_bytes())==record['sha256']
pending_release=[p for p in requested_release if not(BASE/p).exists()]
artifact={'scope':'Only this batch production previews and final14/legacy14/root14/minecart14/release14-entry screenshots. Read-only metadata audit, no pixel-domain detection or processing.',
 'auditedAt':datetime.datetime.now().astimezone().isoformat(),'service':{'url':URL,'version':health.get('version'),'exiftool':caps.get('tools',{}).get('exiftool'),'c2patool':caps.get('tools',{}).get('c2patool')},
 'images':images,'total':len(images),'excludedPreviouslyAudited':list(excluded.values()),'excludedCount':len(excluded),
 'serviceInspectCallsThisRun':service_calls,'reusedUnchangedPreviousInspections':cached,'rawScannerFlags':sum(bool(r['has_ai_metadata'])for r in images),
 'confirmedAiMetadataFields':sum(len(r['confirmedAiMetadataFields'])for r in images),'needsReview':sum(r['classification']=='needs_review'for r in images),
 'allBytesUnchanged':all(r['unchanged']for r in images),'pendingRequestedReleaseImages':pending_release,
 'action':'No image bytes or metadata changed. Unconfirmed scanner hits do not authorize stripping legitimate metadata or compressed pixels.',
 'limits':'c2patool availability recorded above; unavailable tool limits C2PA inspection. Does not establish absence of secret-key or pixel-domain marks; no statistical rewriting or external-service calls.'}
OUT.write_text(json.dumps(artifact,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({k:artifact[k]for k in['total','excludedCount','serviceInspectCallsThisRun','rawScannerFlags','confirmedAiMetadataFields','needsReview','allBytesUnchanged','pendingRequestedReleaseImages']},ensure_ascii=False),flush=True)
