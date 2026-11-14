"""H Totoro family, individually fitted calm faces and actual native ear/blink rigs.
Retain read-only G bodies and original painted belly/short-foot/tail anatomy.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--batch',default='forest-totoro-family-01');p.add_argument('--characters',default='totoro,totoro-small');args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_totoro_util',ROOT/'tools/world-v1-build-cast-detail-g-forest-human.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
A=G.A;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;A.TARGET=OUT;TAU=math.tau
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def meshes():return[o for o in A.CTX['root'].children_recursive if o.type=='MESH']


def character(row,parent):
 id=row['id'];small=id=='totoro-small';prefix='C_'+id.replace('-','_')+'_'
 with bpy.data.libraries.load(str(ROOT/parent['source']),link=False)as(src,dst):dst.objects=[n for n in src.objects if n.startswith(id+'__')or n.startswith(row['characterRoot'])]
 for o in dst.objects:
  if o and o.name not in bpy.context.scene.objects:bpy.context.scene.collection.objects.link(o)
 root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']];A.CTX.clear();A.CTX.update(id=id,root=root,rig=rig,prefix=prefix,defs=[]);A.PARTS[:]=meshes();A.M.clear();rig.animation_data.action=None
 for track in rig.animation_data.nla_tracks:track.mute=True
 for b in rig.pose.bones:b.location=(0,0,0);b.rotation_euler=(0,0,0);b.scale=(1,1,1)
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update();s=rig.data.bones[prefix+'Head'].tail_local.z/1.75
 def sc(p):return tuple(v*s for v in p)
 coat=next(m for o in meshes()for m in o.data.materials if('small_totoro_white'if small else'totoro_fur')in m.name)
 for o in list(meshes()):
  if any(k in o.name.lower()for k in['round eye','eye white','pupil','small dark nose','closed ivory smile','tooth subtle','long whisker','silhouette fur tuft']):
   if o in A.PARTS:A.PARTS.remove(o)
   bpy.data.objects.remove(o,do_unlink=True)
 body=max((o for o in meshes()if coat in list(o.data.materials)),key=lambda o:len(o.data.vertices))
 def surface(x,z):
  hit,p,n,index=body.ray_cast(Vector((x,3*s,z)),Vector((0,-1,0)))
  if not hit:raise RuntimeError('Authored face features must follow the actual Totoro body')
  return p.y
 white=G.mat('H_'+id+'_natural_nonemissive_eye_white',(.80,.81,.73),.76,'solid');ink=G.mat('H_'+id+'_deep_nonemissive_eye',(.006,.009,.010),.55,'solid');nose=G.mat('H_'+id+'_sculpted_nose',(.022,.028,.029),.60,'skin');mouth=G.mat('H_'+id+'_quiet_calm_mouth',(.22,.11,.12),.87,'skin')
 bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for sign,side in[(1,'L'),(-1,'R')]:
  x=sign*.25*s;z=1.52*s;b=rig.data.edit_bones.new(prefix+'H_Blink_'+side);b.head=(x,surface(x,z),z);b.tail=(x,surface(x,z),z+.06*s);b.parent=rig.data.edit_bones[prefix+'Head']
  b=rig.data.edit_bones.new(prefix+'H_Ear_'+side);b.head=sc((sign*.28,0,1.65));b.tail=sc((sign*.36,.01,2.15));b.parent=rig.data.edit_bones[prefix+'Head']
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 for o in meshes():
  head=o.vertex_groups.get(prefix+'Head')
  if not head:continue
  for sign,side in[(1,'L'),(-1,'R')]:
   ear=o.vertex_groups.get(prefix+'H_Ear_'+side)or o.vertex_groups.new(name=prefix+'H_Ear_'+side)
   for v in o.data.vertices:
    if v.co.z<1.66*s or v.co.x*sign<.15*s:continue
    entry=next((g for g in v.groups if g.group==head.index),None)
    if not entry:continue
    t=max(0,min(1,(v.co.z/s-1.66)/.18));w=entry.weight;head.add([v.index],w*(1-t),'REPLACE');ear.add([v.index],w*t,'REPLACE')
 for sign,side in[(1,'L'),(-1,'R')]:
  cx=sign*.25*s;cz=1.52*s;v=[];f=[];rings=14;steps=80;wx=.073*s;hz=(.080 if not small else .077)*s
  for i in range(rings+1):
   r=i/rings
   for j in range(steps):a=j/steps*TAU;x=cx+wx*math.cos(a)*r;z=cz+hz*math.sin(a)*r;v.append((x,surface(x,z)+(.0015+.0015*(1-r*r))*s,z))
  for i in range(rings):
   for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;f.append((a,b,b+steps,a+steps))
  A.mesh('H actual skull fitted broad calm eye '+side,v,f,white,'H_Blink_'+side);A.orb('H natural dark pupil '+side,(cx-.004*s,surface(cx-.004*s,cz)+.005*s,cz),(.025*s,.0018*s,.027*s),ink,'H_Blink_'+side,48,28)
  if not small:
   for j in range(3):
    x=sign*.38*s;z=(1.36-j*.070)*s;A.tube('H fine swept graduated whisker '+side+str(j),[(x,surface(x,z)+.002*s,z),sc((sign*.66,.33,1.38-j*.085)),sc((sign*(.92-j*.020),.31,1.46-j*.12))],[.0048*s,.0038*s,.0008*s],ink,'Head',12,10)
 # Broad rounded nose bridge with two small nostril shadows replaces a
 # featureless black bead. The small spirit retains its own tiny button nose.
 if small:A.orb('H small white spirit tiny nose',sc((0,.373,1.39)),sc((.030,.013,.015)),nose,'Head',48,28)
 else:
  prof=[]
  for z,rx,ry in[(1.357,.018,.013),(1.378,.068,.031),(1.405,.082,.036),(1.432,.070,.027),(1.447,.022,.010)]:prof.append((z*s,rx*s,ry*s,surface(0,z*s)+.012*s))
  A.loft('H sculpted broad soft nasal bridge and lower alae',prof,nose,'Head',sides=80)
  for sign in[-1,1]:A.orb('H small recessed nostril '+str(sign),sc((sign*.033,surface(sign*.033*s,1.385*s)/s+.042,1.385)),sc((.012,.0015,.007)),ink,'Head',32,20)
  cz=1.260*s;v=[];f=[]
  for i in range(13):
   r=i/12
   for j in range(64):a=j/64*TAU;x=.028*s*math.cos(a)*r;z=cz+.014*s*math.sin(a)*r;v.append((x,surface(x,z)+.0015*s,z))
  for i in range(12):
   for j in range(64):a=i*64+j;b=i*64+(j+1)%64;f.append((a,b,b+64,a+64))
  A.mesh('H tiny calm mouth observed in official totoro042',v,f,mouth,'Head')
 # The broad body/painted belly stays source-specific. Author short 3D fur
 # clumps only at its true silhouette, not pale flat triangles near the eyes.
 if not small:
  tuft=G.mat('H_totoro_uniform_gray_silhouette_fur',(.32,.34,.33),.94,'hair')
  for j in range(88):
   a=j*2.39996323;z=(.32+(j%17)/16*1.30)*s
   if math.sin(a)>.1:continue
   rx=float(G.np.interp(z/s,[.32,.53,.90,1.22,1.52,1.72],[.58,.67,.70,.65,.52,.36]))*s;ry=rx*.71;p=Vector((rx*math.cos(a),ry*math.sin(a),z));n=Vector((math.cos(a),math.sin(a),.15)).normalized();t=Vector((-math.sin(a),math.cos(a),0));G.lock('H short rooted actual silhouette fur clump '+str(j),[tuple(p-t*.008*s),tuple(p+n*.009*s+Vector((0,0,.010*s))),tuple(p+n*.010*s+Vector((0,0,.024*s)))],[.002*s,.006*s,.0004*s],[.001*s,.003*s,.0002*s],tuft,'Head'if z>1.30*s else'Spine',20)
 for label,name in row['clips'].items():
  action=bpy.data.actions[name];rig.animation_data.action=action;lo,hi=action.frame_range
  for frame in range(round(lo),round(hi)+1):
   u=(frame-lo)/max(1,hi-lo);phase=u*TAU;env=math.sin(u*math.pi)**2;blink=math.exp(-((u-.33)/.022)**2)
   for sign,side in[(1,'L'),(-1,'R')]:
    b=rig.pose.bones[prefix+'H_Blink_'+side];b.scale=(1,1-.94*blink,1);b.keyframe_insert('scale',frame=frame,group=b.name);b=rig.pose.bones[prefix+'H_Ear_'+side];b.rotation_mode='XYZ';b.rotation_euler=(.08*env if label=='greet'else.025*math.sin(phase+.4*sign),0,.02*sign*math.sin(phase));b.keyframe_insert('rotation_euler',frame=frame,group=b.name)
 rig.animation_data.action=None;row.update(specificRevision='H actual skull-conforming calm eyes and native blink skin joints, rounded nasal bridge/alae, fine swept whiskers and small calm film-reference mouth; real ear joints redistribute existing fused anatomy and smoothly perk in native greet/parade. Large Totoro receives rooted three-dimensional silhouette fur; small white spirit retains distinct original scale, feet and coat, not a recolour.',referenceImages=['https://www.ghibli.jp/gallery/totoro019.jpg','https://www.ghibli.jp/gallery/totoro030.jpg','https://www.ghibli.jp/gallery/totoro042.jpg'],remaining=['H actual source multi-angle/native ear and blink views pending; not original-fidelity accepted','Dense fur shading and individual face expression still require original-film source comparison'],userApproved=False,runtimeIntegrated=False);return row,root


def build():
 assert not(OUT/'editable.blend').exists(),'New H revision required';(OUT/'textures').mkdir(parents=True);parent=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/forest-creature-repairs-02/layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/parent['source'])==parent['sourceSha256'];ids=args.characters.split(',');assert set(ids)<=set(['totoro','totoro-small']);bpy.ops.wm.read_factory_settings(use_empty=True);rows=[];roots=[]
 for id in ids:row,root=character(next(r for r in parent['characters']if r['id']==id),parent);rows.append(row);roots.append(root)
 for image in bpy.data.images:
  if image.type!='RENDER_RESULT':
   destination=OUT/'textures'/(image.name+'.png')
   if image.packed_file:destination.write_bytes(image.packed_file.data)
   image.filepath_raw=str(destination)
 for root in roots:
  for o in root.children_recursive:
   if o.type=='MESH':o.data.validate(verbose=True,clean_customdata=False);o.data.update()
 source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));A.merge_runtime(roots);bpy.ops.object.select_all(action='DESELECT')
 for root in roots:
  for o in[root,*root.children_recursive]:o.select_set(True)
 runtime=OUT/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(runtime),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False);layout={'schemaVersion':1,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(runtime),'characters':rows,'characterAssetIds':['parade-cast-h-'+args.batch],'modelOnly':True,'requiresOriginalServiceDefinition':True,'reviewStatus':'H actual face/ear rig source pending source views and visual rework','userApproved':False,'runtimeIntegrated':False,'readOnlyParent':{'source':parent['source'],'sourceSha256':parent['sourceSha256']},'sourceCredits':parent.get('sourceCredits',[])};write(OUT/'layout.json',layout);write(OUT/'report.json',{'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':runtime.stat().st_size,'userApproved':False});print('H_TOTORO_SOURCE',layout['sourceSha256'],layout['runtimeSha256'],runtime.stat().st_size,flush=True)


if __name__=='__main__':build()
