"""Inspect only this task's new review PNGs and embedded GLB images locally."""
from pathlib import Path
import argparse,base64,hashlib,json,struct,urllib.request
ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--versions',default='books-06,five-04');args=P.parse_args()
sha=lambda b:hashlib.sha256(b).hexdigest()
def call(path,data=None):
    raw=json.dumps(data).encode()if data is not None else None
    request=urllib.request.Request('http://127.0.0.1:8765'+path,raw,{'Content-Type':'application/json'})
    with urllib.request.urlopen(request,timeout=30)as result:return json.load(result)
health,capabilities=call('/health'),call('/capabilities');cache={}
def inspect(blob,suffix):
    digest=sha(blob)
    if digest not in cache:cache[digest]=call('/inspect',{'name':'input'+suffix,'file':base64.b64encode(blob).decode()})
    return cache[digest]
for version in args.versions.split(','):
    folder=ROOT/'assets/production/world-v1/shops-h2'/version;records=[];assets=[]
    for file in folder.glob('**/*.png'):
        if 'runtime-textures'in file.parts:continue
        blob=file.read_bytes();records.append({'file':file.relative_to(ROOT).as_posix(),'sha256':sha(blob),'result':inspect(blob,'.png'),'modified':False})
    runtimeFiles=[folder/'bookshop-h2.glb']if version.startswith('books-')else[ROOT/entry['runtime']for entry in json.loads((folder/'batch.json').read_text(encoding='utf-8'))['assets']]
    for file in runtimeFiles:
        raw=file.read_bytes();size=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+size]);binary=raw[28+size:];assets.append({'file':file.relative_to(ROOT).as_posix(),'sha256':sha(raw),'assetMetadata':g['asset']})
        for index,image in enumerate(g.get('images',[])):
            v=g['bufferViews'][image['bufferView']];blob=binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']];suffix='.jpg'if image.get('mimeType')=='image/jpeg'else'.png'
            records.append({'file':file.relative_to(ROOT).as_posix()+'#image-'+str(index),'sha256':sha(blob),'result':inspect(blob,suffix),'modified':False})
    flagged=[r for r in records if r['result'].get('suspicious',{}).get('verdict')or r['result'].get('report',{}).get('has_ai_metadata')or r['result'].get('report',{}).get('has_c2pa')]
    report={'schemaVersion':1,'scope':'Only newly authored '+version+' source review PNGs and GLB embedded textures; localhost metadata inspection, no pixel processing.',
            'health':health,'capabilities':capabilities,'records':records,'flagged':flagged,'assets':assets,'filesModified':0,'ordinaryBlenderMetadataPreserved':True,'layerBRequestedOrRun':False,
            'limits':['Detection is limited to the service capabilities recorded here.','No claim about pixel or secret-key watermark removal.','Source Blender files remain preserved.']}
    (folder/'metadata-hygiene.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'version':version,'inspected':len(records),'flagged':len(flagged),'modified':0}))
