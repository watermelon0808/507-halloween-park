"""Only new K ghost delivery PNG/GLB metadata, via the existing local service."""
from pathlib import Path
import base64,hashlib,json,struct,urllib.request
ROOT=Path(__file__).resolve().parents[1];FOLDER=ROOT/'assets/production/world-v1/ghost-refinement-k/pearl-04'
sha=lambda b:hashlib.sha256(b).hexdigest()
def call(route,payload=None):
    request=urllib.request.Request('http://127.0.0.1:8765'+route,json.dumps(payload).encode()if payload is not None else None,{'Content-Type':'application/json'})
    with urllib.request.urlopen(request,timeout=30)as response:return json.load(response)
health,capabilities=call('/health'),call('/capabilities');records=[];assets=[]
for file in sorted(FOLDER.glob('*.png')):
    blob=file.read_bytes();result=call('/inspect',{'name':'input.png','file':base64.b64encode(blob).decode()});offset=8;chunks=[]
    while offset<len(blob):
        size=struct.unpack_from('>I',blob,offset)[0];kind=blob[offset+4:offset+8].decode('ascii');value=blob[offset+8:offset+8+size]
        if kind not in ['IDAT','IHDR','IEND']:chunks.append({'type':kind,'bytes':size,'text':value.decode('latin1')if kind in ['tEXt','iTXt']else None})
        offset+=12+size
    confirmed=[]
    for chunk in chunks:
        text=(chunk['text']or'').lower()
        if any(marker in text for marker in ['c2pa','synthid','ai_generated','aigc','openai:','dall-e','stability:']):confirmed.append(chunk)
    assert not confirmed,confirmed
    assert sha(file.read_bytes())==sha(blob)
    records.append({'file':file.relative_to(ROOT).as_posix(),'sha256':sha(blob),'service':result,'metadataChunks':chunks,'confirmedAiFields':confirmed,'fileModified':False})
for file in sorted(FOLDER.glob('*.glb')):
    blob=file.read_bytes();size=struct.unpack_from('<I',blob,12)[0];g=json.loads(blob[20:20+size]);assert not g.get('images');assets.append({'file':file.relative_to(ROOT).as_posix(),'sha256':sha(blob),'assetMetadataPreserved':g['asset'],'embeddedImages':0,'nativeUnlitMaterials':sum('KHR_materials_unlit'in m.get('extensions',{})for m in g['materials']),'fileModified':False})
report={'schemaVersion':1,'health':health,'capabilities':capabilities,'pngFiles':len(records),'records':records,'glbAssets':assets,'confirmedAiMetadataFields':0,'filesModified':0,'pixelsModified':False,'ordinaryBlenderMetadataPreserved':True,'layerBRun':False,'limits':['Only recorded metadata fields and service capabilities were inspected. No pixel or secret-key watermark claim.','Editable sources and failed prototype evidence remain unchanged.']}
(FOLDER/'metadata-hygiene.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print(json.dumps({'pngFiles':len(records),'glbFiles':len(assets),'confirmedAiFields':0,'filesModified':0}))
