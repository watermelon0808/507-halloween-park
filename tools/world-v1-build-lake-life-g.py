"""Editable lake lanterns, six real shore destinations and a walk-in cafe.
Only writes a new G source/derivative; no F source or live manifest is edited.
"""
from pathlib import Path
import bpy,bmesh,sys,math,json,hashlib
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_region_kit import RegionKit,C
from world_v1_common_support import runtime_textures
OUT=ROOT/('assets/production/world-v1/lake-life-g'+('-'+sys.argv[sys.argv.index('--revision')+1]if'--revision'in sys.argv else''));TAU=math.tau
def digest(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
class Kit(RegionKit):
 def __init__(self):
  self.id='lake-life-g';self.origin=Vector((0,0,0));self.frames=[Matrix.Identity(4)];self.col=bpy.data.collections.new('LAKE_G_EDITABLE_LOTUS_AND_CAFE');bpy.context.scene.collection.children.link(self.col);self.active=self.col;self.library=None;self.objects=[];self.solids=[];self.surfaces=[];self.features=[];self.markers=[];self.lights=[];self.paths=[];self.mat=C.make_materials(prefer_baked=True)
  for key,color,emission in [('lotus',(.74,.46,.32),0),('jade',(.18,.34,.32),0),('warm',(.95,.48,.12),1.8),('moon',(.35,.65,.91),1.3)]:self.mat[key]=C.pbr('LAKE_G_'+key,color,.42,emission=emission)
 def text(self,label,p,size=.3):
  curve=bpy.data.curves.new('Raised Chinese lake sign '+label,'FONT');curve.body=label;curve.align_x='CENTER';curve.size=size;curve.extrude=.007;curve.bevel_depth=.002;curve.resolution_u=3;curve.font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc');o=bpy.data.objects.new('LAKE_SIGN_'+label,curve);self.col.objects.link(o);o.location=self.point(p);o.rotation_euler.x=math.pi/2;o.data.materials.append(self.mat['ivory']);bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.convert(target='MESH');o=bpy.context.object;o.select_set(False);C.uv_project(o,2);self.objects.append(o);o['runtime_camera_occluder']=False
 def sign(self,name,p,brief):
  x,n,h=p
  for s in[-1,1]:self.lathe('Carved directional sign post',(x+s*1.55,n,h),[(.1,0),(.12,.2),(.08,2.6),(.16,2.7)],'wood_dark',16)
  self.box('Eased oak lake plaque',(x,n,h+2.3),(3.8,.18,.95),'wood',.065);self.text(name,(x,n-.12,h+2.35),.34);self.text(brief,(x,n-.12,h+1.98),.15)
 def lantern(self,i,x,n,h=0):
  first=len(self.objects)
  r=.7 if i%3 else .95
  self.lathe('Floating lotus hollow buoyancy bowl',(x,n,h+.08),[(r*.65,0),(r,.12),(r*1.05,.21),(r*.94,.27),(r*.68,.17)],'jade',40)
  for j in range(9):
   a=j*TAU/9;vertices=[];faces=[]
   for row in range(9):
    t=row/8;rr=r*(.25+1.15*t);z=h+.22+math.sin(t*math.pi*.8)*r*.56;w=math.sin(t*math.pi)**.65*r*.33
    for side in[-1,0,1]:vertices.append((x+rr*math.cos(a)-side*w*math.sin(a),n+rr*math.sin(a)+side*w*math.cos(a),z+(1-abs(side))*.07*math.sin(t*math.pi)))
   for row in range(8):
    for col in range(2):q=row*3+col;faces.append((q,q+1,q+4,q+3))
   o=self.mesh('Curved solid petal with rolled rim',vertices,faces,'lotus',True);mod=o.modifiers.new('Petal actual shell thickness','SOLIDIFY');mod.thickness=.035
  self.lathe('Lantern candle lower brass pedestal',(x,n,h+.25),[(.25,0),(.3,.06),(.2,.1)],'bronze',32)
  self.lathe('Soft glowing carved lantern diffuser',(x,n,h+.32),[(.1,0),(.24,.13),(.25,.35),(.18,.5),(.07,.58)],'warm'if i%3 else'moon',32)
  for j in range(8):
   a=j*TAU/8;self.tube('Bowed metal cage with real depth',[(x+rr*math.cos(a),n+rr*math.sin(a),h+zz)for rr,zz in[(.12,.33),(.25,.48),(.26,.65),(.18,.82),(.08,.9)]],.015,'bronze',6)
  self.torus('Handle fitted over lantern crown',(x,n,h+.99),.13,.018,'bronze','X',24,6)
  for o in self.objects[first:]:o['runtime_camera_occluder']=False
  self.lights.append({'id':'lake-float-'+str(i),'game':[x,h+.6,-n],'color':'#ffc16d'if i%3 else'#9dcdf2','candela':26,'dayCandela':0,'range':8,'mode':'night','landmark':True})
 def walkway(self,name,a,b,width=3):
  # Sloping strips have matching visible planks and exact support polygons.
  a,b=Vector(a),Vector(b);delta=b-a;right=Vector((-delta.y,delta.x,0)).normalized()*width*.5
  corners=[a-right,a+right,b+right,b-right];deck=self.mesh(name+' bearing deck',corners,[(0,1,2,3)],'wood');thickness=deck.modifiers.new('Real boardwalk bearing thickness','SOLIDIFY');thickness.thickness=.18;self.surfaces.append({'id':name,'kind':'walkable-polygon','gameVertices':[[v.x,v.z,-v.y]for v in corners]})
  length=(b-a).length
  for i in range(math.ceil(length/.5)+1):
   t=min(1,i*.5/max(.1,length));v=a.lerp(b,t)
   for side in[-1,1]:
    q=v+right*side
    if i%6==0:self.lathe('Boardwalk submerged support pile',q-Vector((0,0,3.4)),[(.13,0),(.12,3.4)],'wood_dark',10)
    if i%6==0:self.lathe('Boardwalk turned railing upright',q,[(.065,0),(.065,1.05),(.09,1.12)],'wood_dark',10)
  for side in[-1,1]:self.tube('Continuous bronze safety top rail',[a+right*side+Vector((0,0,1.12)),b+right*side+Vector((0,0,1.12))],.045,'bronze',8)
def cafe(k):
 x,n,z=-172,302,8.08;w,d,h=14,12,5
 k.deck('lake-cafe-floor',(x,n,z),w,d,'paving',.28)
 # A door is a real clear volume, not a dark rectangle on a solid facade.
 for side in[-1,1]:k.box('Cafe continuous inner and outer side wall',(x+side*6.85,n,z+2.5),(.3,d,5),'stone',.04,True)
 k.box('Cafe continuous rear wall',(x,n+5.85,z+2.5),(w,.3,5),'stone',.04,True)
 for side in[-1,1]:
  xx=x+side*4.3
  k.box('Front wall below actual window opening',(xx,n-5.85,z+.55),(5.4,.3,1.1),'wood_dark',.035,True)
  k.box('Front wall above actual window opening',(xx,n-5.85,z+4.55),(5.4,.3,.9),'wood_dark',.035,True)
  for jamb in[-1,1]:k.box('Front masonry window side return',(xx+jamb*2,n-5.85,z+2.6),(1.4,.3,3),'wood_dark',.03,True)
  for yy in[-4,0,4]:
   k.box('Exterior vertical oak corner pilaster',(x+side*7.03,n+yy,z+2.5),(.16,.22,5.1),'wood',.02)
  # Glazed projecting window bays show the lit dining room within.
  xx=x+side*4.3;k.box('Recessed translucent divided window',(xx,n-6.04,z+2.6),(2.6,.05,2.6),'glass',.01)
  for dx in[-1.4,0,1.4]:k.box('Oak window jamb and central mullion',(xx+dx,n-6.12,z+2.6),(.12,.12,2.9),'wood',.02)
  for hh in[1.15,2.6,4.05]:k.box('Oak window sill and transom',(xx,n-6.12,z+hh),(2.9,.16,.12),'wood',.02)
 k.arch('Open cafe front door', (x,n-6,z),3.2,3.8,.5,'bronze',.18,20,True)
 k.box('Front lintel above head clearance',(x,n-5.85,z+4.5),(3.2,.3,1),'wood_dark',.025,True)
 k.deck('Cafe front veranda',(x,n-7.7,z),16,3.4,'wood',.22)
 k.roof('Cafe blue tiled steep pitched roof',(x,n,z+5),15.5,13.5,3.4,'slate')
 k.box('Cafe real ceiling collision',(x,n,z+5.04),(14,12,.08),'wood_dark',.01,True)
 for yy in[-6.6,6.6]:
  k.tube('Carved oak eaves with bronze ridge',[(x-7.9,n+yy,z+5),(x,n+yy,z+8.5),(x+7.9,n+yy,z+5)],.14,'wood',10)
 for side in[-1,1]:
  for j in range(8):
   t=(j+.5)/8;xx=x+side*t*7.75;zz=z+8.4-t*3.4;k.tube('Repeated slate roof course',[(xx,n-6.75,zz),(xx,n+6.75,zz)],.055,'bronze',8)
 k.box('Stone chimney with recessed flue',(x-4.8,n+3,z+7.1),(1.15,1.1,3.6),'stone_dark',.08)
 k.sign('湖岸暖灯餐厅',(x,n-8.7,z),'月莓配料 · 手作甜点 · 真实步入')
 k.lights.append({'id':'lake-cafe-warm','game':[x,z+3.7,-n],'color':'#ffd09b','candela':180,'dayCandela':6,'range':22,'mode':'night','landmark':True})
 # Exact cafe approach from the existing west-shore circulation node.
 route=[[-150,330,8],[-160,320,8],[-160,291.5,8.08],[-172,291.5,8.08],[-172,296,8.08],[-172,302,8.08]]
 for i in range(1,5):k.walkway('lake-cafe-approach-'+str(i),route[i-1],route[i])
 return{'id':'lake-cafe-room','regionId':'common','name':'湖岸暖灯餐厅','position':[-172,8.08,-293],'assetId':'lake-life-g','samples':[{'x':p[0],'y':p[2],'z':-p[1]}for p in route],'brief':'沿实木步道进餐厅，配料、搅拌和出炉'}
def main():
 OUT.mkdir(parents=True,exist_ok=True)
 if (OUT/'editable.blend').exists():raise RuntimeError('Never overwrite a source revision; create lake-life-g-02 for another build.')
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;k=Kit()
 cafe_record=cafe(k)
 # The lanterns follow two broken arcs so that the lake retains open views.
 for i in range(18):
  a=(i/18*TAU+.17);r=.66 if i%2 else .82;k.lantern(i,math.cos(a)*110*r,330+math.sin(a)*77*r)
 nodes=[{'id':'lake-dock','name':'月灯码头','position':[62,4,-235],'brief':'码头观景，近看浮灯和湖上节目'}, {'id':'lake-theatre','name':'湖心月幕剧场','position':[0,8,-330],'brief':'湖心剧场与光幕节目'}, {'id':'lake-fishing','name':'西岸垂钓台','position':[-128,8.025,-355],'brief':'找垂钓向导，抛竿、等鱼、收线'}, {'id':'lake-fireworks','name':'北岸烟花看台','position':[0,8,-455],'brief':'整点湖上烟花与同学合影'}, {'id':'lake-waterstage','name':'东岸水幕看台','position':[150,8,-330],'brief':'观赏湖面水幕与巡游投影'},cafe_record]
 k.walkway('West fishing approach from shore',[-150,330,8],[-144,350,8],3);k.walkway('West fishing final gangway',[-144,350,8],[-128,355,8.025],3)
 for i,d in enumerate(nodes[:-1]):
  x,z,n=d['position'][0],d['position'][1],-d['position'][2];k.deck(d['id']+'-view-platform',(x,n,z+.025),8,6,'paving',.3)
  k.sign(d['name'],(x-2.2,n+1.8,z+.025),d['brief'][:13])
  for side in[-1,1]:
   for j in range(3):k.lathe('Bench turned foot',(x+side*2.5,n-.8+j*.48,z+.05),[(.08,0),(.07,.5)],'iron',10)
   k.box('Oak spectator bench',(x+side*2.5,n-.3,z+.65),(1.75,1.3,.17),'wood',.055)
 # A real shore control and submerged bronze nozzles drive the shared show.
 k.lathe('Waterstage engraved controller base',(150,331.8,8.025),[(.55,0),(.6,.12),(.38,.25),(.3,1.05),(.5,1.15)],'bronze',40,True)
 k.lathe('Waterstage actual palm push button',(150,331.8,9.175),[(.18,0),(.2,.06),(.18,.09)],'moon',40)
 for j in range(19):
  x=-44+j*88/18;n=365+math.sin(x/44*math.pi*.5)*4;k.lathe('Submerged fountain brass nozzle',(x,n,.02),[(.24,0),(.24,.07),(.1,.13),(.08,.21)],'bronze',20)
 source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=digest(source);textures=runtime_textures(k.objects,OUT/'runtime-textures')
 deps=bpy.context.evaluated_depsgraph_get();buckets={}
 for o in k.objects:
  mesh=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);mesh.transform(o.matrix_world);center=sum((o.matrix_world@Vector(c)for c in o.bound_box),Vector())/8;key=(mesh.materials[0].name,math.floor(center.x/64),math.floor(center.y/64),bool(o.get('runtime_camera_occluder',o.get('w1_occluder',True))));buckets.setdefault(key,[]).append(mesh)
 selection=[];triangles=0
 for key,parts in buckets.items():
  mesh=bpy.data.meshes.new('Lake G material cell');bm=bmesh.new()
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);bm.free();mesh.materials.append(bpy.data.materials[key[0]]);mesh.calc_loop_triangles();triangles+=len(mesh.loop_triangles);o=bpy.data.objects.new('LAKE_G_'+str(len(selection))+'_'+key[0],mesh);k.col.objects.link(o);o['runtime_camera_occluder']=key[3];selection.append(o)
 bpy.ops.object.select_all(action='DESELECT')
 for o in selection:o.select_set(True)
 runtime=OUT/'lake-life-g.glb';bpy.ops.export_scene.gltf(filepath=str(runtime),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_lights=False,export_cameras=False)
 layout={'id':'lake-life-g','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':digest(runtime),'bytes':runtime.stat().st_size,'colliders':k.solids,'walkSurfaces':k.surfaces,'lightMarkers':k.lights,'destinations':nodes,'cafe':cafe_record,'lanternCount':18,'triangles':triangles,'sourceObjects':len(k.objects),'runtimeMeshes':len(selection),'runtimeTextures':textures,'runtimeIntegrated':False,'userApproved':False,'remaining':['Actual source day/night composition review','Continuous walk-in and game integration','Lake show interaction and shore-route QA']};write(OUT/'layout.json',layout);print('LAKE_G_EXPORTED',runtime.stat().st_size,triangles,flush=True)
if __name__=='__main__':main()
