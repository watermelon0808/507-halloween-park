"""Assemble the editable entrance-to-lake look-development scene in Blender.

This file creates authored terrain, roads, waterfront and two lighting scenes.
Production architecture, rides and planting are linked from their reviewed packs.
It does not alter the playable game's assets or source code.
"""
import argparse
import bpy
import json
import math
import random
import sys
from pathlib import Path
from mathutils import Vector
import numpy as np

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'assets' / 'production' / 'entrance-lake-v1'
OUT.mkdir(parents=True, exist_ok=True)
parser = argparse.ArgumentParser()
parser.add_argument('--samples', type=int, default=48)
parser.add_argument('--width', type=int, default=1920)
parser.add_argument('--assemble-only', action='store_true')
parser.add_argument('--views', default='overview,entrance,lakeshore')
args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
random.seed(5071112)
gpu=False
try:
    preferences=bpy.context.preferences.addons['cycles'].preferences
    preferences.compute_device_type='OPTIX';preferences.get_devices()
    gpu=any(device.type=='OPTIX' for device in preferences.devices)
    for device in preferences.devices:device.use=device.type=='OPTIX'
except Exception as error:print('GPU_SETUP_FALLBACK',str(error),flush=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.name = 'DAY_Overall'
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
assets = bpy.data.collections.new('ENTRANCE_LAKE_AUTHORED_ASSETS')
scene.collection.children.link(assets)
ground_collection = bpy.data.collections.new('ASSET_WATERFRONT_TERRAIN')
assets.children.link(ground_collection)
created = []

def park(x,y,z): return Vector((x,-z,y))

def put(obj, name, material=None, smooth=False):
    obj.name=name
    for c in list(obj.users_collection): c.objects.unlink(obj)
    ground_collection.objects.link(obj)
    if material: obj.data.materials.append(material)
    if smooth and obj.type=='MESH':
        for p in obj.data.polygons: p.use_smooth=True
    created.append(obj)
    return obj

def bevel(obj,width=.04):
    m=obj.modifiers.new('Soft manufactured edges','BEVEL');m.width=width;m.segments=2

def uv_world(obj,scale=.35):
    mesh=obj.data
    if not mesh.uv_layers: mesh.uv_layers.new(name='UVMap')
    uv=mesh.uv_layers.active.data
    for poly in mesh.polygons:
        normal=poly.normal
        axis=max(range(3),key=lambda a:abs(normal[a]))
        pair=(1,2) if axis==0 else (0,2) if axis==1 else (0,1)
        for li in poly.loop_indices:
            v=obj.matrix_world @ mesh.vertices[mesh.loops[li].vertex_index].co
            uv[li].uv=(v[pair[0]]*scale,v[pair[1]]*scale)

def block(name,p,size,mat,edge=.04,angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=park(*p))
    o=put(bpy.context.object,name,mat);o.scale=(size[0],size[2],size[1]);o.rotation_euler.z=-angle
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if edge: bevel(o,edge)
    o.update_tag();bpy.context.view_layer.update();uv_world(o)
    return o

def mesh(name,vertices,faces,mat,smooth=False):
    data=bpy.data.meshes.new(name);data.from_pydata([park(*p) for p in vertices],[],faces);data.update()
    obj=bpy.data.objects.new(name,data);ground_collection.objects.link(obj);data.materials.append(mat)
    if smooth:
        for poly in data.polygons:poly.use_smooth=True
    created.append(obj);uv_world(obj)
    return obj

def tube(name,points,radius,mat,resolution=6):
    curve=bpy.data.curves.new(name,'CURVE');curve.dimensions='3D';curve.resolution_u=2;curve.bevel_depth=radius;curve.bevel_resolution=1
    spline=curve.splines.new('POLY');spline.points.add(len(points)-1)
    for v,p in zip(spline.points,points):v.co=(*park(*p),1)
    o=bpy.data.objects.new(name,curve);ground_collection.objects.link(o);curve.materials.append(mat);created.append(o)
    return o

def pbr(name,color,rough=.8,metal=0):
    mat=bpy.data.materials.new(name);mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    mat.diffuse_color=(*color,1);mat.use_backface_culling=True
    return mat

def surface_maps(name,color,kind):
    size=512;yy,xx=np.mgrid[0:size,0:size];u=xx/size;v=yy/size
    rng=np.random.default_rng(507+len(name));noise=rng.normal(0,1,(size,size))
    grain=np.sin(u*math.tau*17+np.sin(v*math.tau*5))*np.cos(v*math.tau*11)
    if kind=='wood':
        seams=np.minimum((u*6)%1,1-(u*6)%1);height=np.clip(seams*28,0,1)*.3+np.sin(u*820+np.sin(v*25))*.014+noise*.008
        shade=.7+height*.65;roughness=.78+noise*.015
    elif kind=='stone':
        height=grain*.06+noise*.025;shade=.94+grain*.09+noise*.035;roughness=.86+grain*.025
    else:
        height=grain*.02+noise*.014;shade=.85+grain*.13+noise*.06;roughness=.95+grain*.015
    arrays=[];base=np.ones((size,size,4),np.float32);base[:,:,:3]=np.array(color)[None,None,:]*shade[:,:,None];arrays.append(('color',base,'sRGB'))
    rough=np.ones_like(base);rough[:,:,:3]=np.clip(roughness,0,1)[:,:,None];arrays.append(('roughness',rough,'Non-Color'))
    dy,dx=np.gradient(height);normal=np.stack([-dx*8,-dy*8,np.ones_like(height)],axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
    norm=np.ones_like(base);norm[:,:,:3]=normal*.5+.5;arrays.append(('normal',norm,'Non-Color'))
    mat=pbr(name,color);nodes=mat.node_tree.nodes;links=mat.node_tree.links;bs=nodes.get('Principled BSDF')
    for suffix,array,space in arrays:
        image=bpy.data.images.new(name+'_'+suffix,width=size,height=size,alpha=True);image.colorspace_settings.name=space;image.pixels.foreach_set(np.clip(array,0,1).ravel());image.filepath_raw=str(OUT/(name+'_'+suffix+'.png'));image.file_format='PNG';image.save();image.pack();image.filepath='//'+name+'_'+suffix+'.png'
        tex=nodes.new('ShaderNodeTexImage');tex.image=image
        if suffix=='normal':
            node=nodes.new('ShaderNodeNormalMap');node.inputs['Strength'].default_value=.45;links.new(tex.outputs['Color'],node.inputs['Color']);links.new(node.outputs['Normal'],bs.inputs['Normal'])
        else: links.new(tex.outputs['Color'],bs.inputs['Base Color' if suffix=='color' else 'Roughness'])
    return mat

stone=surface_maps('Waterfront_Old_Limestone',(.33,.34,.31),'stone')
wood=surface_maps('Waterfront_Worn_Oak',(.18,.105,.057),'wood')
soil=surface_maps('Terrain_Leaf_Loam',(.105,.125,.082),'soil')
iron=pbr('Waterfront_Blackened_Iron',(.028,.038,.039),.55,.8)
brass=pbr('Waterfront_Dark_Brass',(.29,.19,.077),.53,.72)
paving=pbr('Promenade_CC0_Cobblestone',(.7,.7,.7),.85)
nodes=paving.node_tree.nodes;links=paving.node_tree.links;bs=nodes.get('Principled BSDF')
for file,socket,space in [('paving-color.jpg','Base Color','sRGB'),('paving-roughness.jpg','Roughness','Non-Color'),('paving-normal.jpg','Normal','Non-Color')]:
    image=bpy.data.images.load(str(BASE/'assets'/'park'/'textures'/file),check_existing=True);image.colorspace_settings.name=space;image.pack()
    tex=nodes.new('ShaderNodeTexImage');tex.image=image
    if socket=='Normal':
        normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.55;links.new(tex.outputs['Color'],normal.inputs['Color']);links.new(normal.outputs['Normal'],bs.inputs[socket])
    else: links.new(tex.outputs['Color'],bs.inputs[socket])

# Annular authored terrain gives the actual lake a hole, not a blue disc on grass.
vertices=[];faces=[];segments=160
radial=[((i/22)**1.25) for i in range(23)]+[1.6,2.7,4.5,8,16]
rings=len(radial)-1
for ring,ratio in enumerate(radial):
    for j in range(segments):
        a=j/segments*math.tau;x=math.cos(a)*(13.1+78*ratio);z=7+math.sin(a)*(16.1+98*ratio)
        edge=max(0,min(1,(math.hypot(x*.8,(z-7)*.65)-48)/30))
        distant_fade=max(0,1-max(0,math.hypot(x,z-7)-105)/110)
        h=-.07+edge*distant_fade*(1.8+1.5*math.sin(a*5)+.6*math.cos(a*13))
        if -2<z<20:h-=.65*math.exp(-((x+19)/1.3)**4)
        vertices.append((x,h,z))
for ring in range(rings):
    for j in range(segments):
        a=ring*segments+j;b=ring*segments+(j+1)%segments;c=b+segments;d=a+segments;faces.append((a,b,c,d))
terrain=mesh('Sculpted_lake_terrain',vertices,faces,soil,True)
uv_world(terrain,.42)

def ellipse_band(name,inner,outer,mat,height=.06):
    points=[];faces=[]
    for j in range(161):
        a=j/160*math.tau
        for rx,rz in [inner,outer]:points.append((math.cos(a)*rx,height,7+math.sin(a)*rz))
    for j in range(160):faces.append((j*2,j*2+2,j*2+3,j*2+1))
    o=mesh(name,points,faces,mat);uv_world(o,1/2.4)
    return o

ellipse_band('Continuous_lakeside_promenade',(13.55,16.55),(18.3,21.3),paving)
block('Central_entry_promenade',(0,.015,57),(10,.13,67),paving,.02)
block('Gate_arrival_forecourt',(0,.018,76),(18,.13,20),paving,.045)
for x in [-23,23]:block('Branch_to_ride_plazas',(x,.02,26),(37,.13,7),paving,.025)
for x in [-18,18]:block('North_shore_castle_approach',(x,.02,-23),(5,.13,25),paving,.025)
block('Castle_forecourt',(0,.025,-31),(30,.13,12),paving,.025)
for o in created:
    if o.type=='MESH' and o.data.materials and o.data.materials[0]==paving:uv_world(o,1/2.4)

# Individual curbs and masonry coping have visible joints and softened edges.
for side in [-1,1]:
    for j in range(42):block('Cut_promenade_curb',(side*5.18,.14,24.6+j*1.53),(.30,.30,1.48),stone,.035)
for j in range(112):
    a=(j+.5)/112*math.tau;x=math.cos(a)*13.43;z=7+math.sin(a)*16.43
    # Broad landings keep both piers physically connected to the promenade.
    if z>17 and abs(x)>5:continue
    tangent=math.atan2(16.43*math.cos(a),-13.43*math.sin(a))
    segment_length=math.hypot(13.43*math.sin(a),16.43*math.cos(a))*math.tau/112
    block('Segmented_shore_foundation',(x,.12,z),(segment_length-.028,.44,.60),stone,.035,tangent)
    block('Bevelled_shore_cap',(x,.41,z),(segment_length-.018,.15,.68),stone,.035,tangent)

# Two offset piers preserve an open lake view from the middle of the promenade.
for side in [-1,1]:
    cx=side*9.0;cz=17.1
    for j in range(30):block('Pier_oak_plank',(cx,.30,cz+j*.28),(3.15,.17,.265),wood,.022)
    for dx in [-1.3,1.3]:
        for dz in [-.15,3.9,8.0]:
            block('Pier_mooring_post',(cx+dx,.38,cz+dz),(.24,1.65,.24),wood,.035)
            block('Mooring_iron_cap',(cx+dx,1.22,cz+dz),(.29,.12,.29),iron,.025)
    for dx in [-1.4,1.4]:
        tube('Pier_rope_handrail',[(cx+dx,.92,cz),(cx+dx,.74,cz+1.9),(cx+dx,.92,cz+3.9),(cx+dx,.74,cz+5.9),(cx+dx,.92,cz+8.0)],.042,brass)

# A small humped footbridge spans a west-bank inlet; planks follow its profile.
for j in range(23):
    x=-22+j*.255;rise=.35+.60*math.sin(j/22*math.pi)
    block('Arched_bridge_plank',(x,rise,9.5),(.245,.16,2.55),wood,.02)
for side in [-1,1]:
    points=[]
    for j in range(23):
        x=-22+j*.255;rise=.35+.60*math.sin(j/22*math.pi)
        points.append((x,rise+1.1,9.5+side*1.23))
        if j%3==0:block('Bridge_baluster',(x,rise+.53,9.5+side*1.23),(.065,1.10,.065),iron,.012)
    tube('Bridge_curved_hand_rail',points,.065,brass)

# Physically shaded preview water. Runtime water equivalence is checked later.
water=pbr('Lake_water_preview',(.018,.075,.085),.14)
bs=water.node_tree.nodes.get('Principled BSDF');bs.inputs['IOR'].default_value=1.333;bs.inputs['Transmission Weight'].default_value=.38
tex=water.node_tree.nodes.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=1.4;tex.inputs['Detail'].default_value=3;tex.inputs['Roughness'].default_value=.65
bump=water.node_tree.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.15;bump.inputs['Distance'].default_value=.055
water.node_tree.links.new(tex.outputs['Fac'],bump.inputs['Height']);water.node_tree.links.new(bump.outputs['Normal'],bs.inputs['Normal'])
vertices=[(0,-.08,7)]+[(13.12*math.cos(j/160*math.tau),-.08,7+16.12*math.sin(j/160*math.tau)) for j in range(160)]
mesh('Lake_water_mesh',vertices,[(0,(j+1)%160+1,j+1) for j in range(160)],water,True)
bottom=pbr('Lake_bottom',(.045,.065,.043),.96)
verts=[(0,-9.0,7)]+[(13.05*math.cos(j/128*math.tau),-.65,7+16.05*math.sin(j/128*math.tau)) for j in range(128)]
mesh('Shaped_lake_basin',verts,[(0,(j+1)%128+1,j+1) for j in range(128)],bottom,True)
mesh('West_inlet_water',[(-20.1,-.06,-1),(-17.9,-.06,-1),(-17.9,-.06,18),(-20.1,-.06,18)],[(0,3,2,1)],water)
for side in [-1,1]:
    for j in range(19):
        if 8<j<12:continue
        block('Inlet_bank_masonry',(-19+side*1.2,.04,j-.5),(.32,.32,.95),stone,.035)
for radius in [1.78,2.28]:
    tube('Seven_gate_compass_inlay',[(math.cos(j/128*math.tau)*radius,.092,76+math.sin(j/128*math.tau)*radius) for j in range(129)],.023,brass)
for j in range(7):
    a=j/7*math.tau
    mesh('Seven_domain_compass_ray',[(math.cos(a)*.55,.094,76+math.sin(a)*.55),(math.cos(a+.11)*1.62,.094,76+math.sin(a+.11)*1.62),(math.cos(a)*2.09,.094,76+math.sin(a)*2.09),(math.cos(a-.11)*1.62,.094,76+math.sin(a-.11)*1.62)],[(0,3,2,1)],brass)

packs=[('architecture-v1','architecture-v1.blend','ASSET_ARCHITECTURE'),('rides-v1','rides-v1.blend','ASSET_RIDES'),('landscape-v1','landscape-v1.blend','ASSET_LANDSCAPE')]
loaded=[];missing=[]
for directory,file,collection in packs:
    path=BASE/'assets'/'production'/directory/file
    if not path.exists():missing.append(str(path.relative_to(BASE)));continue
    with bpy.data.libraries.load(str(path),link=False) as (source,target):
        if collection not in source.collections:raise RuntimeError(f'Missing {collection} in {path.name}')
        target.collections=[collection]
    c=target.collections[0];assets.children.link(c);loaded.append(str(path.relative_to(BASE)))
    if collection=='ASSET_LANDSCAPE':
        for obj in c.all_objects:
            if obj.name.startswith(('bare_oak_','copper_beech_','silver_birch_','drooping_cedar_')) and abs(obj.location.x)<11 and -obj.location.y>60:
                obj.location.x=math.copysign(16.5,obj.location.x)
if missing and not args.assemble_only:raise RuntimeError('Production packs are missing: '+', '.join(missing))

# Reviewed lamp model instances are appended from Blender, not rebuilt as boxes.
lamp_path=BASE/'assets'/'production'/'lantern-v1'/'lantern-v1.blend'
with bpy.data.libraries.load(str(lamp_path),link=False) as (source,target):target.collections=['LANTERN_V1_EDITABLE']
lamp_source=target.collections[0]
lamp_points=[(side*6.7,z) for side in [-1,1] for z in [35,46,61,75]]+[(math.cos(a)*18.8,7+math.sin(a)*21.8) for a in [.2,1.1,2.15,2.9,3.8,5.2]]
for i,(x,z) in enumerate(lamp_points):
    instance=bpy.data.objects.new(f'Lantern_authored_instance_{i:02}',None);instance.instance_type='COLLECTION';instance.instance_collection=lamp_source;instance.location=park(x,.08,z);assets.objects.link(instance)

details=bpy.data.collections.new('ASSET_ENTRY_FESTIVAL_DETAILS');assets.children.link(details)
ground_collection=details
amber=pbr('Small_amber_fairground_glass',(.42,.21,.058),.34)
bs=amber.node_tree.nodes.get('Principled BSDF');bs.inputs['Emission Color'].default_value=(1,.42,.10,1);bs.inputs['Emission Strength'].default_value=4.0
bpy.ops.mesh.primitive_uv_sphere_add(segments=10,ring_count=6,radius=1)
bulb_template=bpy.context.object;bulb_data=bulb_template.data;bulb_data.name='Authored_fairground_bulb_mesh';bulb_data.materials.append(amber)
for face in bulb_data.polygons:face.use_smooth=True
bpy.data.objects.remove(bulb_template,do_unlink=True)
def bulb(name,x,y,z,r=.065):
    o=bpy.data.objects.new(name,bulb_data);o.location=park(x,y,z);o.scale=(r,r,r*1.2);details.objects.link(o)

# Sparse practical bulbs describe ride silhouettes rather than covering them in bloom.
for j in range(64):
    a=j/64*math.tau;bulb('Wheel_rim_practical',-25+math.cos(a)*11.55,15.6+math.sin(a)*11.55,-8.93,.065)
for j in range(36):
    a=j/36*math.tau;bulb('Carousel_eave_practical',23+math.cos(a)*6.5,5.5,22+math.sin(a)*6.5,.055)

# Hanging heads reuse the actual Blender lamp's detailed upper assembly.
heads=bpy.data.collections.new('AUTHORED_HANGING_LANTERN_HEAD')
for source in lamp_source.objects:
    if source.type=='MESH':
        lower=min((source.matrix_world@Vector(corner)).z for corner in source.bound_box)
        if lower>=2.7:
            copy=source.copy();copy.data=source.data;copy.location.z-=2.7;heads.objects.link(copy)
hanging=[]
for z in [47,36]:
    arch_points=[]
    for j in range(49):
        x=-5.65+j/48*11.3;h=4.55+1.65*math.sin(j/48*math.pi)
        arch_points.append((x,h,z))
    for side in [-1,1]:
        block('Lantern_arch_stone_foot',(side*5.65,.28,z),(.58,.56,.58),stone,.06)
        tube('Lantern_arch_iron_upright',[(side*5.65,.5,z),(side*5.65,4.55,z)],.075,iron)
    tube('Lantern_arch_shaped_iron',arch_points,.075,iron)
    for x in [-4.1,-2.05,0,2.05,4.1]:
        h=4.55+1.65*math.sin((x+5.65)/11.3*math.pi)
        tube('Hanging_lantern_chain',[(x,h,z),(x,h-.45,z)],.015,iron)
        o=bpy.data.objects.new('Hanging_authored_lantern',None);o.instance_type='COLLECTION';o.instance_collection=heads;o.scale=(.50,.50,.50);o.location=park(x,h-1.2,z);details.objects.link(o)
        hanging.append((x,h-.82,z))

# Small authored sedge blades soften the curb/soil boundary in foreground views.
grass=pbr('Border_sedge_leaf',(.115,.16,.075),.91)
gv=[];gf=[]
for j in range(42):
    a=j/42*math.tau+random.uniform(-.2,.2);r=random.uniform(.02,.28);height=random.uniform(.22,.52);lean=random.uniform(.13,.34);start=len(gv)
    for k in range(4):
        t=k/3;cx=math.cos(a)*(r+lean*t*t);cy=math.sin(a)*(r+lean*t*t);width=.018*(1-t)+.001
        gv.extend([(cx-math.sin(a)*width,cy+math.cos(a)*width,height*t),(cx+math.sin(a)*width,cy-math.cos(a)*width,height*t)])
    for k in range(3):gf.append((start+k*2,start+k*2+1,start+k*2+3,start+k*2+2))
gdata=bpy.data.meshes.new('Authored_border_sedge_cluster');gdata.from_pydata(gv,[],gf);gdata.materials.append(grass)
for p in gdata.polygons:p.use_smooth=True
gdata.uv_layers.new(name='UVMap')
for loop in gdata.loops:
    vertex=loop.vertex_index;gdata.uv_layers.active.data[loop.index].uv=(vertex%2,(vertex%8//2)/3)
for side in [-1,1]:
    for j in range(29):
        x=side*(6.2+random.uniform(.05,.6));z=28+j*2+random.uniform(-.4,.4)
        obj=bpy.data.objects.new('Curb_sedge_cluster',gdata);obj.location=park(x,.05,z);obj.rotation_euler.z=random.random()*6.28;obj.scale=(1,1,random.uniform(.8,1.25));details.objects.link(obj)
for j in range(58):
    a=j/58*math.tau;x=19.1*math.cos(a);z=7+22.1*math.sin(a)
    if z>18 and abs(x)<12:continue
    obj=bpy.data.objects.new('Lakeside_sedge_cluster',gdata);obj.location=park(x,.06,z);obj.rotation_euler.z=random.random()*6.28;details.objects.link(obj)

def area(collection,name,location,target,power,color,size):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.color=color;data.shape='DISK';data.size=size
    obj=bpy.data.objects.new(name,data);obj.location=park(*location);obj.rotation_euler=(park(*target)-obj.location).to_track_quat('-Z','Y').to_euler();collection.objects.link(obj);return obj

def point(collection,name,location,power,color,radius=.35):
    data=bpy.data.lights.new(name,'POINT');data.energy=power;data.color=color;data.shadow_soft_size=radius
    obj=bpy.data.objects.new(name,data);obj.location=park(*location);collection.objects.link(obj);return obj

def sun(collection,name,rotation,power,color,angle):
    data=bpy.data.lights.new(name,'SUN');data.energy=power;data.color=color;data.angle=angle
    obj=bpy.data.objects.new(name,data);obj.rotation_euler=rotation;collection.objects.link(obj)

cameras={}
for name,position,target,lens in [('overview',(84,62,126),(0,5,10),32),('entrance',(2,5.8,85),(0,7,-3),30),('lakeshore',(-7.5,2.5,29),(0,10,-27),29)]:
    data=bpy.data.cameras.new(name);data.lens=lens;data.clip_end=450;obj=bpy.data.objects.new('CAM_'+name,data);obj.location=park(*position);obj.rotation_euler=(park(*target)-obj.location).to_track_quat('-Z','Y').to_euler();assets.objects.link(obj);cameras[name]=obj

# Keep two named lighting scenes in the saved editable project.
day_lights=bpy.data.collections.new('DAY_Lighting');scene.collection.children.link(day_lights)
night=bpy.data.scenes.new('NIGHT_Overall');night.collection.children.link(assets)
night_lights=bpy.data.collections.new('NIGHT_Lighting');night.collection.children.link(night_lights)
for sc,is_night in [(scene,False),(night,True)]:
    sc.render.engine='CYCLES';sc.cycles.samples=max(8,args.samples);sc.cycles.use_denoising=True;sc.cycles.max_bounces=7;sc.cycles.transparent_max_bounces=6
    sc.cycles.device='GPU' if gpu else 'CPU';sc.cycles.use_adaptive_sampling=True;sc.cycles.adaptive_threshold=.015 if args.samples>=64 else .035;sc.cycles.sample_clamp_indirect=6
    sc.render.resolution_x=args.width;sc.render.resolution_y=round(args.width*9/16);sc.render.resolution_percentage=100;sc.render.image_settings.file_format='PNG'
    sc.view_settings.view_transform='AgX';sc.view_settings.exposure=.4 if is_night else .35
    world=bpy.data.worlds.new('Night_blue_environment' if is_night else 'Day_overcast_environment');world.use_nodes=True;sc.world=world
    background=world.node_tree.nodes.get('Background');background.inputs['Strength'].default_value=.22 if is_night else .55
    coords=world.node_tree.nodes.new('ShaderNodeTexCoord');clouds=world.node_tree.nodes.new('ShaderNodeTexNoise');clouds.inputs['Scale'].default_value=4.2;clouds.inputs['Detail'].default_value=4;clouds.inputs['Roughness'].default_value=.7
    ramp=world.node_tree.nodes.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].position=.30;ramp.color_ramp.elements[1].position=.73
    ramp.color_ramp.elements[0].color=(.012,.024,.065,1) if is_night else (.28,.39,.55,1)
    ramp.color_ramp.elements[1].color=(.10,.15,.25,1) if is_night else (.65,.72,.80,1)
    world.node_tree.links.new(coords.outputs['Normal'],clouds.inputs['Vector']);world.node_tree.links.new(clouds.outputs['Fac'],ramp.inputs['Fac']);world.node_tree.links.new(ramp.outputs['Color'],background.inputs['Color'])
    sc['production_status']='STYLE_REVIEW_NOT_GAME_RUNTIME';sc['loaded_packs']=json.dumps(loaded)
    if is_night:
        group=bpy.data.node_groups.new('NIGHT_Controlled_Glow','CompositorNodeTree');sc.compositing_node_group=group
        group.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
        render=group.nodes.new('CompositorNodeRLayers');render.scene=sc
        glare=group.nodes.new('CompositorNodeGlare');glare.inputs['Type'].default_value='Fog Glow';glare.inputs['Threshold'].default_value=2;glare.inputs['Strength'].default_value=.12;glare.inputs['Size'].default_value=.3
        output=group.nodes.new('NodeGroupOutput');group.links.new(render.outputs['Image'],glare.inputs['Image']);group.links.new(glare.outputs['Image'],output.inputs[0])
sun(day_lights,'Afternoon_sun',(math.radians(28),math.radians(-22),math.radians(-35)),2.8,(1,.86,.68),math.radians(8))
area(day_lights,'Soft_sky_fill',(20,55,20),(0,0,0),13000,(.65,.76,1),75)
sun(night_lights,'Silver_moon_key',(park(0,0,0)-park(60,62,-170)).to_track_quat('-Z','Y').to_euler(),.42,(.47,.61,1),math.radians(5))
area(night_lights,'Blue_sky_rim',(-45,38,-45),(0,6,10),6000,(.28,.40,.82),45)
for i,(x,z) in enumerate(lamp_points):point(night_lights,f'Lantern_pool_{i:02}',(x,3.55,z),65,(1,.55,.22),.34)
for i,p in enumerate(hanging):point(night_lights,f'Walkway_hanging_pool_{i:02}',p,22,(1,.52,.21),.25)
for x,z,power in [(-25,-10,190),(23,22,260),(-27,25,100),(0,-36,230),(-11,-22,95)]:
    area(night_lights,'Architectural_warm_pool',(x,4,z+5),(x,6,z),power,(1,.53,.25),3)
for side in [-1,1]:area(night_lights,'Gate_stone_uplight',(side*10,.5,59),(side*11,8,56),140,(1,.62,.31),2)
area(night_lights,'Gate_copper_letter_graze',(0,10.7,61),(0,10.2,56),65,(1,.68,.38),4)
point(night_lights,'Lake_moon_glint',(-10,11,-2),180,(.34,.48,1),4)
area(night_lights,'Wheel_copper_edge_wash',(-20,13,-1),(-25,14,-10),650,(.60,.69,1),7)
area(night_lights,'Carousel_bronze_wash',(23,5,31),(23,3,22),280,(1,.62,.34),5)
area(night_lights,'Near_shore_low_graze',(0,1.5,27),(0,.4,21.5),85,(1,.59,.29),5)
for x in [-9,9]:point(night_lights,'Pier_low_candle',(x,.8,18),10,(1,.42,.15),.18)

# Renderable moon, authored in the scene and excluded from eventual game asset export.
sky_collection=bpy.data.collections.new('PREVIEW_SKY');night.collection.children.link(sky_collection)
moon_mat=pbr('Preview_moon_emission',(.7,.76,.88),1);bs=moon_mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Emission Color'].default_value=(.65,.73,1,1);bs.inputs['Emission Strength'].default_value=1.6
bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=5,location=park(60,62,-170));moon=bpy.context.object
for c in list(moon.users_collection):c.objects.unlink(moon)
sky_collection.objects.link(moon);moon.data.materials.append(moon_mat)
for poly in moon.data.polygons:poly.use_smooth=True
mn=moon_mat.node_tree.nodes;ml=moon_mat.node_tree.links;surface=mn.get('Principled BSDF');noise=mn.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=5;noise.inputs['Detail'].default_value=3
craters=mn.new('ShaderNodeValToRGB');craters.color_ramp.elements[0].color=(.20,.25,.35,1);craters.color_ramp.elements[1].color=(.68,.76,.92,1);ml.new(noise.outputs['Fac'],craters.inputs['Fac']);ml.new(craters.outputs['Color'],surface.inputs['Emission Color']);surface.inputs['Emission Strength'].default_value=1.6

# Subtle real volume in the preview, not a pre-baked picture behind the park.
for sc,strength in [(scene,.0007),(night,.0018)]:
    coll=day_lights if sc==scene else night_lights
    data=bpy.data.meshes.new('Atmosphere_volume_bounds');data.from_pydata([(-95,-120,-1),(95,-120,-1),(95,85,-1),(-95,85,-1),(-95,-120,45),(95,-120,45),(95,85,45),(-95,85,45)],[],[(3,2,1,0),(5,6,7,4),(1,5,4,0),(2,6,5,1),(3,7,6,2),(0,4,7,3)])
    obj=bpy.data.objects.new('PREVIEW_atmosphere_volume',data);coll.objects.link(obj)
    mat=bpy.data.materials.new(sc.name+'_atmosphere');mat.use_nodes=True;n=mat.node_tree.nodes;n.clear();out=n.new('ShaderNodeOutputMaterial');volume=n.new('ShaderNodeVolumePrincipled');volume.inputs['Density'].default_value=strength;volume.inputs['Color'].default_value=(.40,.48,.62,1);volume.inputs['Anisotropy'].default_value=.15;mat.node_tree.links.new(volume.outputs['Volume'],out.inputs['Volume']);data.materials.append(mat)

for sc in [scene,night]:sc.camera=cameras['overview']
bpy.context.window.scene=night
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'entrance-lake-v1.blend'))
report={'stage':'style-review-only; not integrated','loaded_packs':loaded,'missing_packs':missing,'samples':args.samples,'views':args.views.split(','),'lighting_scenes':[scene.name,night.name],'geometry':'All visible asset geometry is authored in Blender or appended from editable Blender production packs. Preview lights, atmosphere and water shaders are not a claim of browser equivalence.','source_credit':'Paving: Rob Tuytel / Poly Haven Cobblestone Floor 001 CC0, existing local textures; all new waterfront geometry and other local surface maps original.','renders':[]}
if not args.assemble_only:
    for view in args.views.split(','):
        for sc,label in [(scene,'day'),(night,'night')]:
            sc.camera=cameras[view];sc.render.filepath=str(OUT/(view+'-'+label+'.png'))
            print('PRODUCTION_RENDER_BEGIN',view,label,flush=True)
            bpy.ops.render.render(write_still=True,scene=sc.name)
            report['renders'].append(view+'-'+label+'.png')
            print('PRODUCTION_RENDER_DONE',view,label,flush=True)
    night.camera=cameras['entrance'];scene.camera=cameras['entrance'];bpy.context.window.scene=night
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'entrance-lake-v1.blend'))
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('PRODUCTION_SCENE_REPORT',json.dumps(report),flush=True)
