"""Bookshop-05: move the two obstructing signs; preserve accepted paths/lights."""
from pathlib import Path
import copy,importlib.util,json,math,sys
import bpy
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1]
OLD=ROOT/'assets/production/world-v1/shops-h2/books-04';OUT=OLD.parent/'books-05'
argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('h2_sign_helpers',ROOT/'tools/world-v1-build-spacious-bookshop-h2.py');M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M);sys.argv=argv
read=lambda p:json.loads(p.read_text(encoding='utf-8'))
write=lambda p,d:p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
layout=read(OLD/'layout.json');assert M.sha(ROOT/layout['source'])==layout['sourceSha256'];assert not OUT.exists();OUT.mkdir()
bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));bpy.context.preferences.filepaths.save_version=0
B=Matrix.Translation(Vector(M.CENTER))@Matrix.Rotation(M.YAW,4,'Z');inverse=B.inverted();moved=[]
for title,old,new in [('借阅归档处',(-3.8,4.35,2.4),(-.7,4.3,1.65)),('今日委托',(-4.3,-.79,1.65),(-3.1,-.8,1.55))]:
    selected=[]
    for obj in bpy.data.objects:
        if obj.type!='MESH'or obj.get('roomRoot')!='G_ROOM_main-street-books_STATIC':continue
        if not obj.name.startswith(('Deep inset timber sign','Cast brass sign return','Readable '+title,'Operation note')):continue
        points=[inverse@(obj.matrix_world@Vector(p))for p in obj.bound_box];center=sum(points,Vector())/len(points)
        if abs(center.x-old[0])<1.8 and abs(center.y-old[1])<.2 and abs(center.z-old[2])<.7:selected.append(obj)
    assert len(selected)==5,(title,[o.name for o in selected])
    transform=B@Matrix.Translation(Vector(new))@Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Translation(-Vector(old))@inverse
    for obj in selected:obj.matrix_world=transform@obj.matrix_world
    moved.append({'title':title,'sourceObjects':[o.name for o in selected],'oldCenterLocal':list(old),'newCenterLocal':list(new),'rotationRadians':-math.pi/2})
k=M.Shop.__new__(M.Shop);k.id='bookshop-h2';k.origin=Vector();k.frames=[B];k.col=bpy.data.collections['H2_BOOKSHOP_EDITABLE'];k.active=k.col;k.library=None
k.objects=[o for o in k.col.objects if o.type=='MESH'and o.get('roomRoot')];k.roots={o.name:o for o in k.col.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_main-street-books_')};k.root=k.roots['G_ROOM_main-street-books_STATIC']
k.font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc');k.mat={'ivory':bpy.data.materials['H2_BOOKS_ivory']}
k.text('Near table short pick label','取书',(-4.3,-2.10,.80),.18)
k.text('Near table short archive label','归档',(-4.3,3.10,.80),.18)
source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));M.runtime_textures(k.objects,OUT/'runtime-textures');target=OUT/'bookshop-h2.glb';M.export_batch(k.objects,k.roots,k.col,target,lambda o:o['roomRoot'])
raw=target.read_bytes();g=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')]);protected={key:copy.deepcopy(layout[key])for key in ['room','rooms','colliders','walkSurfaces','lightMarkers']}
layout.update(source=source.relative_to(ROOT).as_posix(),sourceSha256=M.sha(source),runtime=target.relative_to(ROOT).as_posix(),runtimeSha256=M.sha(target),rendered=[],sourceObjects=len(k.objects),meshes=len(g['meshes']),triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']),status='Authored sign-visibility revision only; actual browser review pending',runtimeIntegrated=False)
layout['signVisibilityRevision']={'derivedFrom':read(OLD/'layout.json')['source'],'moved':moved,'nearTableShortLabels':['取书','归档'],'acceptedDoorStairsTablesFixturesRoutesAndLightMarkersRetained':True,'runtimeLightIntensityNotChanged':True}
for key,value in protected.items():assert layout[key]==value,key
assert M.sha(ROOT/read(OLD/'layout.json')['source'])==read(OLD/'layout.json')['sourceSha256']
write(OUT/'layout.json',layout);patch=read(OLD/'migration-patch.json');patch['newAsset']=layout;patch['roomReplacement']=layout['room'];patch['status']='Sign-only asset update candidate to integrated bookshop-04; do not reapply full H1 migration';write(OUT/'migration-patch.json',patch)
print(json.dumps({'source':layout['source'],'triangles':layout['triangles'],'meshes':layout['meshes'],'protectedFieldsExact':True,'movedGroups':len(moved)}))
