"""Read-only K browser PNG metadata audit through the existing loopback service."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import base64,datetime,hashlib,json,re,struct,urllib.request,zlib
ROOT=Path(__file__).resolve().parents[1]
sha=lambda b:hashlib.sha256(b).hexdigest()
def call(route,payload=None):
    request=urllib.request.Request('http://127.0.0.1:8765'+route,json.dumps(payload).encode()if payload is not None else None,{'Content-Type':'application/json'})
    with urllib.request.urlopen(request,timeout=30)as response:return json.load(response)
health,capabilities=call('/health'),call('/capabilities');selectionStartedAt=datetime.datetime.now(datetime.timezone.utc).isoformat()
files=sorted((ROOT/'output/playwright').glob('K-*.png'));assert files
def inspect(file):
    raw=file.read_bytes();digest=sha(raw);assert raw[:8]==b'\x89PNG\r\n\x1a\n';chunks=[];position=8
    while position<len(raw):
        length=struct.unpack_from('>I',raw,position)[0];kind=raw[position+4:position+8].decode('ascii');begin=position+8;end=begin+length;assert end+4<=len(raw);data=raw[begin:end];assert zlib.crc32(raw[position+4:end])&0xffffffff==struct.unpack_from('>I',raw,end)[0]
        chunks.append({'type':kind,'start':position,'dataStart':begin,'dataEnd':end,'bytes':length,'sha256':sha(data),'key':data.split(b'\x00',1)[0].decode('latin1')if kind in ['tEXt','iTXt','zTXt']else None});position=end+4
        if kind=='IEND':assert position==len(raw);break
    result=call('/inspect',{'name':'input.png','file':base64.b64encode(raw).decode()});report=result.get('report',{});suspicious=result.get('suspicious',{});flag=bool(suspicious.get('verdict'))if isinstance(suspicious,dict)else bool(suspicious);flag=flag or bool(report.get('has_ai_metadata'))or bool(report.get('has_c2pa'))
    markers=[{'offset':m.start(),'chunk':next((c['type']for c in chunks if c['dataStart']<=m.start()and m.end()<=c['dataEnd']),'outside-data')}for m in re.finditer(b'c2pa',raw,re.I)]
    metadata=[c for c in chunks if c['type']not in ['IHDR','IDAT','IEND','sRGB','gAMA','cHRM','pHYs']];confirmed=[]
    for chunk in metadata:
        if chunk['type']=='caBX':confirmed.append({'type':'C2PA/JUMBF container','chunk':chunk['type']})
        if chunk['key']and re.search(r'(?i)c2pa|synthid|ai[_-]?generated|aigc|digital[s ]?source[type ]?',chunk['key']):confirmed.append({'type':'Provenance metadata key requiring review','key':chunk['key']})
    idat_only=bool(flag and markers and all(m['chunk']=='IDAT'for m in markers)and not metadata)
    if flag and not idat_only and not confirmed:confirmed.append({'type':'Service-flagged metadata requires manual review','findings':report.get('findings',[])})
    assert file.read_bytes()==raw
    return{'file':file.relative_to(ROOT).as_posix(),'sha256':digest,'result':result,'chunks':chunks,'rawC2paMarkerLocations':markers,'serviceFlagged':flag,'idatOnlyByteScanFalseFlag':idat_only,'confirmedOrUnresolvedAiFields':confirmed,'modified':False}
with ThreadPoolExecutor(max_workers=3)as pool:records=list(pool.map(inspect,files))
flagged=[r for r in records if r['serviceFlagged']];unresolved=[r for r in records if r['confirmedOrUnresolvedAiFields']]
audit={'schemaVersion':1,'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'selectionStartedAt':selectionStartedAt,'auditor':{'file':Path(__file__).relative_to(ROOT).as_posix(),'sha256':sha(Path(__file__).read_bytes())},'scope':'Only current output/playwright/K-*.png browser evidence. Loopback metadata inspection and PNG chunk/CRC checks; no cleaning, pixel editing, statistical rewriting or source changes.','health':health,'capabilities':capabilities,'records':records,'flagged':flagged,'inspected':len(records),'filesModified':0,'pixelsAndOrdinaryMetadataPreserved':True,'layerBRun':False,'limits':['C2PA conclusions are limited to recorded service capabilities and actual PNG chunk evidence.','No claim about pixel/secret-key watermark removal or human authorship.','Screenshots include intermediate and failure states; metadata checks do not grant visual approval.']}
(ROOT/'output/K-browser-metadata-audit.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
review={'schemaVersion':1,'sourceAudit':'output/K-browser-metadata-audit.json','sourceAuditSha256':sha((ROOT/'output/K-browser-metadata-audit.json').read_bytes()),'inspected':len(records),'serviceFlags':len(flagged),'idatOnlyFalseFlags':sum(r['idatOnlyByteScanFalseFlag']for r in records),'confirmedOrUnresolvedAiFieldFiles':len(unresolved),'reviews':[{'file':r['file'],'sha256':r['sha256'],'markers':r['rawC2paMarkerLocations'],'idatOnlyFalseFlag':r['idatOnlyByteScanFalseFlag'],'confirmedOrUnresolvedAiFields':r['confirmedOrUnresolvedAiFields']}for r in flagged],'filesModified':0,'pixelsAndOrdinaryMetadataPreserved':True}
(ROOT/'output/K-browser-metadata-review.json').write_text(json.dumps(review,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print(json.dumps({k:review[k]for k in ['inspected','serviceFlags','idatOnlyFalseFlags','confirmedOrUnresolvedAiFieldFiles','filesModified']}))
if unresolved:raise SystemExit('Metadata flag requires review; no files were altered.')
