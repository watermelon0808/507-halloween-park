"""Incremental, read-only audit of this review's delivery PNG copies."""
import argparse,base64,concurrent.futures,datetime,hashlib,json,os,struct,urllib.request,zlib
from pathlib import Path

folder=Path(__file__).resolve().parent
destination=folder/'metadata-audit.json'
args=argparse.ArgumentParser();args.add_argument('--final',action='store_true');options=args.parse_args()
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def request(route,payload=None):
    req=urllib.request.Request('http://127.0.0.1:8765'+route,data=None if payload is None else json.dumps(payload).encode(),headers=headers)
    return json.load(urllib.request.urlopen(req,timeout=60))
health=request('/health');caps=request('/capabilities');assert health.get('ok')
now=datetime.datetime.now().astimezone().isoformat()
old=json.loads(destination.read_text(encoding='utf-8-sig')) if destination.exists() else {}
cache={row['path']:row for row in old.get('files',[])}
paths=sorted(set((folder/'proposals').glob('*.png'))|set((folder/'current').glob('*.png'))|set(folder.rglob('review-*.png')))
assert paths,'No delivery PNGs found'

def container(data):
    assert data[:8]==b'\x89PNG\r\n\x1a\n','Not a PNG'
    at=8;chunks=[];markers=[];crc=True;pixel_parts=[]
    while at<len(data):
        length=struct.unpack_from('>I',data,at)[0];kind=data[at+4:at+8];body=data[at+8:at+8+length]
        assert at+12+length<=len(data),'Truncated PNG'
        crc=crc and zlib.crc32(kind+body)&0xffffffff==struct.unpack_from('>I',data,at+8+length)[0]
        name=kind.decode('ascii');chunks.append({'type':name,'bytes':length})
        if kind==b'IDAT':pixel_parts.append(body)
        for marker in (b'cai:',b'c2ma',b'c2pa',b'jumb'):
            offset=body.lower().find(marker)
            while offset>=0:
                markers.append({'marker':marker.decode(),'chunk':name,'fileOffset':at+8+offset})
                offset=body.lower().find(marker,offset+1)
        at+=length+12
        if kind==b'IEND':break
    assert at==len(data) and crc,'PNG structure or CRC failed'
    width,height=struct.unpack_from('>II',data,16)
    return {'width':width,'height':height,'chunkTypes':list(dict.fromkeys(c['type'] for c in chunks)),'chunks':chunks,'allChunkCrcValid':crc,'byteMarkerLocations':markers,'compressedPixelPayloadSha256':hashlib.sha256(b''.join(pixel_parts)).hexdigest()}

def inspect(path):
    data=path.read_bytes();digest=hashlib.sha256(data).hexdigest();relative=path.relative_to(folder).as_posix();previous=cache.get(relative)
    if previous and previous['sha256']==digest and previous.get('serviceVersion')==health.get('version'):
        result={**previous,'cachedThisRun':True,'lastSeenAt':now}
        assert result.get('bytesUnchanged') is True
        return result
    response=request('/inspect',{'name':'input.png','file':base64.b64encode(data).decode()});assert response.get('ok'),response
    report=response.get('report',{});structure=container(data);findings=report.get('findings',[])
    byte_only=bool(findings) and all(item.startswith('byte-scan C2PA markers: ') for item in findings)
    idat_only=bool(structure['byteMarkerLocations']) and all(m['chunk']=='IDAT' for m in structure['byteMarkerLocations'])
    plain_png=set(structure['chunkTypes'])=={'IHDR','IDAT','IEND'}
    false_positive=byte_only and idat_only and plain_png
    flagged=report.get('has_ai_metadata') or report.get('has_c2pa')
    classification='likely_false_positive_compressed_IDAT' if false_positive else 'requires_review' if flagged else 'no_ai_specific_metadata_reported'
    unchanged=hashlib.sha256(path.read_bytes()).hexdigest()==digest;assert unchanged,'Source changed during audit'
    return {'path':relative,'bytes':len(data),'sha256':digest,'checkedAt':now,'lastSeenAt':now,'cachedThisRun':False,'serviceVersion':health.get('version'),'report':report,'container':structure,'classification':classification,'bytesUnchanged':unchanged,'action':'read-only inspect; original pixels and all ordinary metadata preserved'}

with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:records=list(pool.map(inspect,paths))
verification_path=folder/'delivery-verification.json'
deliveries=json.loads(verification_path.read_text(encoding='utf-8')).get('files',[]) if verification_path.exists() else []
verified=[]
for row in records:
    row.pop('resolvedByDeliveryCopy',None)
    match=next((d for d in deliveries if d['source']==row['path'] and d['sourceSha256']==row['sha256']),None)
    if match:
        path=folder/match['delivery']
        assert path.exists() and hashlib.sha256(path.read_bytes()).hexdigest()==match['deliverySha256'],'Delivery copy changed after verification'
        assert match['nonAiChunksByteIdentical'] and match['decodedPixelHashEqual'] and match['rawSourceUnchanged']
        assert not match['afterReport'].get('has_ai_metadata') and not match['afterReport'].get('has_c2pa')
        row['resolvedByDeliveryCopy']=match['delivery'];verified.append(match)
counts={'proposals':sum(r['path'].startswith('proposals/') for r in records),'current':sum(r['path'].startswith('current/') for r in records),'reviewScreenshots':sum(Path(r['path']).name.startswith('review-') for r in records)}
if options.final:
    assert counts['proposals']==8 and {Path(r['path']).name[0] for r in records if r['path'].startswith('proposals/')}==set('ABCDEFGH'),'Eight concept proposals are not complete'
    assert counts['current']==16 and counts['reviewScreenshots']>0,'Current previews or review screenshots are incomplete'
    assert len(verified)==8,'Each concept needs its separately verified delivery copy'
    assert not any(r['classification']=='requires_review' and not r.get('resolvedByDeliveryCopy') for r in records),'Unresolved metadata finding'
artifact={'scope':str(folder),'checkedAt':now,'final':options.final,'service':health,'tools':caps.get('tools'),'files':records,'total':len(records),'newlyInspected':sum(not r['cachedThisRun'] for r in records),'cacheHits':sum(r['cachedThisRun'] for r in records),'requiresReview':sum(r['classification']=='requires_review' and not r.get('resolvedByDeliveryCopy') for r in records),'rawOriginalsWithAiMetadata':sum(r['report'].get('has_ai_metadata',False) for r in records),'likelyFalsePositives':sum(r['classification'].startswith('likely_false_positive') for r in records),'allBytesUnchanged':all(r['bytesUnchanged'] for r in records),'cleanedCopies':verified,'limitations':['C2PA inspection is limited by the actual available service tools. Compressed IDAT marker matches are only classified with PNG container evidence.','No pixel-domain or secret-key watermark inspection or removal is claimed.','Visible art-concept and pending-approval disclosures, pixels, ordinary Blender metadata and raw generated originals are retained.'],'action':'Read-only inspection of raw originals and existing copies. Any separate metadata-cleaned delivery copies are explicitly tracked with source/delivery hashes and equal decoded pixels.'}
artifact['counts']=counts
temporary=destination.with_suffix('.json.tmp');temporary.write_text(json.dumps(artifact,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');temporary.replace(destination)
print(json.dumps({key:artifact[key] for key in ('total','newlyInspected','cacheHits','requiresReview','likelyFalsePositives','allBytesUnchanged','final')}),flush=True)
if artifact['requiresReview']:print(json.dumps([{'path':r['path'],'findings':r['report'].get('findings')} for r in records if r['classification']=='requires_review' and not r.get('resolvedByDeliveryCopy')],ensure_ascii=False),flush=True)
