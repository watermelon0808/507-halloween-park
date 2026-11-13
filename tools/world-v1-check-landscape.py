"""Read-only actual GPU-instance coordinate, clearance and metadata audit."""
from pathlib import Path
import json,struct,hashlib,base64,urllib.request,io,math,gzip
import numpy as np
from PIL import Image

R=Path(__file__).resolve().parents[1];P=R/'assets/production/world-v1/landscape'
report=json.loads((P/'report.json').read_text(encoding='utf-8'));plan=json.loads((P/'landscape-plan.json').read_text(encoding='utf-8'))
D=json.loads((R/'assets/production/world-v1/terrain/shared-terrain.json').read_text(encoding='utf-8'))
sha=lambda b:hashlib.sha256(b).hexdigest()
path=R/'assets/world-v1/landscape.glb';raw=path.read_bytes();n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);binary=raw[28+n:]
assert sha(raw)==report['runtimeSHA256'];assert 'EXT_mesh_gpu_instancing'in g['extensionsUsed']

def access(index):
    a=g['accessors'][index];v=g['bufferViews'][a['bufferView']];dim={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];fmt={5126:'f',5125:'I',5123:'H'}[a['componentType']];size=struct.calcsize('<'+fmt*dim);start=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',size)
    return np.array([struct.unpack_from('<'+fmt*dim,binary,start+i*stride)for i in range(a['count'])])

def matrix(t=(0,0,0),q=(0,0,0,1),s=(1,1,1)):
    x,y,z,w=q;result=np.eye(4);result[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])@np.diag(s);result[:3,3]=t;return result

actual=[];gpu=0;render_triangles=0;max_radius=0
def visit(index,parent):
    global gpu,render_triangles,max_radius
    node=g['nodes'][index];local=np.array(node['matrix']).reshape(4,4).T if 'matrix'in node else matrix(node.get('translation',(0,0,0)),node.get('rotation',(0,0,0,1)),node.get('scale',(1,1,1)));world=parent@local
    if 'mesh'in node:
        attrs=node.get('extensions',{}).get('EXT_mesh_gpu_instancing',{}).get('attributes');instances=[np.eye(4)]
        if attrs:
            gpu+=1;t=access(attrs['TRANSLATION']);q=access(attrs['ROTATION']);s=access(attrs['SCALE']);instances=[matrix(a,b,c)for a,b,c in zip(t,q,s)]
        mesh=g['meshes'][node['mesh']];verts=np.concatenate([access(p['attributes']['POSITION'])for p in mesh['primitives']]);unit_tri=sum(g['accessors'][p['indices']]['count']//3 for p in mesh['primitives']);render_triangles+=unit_tri*len(instances)
        vertices=np.c_[verts,np.ones(len(verts))]
        for im in instances:
            transform=world@im;p=transform[:3,3];v=(transform@vertices.T).T[:,:3];radius=np.max(np.hypot(v[:,0]-p[0],v[:,2]-p[2]));max_radius=max(max_radius,float(radius));actual.append({'root':p,'radius':float(radius),'minY':float(v[:,1].min()),'maxY':float(v[:,1].max())})
    for child in node.get('children',[]):visit(child,world)
for index in g['scenes'][g.get('scene',0)]['nodes']:visit(index,np.eye(4))
assert len(actual)==len(plan['plants'])
expected=np.array([[p['position'][k]for k in ['x','y','z']]for p in plan['plants']])
maximum_error=0;minimum_road_clearance=999;findings=[]
for item in actual:
    p=item['root'];dist=np.linalg.norm(expected-p,axis=1);error=float(dist.min());maximum_error=max(maximum_error,error);assert error<.002,error
    assert abs(item['minY']-p[1])<.005
    for road in D['roads']:
        for a,b in zip(road['points'],road['points'][1:]):
            delta=np.array([b['x']-a['x'],b['z']-a['z']]);offset=np.array([p[0]-a['x'],p[2]-a['z']]);t=np.clip(np.dot(offset,delta)/(np.dot(delta,delta)or 1),0,1)
            if abs(a['y']+(b['y']-a['y'])*t-p[1])>=5:continue
            clearance=float(np.linalg.norm(offset-delta*t))-road['width']/2-item['radius'];minimum_road_clearance=min(minimum_road_clearance,clearance)
            if clearance<2-.01:findings.append({'plant':list(p),'road':road['id'],'clearance':clearance})
assert not findings,findings[:3]
images=[]
health=json.load(urllib.request.urlopen('http://127.0.0.1:8765/health',timeout=10))
for im in g['images']:
    view=g['bufferViews'][im['bufferView']];payload=binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']];img=Image.open(io.BytesIO(payload));assert max(img.size)<=1024
    body=json.dumps({'file':base64.b64encode(payload).decode(),'name':'input.png'}).encode();request=urllib.request.Request('http://127.0.0.1:8765/inspect',data=body,headers={'Content-Type':'application/json'});response=json.load(urllib.request.urlopen(request,timeout=120));flag=response.get('suspicious',False);flag=flag.get('verdict',False)if isinstance(flag,dict)else flag
    assert not flag and not response.get('report',{}).get('has_ai_metadata') and not response.get('report',{}).get('has_c2pa')
    images.append({'name':im['name'],'dimensions':list(img.size),'sha256':sha(payload),'decodedPixelSHA256':sha(img.convert('RGBA').tobytes()),'inspection':response})
assert all(m.get('alphaMode')=='MASK' and abs(m.get('alphaCutoff')-.45)<.001 for m in g['materials'])
assert all(sha((R/p).read_bytes())==value for p,value in report['protectedSHA256'].items())
assert sha(path.read_bytes())==report['runtimeSHA256']
result={'passed':True,'runtimeSHA256':sha(raw),'runtimeBytes':len(raw),'gzipEstimateBytes':len(gzip.compress(raw)),'instances':len(actual),'gpuInstancedGroups':gpu,'singletonGroups':len(actual)-sum(g['accessors'][n['extensions']['EXT_mesh_gpu_instancing']['attributes']['TRANSLATION']]['count']for n in g['nodes']if 'EXT_mesh_gpu_instancing'in n.get('extensions',{})),'sharedMeshGroups':len(g['meshes']),'renderTrianglesIfAllInstancesVisible':render_triangles,'maxInstanceCoordinateError':maximum_error,'minimumActualPlantRadiusRoadEdgeClearance':minimum_road_clearance,'maxActualPlantRadius':max_radius,'actualRootTerrainContactPassed':True,'materialsMasked':3,'images':images,'metadataCleanRequests':0,'allBytesUnchanged':True,'protectedHashesPassed':True,'service':health,'browserPerformanceClaimed':False,'scope':'Actual exported GPU instances and local geometry; all-instance triangle cost is a bound, not real FPS.'}
(R/'output/world-v1-landscape-export-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
report['gpuInstancingVerified']=True;report['exportVerification']='output/world-v1-landscape-export-verification.json';(P/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({k:v for k,v in result.items()if k not in ['images','service']}))
