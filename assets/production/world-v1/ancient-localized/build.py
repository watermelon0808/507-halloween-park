"""Read-only base -> Chinese raised-letter source derivative, never live assets."""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,shutil,struct,sys
from mathutils import Matrix,Vector
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[3];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import C
from world_v1_common_support import runtime_textures
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8-sig'))
write=lambda p,v:Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
BASE=ROOT/'assets/production/world-v1/regions/ancient';SOURCE=BASE/'editable.blend';LAYOUT=BASE/'layout.json';RUNTIME=ROOT/'assets/world-v1/regions/ancient.glb'
NAMES={'MOON TEA':'月下茶馆','PAPER WORKS':'纸作坊','HERBAL HOUSE':'本草铺','NIGHT MARKET':'夜游市集'}

def fingerprint(obj):
 h=hashlib.sha256();h.update(obj.type.encode());h.update(str(tuple(v for row in obj.matrix_world for v in row)).encode());h.update(str(tuple(m.name if m else ''for m in obj.data.materials)).encode())
 import numpy as np
 for collection,property,dtype,amount in[(obj.data.vertices,'co','f4',3),(obj.data.loops,'vertex_index','i4',1),(obj.data.polygons,'loop_total','i4',1)]:
  values=np.empty(len(collection)*amount,dtype=dtype);collection.foreach_get(property,values);h.update(values.tobytes())
 for layer in obj.data.uv_layers:
  values=np.empty(len(layer.data)*2,dtype='f4');layer.data.foreach_get('uv',values);h.update(values.tobytes())
 h.update(str([(m.type,m.name)for m in obj.modifiers]).encode());return h.hexdigest()

def bounds(obj):
 deps=bpy.context.evaluated_depsgraph_get();mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps);vs=[obj.matrix_world@v.co for v in mesh.vertices];lo=[min(v[i]for v in vs)for i in range(3)];hi=[max(v[i]for v in vs)for i in range(3)];bpy.data.meshes.remove(mesh);return{'nativeMin':lo,'nativeMax':hi,'gameMin':[lo[0],lo[2],-hi[1]],'gameMax':[hi[0],hi[2],-lo[1]]}

def scene_objects():return[o for o in bpy.context.scene.objects if o.type=='MESH'and o.get('w1_region')=='ancient'and not o.get('w1_library')]

def build():
 frozen={str(p.relative_to(ROOT)):sha(p)for p in[SOURCE,LAYOUT,RUNTIME]};bpy.ops.wm.open_mainfile(filepath=str(SOURCE));bpy.context.preferences.filepaths.save_version=0
 excluded={name+' sign letters mesh'for name in NAMES};before={o.name:fingerprint(o)for o in scene_objects()if o.name not in excluded};changes=[];font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc',check_existing=True)
 for english,chinese in NAMES.items():
  old=bpy.data.objects[english+' sign letters mesh'];panel=bpy.data.objects[english+' carved shop sign'];matrix=old.matrix_world.copy();material=old.data.materials[0];old_bounds=bounds(old);collection=old.users_collection[0];properties={k:old[k]for k in old.keys()};bpy.data.objects.remove(old,do_unlink=True)
  curve=bpy.data.curves.new(english+' raised Chinese lettering','FONT');curve.body=chinese;curve.font=font;curve.size=.60;curve.align_x='CENTER';curve.extrude=.018;curve.bevel_depth=.006;curve.bevel_resolution=1;curve.resolution_u=3
  temp=bpy.data.objects.new(english+' localized lettering work',curve);collection.objects.link(temp);temp.matrix_world=matrix;bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();mesh=bpy.data.meshes.new_from_object(temp.evaluated_get(deps),depsgraph=deps);obj=bpy.data.objects.new(english+' localized sign letters mesh',mesh);collection.objects.link(obj);obj.matrix_world=matrix;mesh.materials.append(material)
  for k,v in properties.items():obj[k]=v
  obj['localized_title']=chinese;obj['authoring']='Blender solid Chinese raised lettering, original wood sign preserved';bpy.data.objects.remove(temp,do_unlink=True);C.uv_project(obj);new_bounds=bounds(obj);panel_bounds=bounds(panel)
  # Text stays on the same physical plaque, raised in its actual facing direction.
  a,b=new_bounds['nativeMin'],new_bounds['nativeMax'];p,q=panel_bounds['nativeMin'],panel_bounds['nativeMax'];assert a[2]>p[2]+.02 and b[2]<q[2]-.01,(english,'vertical plaque fit',new_bounds,panel_bounds)
  horizontal=1 if english!='NIGHT MARKET'else 0;assert a[horizontal]>p[horizontal]+.2 and b[horizontal]<q[horizontal]-.2
  facing=0 if english!='NIGHT MARKET'else 1;assert b[facing]-a[facing]>.035 and b[facing]-a[facing]<.06
  changes.append({'english':english,'chinese':chinese,'oldNode':english+' sign letters mesh','newNode':obj.name,'oldBounds':old_bounds,'newBounds':new_bounds,'panelBounds':panel_bounds,'plaqueGeometryRetained':True,'actualRaisedMesh':True})
 after={o.name:fingerprint(o)for o in scene_objects()if not o.get('localized_title')};assert before==after,'Non-letter geometry/UV/material/matrix changed'
 for image in bpy.data.images:
  if image.source=='FILE':image.pack()
 source=OUT/'editable.blend'
 if source.exists():
  report=read(OUT/'report.json');assert sha(source)==report['sourceSha256'],'Manual source change retained';history=OUT/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/(sha(source)+'-editable.blend'))
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);objects=scene_objects();textures=runtime_textures(objects,OUT/'runtime-textures')
 # Same 64m/material/role batching and same assembly instancing as RegionKit.finish.
 snapshots=[];assemblies={};deps=bpy.context.evaluated_depsgraph_get()
 for obj in objects:
  if obj.get('w1_assembly'):
   for slot,material in enumerate(obj.data.materials):
    if not material:continue
    key=(obj['w1_assembly'],material.name);group=assemblies.setdefault(key,{'parts':{},'poses':{},'occluder':obj.get('w1_occluder',True),'material':material});group['parts'][(obj.data.as_pointer(),slot)]=(obj.data,slot);group['poses'][tuple(round(v,6)for row in obj.matrix_world for v in row)]=obj.matrix_world.copy()
   continue
  data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps);data.transform(obj.matrix_world);snapshots.append((obj,data))
 col=bpy.data.collections.new('RUNTIME_ANCIENT_LOCALIZED_DERIVATIVE');bpy.context.scene.collection.children.link(col);buckets={};selection=[]
 for obj,data in snapshots:
  if not data.polygons:continue
  center=sum((v.co for v in data.vertices),Vector())/len(data.vertices);key=(data.materials[0].name,math.floor(center.x/64),math.floor(center.y/64),obj.get('w1_role','environment'));buckets.setdefault(key,[]).append((obj,data))
 for key,parts in buckets.items():
  data=bpy.data.meshes.new('Original material spatial cell');bm=bmesh.new()
  for obj,part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(parts[0][1].materials[0])
  for face in data.polygons:face.material_index=0
  obj=bpy.data.objects.new('W1_ancient__'+key[0]+'__'+str(key[1])+'_'+str(key[2])+'__'+key[3],data);col.objects.link(obj);obj['w1_region']='ancient';obj['w1_occluder']=parts[0][0].get('w1_occluder',True);obj['w1_role']=key[3];selection.append(obj)
 for key,group in assemblies.items():
  data=bpy.data.meshes.new('Unchanged authored shared '+key[0]+' '+key[1]);bm=bmesh.new()
  for part,slot in group['parts'].values():
   sub=bmesh.new();sub.from_mesh(part);bmesh.ops.delete(sub,geom=[f for f in sub.faces if f.material_index!=slot],context='FACES');filtered=bpy.data.meshes.new('Runtime original material-only source part');sub.to_mesh(filtered);sub.free();bm.from_mesh(filtered);bpy.data.meshes.remove(filtered)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(group['material'])
  for face in data.polygons:face.material_index=0
  parent=bpy.data.objects.new('W1_'+key[0]+'__'+key[1]+'__GPU',None);col.objects.link(parent);parent['w1_region']='ancient';parent['w1_occluder']=group['occluder'];parent['w1_role']='instanced-forest';selection.append(parent)
  for i,matrix in enumerate(group['poses'].values()):obj=bpy.data.objects.new('Shared grove assembly '+str(i),data);col.objects.link(obj);obj.parent=parent;obj.matrix_world=matrix;selection.append(obj)
 staging=OUT/'staging';staging.mkdir(exist_ok=True);target=staging/'ancient.glb';bpy.ops.object.select_all(action='DESELECT')
 for obj in selection:obj.select_set(True)
 bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_texcoords=True,export_normals=True,export_gpu_instances=True)
 payload=target.read_bytes();g=json.loads(payload[20:20+struct.unpack_from('<I',payload,12)[0]]);layout=read(LAYOUT);layout.update({'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'baseSource':SOURCE.relative_to(ROOT).as_posix(),'baseSourceSha256':frozen[str(SOURCE.relative_to(ROOT))],'localization':changes,'runtimeIntegrated':False,'userApproved':False,'status':'Only four English sign-letter meshes replaced with actual Chinese relief; base geometry and physics retained; root integration pending'})
 write(staging/'layout.json',layout);write(OUT/'layout.json',layout);report={'source':layout['source'],'sourceSha256':source_sha,'runtime':layout['runtime'],'runtimeSha256':layout['runtimeSha256'],'frozenBaseFiles':frozen,'unchangedSourceObjects':len(before),'unchangedGeometryUvMatrices':before==after,'unchangedObjectFingerprints':before,'replacements':changes,'runtimeMeshes':len(g['meshes']),'primitives':sum(len(m['primitives'])for m in g['meshes']),'bytes':len(payload),'textures':textures,'baseCredits':read(BASE/'report.json')['materialSources'],'rendered':[],'runtimeIntegrated':False,'userApproved':False};write(OUT/'report.json',report)
 for file,digest in frozen.items():assert sha(ROOT/file)==digest,'Original file changed'
 print('ANCIENT_LOCALIZED_READY',json.dumps({k:report[k]for k in['sourceSha256','runtimeSha256','unchangedSourceObjects','runtimeMeshes','bytes']}),flush=True)

def render():
 report=read(OUT/'report.json');assert sha(ROOT/report['source'])==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/report['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=12;scene.cycles.use_denoising=True;scene.render.resolution_x=800;scene.render.resolution_y=540;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 world=bpy.data.worlds.new('Chinese sign actual source review');world.use_nodes=True;scene.world=world;background=world.node_tree.nodes.get('Background');cd=bpy.data.cameras.new('SIGN_REVIEW_CAMERA');camera=bpy.data.objects.new(cd.name,cd);scene.collection.objects.link(camera);scene.camera=camera;cd.lens=48;cd.clip_end=2000;ld=bpy.data.lights.new('SIGN_REVIEW_SOFT','AREA');lamp=bpy.data.objects.new(ld.name,ld);scene.collection.objects.link(lamp);ld.size=6;records=[]
 for row in report['replacements']:
  name=row['english'];obj=bpy.data.objects[row['newNode']];target=obj.matrix_world.translation+Vector((0,0,.25));normal=obj.matrix_world.to_3x3()@Vector((0,0,1));camera.location=target+normal*9+Vector((0,-1,1.5));camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();lamp.location=target+normal*4+Vector((0,0,5));lamp.rotation_euler=(target-lamp.location).to_track_quat('-Z','Y').to_euler()
  for o in bpy.data.objects:
   if o.type=='MESH':o.hide_render=not o.name.startswith(name)
  for mode in['day','night']:
   night=mode=='night';background.inputs['Color'].default_value=(.045,.065,.10,1)if night else(.4,.46,.54,1);background.inputs['Strength'].default_value=.38 if night else .8;ld.energy=1000 if night else 1800;ld.color=(1,.68,.37)if night else(1,.89,.72);destination=OUT/(name.lower().replace(' ','-')+'-'+mode+'.png');scene.render.filepath=str(destination);bpy.ops.render.render(write_still=True);records.append({'path':destination.relative_to(ROOT).as_posix(),'sha256':sha(destination),'sourceSha256':report['sourceSha256'],'phase':mode,'title':row['chinese'],'actualBlenderRender':True,'context':'Actual original shop with localized physical plaque letters; isolated source close view with review fill, not game capture.'})
 report['rendered']=records;write(OUT/'report.json',report);print('ANCIENT_LOCALIZED_RENDERED',len(records),flush=True)

if args.render_only:render()
else:build()
