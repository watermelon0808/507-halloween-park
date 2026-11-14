"""Metadata-only local-service inspection of new H2 review outputs."""
from pathlib import Path
import base64,hashlib,json,struct,urllib.request
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/shops-h2/books-03'
def get(path):
    with urllib.request.urlopen('http://127.0.0.1:8765'+path,timeout=20)as r:return json.load(r)
def inspect(raw,suffix):
    body=json.dumps({'name':'input'+suffix,'file':base64.b64encode(raw).decode()}).encode()
    request=urllib.request.Request('http://127.0.0.1:8765/inspect',body,{'Content-Type':'application/json'})
    with urllib.request.urlopen(request,timeout=30)as r:return json.load(r)
sha=lambda b:hashlib.sha256(b).hexdigest()
health,capabilities=get('/health'),get('/capabilities')
records=[];seen={}
for file in [OUT/(name+'.png')for name in ['front-day','front-night','inside-day','stairs-day']]:
    raw=file.read_bytes();result=inspect(raw,'.png');records.append({'file':file.relative_to(ROOT).as_posix(),'sha256':sha(raw),'result':result,'modified':False});seen[sha(raw)]=result
runtime=OUT/'bookshop-h2.glb';raw=runtime.read_bytes();size=struct.unpack_from('<I',raw,12)[0];gltf=json.loads(raw[20:20+size]);start=28+size;binary=raw[start:]
for i,image in enumerate(gltf.get('images',[])):
    view=gltf['bufferViews'][image['bufferView']];blob=binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']];digest=sha(blob)
    suffix='.jpg'if image.get('mimeType')=='image/jpeg'else'.png'
    result=seen.get(digest)
    if result is None:result=inspect(blob,suffix);seen[digest]=result
    records.append({'file':runtime.relative_to(ROOT).as_posix()+'#embedded-image-'+str(i),'sha256':digest,'result':result,'modified':False})
flagged=[r for r in records if r['result'].get('suspicious',{}).get('verdict')or r['result'].get('report',{}).get('has_ai_metadata')or r['result'].get('report',{}).get('has_c2pa')]
report={'schemaVersion':1,'scope':'Only H2 books-03 four actual source PNGs and embedded runtime textures. Local loopback service. No pixel treatment or external models.',
        'health':health,'capabilities':capabilities,'records':records,'flagged':flagged,'filesModified':0,
        'sourceSha256':sha((OUT/'editable.blend').read_bytes()),'runtimeSha256':sha(raw),'gltfAssetMetadata':gltf['asset'],
        'preservedOrdinaryBlenderMetadata':True,'layerBRequestedOrRun':False,
        'limits':['No claim of removing pixel or secret-key watermarks.','Blender binary source is preserved, not rewritten.','Service capability limits remain in the capabilities record.']}
(OUT/'metadata-hygiene.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'inspected':len(records),'uniqueServiceImageInputs':len(seen),'flagged':len(flagged),'filesModified':0}))
