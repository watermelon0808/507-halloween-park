"""Repair only coaster quaternion signs in a new source; CPU, no rendering.

The existing runtime geometry is preserved by the companion publisher, which
copies only the four rotation tracks from this actual Blender glTF export.
"""
import bpy,sys,json,hashlib,shutil,math
from pathlib import Path
from array import array
from mathutils import Quaternion

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_common_support import ride_contract
MASTER=ROOT/'assets/production/world-v1/common/rides-editable.blend'
OUT=ROOT/'assets/production/world-v1/common/coaster-motion-r2';OUT.mkdir(parents=True,exist_ok=True)
HISTORY=OUT/'history';HISTORY.mkdir(exist_ok=True)
RUNTIME=ROOT/'assets/world-v1/rides/coaster.glb';LAYOUT=ROOT/'assets/world-v1/rides/layout.json'
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,data):p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
assert Path(bpy.data.filepath).resolve()==MASTER.resolve(),'Open the original ride source explicitly; do not mutate an unrelated Blender session'
master_sha=sha(MASTER);old_glb_sha=sha(RUNTIME);old_layout_sha=sha(LAYOUT)
for file,digest in [(RUNTIME,old_glb_sha),(LAYOUT,old_layout_sha)]:
 target=HISTORY/(file.stem+'-'+digest+file.suffix)
 if not target.exists():shutil.copy2(file,target)
root=bpy.data.objects['ride-coaster'];scene=bpy.context.scene;scene.render.fps=24;scene.frame_start=1;scene.frame_end=2161;scene.frame_set(1);bpy.context.view_layer.update()
cars=sorted((o for o in root.children_recursive if o.name.startswith('car-coaster-')),key=lambda o:o.name);assert len(cars)==4
def curves(obj,path):
 return sorted((c for layer in obj.animation_data.action.layers for strip in layer.strips for bag in strip.channelbags for c in bag.fcurves if c.data_path==path),key=lambda c:c.array_index)
def translation_signature():
 return hashlib.sha256(json.dumps({o.name:[[(float(k.co.x),float(k.co.y),k.interpolation)for k in c.keyframe_points]for c in curves(o,'location')]for o in cars},sort_keys=True).encode()).hexdigest()
def geometry_signature():
 h=hashlib.sha256();meshes=[o for o in root.children_recursive if o.type=='MESH']
 for obj in sorted(meshes,key=lambda o:o.name):
  mesh=obj.data;h.update(obj.name.encode());h.update(str([(m.name if m else None)for m in mesh.materials]).encode())
  for values,field,size,typecode in [(mesh.vertices,'co',len(mesh.vertices)*3,'f'),(mesh.loops,'vertex_index',len(mesh.loops),'i')]:
   data=array(typecode,[0])*size;values.foreach_get(field,data);h.update(data.tobytes())
  for layer in mesh.uv_layers:
   data=array('f',[0])*(len(layer.data)*2);layer.data.foreach_get('uv',data);h.update(data.tobytes())
 return {'sha256':h.hexdigest(),'objects':len(meshes),'vertices':sum(len(o.data.vertices)for o in meshes),'polygons':sum(len(o.data.polygons)for o in meshes)}
location_before=translation_signature();geometry_before=geometry_signature();repairs=[]
for car in cars:
 channels=curves(car,'rotation_quaternion');assert [c.array_index for c in channels]==[0,1,2,3]
 frames=[[float(k.co.x)for k in c.keyframe_points]for c in channels];assert all(f==frames[0]for f in frames);assert len(frames[0])==541
 old=[Quaternion(tuple(float(c.keyframe_points[i].co.y)for c in channels))for i in range(541)]
 old_dots=[old[i-1].dot(old[i])for i in range(1,len(old))];previous=None;flipped=0
 for i in range(541):
  q=old[i].copy()
  if previous is not None and q.dot(previous)<0:
   q.negate();flipped+=1
   for curve in channels:
    key=curve.keyframe_points[i];key.co.y=-key.co.y;key.handle_left.y=-key.handle_left.y;key.handle_right.y=-key.handle_right.y
  previous=q
 for curve in channels:curve.update()
 car.animation_data.action.update_tag();car.update_tag()
 new=[Quaternion(tuple(float(c.keyframe_points[i].co.y)for c in channels))for i in range(541)];new_dots=[new[i-1].dot(new[i])for i in range(1,len(new))]
 assert min(new_dots)>0;assert all(abs(abs(a.dot(b))-1)<1e-5 for a,b in zip(old,new))
 assert all(k.interpolation=='LINEAR'for c in channels for k in c.keyframe_points)
 repairs.append({'car':car.name,'keys':541,'oldNegativePairs':sum(d<0 for d in old_dots),'oldMinimumDot':min(old_dots),'negatedKeys':flipped,'newMinimumDot':min(new_dots)})
scene.frame_set(2);scene.frame_set(1);bpy.context.view_layer.update()
assert translation_signature()==location_before,'Do not retime or move the vehicle path'
assert geometry_signature()==geometry_before,'Do not change authored geometry, UVs or assigned materials'

# Keep a coaster-only derivative. The original four-ride master is read only.
keep={root,*root.children_recursive}
for obj in list(bpy.data.objects):
 if obj not in keep:bpy.data.objects.remove(obj,do_unlink=True)
source=OUT/'editable.blend'
if source.exists():
 previous=HISTORY/('editable-'+sha(source)+'.blend')
 if not previous.exists():shutil.copy2(source,previous)
scene.frame_set(1);bpy.context.view_layer.update();scene['coaster_motion_revision']='r2: consecutive source quaternion keys use one hemisphere; no retiming or geometry changes'
bpy.ops.wm.save_as_mainfile(filepath=str(source),check_existing=False)
source_sha=sha(source)
contract=ride_contract({'coaster':root});contract['source']=source.relative_to(ROOT).as_posix();contract['sourceSha256']=source_sha
write(OUT/'native-seat-poses.json',contract)
scene.frame_set(1);bpy.context.view_layer.update();bpy.ops.object.select_all(action='DESELECT');selected=[]
for obj in [root]+list(root.children_recursive):
 if obj.type=='EMPTY':obj.select_set(True);selected.append(obj.name)
animation=OUT/'rotation-export.glb'
bpy.ops.export_scene.gltf(filepath=str(animation),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=True,export_force_sampling=True,export_anim_slide_to_zero=True,export_frame_range=True,export_cameras=False,export_lights=False)
assert sha(MASTER)==master_sha,'Original four-ride source must remain untouched'
assert geometry_signature()==geometry_before;assert translation_signature()==location_before
report={'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'originalMaster':MASTER.relative_to(ROOT).as_posix(),'originalMasterSha256':master_sha,'originalRuntimeSha256':old_glb_sha,'originalLayoutSha256':old_layout_sha,'rotationExport':animation.relative_to(ROOT).as_posix(),'rotationExportSha256':sha(animation),'geometry':geometry_before,'locationCurveSha256':location_before,'repairs':repairs,'durationSeconds':90,'laps':2,'sampleStep':.125,'nativeFps':24,'selectedTransformNodes':selected,'gpuRendered':False,'scope':'New coaster-only Blender motion derivative. Source rotation signs repaired before real Blender evaluation/export; original path keys, geometry, UVs, assigned materials, master and other rides preserved.'}
write(OUT/'build-report.json',report);print('COASTER_MOTION_R2_READY '+json.dumps(report),flush=True)
