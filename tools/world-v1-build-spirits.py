"""Eight original lightweight Blender spirits; export local Y-up, forward -Z.

Only this component's source and staging are written. Runtime NPC flight,
parade timing and interaction are separate engine work.
"""
from pathlib import Path
import argparse,bpy,bmesh,datetime,hashlib,json,math,sys,shutil
import numpy as np
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'));import entrance_v2_common as C
OUT=ROOT/'assets/production/world-v1/spirits-v1';STAGE=OUT/'staging';TAU=math.tau
P=argparse.ArgumentParser();P.add_argument('--render-only',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
SPECS=[
 {'id':'veil','name':'薄纱窥影','height':3.05,'color':'#8b9da9','prop':(.60,.62,.59),'glow':(.35,.70,.80),'alpha':.65,'profile':[(0,.08,.08),(.35,.19,.12),(.8,.28,.17),(1.2,.31,.19),(1.65,.44,.22),(2.0,.47,.25),(2.2,.35,.28),(2.5,.31,.30),(2.85,.24,.23),(3.0,.025,.05)],'face':2.43,'silhouette':'Tall swept veil, narrow body and five ragged translucent streamers'},
 {'id':'lantern-warden','name':'提灯守望者','height':2.65,'color':'#3d3c55','prop':(.23,.20,.13),'glow':(.25,.69,.78),'alpha':.67,'profile':[(0,.08,.07),(.35,.25,.17),(.75,.40,.25),(1.1,.44,.29),(1.5,.42,.26),(1.85,.58,.30),(2.05,.43,.29),(2.3,.29,.27),(2.65,.035,.06)],'face':2.18,'silhouette':'Broad asymmetric travelling coat, pointed cowl and a truly hand-suspended cage lantern'},
 {'id':'paper-mask','name':'折纸面魂','height':2.85,'color':'#a49c88','prop':(.68,.61,.45),'glow':(.55,.68,.66),'alpha':.62,'profile':[(0,.08,.04),(.35,.18,.08),(.8,.24,.10),(1.3,.28,.13),(1.75,.30,.14),(2.05,.53,.15),(2.25,.36,.13),(2.55,.27,.12),(2.8,.20,.09)],'face':2.46,'silhouette':'Angular folded robe, elongated perforated paper mask and four tied streamers'},
 {'id':'antler','name':'鹿冠幽魂','height':3.3,'color':'#566a59','prop':(.37,.34,.24),'glow':(.45,.72,.42),'alpha':.65,'profile':[(0,.05,.06),(.3,.16,.14),(.7,.23,.21),(1.1,.27,.24),(1.5,.31,.26),(1.85,.43,.27),(2.05,.29,.30),(2.3,.22,.23),(2.5,.025,.05)],'face':2.18,'silhouette':'Lean forest spectre, branching antlers, long snout mask and split root-like tail'},
 {'id':'tide','name':'潮汐残影','height':2.6,'color':'#407b7d','prop':(.18,.35,.34),'glow':(.20,.68,.67),'alpha':.59,'profile':[(0,.06,.05),(.3,.15,.10),(.7,.25,.17),(1.05,.43,.25),(1.45,.65,.25),(1.75,.57,.24),(2.0,.31,.28),(2.3,.22,.22),(2.55,.025,.04)],'face':2.12,'silhouette':'Fan-shaped shoulder fins, coral crest and three long kelp ribbons'},
 {'id':'ash','name':'灰烬孤客','height':2.45,'color':'#403c3b','prop':(.24,.20,.17),'glow':(.80,.31,.08),'alpha':.63,'profile':[(0,.04,.05),(.3,.12,.10),(.7,.18,.17),(1.0,.24,.19),(1.4,.34,.22),(1.7,.53,.22),(1.95,.28,.23),(2.2,.23,.22),(2.45,.015,.03)],'face':2.07,'silhouette':'Leaning burnt mantle, broken asymmetric mask, open chest and ember ribs'},
 {'id':'bell','name':'摇铃行者','height':2.9,'color':'#555768','prop':(.32,.24,.12),'glow':(.42,.62,.74),'alpha':.66,'profile':[(0,.06,.06),(.35,.20,.12),(.75,.33,.20),(1.1,.46,.27),(1.45,.39,.24),(1.85,.46,.27),(2.12,.32,.25),(2.4,.28,.24),(2.7,.035,.05)],'face':2.28,'silhouette':'Flared lower mantle, hollow bell hood and a held handbell with a real handle'},
 {'id':'wisp','name':'旋雾游魂','height':1.95,'color':'#527594','prop':(.34,.44,.50),'glow':(.29,.59,.82),'alpha':.57,'profile':[(0,.035,.035),(.25,.09,.08),(.55,.19,.12),(.9,.26,.18),(1.2,.30,.22),(1.5,.27,.24),(1.75,.19,.18),(1.93,.025,.04)],'face':1.53,'silhouette':'Small S-shaped smoke body, swept crest and spiral trailing fins rather than a sheet'},
]
def sha(p):
 with Path(p).open('rb')as handle:return hashlib.file_digest(handle,'sha256').hexdigest()
def write(p,data):Path(p).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

class Kit:
 def __init__(self):
  bpy.ops.wm.read_factory_settings(use_empty=True);self.col=C.reset('SPIRITS_V1_EDITABLE');self.objects=[];self.mat={};self.part='body';self.current=None
 def mesh(self,name,vertices,faces,part=None,smooth=False,thickness=0):
  part=part or self.part;data=bpy.data.meshes.new(name);data.from_pydata([tuple(v)for v in vertices],[],faces);data.update();data.materials.append(self.mat[part]);obj=bpy.data.objects.new(name,data);self.col.objects.link(obj);obj['spiritId']=self.current['id'];obj['spiritPart']=part
  for face in data.polygons:face.use_smooth=smooth
  C.uv_project(obj,.8)
  if thickness:obj.modifiers.new('Real folded cloth thickness','SOLIDIFY').thickness=thickness
  self.objects.append(obj);return obj
 def box(self,name,p,size,part='detail'):
  x,n,z=p;a,b,c=[v/2 for v in size];verts=[(x+sx*a,n+sn*b,z+sz*c)for sx,sn,sz in[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
  return self.mesh(name,verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],part)
 def tube(self,name,points,radius=.04,part='body',sides=6):
  points=[Vector(p)for p in points];radii=[radius]*len(points)if isinstance(radius,(int,float))else radius;v=[];f=[]
  for i,p in enumerate(points):
   axis=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized();ref=Vector((0,0,1))if abs(axis.z)<.9 else Vector((0,1,0));a=axis.cross(ref).normalized();b=axis.cross(a).normalized()
   for j in range(sides):v.append(p+radii[i]*(a*math.cos(j/sides*TAU)+b*math.sin(j/sides*TAU)))
  for i in range(len(points)-1):
   for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
  f.extend([tuple(range(sides-1,-1,-1)),tuple((len(points)-1)*sides+j for j in range(sides))]);return self.mesh(name,v,f,part,True)
 def ring(self,name,p,radii,part='detail',segments=12,thickness=.025):
  x,n,z=p;rx,rz=radii;v=[];f=[]
  for rr,depth in[(0,-thickness/2),(1,-thickness/2),(1,thickness/2),(0,thickness/2)]:
   for j in range(segments):a=j/segments*TAU;v.append((x+(rx+rr*thickness)*math.cos(a),n+depth,z+(rz+rr*thickness)*math.sin(a)))
  for row in range(4):
   next_row=(row+1)%4
   for j in range(segments):a=row*segments+j;b=row*segments+(j+1)%segments;f.append((a,b,next_row*segments+(j+1)%segments,next_row*segments+j))
  return self.mesh(name,v,f,part,True)
 def orb(self,name,p,radii,part='eyes',sides=8,rows=5):
  x,n,z=p;rx,rn,rz=radii;v=[];f=[]
  for i in range(rows+1):
   a=.001+(math.pi-.002)*i/rows
   for j in range(sides):b=j/sides*TAU;v.append((x+rx*math.sin(a)*math.cos(b),n+rn*math.sin(a)*math.sin(b),z+rz*math.cos(a)))
  for i in range(rows):
   for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
  return self.mesh(name,v,f,part,True)

def materials(k,spec):
 width,height=256,256;u=(np.arange(width)+.5)/width;v=(np.arange(height)+.5)/height;uu,vv=np.meshgrid(u,v)
 color=np.array([int(spec['color'][i:i+2],16)/255 for i in[1,3,5]],dtype=np.float32);pixels=np.ones((height,width,4),dtype=np.float32);grain=.90+.07*np.sin(uu*TAU*9+vv*5)+.03*np.cos(vv*TAU*14)
 pixels[:,:,:3]=color[None,None,:]*grain[:,:,None];pixels[:,:,3]=np.clip(vv/.27,.05,1)*(.70+.30*np.sin(uu*math.pi)**.3)
 image=bpy.data.images.new('SPIRIT_'+spec['id']+'_original_veil_paint',width=width,height=height,alpha=True);image.pixels.foreach_set(pixels.ravel());image.filepath_raw=str(OUT/(spec['id']+'-body.png'));image.file_format='PNG';image.save();image.pack()
 body=C.pbr('SPIRIT_'+spec['id']+'_BODY_MAT',tuple(color),.87,alpha=spec['alpha']);bs=body.node_tree.nodes.get('Principled BSDF');texture=body.node_tree.nodes.new('ShaderNodeTexImage');texture.image=image;body.node_tree.links.new(texture.outputs['Color'],bs.inputs['Base Color']);multiply=body.node_tree.nodes.new('ShaderNodeMath');multiply.operation='MULTIPLY';multiply.inputs[1].default_value=spec['alpha'];body.node_tree.links.new(texture.outputs['Alpha'],multiply.inputs[0]);body.node_tree.links.new(multiply.outputs[0],bs.inputs['Alpha']);body['spiritMaterial']='body';body['runtime_depth_write']=False;body['runtime_cast_shadow']=False
 normal=body.node_tree.nodes.new('ShaderNodeTexImage');normal.image=bpy.data.images['SPIRITS_original_fold_normal'];nm=body.node_tree.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.45;body.node_tree.links.new(normal.outputs['Color'],nm.inputs['Color']);body.node_tree.links.new(nm.outputs['Normal'],bs.inputs['Normal'])
 detail=C.pbr('SPIRIT_'+spec['id']+'_DETAIL_MAT',spec['prop'],.67,.55 if spec['id']in['bell','lantern-warden']else .08)
 eyes=C.pbr('SPIRIT_'+spec['id']+'_EYES_MAT',spec['glow'],.4,emission=.65);eyes['spiritMaterial']='eyes';eyes['runtime_depth_write']=False;eyes['runtime_cast_shadow']=False;k.mat={'body':body,'detail':detail,'eyes':eyes}

def fold_normal():
 width,height=256,256;u,v=np.meshgrid((np.arange(width)+.5)/width,(np.arange(height)+.5)/height);dx=.15*np.sin(u*TAU*9+v*5);dy=.04*np.cos(v*TAU*14);normal=np.stack([dx,dy,np.ones_like(dx)],axis=-1);normal/=np.linalg.norm(normal,axis=-1,keepdims=True);pixels=np.ones((height,width,4),dtype=np.float32);pixels[:,:,:3]=normal*.5+.5
 image=bpy.data.images.new('SPIRITS_original_fold_normal',width=width,height=height);image.colorspace_settings.name='Non-Color';image.pixels.foreach_set(pixels.ravel());image.filepath_raw=str(OUT/'cloth-fold-normal.png');image.file_format='PNG';image.save();image.pack()

def robe(k,spec):
 profile=spec['profile'];sides=18 if spec['id']!='paper-mask'else 14;v=[];f=[]
 for i,(z,rx,rn)in enumerate(profile):
  for j in range(sides):
   a=j/sides*TAU;fold=1+.13*math.cos(a*(7 if spec['id']!='paper-mask'else 4)+z*1.1);lean=.13*math.sin(z*1.9)if spec['id']in['wisp','ash']else -.04*(z/spec['height'])**2
   v.append((lean+rx*math.cos(a)*fold,rn*math.sin(a)*fold,z+(.05*(1+math.sin(a*5))if i==0 else 0)))
 for i in range(len(profile)-1):
  z=(profile[i][0]+profile[i+1][0])/2
  for j in range(sides):
   angle=(j+.5)/sides*TAU
   if spec['face']-.30<z<spec['face']+.30 and math.sin(angle)>.48:continue
   if spec['id']=='ash'and 1.10<z<1.65 and math.sin(angle)>.72:continue
   a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
 f.append(tuple((len(profile)-1)*sides+j for j in range(sides)));k.mesh('Physical folded open-front hood and fading mantle',v,f,'body',True,.012)

def face(k,spec):
 z=spec['face'];n=.31 if spec['id']not in['antler','paper-mask']else(.38 if spec['id']=='antler'else .25);wide=.13 if spec['id']!='tide'else .17
 for side in[-1,1]:
  x=side*wide;offset=.035*side if spec['id']=='ash'else 0
  k.ring('Physical open eye socket rim',(x,n,z+offset),(.065,.105),'detail',10,.026)
  k.orb('Recessed low-emission spirit eye',(x,n-.035,z+offset),(.035,.032,.065),'eyes',8,4)
 k.box('Mask true projecting nose bridge',(0,n+.025,z-.04),(.055,.10,.25),'detail')
 k.mesh('Mask faceted brow crown',[(-.26,n-.02,z+.12),(.26,n-.02,z+.12),(.20,n-.02,z+.26),(-.17,n-.02,z+.29),(0,n+.04,z+.30)],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],'detail',False,.025)
 k.mesh('Mask actual jaw and open mouth rim',[(-.22,n,z-.13),(-.08,n+.015,z-.18),(0,n+.025,z-.29),(.09,n+.015,z-.18),(.22,n,z-.13),(.15,n-.04,z-.30),(0,n-.04,z-.39),(-.15,n-.04,z-.30)],[(0,1,7),(1,6,7),(1,2,6),(2,3,6),(3,5,6),(3,4,5)],'detail',False,.018)

def ribbon(k,name,start,length,width,phase=0,part='body'):
 x,n,z=start;v=[];f=[]
 for i in range(9):
  t=i/8;cx=x+.13*math.sin(t*5+phase);nn=n+.10*math.sin(t*4+phase);w=width*(1-t*.9)
  v.extend([(cx-w/2,nn,z-length*t),(cx+w/2,nn+.025,z-length*t)])
 for i in range(8):a=i*2;f.append((a,a+1,a+3,a+2))
 k.mesh(name,v,f,part,True,.009)

def arms(k,spec):
 shoulder=min(spec['face']-.40,1.8)
 for side in[-1,1]:
  hand=(side*.66,.30,shoulder-.30+(side*.16 if spec['id']=='ash'else 0));elbow=(side*.56,.05,shoulder-.25)
  k.tube('Spirit physical bent sleeve arm',[(side*.30,0,shoulder),elbow,hand],[.12,.09,.045],'body',6)
  for j in range(3):k.tube('Spirit thin articulated finger',[hand,(hand[0]+side*(.06+j*.018),hand[1]+.07,hand[2]-.03-j*.014),(hand[0]+side*(.08+j*.018),hand[1]+.09,hand[2]-.11-j*.01)],[.020,.014,.009],'body',5)
 return shoulder

def lantern(k,p):
 x,n,z=p;k.ring('Lantern real hand-held hanging loop',(x,n,z),(.09,.12),'detail',12,.025)
 k.tube('Lantern loop to roof support',[(x,n,z-.10),(x,n,z-.17)],.035,'detail',6)
 k.box('Lantern cage physical roof',(x,n,z-.21),(.32,.29,.07));k.box('Lantern cage physical base',(x,n,z-.65),(.32,.29,.06))
 for sx in[-1,1]:
  for sn in[-1,1]:k.tube('Lantern cage clear open side rib',[(x+sx*.13,n+sn*.11,z-.61),(x+sx*.13,n+sn*.11,z-.24)],.022,'detail',5)
 k.orb('Lantern visible inner flame',(x,n,z-.44),(.075,.07,.14),'eyes',8,5)

def handbell(k,p):
 x,n,z=p;k.ring('Bell true hand-held loop',(x,n,z),(.075,.12),'detail',12,.025)
 k.tube('Bell supported loop to crown',[(x,n,z-.10),(x,n,z-.19)],.032,'detail',6)
 # A hollow flared bell and visible clapper; unlike the warden's rectangular cage.
 vertices=[];faces=[];sides=12
 for height,radius in[(z-.19,.065),(z-.26,.11),(z-.48,.20),(z-.53,.245)]:
  for j in range(sides):a=j/sides*TAU;vertices.append((x+radius*math.cos(a),n+radius*math.sin(a),height))
 for row in range(3):
  for j in range(sides):a=row*sides+j;b=row*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 k.mesh('Handbell real hollow flared bronze shell',vertices,faces,'detail',True,.018)
 k.tube('Bell clapper suspended from interior crown',[(x,n,z-.20),(x,n,z-.56)],.022,'detail',6)
 k.orb('Bell visible clapper',(x,n,z-.57),(.065,.065,.07),'eyes',8,4)

def special(k,spec,shoulder):
 id=spec['id'];z=spec['face']
 if id=='veil':
  for i in range(5):ribbon(k,'Veil separate frayed trailing silk',((i-2)*.15,-.06,1.60),1.4,.16,i*.8)
  k.ring('Veil pierced coronet',(0,.01,z+.27),(.28,.19),'detail',12,.027)
 elif id=='lantern-warden':lantern(k,(.68,.39,shoulder-.41))
 elif id=='paper-mask':
  for side in[-1,1]:
   for i in range(2):ribbon(k,'Paper wraith tied folded paper streamer',(side*(.32+i*.11),.07,1.85),1.6,.13,i+side,'body')
  for side in[-1,1]:k.box('Paper mask raised folded side cheek',(side*.24,.26,z-.04),(.055,.06,.42))
 elif id=='antler':
  for side in[-1,1]:
   k.tube('Antler physically rooted main branch',[(side*.17,-.01,z+.17),(side*.28,-.04,z+.51),(side*.43,-.10,z+.83),(side*.58,-.15,z+1.0)],[.065,.05,.035,.009],'detail',6)
   for j in range(2):k.tube('Antler real fork tine',[(side*(.26+j*.15),-.04-j*.05,z+.48+j*.23),(side*(.13+j*.23),.03,z+.71+j*.24),(side*(.11+j*.21),.05,z+.88+j*.23)],[.035,.024,.005],'detail',5)
  k.tube('Forest long hollow snout ridge',[(0,.34,z-.05),(0,.47,z-.20),(0,.43,z-.32)],[.075,.065,.018],'detail',6)
 elif id=='tide':
  for side in[-1,1]:
   k.mesh('Tide large translucent shoulder fin',[(side*.26,0,1.77),(side*.90,-.05,1.96),(side*.73,.05,1.48),(side*.35,.13,1.21)],[(0,1,2),(0,2,3)],'body',True,.015)
   for j in range(2):k.tube('Tide actual rooted coral crest',[(side*.13,-.02,z+.18),(side*(.22+j*.07),-.06,z+.36),(side*(.20+j*.18),-.05,z+.49-j*.06)],[.04,.026,.005],'detail',5)
  for i in range(3):ribbon(k,'Tide kelp lower tail',((i-1)*.23,-.06,1.35),1.2,.22,i*1.8)
 elif id=='ash':
  for side in[-1,1]:k.tube('Ash chest open rib',[ (side*.2,.23,1.58),(side*.25,.29,1.32),(side*.11,.25,1.15)],.033,'detail',5)
  k.orb('Ash ember held inside actual open chest',(0,.13,1.4),(.10,.06,.15),'eyes',8,4)
  for i in range(3):ribbon(k,'Ash angular torn mantle tongue',((i-1)*.22,-.07,1.45),1.4,.17,i*.8)
 elif id=='bell':
  k.ring('Bell crown open lower lip',(0,-.01,z+.23),(.37,.20),'detail',16,.055)
  for side in[-1,1]:k.tube('Bell head hanging cheek rim',[(side*.36,0,z+.20),(side*.28,-.05,z+.49),(side*.12,0,z+.64)],[.055,.045,.018],'detail',6)
  handbell(k,(-.66,.39,shoulder-.41))
 elif id=='wisp':
  for i in range(3):ribbon(k,'Wisp swept spiral fin',((i-1)*.19,-.08,1.3),1.2,.22,i*TAU/3)
  k.tube('Wisp long back swept crest',[(0,-.08,z+.16),(.16,-.18,z+.33),(.26,-.34,z+.47)],[.11,.065,.004],'body',7)

def build():
 OUT.mkdir(parents=True,exist_ok=True);STAGE.mkdir(exist_ok=True);k=Kit();fold_normal();templates=[];roots=[];source_parts=[]
 for index,spec in enumerate(SPECS):
  k.current=spec;materials(k,spec);start=len(k.objects);robe(k,spec);face(k,spec);shoulder=arms(k,spec);special(k,spec,shoulder);parts=k.objects[start:];bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get();evaluated=[]
  for obj in parts:evaluated.append((obj['spiritPart'],bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps)))
  points=[v.co for part,data in evaluated for v in data.vertices];low=min(v.z for v in points);scale=spec['height']/(max(v.z for v in points)-low)
  root=bpy.data.objects.new('SPIRIT_'+spec['id']+'_ROOT',None);k.col.objects.link(root);root['spiritTemplate']=spec['id'];root['forward']='native +N / glTF -Z';roots.append(root);meshes=[];triangle_total=0
  for part in['body','detail','eyes']:
   bm=bmesh.new()
   for category,data in evaluated:
    if category==part:bm.from_mesh(data)
   bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));data=bpy.data.meshes.new('SPIRIT_'+spec['id']+'_'+part.upper());bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(k.mat[part])
   for vertex in data.vertices:vertex.co=Vector((vertex.co.x*scale,vertex.co.y*scale,(vertex.co.z-low)*scale))
   for polygon in data.polygons:polygon.material_index=0
   obj=bpy.data.objects.new(data.name,data);k.col.objects.link(obj);obj.parent=root;obj['spiritRole']=part;obj['runtime_cast_shadow']=False;obj['runtime_depth_write']=False if part in['body','eyes']else True
   C.uv_project(obj,.8)
   if part=='body':
    uv=data.uv_layers.active
    for polygon in data.polygons:
     for loop in polygon.loop_indices:
      p=data.vertices[data.loops[loop].vertex_index].co;uv.data[loop].uv=(math.atan2(p.y,p.x)/TAU+.5,p.z/spec['height'])
   data.calc_loop_triangles();triangle_total+=len(data.loop_triangles);meshes.append(obj)
  for obj in parts:bpy.data.objects.remove(obj,do_unlink=True)
  anchor=spec['height']*.43
  for i,h in enumerate([0,anchor*.5,anchor]):
   empty=bpy.data.objects.new('SPIRIT_'+spec['id']+'_TAIL_'+str(i),None);k.col.objects.link(empty);empty.parent=root;empty.location=(0,0,h);empty['role']='vertex-cloth-deformation-anchor';source_parts.append(empty)
  assert 900<=triangle_total<=3000,(spec['id'],triangle_total)
  root.location.x=(index-3.5)*3.1;source_parts.extend(meshes)
  templates.append({'id':spec['id'],'name':spec['name'],'root':root.name,'meshes':[obj.name for obj in meshes],'bodyNode':meshes[0].name,'height':spec['height'],'color':spec['color'],'tailAnchorY':anchor,'triangles':triangle_total,'effectiveBodyAlpha':spec['alpha'],'materialAlphaUsesBakedGradient':True,'forward':[0,0,-1],'up':[0,1,0],'silhouette':spec['silhouette'],'faceConstruction':'Actual open hood panels, physical open orbital rims and recessed three-dimensional eyes; no black face decals','tailAnchors':['SPIRIT_'+spec['id']+'_TAIL_'+str(i)for i in range(3)]})
  print('SPIRIT_AUTHORED',spec['id'],triangle_total,flush=True)
 for image in bpy.data.images:
  if image.source!='VIEWER':image.pack()
 source=OUT/'editable.blend'
 if source.exists():
  old=sha(source);previous=OUT/'report.json'
  if not previous.exists()or json.loads(previous.read_text(encoding='utf-8')).get('sourceSha256')!=old:raise RuntimeError('Preserve manual spirit source edits before regenerating')
  history=OUT/'history';history.mkdir(exist_ok=True)
  if not(history/(old+'-editable.blend')).exists():shutil.copy2(source,history/(old+'-editable.blend'))
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source)
 for root in roots:root.location=(0,0,0)
 bpy.context.view_layer.update();bpy.ops.object.select_all(action='DESELECT')
 for obj in roots+source_parts:obj.select_set(True)
 target=STAGE/'spirits.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
 layout={'schemaVersion':1,'id':'spirits-v1','status':'Original authored templates; gameplay flight/parade and user review remain separate','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'stagedRuntime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'coordinates':'glTF local X,Y-up,Z; each root translation0, forward -Z, tail/foot minimumY0; source editor row positions are not exported','templates':templates,'runtimeMaterialPolicy':{'bodyTransparent':True,'bodyDepthWrite':False,'castShadow':False,'noExtraPointLights':True,'vertexCloth':'Only lower BODY positions below tailAnchorY bend; accessory/eyes remain attached to the rigid upper silhouette'},'reservedLeaderSlot':{'status':'Future user-authored leader NPC; current park guide is not replaced by this asset pack'},'sourceCredits':['Original Blender-authored geometry and original local painted opacity/normal textures; no copied film or anime character models'],'userApproved':False,'runtimeIntegrated':False}
 write(OUT/'layout.json',layout);write(STAGE/'layout.json',layout);report={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':layout['source'],'sourceSha256':source_sha,'runtime':layout['stagedRuntime'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':target.stat().st_size,'templates':templates,'triangles':sum(t['triangles']for t in templates),'rendered':[],'userApproved':False,'runtimeIntegrated':False};write(OUT/'report.json',report);print('SPIRITS_EXPORT_READY',json.dumps({'bytes':report['runtimeBytes'],'triangles':report['triangles']}),flush=True)

def render():
 report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));source=ROOT/report['source'];assert sha(source)==report['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene
 for spec in report['templates']:
  original=bpy.data.objects[spec['root']];original.hide_render=True
  for child in original.children:child.hide_render=True
 for row in range(2):
  for index,spec in enumerate(report['templates']):
   src=bpy.data.objects[spec['root']];root=bpy.data.objects.new('REVIEW_'+spec['id']+'_'+str(row),None);scene.collection.objects.link(root);root.location=((3.5-index)*3.6,0,4.6 if row==0 else .25);root.rotation_euler.z=0 if row==0 else math.radians(42)
   for child in src.children:
    if child.type!='MESH':continue
    obj=bpy.data.objects.new('REVIEW_'+child.name+'_'+str(row),child.data);scene.collection.objects.link(obj);obj.parent=root;obj.matrix_basis=child.matrix_basis.copy()
   curve=bpy.data.curves.new('Review template label','FONT');curve.body=spec['id'];curve.align_x='CENTER';curve.size=.22;obj=bpy.data.objects.new(curve.name,curve);scene.collection.objects.link(obj);obj.location=(root.location.x,.5,root.location.z-.05);obj.rotation_euler=(math.pi/2,0,math.pi);curve.materials.append(C.pbr('SPIRIT_REVIEW_LABEL',(.63,.68,.72),.8,emission=.2))
 scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=2400;scene.render.resolution_y=900;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if args.gpu:
  pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
  for device in pref.devices:device.use=device.type!='CPU'
  scene.cycles.device='GPU'
 scene.world=bpy.data.worlds.new('Spirit review neutral moon background');scene.world.use_nodes=True;scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.06,.075,.10,1);scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.55
 for name,p,energy,color,size in[('Moon soft key',(-8,10,12),1800,(.62,.76,1),15),('Warm silhouette rim',(13,-4,9),1200,(1,.71,.43),10)]:
  data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.color=color;data.size=size;obj=bpy.data.objects.new(name,data);scene.collection.objects.link(obj);obj.location=p;obj.rotation_euler=(Vector((0,0,4))-obj.location).to_track_quat('-Z','Y').to_euler()
 camera_data=bpy.data.cameras.new('SPIRIT_CONTACT_CAMERA');camera=bpy.data.objects.new(camera_data.name,camera_data);scene.collection.objects.link(camera);camera.location=(0,30,4.1);camera.rotation_euler=(Vector((0,0,4.1))-camera.location).to_track_quat('-Z','Y').to_euler();camera_data.type='ORTHO';camera_data.ortho_scale=30.5;scene.camera=camera
 target=OUT/'spirits-contact-sheet.png'
 if target.exists():
  previous=OUT/'history'/report['sourceSha256'];previous.mkdir(parents=True,exist_ok=True);saved=previous/(sha(target)+'-spirits-contact-sheet.png')
  if not saved.exists():shutil.copy2(target,saved)
 scene.render.filepath=str(target);bpy.ops.render.render(write_still=True);report['rendered']=[{'path':target.relative_to(ROOT).as_posix(),'sha256':sha(target),'actualBlenderRender':True,'captureSourceSha256':report['sourceSha256'],'width':2400,'height':900,'anglesDegrees':[0,42],'caption':'Eight original Blender templates, two review angles on neutral moon-lit background; not a game screenshot'}];write(OUT/'report.json',report);print('SPIRITS_CONTACT_READY',flush=True)

if not args.render_only:build()
if args.render or args.render_only:render()
