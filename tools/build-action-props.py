"""Author fishing action props in Blender; never edit existing art sources."""
import bpy
import json
import math
import struct
from pathlib import Path
from mathutils import Vector
import numpy as np

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'assets' / 'production' / 'action-props-v1'
OUT.mkdir(parents=True, exist_ok=True)
BLEND = OUT / 'action-props-v1.blend'
if BLEND.exists() and '--rebuild-generated' not in __import__('sys').argv:
    raise RuntimeError('Source already exists. Preserve manual edits; explicitly rebuild only the generated draft.')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
source = bpy.data.collections.new('SOURCE_EDITABLE_FISHING_PARTS')
runtime = bpy.data.collections.new('ASSET_ACTION_PROPS')
scene.collection.children.link(source)
scene.collection.children.link(runtime)

def material(name, color, roughness=.5, metallic=0):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    p = mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Metallic'].default_value = metallic
    return mat

wood = material('Rod_Dark_Walnut', (.12,.052,.024), .6)
iron = material('Rod_Aged_Bronze', (.31,.21,.09), .32, .86)
cork = material('Rod_Cork_Grip', (.27,.17,.085), .88)
dark = material('Fish_Eyes_Reel', (.007,.012,.015), .21)
white = material('Float_Ivory', (.82,.76,.58), .4)
red = material('Float_Crimson', (.55,.055,.025), .42)
fins = material('Fish_Fin', (.17,.25,.23), .34, .12)
fish_materials = []
size = 512
yy,xx = np.mgrid[0:size,0:size]
u=xx/size; v=yy/size
# Authored scale rows and dorsal/ventral colouring; actual UV image, not an
# unsupported procedural surface that would disappear during glTF export.
scales = (np.cos((u*42+(np.floor(v*24)%2)*.5)*2*math.pi)*.5+.5)*(.5+.5*np.cos(v*24*2*math.pi))
for name, rgb in [('Silver',(.53,.64,.62)),('Carp',(.72,.35,.09)),('Blue',(.13,.39,.55)),('Ghost',(.24,.58,.46))]:
    image = bpy.data.images.new('Fish_'+name+'_BaseColor',width=size,height=size,alpha=True)
    arr=np.ones((size,size,4),dtype=np.float32)
    tone=.64+.32*np.sin(v*math.pi)+scales*.09
    for c in range(3):arr[:,:,c]=np.clip(rgb[c]*tone,0,1)
    image.pixels.foreach_set(arr.ravel());image.filepath_raw=str(OUT/('fish-'+name.lower()+'.png'));image.file_format='PNG';image.save();image.pack()
    mat=material('Fish_'+name, rgb,.29,.2)
    tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image
    mat.node_tree.links.new(tex.outputs['Color'],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    fish_materials.append(mat)

def move(obj, collection):
    for old in list(obj.users_collection):old.objects.unlink(obj)
    collection.objects.link(obj)

def root(name):
    obj=bpy.data.objects.new(name,None);source.objects.link(obj);return obj

def finish(obj,name,mat,parent):
    obj.name=name;move(obj,source);obj.parent=parent;obj.data.materials.append(mat)
    if obj.type=='MESH':
        for poly in obj.data.polygons:poly.use_smooth=True
    return obj

def sphere(name,loc,scale,mat,parent,segments=24,rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=loc)
    obj=bpy.context.object;obj.scale=scale;return finish(obj,name,mat,parent)

def beam(name,a,b,r1,r2,mat,parent,vertices=16):
    a,b=Vector(a),Vector(b);d=b-a
    bpy.ops.mesh.primitive_cone_add(vertices=vertices,radius1=r1,radius2=r2,depth=d.length,location=(a+b)*.5)
    obj=bpy.context.object;obj.rotation_quaternion=d.to_track_quat('Z','Y');obj.rotation_mode='QUATERNION'
    return finish(obj,name,mat,parent)

def torus(name,loc,major,minor,mat,parent,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major,minor_radius=minor,major_segments=20,minor_segments=6,location=loc,rotation=rot)
    return finish(bpy.context.object,name,mat,parent)

rod=root('FishingRod')
beam('tapered_rod',(0,0,-.25),(0,0,1.85),.025,.006,wood,rod)
beam('cork_hand_grip',(0,0,-.24),(0,0,.17),.034,.034,cork,rod)
for i in range(7):torus('grip_groove_'+str(i),(0,0,-.22+i*.058),.034,.0025,iron,rod)
for i in range(6):
    z=.3+i*.29
    torus('line_guide_'+str(i),(0,-.026,z),.018-i*.0015,.003,iron,rod,(math.pi/2,0,0))
beam('reel_mount',(0,0,-.06),(0,-.10,-.06),.009,.009,iron,rod)
beam('reel_spool',(-.05,-.11,-.06),(.05,-.11,-.06),.045,.045,dark,rod)
for x in [-.055,.055]:
    disk=torus('spool_rim',(x,-.11,-.06),.044,.006,iron,rod,(0,math.pi/2,0))
beam('reel_handle',(.06,-.11,-.06),(.06,-.11,-.13),.007,.007,iron,rod)
sphere('reel_handle_knob',(.06,-.11,-.15),(.012,.017,.026),cork,rod)
marker=bpy.data.objects.new('rod_tip',None);source.objects.link(marker);marker.parent=rod;marker.location=(0,0,1.85)
marker=bpy.data.objects.new('rod_grip',None);source.objects.link(marker);marker.parent=rod;marker.location=(0,0,0)

float_root=root('FishingFloat')
sphere('float_body',(0,0,0),(.047,.047,.085),white,float_root)
sphere('float_red_top',(0,0,.065),(.045,.045,.044),red,float_root)
beam('float_stem',(0,0,-.13),(0,0,.15),.006,.006,iron,float_root)

def fin(name,verts,mat,parent):
    # Closed thin fins retain correct winding and work from both sides.
    thickness=.0025
    n=len(verts);vs=[(x,y-thickness,z) for x,y,z in verts]+[(x,y+thickness,z) for x,y,z in verts]
    faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vs,[],faces);mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        co=mesh.vertices[loop.vertex_index].co;mesh.uv_layers.active.data[loop.index].uv=(co.x+0.5,co.z+0.5)
    obj=bpy.data.objects.new(name,mesh);source.objects.link(obj);obj.parent=parent;obj.data.materials.append(mat);return obj

for index,name in enumerate(['Silver','Carp','Blue','Ghost']):
    rig=root('Fish_'+name)
    sphere(name+'_body',(0,0,0),(.24,.074,.112),fish_materials[index],rig,32,16)
    sphere(name+'_head',(.18,0,.006),(.10,.066,.083),fish_materials[index],rig)
    tail=root(name+'_Tail');tail.parent=rig;tail.location=(-.20,0,0)
    fin(name+'_tail_fin',[(0,0,0),(-.14,0,.12),(-.11,0,0),(-.14,0,-.12)],fins,tail)
    fin(name+'_dorsal',[(-.12,0,.08),(-.055,0,.19),(.10,0,.085)],fins,rig)
    fin(name+'_lower',[(-.13,0,-.07),(-.12,0,-.145),(.06,0,-.08)],fins,rig)
    for side in [-1,1]:
        sphere(name+'_eye_rim',(.225,side*.056,.031),(.023,.009,.023),iron,rig,16,8)
        sphere(name+'_eye',(.228,side*.064,.032),(.014,.007,.014),dark,rig,16,8)
        sphere(name+'_eye_glint',(.232,side*.070,.037),(.004,.002,.004),white,rig,8,4)
        beam(name+'_gill',(.13,side*.065,-.045),(.14,side*.065,.06),.003,.003,fins,rig,8)
    sphere(name+'_mouth',(.272,0,-.009),(.012,.028,.013),dark,rig,12,6)

# Runtime copies are merged per material and per rig, leaving editable pieces.
copies={}
for original in list(source.objects):
    obj=original.copy()
    if original.data:obj.data=original.data.copy()
    runtime.objects.link(obj);copies[original]=obj
for original,obj in copies.items():obj.parent=copies.get(original.parent)
for original,obj in copies.items():
    if original.type=='EMPTY':
        name=original.name;original.name='SOURCE_'+name;obj.name=name
for parent in [o for o in runtime.objects if o.type=='EMPTY']:
    by_mat={}
    for obj in list(parent.children):
        if obj.type=='MESH':by_mat.setdefault(obj.data.materials[0],[]).append(obj)
    for mat,objects in by_mat.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:obj.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:bpy.ops.object.join()
        objects[0].name=parent.name.replace('.001','')+'__'+mat.name
for obj in runtime.objects:
    if obj.type=='EMPTY':obj.name=obj.name.replace('.001','')
source.hide_render=True
bpy.context.view_layer.layer_collection.children[source.name].exclude=True
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.objects:obj.select_set(True)
GLB=BASE/'assets'/'park'/'fishing-action-props.glb'
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_cameras=False,export_lights=False,export_yup=True)

asset_scene=scene;asset_scene.name='ASSET_ActionProps'
scene=bpy.data.scenes.new('PREVIEW_ActionProps');scene.world=bpy.data.worlds.new('PREVIEW_World');bpy.context.window.scene=scene
studio=bpy.data.collections.new('PREVIEW_ONLY');scene.collection.children.link(studio)
preview={}
for original in runtime.objects:
    obj=original.copy();obj.name='PREVIEW_'+original.name;studio.objects.link(obj);preview[original]=obj
for original,obj in preview.items():
    obj.parent=preview.get(original.parent)
    if original.type=='EMPTY' and original.parent is None:
        if original.name.startswith('Fish_'):obj.location=(.6+['Silver','Carp','Blue','Ghost'].index(original.name[5:])*.55,0,1)
        elif original.name=='FishingFloat':obj.location=(.4,0,1.5)
def aim(obj,point):obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
cam_data=bpy.data.cameras.new('PREVIEW_camera');cam=bpy.data.objects.new('PREVIEW_camera',cam_data);studio.objects.link(cam);cam.location=(3,-5,3);aim(cam,(1,0,.8));scene.camera=cam
for name,loc,energy in [('key',(1,-3,4),650),('rim',(0,2,3),800)]:
    data=bpy.data.lights.new('PREVIEW_'+name,'AREA');data.energy=energy;data.size=4
    obj=bpy.data.objects.new(data.name,data);studio.objects.link(obj);obj.location=loc;aim(obj,(1,0,1))
scene.world.color=(.12,.12,.12);scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=True
scene.render.resolution_x=1400;scene.render.resolution_y=900;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX'
scene.render.filepath=str(OUT/'action-props-preview.png');scene.render.image_settings.file_format='PNG'
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
bpy.ops.render.render(write_still=True)
raw=GLB.read_bytes();length=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+length]);
report={'source':str(BLEND.relative_to(BASE)),'runtime':str(GLB.relative_to(BASE)),'byteLength':len(raw),'editableSourceParts':len(source.objects),'runtimeMeshes':len(doc.get('meshes',[])),'materials':len(doc.get('materials',[])),'triangles':sum(doc['accessors'][p['indices']]['count']//3 for m in doc.get('meshes',[]) for p in m['primitives']),'allMeshesHaveUV':all('TEXCOORD_0' in p['attributes'] for m in doc.get('meshes',[]) for p in m['primitives']),'runtimeRoots':['FishingRod','FishingFloat','Fish_Silver','Fish_Carp','Fish_Blue','Fish_Ghost'],'sourceLicense':'Original locally authored model, project use; existing third party assets not copied','stage':'integrated-under-review'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('ACTION_PROPS_REPORT',json.dumps(report),flush=True)
