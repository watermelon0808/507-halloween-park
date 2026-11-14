"""Derive editable legacy packs using the audited five-shop selectors.

CPU Blender only. Each input stays immutable. Reference GLBs identify ONLY
removed or translated triangles; they are never delivery replacements.
"""
from pathlib import Path
import argparse,copy,hashlib,importlib.util,json,math,sys,time
import bpy,bmesh
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/shops-h2/five-03'
SELECTORS=ROOT/'output/world-v1-five-shop-migration-selectors.json'
P=argparse.ArgumentParser();P.add_argument('--roles',default='common,furnishings,seasonal');P.add_argument('--refresh-references-only',action='store_true')
args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
S=read(SELECTORS)

def bounds(o):
    pp=[o.matrix_world@Vector(p)for p in o.bound_box]
    return {side+ax:float(fn(p[i]for p in pp))for i,ax in enumerate('XNH')for side,fn in [('min',min),('max',max)]}

def inside(o,b):
    bb=bounds(o)
    return all(b['min'+a]-.0001<=(bb['min'+a]+bb['max'+a])/2<=b['max'+a]+.0001 for a in 'XNH')

def phase(o):
    return next((str(o.get(k))for k in ['seasonalMode','arrivalMode','wildPhase','civicMode','lifePhase']if o.get(k)),'shared')

def resolve(group):
    s=group['selector']
    if s['kind']=='exact-names':
        result=[bpy.data.objects.get(n)for n in s['exactNames']];assert all(result),(group['id'],'missing exact object')
    else:
        result=[o for o in bpy.data.objects if o.type=='MESH'and any(o.name.startswith(p)for p in s['namePrefixes'])and inside(o,s['nativeVolume'])]
    assert len(result)==s['expectedMeshCount'],(group['id'],len(result),s['expectedMeshCount'])
    assert all(o.type=='MESH'for o in result)
    if 'nativeVolumeGuard'in s:assert all(inside(o,s['nativeVolumeGuard'])for o in result),(group['id'],'guard')
    return result

def mesh_sha(mesh):
    # Includes authored positions, topology, UV layers and material identities.
    h=hashlib.sha256()
    import array
    for collection,attribute,count,kind in [(mesh.vertices,'co',len(mesh.vertices)*3,'f'),(mesh.loops,'vertex_index',len(mesh.loops),'i'),(mesh.polygons,'loop_start',len(mesh.polygons),'i'),(mesh.polygons,'loop_total',len(mesh.polygons),'i'),(mesh.polygons,'material_index',len(mesh.polygons),'i')]:
        a=array.array(kind,[0])*count;collection.foreach_get(attribute,a);h.update(a.tobytes())
    for layer in mesh.uv_layers:
        a=array.array('f',[0])*(len(layer.data)*2);layer.data.foreach_get('uv',a);h.update(layer.name.encode());h.update(a.tobytes())
    h.update(json.dumps([m.name if m else None for m in mesh.materials]).encode())
    return h.hexdigest()

def snapshot():
    datahash={m.as_pointer():mesh_sha(m)for m in bpy.data.meshes}
    result={}
    for o in bpy.data.objects:
        result[o.name]={'type':o.type,'parent':o.parent.name if o.parent else None,'matrix':[float(v)for row in o.matrix_world for v in row],
                        'properties':o.to_dict()if hasattr(o,'to_dict')else{key:repr(o[key])for key in o.keys()},
                        'hideRender':o.hide_render,'collections':[c.name for c in o.users_collection],
                        'mesh':datahash[o.data.as_pointer()]if o.type=='MESH'else None,'animation':repr(o.animation_data.action.name if o.animation_data and o.animation_data.action else None)}
    return result

def reference(objects,target,recalc=False):
    # Split every material exactly as the seasonal exporter does. Source data
    # and transforms are untouched. Temporary helpers are deleted after export.
    if not objects:return None
    col=bpy.data.collections.new('H2_TEMPORARY_TRIANGLE_REFERENCE');bpy.context.scene.collection.children.link(col)
    deps=bpy.context.evaluated_depsgraph_get();parts={};temporary=[];roots={}
    for o in objects:
        if o.get('template')or o.get('w1_assembly'):continue # Runtime instance selectors use exact pose.
        data=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);data.transform(o.matrix_world)
        for slot,mat in enumerate(data.materials):
            if not mat:continue
            bm=bmesh.new();bm.from_mesh(data);bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index!=slot],context='FACES')
            sub=bpy.data.meshes.new('H2 reference slice');bm.to_mesh(sub);bm.free()
            if sub.polygons:parts.setdefault((phase(o),mat.name),[]).append(sub)
        bpy.data.meshes.remove(data)
    for (mode,material),meshes in parts.items():
        if mode not in roots:
            root=bpy.data.objects.new('H2_REFERENCE_'+mode,None);col.objects.link(root);roots[mode]=root;temporary.append(root)
        bm=bmesh.new();data=bpy.data.meshes.new('H2 triangle reference')
        for sub in meshes:bm.from_mesh(sub);bpy.data.meshes.remove(sub)
        if recalc:bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(data);bm.free();data.materials.append(bpy.data.materials[material])
        for polygon in data.polygons:polygon.material_index=0
        o=bpy.data.objects.new('H2_REFERENCE_'+mode+'_'+material,data);col.objects.link(o);o.parent=roots[mode];temporary.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in temporary:o.select_set(True)
    target.parent.mkdir(parents=True,exist_ok=True)
    if parts:bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_lights=False,export_cameras=False)
    for o in reversed(temporary):bpy.data.objects.remove(o,do_unlink=True)
    bpy.data.collections.remove(col)
    return target.relative_to(ROOT).as_posix()if parts else None

def derive(role):
    start=time.monotonic();src=S['sourceAssets'][role];original=ROOT/src['blend'];assert sha(original)==src['expectedBlendSha256']
    folder=OUT/('legacy-'+role)
    if not args.refresh_references_only:assert not(folder/'editable.blend').exists(),'Never overwrite derived sources'
    folder.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(original));bpy.context.preferences.filepaths.save_version=0
    if args.refresh_references_only:
        report=read(folder/'source-conservation.json');derivedSha=sha(folder/'editable.blend')
        for record in report['references']:
            if record['reference']:reference([bpy.data.objects[n]for n in report['removedObjects']if bpy.data.objects[n].type=='MESH'],ROOT/record['reference'],role=='common')
        for move in report['moves']:
            if move['reference']:reference([bpy.data.objects[n]for n in move['names']if bpy.data.objects[n].type=='MESH'],ROOT/move['reference'],role=='common')
        report['referenceExportNormalPolicy']='Common material-batch face-normal recalculation identical to original G exporter; references are identification-only, never delivery.'
        assert sha(folder/'editable.blend')==derivedSha;write(folder/'source-conservation.json',report);return
    before=snapshot();remove=[];moves=[];references=[];historicalInventoryDifferences=[]
    if role=='common':
        for row in S['roomReplacementSelectors']:
            s=row['shellSource'];found=[o for o in bpy.data.objects if s['nameContains']in o.name]
            actual={o.name for o in found if o.type=='MESH'};known={o['name']for o in s['knownSemanticMeshes']};assert actual<=known,(row['roomId'],'unknown target geometry',actual-known)
            missing=sorted(known-actual)
            assert all(any(p in n for p in ['shadowed room behind reveal','wall lantern','strap hinge','bronze knocker','shaped arch spandrel'])for n in missing),(row['roomId'],'unexpected source omission',missing)
            historicalInventoryDifferences.append({'room':row['roomId'],'historicalInventoryMeshes':s['knownSemanticMeshCount'],'actualCurrentSourceMeshes':len(actual),'alreadyRemovedByPriorGSourceRevision':missing})
            for extra in s.get('additionalMeshSelectors',[]):
                add=[o for o in bpy.data.objects if o.type=='MESH'and any(o.name.startswith(p)for p in extra['namePrefixes'])and inside(o,extra['nativeBBoxCenterGuard'])]
                assert len(add)==extra['expectedMeshCount'],(row['roomId'],'generic porch',len(add));found+=add
            remove+=found
        references.append({'operation':'remove','reference':reference([o for o in remove if o.type=='MESH'],folder/'reference-remove.glb',True)})
    elif role=='furnishings':
        for row in S['roomReplacementSelectors']:
            prefix=row['furnishingSource']['rootPrefix'];remove +=[o for o in bpy.data.objects if o.name.startswith(prefix)or o.get('gRoom')==row['roomId']or str(o.get('roomRoot','')).startswith(prefix)]
    for group in S['visualRelocations']:
        if group['sourceAssetId']!=src['assetId']:continue
        objects=resolve(group);ref=reference(objects,folder/('reference-'+group['id']+'.glb'),role=='common')
        d=group['deltaNative'];delta=Vector((d['x'],d['n'],d['h']));records=[]
        for o in objects:
            records.append({'name':o.name,'phase':phase(o),'template':o.get('template'),'assembly':o.get('w1_assembly'),'region':o.get('w1_region','common'),'matrixNative':[float(v)for rr in o.matrix_world for v in rr],'nativeBoundsBefore':bounds(o)})
        for name in group.get('extraEmptyNames',[]):
            o=bpy.data.objects.get(name);assert o is not None,(group['id'],name);objects.append(o)
        for o in objects:
            matrix=o.matrix_world.copy();matrix.translation+=delta;o.matrix_world=matrix
        moves.append({'id':group['id'],'names':[o.name for o in objects],'meshCount':len(records),'deltaNative':d,'deltaGame':group['translationGame'],'reference':ref,'objects':records})
    remove={o.name:o for o in remove};removedNames=list(remove)
    for o in remove.values():bpy.data.objects.remove(o,do_unlink=True)
    bpy.context.view_layer.update();after=snapshot();moved={n:m['deltaNative']for m in moves for n in m['names']}
    assert set(after)==set(before)-set(removedNames),'Unexpected source object addition/deletion'
    for name,new in after.items():
        old=copy.deepcopy(before[name]);d=moved.get(name)
        if d:
            for index,key in [(3,'x'),(7,'n'),(11,'h')]:old['matrix'][index]+=d[key]
        assert all(abs(a-b)<.00002 for a,b in zip(old.pop('matrix'),new['matrix'])),(role,name,'transform conservation')
        current={key:v for key,v in new.items()if key!='matrix'};assert old==current,(role,name,'source attribute conservation')
    target=folder/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(target))
    report={'schemaVersion':1,'role':role,'passed':True,'originalSource':src['blend'],'originalSourceSha256':sha(original),'source':target.relative_to(ROOT).as_posix(),'sourceSha256':sha(target),
            'selectorSource':SELECTORS.relative_to(ROOT).as_posix(),'selectorSha256':sha(SELECTORS),'removedObjects':removedNames,'moves':moves,'references':references,'historicalInventoryDifferences':historicalInventoryDifferences,
            'conservation':{'allSurvivingSourceMeshPositionsTopologyUVMaterialsExact':True,'allNonTargetTransformsPropertiesParentsCollectionsAnimationActionsExact':True,'originalUnchanged':sha(original)==src['expectedBlendSha256']},'seconds':time.monotonic()-start}
    write(folder/'source-conservation.json',report);print('FIVE_LEGACY_SOURCE',json.dumps({'role':role,'removed':len(remove),'moved':len(moved),'seconds':report['seconds']}),flush=True)

for role in args.roles.split(','):derive(role)
