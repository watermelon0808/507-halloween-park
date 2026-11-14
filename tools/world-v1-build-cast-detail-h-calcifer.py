"""H Calcifer, modelled from the actually viewed official howl012 still.

A continuous asymmetric three-dimensional flame envelope replaces separate
gold pillars. Its gradient is original UV painting; the reference is not
projected into the model. Preserve four native actions and real tip joints.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
import numpy as np
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--batch',default='forest-calcifer-01');args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_calcifer_util',ROOT/'tools/world-v1-build-cast-detail-g-forest-human.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
A=G.A;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;A.TARGET=OUT;TAU=math.tau
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def meshes():return[o for o in A.CTX['root'].children_recursive if o.type=='MESH']


def build():
 assert not(OUT/'editable.blend').exists(),'New H revision required';(OUT/'textures').mkdir(parents=True);parent=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/forest-creature-repairs-02/layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/parent['source'])==parent['sourceSha256'];row=next(r for r in parent['characters']if r['id']=='calcifer');bpy.ops.wm.read_factory_settings(use_empty=True)
 with bpy.data.libraries.load(str(ROOT/parent['source']),link=False)as(src,dst):dst.objects=[n for n in src.objects if n.startswith('calcifer__')or n.startswith(row['characterRoot'])]
 for o in dst.objects:
  if o and o.name not in bpy.context.scene.objects:bpy.context.scene.collection.objects.link(o)
 root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']];A.CTX.clear();A.CTX.update(id='calcifer',root=root,rig=rig,prefix='C_calcifer_',defs=[]);A.PARTS[:]=meshes();A.M.clear();rig.animation_data.action=None
 for track in rig.animation_data.nla_tracks:track.mute=True
 for b in rig.pose.bones:b.location=(0,0,0);b.rotation_euler=(0,0,0);b.scale=(1,1,1)
 for o in list(meshes()):bpy.data.objects.remove(o,do_unlink=True)
 A.PARTS.clear();bpy.context.scene.frame_set(0);bpy.context.view_layer.update();fire=A.material('H_calcifer_orange_flame',(.97,.22,.015),.78,.30);heat=A.material('H_calcifer_inner_heat',(.98,.59,.030),.73,.38);white=A.material('H_calcifer_nonemissive_cream_eye',(.79,.79,.69),.73);ink=A.material('H_calcifer_nonemissive_dark_pupil',(.008,.006,.004),.75);mouth=A.material('H_calcifer_nonemissive_mouth_cavity',(.24,.021,.010),.84);wood=A.material('H_calcifer_charred_wood',(.055,.028,.013),.96);cutwood=A.material('H_calcifer_log_cut_surface',(.125,.063,.025),.96)
 prof=[(.145,.080,.058,0),(.200,.220,.097,0),(.320,.335,.138,0),(.490,.326,.143,0),(.660,.265,.116,0),(.800,.185,.084,0),(.910,.095,.044,-.005),(.990,.018,.012,-.012),(1.015,.001,.001,-.012)]
 def weight(p):
  z=p[2];t=max(0,min(.85,(z-.58)/.43));j=min(2,max(0,round(p[0]/.18)+1));return{'Head':1-t,'G_FlameTip_'+str(j):t}
 A.loft('H continuous broad asymmetric living flame envelope',prof,fire,'Head',sides=112,weight=weight)
 for j,points in enumerate([
  [(-.237,-.008,.650),(-.286,-.004,.797),(-.248,.002,.925),(-.184,.004,.947)],
  [(.140,-.008,.764),(.186,-.004,.895),(.157,.003,1.030),(.119,.006,1.050)],
  [(.252,-.006,.573),(.298,.005,.705),(.266,.010,.830),(.215,.005,.850)],
 ]):
  obj=A.tube('H swept flame border tongue '+str(j),points,[.073,.060,.030,.001],fire,'G_FlameTip_'+str(j),40,12)
 fused=A.fuse_parts(fire,.0030)
 # Paint the luminous core into this same full volume; separate opaque
 # vertical yellow tubes previously obscured the characteristic face.
 for loop in fused.data.loops:
  v=fused.data.vertices[loop.vertex_index].co;fused.data.uv_layers.active.data[loop.index].uv=((math.atan2(v.y,v.x)/TAU)%1,v.z/1.07)
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);a=u*TAU;z=v*1.07;rx=np.interp(z,[p[0]for p in prof],[p[1]for p in prof]);x=rx*np.cos(a);front=np.maximum(0,np.sin(a));core=np.clip(1-((x/.29)**2+((z-.43)/.46)**2),0,1)*front**.12;core=np.clip(core*1.5,0,1);ripple=.020*np.sin(z*TAU*17+u*TAU*3)*front;core=np.clip(core+ripple,0,1);rgba=np.ones((size,size,4),np.float32)
 for k,(outer,inner)in enumerate(zip((.96,.135,.008),(.99,.60,.025))):rgba[:,:,k]=outer*(1-core)+inner*core
 image=next(n.image for n in fire.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'))
 if image.packed_file:image.unpack(method='REMOVE')
 image.scale(size,size);image.pixels.foreach_set(rgba.ravel());image.save();image.pack();bs=fire.node_tree.nodes.get('Principled BSDF');tex=next(n for n in fire.node_tree.nodes if n.type=='TEX_IMAGE'and n.image==image);fire.node_tree.links.new(tex.outputs['Color'],bs.inputs['Emission Color'])
 def surface(x,z):
  hit,p,n,index=fused.ray_cast(Vector((x,2,z)),Vector((0,-1,0)))
  if not hit:raise RuntimeError('Fire face must conform to its actual three-dimensional body')
  return p.y
 for sign,side in[(-1,'R'),(1,'L')]:
  cx=sign*.127;cz=.646+(0 if side=='R'else .010);vv=[];ff=[];rings=16;steps=80
  for i in range(rings+1):
   r=i/rings
   for j in range(steps):
    a=j/steps*TAU;irregular=1+.035*math.sin(a*3+.7*sign)+.018*math.cos(a*5);x=cx+.063*math.cos(a)*r*irregular;z=cz+.068*math.sin(a)*r*irregular;vv.append((x,surface(x,z)+.0012+.0012*(1-r*r),z))
  for i in range(rings):
   for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;ff.append((a,b,b+steps,a+steps))
  A.mesh('H irregular original broad cream fire eye '+side,vv,ff,white,'Head');A.orb('H quiet small dark fire pupil '+side,(cx-.004,surface(cx-.004,cz)+.0038,cz),(.019,.0017,.021),ink,'Head',48,28)
  points=[(sign*.264,.028,.480),(sign*.339,.035,.546),(sign*.433,.038,.627),(sign*.485,.041,.674)];A.tube('H continuous tapering fire arm '+side,points,[.064,.050,.030,.0015],heat,'Arm_'+side,40,10)
  for j in range(3):A.tube('H swept separate fire fingertip '+side+str(j),[(sign*.415,.039,.615),(sign*(.465+j*.024),.041,.661+(j-1)*.035),(sign*(.485+j*.032),.044,.684+(j-1)*.044)],[.019,.011,.0008],heat,'Arm_'+side,20,8)
 vv=[];ff=[];steps=112;rings=20
 for i in range(rings+1):
  r=i/rings
  for j in range(steps):a=j/steps*TAU;x=.177*math.cos(a)*r;z=.419+.046*math.sin(a)*r*(.70+.45*abs(math.cos(a)));vv.append((x,surface(x,z)+.0010+.0010*(1-r*r),z))
 for i in range(rings):
  for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;ff.append((a,b,b+steps,a+steps))
 A.mesh('H true curved expressive bean shaped mouth surface',vv,ff,mouth,'Head')
 for j in range(3):
  cy=-.085+j*.083;A.tube('H actual charred ember log '+str(j),[(-.355,cy,.075),(-.12,cy+.012,.077),(.12,cy+.002,.073),(.355,cy+.020,.075)],[.061,.064,.061,.056],wood,'Root',40,8)
  for sign in[-1,1]:
   verts=[(sign*.356,cy+.020,.075)];faces=[]
   for k in range(65):a=k/64*TAU;verts.append((sign*.357,cy+.020+.054*math.cos(a),.075+.054*math.sin(a)))
   for k in range(64):faces.append((0,k+1,k+2))
   A.mesh('H exposed three dimensional burnt log end '+str(j)+str(sign),verts,faces,cutwood,'Root')
   for radius in[.014,.030,.043]:A.tube('H actual log growth ring '+str(j)+str(sign)+str(radius),[(sign*.358,cy+.020+radius*math.cos(k/64*TAU),.075+radius*math.sin(k/64*TAU))for k in range(65)],.0007,wood,'Root',8,1)
  for k in range(5):
   a=k/5*TAU;A.tube('H actual uneven charred bark fissure '+str(j)+str(k),[(-.34,cy+.055*math.cos(a),.075+.055*math.sin(a)),(-.1,cy+.012+.060*math.cos(a+.06),.075+.060*math.sin(a+.06)),(.32,cy+.02+.054*math.cos(a),.075+.054*math.sin(a))],.0012,cutwood,'Root',8,6)
 for image in bpy.data.images:
  if image.type!='RENDER_RESULT':
   destination=OUT/'textures'/(image.name+'.png')
   if image.packed_file:destination.write_bytes(image.packed_file.data)
   image.filepath_raw=str(destination)
 for obj in meshes():obj.data.validate(verbose=True,clean_customdata=False);obj.data.update()
 source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));A.merge_runtime([root]);bpy.ops.object.select_all(action='DESELECT')
 for o in[root,*root.children_recursive]:o.select_set(True)
 runtime=OUT/'character.glb';bpy.ops.export_scene.gltf(filepath=str(runtime),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False)
 row.update(specificRevision='H official howl012 reference: new continuous asymmetric broad living flame silhouette and swept lobes, original UV warm core gradient instead of opaque gold pillars; actual asymmetric cream eyes and dark pupils, bean-shaped conformal mouth, swept tapered arms/fingers and charred logs with full end grain and bark fissures. Original four native roles and three genuinely weighted flame tip joints retained.',referenceImages=['https://www.ghibli.jp/gallery/howl012.jpg'],remaining=['Exact H source multi-angle and action views pending; original likeness not approved','Flame emission is restrained model material only, not a claim of complete cinematic fire simulation'],userApproved=False,runtimeIntegrated=False)
 layout={'schemaVersion':1,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(runtime),'characters':[row],'characterAssetIds':['parade-cast-h-'+args.batch],'modelOnly':True,'requiresOriginalServiceDefinition':True,'reviewStatus':'H actual flame topology pending source views and visual rework','userApproved':False,'runtimeIntegrated':False,'readOnlyParent':{'source':parent['source'],'sourceSha256':parent['sourceSha256']},'sourceCredits':parent.get('sourceCredits',[])};write(OUT/'layout.json',layout);write(OUT/'report.json',{'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':runtime.stat().st_size,'userApproved':False});print('H_CALCIFER_SOURCE',layout['sourceSha256'],layout['runtimeSha256'],runtime.stat().st_size,flush=True)


if __name__=='__main__':build()
