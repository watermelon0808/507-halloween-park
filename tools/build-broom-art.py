"""Original Blender broom with editable curves and a three-material runtime copy."""
import bpy, json, math, struct, sys
from pathlib import Path
from mathutils import Vector
import numpy as np

BASE=Path(__file__).resolve().parents[1];OUT=BASE/'assets/production/broom-v1';OUT.mkdir(parents=True,exist_ok=True)
if (OUT/'broom-v1.blend').exists() and '--rebuild-generated' not in sys.argv:raise RuntimeError('Preserve source; use explicit generated rebuild flag.')
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False);bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene;scene.unit_settings.system='METRIC'
source=bpy.data.collections.new('SOURCE_BROOM_EDITABLE');runtime=bpy.data.collections.new('ASSET_BROOM');scene.collection.children.link(source);scene.collection.children.link(runtime)
parts=[]
def C(p):return Vector((p[0],-p[2],p[1]))
def link(obj,col):
    for old in list(obj.users_collection):old.objects.unlink(obj)
    col.objects.link(obj)
def finish(obj,name,mat):
    obj.name=name;link(obj,source);obj.data.materials.append(mat);parts.append(obj)
    if obj.type=='MESH':
        for face in obj.data.polygons:face.use_smooth=True
    return obj

size=768;yy,xx=np.mgrid[0:size,0:size];tile=np.minimum(xx*3//size,2);u=(xx*3/size)%1;v=yy/size
base=np.ones((size,size,4),np.float32);orm=np.ones_like(base);height=np.zeros((size,size),np.float32)
noise=np.random.default_rng(50713).normal(0,1,(size,size));grain=np.sin(v*175+np.sin(u*11)*2)*.035+noise*.014
for index,(rgb,rough,metal) in enumerate([((.18,.085,.035),.63,0),((.31,.24,.11),.4,.75),((.53,.38,.15),.89,0)]):
    mask=tile==index;variation=1+grain*(1 if index!=1 else .4)+np.sin(u*25+v*8)*.028
    for c in range(3):base[:,:,c][mask]=np.clip(rgb[c]*variation[mask],0,1)
    orm[:,:,0][mask]=1;orm[:,:,1][mask]=np.clip(rough+grain[mask]*.3,.2,1);orm[:,:,2][mask]=metal
    height[mask]=(grain*.09 if index==0 else noise*.001 if index==1 else np.sin(v*230+u*4)*.003)[mask]
dy,dx=np.gradient(height);normal=np.ones_like(base);vectors=np.stack([-dx*12,-dy*12,np.ones_like(height)],-1);vectors/=np.linalg.norm(vectors,axis=-1,keepdims=True);normal[:,:,:3]=vectors*.5+.5
def image(name,array,space):
    im=bpy.data.images.new(name,width=size,height=size,alpha=True);im.colorspace_settings.name=space;im.pixels.foreach_set(array.ravel());im.filepath_raw=str(OUT/(name+'.png'));im.file_format='PNG';im.save();im.pack();return im
images=[image('broom_basecolor',base,'sRGB'),image('broom_orm',orm,'Non-Color'),image('broom_normal',normal,'Non-Color')]
mats=[]
for name in ['Weathered_Walnut','Aged_Bronze_Bindings','Dry_Bristle_Bundle']:
    mat=bpy.data.materials.new(name);mat.use_nodes=True;n=mat.node_tree.nodes;l=mat.node_tree.links;p=n.get('Principled BSDF')
    textures=[]
    for im in images:tex=n.new('ShaderNodeTexImage');tex.image=im;textures.append(tex)
    l.new(textures[0].outputs['Color'],p.inputs['Base Color']);sep=n.new('ShaderNodeSeparateColor');l.new(textures[1].outputs['Color'],sep.inputs['Color']);l.new(sep.outputs['Green'],p.inputs['Roughness']);l.new(sep.outputs['Blue'],p.inputs['Metallic'])
    norm=n.new('ShaderNodeNormalMap');norm.inputs['Strength'].default_value=.35;l.new(textures[2].outputs['Color'],norm.inputs['Color']);l.new(norm.outputs['Normal'],p.inputs['Normal']);mats.append(mat)
def curve(name,coords,radius,mat,res=5):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.resolution_u=res;data.bevel_depth=radius;data.bevel_resolution=1;data.resolution_u=res
    s=data.splines.new('BEZIER');s.bezier_points.add(len(coords)-1)
    for i,(point,co) in enumerate(zip(s.bezier_points,coords)):
        point.co=C(co);point.handle_left_type=point.handle_right_type='AUTO';point.radius=1-i/(len(coords)-1)*.3
    obj=bpy.data.objects.new(name,data);source.objects.link(obj);obj.data.materials.append(mat);parts.append(obj);return obj
curve('Bent_walnut_shaft',[(0,0,1.02),(0,0,.65),(0,0,-.15),(0,.025,-.72),(.015,.10,-1.22),(.025,.17,-1.54)],.022,mats[0],8)
for z in [.84,.91,1.00]:
    bpy.ops.mesh.primitive_torus_add(major_radius=.06,minor_radius=.008,major_segments=28,minor_segments=6,location=C((0,0,z)),rotation=(math.pi/2,0,0));finish(bpy.context.object,'Bronze_ferrule',mats[1])
# The binding is a real helix rather than a painted band or a thick solid log.
helix=[(math.cos(i/95*math.tau*6)*.061,math.sin(i/95*math.tau*6)*.061,.84+i/95*.18) for i in range(96)]
curve('Braided_binding_rope',helix,.0035,mats[1],2)
bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,location=C((0,-.025,1.25)));obj=bpy.context.object;obj.scale=(.14,.38,.09);finish(obj,'Dense_bristle_core',mats[2])
for i in range(48):
    a=i/48*math.tau;spread=.15+(i%5)*.012;end=1.58+(i%7)*.027
    coords=[(math.cos(a)*.04,math.sin(a)*.028,.89),(math.cos(a)*.09,math.sin(a)*.052-.015,1.13),(math.cos(a)*spread,math.sin(a)*spread*.64-.04,1.43),(math.cos(a)*(spread+.02),math.sin(a)*spread*.64-.065,end)]
    curve('Individual_bristle_'+str(i),coords,.007 if i%3 else .009,mats[2],4)
# Grip etchings are subtle metal wire sized to a human hand.
for i in range(4):
    z=-.59+i*.027
    bpy.ops.mesh.primitive_torus_add(major_radius=.0228,minor_radius=.0018,major_segments=20,minor_segments=5,location=C((0,.015,z)),rotation=(math.pi/2,0,0));finish(bpy.context.object,'Grip_etching',mats[1])

root=bpy.data.objects.new('BROOM_MODEL',None);runtime.objects.link(root)
names=['broom-wooden-shaft','broom-bindings','broom-bristle-tail']
for index,mat in enumerate(mats):
    copies=[]
    for original in parts:
        if original.data.materials[0]!=mat:continue
        obj=original.copy();obj.data=original.data.copy();runtime.objects.link(obj);copies.append(obj)
        bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
        if obj.type=='CURVE':bpy.ops.object.convert(target='MESH')
        if not obj.data.uv_layers:obj.data.uv_layers.new(name='UVMap')
        for uv in obj.data.uv_layers.active.data:uv.uv.x=(index+.04+uv.uv.x*.92)/3
    bpy.ops.object.select_all(action='DESELECT')
    for obj in copies:obj.select_set(True)
    bpy.context.view_layer.objects.active=copies[0];bpy.ops.object.join();obj=copies[0];obj.name=names[index];obj.parent=root
source.hide_render=True;bpy.context.view_layer.layer_collection.children[source.name].exclude=True
bpy.ops.object.select_all(action='DESELECT')
for obj in runtime.objects:obj.select_set(True)
path=BASE/'assets/park/broom-v1.glb';bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_cameras=False,export_lights=False,export_materials='EXPORT',export_yup=True)
studio=bpy.data.collections.new('PREVIEW_ONLY');scene.collection.children.link(studio)
def aim(obj,p):obj.rotation_euler=(Vector(p)-obj.location).to_track_quat('-Z','Y').to_euler()
cam_data=bpy.data.cameras.new('PREVIEW_camera');cam=bpy.data.objects.new('PREVIEW_camera',cam_data);studio.objects.link(cam);cam.location=(2.5,-3.8,2.6);aim(cam,(0,-.1,0));cam_data.type='ORTHO';cam_data.ortho_scale=3.9;scene.camera=cam
lights=[]
for name,loc,power,color in [('key',(1,-2,4),850,(1,.85,.62)),('rim',(-2,2,2),900,(.55,.72,1))]:
    data=bpy.data.lights.new('PREVIEW_'+name,'AREA');data.energy=power;data.size=3;data.color=color;obj=bpy.data.objects.new(data.name,data);studio.objects.link(obj);obj.location=loc;aim(obj,(0,0,0));lights.append((data,power))
scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get('Background');scene.render.engine='CYCLES';scene.cycles.samples=40;scene.cycles.use_denoising=True;scene.render.resolution_x=1400;scene.render.resolution_y=900;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
for night in [False,True]:
    bg.inputs['Color'].default_value=(.015,.023,.045,1) if night else (.22,.24,.27,1);bg.inputs['Strength'].default_value=.25 if night else .6
    for data,power in lights:data.energy=power*(.24 if night else 1)
    scene.render.filepath=str(OUT/('preview-night.png' if night else 'preview-day.png'));bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'broom-v1.blend'))
raw=path.read_bytes();length=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+length]);report={'source':'assets/production/broom-v1/broom-v1.blend','runtime':'assets/park/broom-v1.glb','editableParts':len(parts),'meshes':len(g.get('meshes',[])),'materials':len(g.get('materials',[])),'triangles':sum(g['accessors'][p['indices']]['count']//3 for m in g.get('meshes',[]) for p in m['primitives']),'bytes':len(raw),'allUV':all('TEXCOORD_0'in p['attributes'] for m in g.get('meshes',[]) for p in m['primitives']),'images':len(g.get('images',[]))}
(OUT/'report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8');print('BROOM_ART_REPORT',json.dumps(report),flush=True)
