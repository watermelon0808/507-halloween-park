"""New editable World 1.0 VFX templates. Never touches a legacy production pack.

All inputs below use game Y-up metres; export preserves local +Z casting axes.
Only simple neutral materials are used on shader carriers. Rack PBR uses the
already-credited local CC0 wood maps; source maps are packed, not regenerated.
"""
import bpy, math, json, hashlib, sys
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/vfx';OUT.mkdir(parents=True,exist_ok=True)
TARGET=ROOT/'assets/world-v1/vfx.glb';TARGET.parent.mkdir(parents=True,exist_ok=True)
SOURCE=OUT/'editable.blend'
if SOURCE.exists():
    report=OUT/'report.json'
    unchanged=report.exists() and json.loads(report.read_text(encoding='utf-8')).get('sourceSha256')==hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    if '--replace-own-draft'not in sys.argv or not unchanged:raise RuntimeError('Preserve existing authored VFX source; version it before rebuilding')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene;scene.unit_settings.system='METRIC'
assets=bpy.data.collections.new('WORLD_V1_VFX_TEMPLATES');scene.collection.children.link(assets)
objects=[]
def xyz(p):return(p[0],-p[2],p[1])
def mat(name,color,metal=0,rough=.6):
    m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree.nodes.get('Principled BSDF')
    n.inputs['Base Color'].default_value=(*color,1);n.inputs['Metallic'].default_value=metal;n.inputs['Roughness'].default_value=rough
    return m
iron=mat('V1_VFX_dark_forged_iron',(.055,.065,.065),.83,.38)
bronze=mat('V1_VFX_aged_bronze',(.3,.18,.06),.78,.42)
wood=mat('V1_VFX_CC0_wood_planks',(.18,.11,.06),0,.8)
wood['source_credit']='Poly Haven / wood_planks / Amal Kumar / CC0; existing verified 2K maps'
bs=wood.node_tree.nodes.get('Principled BSDF')
for role,socket in [('color','Base Color'),('roughness','Roughness'),('normal','Normal')]:
    path=ROOT/'assets/production/entrance-lake-v2/textures'/('wood-'+role+'.jpg')
    if not path.exists():raise RuntimeError('Required credited map missing: '+str(path))
    im=bpy.data.images.load(str(path),check_existing=False);im.name='V1_wood_'+role+'_512';im.colorspace_settings.name='sRGB'if role=='color'else'Non-Color';_loaded=im.pixels[0];im.scale(512,512);im.pack()
    print('PACKED_MAP',role,list(im.size),flush=True)
    tex=wood.node_tree.nodes.new('ShaderNodeTexImage');tex.image=im
    if role=='normal':
        normal=wood.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.4
        wood.node_tree.links.new(tex.outputs['Color'],normal.inputs['Color']);wood.node_tree.links.new(normal.outputs['Normal'],bs.inputs['Normal'])
    else:wood.node_tree.links.new(tex.outputs['Color'],bs.inputs[socket])
neutral=mat('V1_VFX_shader_replacement_surface',(.13,.32,.4),.1,.5)
def mesh(name,vertices,faces,material,uvs=None):
    data=bpy.data.meshes.new(name);data.from_pydata([xyz(p)for p in vertices],[],faces);data.update()
    uv=data.uv_layers.new(name='VFX_LOCAL_METRES')
    for face in data.polygons:
        face.use_smooth=material==neutral
        for li in face.loop_indices:
            if uvs:uv.data[li].uv=uvs[data.loops[li].vertex_index]
            else:
                q=data.vertices[data.loops[li].vertex_index].co;axis=max(range(3),key=lambda i:abs(face.normal[i]));axes=(1,2)if axis==0 else(0,2)if axis==1 else(0,1)
                uv.data[li].uv=(q[axes[0]],q[axes[1]])
    o=bpy.data.objects.new(name,data);assets.objects.link(o);data.materials.append(material)
    o['authoring']='Original Blender mesh; World 1.0';o['visual_approval']='pending';objects.append(o);return o
def box(name,p,size,material,parent=None):
    x,y,z=p;w,h,d=[n/2 for n in size]
    o=mesh(name,[(x+a*w,y+b*h,z+c*d)for a,b,c in[(-1,-1,-1),(1,-1,-1),(1,-1,1),(-1,-1,1),(-1,1,-1),(1,1,-1),(1,1,1),(-1,1,1)]],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],material)
    be=o.modifiers.new('Worked edge bevel','BEVEL');be.width=.025;be.segments=2
    if parent:o.parent=parent
    return o
def ring(name,major,minor,material):
    v=[];f=[];uv=[]
    for i in range(64):
        a=i/64*math.tau
        for j in range(8):
            b=j/8*math.tau;r=major+minor*math.cos(b);v.append((r*math.cos(a),r*math.sin(a),minor*math.sin(b)));uv.append((i/64,j/8))
    for i in range(64):
        for j in range(8):a=i*8+j;b=i*8+(j+1)%8;c=((i+1)%64)*8+(j+1)%8;d=((i+1)%64)*8+j;f.append((a,b,c,d))
    return mesh(name,v,f,material,uv)
def carrier(name,water=False):
    v=[];f=[];uv=[];rows=24;n=24
    for i in range(rows+1):
        t=i/rows;radius=(.58+.42*t)if water else(.035+.965*t**.8)
        for j in range(n+1):
            a=j/n*math.tau;r=radius*(1+.025*math.sin(a*3+t*8)*math.sin(t*math.pi))
            v.append((r*math.cos(a),r*math.sin(a),t));uv.append((j/n,1-t))
    for i in range(rows):
        for j in range(n):a=i*(n+1)+j;f.append((a,a+1,a+n+2,a+n+1))
    o=mesh(name,v,f,neutral,uv);o['carrier_axis']='+Z';o['open_ends']=True;o['carrier_uv']='x circumference; y depth after glTF conversion';return o
carrier('VFX_FIRE_VOLUME');carrier('VFX_WATER_VOLUME',True)
v=[];f=[]
for z,r in[(0,1),(1,1)]:
    for j in range(8):a=j/8*math.tau;v.append((r*math.cos(a),r*math.sin(a),z))
for j in range(8):f.append((j,(j+1)%8,(j+1)%8+8,j+8))
mesh('VFX_BOLT_SEGMENT',v,f,neutral)
mesh('VFX_ICE_SHARD',[(0,0,-.6),(.6,0,0),(0,.42,.05),(-.48,0,-.05),(0,-.45,.02),(0,0,1.4)],[(0,2,1),(0,3,2),(0,4,3),(0,1,4),(5,1,2),(5,2,3),(5,3,4),(5,4,1)],neutral)
rune=ring('VFX_RUNE_RING',1,.018,bronze)
# Individually cut chevrons are part of the editable ring, not an effect sprite.
v=[tuple((p.co.x,p.co.z,-p.co.y))for p in rune.data.vertices];f=[tuple(p.vertices)for p in rune.data.polygons]
for j in range(12):
    a=j/12*math.tau;start=len(v)
    for r,angle in[(.81,a-.055),(.93,a),(.81,a+.055),(.85,a)]:v.append((r*math.cos(angle),r*math.sin(angle),.015))
    f.extend([(start,start+1,start+3),(start+1,start+2,start+3)])
old=rune.data;bpy.data.objects.remove(rune,do_unlink=True);objects.remove(rune)
mesh('VFX_RUNE_RING',v,f,bronze)
rack=bpy.data.objects.new('VFX_LAUNCH_RACK',None);assets.objects.link(rack)
rack['purpose']='Five real open mortar tubes, bolted frame, handles and wired ignition box; static show prop'
for side in[-1,1]:
    box('Rack oak cross bearer',(side*.78,.16,0),(.22,.3,1.7),wood,rack)
    box('Rack iron end plate',(0,.32,side*.68),(2.1,.16,.12),iron,rack)
for i in range(5):
    cx=(i-2)*.38;verts=[];faces=[];n=24
    for y,r in[(.35,.16),(1.25,.16),(1.25,.125),(.4,.125)]:
        for j in range(n):a=j/n*math.tau;verts.append((cx+r*math.cos(a),y,r*math.sin(a)))
    for row in range(3):
        for j in range(n):a=row*n+j;b=row*n+(j+1)%n;faces.append((a,b,b+n,a+n))
    o=mesh('Mortar %02d true bore and thick lip'%i,verts,faces,iron);o.parent=rack
    box('Mortar individual brass label',(cx,.6,.166),(.2,.12,.025),bronze,rack)
    for side in[-1,1]:
        box('Tube saddle bolt',(cx+side*.13,.37,.13),(.065,.07,.065),bronze,rack)
box('Ignition control housing',(1.3,.38,0),(.45,.45,.6),iron,rack)
for i in range(5):box('Ignition guarded switch',(1.28,.63,-.2+i*.1),(.15,.06,.035),bronze,rack)
for side in[-1,1]:box('Rack carrying handle',(side*1.05,.25,0),(.09,.12,.7),bronze,rack)
for im in bpy.data.images:
    if im.source=='FILE':im.pack()
manifest={'schemaVersion':1,'stage':'authored-v1-awaiting-visual-review','userApproved':False,'gameIntegrated':False,'coordinateSystem':'GLB local/game Y-up; cast +Z; rune XY; rack ground Y0','templates':['VFX_FIRE_VOLUME','VFX_WATER_VOLUME','VFX_BOLT_SEGMENT','VFX_ICE_SHARD','VFX_RUNE_RING','VFX_LAUNCH_RACK'],'credits':'Original local Blender geometry; rack wood maps Poly Haven wood_planks, Amal Kumar, CC0. Author/license records retained in entrance-lake-v2/textures/README.md. Engine particles/lightning/firework trajectories are runtime systems.'}
scene['vfx_manifest']=json.dumps(manifest)
# Preserve the editable 32-part rack, export three per-material batches.
rack.name='SOURCE_LAUNCH_RACK'
export_rack=bpy.data.objects.new('VFX_LAUNCH_RACK',None);assets.objects.link(export_rack)
export_parts=[]
for material in[iron,bronze,wood]:
    copies=[]
    for original in list(rack.children):
        if original.data.materials[0]!=material:continue
        copy=original.copy();copy.data=original.data.copy();copy.parent=None;assets.objects.link(copy)
        bpy.context.view_layer.objects.active=copy
        for mod in list(copy.modifiers):bpy.ops.object.modifier_apply(modifier=mod.name)
        copies.append(copy)
    bpy.ops.object.select_all(action='DESELECT')
    for o in copies:o.select_set(True)
    bpy.context.view_layer.objects.active=copies[0];bpy.ops.object.join();part=copies[0];part.name='VFX_RACK_'+material.name;part.parent=export_rack;export_parts.append(part)
bpy.ops.object.select_all(action='DESELECT')
for name in manifest['templates'][:-1]:bpy.data.objects[name].select_set(True)
export_rack.select_set(True)
for o in export_parts:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(TARGET),export_format='GLB',use_selection=True,export_extras=True,export_apply=True,export_yup=True,export_cameras=False,export_lights=False)
# Preview arrangement uses linked duplicates, while canonical exported templates
# stay at the documented origin and axis. No extra preview objects in the GLB.
preview=bpy.data.collections.new('PREVIEW_ONLY');scene.collection.children.link(preview)
for o in objects:o.hide_render=True
for name,offset in[('VFX_FIRE_VOLUME',(-3,1,0)),('VFX_WATER_VOLUME',(-1,1,0)),('VFX_RUNE_RING',(1.4,1,0)),('VFX_ICE_SHARD',(3,1,0))]:
    src=bpy.data.objects.get(name);du=src.copy();du.data=src.data;du.hide_render=False;du.location=xyz(offset);preview.objects.link(du)
for o in rack.children:o.hide_render=False
for o in export_parts:o.hide_render=True
data=bpy.data.cameras.new('VFX_REVIEW');cam=bpy.data.objects.new('VFX_REVIEW',data);preview.objects.link(cam);cam.location=xyz((5,5,8));cam.rotation_euler=(Vector(xyz((0,.7,0)))-cam.location).to_track_quat('-Z','Y').to_euler();data.type='ORTHO';data.ortho_scale=9;scene.camera=cam
scene.world=bpy.data.worlds.new('VFX neutral studio');scene.world.color=(.15,.15,.15)
lamp=bpy.data.objects.new('VFX preview softbox',bpy.data.lights.new('VFX softbox','AREA'));preview.objects.link(lamp);lamp.location=xyz((1,6,4));lamp.data.energy=900;lamp.data.shape='DISK';lamp.data.size=6
scene.render.engine='BLENDER_EEVEE';scene.render.resolution_x=1280;scene.render.resolution_y=800;scene.render.resolution_percentage=100
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))
manifest.update({'source':SOURCE.relative_to(ROOT).as_posix(),'runtime':TARGET.relative_to(ROOT).as_posix(),'glbBytes':TARGET.stat().st_size,'glbSha256':hashlib.sha256(TARGET.read_bytes()).hexdigest(),'sourceSha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'meshObjects':len(objects),'uvMeshes':sum(bool(o.data.uv_layers)for o in objects),'blenderVersion':bpy.app.version_string})
(OUT/'report.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
print('WORLD_V1_VFX_READY',json.dumps(manifest),flush=True)
