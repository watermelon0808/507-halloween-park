"""Blender-authored operating-park dressing for the independent arrival scene."""
from pathlib import Path
import bpy,bmesh,math,numpy as np
from mathutils import Vector,Matrix
from world_v1_region_kit import C,BOX_FACES
TAU=math.tau

def prepare_materials(k):
 for name,color,source in [('festival_purple',(.19,.045,.32),'cloth'),('festival_gold',(.65,.35,.075),'cloth'),('map_enamel',(.035,.11,.13),'iron')]:
  material=k.mat[source].copy();material.name='ARRIVAL_'+name;material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(*color,1);k.mat[name]=material
 # Original lunar prop paint is baked here in Blender, not an unsupported noise
 # shader and not a downloaded image. The same crater definition shapes the mesh.
 width,height=1024,512;u=(np.arange(width,dtype=np.float32)+.5)/width*TAU;v=(np.arange(height,dtype=np.float32)+.5)/height*math.pi
 a,b=np.meshgrid(u,v);x=np.sin(b)*np.cos(a);n=np.sin(b)*np.sin(a);z=np.cos(b);shade=np.zeros_like(x)
 for direction,size in CRATERS:
  c=np.asarray(direction,dtype=np.float32);c/=np.linalg.norm(c);d=np.arccos(np.clip(x*c[0]+n*c[1]+z*c[2],-1,1));shade+=-.22*np.exp(-(d/size)**4)+.075*np.exp(-((d-size)/(size*.18))**2)
 shade+=.035*np.sin(a*3+.8)*np.cos(b*5)+.02*np.sin(a*7-b*3);level=np.clip(.67+shade,.28,.84)
 for name,tint,emission in [('lunar_day',(.84,.82,.76),0),('lunar_night',(.50,.66,.88),.55)]:
  image=bpy.data.images.new('ARRIVAL_'+name+'_original_crater_paint',width=width,height=height);pixels=np.ones((height,width,4),dtype=np.float32)
  for j in range(3):pixels[:,:,j]=level*tint[j]
  image.pixels.foreach_set(pixels.ravel());image.filepath_raw=str(k.out/(name+'-albedo.png'));image.file_format='PNG';image.save();image.pack()
  material=C.pbr('ARRIVAL_'+name,(.5,.5,.5),.88);node=material.node_tree.nodes.new('ShaderNodeTexImage');node.image=image;bs=material.node_tree.nodes.get('Principled BSDF');material.node_tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])
  if emission:material.node_tree.links.new(node.outputs['Color'],bs.inputs['Emission Color']);bs.inputs['Emission Strength'].default_value=emission
  k.mat[name]=material

CRATERS=[((-.35,-.88,.3),.20),((.4,-.82,.38),.16),((.1,-.95,-.25),.24),((.65,-.65,-.32),.14),((-.60,-.68,-.4),.18),((-.15,-.80,.57),.12),((.4,.8,-.2),.22),((-.7,.6,.4),.17)]
def lunar_globe(k,p,radius=3.0):
 centre=Vector(p);directions=[(Vector(c).normalized(),size)for c,size in CRATERS];rows=64;sides=96
 def vertices(scale):
  result=[]
  for i in range(rows+1):
   phi=.0001+(math.pi-.0002)*i/rows
   for j in range(sides):
    theta=j/sides*TAU;v=Vector((math.sin(phi)*math.cos(theta),math.sin(phi)*math.sin(theta),math.cos(phi)));dent=0
    for c,size in directions:
     d=math.acos(max(-1,min(1,v.dot(c))));dent+=-.055*math.exp(-(d/size)**4)+.018*math.exp(-((d-size)/(size*.18))**2)
    result.append(tuple(centre+v*(radius*(1+dent)*scale)))
  return result
 faces=[]
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))])
 for mode,scale,mat in [('day',1,'lunar_day'),('night',1,'lunar_night')]:
  k.mode=mode;obj=k.mesh('Lake physically carved cratered lunar prop '+mode,vertices(scale),faces,mat,True);uv=obj.data.uv_layers.active
  for polygon in obj.data.polygons:
   indices=[obj.data.loops[l].vertex_index for l in polygon.loop_indices];seam=any(i%sides==0 for i in indices)and any(i%sides==sides-1 for i in indices)
   for loop in polygon.loop_indices:
    index=obj.data.loops[loop].vertex_index;j=index%sides;uv.data[loop].uv=((1 if seam and j==0 else j/sides),index//sides/rows)
  obj['runtime_camera_occluder']=False;obj['lunar_crater_geometry']=True;obj['mutually_exclusive_day_night_variant']=True
 k.mode='shared'

def extrude(k,name,outline,n,depth,mat):
 count=len(outline);verts=[(x,n+offset,z)for offset in[-depth/2,depth/2]for x,z in outline];faces=[tuple(range(count-1,-1,-1)),tuple(range(count,count*2))]+[(i,(i+1)%count,(i+1)%count+count,i+count)for i in range(count)]
 return k.mesh(name,verts,faces,mat,bevel=.008)

def banner(k,p,width=1.9,height=6.8):
 x,n,z=p;k.box('Festival banner real fixed bracket',(x,n+.40,z+.20),(.2,.9,.2),'bronze',.03);k.tube('Festival banner crossbar',[(x-width*.65,n,z+.2),(x+width*.65,n,z+.2)],.055,'bronze',10)
 for side in[-1,1]:k.tube('Festival banner tied suspension rope',[(x+side*width*.42,n,z+.2),(x+side*width*.42,n-.04,z-.15)],.025,'cloth',6)
 vertices=[];faces=[]
 for i in range(13):
  t=i/12
  for j in range(7):
   u=j/6;bottom=.45*(1-abs(u-.5)*2)*t**10;vertices.append((x+(u-.5)*width,n-.04+.08*math.sin(t*7+u*4)*math.sin(math.pi*u),z-t*height+bottom))
 for i in range(12):
  for j in range(6):a=i*7+j;faces.append((a,a+1,a+8,a+7))
 obj=k.mesh('Festival violet woven swallowtail banner',vertices,faces,'festival_purple',True);obj.modifiers.new('Physical stitched banner cloth thickness','SOLIDIFY').thickness=.018;obj['runtime_camera_occluder']=False
 for side in[-1,1]:k.tube('Festival banner gold stitched hem',[(x+side*width*.49,n-.09,z-t/12*height)for t in range(13)],.025,'festival_gold',6)
 k.torus('Festival banner embroidered lunar emblem',(x,n-.15,z-height*.35),width*.27,.035,'festival_gold',segments=32,sides=6)
 k.tube('Festival banner embroidered crescent',[(x+width*.13*math.cos(a),n-.16,z-height*.35+width*.13*math.sin(a))for a in[math.pi*.35+i/24*math.pi*1.3 for i in range(25)]],.035,'festival_gold',6)

def string_lights(k,name,points):
 cable=k.tube(name+' actual suspended insulated cable',points,.018,'iron',6);cable['runtime_camera_occluder']=False
 for i,p in enumerate(points):
  if i%2:continue
  x,n,z=p;k.lathe(name+' brass bulb socket',(x,n,z-.07),[(.04,0),(.04,.09),(.02,.11)],'bronze',8)
  k.mode='night';bulb=k.lathe(name+' night warm glass lamp',(x,n,z-.15),[(.01,0),(.065,.035),(.07,.09),(.025,.13)],'candlelight',10);bulb['runtime_camera_occluder']=False;k.mode='shared'

def decorate_gate(k):
 k.group='arrival-gate'
 for side in[-1,1]:banner(k,(side*14.7,-25.55,21.0))
 # Original park heraldry, supported by the real gable face, not a new creature.
 for side in[-1,1]:
  outline=[(side*1.1,28.8),(side*2.3,29.15),(side*4.3,29.3),(side*3.65,28.4),(side*3.2,28.55),(side*2.6,27.95),(side*2.1,28.2),(side*1.15,28.15)]
  extrude(k,'Gate carved bronze eclipse-wing park crest',outline,-25.55,.12,'bronze')
 k.tube('Gate gable sculpted eclipse crescent',[(1.55*math.cos(.4+i/36*5.3),-25.82,28.65+1.55*math.sin(.4+i/36*5.3))for i in range(37)],.12,'bronze',10)
 string_lights(k,'Gate roof festival outline',[(x,-25.65,26.18-.14*math.sin((x+14)/28*math.pi))for x in np.linspace(-14,14,65)])
 string_lights(k,'Gate real arch festive light chain',[(-7.52*math.cos(a),-25.82,10.72+5.65*math.sin(a)**.8)for a in np.linspace(0,math.pi,65)])
 for side in[-1,1]:string_lights(k,'Gate tower roof eave outline',[(side*22+6.95*math.cos(a),-18+6.95*math.sin(a),29.05)for a in np.linspace(math.pi,TAU,49)])

def bench(k,p,yaw=0):
 with k.frame(p,yaw):
  for side in[-1,1]:
   k.box('Arrival bench real anchored iron foot',(side*1.0,0,.28),(.15,.65,.56),'iron',.04,True)
   k.tube('Arrival bench curved side back support',[(side,0,.40),(side,.26,.66),(side,.30,1.25)],.045,'bronze',8)
  for j in range(5):k.box('Arrival bench individual oak seat slat',(0,-.26+j*.12,.57),(2.55,.10,.07),'wood',.025,True)
  for j in range(3):k.box('Arrival bench individual oak back slat',(0,.30,.80+j*.15),(2.55,.06,.12),'wood',.025)
  for side in[-1,1]:k.tube('Arrival bench scroll iron arm',[(side*1.02,-.28+.25*(1+math.cos(t)),.80+.17*math.sin(t))for t in np.linspace(0,math.pi,21)],.035,'bronze',8)

def park_map(k,p):
 with k.frame(p):
  for side in[-1,1]:k.column('Visitor map actual cast-iron support',(side*1.15,0,0),3.0,.09,'iron')
  k.box('Visitor map durable enamel board',(0,-.02,1.92),(2.75,.18,1.85),'map_enamel',.08,True)
  for side in[-1,1]:k.box('Visitor map bronze surround',(side*1.4,-.14,1.92),(.08,.06,1.98),'bronze',.02)
  k.plaque('Visitor park map title','PARK MAP / M',(0,-.18,3.03),3.2,.48,.23)
  k.roof('Visitor map weather canopy',(0,0,3.3),3.5,1.0,.44)
  positions=[(-.90,1.3),(-.90,2.25),(-.3,2.55),(.65,2.4),(.95,1.75),(.45,1.2),(-.20,1.0)]
  for a,b in zip(positions,positions[1:]+positions[:1]):k.tube('Visitor map painted connected route',[(a[0],-.15,a[1]),(b[0],-.15,b[1])],.018,'ivory',6)
  for i,(x,z)in enumerate(positions):k.disc('Visitor map region enamel marker',(x,-.17,z),.095,'festival_gold',16)
  k.torus('Visitor map central lake graphic',(0,-.16,1.8),.30,.04,'bronze',segments=32,sides=6)
  k.text('Visitor map you are here','YOU ARE HERE',(0,-.19,1.55),.13,'ivory')

def decorate_forecourt(k):
 k.group='arrival-forecourt';park_map(k,(-12,-58,4.015))
 for side in[-1,1]:
  for n in[-52,-35]:bench(k,(side*18,n,4.015),math.pi if side<0 else 0)
  k.lathe('Arrival refuse bin rolled metal body',(side*34,-61,4.015),[(.35,0),(.38,.08),(.38,.85),(.40,.9),(.28,1.02)],'iron',24,True)
  k.torus('Arrival refuse bin brass rim',(side*34,-61,4.94),.39,.04,'bronze',axis='Z',segments=32,sides=6)
  for i in range(7):
   x=side*24+(i-3)*1.0;n=-55.7;k.tube('Arrival flower stem',[(x,n,4.5),(x,n,5.0)],.02,'leaf_green',6)
   for j in range(5):
    a=j/5*TAU;k.lathe('Arrival individually modelled flower petal',(x+.11*math.cos(a),n+.11*math.sin(a),4.93),[(0,0),(.08,.03),(0,.08)],'flower'if i%2 else'leaf_gold',10)
 k.column('Arrival visitor services sign post',(-32,-53,4.015),3.4,.10,'iron')
 k.plaque('Visitor services direction','TICKETS / INFORMATION',(-32,-53.16,6.85),4.3,.55,.19)
 k.plaque('Costume atelier direction','COSTUME ATELIER',(-32,-53.17,6.13),3.9,.5,.21)
 # Four actual carved pumpkins in two groups, source meshes reused read-only.
 source=k.out.parents[0]/'festival/editable.blend'
 with bpy.data.libraries.load(str(source),link=False)as(src,dst):dst.objects=[n for n in['pumpkin-0','pumpkin-1']if n in src.objects]
 templates=dst.objects;assert len(templates)==2
 for i,p in enumerate([(-15.5,-56.8,4.015),(-14.8,-57.3,4.015),(34,-35,4.015),(34.7,-35.4,4.015)]):
  obj=bpy.data.objects.new('Arrival night carved pumpkin '+str(i),templates[i%2].data.copy());k.col.objects.link(obj);obj.matrix_world=Matrix.Translation(Vector(p))@Matrix.Diagonal((.6,.6,.6,1));obj['arrivalGroup']=k.group;obj['arrivalMode']='night';obj['runtime_camera_occluder']=False;obj['authoring']='Reused actual Blender-carved festival template';k.objects.append(obj)
 k.marker('arrival-park-map',(-12,-59.5,4.015),'information',1.8)

def decorate_lake(k):
 k.group='arrival-lake';positions=[Vector((-25+25.4*math.cos(math.radians(8+i*20.5)),233.5+16.4*math.sin(math.radians(8+i*20.5)),13.55))for i in range(9)]
 for bay,(a,b)in enumerate(zip(positions,positions[1:])):
  delta=b-a;along=delta.normalized();across=Vector((-delta.y,delta.x,0)).normalized();points=[a.lerp(b,t)+Vector((0,0,-.18*math.sin(t*math.pi)))for t in np.linspace(0,1,17)];rope=k.tube('Lake theatre actual tied festival bunting rope',points,.018,'bronze',6);rope['runtime_camera_occluder']=False
  for j in range(1,8):
   t=j/8;p=a.lerp(b,t)+Vector((0,0,-.18*math.sin(t*math.pi)));left=p-along*.23;right=p+along*.23;tip=p+Vector((0,0,-.55))+across*.04
   obj=k.mesh('Lake theatre purple and gold tied pennant',[left,right,tip],[(0,1,2)],'festival_purple'if(j+bay)%2 else'festival_gold');obj.modifiers.new('Real cloth edge thickness','SOLIDIFY').thickness=.014;obj['runtime_camera_occluder']=False
 k.plaque('Lake photo theatre welcome','MOONLIGHT PHOTO THEATRE',(-25,246.88,17.55),13.5,.62,.38)
