"""Metadata-only correction: preserve every byte of the GLB geometry/image BIN."""
import bpy,json,struct,hashlib,sys
from pathlib import Path
BASE=Path(__file__).resolve().parents[1]
LAYOUT=BASE/'assets/production/seven-zones-v2/layout.json'
layout=json.loads(LAYOUT.read_text(encoding='utf-8'))
ids=sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else['underground']
for id in ids:
    directory=BASE/'assets/production/seven-zones-v2'/id
    runtime=BASE/'assets/park/zones'/(id+'.glb');old=runtime.read_bytes();length=struct.unpack_from('<I',old,12)[0]
    gltf=json.loads(old[20:20+length]);tail=old[20+length:];binary_sha=hashlib.sha256(tail).hexdigest()
    manifest=json.loads(gltf['scenes'][0]['extras']['sevenZoneManifest']);manifest['gameplay']=layout['gameplay'][id]
    manifest['layoutSha256']=hashlib.sha256(LAYOUT.read_bytes()).hexdigest()
    gltf['scenes'][0]['extras']['sevenZoneManifest']=json.dumps(manifest,ensure_ascii=False)
    encoded=json.dumps(gltf,ensure_ascii=False,separators=(',',':')).encode('utf-8');encoded+=b' '*((-len(encoded))%4)
    updated=struct.pack('<4sII',b'glTF',2,20+len(encoded)+len(tail))+struct.pack('<II',len(encoded),0x4E4F534A)+encoded+tail
    assert hashlib.sha256(updated[20+len(encoded):]).hexdigest()==binary_sha
    runtime.write_bytes(updated)
    bpy.ops.wm.open_mainfile(filepath=str(directory/(id+'.blend')));bpy.context.scene['sevenZoneManifest']=json.dumps(manifest,ensure_ascii=False);bpy.ops.wm.save_as_mainfile(filepath=str(directory/(id+'.blend')))
    report=json.loads((directory/'report.json').read_text(encoding='utf-8'));report['gameplay']=layout['gameplay'][id];report['layoutSha256']=manifest['layoutSha256'];report['glbBytes']=len(updated);report['glbSha256']=hashlib.sha256(updated).hexdigest()
    report['metadataSync']={'reason':'Authority moved ore/lava clear of the cart seat; no visible geometry changed','binChunkUnchanged':True,'binChunkSha256':binary_sha}
    (directory/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    (BASE/'output'/('zones14-'+id+'-metadata-sync.json')).write_text(json.dumps(report['metadataSync']|{'glbSha256':report['glbSha256']},indent=2),encoding='utf-8')
    print('METADATA_SYNCED',id,report['glbSha256'],flush=True)
