"""H Nyanko: continuous quadruped sculpture and new inset sleepy face.

Preserves original seven native clips, food/socket contract and author credits.
All F/G masters stay read-only; each H iteration writes a different directory.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
ROOT=Path(__file__).resolve().parents[1];P=argparse.ArgumentParser();P.add_argument('--batch',default='forest-nyanko-01');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_nyanko_semantics',ROOT/'tools/world-v1-build-cast-detail-g-nyanko.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
N=G.N;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;G.TARGET=OUT;G.args.batch=args.batch;N.OUT=OUT;TAU=math.tau;OLD_LIMBS=N.limbs_ears_tail;OLD_FACIAL=N.facial;OLD_ANIMATE=N.animate
N.PROFILE[:]=[(.045,.065,-.10,.11),(.09,.21,-.10,.28),(.20,.29,-.09,.385),(.35,.325,-.065,.425),(.49,.295,-.012,.375),(.60,.252,.09,.29),(.66,.305,.20,.265),(.74,.339,.225,.242),(.82,.327,.23,.216),(.88,.275,.23,.170),(.93,.156,.23,.10),(.95,.015,.23,.015)]

def face_y(x,z):
 rx=N.smooth_profile(z,1);yc=N.smooth_profile(z,2);ry=N.smooth_profile(z,3);base=yc+ry*math.sqrt(max(.001,1-(x/rx)**2));cheek=.007*math.exp(-((abs(x)-.092)/.058)**2-((z-.703)/.043)**2);return float(base+cheek)
N.face_y=face_y

def tube(name,points,radii,material,sides=12):
 ps=[Vector(p)for p in points];radii=[radii]*len(ps)if isinstance(radii,(float,int))else radii;centers=[];rs=[]
 for i in range(len(ps)-1):
  a,b,c,d=[ps[k]for k in[max(0,i-1),i,i+1,min(len(ps)-1,i+2)]]
  for j in range(7):u=j/7;centers.append(.5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u*u*u));rs.append(radii[i]*(1-u)+radii[i+1]*u)
 centers.append(ps[-1]);rs.append(radii[-1]);v=[];f=[];prev=None
 for i,p in enumerate(centers):
  axis=(centers[min(i+1,len(centers)-1)]-centers[max(0,i-1)]).normalized();ref=Vector((0,1,0))if abs(axis.z)>.94 else Vector((0,0,1));x=(prev-axis*prev.dot(axis)).normalized()if prev is not None else axis.cross(ref).normalized();y=axis.cross(x).normalized();prev=x
  for j in range(sides):a=j/sides*TAU;v.append(tuple(p+rs[i]*(x*math.cos(a)+y*math.sin(a))))
 for i in range(len(centers)-1):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple((len(centers)-1)*sides+j for j in range(sides))]);return N.mesh(name,v,f,material)
N.tube=tube

def body(material):
 rows=104;sides=128;v=[];f=[]
 for i in range(rows+1):
  z=.045+.905*i/rows;rx=N.smooth_profile(z,1);cy=N.smooth_profile(z,2);ry=N.smooth_profile(z,3)
  for j in range(sides+1):
   a=(j/sides-.5)*TAU;x=rx*math.sin(a);y=face_y(x,z)if math.cos(a)>=0 else cy+ry*math.cos(a);v.append((x,y,z))
 for i in range(rows):
  for j in range(sides):a=i*(sides+1)+j;f.append((a,a+1,a+sides+2,a+sides+1))
 f.extend([tuple(range(sides,-1,-1)),tuple(rows*(sides+1)+j for j in range(sides+1))]);obj=N.mesh('NYANKO_H_integrated_belly_neck_jowls',v,f,material);obj.parent=N.CHAR;mod=obj.modifiers.new('H native continuous quadruped skin','ARMATURE');mod.object=N.ARM;head=obj.vertex_groups.new(name='Head');spine=obj.vertex_groups.new(name='Spine')
 for vertex in obj.data.vertices:
  t=max(0,min(1,(vertex.co.z/N.S-.54)/.17));t=t*t*(3-2*t)
  if t:head.add([vertex.index],t,'REPLACE')
  if t<1:spine.add([vertex.index],1-t,'REPLACE')

def limbs(m):
 OLD_LIMBS(m)
 tail=bpy.data.objects['NYANKO_curved_short_tail']
 for p in tail.data.vertices:p.co.y+=.06*N.S;p.co.z-=.25*N.S
 bpy.context.view_layer.objects.active=N.ARM;N.ARM.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for bone in N.ARM.data.edit_bones:
  if bone.name.startswith('Tail_'):
   bone.head+=Vector((0,.06*N.S,-.25*N.S));bone.tail+=Vector((0,.06*N.S,-.25*N.S))
 bpy.ops.object.mode_set(mode='OBJECT');N.ARM.select_set(False)
 for obj in list(bpy.context.scene.objects):
  if obj.type=='MESH'and('thick_ear'in obj.name or'ear_inner'in obj.name or'_cheek_tuft_'in obj.name):bpy.data.objects.remove(obj,do_unlink=True)
 profile=[(.842,.073,.202,.026),(.88,.066,.213,.023),(.93,.043,.232,.016),(.98,.019,.249,.008),(1.008,.001,.255,.001)]
 for side,sign in[('L',1),('R',-1)]:
  v=[];f=[];rows=36;sides=48
  for i in range(rows+1):
   z=.842+.166*i/rows;rx=N.smooth_profile(z,1,profile);cx=sign*N.smooth_profile(z,2,profile);depth=N.smooth_profile(z,3,profile)
   for j in range(sides):a=j/sides*TAU;v.append((cx+rx*math.cos(a),.23+depth*math.sin(a),z))
  for i in range(rows):
   for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
  f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);N.bind(N.mesh('NYANKO_H_'+side+'_sculpted_fleshy_ear_volume',v,f,m['white']),'Ear_'+side)
  v=[];f=[]
  for i in range(25):
   t=i/24;z=.874+t*.107;rx=N.smooth_profile(z,1,profile)*.64;cx=sign*N.smooth_profile(z,2,profile);depth=N.smooth_profile(z,3,profile)
   for j in range(9):q=j/8-.5;x=cx+q*rx*2;y=.23+depth*math.sqrt(max(.001,1-(q*1.28)**2))+.0007;v.append((x,y,z))
  for i in range(24):
   for j in range(8):a=i*9+j;f.append((a,a+1,a+10,a+9))
  N.bind(N.mesh('NYANKO_H_'+side+'_inset_soft_ear_concha',v,f,m['ear']),'Ear_'+side)

def fuse_coat():
 pieces=[o for o in N.CHAR.children if o.type=='MESH'and('integrated_belly'in o.name or'continuous_leg_and_paw'in o.name)];body_object=next(o for o in pieces if'integrated_belly'in o.name);objects=[body_object,*[o for o in pieces if o!=body_object]];coat=body_object.data.materials[0];points=[];weights=[]
 for o in objects:
  for p in o.data.vertices:points.append(o.matrix_world@p.co);weights.append({o.vertex_groups[g.group].name:g.weight for g in p.groups})
 tree=KDTree(len(points))
 for i,p in enumerate(points):tree.insert(p,i)
 tree.balance();bpy.ops.object.select_all(action='DESELECT')
 for o in objects:o.data.materials.clear();o.data.materials.append(coat);o.select_set(True)
 bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();body=bpy.context.object;body.name='NYANKO_H_CONTINUOUS_SCULPTED_HEAD_BELLY_AND_FOUR_PAWS'
 for mod in list(body.modifiers):body.modifiers.remove(mod)
 remesh=body.modifiers.new('H real continuous four-paw shoulder and belly sculpture','REMESH');remesh.mode='VOXEL';remesh.voxel_size=.0049;remesh.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=remesh.name);smooth=body.modifiers.new('H gentle organic surface relaxation','SMOOTH');smooth.factor=.32;smooth.iterations=2;bpy.ops.object.modifier_apply(modifier=smooth.name);body.vertex_groups.clear();groups={};uv=body.data.uv_layers.new(name='H_calico_body_uv')
 for p in body.data.vertices:
  _,i,_=tree.find(body.matrix_world@p.co)
  for name,w in weights[i].items():group=groups.setdefault(name,body.vertex_groups.get(name)or body.vertex_groups.new(name=name));group.add([p.index],w,'REPLACE')
 for poly in body.data.polygons:poly.use_smooth=True
 for loop in body.data.loops:
  p=body.data.vertices[loop.vertex_index].co/N.S;rx=N.smooth_profile(p.z,1);cy=N.smooth_profile(p.z,2);ry=N.smooth_profile(p.z,3);a=math.atan2(p.x/max(.001,rx),(p.y-cy)/max(.001,ry));uv.data[loop.index].uv=(a/TAU+.5,max(.001,min(.999,(p.z-.045)/.905)))
 for poly in body.data.polygons:
  values=[uv.data[k].uv.x for k in poly.loop_indices]
  if max(values)-min(values)>.5:
   for k in poly.loop_indices:
    if uv.data[k].uv.x<.5:uv.data[k].uv.x+=1
 mod=body.modifiers.new('H original anatomical quadruped deform weights','ARMATURE');mod.object=N.ARM

def facial(m):
 fuse_coat();OLD_FACIAL(m)
 for o in list(bpy.context.scene.objects):
  if o.type=='MESH'and any(s in o.name for s in['curved_upper_lid','fine_lower_lid','eye_white','narrow_pupil','red_cheek','soft_whisker','soft_triangular_nose','philtrum','NYANKO_smile','G_muzzle_small_follicle']):bpy.data.objects.remove(o,do_unlink=True)
 for side,cx in[('L',.135),('R',-.135)]:
  v=[];f=[];steps=64;rings=10;cz=.760;wx=.066
  for i in range(rings+1):
   radius=i/rings
   for j in range(steps):a=j/steps*TAU;x=cx+wx*math.cos(a)*radius;z=cz+(.014 if math.sin(a)>0 else.007)*math.sin(a)*radius;v.append((x,face_y(x,z)+.003+.001*(1-radius*radius),z))
  for i in range(rings):
   for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;f.append((a,b,b+steps,a+steps))
  N.bind(N.mesh('NYANKO_H_'+side+'_inset_sleepy_eye_white',v,f,m['white']),'Eyelid_'+side)
  pupil=N.ellipsoid('NYANKO_H_'+side+'_small_native_blink_pupil',(cx-.013,face_y(cx-.013,cz)+.005,cz),(.0065,.0017,.009),m['ink'],36,24);N.bind(pupil,'Eyelid_'+side)
  for upper in[True,False]:
   ps=[]
   for j in range(33):a=j/32*math.pi+(0 if upper else math.pi);x=cx+wx*math.cos(a);z=cz+(.014 if upper else.007)*math.sin(a);ps.append((x,face_y(x,z)+.004,z))
   N.bind(tube('NYANKO_H_'+side+'_sculpted_'+('upper'if upper else'lower')+'_lid',ps,.0032 if upper else.0017,m['ink'],12),'Eyelid_'+side)
  sign=1 if side=='L'else-1
  for j in range(3):
   x=sign*(.215+j*.016);z=.733+j*.024;N.arc('NYANKO_H_'+side+'_small_crimson_cheek_stroke_'+str(j),[(x-.006,face_y(x,z),z+.007),(x+.005,face_y(x,z),z-.006)],.0023,m['red'],'Head',10)
  for j in range(2):
   x=sign*.27;z=.705-j*.017;N.arc('NYANKO_H_'+side+'_soft_whisker_'+str(j),[(x,face_y(x,z)+.003,z),(x+sign*.06,.385,z+.006-j*.012),(x+sign*.080,.38,z+.008-j*.013)],.0009,m['ink'],'Head',8)
 nose=N.mesh('NYANKO_H_rounded_triangular_cat_nose',[(-.020,face_y(-.020,.725)+.003,.725),(.020,face_y(.020,.725)+.003,.725),(0,face_y(0,.708)+.005,.708),(0,face_y(0,.720)+.012,.720)],[(0,1,3),(1,2,3),(2,0,3),(0,2,1)],m['pink']);bevel=nose.modifiers.new('H actual soft nose edge','BEVEL');bevel.width=.0015*N.S;bevel.segments=3;bpy.context.view_layer.objects.active=nose;bpy.ops.object.modifier_apply(modifier=bevel.name);N.bind(nose,'Head')
 N.arc('NYANKO_H_short_philtrum',[(0,0,.708),(0,0,.700)],.0018,m['ink'],'Head',12)
 for sign in[-1,1]:N.arc('NYANKO_H_tiny_familiar_cat_grin_'+str(sign),[(0,0,.700),(sign*.022,0,.690),(sign*.043,0,.696),(sign*.055,0,.704)],.0019,m['ink'],'Head',12)

def paint():
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);a=(u-.5)*TAU;z=.045+.905*v;rx=N.smooth_profile(z,1);x=rx*np.sin(a);rgba=np.ones((size,size,4),np.float32);rgba[:,:,:3]=(.79,.775,.72);front=np.cos(a)>.66;forehead=((x/.15)**2+((z-.865)/.125)**2<1)&front&(z>.775);rgba[forehead&(x>0),:3]=(.69,.34,.13);rgba[forehead&(x<=0),:3]=(.285,.30,.285);gray=(np.cos(a)<.25)&(((x+.13)/.30)**2+((z-.43)/.34)**2<1);rgba[gray,:3]=(.30,.315,.30);orange=(np.cos(a)<.08)&((z-.62)**2/.10**2+(x+.21)**2/.12**2<1);rgba[orange,:3]=(.69,.34,.13)
 normal=np.ones((512,512,4),np.float32);uu,vv=np.meshgrid(np.arange(512)/512,np.arange(512)/512);normal[:,:,:3]=np.stack([.5+.007*np.sin(uu*TAU*137),.5+.007*np.cos(vv*TAU*151),np.ones_like(uu)],axis=-1);rough=np.ones_like(normal);rough[:,:,:3]=(.81+.014*np.sin(uu*TAU*13)*np.cos(vv*TAU*17))[:,:,None];return N.packed('NYANKO_H_reference_calico_paint',rgba),N.packed('NYANKO_H_short_coat_normal',normal,True),N.packed('NYANKO_H_short_coat_roughness',rough,True)

def animate():
 clips=OLD_ANIMATE();action=bpy.data.actions['interact'];N.ARM.animation_data.action=action
 # The first actual interact view crushed the large chin through the collar.
 # A cat reaches with a short neck lift and a shallow nibble, not the former
 # rigid eighteen-degree head plunge. The live mouth socket still drives
 # both the player hand and treat; semantic duration/contact timing stays 2s.
 for frame in range(61):
  u=frame/60;e=math.sin(math.pi*u)**2;head=N.ARM.pose.bones['Head'];head.rotation_euler.x=-.17*e-.025*math.sin(u*TAU*4)*e;head.location.y=.035*N.S*e;head.keyframe_insert('rotation_euler',frame=frame,group=head.name);head.keyframe_insert('location',frame=frame,group=head.name)
 N.ARM.animation_data.action=None;return clips
N.body=body;N.limbs_ears_tail=limbs;N.facial=facial;N.create_paint=paint;N.animate=animate
def runtime_derivative(layout):
 # Preserve the dense editable sculpture; only the derivative's broad coat
 # is reduced. Face features, ears, pupils, eyelids, bell and food are exact.
 coat=bpy.data.objects['NYANKO_SKIN_COAT'];reference=[v.co.copy()for v in coat.data.vertices];before=len(coat.data.polygons);bpy.context.view_layer.objects.active=coat;decimate=coat.modifiers.new('H runtime broad coat topology optimization','DECIMATE');decimate.ratio=.30
 bpy.ops.object.modifier_move_up(modifier=decimate.name);bpy.ops.object.modifier_apply(modifier=decimate.name)
 tree=BVHTree.FromPolygons([v.co for v in coat.data.vertices],[tuple(p.vertices)for p in coat.data.polygons]);errors=[tree.find_nearest(p)[3]for p in reference[::11]];maximum=max(errors);assert maximum<.003,'Broad-coat derivative exceeded 3mm source-surface error'
 for v in coat.data.vertices:
  total=sum(g.weight for g in v.groups)
  for g in list(v.groups):coat.vertex_groups[g.group].add([v.index],g.weight/total,'REPLACE')
 target=OUT/'character.glb';bpy.ops.object.select_all(action='DESELECT');prop=bpy.data.objects['PROP_NYANKO_TREAT']
 for o in[N.CHAR,*N.CHAR.children_recursive,prop,*prop.children_recursive]:o.select_set(True)
 bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_skins=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False,export_morph=True)
 layout['runtimeSha256']=N.sha(target);art=layout['namedCharacterArt'];art['runtimeSha256']=layout['runtimeSha256'];layout['characters'][0]['runtimeSha256']=layout['runtimeSha256'];layout['characters'][0]['art']['runtimeSha256']=layout['runtimeSha256'];triangles=0
 for o in N.CHAR.children_recursive:
  if o.type=='MESH':o.data.calc_loop_triangles();triangles+=len(o.data.loop_triangles)
 art['triangles']=triangles;layout['characters'][0]['triangles']=triangles;layout['runtimeOptimization']={'onlyBroadCoatReduced':True,'denseEditableSourceRetained':True,'faceFeaturesAndMaterialsUnchanged':True,'sourceCoatPolygons':before,'runtimeCoatPolygons':len(coat.data.polygons),'sourceSurfaceSamples':len(errors),'maximumSampledSourceToRuntimeErrorMeters':maximum,'runtimeBytes':target.stat().st_size}
 report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));report['runtimeSha256']=layout['runtimeSha256'];report['runtimeBytes']=target.stat().st_size;report['runtimeHeroTriangles']=triangles;report['runtimeOptimization']=layout['runtimeOptimization'];N.write(OUT/'report.json',report);print('H_NYANKO_RUNTIME_DERIVATIVE',json.dumps(layout['runtimeOptimization']),flush=True)
if __name__=='__main__':
 if(OUT/'editable.blend').exists():raise RuntimeError('Use a new H source revision')
 G.build();l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));l['id']='parade-cast-h-'+args.batch;l['characterAssetIds']=[l['id']];l['namedCharacterArt']['id']=l['id'];r=l['characters'][0];r['art']['id']=l['id'];r['specificRevision']='H: continuous sculpted head/jowls/belly and four-paw shoulder integration with actual reprojected native weights, fleshy volumetric ears and inset conchae, newly modelled thin sleepy blinking eyes/pupils/lids, small nose/grin/whiskers, restrained non-emissive calico PBR and original seven semantic clips/treat sockets.';r['remaining']=['Exact H front/side/back/face and feeding source views pending','Initial H modelling pass must receive a visual revision before integration eligibility'];l['reviewStatus']='H authored sculpt, source visual review and second modelling revision pending';l['userApproved']=False;l['runtimeIntegrated']=False;runtime_derivative(l);N.write(OUT/'layout.json',l);print('H_NYANKO_SOURCE',l['sourceSha256'],l['runtimeSha256'],flush=True)
