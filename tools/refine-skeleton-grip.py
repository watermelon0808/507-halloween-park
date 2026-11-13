"""Derive open/handle-gripping hands from this batch's editable source.

Preserves skull, UVs, materials and animation pivots. The runtime forearm stays
one shared mesh; only its per-instance glTF Grip morph weight changes.
"""
import bpy, json, hashlib, math, shutil, struct
from pathlib import Path
from mathutils import Vector

BASE=Path(__file__).resolve().parents[1]
OUT=BASE/'assets/production/skeleton-v1'
SOURCE=OUT/'editable.blend';REPORT=OUT/'report.json'
report=json.loads(REPORT.read_text(encoding='utf-8'))
if hashlib.sha256(SOURCE.read_bytes()).hexdigest()!=report['source_sha256']:
    raise RuntimeError('Editable skeleton has manual changes; preserve before refining')
backup=OUT/'editable-before-grip.blend'
if not backup.exists():shutil.copy2(SOURCE,backup)
public=BASE/'assets/park/skeleton-soldier.glb'
if not(OUT/'skeleton-before-grip.glb').exists():shutil.copy2(public,OUT/'skeleton-before-grip.glb')
bpy.ops.wm.open_mainfile(filepath=str(SOURCE));scene=bpy.context.scene
collection=bpy.data.collections['ASSET_SKELETON_SOLDIER']
P=lambda p:Vector((p[0],-p[2],p[1]))
def original(obj):
    node=obj
    while node:
        if node.get('assembly_instance'):return False
        node=node.parent
    return True
templates=[o for o in collection.all_objects if o.get('runtime_key')and original(o)]
fore=next(o for o in templates if o['runtime_key']=='forearm')

if not scene.get('authored_grip_v1'):
    # These are bone endpoints, not a global squeeze of the palm. Each phalanx
    # rotates and changes length only within its own articulated finger chain.
    old=[(-.324,-.005),(-.350,-.022),(-.340,-.045),(-.316,-.045)]
    opened=[(-.324,-.005),(-.355,-.006),(-.380,-.010),(-.401,-.014)]
    grasp=[(-.324,-.005),(-.331,-.026),(-.314,-.050),(-.292,-.043)]
    old_thumb=[(-.022,-.281,-.004),(-.044,-.302,-.012),(-.038,-.327,-.034),(-.020,-.322,-.044)]
    open_thumb=[old_thumb[0],(-.052,-.292,-.005),(-.070,-.309,-.012),(-.068,-.330,-.018)]
    grip_thumb=[old_thumb[0],(-.033,-.300,-.014),(-.025,-.319,-.036),(-.003,-.319,-.044)]
    def remap(point,a,b,c,d):
        a,b,c,d=map(P,(a,b,c,d));u=(b-a).normalized();v=(d-c).normalized()
        offset=point-a;length=offset.dot(u)
        return c+u.rotation_difference(v)@(offset-u*length)+v*(length*(d-c).length/(b-a).length)
    for obj in fore.children:
        if obj.type!='MESH':continue
        kind=obj.name.split('.')[0];index=None;thumb=False
        for i,name in enumerate(['Proximal_finger','Middle_finger','Distal_finger']):
            if kind in[name,name+'_joint']:index=i
        for i,name in enumerate(['Thumb_metacarpal','Thumb_proximal','Thumb_distal']):
            if kind in[name,name+'_joint']:index=i;thumb=True
        if index is None:continue
        matrix=fore.matrix_world.inverted()@obj.matrix_world;inverse=matrix.inverted()
        centre=matrix@Vector((0,0,0))
        x=min([(i-1.5)*.018 for i in range(4)],key=lambda v:abs(v-centre.x))
        if thumb:a,b=old_thumb[index:index+2];c,d=open_thumb[index:index+2];e,f=grip_thumb[index:index+2]
        else:
            a,b=[(x,y,z)for y,z in old[index:index+2]]
            c,d=[(x,y,z)for y,z in opened[index:index+2]]
            e,f=[(x,y,z)for y,z in grasp[index:index+2]]
        base=obj.shape_key_add(name='Basis');grip=obj.shape_key_add(name='Grip')
        for vertex in obj.data.vertices:
            point=matrix@vertex.co;base.data[vertex.index].co=inverse@remap(point,a,b,c,d);grip.data[vertex.index].co=inverse@remap(point,a,b,e,f)
    scene['authored_grip_v1']=True
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))

runtime=bpy.data.collections.new('RUNTIME_SKELETON');scene.collection.children.link(runtime)
report_parts=[];exported_fore=None
for source in templates:
    key=source['runtime_key'];source.name='source-skeleton-'+key
    target=bpy.data.objects.new('skeleton-'+key,None);runtime.objects.link(target)
    if key=='forearm':
        vertices=[];grip_vertices=[];faces=[];uvs=[];smooth=[]
        for original in source.children:
            if original.type!='MESH':continue
            data=original.data;matrix=source.matrix_world.inverted()@original.matrix_world;offset=len(vertices)
            keys=data.shape_keys.key_blocks if data.shape_keys else None
            basis=keys.get('Basis')if keys else None;grip=keys.get('Grip')if keys else None
            vertices.extend(matrix@(basis.data[i].co if basis else v.co)for i,v in enumerate(data.vertices))
            grip_vertices.extend(matrix@(grip.data[i].co if grip else(basis.data[i].co if basis else v.co))for i,v in enumerate(data.vertices))
            for face in data.polygons:
                faces.append(tuple(offset+i for i in face.vertices));smooth.append(face.use_smooth)
                uvs.extend(tuple(data.uv_layers.active.data[li].uv)for li in face.loop_indices)
        data=bpy.data.meshes.new('Skeleton_Forearm_Open_And_Grip');data.from_pydata(vertices,[],faces);data.update()
        data.materials.append(bpy.data.materials['Skeleton_Worn_Ivory']);data.uv_layers.new(name='UV_Preserved_Authored')
        for i,uv in enumerate(uvs):data.uv_layers.active.data[i].uv=uv
        for face,value in zip(data.polygons,smooth):face.use_smooth=value
        obj=bpy.data.objects.new('skeleton-forearm-Skeleton_Worn_Ivory',data);runtime.objects.link(obj);obj.parent=target
        obj.shape_key_add(name='Basis');grip=obj.shape_key_add(name='Grip')
        for v,co in zip(grip.data,grip_vertices):v.co=co
        exported_fore=obj
    else:
        buckets={}
        for original in source.children:
            if original.type!='MESH':continue
            data=original.data.copy();data.transform(source.matrix_world.inverted()@original.matrix_world)
            obj=bpy.data.objects.new('Runtime_piece',data);runtime.objects.link(obj);buckets.setdefault(tuple(m.name for m in data.materials),[]).append(obj)
        for names,objects in buckets.items():
            bpy.ops.object.select_all(action='DESELECT')
            for obj in objects:obj.select_set(True)
            bpy.context.view_layer.objects.active=objects[0]
            if len(objects)>1:bpy.ops.object.join()
            obj=bpy.context.view_layer.objects.active;obj.name='skeleton-'+key+'-'+names[0];obj.parent=target
    for obj in target.children:obj.data.calc_loop_triangles()
    report_parts.append({'key':key,'meshes':len(target.children),'triangles':sum(len(o.data.loop_triangles)for o in target.children)})
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.all_objects:obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(public),export_format='GLB',use_selection=True,export_apply=True,export_morph=True,export_morph_normal=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_lights=False,export_cameras=False,export_animations=False)
raw=public.read_bytes();doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
assert any(m.get('extras',{}).get('targetNames')==['Grip']for m in doc['meshes'])
report.update(source_sha256=hashlib.sha256(SOURCE.read_bytes()).hexdigest(),sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw),parts=report_parts,
              grip={'name':'Grip','open':0,'closed':1,'palmSocket':[0,-.305,-.005],'handleCentre':[0,-.305,-.025],'approximateHandleDiameter':.04,'perInstanceWeights':True,'sourceBackup':'editable-before-grip.blend'})
REPORT.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('SKELETON_GRIP_EXPORT_READY',len(raw),flush=True)

# Compare the exact exported forearm at both weights. A temporary handle is a
# review reference only and never enters the source or the GLB.
collection.hide_render=True
for obj in runtime.all_objects:
    top=obj
    while top.parent:top=top.parent
    obj.hide_render=top.name!='skeleton-forearm'
bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=.019,depth=.15,location=P((0,-.305,-.025)),rotation=(0,math.pi/2,0))
handle=bpy.context.object;handle.name='REVIEW_ONLY_handle';handle.data.materials.append(bpy.data.materials['Skeleton_Dark_Aged_Copper'])
bpy.ops.object.camera_add();camera=bpy.context.object;scene.camera=camera
camera.location=P((.24,-.30,-.28));camera.rotation_euler=(P((0,-.325,-.016))-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=.21
for color,power,p in[((1,.85,.66),22,(.25,.05,-.25)),((.48,.70,1),12,(-.2,-.2,-.1))]:
    light=bpy.data.lights.new('REVIEW_grip','AREA');light.energy=power;light.color=color;light.size=.3;obj=bpy.data.objects.new(light.name,light);scene.collection.objects.link(obj);obj.location=P(p);obj.rotation_euler=(P((0,-.32,0))-obj.location).to_track_quat('-Z','Y').to_euler()
scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.055,.07,.09,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.4
scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1100;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
for name,weight in[('hand-open',0),('hand-grip',1)]:
    handle.hide_render=weight==0;exported_fore.data.shape_keys.key_blocks['Grip'].value=weight;scene.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True)
print('SKELETON_GRIP_REVIEW_READY',flush=True)
