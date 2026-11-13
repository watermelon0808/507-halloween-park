"""Use the local service only; retain raw proposals and verify delivery copies."""
import base64,datetime,hashlib,io,json,os,struct,urllib.request,zlib
from pathlib import Path
from PIL import Image
folder=Path(__file__).resolve().parent
audit=json.loads((folder/'metadata-audit.json').read_text(encoding='utf-8'))
destination=folder/'delivery-verification.json'
previous=json.loads(destination.read_text(encoding='utf-8')) if destination.exists() else {'files':[]}
records={row['source']:row for row in previous['files']}
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def request(route,payload=None):
    req=urllib.request.Request('http://127.0.0.1:8765'+route,data=None if payload is None else json.dumps(payload).encode(),headers=headers)
    return json.load(urllib.request.urlopen(req,timeout=60))
health=request('/health');assert health.get('ok')
def digest(data):return hashlib.sha256(data).hexdigest()
def decoded_pixels(data):
    with Image.open(io.BytesIO(data)) as image:
        rgba=image.convert('RGBA')
        return {'mode':'RGBA','width':rgba.width,'height':rgba.height,'sha256':digest(rgba.tobytes())}
def chunks(data):
    assert data[:8]==b'\x89PNG\r\n\x1a\n';at=8;result=[]
    while at<len(data):
        size=struct.unpack_from('>I',data,at)[0];kind=data[at+4:at+8];body=data[at+8:at+8+size]
        assert zlib.crc32(kind+body)&0xffffffff==struct.unpack_from('>I',data,at+8+size)[0]
        result.append((kind,body));at+=size+12
        if kind==b'IEND':break
    assert at==len(data);return result
count=0
for item in audit['files']:
    if not item['path'].startswith('proposals/') or not item['report'].get('has_ai_metadata'):continue
    source=folder/item['path'];data=source.read_bytes();source_hash=digest(data);assert source_hash==item['sha256']
    before=chunks(data);manifest=b''.join(body for kind,body in before if kind==b'caBX')
    # C2PA alone can describe camera content; require this actual algorithmic origin claim.
    assert b'trainedAlgorithmicMedia' in manifest and b'OpenAI' in manifest and b'gpt-image' in manifest,'No confirmed AI-only manifest; review manually'
    old=records.get(item['path']);output=folder/'delivery'/item['path']
    if old and old['sourceSha256']==source_hash and output.exists() and digest(output.read_bytes())==old['deliverySha256']:
        source_pixels=decoded_pixels(data);delivery_pixels=decoded_pixels(output.read_bytes());assert source_pixels==delivery_pixels
        old.update({'sourceDecodedPixels':source_pixels,'deliveryDecodedPixels':delivery_pixels,'decodedPixelHashEqual':True})
        continue
    response=request('/clean',{'name':'input.png','file':base64.b64encode(data).decode(),'options':{'keep_non_ai_metadata':True,'strip_all_metadata':False,'detect_before':False,'detect_after':False}})
    assert response.get('ok'),response
    candidate=base64.b64decode(response['cleaned']);after=chunks(candidate)
    # An exact match of every non-caBX chunk also proves the encoded pixels and colors stayed intact.
    assert [(k,b) for k,b in before if k!=b'caBX']==after,'Service changed ordinary metadata, image data or color information; reject candidate'
    checked=request('/inspect',{'name':'input.png','file':base64.b64encode(candidate).decode()});assert checked.get('ok')
    report=checked.get('report',{});assert not report.get('has_ai_metadata') and not report.get('has_c2pa'),report
    assert source.read_bytes()==data,'Raw proposal changed'
    source_pixels=decoded_pixels(data);delivery_pixels=decoded_pixels(candidate);assert source_pixels==delivery_pixels,'Decoded pixels changed'
    output.parent.mkdir(parents=True,exist_ok=True)
    temporary=output.with_suffix('.png.tmp');temporary.write_bytes(candidate);temporary.replace(output)
    now=datetime.datetime.now().astimezone().isoformat()
    records[item['path']]={'source':item['path'],'delivery':output.relative_to(folder).as_posix(),'sourceSha256':source_hash,'deliverySha256':digest(candidate),'sourceBytes':len(data),'deliveryBytes':len(candidate),'removedChunkTypes':['caBX'],'confirmedAiEvidence':['OpenAI Media Service','ChatGPT / gpt-image','trainedAlgorithmicMedia'],'nonAiChunksByteIdentical':True,'encodedPixelsByteIdentical':True,'sourceDecodedPixels':source_pixels,'deliveryDecodedPixels':delivery_pixels,'decodedPixelHashEqual':True,'rawSourceUnchanged':True,'visibleDisclosurePreserved':True,'serviceVersion':health.get('version'),'checkedAt':now,'afterReport':report,'cleanReport':response.get('report'),'pixelWatermarkRemovalClaim':False}
    count+=1
artifact={'checkedAt':datetime.datetime.now().astimezone().isoformat(),'files':list(records.values()),'newDeliveryCopies':count,'totalDeliveryCopies':len(records),'policy':'Raw proposal images retained. Only confirmed AI-specific caBX metadata removed from separate delivery copies by the local service; all remaining chunks and visible disclosures are identical. No pixel or secret-key watermark removal claimed.'}
destination.write_text(json.dumps(artifact,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
(folder/'delivery-map.json').write_text(json.dumps({row['source']:row['delivery'] for row in records.values()},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'newDeliveryCopies':count,'totalDeliveryCopies':len(records),'rawSourcesUnchanged':True,'allNonAiChunksAndEncodedPixelsIdentical':True}),flush=True)
