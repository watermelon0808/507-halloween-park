"""H Chihiro film-reference sculpture from the read-only selected G master.

Rebuild the actual child face, swept fine fringe, long baggy shirt and real
white socks/yellow trainers. Retain the existing native rig, hands and clips.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys,hashlib
import numpy as np
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser();p.add_argument('--batch',default='forest-chihiro-01');args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_chihiro_shape',ROOT/'tools/world-v1-build-cast-detail-g-forest-human.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
A=G.A;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;A.TARGET=OUT;TAU=math.tau
BASE_FACE_SURFACE=G.facial_surface


def rounded_face_surface(d,head,x,z):
 y=BASE_FACE_SURFACE(d,head,x,z)
 if d is not G.SPECS['chihiro']:return y
 rel=(z-head)/d['rz'];rx=G.face_width(d,rel);ry=float(np.interp(rel,[-1,-.72,-.3,.20,.72,1],[.042,.073,.088,d['ry'],.070,.008]));oval=max(.001,1-(x/max(.002,rx))**2)
 return y+ry*(oval**.46-oval**.23)
G.facial_surface=rounded_face_surface


def write(path,data):Path(path).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def meshes():return[o for o in A.CTX['root'].children_recursive if o.type=='MESH']


def load():
 d=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/forest-ghibli-06/layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/d['source'])==d['sourceSha256'];row=next(r for r in d['characters']if r['id']=='chihiro');bpy.ops.wm.read_factory_settings(use_empty=True)
 with bpy.data.libraries.load(str(ROOT/d['source']),link=False)as(src,dst):dst.objects=[n for n in src.objects if n.startswith('chihiro__')or n.startswith('PARADE_CHIHIRO_ROOT')]
 for obj in dst.objects:
  if obj and obj.name not in bpy.context.scene.objects:bpy.context.scene.collection.objects.link(obj)
 root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']]
 for o in bpy.data.objects:
  if o.type=='ARMATURE':
   o.animation_data.action=None
   for b in o.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update();prefix='C_chihiro_';A.CTX.clear();A.CTX.update(id='chihiro',root=root,rig=rig,prefix=prefix,defs=[(b.name[len(prefix):],tuple(b.head_local),tuple(b.tail_local),b.parent.name[len(prefix):]if b.parent else None)for b in rig.data.bones]);A.PARTS[:]=meshes();A.M.clear()
 for o in meshes():
  for m in o.data.materials:A.M[m.name]=m
 return row,d


def remove_old():
 for o in list(meshes()):
  names=[m.name.lower()for m in o.data.materials]
  replace=any(any(t in n for t in ['g_chihiro_face','g_chihiro_hair','g_warm_eye','g_chihiro_iris','g_pupil','g_chihiro_eyelash','g_chihiro_skin_creases','g_chihiro_natural_lip','white_green_shirt','footwear','g_chihiro_seam_thread'])for n in names)
  if replace:
   if o in A.PARTS:A.PARTS.remove(o)
   bpy.data.objects.remove(o,do_unlink=True)


def face(row,head):
 d=G.SPECS['chihiro'];d.update(rx=.117,rz=.140,ry=.083,chin=.025,jaw=.092,eye=(.025,.012,.010),eyeX=.044,eyeZ=.012,iris=(.050,.039,.025),cheek=.009,nose=.010,mouth=.022,browGap=.033,hair=(.075,.052,.031),
 fringe=[(-.111,-.111,-.065),(-.085,-.085,.052),(-.048,-.048,.072),(-.009,-.009,.092),(.031,.031,.086),(.070,.070,.058),(.106,.106,-.040)])
 G.build_face(row,head)
 # Thin brows and restrained lid edges match a drawn child face. These are
 # actual cross-section changes, not a lower-opacity colour treatment.
 for o in meshes():
  if'individual curved eyebrow'in o.name:
   center=sum((v.co for v in o.data.vertices),Vector())/len(o.data.vertices)
   for v in o.data.vertices:v.co.z=center.z+(v.co.z-center.z)*.58;v.co.y=center.y+(v.co.y-center.y)*.58
 # The rig already contains both native ponytail joints; never duplicate them.
 add=G.add_bones
 def existing(defs):
  fresh=[d for d in defs if A.CTX['prefix']+d[0]not in A.CTX['rig'].data.bones]
  if fresh:add(fresh)
 G.add_bones=existing
 G.build_hair(row,head)
 for o in list(meshes()):
  if'fine swept surface hair groove'in o.name:
   if o in A.PARTS:A.PARTS.remove(o)
   bpy.data.objects.remove(o,do_unlink=True)
 # Fine flyaways are individually swept flat 3D locks, not a row of thick
 # chocolate-like triangular chunks pasted across the forehead.
 hair=next(o.data.materials[0]for o in meshes()if'continuous scalp'in o.name)
 # The actual H02 close image showed the new isolated forehead wisps as
 # dangling rods. Keep a single asymmetric swept fringe and physically
 # round its edge rather than hanging separate tubes across the eyes.
 scalp=next(o for o in meshes()if'continuous scalp'in o.name);bevel=scalp.modifiers.new('H restrained physical fringe edge rounding','BEVEL');bevel.width=.0014;bevel.segments=3;bevel.limit_method='ANGLE';bevel.angle_limit=.40;bpy.context.view_layer.objects.active=scalp;bpy.ops.object.modifier_move_up(modifier=bevel.name);bpy.ops.object.modifier_apply(modifier=bevel.name)
 for sign in[-1,1]:
  for j in range(3):
   G.lock('H fine irregular cheek length flyaway '+str(sign)+str(j),[(sign*(.101+j*.004),.045,head+.065),(sign*(.119+j*.003),.035,head-.015),(sign*(.113+j*.004),.040,head-.101-j*.012)],[.002,.006,.0004],[.001,.0024,.0002],hair,'Head',24)


def shirt(row):
 cloth=G.mat('H_chihiro_oversized_cotton',(.80,.80,.72),.88,'cloth')
 size=512;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);grain=.985+.010*np.sin(u*TAU*139)*np.sin(v*TAU*167);rgba=np.ones((size,size,4),np.float32);rgba[:,:,:3]=np.array((.78,.79,.71))*grain[:,:,None];green=(v>.33)&(v<.65);rgba[green,:3]=np.stack([.40*grain[green],.61*grain[green],.14*grain[green]],axis=-1)
 image=A.image('H_chihiro_original_long_shirt_stripe',size,rgba)if hasattr(A,'image')else None
 if image is None:
  image=bpy.data.images.new('H_chihiro_original_long_shirt_stripe',width=size,height=size,alpha=True);image.pixels.foreach_set(rgba.ravel());image.filepath_raw=str(OUT/'textures/H_chihiro_original_long_shirt_stripe.png');image.file_format='PNG';image.save();image.pack()
 bs=cloth.node_tree.nodes.get('Principled BSDF');tex=cloth.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image;cloth.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
 prof=[(.590,.160,.115,0),(.620,.164,.112,0),(.700,.157,.104,0),(.800,.147,.090,0),(.900,.135,.078,0),(.975,.119,.070,0),(1.019,.063,.046,0)]
 obj=A.loft('H real long oversized cotton shirt with low rounded hem',prof,cloth,'Spine',sides=96)
 for vtx in obj.data.vertices:
  a=math.atan2(vtx.co.y/.080,vtx.co.x/.145);fade=math.exp(-((vtx.co.z-.63)/.10)**2);dr=.0038*math.sin(a*9+vtx.co.z*7)*fade;vtx.co.x+=dr*math.cos(a);vtx.co.y+=dr*math.sin(a)
 for loop in obj.data.loops:
  vtx=obj.data.vertices[loop.vertex_index];obj.data.uv_layers.active.data[loop.index].uv=(math.atan2(vtx.co.y/.080,vtx.co.x/.145)/TAU,(vtx.co.z-.590)/(.429))
 solid=obj.modifiers.new('H physical cotton thickness and soft hem','SOLIDIFY');solid.thickness=.0022;solid.offset=0;bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
 for sign,side in[(1,'L'),(-1,'R')]:
  points=[(sign*.065,0,.955),(sign*.141,0,.949),(sign*.171,.006,.906),(sign*.178,.010,.845),(sign*.183,.012,.802)]
  sleeve=A.tube('H loose below elbow shirt sleeve '+side,points,[.036,.049,.052,.052,.050],cloth,'Arm_'+side,40,10);G.blend_joint(sleeve,'Arm_'+side,'Fore_'+side,.807,.032)
  for loop in sleeve.data.loops:vtx=sleeve.data.vertices[loop.vertex_index];sleeve.data.uv_layers.active.data[loop.index].uv=(math.atan2(vtx.co.y,vtx.co.x-sign*.16)/TAU,(vtx.co.z-.590)/.429)
  cuff=G.mat('H_chihiro_folded_white_cuff_'+side,(.76,.77,.70),.89,'cloth');A.tube('H turned loose cotton sleeve opening '+side,[(sign*.183,.012,.810),(sign*.184,.012,.793)],[.052,.051],cuff,'Fore_'+side,40,6)
  # Actual side-seam double stitch follows the cloth side, leaving the
  # street-facing silhouette clean at the human scale of the reference.
  thread=G.mat('H_chihiro_cotton_seam_'+side,(.61,.65,.50),.91,'cloth');A.tube('H subtle long shirt side seam '+side,[(sign*.141,0,.598),(sign*.147,0,.66),(sign*.142,0,.75),(sign*.132,0,.89)],[.0009]*4,thread,'Spine',8,8)
 # The first actual source view showed the short-trouser front poking
 # through a too-shallow shirt and literal shoulder cap notches. Unite the
 # corrected physical torso/sleeves and preserve native weights by actual
 # nearest source vertices; reproject the original authored stripe afterward.
 fused=A.fuse_parts(cloth,.0025)
 for loop in fused.data.loops:
  vertex=fused.data.vertices[loop.vertex_index];fused.data.uv_layers.active.data[loop.index].uv=(math.atan2(vertex.co.y/.105,vertex.co.x/.160)/TAU,(vertex.co.z-.590)/.429)


def shoes(row):
 yellow=G.mat('H_chihiro_yellow_sneaker_upper',(.78,.49,.055),.62,'leather');rubber=G.mat('H_chihiro_offwhite_rubber',(.77,.78,.73),.91,'solid');sock=G.mat('H_chihiro_folded_white_cotton_sock',(.81,.80,.73),.94,'cloth');dark=G.mat('H_chihiro_rubber_tread',(.10,.105,.09),.94,'solid')
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*.0702
  for name,prof,material in[
   ('H sculpted sneaker outer sole',[(.014,.039,.079,.041),(.028,.044,.086,.045),(.039,.041,.082,.044)],rubber),
   ('H sculpted broad soft sneaker toe and heel',[(.035,.041,.081,.044),(.057,.042,.080,.043),(.083,.034,.062,.030),(.115,.025,.034,.007)],yellow),
   ('H actual folded sock above sneaker',[(.100,.030,.043,.010),(.123,.031,.044,.010),(.144,.032,.045,.010),(.153,.033,.046,.010),(.157,.030,.042,.010)],sock)]:
   obj=A.loft(name+' '+side,prof,material,'Shin_'+side,sides=64)
   for v in obj.data.vertices:v.co.x+=x
  for j in range(3):
   y=.015+j*.022;A.tube('H actual white crossed trainer lace '+side+str(j),[(x-.023,y,.094),(x+.022,y+.010,.094)],.0018,rubber,'Shin_'+side,10,5)
  for j in range(5):
   y=-.011+j*.028;A.tube('H actual narrow trainer sole tread '+side+str(j),[(x-.030,y,.013),(x+.030,y,.013)],.0013,dark,'Shin_'+side,8,3)


def build():
 assert not(OUT/'editable.blend').exists(),'New H revision required';OUT.mkdir(parents=True);(OUT/'textures').mkdir();row,parent=load();remove_old();head=1.2054;face(row,head);shirt(row);shoes(row)
 # Keep every historical material packed in the derivative without saving
 # any new image pixels to its former F/G disk path.
 for image in bpy.data.images:
  if image.type!='RENDER_RESULT':
   target=OUT/'textures'/(image.name+'.png')
   if image.packed_file:target.write_bytes(image.packed_file.data)
   image.filepath_raw=str(target)
 for obj in meshes():obj.data.validate(verbose=True,clean_customdata=False);obj.data.update()
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update();source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));roots=[A.CTX['root']];A.merge_runtime(roots);bpy.ops.object.select_all(action='DESELECT')
 for root in roots:
  for o in[root,*root.children_recursive]:o.select_set(True)
 glb=OUT/'character.glb';bpy.ops.export_scene.gltf(filepath=str(glb),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False)
 row.update(specificRevision='H official chihiro001/002/006 comparison: shorter rounder child face and smaller low-bridge nose, fine swept irregular hairline/flyaways, long baggy striped shirt below hips with actual folded below-elbow cuffs, white folded socks and yellow-white rubber trainers. Original articulated hands, native lower legs and four clips retained.',referenceImages=['https://www.ghibli.jp/gallery/chihiro001.jpg','https://www.ghibli.jp/gallery/chihiro002.jpg','https://www.ghibli.jp/gallery/chihiro006.jpg'],remaining=['Actual H front/back/side/face source views pending; no visual approval','New long cloth and walk contact must be checked in actual source motion and in the game'],userApproved=False,runtimeIntegrated=False)
 layout={'schemaVersion':1,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(glb),'characters':[row],'characterAssetIds':['parade-cast-h-'+args.batch],'modelOnly':True,'requiresOriginalServiceDefinition':True,'reviewStatus':'H individualized source model pending actual views and visual rework','userApproved':False,'runtimeIntegrated':False,'readOnlyParent':{'source':parent['source'],'sourceSha256':parent['sourceSha256']},'sourceCredits':parent.get('sourceCredits',[])};write(OUT/'layout.json',layout);write(OUT/'report.json',{'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':glb.stat().st_size,'userApproved':False});print('H_CHIHIRO_SOURCE',layout['sourceSha256'],layout['runtimeSha256'],glb.stat().st_size,flush=True)

if __name__=='__main__':build()
