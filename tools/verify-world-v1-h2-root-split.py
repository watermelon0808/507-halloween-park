"""Check books-03 to books-04 root-only change using exported triangle attributes."""
from pathlib import Path
from collections import Counter
import ast,copy,hashlib,json,struct
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
read=lambda p:json.loads(p.read_text(encoding='utf-8'))
ast_source=ast.parse((ROOT/'tools/preserve-world-v1-h2-legacy-glb.py').read_text(encoding='utf-8'))
exec(compile(ast.Module(body=[n for n in ast_source.body if isinstance(n,ast.ClassDef)and n.name=='GLB'],type_ignores=[]),'existing GLB reader','exec'))
def material_signature(doc,material):
    def walk(value,key=''):
        if isinstance(value,list):return[walk(v,key)for v in value]
        if not isinstance(value,dict):return value
        result={k:walk(v,k)for k,v in value.items()}
        if 'index'in value and 'texture'in key.lower():
            tex=doc.g['textures'][value['index']];im=doc.g['images'][tex['source']];view=doc.g['bufferViews'][im['bufferView']];start=view.get('byteOffset',0)
            result['index']={'imageSha256':hashlib.sha256(doc.bin[start:start+view['byteLength']]).hexdigest(),'sampler':doc.g.get('samplers',[])[tex['sampler']]if'sampler'in tex else None}
        return result
    return json.dumps(walk(material),sort_keys=True,separators=(',',':'))
def inventory(doc):
    parents={c:i for i,n in enumerate(doc.g['nodes'])for c in n.get('children',[])}
    counter=Counter();signatures={m['name']:material_signature(doc,m)for m in doc.g['materials']}
    for i,node in enumerate(doc.g['nodes']):
        if'mesh'not in node:continue
        matrix=doc.matrix(i,parents)
        for prim in doc.g['meshes'][node['mesh']]['primitives']:
            columns=[];attrs=[]
            for name,accessor in sorted(prim['attributes'].items()):
                values=doc.accessor(accessor).astype('<f8')
                if name=='POSITION':values=values@matrix[:3,:3].T+matrix[:3,3]
                columns.append(values);attrs.append(name)
            vertices=np.ascontiguousarray(np.concatenate(columns,axis=1));indices=doc.accessor(prim['indices']).reshape(-1).astype(np.int64)
            tris=vertices[indices].reshape(-1,3,vertices.shape[1]);mat=doc.g['materials'][prim['material']]['name']
            attr_names=','.join(attrs).encode()
            for tri in tris:
                data=sorted(vertex.tobytes()for vertex in tri)
                key=hashlib.blake2b(attr_names+b''.join(data),digest_size=16).digest();counter[mat,key]+=1
    return counter,signatures
folder=ROOT/'assets/production/world-v1/shops-h2';old_layout=read(folder/'books-03/layout.json');new_layout=read(folder/'books-04/layout.json')
old,new=GLB(ROOT/old_layout['runtime']),GLB(ROOT/new_layout['runtime'])
a,am=inventory(old);b,bm=inventory(new)
geometry=a==b;materials=am==bm
assert geometry,('triangle attribute change',sum((a-b).values()),sum((b-a).values()))
assert materials,'Material/embedded texture/sampler changed'
for key in ['colliders','walkSurfaces','lightMarkers','room']:assert old_layout[key]==new_layout[key],key
prefix='G_ROOM_main-street-books_';roots={n['name']:n for n in new.g['nodes']if n.get('name','').startswith(prefix)and'mesh'not in n}
for suffix in ['EXTERIOR','STATIC','STAIRS','CARRY_TEMPLATE','ITEM_0','ITEM_1','ITEM_2','RESULT']:
    assert roots[prefix+suffix]['extras']['runtime_no_batch']is True,suffix
assert prefix+'EXTERIOR'in new_layout['sharedNodes']
report={'schemaVersion':1,'passed':True,'oldRuntimeSha256':old_layout['runtimeSha256'],'newRuntimeSha256':new_layout['runtimeSha256'],
        'triangles':sum(b.values()),'allExportedWorldTriangleAttributesExact':geometry,'materialTextureSamplerSemanticsExact':materials,
        'collidersWalkSurfacesLightsAndRoomExact':True,'explicitNoBatchRoots':sorted(roots),
        'onlyIntentionalChange':'EXTERIOR root separates shell/window/door/roof/sign/outside-light geometry from proximity-controlled furnishings; all roots prohibit cross-root batching.',
        'scope':'Exported world-position triangles and all available vertex attributes compared as a multiset; winding/topology draw order may differ after material re-batching, geometry/material/UV/normal values do not.'}
(folder/'books-04/root-split-conservation.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'passed':True,'triangles':sum(b.values()),'roots':len(roots)}))
