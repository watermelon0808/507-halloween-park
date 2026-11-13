"""Read-only local-service metadata audit of this batch's authored previews."""
import base64,hashlib,json,urllib.request,struct
from pathlib import Path
BASE=Path(__file__).resolve().parents[1]
def get(path):return json.load(urllib.request.urlopen('http://127.0.0.1:8765'+path,timeout=20))
health=get('/health');caps=get('/capabilities')
paths=[]
for zone in (BASE/'assets/production/seven-zones-v2').iterdir():
    if not zone.is_dir():continue
    for pattern in ['overview-*.png','landmark-*.png','approach-*.png']:paths.extend(zone.glob(pattern))
paths.extend((BASE/'assets/production/effect-carriers-v1').glob('*-side.png'))
paths.extend((BASE/'assets/production/outer-park-environment-v1').glob('*-day.png'))
paths.extend((BASE/'assets/production/outer-park-environment-v1').glob('*-night.png'))
paths.extend((BASE/'output/playwright').glob('zones14-*-final-*.png'))
paths.extend((BASE/'output/playwright').glob('outer14-*.png'))
records=[]
for path in sorted(paths):
    data=path.read_bytes();before=hashlib.sha256(data).hexdigest();body=json.dumps({'name':'input.png','file':base64.b64encode(data).decode('ascii')}).encode()
    request=urllib.request.Request('http://127.0.0.1:8765/inspect',data=body,headers={'Content-Type':'application/json'},method='POST')
    result=json.load(urllib.request.urlopen(request,timeout=30));report=result.get('report',{})
    record={'path':str(path.relative_to(BASE)),'sha256':before,'unchanged':hashlib.sha256(path.read_bytes()).hexdigest()==before,'has_ai_metadata':report.get('has_ai_metadata'),'has_c2pa':report.get('has_c2pa'),'findings':report.get('findings',[]),'notes':report.get('notes',[])}
    if report.get('has_ai_metadata'):
        at=8;matches=[];kinds=[]
        while at<len(data):
            length=struct.unpack_from('>I',data,at)[0];kind=data[at+4:at+8].decode('ascii');kinds.append(kind);body=data[at+8:at+8+length]
            offset=body.lower().find(b'cai:')
            if offset>=0:matches.append({'chunk':kind,'byteOffset':at+8+offset})
            at+=12+length
        false_positive=matches and all(m['chunk']=='IDAT'for m in matches)and report.get('findings')==['byte-scan C2PA markers: cai:']
        record['byteMarkerAudit']={'chunkTypes':list(dict.fromkeys(kinds)),'matches':matches}
        record['classification']='likely_false_positive: raw cai: bytes occur only inside compressed IDAT pixels, not metadata'if false_positive else'needs_review'
        record['confirmedAiMetadata']=False if false_positive else None
    records.append(record)
artifact={'scope':'This batch authored PNG previews/final runtime images only; read-only inspection, not pixel processing','service':{'version':health.get('version'),'exiftool':caps.get('tools',{}).get('exiftool'),'c2patool':caps.get('tools',{}).get('c2patool')},'images':records,'total':len(records),'rawScannerFlags':sum(bool(r['has_ai_metadata'])for r in records),'confirmedAiMetadataFields':sum(r.get('confirmedAiMetadata')is True for r in records),'needsReview':sum(r.get('classification')=='needs_review'for r in records),'allBytesUnchanged':all(r['unchanged']for r in records),'action':'No fields removed without confirmed AI-specific metadata; ordinary tool/author metadata and compressed pixel payloads preserved','limits':'C2PA tool unavailable. Inspection does not establish absence of secret-key or pixel-domain marks. No statistical rewriting, pixel removal or external service calls.'}
(BASE/'output/zones14-metadata-audit.json').write_text(json.dumps(artifact,indent=2),encoding='utf-8')
report=json.loads((BASE/'assets/production/seven-zones-v2/production-report.json').read_text(encoding='utf-8'))
(BASE/'output/zones14-reader-prose-audit.txt').write_text(report['authoring']+'\n'+'\n'.join(report['limits']),encoding='utf-8')
print(json.dumps({'images':len(records),'rawScannerFlags':artifact['rawScannerFlags'],'needsReview':artifact['needsReview'],'unchanged':artifact['allBytesUnchanged']}))
