"""Byte-preserving five-shop legacy removal and street-object translations.

Run with the installed Blender Python (numpy). No Blender process or GPU.
Input attributes/materials/images/samplers stay byte-identical; only triangle
index partitions, selected instance translations and new translation nodes
are appended. Direct Blender reference exports are identification evidence.
"""
from pathlib import Path
from collections import Counter,defaultdict
import argparse,ast,copy,hashlib,json,math,struct
import numpy as np
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/shops-h2/five-03'
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
tree=ast.parse((ROOT/'tools/preserve-world-v1-h2-legacy-glb.py').read_text(encoding='utf-8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.ClassDef)and n.name=='GLB'],type_ignores=[]),'existing GLB reader','exec'))

def parents(g):return {c:i for i,n in enumerate(g['nodes'])for c in n.get('children',[])}

def mode(g,i,pp):
    while True:
        n=g['nodes'][i];name=n.get('name','');extra=n.get('extras',{})
        if extra.get('seasonalMode'):return extra['seasonalMode']
        if name.startswith('H2_REFERENCE_'):return name.split('_')[2]
        for phase in ['shared','day','night']:
            if name.endswith('_'+phase.upper())or name.startswith('SEASONAL_'+phase.upper()+'_ROOT'):return phase
        if i not in pp:return 'shared'
        i=pp[i]

def keys(points,indices):
    tri=points[indices].reshape(-1,3,3);q=np.rint(tri*10000).astype('<i4');order=np.lexsort((q[:,:,2],q[:,:,1],q[:,:,0]),axis=1)
    q=np.take_along_axis(q,order[:,:,None],axis=1)
    return [bytes(k)for k in q.reshape(-1,9).view('V36').reshape(-1)]

def batches(glb):
    pp=parents(glb.g)
    for ni,node in enumerate(glb.g['nodes']):
        if 'mesh'not in node or node.get('extensions',{}).get('EXT_mesh_gpu_instancing'):continue
        # Pre-EXT botanical nodes are not static material batches either.
        at=ni;botanical=False
        while True:
            if glb.g['nodes'][at].get('name','').startswith('G_PRESERVED_INSTANCES_'):botanical=True
            if at not in pp:break
            at=pp[at]
        if botanical:continue
        matrix=glb.matrix(ni,pp)
        for pi,p in enumerate(glb.g['meshes'][node['mesh']]['primitives']):
            assert p.get('mode',4)==4
            v=glb.accessor(p['attributes']['POSITION']).astype(np.float64)@matrix[:3,:3].T+matrix[:3,3]
            ii=glb.accessor(p['indices']).reshape(-1).astype(np.int64)
            yield ni,node['mesh'],pi,p,mode(glb.g,ni,pp),glb.g['materials'][p['material']].get('name',''),keys(v,ii),ii

def append_array(g,binary,array,kind='SCALAR',target=None):
    a=np.ascontiguousarray(array);binary.extend(b'\0'*((-len(binary))%4));offset=len(binary);binary.extend(a.tobytes())
    v={'buffer':0,'byteOffset':offset,'byteLength':a.nbytes}
    if target:v['target']=target
    bi=len(g['bufferViews']);g['bufferViews'].append(v)
    component={'uint32':5125,'float32':5126}[str(a.dtype)];record={'bufferView':bi,'componentType':component,'count':len(a),'type':kind}
    if kind=='SCALAR':record.update(min=[int(a.min())],max=[int(a.max())])
    ai=len(g['accessors']);g['accessors'].append(record);return ai

def triangle_operations(old,g,binary,source):
    groups=[]
    for ref in source['references']:
        if ref['reference']:groups.append({'id':'remove','operation':'remove','reference':ref['reference']})
    groups +=[dict(m,operation='translate')for m in source['moves']if m['reference']]
    wanted={};counts={};result=defaultdict(int)
    for group in groups:
        c=Counter()
        for ni,mi,pi,p,phase,mat,kk,ii in batches(GLB(ROOT/group['reference'])):c.update((phase,mat,key)for key in kk)
        wanted[group['id']]=c;counts[group['id']]=sum(c.values())
    pp=parents(old.g);nodeDerivatives={};new_nodes=[]
    for ni,mi,pi,primitive,phase,mat,kk,indices in batches(old):
        partitions=defaultdict(list)
        for j,key in enumerate(kk):
            candidates=[group['id']for group in groups if wanted[group['id']][phase,mat,key]>0]
            assert len(candidates)<=1,('Overlapping source target selectors',phase,mat,candidates)
            group=candidates[0]if candidates else 'keep';partitions[group].append(j)
            if candidates:wanted[group][phase,mat,key]-=1;result[group]+=1
        if set(partitions)=={'keep'}:continue
        # Shared meshes can occur in procedural animation subtrees. Derive a
        # per-node index selection so every unrelated use stays untouched.
        if ni not in nodeDerivatives:
            meshCopy=copy.deepcopy(old.g['meshes'][mi]);meshCopy['name']=meshCopy.get('name','')+'_H2_RETAINED_'+str(ni)
            nodeDerivatives[ni]=len(g['meshes']);g['meshes'].append(meshCopy);g['nodes'][ni]['mesh']=nodeDerivatives[ni]
        original=g['meshes'][nodeDerivatives[ni]]['primitives'][pi]
        keep=partitions.pop('keep',[])
        if keep:original['indices']=append_array(g,binary,indices.reshape(-1,3)[keep].reshape(-1).astype('<u4'),target=34963)
        else:original['_remove']=True
        for group,which in partitions.items():
            if group=='remove':continue
            primitiveCopy=copy.deepcopy(primitive);primitiveCopy['indices']=append_array(g,binary,indices.reshape(-1,3)[which].reshape(-1).astype('<u4'),target=34963)
            movedMesh=len(g['meshes']);g['meshes'].append({'name':old.g['meshes'][mi].get('name','')+'_H2_'+group,'primitives':[primitiveCopy]})
            clone=copy.deepcopy(old.g['nodes'][ni]);assert not clone.get('children'),'Targets may not duplicate animation subtrees';clone['mesh']=movedMesh;clone['name']=clone.get('name','')+'_H2_'+group
            cloneIndex=len(g['nodes']);g['nodes'].append(clone)
            move=next(r for r in source['moves']if r['id']==group);d=move['deltaGame'];delta=np.eye(4);delta[:3,3]=[d['x'],0,d['z']]
            parentMatrix=old.matrix(pp[ni],pp)if ni in pp else np.eye(4);local=np.linalg.inv(parentMatrix)@delta@parentMatrix
            parentIndex=len(g['nodes']);g['nodes'].append({'name':'H2_TRANSLATION_'+group+'_'+str(ni)+'_'+str(pi),'matrix':local.T.reshape(-1).tolist(),'children':[cloneIndex]})
            if ni in pp:g['nodes'][pp[ni]].setdefault('children',[]).append(parentIndex)
            else:
                scenes=[s for s in g['scenes']if ni in s['nodes']];assert scenes
                for scene in scenes:scene['nodes'].append(parentIndex)
            new_nodes.append(parentIndex)
    unmatched=[{'group':group,'phase':phase,'material':mat,'keyHex':key.hex(),'points':np.frombuffer(key,dtype='<i4').reshape(3,3).tolist(),'count':count}for group,counter in wanted.items()for (phase,mat,key),count in counter.items()if count]
    if unmatched:write(BASE/('unmatched-'+source['role']+'-reference-triangles.json'),unmatched)
    for group in groups:assert sum(wanted[group['id']].values())==0,('Unmatched reference triangles',group['id'],sum(wanted[group['id']].values()),counts[group['id']])
    # Keep all mesh/node indices stable, removing only unreachable primitives.
    empty=[]
    for i,mesh in enumerate(g['meshes']):
        mesh['primitives']=[p for p in mesh['primitives']if not p.pop('_remove',False)]
        if not mesh['primitives']:empty.append(i)
    for node in g['nodes']:
        if node.get('mesh')in empty:node.pop('mesh')
    # Empty unreferenced meshes are not valid glTF; remove/remap only mesh slots.
    remap={i:j for j,i in enumerate(i for i in range(len(g['meshes']))if i not in empty)}
    g['meshes']=[m for i,m in enumerate(g['meshes'])if i not in empty]
    for node in g['nodes']:
        if 'mesh'in node:node['mesh']=remap[node['mesh']]
    return {'triangleOperations':dict(result),'referenceTriangleCounts':counts,'newTranslationNodes':len(new_nodes),'sourceIdentificationToleranceMetres':.0001}

def shift_instances(old,g,binary,source):
    pp=parents(old.g);report=[]
    for group in source['moves']:
        targets=[o for o in group['objects']if o.get('template')or o.get('assembly')]
        if not targets:continue
        matched=Counter();d=group['deltaGame'];worldDelta=np.array([d['x'],0,d['z']],dtype=np.float64)
        for ni,node in enumerate(old.g['nodes']):
            ext=node.get('extensions',{}).get('EXT_mesh_gpu_instancing')
            if not ext:continue
            relevant=[o for o in targets if (o.get('assembly')and node.get('name','').startswith('G_PRESERVED_INSTANCES_'+o['assembly']+'_'))or(o.get('template')and node.get('extras',{}).get('template')==o['template']and node.get('extras',{}).get('w1_region')==o.get('region','common')and mode(old.g,ni,pp)==o['phase'])]
            if not relevant:continue
            attrs=ext['attributes'];positions=old.accessor(attrs['TRANSLATION']);matrix=old.matrix(ni,pp);world=positions.astype(np.float64)@matrix[:3,:3].T+matrix[:3,3];changed=positions.copy();selected=[]
            for target in relevant:
                m=np.array(target['matrixNative']).reshape(4,4);expected=np.array([m[0,3],m[2,3],-m[1,3]])
                found=np.flatnonzero(np.max(abs(world-expected),axis=1)<.00002);assert len(found)==1,(group['id'],target['name'],node.get('name'),found.tolist())
                index=int(found[0]);selected.append(index);matched[target['name']]+=1
            assert len(set(selected))==len(selected),'Duplicate instance selector'
            localDelta=np.linalg.solve(matrix[:3,:3],worldDelta);changed[selected]=(positions[selected].astype(np.float64)+localDelta).astype('<f4')
            other=np.ones(len(positions),dtype=bool);other[selected]=False;assert changed[other].tobytes()==positions[other].tobytes()
            g['nodes'][ni]['extensions']['EXT_mesh_gpu_instancing']['attributes']['TRANSLATION']=append_array(g,binary,changed.astype('<f4'),'VEC3')
            report.append({'group':group['id'],'node':node['name'],'changedInstanceIndices':selected,'allOtherInstanceTranslationsByteExact':True,'rotationScaleAndOtherInstanceAttributesByteExact':True})
        assert all(matched[t['name']]>0 for t in targets),(group['id'],'source instance missing in runtime',matched)
    return report

def props(old,g,roomids):
    remove={i for i,n in enumerate(g['nodes'])if any(n.get('name','').startswith('G_ROOM_'+r+'_')for r in roomids)};queue=list(remove)
    while queue:
        for c in g['nodes'][queue.pop()].get('children',[]):
            if c not in remove:remove.add(c);queue.append(c)
    assert len(remove)>100
    remap={i:j for j,i in enumerate(i for i in range(len(g['nodes']))if i not in remove)}
    nodes=[]
    for i,n in enumerate(g['nodes']):
        if i in remove:continue
        if 'children'in n:n['children']=[remap[c]for c in n['children']if c in remap]
        nodes.append(n)
    g['nodes']=nodes
    for scene in g['scenes']:scene['nodes']=[remap[n]for n in scene['nodes']if n in remap]
    return {'removedRoomSubtreeNodes':len(remove),'allRemainingNodesTransformsExtrasGeometryExact':True}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--roles',default='common,furnishings,seasonal');args=parser.parse_args()
    roomids=[r['roomId']for r in read(ROOT/'output/world-v1-five-shop-migration-selectors.json')['roomReplacementSelectors']]
    inputs={'common':ROOT/'assets/production/world-v1/shops-h2/books-02/legacy-shell/common-interiors-g-preserved-without-books.glb',
            'furnishings':ROOT/'assets/production/world-v1/shops-h2/books-02/legacy-furnishings/interiors-g-common-preserved-without-books.glb','seasonal':ROOT/'assets/world-v1/seasonal.glb'}
    reports=[]
    for role,path in inputs.items():
        if role not in args.roles.split(','):continue
        folder=BASE/('legacy-'+role);source=read(folder/'source-conservation.json');assert source['passed']and sha(ROOT/source['source'])==source['sourceSha256']
        old=GLB(path);g=copy.deepcopy(old.g);binary=bytearray(old.bin);target=folder/('legacy-'+role+'-preserved.glb');assert not target.exists(),'Never overwrite a verified candidate'
        if role=='furnishings':details=props(old,g,roomids)
        else:details={**triangle_operations(old,g,binary,source),'instanceOperations':shift_instances(old,g,binary,source)}
        for field in ['materials','images','textures','samplers','animations','skins','extensionsUsed','extensionsRequired']:assert g.get(field)==old.g.get(field),(role,field)
        assert bytes(binary[:len(old.bin)])==old.bin,'Original binary prefix changed'
        old.save(target,g,bytes(binary));delivered=GLB(target);assert delivered.bin[:len(old.bin)]==old.bin
        report={'role':role,'passed':True,'input':path.relative_to(ROOT).as_posix(),'inputSha256':sha(path),'source':source['source'],'sourceSha256':source['sourceSha256'],'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'bytes':target.stat().st_size,
                'originalBinaryPrefixByteExact':True,'allOriginalVertexNormalUvTangentColorAttributesByteExact':True,'materialsImagesTexturesSamplersExact':True,'animationDataExact':True,'untargetedNodeTransformsAndPhaseHierarchyRetained':True,**details}
        write(folder/'runtime-conservation.json',report);reports.append(report);print('FIVE_PRESERVED_RUNTIME',role,json.dumps(details),flush=True)
    paths=[BASE/('legacy-'+role)/'runtime-conservation.json'for role in inputs]
    if all(p.exists()for p in paths):
        reports=[read(p)for p in paths]
        write(BASE/'legacy-conservation.json',{'schemaVersion':1,'passed':all(r['passed']for r in reports),'records':reports,'worldWritten':False,'scope':'Only exact audited old room geometry removed and whole selected street objects translated. Original attributes/textures/samplers and all non-target animation/phase semantics retained. Original unused bytes remain by design.'})

if __name__=='__main__':main()
