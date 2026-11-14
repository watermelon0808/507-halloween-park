"""Original editable elemental carriers; engine adds motion/soft particles."""
import bpy, math, json, hashlib
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/element-projectiles-f'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
for d in list(bpy.data.materials):bpy.data.materials.remove(d)
def mat(name,color,emission=0,metal=.0,rough=.3):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal;p.inputs['Emission Color'].default_value=(*color,1);p.inputs['Emission Strength'].default_value=emission
 return m
fire=mat('ELEMENT_F_ember_core',(1,.19,.012),2.5);gold=mat('ELEMENT_F_ember_filigree',(1,.64,.13),1.5,.4)
water=mat('ELEMENT_F_water',( .07,.48,.68),.65,.35,.13);foam=mat('ELEMENT_F_foam',(.55,.91,1),1.5,.2)
ice=mat('ELEMENT_F_ice',(.16,.6,.83),.6,.45,.12);iceedge=mat('ELEMENT_F_ice_edge',(.5,.9,1),1.8)
shadow=mat('ELEMENT_F_shadow',(.045,.006,.1),.45,.1);violet=mat('ELEMENT_F_shadow_orbit',(.42,.08,.8),2,.3)
pearl=mat('ELEMENT_F_reaction_seed',(.7,.86,.92),.15,.0,.8)
roots={}
def root(name):
 o=bpy.data.objects.new(name,None);bpy.context.collection.objects.link(o);roots[name]=o;return o
def sphere(name,p,scale,m,parent,seg=24,rings=16):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=rings,location=p);o=bpy.context.object;o.name=name;o.scale=scale;o.data.materials.append(m);o.parent=parent
 for f in o.data.polygons:f.use_smooth=True
 return o
def tube(name,pts,r,m,parent):
 c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.resolution_u=2;c.bevel_depth=r;c.bevel_resolution=3
 s=c.splines.new('POLY');s.points.add(len(pts)-1)
 for p,co in zip(s.points,pts):p.co=(*co,1)
 o=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(o);o.data.materials.append(m);o.parent=parent;return o
# Blender +Y is runtime -Z, the flight axis. Meshes retain true 3D silhouettes.
r=root('ELEMENT_FIREBALL_ROOT');sphere('Molten_ember',(0,0,0),(.24,.31,.24),fire,r)
for i in range(7):
 a=i*math.tau/7
 tube('Flame_curl_'+str(i),[(math.cos(a+t*4)*(.16+.14*t),-.06-t*.9,math.sin(a+t*4)*(.16+.14*t)) for t in [j/16 for j in range(17)]],.022,gold,r)
r=root('ELEMENT_WATER_ROOT');sphere('Water_lens',(0,0,0),(.22,.33,.22),water,r)
for i in range(3):
 a=i*math.tau/3;tube('Spiral_foam_'+str(i),[(math.cos(t*math.tau*1.3+a)*.24,-.4+t*.6,math.sin(t*math.tau*1.3+a)*.24) for t in [j/30 for j in range(31)]],.012,foam,r)
r=root('ELEMENT_ICE_ROOT')
for i in range(7):
 a=i*2.4;pos=(math.cos(a)*(.05 if i==0 else .12),-.14*(i%3),math.sin(a)*(.05 if i==0 else .12))
 bpy.ops.mesh.primitive_cone_add(vertices=6,radius1=.06 if i else .12,radius2=0,depth=.5 if i else .8,location=pos,rotation=(math.pi/2,0,0));o=bpy.context.object;o.name='Hexagonal_ice_spear_'+str(i);o.data.materials.append(ice if i%2 else iceedge);o.parent=r
r=root('ELEMENT_SHADOW_ROOT');sphere('Shadow_heart',(0,0,0),(.23,.28,.23),shadow,r)
for i in range(3):
 pts=[]
 for j in range(49):
  a=j/48*math.tau;v=Vector((math.cos(a)*.31,math.sin(a)*.31,0));v.rotate(__import__('mathutils').Euler((i*.8,i*.6,.5)));pts.append(tuple(v))
 tube('Shadow_orbit_'+str(i),pts,.014,violet,r)
r=root('ELEMENT_REACTION_SEED_ROOT');sphere('Soft_cloud_seed',(0,0,0),(1,1,1),pearl,r,16,12)
# Convert and merge by material only within each independent template.
for par in roots.values():
 meshes=[]
 for o in list(par.children):
  bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
  if o.type=='CURVE':bpy.ops.object.convert(target='MESH')
  bpy.ops.object.transform_apply(location=False,rotation=True,scale=True);meshes.append(o)
 groups={}
 for o in meshes:groups.setdefault(o.data.materials[0],[]).append(o)
 for material,group in groups.items():
  bpy.ops.object.select_all(action='DESELECT')
  for o in group:o.select_set(True)
  bpy.context.view_layer.objects.active=group[0]
  if len(group)>1:bpy.ops.object.join()
  o=bpy.context.object;o.name=par.name+'_'+material.name
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=20
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/'element-projectiles.glb'),export_format='GLB',export_yup=True,export_animations=False,export_extras=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
layout={'schemaVersion':1,'id':'element-projectiles','templates':{'fire':'ELEMENT_FIREBALL_ROOT','water':'ELEMENT_WATER_ROOT','ice':'ELEMENT_ICE_ROOT','shadow':'ELEMENT_SHADOW_ROOT','reaction':'ELEMENT_REACTION_SEED_ROOT'},'forwardAxis':'-Z','source':'assets/production/world-v1/element-projectiles-f/editable.blend','sourceSha256':sha(OUT/'editable.blend'),'runtime':'assets/production/world-v1/element-projectiles-f/element-projectiles.glb','runtimeSha256':sha(OUT/'element-projectiles.glb'),'colliders':[],'walkSurfaces':[],'userApproved':False,'credits':['Original project geometry and materials; trajectory, lightning, particles and impacts are engine effects.']}
(OUT/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2),encoding='utf-8')
