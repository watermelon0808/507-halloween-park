"""Read-only CPU ray evidence from real room triangles to cast bind sockets."""
from pathlib import Path
import ast,json,hashlib,math,copy,struct
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
tree=ast.parse((ROOT/'tools/preserve-world-v1-h2-legacy-glb.py').read_text(encoding='utf-8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.ClassDef)and n.name=='GLB'],type_ignores=[]),'existing GLB reader','exec'))
worldPath=ROOT/'.runtime/world-v1-published/20261114I/assets/world-v1/world.json';w=read(worldPath);worldSha=hashlib.sha256(worldPath.read_bytes()).hexdigest()
space=read(ROOT/'output/remaining-indoor-space-audit.json');sockets=read(ROOT/'output/remaining-indoor-contracts-npc-sockets.json');assert space['worldSha256']==sockets['worldSha256']==worldSha
roomRows={r['roomId']:r for r in space['rows']};sockRows={r['roomId']:r for r in sockets['records']};cache={}
def room_meshes(room):
    asset=room.get('interiorAssetId',w['indoorGamesG']['assetIds'][room['regionId']]);path=ROOT/w[asset]['runtime'].lstrip('/')
    if str(path)not in cache:cache[str(path)]=GLB(path)
    glb=cache[str(path)];g=glb.g;pp={child:i for i,n in enumerate(g['nodes'])for child in n.get('children',[])};batches=[]
    prefix='G_ROOM_'+room['id']+'_'
    for i,n in enumerate(g['nodes']):
        if 'mesh'not in n:continue
        at=i;chain=[]
        while True:
            chain.append(g['nodes'][at].get('name',''))
            if at not in pp:break
            at=pp[at]
        root=next((name for name in chain if name.startswith(prefix)),None)
        if not root or any(prefix+end in chain for end in ['CARRY_TEMPLATE','RESULT']):continue
        matrix=glb.matrix(i,pp)
        for p in g['meshes'][n['mesh']]['primitives']:
            mat=g['materials'][p['material']];alpha=mat.get('pbrMetallicRoughness',{}).get('baseColorFactor',[1,1,1,1])[3]
            if alpha<.5 or mat.get('alphaMode')=='BLEND' or mat.get('extensions',{}).get('KHR_materials_transmission',{}).get('transmissionFactor',0)>.5:continue
            points=glb.accessor(p['attributes']['POSITION']).astype(np.float64)@matrix[:3,:3].T+matrix[:3,3];indices=glb.accessor(p['indices']).reshape(-1);tri=points[indices].reshape(-1,3,3)
            batches.append({'node':n.get('name'),'material':mat.get('name'),'triangles':tri,'twoSided':mat.get('doubleSided',False)})
    return path.relative_to(ROOT).as_posix(),batches
def ray(origin,target,batches):
    origin=np.asarray(origin);target=np.asarray(target);direction=target-origin;length=np.linalg.norm(direction)
    if length<.01:return None
    direction/=length;nearest=None
    for b in batches:
        tri=b['triangles'];lo=tri.min(axis=1);hi=tri.max(axis=1);bmin=np.minimum(origin,target);bmax=np.maximum(origin,target)
        possible=np.all(hi>=bmin-.001,axis=1)&np.all(lo<=bmax+.001,axis=1)
        if not possible.any():continue
        tri=tri[possible];a=tri[:,0];e1=tri[:,1]-a;e2=tri[:,2]-a;h=np.cross(np.broadcast_to(direction,e2.shape),e2);det=np.sum(e1*h,axis=1)
        valid=abs(det)>1e-9 if b['twoSided']else det>1e-9
        inv=np.divide(1,det,out=np.zeros_like(det),where=valid);s=origin-a;u=np.sum(s*h,axis=1)*inv;q=np.cross(s,e1);v=q@direction*inv;distance=np.sum(e2*q,axis=1)*inv
        valid&=(u>=-1e-8)&(v>=-1e-8)&(u+v<=1+1e-8)&(distance>.05)&(distance<length-.025)
        if valid.any():
            d=float(distance[valid].min())
            if nearest is None or d<nearest['distance']:nearest={'node':b['node'],'material':b['material'],'distance':d,'position':(origin+direction*d).tolist()}
    return nearest
rows=[]
for room in w['indoorGamesG']['rooms']:
    if room['id']not in roomRows:continue
    audit=roomRows[room['id']];resident=next(r for r in w['indoorResidents']if r['roomId']==room['id']);socket=sockRows[room['id']];runtime,batches=room_meshes(room)
    views=[]
    for t in audit['targets']:
        if t.get('standing')and t['name']in ['console','source','output']:views.append((t['name'],t['standing']))
    tests=[]
    for pose,foot in enumerate(resident['route']):
        root=np.array([foot['x'],foot['y']-socket['shape']['footOffset'],foot['z']]);other=resident['route'][min(pose+1,len(resident['route'])-1)]if pose<len(resident['route'])-1 else resident['route'][pose-1]
        yaw=math.atan2(-(other['x']-foot['x']),-(other['z']-foot['z'])) if pose<len(resident['route'])-1 else math.atan2(-(foot['x']-other['x']),-(foot['z']-other['z']))
        rotation=np.array([[math.cos(yaw),0,math.sin(yaw)],[0,1,0],[-math.sin(yaw),0,math.cos(yaw)]])
        for view,p in views:
            eye=np.array([p['x'],p['y']+1.62,p['z']]);hits=[]
            for name in ['headSocket','mouthSocket']:
                if name not in socket['sockets']:continue
                target=root+rotation@np.array(socket['sockets'][name]['relativeToRuntimeGroup']);hits.append({'socket':name,'target':target.tolist(),'hit':ray(eye,target,batches)})
            tests.append({'pose':pose,'cameraAtStandingFixture':view,'eye':eye.tolist(),'distance':float(np.linalg.norm(eye-root)),'rays':hits,'bothSocketRaysOccluded':bool(hits)and all(h['hit']for h in hits)})
    rows.append({'roomId':room['id'],'castId':resident['castId'],'runtime':runtime,'tests':tests,'limitations':'Actual rest/bind head and mouth sockets and source opaque triangles. The actor root yaw follows the authored route segment. This is evidence for the specified public standing viewpoint, not an animation render or proof that all alternative viewpoints are blocked.'})
report={'schemaVersion':1,'worldBuild':w['build'],'worldSha256':worldSha,'rows':rows,'blenderOpened':False,'gpuUsed':False,'worldWritten':False,'source':'Actual raw room GLB triangles and character bind socket TRS; transparent glass excluded; backface culling respected.'}
(ROOT/'output/remaining-indoor-sightlines.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'rooms':len(rows),'candidateSpecifiedViewOcclusions':[{'room':r['roomId'],'cast':r['castId'],'cases':sum(t['bothSocketRaysOccluded']for t in r['tests'])}for r in rows if any(t['bothSocketRaysOccluded']for t in r['tests'])]}))
