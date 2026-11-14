"""Bookshop-06: mount the ten obstructing sign parts on actual walls only."""
from pathlib import Path
import copy,importlib.util,json,math,sys
import bpy
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];OLD=ROOT/'assets/production/world-v1/shops-h2/books-05';OUT=OLD.parent/'books-06'
argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('h2_wall_sign_helpers',ROOT/'tools/world-v1-build-spacious-bookshop-h2.py');M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M);sys.argv=argv
read=lambda p:json.loads(p.read_text(encoding='utf-8'))
write=lambda p,d:p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
layout=read(OLD/'layout.json');assert M.sha(ROOT/layout['source'])==layout['sourceSha256'];assert not OUT.exists();OUT.mkdir()
bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));bpy.context.preferences.filepaths.save_version=0
B=Matrix.Translation(Vector(M.CENTER))@Matrix.Rotation(M.YAW,4,'Z');inverse=B.inverted();moved=[]
before={o.name:(o.matrix_world.copy(),o.data if o.type=='MESH'else None)for o in bpy.data.objects}
for record,new,angle in zip(layout['signVisibilityRevision']['moved'],[(0,6.10,2.60),(-6.10,-4.0,2.60)],[0,math.pi/2]):
    old=record['newCenterLocal'];selected=[bpy.data.objects[n]for n in record['sourceObjects']];assert len(selected)==5
    transform=B@Matrix.Translation(Vector(new))@Matrix.Rotation(angle,4,'Z')@Matrix.Scale(.65,4)@Matrix.Rotation(math.pi/2,4,'Z')@Matrix.Translation(-Vector(old))@inverse
    for obj in selected:obj.matrix_world=transform@obj.matrix_world
    moved.append({'title':record['title'],'sourceObjects':record['sourceObjects'],'oldCenterLocal':old,'newCenterLocal':list(new),'scale':.65,'finalRotationRadians':angle})
bpy.context.view_layer.update();changed={n for r in moved for n in r['sourceObjects']};assert len(changed)==10
for obj in bpy.data.objects:
    matrix,data=before[obj.name]
    if obj.name not in changed:assert obj.matrix_world==matrix,(obj.name,'unrelated transform changed')
    if obj.type=='MESH':assert obj.data==data,(obj.name,'mesh changed')
k=M.Shop.__new__(M.Shop);k.col=bpy.data.collections['H2_BOOKSHOP_EDITABLE'];k.objects=[o for o in k.col.objects if o.type=='MESH'and o.get('roomRoot')];k.roots={o.name:o for o in k.col.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_main-street-books_')}
source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));M.runtime_textures(k.objects,OUT/'runtime-textures');target=OUT/'bookshop-h2.glb';M.export_batch(k.objects,k.roots,k.col,target,lambda o:o['roomRoot'])
raw=target.read_bytes();g=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')]);protected={key:copy.deepcopy(layout[key])for key in ['room','rooms','colliders','walkSurfaces','lightMarkers']}
layout.update(source=source.relative_to(ROOT).as_posix(),sourceSha256=M.sha(source),runtime=target.relative_to(ROOT).as_posix(),runtimeSha256=M.sha(target),rendered=[],meshes=len(g['meshes']),triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']),status='Actual wall-mounted sign revision; native browser review pending',runtimeIntegrated=False)
layout['signVisibilityRevision']={'derivedFrom':read(OLD/'layout.json')['source'],'moved':moved,'nearTableShortLabels':['取书','归档'],'changedSourceObjectCount':10,'allOtherObjectTransformsAndMeshDataExact':True,'acceptedDoorStairsTablesFixturesRoutesAndLightMarkersRetained':True,'runtimeLightIntensityNotChanged':True}
for key,value in protected.items():assert layout[key]==value,key
write(OUT/'layout.json',layout);patch=read(OLD/'migration-patch.json');patch['newAsset']=layout;patch['roomReplacement']=layout['room'];patch['status']='Sign-only asset update from integrated bookshop-05; never reapply full H1 migration';write(OUT/'migration-patch.json',patch)
print(json.dumps({'source':layout['source'],'triangles':layout['triangles'],'meshes':layout['meshes'],'protectedFieldsExact':True,'changedObjects':10}))
