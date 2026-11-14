"""H Howl: actual narrow facial sculpture and layered blonde bob from official stills.
Preserves selected G diamond cape, shirt, articulated hands and four clips.
"""
from pathlib import Path
import argparse,bpy,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];p=argparse.ArgumentParser();p.add_argument('--batch',default='forest-howl-01');args=p.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
saved=sys.argv;sys.argv=[sys.argv[0]];spec=importlib.util.spec_from_file_location('_h_howl_util',ROOT/'tools/world-v1-build-cast-detail-g-forest-human.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=saved
A=G.A;OUT=ROOT/'assets/production/world-v1/cast-detail-h'/args.batch;A.TARGET=OUT;TAU=math.tau;BASE_SURFACE=G.facial_surface
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def meshes():return[o for o in A.CTX['root'].children_recursive if o.type=='MESH']


def facial_surface(d,head,x,z):
 y=BASE_SURFACE(d,head,x,z);rel=(z-head)/d['rz'];rx=G.face_width(d,rel);ry=float(G.np.interp(rel,[-1,-.72,-.3,.20,.72,1],[.042,.073,.088,d['ry'],.070,.008]));oval=max(.001,1-(x/max(.002,rx))**2)
 return y+ry*(oval**.47-oval**.23)+.0025*math.exp(-((abs(x)-.066)/.026)**2-((rel+.22)/.21)**2)
G.facial_surface=facial_surface


def ribbon(name,points,widths,depths,mat,bone='Head',rows=40):
 ps=[Vector(p)for p in points];v=[];f=[];uv=[];previous=None;sides=16
 def evaluate(q):
  at=min(len(ps)-2,int(q*(len(ps)-1)));t=q*(len(ps)-1)-at;a,b,c,d=[ps[k]for k in[max(0,at-1),at,at+1,min(len(ps)-1,at+2)]];return .5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t)
 for i in range(rows+1):
  u=i/rows;p=evaluate(u);axis=(evaluate(min(1,u+.001))-evaluate(max(0,u-.001))).normalized();ref=Vector((0,0,1))if abs(axis.z)<.94 else Vector((0,1,0));side=(previous-axis*previous.dot(axis)).normalized()if previous is not None else axis.cross(ref).normalized();normal=axis.cross(side).normalized();previous=side;w=float(G.np.interp(u,G.np.linspace(0,1,len(widths)),widths));depth=float(G.np.interp(u,G.np.linspace(0,1,len(depths)),depths))
  for j in range(sides):a=j/sides*TAU;v.append(tuple(p+side*(w*math.cos(a))+normal*(depth*math.sin(a))));uv.append((j/sides,u))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);return A.mesh(name,v,f,mat,bone,uv)


def build():
 assert not(OUT/'editable.blend').exists(),'New H revision required';(OUT/'textures').mkdir(parents=True);parent=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/forest-armhole-07/layout.json').read_text(encoding='utf-8'));assert A.sha(ROOT/parent['source'])==parent['sourceSha256'];row=next(r for r in parent['characters']if r['id']=='howl');bpy.ops.wm.read_factory_settings(use_empty=True)
 with bpy.data.libraries.load(str(ROOT/parent['source']),link=False)as(src,dst):dst.objects=[n for n in src.objects if n.startswith('howl__')or n.startswith(row['characterRoot'])]
 for o in dst.objects:
  if o and o.name not in bpy.context.scene.objects:bpy.context.scene.collection.objects.link(o)
 root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']];prefix='C_howl_';A.CTX.clear();A.CTX.update(id='howl',root=root,rig=rig,prefix=prefix,defs=[]);A.PARTS[:]=meshes();A.M.clear();rig.animation_data.action=None
 for track in rig.animation_data.nla_tracks:track.mute=True
 for b in rig.pose.bones:b.location=(0,0,0);b.rotation_euler=(0,0,0);b.scale=(1,1,1)
 bpy.context.scene.frame_set(0);bpy.context.view_layer.update();head=bpy.data.objects[row['headSocket']].matrix_world.translation.z
 for o in list(meshes()):
  names=[m.name.lower()for m in o.data.materials]
  if any(any(k in n for k in['g_howl_face','g_howl_hair','g_warm_eye','g_howl_iris','g_pupil','g_howl_eyelash','g_howl_skin_creases','g_howl_natural_lip','fine_hair_grooves'])for n in names):
   if o in A.PARTS:A.PARTS.remove(o)
   bpy.data.objects.remove(o,do_unlink=True)
 d=G.SPECS['howl'];d.update(rx=.098,rz=.158,ry=.083,jaw=.064,chin=.017,eye=(.027,.011,.0085),eyeX=.043,eyeZ=.012,nose=.024,noseWidth=.013,cheek=.004,iris=(.12,.32,.45),skin=(.80,.63,.46));G.build_face(row,head);hair=G.mat('H_howl_layered_muted_blonde',(.64,.49,.21),.73,'hair')
 v=[];f=[];uv=[];rows=80;sides=128
 for i in range(rows+1):
  for j in range(sides):
   a=j/sides*TAU;front=max(0,math.cos(a));edge=.060+.015*math.sin(a*2+.3);end=math.acos(edge/(d['rz']+.016))if front>.15 else 2.93;phi=.0002+(end-.0002)*i/rows;c=math.cos(phi);z=head+(d['rz']+.018)*c-.050*max(0,-c)**1.5;rel=(z-head)/d['rz'];rx=(d['rx']+.014)*math.sin(phi)if rel>.2 else G.face_width(d,max(-.99,rel))+.015;ry=(d['ry']+.020)*math.sin(phi)if rel>.2 else .091;wave=.0016*math.sin(a*19+phi*2)*math.sin(phi);v.append(((rx+wave)*math.sin(a),(ry+wave)*math.cos(a)-.006,z));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 cap=A.mesh('H continuous long swept blonde crown and bob envelope',v,f,hair,'Head',uv);solid=cap.modifiers.new('H genuine thin hair surface edge','SOLIDIFY');solid.thickness=.002;solid.offset=-1;bpy.context.view_layer.objects.active=cap;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
 for j,(x,end)in enumerate([(-.082,-.135),(-.059,-.042),(-.035,.032),(-.010,-.012),(.018,.029),(.044,.033),(.069,-.065),(.091,-.151)]):
  points=[]
  for k in range(6):
   u=k/5;xx=x+.016*math.sin(u*math.pi)*(1 if x<0 else-1);z=head+.129*(1-u)+end*u;hit,p,n,index=cap.ray_cast(Vector((xx,1,z)),Vector((0,-1,0)));y=p.y if hit else facial_surface(d,head,xx,z);points.append((xx,y+.003,z))
  ribbon('H swept layered pointed blonde fringe '+str(j),points,[.002,.010,.011,.0005],[.001,.0033,.003,.0003],hair,'Head',48)
 for sign,side in[(1,'L'),(-1,'R')]:
  for j in range(7):
   a=sign*(1.03+j*.15);points=[]
   for k in range(7):u=k/6;z=head+.105-u*(.304+j*.003);width=.110+.016*math.sin(u*math.pi);x=width*math.sin(a)+sign*.004*math.sin(u*math.pi*1.6+j);y=.089*math.cos(a)-.010+.009*math.sin(u*math.pi);points.append((x,y,z))
   ribbon('H actual long soft layered bob side '+side+str(j),points,[.001,.013,.011,.0006],[.001,.004,.003,.0003],hair,'Head',48)
 for image in bpy.data.images:
  if image.type!='RENDER_RESULT':
   destination=OUT/'textures'/(image.name+'.png')
   if image.packed_file:destination.write_bytes(image.packed_file.data)
   image.filepath_raw=str(destination)
 for o in meshes():o.data.validate(verbose=True,clean_customdata=False);o.data.update()
 source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));A.merge_runtime([root]);bpy.ops.object.select_all(action='DESELECT')
 for o in[root,*root.children_recursive]:o.select_set(True)
 runtime=OUT/'character.glb';bpy.ops.export_scene.gltf(filepath=str(runtime),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False);row.update(specificRevision='H official howl005/014 reference: reconstructed narrow rounded three-dimensional facial cross section, pointed adult jaw, restrained low nose and long blue eyes; continuous layered blonde crown/back bob and separately swept flattened hair volumes replace flat side boards. Selected original diamond cape, linen collar, hands, clothing seams and all four native clips retained.',referenceImages=['https://www.ghibli.jp/gallery/howl005.jpg','https://www.ghibli.jp/gallery/howl014.jpg'],remaining=['Actual H front/back/side/face and greet views pending; not integration eligible until a visual revision','Individual collar/cape contact and partially covered original-reference eye require actual image comparison'],userApproved=False,runtimeIntegrated=False)
 layout={'schemaVersion':1,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(runtime),'characters':[row],'characterAssetIds':['parade-cast-h-'+args.batch],'modelOnly':True,'requiresOriginalServiceDefinition':True,'reviewStatus':'H individual film-reference face/hair source pending actual source review and rework','userApproved':False,'runtimeIntegrated':False,'readOnlyParent':{'source':parent['source'],'sourceSha256':parent['sourceSha256']},'sourceCredits':parent.get('sourceCredits',[])};write(OUT/'layout.json',layout);write(OUT/'report.json',{'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':runtime.stat().st_size,'userApproved':False});print('H_HOWL_SOURCE',layout['sourceSha256'],layout['runtimeSha256'],runtime.stat().st_size,flush=True)


if __name__=='__main__':build()
