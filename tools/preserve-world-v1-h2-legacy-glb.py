"""Retain old runtime bytes/materials while removing Blender-proven BOOKS geometry.

Uses the already-installed Blender Python/numpy; no Blender process or GPU.
The separately authored and stripped .blend files remain the editable sources.
"""
from pathlib import Path
from collections import Counter
import copy,hashlib,json,struct
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'assets/production/world-v1/shops-h2/books-02'
read=lambda p:json.loads(p.read_text(encoding='utf-8'))
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

class GLB:
    def __init__(self,path):
        self.path=path;raw=path.read_bytes();size=struct.unpack_from('<I',raw,12)[0]
        self.g=json.loads(raw[20:20+size]);start=20+size;size,kind=struct.unpack_from('<II',raw,start)
        assert kind==0x004e4942;self.bin=raw[start+8:start+8+size]
        assert not self.g.get('animations')and not self.g.get('skins'),'Static packs only'
    def accessor(self,index):
        a=self.g['accessors'][index];v=self.g['bufferViews'][a['bufferView']]
        dtype={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        width={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        offset=v.get('byteOffset',0)+a.get('byteOffset',0);item=np.dtype(dtype).itemsize
        return np.ndarray((a['count'],width),dtype=dtype,buffer=self.bin,offset=offset,strides=(v.get('byteStride',item*width),item))
    def matrix(self,index,parents):
        node=self.g['nodes'][index]
        if 'matrix'in node:m=np.array(node['matrix']).reshape(4,4).T
        else:
            t=node.get('translation',[0,0,0]);s=node.get('scale',[1,1,1]);x,y,z,w=node.get('rotation',[0,0,0,1])
            m=np.eye(4);m[:3,:3]=np.array([[1-2*y*y-2*z*z,2*x*y-2*z*w,2*x*z+2*y*w],[2*x*y+2*z*w,1-2*x*x-2*z*z,2*y*z-2*x*w],[2*x*z-2*y*w,2*y*z+2*x*w,1-2*x*x-2*y*y]])@np.diag(s);m[:3,3]=t
        return self.matrix(parents[index],parents)@m if index in parents else m
    def batches(self):
        parents={child:i for i,n in enumerate(self.g['nodes'])for child in n.get('children',[])}
        for i,node in enumerate(self.g['nodes']):
            if 'mesh'not in node:continue
            chain=[];at=i
            while True:
                chain.append(self.g['nodes'][at].get('name',''))
                if at not in parents:break
                at=parents[at]
            if any(n.startswith('G_PRESERVED_INSTANCES_')for n in chain):continue
            assert not node.get('extensions',{}).get('EXT_mesh_gpu_instancing')
            matrix=self.matrix(i,parents)
            for pi,p in enumerate(self.g['meshes'][node['mesh']]['primitives']):
                assert p.get('mode',4)==4
                points=self.accessor(p['attributes']['POSITION']).astype(np.float64)
                points=points@matrix[:3,:3].T+matrix[:3,3]
                indices=self.accessor(p['indices']).reshape(-1).astype(np.int64)
                triangles=points[indices].reshape(-1,3,3)
                quant=np.rint(triangles*10000).astype('<i4')
                # Winding is retained in the original; this key only identifies
                # a source triangle across exporter ordering/normal recalculation.
                order=np.lexsort((quant[:,:,2],quant[:,:,1],quant[:,:,0]),axis=1)
                quant=np.take_along_axis(quant,order[:,:,None],axis=1)
                keys=quant.reshape(-1,9).view('V36').reshape(-1)
                material=self.g.get('materials',[])[p['material']].get('name','')
                yield node['mesh'],pi,material,[bytes(k)for k in keys],triangles,indices
    def save(self,path,g,binary):
        g['buffers'][0]['byteLength']=len(binary)
        js=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode();js+=b' '*((-len(js))%4)
        binary+=b'\0'*((-len(binary))%4)
        raw=struct.pack('<III',0x46546c67,2,12+8+len(js)+8+len(binary))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(binary),0x004e4942)+binary
        path.write_bytes(raw)

def shell(old,new,target):
    wanted=Counter()
    for mi,pi,mat,keys,tris,indices in new.batches():wanted.update((mat,key)for key in keys)
    g=copy.deepcopy(old.g);binary=bytearray(old.bin);removed=0;removed_min=np.array([np.inf]*3);removed_max=-removed_min
    seen=set();new_indices=0
    for mi,pi,mat,keys,tris,indices in old.batches():
        assert(mi,pi)not in seen,'Shared non-botanical primitive requires explicit instance accounting';seen.add((mi,pi))
        keep=[]
        for j,key in enumerate(keys):
            if wanted[mat,key]>0:wanted[mat,key]-=1;keep.append(j)
            else:
                removed+=1;removed_min=np.minimum(removed_min,tris[j].min(axis=0));removed_max=np.maximum(removed_max,tris[j].max(axis=0))
        primitive=g['meshes'][mi]['primitives'][pi]
        if len(keep)==len(keys):continue
        if not keep:primitive['_H2_remove']=True;continue
        kept=indices.reshape(-1,3)[keep].reshape(-1).astype('<u4');payload=kept.tobytes();binary.extend(b'\0'*((-len(binary))%4));offset=len(binary);binary.extend(payload)
        bv=len(g['bufferViews']);g['bufferViews'].append({'buffer':0,'byteOffset':offset,'byteLength':len(payload),'target':34963})
        ai=len(g['accessors']);g['accessors'].append({'bufferView':bv,'componentType':5125,'count':len(kept),'type':'SCALAR','min':[int(kept.min())],'max':[int(kept.max())]});primitive['indices']=ai;new_indices+=1
    remaining=sum(wanted.values());assert remaining==0,('Blender derivative has geometry absent from original runtime',remaining)
    inv=read(ROOT/'assets/production/world-v1/interiors-g/source-inventory.json')
    objects=[o for r in inv['records']if 'regions/common/'in r['source']for o in r['semanticMeshes']if'E2_shop_BOOKS'in o['name']]
    bmin=np.array([min(o['nativeBounds']['min'+axis]for o in objects)for axis in ['X','H','N']]);bmax=np.array([max(o['nativeBounds']['max'+axis]for o in objects)for axis in ['X','H','N']])
    expected_min=np.array([bmin[0],bmin[1],-bmax[2]]);expected_max=np.array([bmax[0],bmax[1],-bmin[2]])
    assert np.all(removed_min>=expected_min-.03)and np.all(removed_max<=expected_max+.03),(removed_min,removed_max,expected_min,expected_max)
    remap={};meshes=[]
    for i,m in enumerate(g['meshes']):
        m['primitives']=[p for p in m['primitives']if not p.pop('_H2_remove',False)]
        if m['primitives']:remap[i]=len(meshes);meshes.append(m)
    for node in g['nodes']:
        if 'mesh'in node:
            if node['mesh']in remap:node['mesh']=remap[node['mesh']]
            else:node.pop('mesh')
    g['meshes']=meshes
    assert g['materials']==old.g['materials']and g.get('images')==old.g.get('images')and g.get('textures')==old.g.get('textures')and g.get('samplers')==old.g.get('samplers')
    assert bytes(binary[:len(old.bin)])==old.bin
    old.save(target,g,bytes(binary))
    return{'removedTriangles':removed,'changedIndexPrimitives':new_indices,'removedGameBounds':[removed_min.tolist(),removed_max.tolist()],'sourceBOOKSBounds':[expected_min.tolist(),expected_max.tolist()],'blenderDerivativeGeometrySubsetExactAtMetres':.0001,'originalBufferPrefixByteIdentical':True,'allOriginalVertexAttributesByteIdentical':True,'materialsImagesTexturesSamplersExact':True,'originalNodeTransformsAndExtensionsExact':True,'originalDayNightRootsExact':True,'animationsAndSkins':0,'unusedOriginalBOOKSVertexBytesRetained':True}

def furnishings(old,target):
    g=copy.deepcopy(old.g);remove={i for i,n in enumerate(g['nodes'])if n.get('name','').startswith('G_ROOM_main-street-books_')}
    queue=list(remove)
    while queue:
        i=queue.pop()
        for child in g['nodes'][i].get('children',[]):
            if child not in remove:remove.add(child);queue.append(child)
    assert len(remove)>10
    remap={i:j for j,i in enumerate(i for i in range(len(g['nodes']))if i not in remove)}
    nodes=[]
    for i,node in enumerate(g['nodes']):
        if i in remove:continue
        if'children'in node:node['children']=[remap[c]for c in node['children']if c in remap]
        nodes.append(node)
    g['nodes']=nodes
    for scene in g['scenes']:scene['nodes']=[remap[n]for n in scene['nodes']if n in remap]
    assert all('main-street-books'not in n.get('name','')for n in nodes)
    old.save(target,g,old.bin)
    return{'removedSourceSubtreeNodes':len(remove),'allRemainingGeometryAttributesAndIndicesByteIdentical':True,'materialsImagesTexturesSamplersExact':True,'allRemainingTransformsAndExtrasExact':True,'originalBufferByteIdentical':True,'animationsAndSkins':0,'unusedOriginalBOOKSMeshBytesRetained':True}

patch=read(BASE/'migration-patch.json');reports=[]
for replacement in patch['legacyAssetReplacements']:
    asset=replacement['assetId'];old_path=ROOT/'assets/world-v1'/(asset+'.glb');old=GLB(old_path)
    folder=ROOT/replacement['runtime'];target=folder.parent/(asset+'-preserved-without-books.glb')
    assert not target.exists(),'Preserve previous verified derivative'
    if asset=='common-interiors-g':report=shell(old,GLB(folder),target)
    else:report=furnishings(old,target)
    source_export=replacement['runtime'];replacement['blenderDirectExport']=source_export
    replacement['runtime']=target.relative_to(ROOT).as_posix();replacement['runtimeSha256']=sha(target);replacement['bytes']=target.stat().st_size
    replacement['layout']['runtime']=replacement['runtime'];replacement['layout']['runtimeSha256']=replacement['runtimeSha256']
    write(target.parent/'layout.json',replacement['layout'])
    reports.append({'assetId':asset,'oldRuntime':old_path.relative_to(ROOT).as_posix(),'oldRuntimeSha256':sha(old_path),'finalRuntime':replacement['runtime'],'finalRuntimeSha256':replacement['runtimeSha256'],'blenderSourceExport':source_export,**report})
    print('H2_PRESERVED_RUNTIME',asset,json.dumps(report),flush=True)
report={'schemaVersion':1,'passed':True,'records':reports,'scope':'Only BOOKS removed. Final runtime retains original byte-level vertex/normal/UV/tangent/color data, textures, materials, sampler semantics and surviving transforms/phase roots. Separate Blender-stripped editable sources retained. Position comparison uses 0.1mm solely to identify removed source triangles, never to quantize delivered geometry.'}
write(BASE/'legacy-conservation.json',report)
for version in ['books-02','books-03']:
    folder=BASE.parent/version;p=read(folder/'migration-patch.json');p['legacyAssetReplacements']=patch['legacyAssetReplacements'];p['legacyConservationReport']=(BASE/'legacy-conservation.json').relative_to(ROOT).as_posix();p['status']='conserved runtime and exact physical migration candidate; native browser/user art acceptance pending';write(folder/'migration-patch.json',p)
