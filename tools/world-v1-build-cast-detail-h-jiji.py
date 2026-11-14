"""H Jiji: new cat skull, folded ears and native blinking eye geometry.

Uses the selected read-only G skeleton/body/curve tail and four native clips.
Original official majo011/014/025 were viewed; no film pixels become textures.
"""
from pathlib import Path
import argparse,bpy,bmesh,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--batch',default='forest-jiji-01');args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_jiji_util',ROOT/'tools/world-v1-build-cast-detail-g-forest-human.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
A=G.A;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;A.TARGET=OUT;TAU=math.tau
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def meshes():return[o for o in A.CTX['root'].children_recursive if o.type=='MESH']


def build():
 assert not(OUT/'editable.blend').exists(),'New H revision required';(OUT/'textures').mkdir(parents=True)
 parent=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/forest-creature-repairs-02/layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/parent['source'])==parent['sourceSha256'];row=next(r for r in parent['characters']if r['id']=='jiji');bpy.ops.wm.read_factory_settings(use_empty=True)
 with bpy.data.libraries.load(str(ROOT/parent['source']),link=False)as(src,dst):dst.objects=[n for n in src.objects if n.startswith('jiji__')or n.startswith(row['characterRoot'])]
 for obj in dst.objects:
  if obj and obj.name not in bpy.context.scene.objects:bpy.context.scene.collection.objects.link(obj)
 root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']];prefix='C_jiji_';A.CTX.clear();A.CTX.update(id='jiji',root=root,rig=rig,prefix=prefix,defs=[]);A.PARTS[:]=meshes();A.M.clear()
 for o in meshes():
  for m in o.data.materials:A.M[m.name]=m
 rig.animation_data.action=None
 for track in rig.animation_data.nla_tracks:track.mute=True
 for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
 coat=next(m for o in meshes()for m in o.data.materials if'jiji_near_black'in m.name);bs=coat.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.83;bs.inputs['Specular IOR Level'].default_value=.21
 # Delete the previous actual head influence, leaving the real body/limbs,
 # lower-leg joints and native long curve tail. No overlapping second head.
 for obj in list(meshes()):
  if coat in list(obj.data.materials)and'continuous_'in obj.name:
   indices={v.index for v in obj.data.vertices if any(obj.vertex_groups[g.group].name==prefix+'Head'and g.weight>.50 for g in v.groups)};bm=bmesh.new();bm.from_mesh(obj.data);bm.verts.ensure_lookup_table();bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index in indices],context='VERTS');bm.to_mesh(obj.data);bm.free()
  elif any(k in obj.name.lower()for k in['eye','pupil','iris','nose','ear','muzzle','whisker']):
   if obj in A.PARTS:A.PARTS.remove(obj)
   bpy.data.objects.remove(obj,do_unlink=True)
 profile=[(.258,.055,.065,.130),(.295,.075,.075,.168),(.345,.122,.095,.202),(.410,.145,.116,.205),(.460,.141,.108,.202),(.505,.110,.082,.198),(.535,.055,.042,.196),(.542,.001,.001,.195)]
 A.loft('H continuous slender cat neck triangular cheek and broad temples',profile,coat,'Head',sides=112)
 pink=G.mat('H_jiji_muted_ear_concha',(.205,.125,.18),.87,'skin')
 for sign,side in[(1,'L'),(-1,'R')]:
  # Closed, bowed pinna cross sections have a genuine rim and depth. They
  # replace the former flat triangular boards stuck onto a round skull.
  prof=[(.460,.062,.018,.100,.180),(.490,.059,.014,.106,.180),(.540,.045,.011,.117,.176),(.590,.027,.008,.132,.171),(.640,.009,.004,.147,.166),(.660,.001,.001,.153,.165)];v=[];f=[];rows=48;sides=48;uv=[]
  for i in range(rows+1):
   z=.46+.20*i/rows;cols=[float(G.np.interp(z,[p[0]for p in prof],[p[k]for p in prof]))for k in range(1,5)];w,depth,cx,cy=cols
   for j in range(sides):a=j/sides*TAU;v.append((sign*cx+w*math.cos(a),cy+depth*math.sin(a),z));uv.append((j/sides,i/rows))
  for i in range(rows):
   for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
  f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);A.mesh('H genuinely curved closed folded cat ear '+side,v,f,coat,'Head',uv)
  vv=[];ff=[]
  for i in range(29):
   z=.493+.129*i/28;w=float(G.np.interp(z,[p[0]for p in prof],[p[1]for p in prof]))*.65;cx=sign*float(G.np.interp(z,[p[0]for p in prof],[p[3]for p in prof]));cy=float(G.np.interp(z,[p[0]for p in prof],[p[4]for p in prof]));depth=float(G.np.interp(z,[p[0]for p in prof],[p[2]for p in prof]))
   for j in range(9):q=j/8-.5;vv.append((cx+q*w*2,cy+depth*math.sqrt(max(.001,1-(q*1.35)**2))+.0007,z))
  for i in range(28):
   for j in range(8):a=i*9+j;ff.append((a,a+1,a+10,a+9))
  A.mesh('H recessed fleshy ear inner bowl '+side,vv,ff,pink,'Head')
 fused=A.fuse_parts(coat,.0023)
 def surface(x,z):
  hit,p,n,index=fused.ray_cast(Vector((x,2,z)),Vector((0,-1,0)))
  if not hit:raise RuntimeError('Eye/muzzle must lie on the real new skull, no invented face plane')
  return p.y
 white=G.mat('H_jiji_warm_offwhite_sclera',(.78,.80,.70),.50,'solid');ink=G.mat('H_jiji_deep_eye_and_muzzle',(.004,.006,.009),.52,'solid');nose=G.mat('H_jiji_subtle_small_nose',(.060,.043,.055),.80,'skin')
 bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for sign,side in[(1,'L'),(-1,'R')]:
  cx=sign*.067;b=rig.data.edit_bones.new(prefix+'H_Blink_'+side);b.head=(cx,surface(cx,.425),.425);b.tail=(cx,surface(cx,.425),.465);b.parent=rig.data.edit_bones[prefix+'Head']
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 for sign,side in[(1,'L'),(-1,'R')]:
  cx=sign*.067;cz=.425;v=[];f=[];steps=80;rings=14
  for i in range(rings+1):
   r=i/rings
   for j in range(steps):a=j/steps*TAU;x=cx+.056*math.cos(a)*r;z=cz+.060*math.sin(a)*r;v.append((x,surface(x,z)+.0010+.0012*(1-r*r),z))
  for i in range(rings):
   for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;f.append((a,b,b+steps,a+steps))
  A.mesh('H actual conformal animated cat eye white '+side,v,f,white,'H_Blink_'+side);py=surface(cx,cz)+.0035;A.orb('H actual dark round blinking pupil '+side,(cx,py,cz),(.0155,.0015,.020),ink,'H_Blink_'+side,48,30)
  for j in range(2):
   x=sign*.075;z=.358-j*.014;A.tube('H thin swept cheek whisker '+side+str(j),[(x,surface(x,z)+.001,z),(sign*.166,.315,z+.008),(sign*.214,.301,z+.014-j*.010)],.00075,ink,'Head',8,7)
  A.tube('H quiet real muzzle crease '+side,[(0,surface(0,.348)+.002,.348),(sign*.009,surface(sign*.009,.343)+.002,.343),(sign*.018,surface(sign*.018,.348)+.002,.348)],.0009,ink,'Head',10,6)
 vv=[(-.010,surface(-.010,.369)+.002,.369),(.010,surface(.010,.369)+.002,.369),(0,surface(0,.359)+.004,.359),(0,surface(0,.365)+.007,.365)];A.mesh('H small three dimensional cat nose',vv,[(0,1,3),(1,2,3),(2,0,3),(0,2,1)],nose,'Head')
 for label,name in row['clips'].items():
  action=bpy.data.actions[name];rig.animation_data.action=action;lo,hi=action.frame_range
  for frame in range(round(lo),round(hi)+1):
   u=(frame-lo)/max(1,hi-lo);blink=max(math.exp(-((u-.28)/.020)**2),math.exp(-((u-.79)/.018)**2))
   for side in['L','R']:b=rig.pose.bones[prefix+'H_Blink_'+side];b.scale=(1,1-.94*blink,1);b.keyframe_insert('scale',frame=frame,group=b.name)
 rig.animation_data.action=None
 for image in bpy.data.images:
  if image.type!='RENDER_RESULT':
   target=OUT/'textures'/(image.name+'.png')
   if image.packed_file:target.write_bytes(image.packed_file.data)
   image.filepath_raw=str(target)
 bpy.context.scene.frame_set(0);source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));A.merge_runtime([root]);bpy.ops.object.select_all(action='DESELECT')
 for o in[root,*root.children_recursive]:o.select_set(True)
 target=OUT/'character.glb';bpy.ops.export_scene.gltf(filepath=str(target),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False)
 row.update(specificRevision='H reauthored triangular temple/cheek/neck skull, closed bowed pinnae with true conchae, surface-conformal large offwhite eyes and two actual native blinking skin joints, small nose and fine curved whiskers. Original slender quadruped, hock joints, long curve tail and four native performances retained.',referenceImages=['https://www.ghibli.jp/gallery/majo011.jpg','https://www.ghibli.jp/gallery/majo014.jpg','https://www.ghibli.jp/gallery/majo025.jpg'],remaining=['H source front/back/side/face and native greet/blink views pending','Native blink and new skull silhouette require actual visual review before integration'],userApproved=False,runtimeIntegrated=False)
 layout={'schemaVersion':1,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(target),'characters':[row],'characterAssetIds':['parade-cast-h-'+args.batch],'modelOnly':True,'requiresOriginalServiceDefinition':True,'reviewStatus':'H actual anatomy replacement pending visual review and rework','userApproved':False,'runtimeIntegrated':False,'readOnlyParent':{'source':parent['source'],'sourceSha256':parent['sourceSha256']},'sourceCredits':parent.get('sourceCredits',[])};write(OUT/'layout.json',layout);write(OUT/'report.json',{'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':target.stat().st_size,'userApproved':False});print('H_JIJI_SOURCE',layout['sourceSha256'],layout['runtimeSha256'],target.stat().st_size,flush=True)


if __name__=='__main__':build()
