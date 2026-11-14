"""Original round white park ghost: true closed 3D geometry and authored morphs."""
from pathlib import Path
import argparse,bpy,bmesh,hashlib,importlib.util,json,math,shutil,struct,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/spirits-f';OUT.mkdir(exist_ok=True,parents=True)
parser=argparse.ArgumentParser();parser.add_argument('--render-only',action='store_true');parser.add_argument('--gpu',action='store_true');args=parser.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest();write=lambda p,o:Path(p).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n',encoding='utf8');read=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
spec=importlib.util.spec_from_file_location('spirit_common',ROOT/'tools/entrance_v2_common.py');C=importlib.util.module_from_spec(spec);spec.loader.exec_module(C)

def sphere(name,location,scale,material):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=24,location=location);o=bpy.context.object;o.name=name;o.scale=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(material)
 for p in o.data.polygons:p.use_smooth=True
 return o

def body_mesh(mat):
 # Closed, asymmetric curled tail, round crown and broad side volume. The
 # same surface is visible from the back: it is never a camera-facing card.
 profile=[(0,.015,.59,.27),(.18,.10,.48,.23),(.40,.23,.25,.13),(.70,.42,.09,.05),(1.0,.57,0,0),(1.4,.68,0,0),(1.75,.65,0,0),(2.05,.51,0,0),(2.28,.28,0,0),(2.39,.015,0,0)]
 rings=[]
 for j in range(len(profile)-1):
  a=profile[max(0,j-1)];b=profile[j];c=profile[j+1];d=profile[min(len(profile)-1,j+2)]
  for k in range(10):
   t=k/10;values=[.5*((2*b[q])+(-a[q]+c[q])*t+(2*a[q]-5*b[q]+4*c[q]-d[q])*t*t+(-a[q]+3*b[q]-3*c[q]+d[q])*t**3)for q in range(4)];rings.append(values)
 rings.append(profile[-1]);vertices=[];faces=[];sides=64
 for h,r,x,n in rings:
  for i in range(sides):
   a=i/sides*math.tau;cs=math.cos(a);hand=.35*math.exp(-((h-1.26)/.19)**2)*abs(cs)**14
   vertices.append((x+r*cs+math.copysign(hand,cs),n+r*.88*math.sin(a),h))
 for j in range(len(rings)-1):
  for i in range(sides):a=j*sides+i;b=j*sides+(i+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(reversed(range(sides))),tuple((len(rings)-1)*sides+i for i in range(sides))]);mesh=bpy.data.meshes.new('White spirit full closed volume');mesh.from_pydata(vertices,[],faces);mesh.update();o=bpy.data.objects.new('WHITE_SPIRIT_F_BODY',mesh);bpy.context.scene.collection.objects.link(o);mesh.materials.append(mat)
 for p in mesh.polygons:p.use_smooth=True
 return o

def build():
 source=OUT/'editable.blend'
 if source.exists():
  old=read(OUT/'layout.json');assert old['sourceSha256']==sha(source),'Preserve manually edited spirit source';(OUT/'history').mkdir(exist_ok=True);shutil.copy2(source,OUT/'history'/(sha(source)+'.blend'))
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
 white=C.pbr('SPIRIT_F_pearl_white_volume',(.89,.96,1),.4,emission=.22);white.node_tree.nodes.get('Principled BSDF').inputs['Subsurface Weight'].default_value=.08
 dark=C.pbr('SPIRIT_F_slate_friendly_features',(.012,.025,.06),.27);blush=C.pbr('SPIRIT_F_faint_rose_cheeks',(.55,.22,.28),.55,emission=.02)
 root=bpy.data.objects.new('WHITE_SPIRIT_F_ROOT',None);bpy.context.scene.collection.objects.link(root);body=body_mesh(white)
 # Hands are smoothly integrated into the same closed parameterized skin,
 # rather than intersecting ellipsoids that leave visible wrist seams.
 body.shape_key_add(name='Basis')
 for name,side in [('TailLeft',-1),('TailRight',1)]:
  key=body.shape_key_add(name=name)
  for v in key.data:
   w=max(0,1-v.co.z/1.1)**2;v.co.x+=side*w*.45;v.co.y+=w*.14
 key=body.shape_key_add(name='BreathAndHands')
 for v in key.data:
  h=v.co.z;v.co.x*=1+.035*math.sin(min(1,h/2.4)*math.pi);v.co.y*=1.035
  weight=max(0,min(1,(abs(v.co.x)-.62)/.20));weight=weight*weight*(3-2*weight);v.co.z+=.16*weight+.025*math.sin(h/2.4*math.pi)*(1-weight)
 objects=[body]
 for side in [-1,1]:
  objects.append(sphere('Soft dark eye '+str(side),(side*.215,.555,1.76),(.105,.048,.155),dark))
  objects.append(sphere('Pearl eye catchlight '+str(side),(side*.215-.025,.599,1.81),(.029,.017,.036),white))
  objects.append(sphere('Faint round cheek '+str(side),(side*.38,.49,1.53),(.09,.02,.048),blush))
 # A real small curved smile tube sits on the front of the volume.
 curve=bpy.data.curves.new('Friendly U smile','CURVE');curve.dimensions='3D';curve.bevel_depth=.025;curve.bevel_resolution=3;spline=curve.splines.new('POLY');spline.points.add(16)
 for i,p in enumerate(spline.points):x=-.12+.24*i/16;p.co=(x,.635,1.51-.045*(1-(x/.12)**2),1)
 smile=bpy.data.objects.new('Small curved smile',curve);bpy.context.scene.collection.objects.link(smile);curve.materials.append(dark);bpy.context.view_layer.objects.active=smile;smile.select_set(True);body.select_set(False);bpy.ops.object.convert(target='MESH');objects.append(bpy.context.object)
 # Eyes, cheek patches and catchlights retain actual volume but batch by
 # material. Only the deforming body remains separate: four runtime draws.
 faces=[];groups=[(name,[o for o in objects if o!=body and o.data.materials[0]==material])for name,material in [('WHITE_SPIRIT_F_FEATURES',dark),('WHITE_SPIRIT_F_CHEEKS',blush),('WHITE_SPIRIT_F_CATCHLIGHTS',white)]]
 for name,parts in groups:
  bpy.ops.object.select_all(action='DESELECT')
  for o in parts:o.select_set(True)
  bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();o=bpy.context.object;o.name=name;faces.append(o)
 objects=[body,*faces]
 for o in objects:o.parent=root;o['runtime_cast_shadow']=False;o['runtime_camera_occluder']=False
 root['original_design']='Round pearl-white park guide, curled tail and little hands; no franchise character copied.'
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);bpy.ops.object.select_all(action='DESELECT');root.select_set(True)
 for o in objects:o.select_set(True)
 target=OUT/'white-spirit-f.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_morph=True,export_morph_normal=True,export_cameras=False,export_lights=False)
 raw=target.read_bytes();length=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+length]);triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives'])
 layout={'schemaVersion':1,'id':'ambient-spirits-f','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'forwardAxis':'-Z','template':{'id':'pearl-white','root':root.name,'bodyNode':body.name,'height':2.4,'tailAnchorY':1.05,'morphNames':['TailLeft','TailRight','BreathAndHands'],'forwardAxis':'-Z'},'triangles':triangles,'morphPrimitives':sum(bool(p.get('targets'))for m in g['meshes']for p in m['primitives']),'colliders':[],'lightMarkers':[],'navigationPolicy':'Guide follows caller-validated public waypoints; without a route it only marks the destination. Roaming ghosts can pass through buildings. No individual realtime lights.','runtimeIntegrated':False,'userApproved':False,'rendered':[],'credits':['Original closed-volume Blender geometry, original expression and native morph targets. No external model, image or font used.']};write(OUT/'layout.json',layout);print('WHITE_SPIRIT_EXPORT',json.dumps({'bytes':len(raw),'triangles':triangles,'morphPrimitives':layout['morphPrimitives']}),flush=True)

def render():
 layout=read(OUT/'layout.json');assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=1000;scene.render.resolution_y=760;scene.render.resolution_percentage=100
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('White spirit studio');world.use_nodes=True;scene.world=world;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.045,.07,.13,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.35
 for name,p,energy,size,color in [('Key',(2,4,6),450,5,(.75,.84,1)),('Warm rim',(-3,-2,3),600,4,(1,.77,.52))]:
  data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.shape='DISK';data.size=size;data.color=color;o=bpy.data.objects.new(name,data);scene.collection.objects.link(o);o.location=p;o.rotation_euler=(Vector((0,0,1.3))-o.location).to_track_quat('-Z','Y').to_euler()
 camData=bpy.data.cameras.new('Spirit volume review');cam=bpy.data.objects.new(camData.name,camData);scene.collection.objects.link(cam);scene.camera=cam;camData.type='ORTHO';camData.ortho_scale=4
 records=[]
 for name,p in [('front',(3,7,3.3)),('back',(-3,-7,3.0)),('side',(7,1,3.0))]:
  cam.location=p;cam.rotation_euler=(Vector((0,0,1.2))-cam.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=str(OUT/(name+'.png'));bpy.ops.render.render(write_still=True);records.append({'path':Path(scene.render.filepath).relative_to(ROOT).as_posix(),'sha256':sha(scene.render.filepath),'sourceSha256':layout['sourceSha256'],'scope':'Actual isolated Cycles volume review; runtime shader and night environment differ.'})
 layout['rendered']=records;write(OUT/'layout.json',layout)
if args.render_only:render()
else:build()
