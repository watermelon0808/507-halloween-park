"""Furnish five existing walk-in rooms and author two genuinely open buildings.
The original seven regional sources remain untouched.
"""
from pathlib import Path
import bpy,bmesh,sys,json,math,hashlib,shutil,struct,argparse
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C
from world_v1_common_support import runtime_textures
OUT=ROOT/'assets/production/world-v1/interiors-f';TAU=math.tau
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--regions',nargs='+');P.add_argument('--exteriors',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def native(p):return(p['x'],-p['z'],p['y'])

class Kit(RegionKit):
 def __init__(self):
  self.id='interiors-f';self.out=OUT;self.origin=Vector((0,0,0));self.frames=[Matrix.Identity(4)];self.col=bpy.data.collections.new('SEVEN_WALK_IN_INTERIORS_EDITABLE');bpy.context.scene.collection.children.link(self.col);self.active=self.col;self.library=None;self.objects=[];self.solids=[];self.surfaces=[];self.markers=[];self.lights=[];self.features=[];self.paths=[];self.roots={};self.root=None
  self.mat=C.make_materials(prefer_baked=True)
  for key,color in[('wind',(.31,.51,.69)),('pearl',(.14,.55,.57)),('ember',(.72,.23,.055)),('leaf',(.27,.52,.23)),('arcane',(.48,.27,.70)),('tea',(.82,.45,.18)),('seal',(.63,.20,.39))]:self.mat[key]=C.pbr('INTERIOR_'+key.upper()+'_GLOW',color,.45,emission=.7)
 def root_at(self,name,p=(0,0,0),parent=None):
  o=bpy.data.objects.new(name,None);self.col.objects.link(o);o.matrix_world=Matrix.Translation(Vector(p));matrix=o.matrix_world.copy()
  if parent:o.parent=parent;o.matrix_world=matrix
  o['runtime_no_batch']=True;self.roots[name]=o;return o
 def mesh(self,*a,**kw):
  o=super().mesh(*a,**kw);matrix=o.matrix_world.copy();o.parent=self.root;o.matrix_world=matrix;o['roomRoot']=self.root.name;o['runtime_camera_occluder']=True;return o
 def text3d(self,text,p,size=.24,mat='ivory'):
  font_path=Path('C:/Windows/Fonts/msyh.ttc');font=bpy.data.fonts.load(str(font_path))if font_path.exists()else None;curve=bpy.data.curves.new('Physical Chinese room inscription','FONT');curve.body=text;curve.size=size;curve.align_x='CENTER';curve.extrude=.004;curve.bevel_depth=0;curve.resolution_u=3
  if font:curve.font=font
  obj=bpy.data.objects.new('Engraved '+text,curve);self.col.objects.link(obj);obj.location=self.point(p);obj.rotation_euler=(math.pi/2,0,0);obj.data.materials.append(self.mat[mat]);bpy.context.view_layer.objects.active=obj;obj.select_set(True);bpy.ops.object.convert(target='MESH');obj=bpy.context.object;matrix=obj.matrix_world.copy();obj.parent=self.root;obj.matrix_world=matrix;obj['roomRoot']=self.root.name;obj['runtime_camera_occluder']=False;C.uv_project(obj,2);self.objects.append(obj);obj.select_set(False);return obj
 def plaque(self,title,brief,p):
  self.box('Joined beveled mechanism instruction panel',(p[0],p[1],p[2]+.25),(3.2,.12,.68),'wood_dark',.04);self.text3d(title,(p[0],p[1]-.075,p[2]+.31),.24);self.text3d(brief,(p[0],p[1]-.075,p[2]+.03),.115)
 def stool(self,p,mat='wood'):
  self.lathe('Concave carved sitting stool',(*p[:2],p[2]+.7),[(.42,0),(.46,.12),(.40,.18)],mat,24)
  for j in range(3):a=j*TAU/3;self.tube('Stool splayed turned leg',[(p[0]+.32*math.cos(a),p[1]+.32*math.sin(a),p[2]),(p[0]+.23*math.cos(a),p[1]+.23*math.sin(a),p[2]+.76)],.065,'wood_dark',8)
 def table(self,p,w=3,d=1.7):
  self.box('Carved table top with eased physical edge',(p[0],p[1],p[2]+.98),(w,d,.18),'wood',.05)
  for x in[-1,1]:
   for y in[-1,1]:self.lathe('Turned solid table leg',(p[0]+x*(w/2-.2),p[1]+y*(d/2-.2),p[2]),[(.10,0),(.12,.12),(.065,.4),(.10,.75),(.09,.95)],'wood_dark',12)
 def disc(self,name,p,r,h,mat):return self.lathe(name,p,[(r,0),(r,h)],mat,32)

def new_room(k,room):
 p=native(room['room']);x,n,z=p;k.root=k.root_at('INDOOR_'+room['id'].upper()+'_BUILDING');w=9;d=10;h=4.8
 k.deck('Interior real bearing floor',(x,n,z+.08),w,d,'paving',.28)
 for side in[-1,1]:k.box('Returned side wall with true inner face',(x+side*(w/2-.18),n,z+h/2),(.36,d,h),'wood_dark'if room['id']=='sky'else'stone_dark',.035,True)
 k.box('Returned rear wall',(x,n+d/2-.18,z+h/2),(w,.36,h),'wood_dark'if room['id']=='sky'else'stone_dark',.04,True)
 for side in[-1,1]:k.box('Door side masonry leaving 2.8m real opening',(x+side*(w/4+.7),n-d/2+.18,z+h/2),(w/2-1.4,.36,h),'stone_dark',.04,True)
 k.box('Actual door lintel above clear head room',(x,n-d/2+.18,z+4.2),(2.8,.4,1.2),'wood',.04,True)
 k.arch('Walk-through deep door reveals',(x,n-d/2, z),2.8,3.65,.7,'bronze',.16,22,True)
 if room['id']=='sky':
  for y in[-5,-2.5,0,2.5,5]:
   pts=[(x-4.65,n+y,z+4.8)]+[(x-4.65*math.cos(i*math.pi/20),n+y,z+4.8+2.1*math.sin(i*math.pi/20))for i in range(21)]
   k.tube('Air harbor bowed roof timber rib',pts,.12,'wood',8)
  for j in range(20):
   a=j*math.pi/20;b=(j+1)*math.pi/20;k.mesh('Segmented navy canvas barrel roof',[(x-4.65*math.cos(t),n+y,z+4.8+2.1*math.sin(t))for t,y in[(a,-5.2),(b,-5.2),(b,5.2),(a,5.2)]],[(0,1,2,3)],'cloth')
  for side in[-1,1]:
   for y in[-3,0,3]:k.torus('Circular airfield bronze wall porthole',(x+side*4.53,n+y,z+2.8),.52,.075,'bronze','X',36,8)
  k.plaque('风向大厅','真实步入 · 稳定风标 · 起飞前的地面练习',(x,n-5.28,z+3.25))
 else:
  k.roof('Workshop ridged metal roof',(x,n,z+h),w+.8,d+.8,1.2,'iron')
  for side in[-1,1]:
   k.tube('Bent external coolant main',[(x+side*4.8,n-4,z+.4),(x+side*4.8,n+2,z+.4),(x+side*4.8,n+2,z+5.8),(x+side*3,n+2,z+5.8)],.17,'bronze',12)
   for yy in[-4,-2,0,2,4]:
    for zz in[.5,2,3.5]:k.disc('Riveted external wall fixing',(x+side*4.72,n+yy,z+zz),.055,.05,'bronze')
  k.lathe('Workshop capped pressure exhaust',(x+3.1,n+3,z+4),[(.6,0),(.6,2.8),(.75,2.9),(.75,3.2),(.4,3.3)],'iron',32)
  k.plaque('阀门工坊','真实步入 · 观察压力 · 绿色区间释放',(x,n-5.28,z+3.25))
 # Roof collider is high above the walking door rather than a solid room box.
 k.solids.append({'id':'indoor:'+room['id']+':ceiling','gameBounds':{'minX':x-w/2,'maxX':x+w/2,'minY':z+h,'maxY':z+h+.25,'minZ':-n-d/2,'maxZ':-n+d/2}})
 for side in[-1,1]:k.stool((x+side*2.9,n+1.6,z+.08))

def instrument(k,room):
 id=room['id'];p=native(room['console']);x,n,z=p;k.root=k.root_at('INDOOR_'+id.upper()+'_CONSOLE',p);color={'sky':'wind','ocean':'pearl','underground':'ember','forest':'leaf','academy':'arcane','ancient':'tea','anime':'seal'}[id]
 if id not in['ancient','forest']:k.lathe('Layered human-scale mechanism foundation',p,[(1.35,0),(1.35,.12),(1.15,.22),(.95,.35)],'stone_dark',40)
 if id=='sky':
  k.column('Wind compass fluted central pedestal',p,1.15,.24,'bronze');k.torus('Outer bronze armillary ring',(x,n,z+1.75),.8,.045,'bronze','Y',64,8);k.torus('Inner altitude ring',(x,n,z+1.75),.57,.035,color,'X',64,8)
  k.root=k.root_at('INDOOR_SKY_VANE',(x,n,z+1.75),k.root);k.tube('Tapered direction arrow shaft',[(x-.8,n,z+1.75),(x+.85,n,z+1.75)],.045,'bronze',8);k.mesh('Fletched compass direction arrow',[(x+.85,n,z+1.75),(x+.53,n-.19,z+1.75),(x+.53,n+.19,z+1.75),(x+.53,n,z+1.75+.14)],[(0,1,2),(0,2,3),(0,3,1),(1,3,2)],color)
 elif id=='ocean':
  for j in range(3):
   xx=x+(j-1)*1.1;k.root=k.root_at('INDOOR_OCEAN_SHELL_'+str(j),(xx,n,z+1),k.roots['INDOOR_OCEAN_CONSOLE']);k.lathe('Individual shell music pedestal',(xx,n,z+.25),[(.43,0),(.34,.6),(.48,.7)],'stone',28)
   for i in range(17):
    a=-math.pi/2+i*math.pi/16;pts=[(xx,n,z+1),(xx+.42*math.sin(a),n+.18,z+1.22+.35*math.cos(a)),(xx+.48*math.sin(a),n+.35,z+1.3+.46*math.cos(a))];k.tube('Scalloped musical clam shell rib',pts,.028,'bronze',6)
    if i<16:
     b=-math.pi/2+(i+1)*math.pi/16;k.mesh('Nacre curved shell fan',pts+[(xx+.48*math.sin(b),n+.35,z+1.3+.46*math.cos(b)),(xx+.42*math.sin(b),n+.18,z+1.22+.35*math.cos(b))],[(0,1,2,3,4)],color,True)
   k.disc('Touch-sensitive pearl note',(xx,n-.08,z+1),.19,.16,'ivory')
 elif id=='underground':
  k.lathe('Ribbed pressure kettle',p,[(.7,.3),(.85,.45),(.85,1.6),(.7,1.8),(.6,1.84)],'bronze',40)
  for h in[.55,.85,1.15,1.5]:k.torus('Pressure kettle external raised band',(x,n,z+h),.86,.035,'iron','Z',48,7)
  k.torus('Readable pressure gauge bezel',(x,n-.86,z+1.38),.45,.055,'ivory','Y',64,8)
  for j in range(21):a=-math.pi*.75+j/20*math.pi*1.5;k.tube('Gauge engraved tick mark',[(x+.34*math.sin(a),n-.93,z+1.38+.34*math.cos(a)),(x+.40*math.sin(a),n-.93,z+1.38+.40*math.cos(a))],.014,'leaf'if 12<=j<=16 else'ivory',5)
  k.root=k.root_at('INDOOR_UNDERGROUND_NEEDLE',(x,n-.95,z+1.38),k.root);k.tube('Physical pressure needle',[(x,n-.96,z+1.38),(x,n-.96,z+1.72)],.022,'ember',6)
 elif id=='forest':
  k.table(p,3.5,2);k.lathe('Carved leaf-shaped washing bowl',(x-.7,n,z+1.1),[(.50,0),(.63,.1),(.7,.22),(.62,.27),(.55,.12)],'wood',40)
  k.disc('Water at the inside of the washing tray',(x-.7,n,z+1.3),.56,.02,'pearl')
  for j in range(7):xx=x+.45+j*.11;k.tube('Fresh medicinal herb bundled stem',[(xx,n-.2,z+1.1),(xx+.07,n+.55,z+1.14)],.018,'wood',5);k.mesh('Herb paired pointed leaves',[(xx,n,z+1.1),(xx-.13,n+.13,z+1.14),(xx,n+.4,z+1.13),(xx+.15,n+.12,z+1.17)],[(0,1,2),(0,2,3)],color,True)
  for j in range(4):k.torus('Rolled clean care towel',(x+.5,n-.45,z+1.17+j*.015),.23-j*.035,.04,'ivory','X',28,8)
 elif id=='academy':
  k.column('Optical teaching prism pedestal',p,1.05,.26,'stone');k.torus('Engraved eight-position optical ring',(x,n,z+1.15),.75,.055,'bronze','Z',64,8)
  for j in range(8):a=j*TAU/8;k.box('Eight solid optical index marks',(x+.86*math.cos(a),n+.86*math.sin(a),z+1.15),(.1,.1,.06),'ivory',.01)
  k.root=k.root_at('INDOOR_ACADEMY_PRISM',(x,n,z+1.2),k.root);k.lathe('Faceted turning optical crystal',(x,n,z+1.2),[(.27,0),(.48,.5),(.27,1),(0,1.18)],color,6)
 elif id=='ancient':
  k.table(p,3.7,1.8);k.lathe('Ceramic tea pot round hollow body',(x,n+.1,z+1.1),[(.27,0),(.36,.12),(.36,.36),(.22,.48),(.16,.54)],'ivory',40);k.torus('Tea pot curved handle',(x-.38,n+.1,z+1.4),.25,.05,'bronze','Y',40,8);k.tube('Tea pot tapered curved spout',[(x+.25,n+.1,z+1.3),(x+.43,n+.1,z+1.4),(x+.58,n+.1,z+1.55)],[.09,.06,.04],'ivory',10)
  for j in range(4):
   xx=x+(j-1.5)*.8;k.lathe('Riddle ceramic tea cup',(xx,n-.5,z+1.1),[(.12,0),(.19,.18),(.2,.21),(.16,.21),(.13,.08)],'ivory',24);k.text3d(['月','风','莲','鱼'][j],(xx,n-.92,z+1.08),.2,color)
 elif id=='anime':
  for side in[-1,1]:k.column('Training core dark timber suspension post',(x+side*.85,n,z+.3),2.5,.13,'wood_dark')
  k.tube('Suspension crossbar',[(x-1,n,z+2.7),(x+1,n,z+2.7)],.10,'wood',10);k.torus('Hanging protective talisman halo',(x,n,z+1.6),.65,.055,'bronze','Y',64,8)
  k.lathe('Floating seal core',(x,n,z+1.12),[(.26,0),(.40,.4),(.26,.8),(0,1)],color,8)
  for side in[-1,1]:k.mesh('Actual hanging paper prayer strip',[(x+side*.65,n,z+2.5),(x+side*.93,n,z+2.5),(x+side*.9,n,z+1.1),(x+side*.70,n,z+.98)],[(0,1,2,3)],'ivory')
  parent=k.root;k.root=k.root_at('INDOOR_ANIME_WARNING',(x,n,z+.025),parent);k.torus('Authored ground telegraph rune',(x,n,z+.025),1.65,.025,'seal','Z',96,8);k.root=parent
 k.root=k.roots['INDOOR_'+id.upper()+'_CONSOLE'];k.plaque(room['name'],{'sky':'稳定视线 · 保持指向风标','ocean':'先听示范 · 再演奏低高中的音序','underground':'观察压力 · 绿色窗口按阀','forest':'清水洗净 · 递出草药','academy':'水与冰 · 三号刻线 · 火融冰','ancient':'读灯谜 · 轻敲对应的茶杯','anime':'走出符纹 · 暗影反击核心'}[id],(x,n-.95,z+.14))
 # The foot proxy blocks the real console, leaving the visible interaction face clear.
 k.solids.append({'id':'indoor:'+id+':console-foot','gameBounds':{'minX':x-1.3,'maxX':x+1.3,'minY':z,'maxY':z+.9,'minZ':-n-.8,'maxZ':-n+.8}})

def build():
 OUT.mkdir(parents=True,exist_ok=True);source=OUT/'editable.blend'
 if source.exists():
  old=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(source)==old['sourceSha256'],'Unrecorded manual source change preserved';(OUT/'history').mkdir(exist_ok=True);shutil.copy2(source,OUT/'history'/('editable-'+sha(source)[:12]+'.blend'))
 plan=json.loads((OUT/'placement-plan.json').read_text(encoding='utf-8'));assert all(r['available']for r in plan['rooms']);bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;k=Kit()
 for room in plan['rooms']:
  if room.get('newBuilding'):new_room(k,room)
  instrument(k,room)
 used={m for o in k.objects for m in o.data.materials if m}
 for m in list(bpy.data.materials):
  if m not in used:bpy.data.materials.remove(m)
 for image in list(bpy.data.images):
  if not image.users:bpy.data.images.remove(image)
  elif image.source=='FILE':image.pack()
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);runtime_textures(k.objects,OUT/'runtime-textures');deps=bpy.context.evaluated_depsgraph_get();buckets={}
 for o in k.objects:
  d=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);d.transform(o.matrix_world);parent=k.roots[o['roomRoot']];d.transform(parent.matrix_world.inverted());buckets.setdefault((parent.name,d.materials[0].name),[]).append(d)
 selection=list(k.roots.values())
 for(parent_name,material_name),parts in buckets.items():
  bm=bmesh.new();data=bpy.data.meshes.new('Material-root-batched furnished interior')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[material_name]);obj=bpy.data.objects.new(parent_name+'_'+material_name,data);k.col.objects.link(obj);obj.parent=k.roots[parent_name];obj.matrix_parent_inverse=Matrix.Identity(4);obj['runtime_camera_occluder']=True;selection.append(obj)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selection:o.select_set(True)
 staging=OUT/'staging';staging.mkdir(exist_ok=True);target=staging/'interiors-f.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_animations=False,export_lights=False,export_cameras=False,export_extras=True)
 raw=target.read_bytes();d=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]]);triangles=sum(d['accessors'][p['indices']]['count']//3 for m in d['meshes']for p in m['primitives']);layout={'id':'indoor-games-f','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'rooms':plan['rooms'],'colliders':k.solids,'walkSurfaces':k.surfaces,'sharedNodes':[n for n in k.roots if n.endswith('_BUILDING')or n.endswith('_CONSOLE')],'dayNodes':[],'nightNodes':[],'sourceObjects':len(k.objects),'triangles':triangles,'meshes':len(d['meshes']),'materialCount':len(d['materials']),'coordinateContract':'Already game X,H,-N world coordinates; source original five architecture packs remain required.','templateOnly':False,'automaticRidePlayback':False,'userApproved':False,'runtimeIntegrated':False,'sourceCredits':['Original Blender-authored two open buildings, seven complete indoor mechanisms and furniture.','Five original regional walk-in architectural shells reused in place, unchanged.','Existing permitted entrance-lake-v2 PBR maps and physical Chinese font mesh; font binary is not redistributed.'],'status':'Authored and exported; physical/game/render verification pending'};write(OUT/'layout.json',layout);write(staging/'layout.json',layout);print('INTERIORS_F_BUILT',json.dumps({'source':source_sha,'meshes':layout['meshes'],'triangles':triangles,'bytes':len(raw)}),flush=True)

def render():
 l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=20;s.cycles.use_denoising=True;s.render.resolution_x=1100;s.render.resolution_y=760;s.render.resolution_percentage=100;s.view_settings.view_transform='AgX'
 if args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  s.cycles.device='GPU'
 world=bpy.data.worlds.new('Interior review illumination');world.use_nodes=True;s.world=world;sun_d=bpy.data.lights.new('REVIEW_SUN','SUN');sun=bpy.data.objects.new(sun_d.name,sun_d);s.collection.objects.link(sun);sun.rotation_euler=(.4,-.4,-.6)
 c_d=bpy.data.cameras.new('REVIEW_CAMERA');cam=bpy.data.objects.new(c_d.name,c_d);s.collection.objects.link(cam);s.camera=cam;c_d.lens=35;records=json.loads((OUT/'render-index.json').read_text(encoding='utf-8'))if(args.regions or args.exteriors)and(OUT/'render-index.json').exists()else[]
 for room in l['rooms']:
  if args.regions and room['id']not in args.regions:continue
  if args.exteriors and not room.get('newBuilding'):continue
  view='exterior'if args.exteriors else'interior';records=[r for r in records if r['regionId']!=room['id']or r.get('view','interior')!=view]
  p=Vector(native(room['console']));bpy.ops.mesh.primitive_plane_add(size=30,location=p-Vector((0,0,.03)));floor=bpy.context.object;floor.name='REVIEW_FLOOR_NOT_RUNTIME';material=bpy.data.materials.new('REVIEW_NEUTRAL_FLOOR');material.diffuse_color=(.06,.07,.08,1);floor.data.materials.append(material)
  fill_d=bpy.data.lights.new('REVIEW_INTERIOR_FILL','AREA');fill_d.energy=450;fill_d.size=7;fill=bpy.data.objects.new(fill_d.name,fill_d);s.collection.objects.link(fill);fill.location=p+Vector((0,-2,4));fill.rotation_euler=(p+Vector((0,0,1))-fill.location).to_track_quat('-Z','Y').to_euler()
  cam.location=p+Vector((0,-2.6,2.2)if room.get('newBuilding')else(-3.5,-6.5,3.8));c_d.lens=24 if room.get('newBuilding')else 35;cam.rotation_euler=(p+Vector((0,0,1.1))-cam.location).to_track_quat('-Z','Y').to_euler()
  if args.exteriors:cam.location=p+Vector((-12,-15,9));c_d.lens=32;cam.rotation_euler=(p+Vector((0,-1.5,2.3))-cam.location).to_track_quat('-Z','Y').to_euler()
  for mode in['day','night']:
   world.node_tree.nodes['Background'].inputs['Color'].default_value=(.3,.4,.6,1)if mode=='day'else(.025,.04,.1,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65 if mode=='day'else .15;sun_d.energy=1.7 if mode=='day'else .08;path=OUT/(room['id']+('-exterior'if args.exteriors else'')+'-'+mode+'.png');s.render.filepath=str(path);bpy.ops.render.render(write_still=True);records.append({'regionId':room['id'],'view':view,'mode':mode,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'sourceSha256':l['sourceSha256'],'actualBlenderRender':True,'scope':'Actual furnished mechanism/two new building source; five reused architectural shells are not duplicated in this review stage.'})
  bpy.data.objects.remove(floor,do_unlink=True);bpy.data.objects.remove(fill,do_unlink=True)
 write(OUT/'render-index.json',records);print('INTERIORS_F_RENDERED',len(records),flush=True)
if __name__=='__main__':render()if args.render_only else build()
