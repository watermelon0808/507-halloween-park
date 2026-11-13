"""Read-only export/metadata check of visual-v2 terrain and the unchanged source."""
from pathlib import Path
import json, struct, hashlib, gzip, io, base64, urllib.request, datetime
from PIL import Image

R=Path(__file__).resolve().parents[1];P=R/'assets/production/world-v1/terrain'
sha=lambda b:hashlib.sha256(b).hexdigest()
report=json.loads((P/'visual-v2-report.json').read_text(encoding='utf-8'))
cache={i['sha256']:i for i in json.loads((R/'output/world-v1-terrain-metadata-audit.json').read_text(encoding='utf-8'))['images']}
health=json.load(urllib.request.urlopen('http://127.0.0.1:8765/health',timeout=10))
capabilities=json.load(urllib.request.urlopen('http://127.0.0.1:8765/capabilities',timeout=10))
audited=[];files=[];snapshots={};new_requests=0

def glb(path):
    raw=path.read_bytes();assert raw[:4]==b'glTF' and struct.unpack_from('<I',raw,8)[0]==len(raw)
    n=struct.unpack_from('<I',raw,12)[0];data=json.loads(raw[20:20+n]);binary=raw[28+n:]
    return raw,data,binary

def accessor(data,binary,index):
    a=data['accessors'][index];view=data['bufferViews'][a['bufferView']]
    fmt={5126:'f',5125:'I',5123:'H',5121:'B'}[a['componentType']]
    dim={'VEC3':3,'SCALAR':1}[a['type']];size=struct.calcsize('<'+fmt*dim)
    start=view.get('byteOffset',0)+a.get('byteOffset',0);stride=view.get('byteStride',size)
    return [struct.unpack_from('<'+fmt*dim,binary,start+i*stride)for i in range(a['count'])]

def terrain_triangles(data,binary):
    result={}
    for node in data['nodes']:
        if 'mesh' not in node:continue
        assert not node.get('matrix') and not node.get('rotation') and not node.get('translation'),node['name']
        keys=[]
        for p in data['meshes'][node['mesh']]['primitives']:
            verts=accessor(data,binary,p['attributes']['POSITION'])
            indices=[v[0]for v in accessor(data,binary,p['indices'])]if 'indices'in p else range(len(verts))
            for i in range(0,len(indices),3):
                points=sorted(tuple(round(c,4)for c in verts[indices[i+j]])for j in range(3))
                keys.append(str(points))
        result[node['name']]=sha('\n'.join(sorted(keys)).encode())
    return result

def inspect(raw,suffix):
    global new_requests
    key=sha(raw)
    if key in cache:
        return {**cache[key],'reusedExactPayloadAudit':True}
    payload=json.dumps({'file':base64.b64encode(raw).decode(),'name':'input'+suffix}).encode()
    req=urllib.request.Request('http://127.0.0.1:8765/inspect',data=payload,headers={'Content-Type':'application/json'})
    response=json.load(urllib.request.urlopen(req,timeout=120));new_requests+=1
    # Preserve all ordinary metadata and image pixels. Do not issue clean when
    # the inspection has no confirmed AI-specific field to remove.
    image=Image.open(io.BytesIO(raw));pixels=sha(image.convert('RGBA').tobytes())
    flag=response.get('suspicious',False)
    if isinstance(flag,dict):flag=flag.get('verdict',False)
    result={'sha256':key,'decodedPixelSHA256':pixels,'size':list(image.size),'inspection':response,'needsReview':bool(flag or response.get('report',{}).get('has_ai_metadata')or response.get('report',{}).get('has_c2pa'))}
    cache[key]=result
    return result

for entry in report['exports']:
    path=R/entry['path'];raw,data,binary=glb(path);snapshots[entry['path']]=sha(raw)
    assert sha(raw)==entry['sha256']
    triangles=sum((data['accessors'][p['indices']]['count'] if 'indices'in p else data['accessors'][p['attributes']['POSITION']]['count'])//3 for m in data['meshes']for p in m['primitives'])
    dims=[]
    for index,image in enumerate(data.get('images',[])):
        view=data['bufferViews'][image['bufferView']];blob=binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]
        suffix='.png'if image['mimeType']=='image/png'else'.jpg'
        result=inspect(blob,suffix);assert max(result['size'])<=1024
        audited.append({**result,'glb':entry['path'],'imageIndex':index,'name':image.get('name'),'mime':image['mimeType']});dims.append(result['size'])
    files.append({**entry,'triangles':triangles,'meshNodes':sum('mesh'in n for n in data['nodes']),'materialPrimitives':sum(len(m['primitives'])for m in data['meshes']),'gzipEstimateBytes':len(gzip.compress(raw)),'imageDimensions':dims})

_,old,oldbin=glb(P/'reviews/first-build/terrain-base.glb')
_,current,currentbin=glb(R/'assets/world-v1/terrain-base.glb')
old_positions=terrain_triangles(old,oldbin);positions=terrain_triangles(current,currentbin)
assert old_positions==positions,'Actual exported supporting triangles changed'
preview=R/'output/world-v1-sky-rock-visual-v2-cpu.png'
audited.append({**inspect(preview.read_bytes(),'.png'),'path':str(preview.relative_to(R))})
assert all(sha((R/path).read_bytes())==value for path,value in snapshots.items())
assert all(sha((R/path).read_bytes())==value for path,value in report['protectedSHA256'].items())
result={'passed':not any(i.get('needsReview')for i in audited),'auditedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'files':files,'actualSupportingTrianglesUnchanged':True,'terrainChunksCompared':len(positions),'images':audited,'newServiceRequests':new_requests,'cleanRequests':0,'allAuditedFileBytesUnchanged':True,'metadataOnly':True,'pixelOrSecretKeyMarksNotClaimedRemoved':True,'service':health,'tools':capabilities.get('tools'),'sourcePhysicsAndWaterProtected':report['protectedSHA256'],'scope':'Actual GLB texture dimensions, baseline supporting triangle equality and selective read-only metadata; not visual approval, browser play or classroom performance.'}
(R/'output/world-v1-terrain-visual-v2-export-metadata-audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'passed':result['passed'],'files':files,'images':len(audited),'newServiceRequests':new_requests,'cleanRequests':0,'terrainChunksCompared':len(positions)}))
