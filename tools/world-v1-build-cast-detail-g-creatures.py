"""Selective G creature/elder character modelling from read-only F sources.

Append each real original hierarchy, preserve its native rig/UV/artwork and
clips, and author actual identity-specific anatomy/garment surfaces. Every
output remains pending multi-angle original-likeness review.
"""
from pathlib import Path
import bpy,importlib.util,json,math,sys
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('_g_creature_util',ROOT/'tools/world-v1-build-cast-detail-g-forest-human.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);A=G.A;TAU=math.tau
F=ROOT/'assets/production/world-v1/parade-cast-f';TARGET=G.TARGET
OWN=['totoro','totoro-small','kodama','jiji','calcifer','turnip-head','oshira','boh','yubaba','zeniba','kamaji','catbus','forest-spirit','yakul','haku','river-spirit']
def meshes():return[o for o in A.CTX['root'].children_recursive if o.type=='MESH']
def found(term):return next(o for o in meshes()if term in o.name)
def material(term):return next(m for o in meshes()for m in o.data.materials if term in m.name)
def discard(term):
 for o in list(meshes()):
  if term in o.name:bpy.data.objects.remove(o,do_unlink=True)
def bone(name):return A.CTX['prefix']+name
def add_joint(name,h,t,parent):G.add_bones([(name,h,t,parent)])
def add_pose(row,roles):
 rig=A.CTX['rig'];prefix=A.CTX['prefix']
 for label,clipname in row['clips'].items():
  action=bpy.data.actions[clipname];rig.animation_data_create();rig.animation_data.action=action;duration=(action.frame_range[1]-action.frame_range[0])/30
  for frame in range(0,round(duration*30)+1,2):
   phase=frame/max(1,duration*30)*TAU;envelope=math.sin(phase/2)**2
   for name,rotation,phaseShift in roles:
    b=rig.pose.bones.get(prefix+name)
    if not b:continue
    e=math.sin(phase+phaseShift)if label in['idle','walk','parade']else envelope;amount=.20 if label=='idle'else 1.0;b.rotation_mode='XYZ';b.rotation_euler=tuple(v*e*amount for v in rotation);b.keyframe_insert('rotation_euler',frame=frame,group=b.name)
 rig.animation_data.action=None

def toes(row):
 id=row['id'];pfx=A.CTX['prefix'];rig=A.CTX['rig'];roles=[]
 # Add lower/paw joints only where the actual existing rig was single-stage.
 names=[b.name[len(pfx):]for b in rig.data.bones if b.name.startswith(pfx)]
 candidates=[n for n in names if n.startswith(('Front_','Back_','Leg_'))and not n.startswith('Leg_')or id in['totoro','totoro-small','boh']and n.startswith('Leg_')]
 for n in candidates:
  old=rig.data.bones[pfx+n];h=old.head_local.copy();t=old.tail_local.copy();joint=h.lerp(t,.66);end=t+Vector((0,.03,0));new=n+'_G_lower';add_joint(new,tuple(joint),tuple(end),n)
  for obj in meshes():
   group=obj.vertex_groups.get(pfx+n)
   if not group:continue
   distal=obj.vertex_groups.get(pfx+new)or obj.vertex_groups.new(name=pfx+new)
   for vertex in obj.data.vertices:
    entry=next((x for x in vertex.groups if x.group==group.index),None)
    if entry is None:continue
    u=max(0,min(1,(joint.z+.045-vertex.co.z)/.075));weight=entry.weight
    if u>0:group.add([vertex.index],weight*(1-u),'REPLACE');distal.add([vertex.index],weight*u,'REPLACE')
  roles.append((new,(-.12,0,0),0 if n.endswith('L')else math.pi))
 add_pose(row,roles)

def fur_layers(row,kind):
 id=row['id'];h=row['height'];white=material('small_totoro_white'if id=='totoro-small'else'totoro_fur'if id=='totoro'else'jiji_near_black'if id=='jiji'else'deer_spirit_red_fur'if id=='forest-spirit'else'yakul_copper_coat'if id=='yakul'else'catbus')
 white['G_materialClass']='hair'
 if id in['totoro','totoro-small']:
  scale=h/2.15;tuft=A.material('G_'+id+'_actual_silhouette_fur',(.84,.84,.73)if id=='totoro-small'else(.32,.34,.33),.92);tuft['G_materialClass']='hair'
  for j in range(104 if id=='totoro'else 52):
   a=j*2.39996323;z=(.25+(j%17)/16*1.35)*scale;rx=float(__import__('numpy').interp(z/scale,[.25,.55,.9,1.2,1.5,1.7],[.54,.67,.70,.65,.53,.36]))*scale;ry=rx*.71;p=Vector((rx*math.cos(a),ry*math.sin(a),z))
   if p.y>.12*scale and z>1.25*scale:continue
   n=Vector((math.cos(a),math.sin(a),.15)).normalized();side=Vector((-math.sin(a),math.cos(a),0));v=[tuple(p-side*.008*scale),tuple(p+side*.008*scale),tuple(p+n*.012*scale+Vector((0,0,.028*scale)))];A.mesh('G small layered silhouette fur tuft '+str(j),v,[(0,1,2)],tuft,'Head'if z>1.30*scale else'Spine')
  if id=='totoro':
   leaf=material('leaf');discard('actual leaf on head');verts=[];faces=[]
   for i in range(25):
    u=i/24;x=(u-.5)*.53*scale;width=.15*math.sin(u*math.pi)**.7*scale
    for j in range(9):v=j/8-.5;verts.append((x,v*width*2,1.83*scale+.045*scale*math.sin(u*math.pi)-.018*scale*abs(v)*2))
   for i in range(24):
    for j in range(8):a=i*9+j;faces.append((a,a+1,a+10,a+9))
   A.mesh('G actually curved heart leaf blade',verts,faces,leaf,'Head');A.tube('G leaf central vein',[(-.26*scale,0,1.83*scale),(0,0,1.875*scale),(.26*scale,0,1.83*scale)],.002*scale,leaf,'Head',8,8)
  toes(row)
 elif id=='jiji':
  # Real eyelid rims replace sticker-like external eye outlines; retain the
  # iconic huge whites but flatten their depth into the actual skull surface.
  eye_white=material('jiji_eye_cream');discard('huge cream eye');body=next(o for o in meshes()if'continuous_'in o.name)
  for v in body.data.vertices:
   if v.co.y>.320 and abs(abs(v.co.x)-.071)<.028 and abs(v.co.z-.425)<.035:v.co.y-=.045
  def surface(x,z):return .20+.13*math.sqrt(max(.001,1-(x/.145)**2-((z-.40)/.14)**2))
  for sign,side in[(1,'L'),(-1,'R')]:
   v=[];f=[];steps=64;rings=12;cx=sign*.071;cz=.425
   for i in range(rings+1):
    radius=i/rings
    for j in range(steps):a=j/steps*TAU;x=cx+.061*math.cos(a)*radius;z=cz+.062*math.sin(a)*radius;v.append((x,surface(x,z)+.002+.0025*(1-radius*radius),z))
   for i in range(rings):
    for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;f.append((a,b,b+steps,a+steps))
   A.mesh('G Jiji genuinely skull-following eye white '+side,v,f,eye_white,'Head');py=surface(cx,cz)+.0060;A.orb('G Jiji real dark rounded iris '+side,(cx,py,cz),(.018,.0025,.020),white,'Head',48,28)
   for upper in[True,False]:
    pts=[]
    for j in range(33):a=(j/32*math.pi)+(0 if upper else math.pi);x=cx+.061*math.cos(a);z=cz+.062*math.sin(a);pts.append((x,surface(x,z)+.0038,z))
    A.tube('G Jiji conformal eyelid rim '+side+str(upper),pts,.0015,white,'Head',8,2)
   A.tube('G Jiji cheek whisker '+side,[(sign*.075,.31,.364),(sign*.18,.32,.37),(sign*.235,.31,.385)],.0009,white,'Head',8,8)
   for end,y in[('Front',.14),('Back',-.18)]:
    for j in[-1,0,1]:A.tube('G Jiji paw fine toe '+side+end+str(j),[(sign*.073+j*.013,y+.082,.039),(sign*.073+j*.013,y+.10,.023)],.0009,white,end+'_'+side,8,3)
   A.tube('G Jiji small muzzle crease '+side,[(0,.353,.352),(sign*.013,.350,.345),(sign*.025,.345,.350)],.0013,white,'Head',8,6)
  toes(row)
 else:
  # Actual hoof seams, nostrils and fine ear rims respect each deer design.
  ink=A.material('G_'+id+'_nostril_and_hoof_seam',(.045,.029,.020),.85);scale=1.15 if id=='forest-spirit'else.82
  for sign,side in[(1,'L'),(-1,'R')]:
   for end,y in[('Front',.35),('Back',-.43)]:A.tube('G cloven hoof cleft '+end+side,[(sign*.21,y+.11,.015),(sign*.21,y+.11,.047),(sign*.21,y+.075,.083)],.0015,ink,'Shin_'+end+'_'+side,8,5)
   for j in range(20):
    z=(1.02+j*.024)*scale;x=sign*(.12+.016*math.sin(j));A.tube('G short cheek neck fur strand '+side+str(j),[(x,.51,z),(x+sign*.012,.53,z-.013),(x+sign*.008,.52,z-.035)],[.004,.005,.0003],white,'Head',8,4)
   A.orb('G recessed natural deer nostril '+side,(sign*.048,1.045 if id=='forest-spirit'else.965,1.47*scale if id=='forest-spirit'else 1.39*scale),(.009,.002,.007),ink,'Head',24,16)

def kodama(row):
 body=next(o for o in meshes()if'continuous_'in o.name);mat=body.data.materials[0];black=material('kodama_deep_holes');discard('large eccentric eye');discard('small offcentre eye');discard('low small mouth')
 # Physically carved, rounded cavities rather than black marbles placed on
 # top of the forehead. Boolean preserves existing native weights.
 body.data.materials.append(black);black_slot=len(body.data.materials)-1
 for index,(cx,cy,cz,rx,rz)in enumerate([(.065,.147,.68,.055,.063),(-.10,.135,.72,.033,.039),(-.06,.145,.586,.030,.033)]):
  bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=36,location=(cx,cy+.014,cz));cut=bpy.context.object;cut.scale=(rx,.058,rz);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);mod=body.modifiers.new('G real asymmetric face cavity '+str(index),'BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut;bpy.context.view_layer.objects.active=body;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
  for poly in body.data.polygons:
   center=sum((body.data.vertices[k].co for k in poly.vertices),Vector())/len(poly.vertices)
   if((center.x-cx)/rx)**2+((center.z-cz)/rz)**2<.98 and center.y<cy+.015:poly.material_index=black_slot
 for v in body.data.vertices:
  total=sum(g.weight for g in v.groups)
  if total<.999:
   group=body.vertex_groups.get(bone('Head'))or body.vertex_groups.new(name=bone('Head'));group.add([v.index],1 if total<.0001 else 1-total,'ADD')
 body['G_specificSculpt']='Real cut asymmetrical eye and mouth depressions, smooth aperture geometry and native tilted head performance retained.'

def elder(row):
 id=row['id'];skin=material('granny_warm_skin');skin['G_materialClass']='skin';discard('under eye age crease');discard('forehead crease');dark=material('granny_soft_wrinkle')
 body=next(o for o in meshes()if o.data.materials[0]==skin)
 # Carve shallow anatomically placed creases into the actual merged cheeks,
 # nose and eyelids; do not paste brown tubes onto the face.
 for v in body.data.vertices:
  x,y,z=v.co
  if y<.15 or z<.77:continue
  depth=0
  for sign in[-1,1]:
   for k in range(3):center=1.025-k*.023+.020*((abs(x)-.22)/.15)**2;depth+=.0038*math.exp(-((z-center)/.004)**2)*math.exp(-((x-sign*.23)/.13)**6)
   smile=.16+.10*max(0,min(1,(.98-z)/.16));depth+=.004*math.exp(-((abs(x)-smile)/.006)**2)*math.exp(-((z-.91)/.13)**6)
  if z>1.32:depth+=.0028*math.exp(-((z-(1.37-.04*(x/.3)**2))/.004)**2)
  v.co.y-=depth
 cloth=material('granny_heavy_blue_gown');cloth['G_materialClass']='cloth'
 for o in meshes():
  if o.data.materials[0]!=cloth:continue
  for v in o.data.vertices:
   x,y,z=v.co
   if z<.56:
    a=math.atan2(y,x);w=.004*math.sin(a*17)*math.sin(max(0,min(1,(.56-z)/.50))*math.pi/2);v.co.x+=w*math.cos(a);v.co.y+=w*math.sin(a)
 gold=material('granny_gold')
 for sign,side in[(1,'L'),(-1,'R')]:
  for j in range(3):A.tube('G actual fine gemstone setting prong '+side+str(j),[(sign*.5+(j-1)*.034-.012,.164,.287),(sign*.5+(j-1)*.034,.178,.303),(sign*.5+(j-1)*.034+.012,.164,.287)],.0017,gold,'Arm_'+side,8,5)
  hair=next(o for o in meshes()if o.data.materials[0]==material('granny_ivory_updo'))
  for j in range(24):
   points=[]
   for k in range(25):
    u=k/24;x=sign*(.10+j*.014+.018*math.sin(u*math.pi));z=1.425+.24*u;hit,location,normal,_=hair.ray_cast(Vector((x,.8,z)),Vector((0,-1,0)))
    if hit:points.append(tuple(location+normal*.0015))
   if len(points)>2:A.tube('G hair-surface projected tapered updo strand '+side+str(j),points,[.0003+.0012*math.sin(k/(len(points)-1)*math.pi)for k in range(len(points))],material('granny_hair_fine_shadows'),'Head',8,2)
 if id=='zeniba':
  basket=material('zeniba_woven_basket')
  for j in range(12):z=.09+j*.013;A.tube('G basket real woven course '+str(j),[(.5+.16*math.cos(a),.17+.11*math.sin(a),z)for a in [k/64*TAU for k in range(65)]],.0025,basket,'Arm_L',8,1)

def forest_spirit_face(row):
 """Reconstruct the actual wide red/ivory living face seen in mononoke026.

The prior long flat red plate and hanging parallel ribbons were not sufficient
as an interpretation of the film design. Body, crown and native rig stay put.
 """
 import numpy as np
 discard('narrow deer head');discard('sculpted long human spirit face');discard('sculpted ivory V shaped nose bridge');discard('actual large green spirit eye');discard('red calm spirit iris');discard('dark spirit pupil');discard('spirit upper eyelid');discard('flowing volumetric white cheek fur');discard('small actual spirit nose');discard('quiet spirit mouth');discard('long cream chest mane');discard('G short cheek neck fur strand');discard('G recessed natural deer nostril')
 profiles=[(1.43,.065,.09,.62),(1.50,.12,.15,.68),(1.64,.185,.225,.74),(1.80,.225,.245,.74),(1.94,.235,.24,.74),(2.035,.16,.17,.72),(2.085,.035,.055,.70)];zmin,zmax=profiles[0][0],profiles[-1][0];eye_z=1.886
 def at(z,k):return float(np.interp(z,[p[0]for p in profiles],[p[k]for p in profiles]))
 def surface(x,z):
  rx,ry,cy=at(z,1),at(z,2),at(z,3);front=cy+ry*math.sqrt(max(.001,1-(x/rx)**2));nose=.040*math.exp(-(x/.036)**2-((z-1.69)/.15)**2);orbits=.009*math.exp(-((abs(x)-.095)/.070)**4-((z-eye_z)/.035)**2);fold=0
  for k in range(5):center=eye_z-.045-k*.033+.011*((abs(x)-.10)/.09)**2;fold+=.007*math.exp(-((z-center)/.006)**2)*math.exp(-((abs(x)-.10)/.082)**8)
  return front+nose-orbits-fold
 skin=A.material('G_forest_spirit_original_living_face',(.40,.21,.10),.77);skin['G_materialClass']='skin';verts=[];faces=[];uv=[];rows=192;sides=160
 for i in range(rows+1):
  z=zmin+(zmax-zmin)*i/rows;rx,ry,cy=at(z,1),at(z,2),at(z,3)
  for j in range(sides):a=j/sides*TAU;x=rx*math.sin(a);y=surface(x,z)if math.cos(a)>=0 else cy-ry*abs(math.cos(a));verts.append((x,y,z));uv.append((j/sides,i/rows))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 faces.extend([tuple(range(sides-1,-1,-1)),tuple(rows*sides+j for j in range(sides))]);headmesh=A.mesh('G forest spirit actual continuous broad cheek orbit nose and folded red face',verts,faces,skin,'Head',uv)
 # The front is the cylindrical UV seam. Give the wrap face its own loop
 # coordinate at U=1, rather than interpolating .99 all the way back to 0.
 for poly in headmesh.data.polygons:
  coords=[headmesh.data.uv_layers.active.data[k].uv.x for k in poly.loop_indices]
  if max(coords)-min(coords)>.5:
   for k in poly.loop_indices:
    if headmesh.data.uv_layers.active.data[k].uv.x<.5:headmesh.data.uv_layers.active.data[k].uv.x+=1
 size=1024;u,v=np.meshgrid((np.arange(size)+.5)/size,(np.arange(size)+.5)/size);angle=u*TAU;z=zmin+(zmax-zmin)*v;rx=np.interp(z,[p[0]for p in profiles],[p[1]for p in profiles]);x=rx*np.sin(angle);rgba=np.ones((size,size,4),np.float32);rgba[:,:,:3]=(.40,.21,.10);front=np.cos(angle)>.30;red=front&(abs(x)<rx*.90)&(z>1.46)&(z<2.035);rgba[red,:3]=(.43,.10,.087);bridge=front&(((abs(x)<.029)&(z>1.585)&(z<1.91))|((z>1.82)&(abs(x)<.026+(z-1.82)*.90)));rgba[bridge,:3]=(.74,.70,.53)
 for k in range(5):
  center=eye_z-.045-k*.033+.011*((abs(x)-.10)/.09)**2;crease=np.exp(-((z-center)/.007)**2)*np.exp(-((abs(x)-.10)/.082)**8);rgba[:,:,:3]*=(1-.17*crease*red)[:,:,None]
 rgba[:,:,:3]*=(.99+.007*np.sin(u*TAU*139)*np.cos(v*TAU*173))[:,:,None];image=next(n.image for n in skin.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'));G.reset_image(image,size,rgba)
 green=A.material('G_forest_spirit_actual_green_eye',(.48,.68,.48),.35);red_iris=A.material('G_forest_spirit_real_red_iris',(.48,.055,.065),.33);pupil=G.mat('pupil',(.012,.018,.016),.30,'solid');dark=A.material('G_forest_spirit_eyelid_and_mouth',(.055,.032,.029),.82);ivory=A.material('G_forest_spirit_layered_ivory_fur',(.74,.70,.53),.91);ivory['G_materialClass']='hair'
 for sign,side in[(1,'L'),(-1,'R')]:
  cx=sign*.095;cz=eye_z;verts=[];faces=[];steps=64;rings=12
  for i in range(rings+1):
   radius=i/rings
   for j in range(steps):a=j/steps*TAU;x=cx+.069*math.cos(a)*radius;z=cz+(.024 if math.sin(a)>0 else .020)*math.sin(a)*radius+sign*(x-cx)*.04;verts.append((x,surface(x,z)+.002+.004*(1-radius*radius),z))
  for i in range(rings):
   for j in range(steps):a=i*steps+j;b=i*steps+(j+1)%steps;faces.append((a,b,b+steps,a+steps))
  A.mesh('G forest spirit actual relaxed green almond '+side,verts,faces,green,'Head');py=surface(cx,cz)+.009;A.orb('G forest spirit physical red iris '+side,(cx,py,cz),(.028,.0024,.024),red_iris,'Head',48,28);A.orb('G forest spirit dark living pupil '+side,(cx,py+.003,cz),(.009,.0015,.018),pupil,'Head',40,24)
  for upper in[True,False]:
   points=[]
   for j in range(33):a=j/32*math.pi+(0 if upper else math.pi);x=cx+.069*math.cos(a);z=cz+(.024 if upper else.020)*math.sin(a)+sign*(x-cx)*.04;points.append((x,surface(x,z)+.004,z))
   A.tube('G forest spirit curved anatomical lid '+side+str(upper),points,.0035,dark,'Head',12,2)
  # Unequal, overlapping volumetric fur clumps follow the wide cheek outline;
  # no straight parallel hanging ribbons cover the eyes.
  for j in range(18):
   column=j%6;layer=j//6;start=(sign*(.188+.022*math.sin(j*2.4)),.92-layer*.018,1.99-layer*.13-.019*math.sin(j));mid=(sign*(.251+.031*math.sin(j*1.8)),.98-layer*.017,1.79-layer*.12-.026*math.cos(j*.8));end=(sign*(.220+.052*math.sin(j*.9)),.92-layer*.012,1.54-layer*.095-.032*math.cos(j*1.3));G.lock('G forest spirit layered cheek fur '+side+str(j),[start,mid,end],[.002,.016+.006*math.sin(j)**2,.0006],[.002,.009,.0005],ivory,'Head',30)
  for j in range(5):
   x=sign*(.028+j*.026);G.lock('G forest spirit V shaped ivory brow tuft '+side+str(j),[(x,.94,2.05),(x+sign*.014,1.003,1.96),(x+sign*.026,.995,1.932)],[.005,.017,.0005],[.004,.008,.0004],ivory,'Head',22)
 A.orb('G forest spirit soft triangular nose center',(0,surface(0,1.595)+.008,1.595),(.035,.012,.019),dark,'Head',48,28)
 points=[]
 for j in range(41):u=j/40;x=(u-.5)*.15;z=1.515+.018*(abs(x)/.075)**1.2;points.append((x,surface(x,z)+.0028,z))
 A.tube('G forest spirit quiet curved real mouth',points,.0028,dark,'Head',12,2)
 for j in range(13):
  x=(j-6)*.017;obj=G.lock('G forest spirit irregular deep chest mane '+str(j),[(x,.65,1.52-.025*math.sin(j)),(x*1.35+.015*math.sin(j),.70,1.25),(x*.9+.023*math.sin(j*1.9),.59+.03*math.cos(j),1.00-.045*math.sin(j)**2)],[.010,.020+.006*math.sin(j*2)**2,.0007],[.008,.014,.0005],ivory,'Head',34);G.blend_joint(obj,'Head','Spine',1.30,.15)
 row['specificRevision']='Entire forest-god head rebuilt from actual official mononoke026: continuous broad red/ivory face with carved under-eye folds, integrated nose volume, relaxed green/red eyes, real curved mouth, physically layered cheek/brow/chest fur. Original deer body, branching crown, native gait and semantic sockets retained.'
 row['remaining']=['Full source front/back/side/face and original-character comparison still pending','Fan reconstruction; not accepted as final film likeness merely because the broad identity is visible']

def other(row):
 id=row['id']
 if id=='boh':
  skin=material('boh_warm_skin');skin['G_materialClass']='skin'
  for sign,side in[(1,'L'),(-1,'R')]:
   for j in range(4):
    x=sign*.47+(j-1.5)*.034;A.tube('G Boh soft actual separate finger '+side+str(j),[(x,.19,.345),(x,.224,.300),(x,.235,.265)],[.015,.017,.007],skin,'Arm_'+side,16,9)
   for j in range(5):A.orb('G Boh individual rounded toe '+side+str(j),(sign*.24+(j-2)*.033,.295,.067),(.018,.033,.020),skin,'Leg_'+side,24,16)
  bib=material('boh_red_bib');A.tube('G Boh stitched bib lower binding',[(-.28,.275,.43),(-.21,.29,.28),(0,.30,.215),(.21,.29,.28),(.28,.275,.43)],.0025,bib,'Spine',10,12);toes(row)
 elif id=='oshira':
  white=material('oshira_radish_white');obj=next(o for o in meshes()if o.data.materials[0]==white)
  for v in obj.data.vertices:
   x,y,z=v.co;a=math.atan2(y,x);w=.004*math.cos(a*7+z*2)*math.exp(-((z-1.0)/.7)**2);v.co.x+=w*math.cos(a);v.co.y+=w*math.sin(a)
  red=material('oshira_red_bowl');A.tube('G Oshira rounded real vessel rim',[(.55*math.cos(a),-.01+.39*math.sin(a),2.014)for a in[k/96*TAU for k in range(97)]],.006,red,'Head',12,1)
 elif id=='turnip-head':
  black=material('turnip_black_wool');purple=material('turnip_purple_bow');discard('purple bow loop');discard('bow centre')
  for sign in[-1,1]:
   v=[];f=[]
   for i in range(25):
    u=i/24;x=sign*(.018+.175*u);w=.012+.059*math.sin(u*math.pi)**.7
    for j in range(9):q=j/8-.5;v.append((x,.185+.018*math.cos(q*TAU)*math.sin(u*math.pi),1.45+q*w*2))
   for i in range(24):
    for j in range(8):a=i*9+j;f.append((a,a+1,a+10,a+9))
   A.mesh('G Turnip real folded woven bow '+str(sign),v,f,purple,'Spine')
  A.tube('G Turnip pinched central bow tie',[(0,.18,1.415),(0,.188,1.45),(0,.18,1.485)],[.015,.018,.015],purple,'Spine',20,6)
  for o in meshes():
   if'long separate flapping coat tail'in o.name:
    # Actual thick garment panels acquire a curved cut hem and sewn edges.
    for v in o.data.vertices:v.co.y-=.025*math.sin((1.14-v.co.z)/.49*math.pi)
 elif id=='calcifer':
  orange=material('calcifer_orange');gold=material('calcifer_gold_core');roles=[]
  for j in range(3):
   x=(j-1)*.18;name='G_FlameTip_'+str(j);add_joint(name,(x,0,.66),(x,0,.99),'Head');roles.append((name,(0,.10,(j-1)*.08),j*.7))
  flame=next(o for o in meshes()if o.data.materials[0]==orange)
  for vertex in flame.data.vertices:
   if vertex.co.z<.72:continue
   j=min(2,max(0,round(vertex.co.x/.18)+1));group=flame.vertex_groups.get(bone('G_FlameTip_'+str(j)))or flame.vertex_groups.new(name=bone('G_FlameTip_'+str(j)));w=min(.85,(vertex.co.z-.72)/.30)
   for influence in list(vertex.groups):flame.vertex_groups[influence.group].add([vertex.index],influence.weight*(1-w),'REPLACE')
   group.add([vertex.index],w,'REPLACE')
  add_pose(row,roles)
 elif id=='kamaji':
  import bmesh
  skin=material('kamaji_aged_skin');skin['G_materialClass']='skin';old_skin=next(o for o in meshes()if o.data.materials[0]==skin);bm=bmesh.new();bm.from_mesh(old_skin.data);bmesh.ops.delete(bm,geom=[v for v in bm.verts if abs(v.co.x)>.70 and v.co.z<.9],context='VERTS');bm.to_mesh(old_skin.data);bm.free();roles=[]
  for sign,side in[(1,'L'),(-1,'R')]:
   for index in range(3):
    parent='Arm_'+side if index==0 else'Arm_'+str(index)+side;p=Vector((sign*(.84+index*.16),.12,.70-index*.14));elbow=Vector((sign*.54,-.04,.67-index*.13));fore='G_Fore_'+str(index)+side;hand='G_Hand_'+str(index)+side;defs=[(fore,tuple(elbow),tuple(p),parent),(hand,tuple(p),tuple(p+Vector((0,.018,-.052))),fore)];digits=[]
    for j in range(4):
     base=p+Vector(((j-1.5)*.018,.014,-.028));joint=base+Vector((0,.013,-.030));tip=base+Vector((0,.023,-.059+abs(j-1.5)*.003));name='G_WorkFinger_'+str(index)+side+str(j);defs.extend([(name,tuple(base),tuple(joint),hand),(name+'_tip',tuple(joint),tuple(tip),name)]);digits.append((name,base,joint,tip))
    G.add_bones(defs)
    for obj in meshes():
     group=obj.vertex_groups.get(bone(parent))
     if not group:continue
     distal=obj.vertex_groups.get(bone(fore))or obj.vertex_groups.new(name=bone(fore))
     for vertex in obj.data.vertices:
      entry=next((g for g in vertex.groups if g.group==group.index),None)
      if entry is None:continue
      w=entry.weight;t=max(0,min(1,(abs(vertex.co.x)-.49)/max(.06,abs(p.x)-.49)));group.add([vertex.index],w*(1-t),'REPLACE');distal.add([vertex.index],w*t,'REPLACE')
    A.orb('G Kamaji actually sculpted wrist palm '+str(index)+side,tuple(p+Vector((0,.012,-.018))),(.040,.026,.040),skin,hand,40,24)
    for name,base,joint,tip in digits:
     finger=A.tube('G Kamaji real two-joint working finger '+name,[tuple(base),tuple(joint),tuple(tip)],[.009,.010,.004],skin,name,16,9);finger.vertex_groups.clear();g1=finger.vertex_groups.new(name=bone(name));g2=finger.vertex_groups.new(name=bone(name+'_tip'))
     for vertex in finger.data.vertices:
      t=max(0,min(1,(joint.z+.008-vertex.co.z)/.023));g1.add([vertex.index],1-t,'REPLACE');g2.add([vertex.index],t,'REPLACE')
     roles.extend([(name,(.08,0,0),index*.6),(name+'_tip',(.12,0,0),index*.6)])
    A.tube('G Kamaji visible opposable thumb '+str(index)+side,[tuple(p+Vector((sign*.027,.005,.006))),tuple(p+Vector((sign*.052,.019,-.022))),tuple(p+Vector((sign*.057,.030,-.042)))],[.012,.011,.004],skin,hand,16,9);roles.append((fore,(.045,0,0),index*.7))
  add_pose(row,roles)
 elif id=='catbus':
  fur=material('catbus_warm_fur');fur['G_materialClass']='hair';ink=A.material('G_catbus_paw_and_muzzle_seam',(.11,.045,.018),.82)
  for obj in list(meshes()):
   if'paw'in obj.name.lower()or'foot'in obj.name.lower():
    center=sum((v.co for v in obj.data.vertices),Vector())/len(obj.data.vertices);group=obj.vertex_groups[0].name[len(A.CTX['prefix']):]
    for j in[-1,0,1]:A.tube('G Catbus working paw toe '+obj.name+str(j),[tuple(center+Vector((j*.025,.065,.02))),tuple(center+Vector((j*.025,.09,-.003)))],.0018,ink,group,8,4)
 elif id in['haku','river-spirit']:
  # Keep the corrected long S body and its many-segment animation. Add native
  # narrow mane fibres and fine face-scale/nostril detail rather than shortening.
  white=material('haku_long_pearl_fur'if id=='haku'else'river_spirit_pale_body');ink=A.material('G_'+id+'_fine_face_crease',(.12,.23,.22),.78)
  head=bpy.data.objects[row['headSocket']].matrix_world.translation
  for sign in[-1,1]:
   A.orb('G real soft nostril '+str(sign),tuple(head+Vector((sign*.045,.32,-.04))),(.009,.003,.006),ink,'Head',24,16)
  for obj in list(meshes()):
   if'mane lock'in obj.name or'flowing mane'in obj.name:
    for v in obj.data.vertices:v.co.x+=.0017*math.sin(v.co.y*33+v.co.z*17)

def yakul_head(row):
 # The official mononoke002 image shows lateral dark antelope eyes, a long
 # sculpted muzzle and actual cream throat fur, not front-facing white balls.
 import bmesh
 fur=material('yakul_copper_coat');cream=material('deer_cream');dark=A.material('G_yakul_deep_lateral_eye',(.028,.020,.014),.38);rim=A.material('G_yakul_lid_and_nose',(.11,.060,.028),.64);cheek=A.material('G_yakul_soft_muzzle',(.66,.54,.33),.83);cheek['G_materialClass']='hair'
 old=next(o for o in meshes()if o.data.materials[0]==fur)
 # Remove the real original head/neck influence rather than making a flat
 # spatial cut across the throat: that old cut left an open collar gap.
 remove_indices={v.index for v in old.data.vertices if any(old.vertex_groups[g.group].name==bone('Head')and g.weight>.5 for g in v.groups)}
 bm=bmesh.new();bm.from_mesh(old.data);bm.verts.ensure_lookup_table();bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index in remove_indices],context='VERTS');bm.to_mesh(old.data);bm.free()
 for term in['deer calm eye','light narrow muzzle','white forehead blaze','G short cheek neck fur strand','G recessed natural deer nostril','real bridle strap']:discard(term)
 prof=[(.72,.16,.16,.30),(.88,.132,.135,.465),(1.00,.085,.095,.550),(1.075,.055,.090,.680),(1.115,.072,.145,.775),(1.150,.091,.178,.790),(1.205,.103,.153,.735),(1.265,.100,.120,.685),(1.325,.094,.085,.625),(1.380,.052,.051,.580),(1.425,.001,.001,.565)]
 head=A.loft('G Yakul continuous antelope brow cheek nasal bridge and muzzle',prof,fur,'Head',sides=128)
 def surface(x,z):
  hit,point,normal,face=head.ray_cast(Vector((x,2.0,z)),Vector((0,-1,0)))
  if hit:return point.y
  rx=float(G.np.interp(z,[p[0]for p in prof],[p[1]for p in prof]));ry=float(G.np.interp(z,[p[0]for p in prof],[p[2]for p in prof]));cy=float(G.np.interp(z,[p[0]for p in prof],[p[3]for p in prof]));return cy+ry*math.sqrt(max(.001,1-(x/rx)**2))
 # Original UV colour is authored as a conformal pale muzzle/blaze on this
 # same head, with no oval plate floating in front of the nose.
 for centerx,centerz,wx,wz in[(0,1.145,.077,.030),(0,1.310,.019,.050)]:
  vs=[];fs=[]
  for i in range(13):
   r=i/12
   for j in range(64):a=j/64*TAU;x=centerx+wx*math.cos(a)*r;z=centerz+wz*math.sin(a)*r;vs.append((x,surface(x,z)+.0008,z))
  for i in range(12):
   for j in range(64):a=i*64+j;b=i*64+(j+1)%64;fs.append((a,b,b+64,a+64))
  A.mesh('G Yakul conformal natural muzzle or narrow blaze '+str(centerz),vs,fs,cheek if centerz<1.2 else cream,'Head')
 for sign,side in[(1,'L'),(-1,'R')]:
  cx=sign*.079;cz=1.254;vs=[];fs=[]
  for i in range(13):
   r=i/12
   for j in range(64):a=j/64*TAU;x=cx+.021*math.cos(a)*r;z=cz+.0105*math.sin(a)*r+sign*(x-cx)*.12;vs.append((x,surface(x,z)+.0015+.0015*(1-r*r),z))
  for i in range(12):
   for j in range(64):a=i*64+j;b=i*64+(j+1)%64;fs.append((a,b,b+64,a+64))
  A.mesh('G Yakul actual dark side-set almond eye '+side,vs,fs,dark,'Head')
  for upper in[False,True]:
   pts=[]
   for j in range(33):a=j/32*math.pi+(0 if upper else math.pi);x=cx+.021*math.cos(a);z=cz+.0105*math.sin(a)+sign*(x-cx)*.12;pts.append((x,surface(x,z)+.0024,z))
   A.tube('G Yakul anatomical eyelid '+side+str(upper),pts,.0015,rim,'Head',10,2)
  A.orb('G Yakul subtle small living eye glint '+side,(cx-.004,surface(cx,cz)+.004,cz+.003),(.0022,.0006,.0020),cream,'Head',20,12)
  A.orb('G Yakul recessed nostril '+side,(sign*.036,surface(sign*.036,1.162)+.001,1.162),(.010,.002,.005),rim,'Head',32,18)
  # Folded, tapered ear has a broad root and a real curved rim, not a triangle.
  vs=[];fs=[]
  for i in range(25):
   u=i/24;cx0=sign*(.070+.230*u);cz0=1.316+.050*math.sin(u*math.pi)+.012*u;w=.005+.036*math.sin(u*math.pi)**.8
   for j in range(9):q=j/8-.5;vs.append((cx0,.595-.050*u+.014*math.cos(q*TAU)*math.sin(u*math.pi),cz0+q*w*2))
  for i in range(24):
   for j in range(8):a=i*9+j;fs.append((a,a+1,a+10,a+9))
  ear=A.mesh('G Yakul sculpted folded ear '+side,vs,fs,fur,'Head');solid=ear.modifiers.new('G ear actual thickness','SOLIDIFY');solid.thickness=.006;bpy.context.view_layer.objects.active=ear;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
  for j in range(12):
   xx=sign*(.025+j*.007);G.lock('G Yakul cream throat mane '+side+str(j),[(xx,.545,1.160),(xx*1.10,.57,1.04),(xx*.95,.535,.875-(j%3)*.015)],[.003,.012,.0003],[.003,.008,.0003],cream,'Head',28)
 pts=[]
 for j in range(33):x=(j/32-.5)*.105;z=1.119-.003*math.cos(x/.105*math.pi);pts.append((x,surface(x,z)+.0015,z))
 A.tube('G Yakul closed relaxed muzzle seam',pts,.0012,rim,'Head',10,2)
 leather=material('yakul_brown_tack')
 for sign in[-1,1]:A.tube('G Yakul fitted narrow leather cheek strap '+str(sign),[(sign*.094,.565,1.355),(sign*.113,.755,1.220),(sign*.078,.939,1.15)],.007,leather,'Head',18,12)
 row['specificRevision']='Official mononoke002 recheck: actual continuous long antelope nasal bridge/muzzle, small lateral dark almond eyes with physical lids, narrow conformal blaze, sculpted folded ears and layered cream throat mane; original backward horn/saddle/native gait retained.'

def build():
 ids=A.args.characters.split(',')if A.args.characters else OWN;assert set(ids)<=set(OWN);TARGET.mkdir(parents=True,exist_ok=True);(TARGET/'textures').mkdir(exist_ok=True);assert not(TARGET/'editable.blend').exists(),'Use a new G revision';bpy.ops.wm.read_factory_settings(use_empty=True);frozen=json.loads((F/'ready-batches.json').read_text(encoding='utf-8'));meta=[];roots=[]
 for id in ids:
  batch=next(b for b in frozen['batches']if id in b['characterIds']);layout=json.loads((ROOT/batch['layout']).read_text(encoding='utf-8'));row=next(r for r in layout['characters']if r['id']==id);assert A.sha(ROOT/layout['source'])==layout['sourceSha256'];prefix='C_'+id.replace('-','_')+'_'
  with bpy.data.libraries.load(str(ROOT/layout['source']),link=False)as(src,dst):dst.objects=[n for n in src.objects if n in[row['characterRoot'],row['rig'],row['headSocket'],row['mouthSocket']]or n.startswith(id+'__')]
  for o in dst.objects:
   if o and o.name not in bpy.context.scene.objects:bpy.context.scene.collection.objects.link(o)
  root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']];A.CTX.clear();A.CTX.update(id=id,root=root,rig=rig,prefix=prefix,defs=[(b.name[len(prefix):],tuple(b.head_local),tuple(b.tail_local),b.parent.name[len(prefix):]if b.parent else None)for b in rig.data.bones]);A.PARTS[:]=meshes()
  for obj in meshes():
   for m in obj.data.materials:A.M[m.name]=m
  if id in['totoro','totoro-small','jiji','forest-spirit','yakul']:fur_layers(row,id)
  elif id=='kodama':kodama(row)
  elif id in['yubaba','zeniba']:elder(row)
  else:other(row)
  row.update(actualSourceModeled=True,visualReviewed=False,userApproved=False,specificRevision={'kodama':'New physically cut asymmetric eye/mouth cavities, smooth rims and recessed inner shadow geometry','totoro':'Fine layered body silhouette fur, new curved leaf blade/veins, foot-roll joints and actual weighted native motion','totoro-small':'Actual fine short fur/ear silhouette and distal walking joints','jiji':'Skull-aligned flattened huge eyes/eyelid rims, muzzle creases, real paw toes and new lower-leg joints','yubaba':'Actual shallow sculpted cheek/nose/under-eye creases, cloth folds, coherent updo strands and gemstone settings','zeniba':'Actual shallow sculpted old face, garment drape, coherent hair and real basket weaving','boh':'Real separate infant fingers/toes, bib sewn binding and distal foot skeleton','oshira':'Organic whole-body radish contour/skin folds and rounded physical bowl rim','turnip-head':'Real folded cloth bow, curved separate coat tails and preserved branch pole/native hopping','calcifer':'New multi-joint living inner flames, distinct tapered volumes and native swaying weights','kamaji':'Separate articulated-looking working fingers and preserved original six-arm native rig','catbus':'Actual paw-toe/muzzle detail and complete original many-legged silhouette/interior windows retained','forest-spirit':'Cloven hoof seams, fine cheek/neck fur and physically recessed nostrils; original crown retained','yakul':'Cloven hoof/nostril detail, layered short fur and original antelope-horn/riding anatomy retained','haku':'Corrected long S body preserved, fine mane and actual nostril sculpt; no capsule replacement','river-spirit':'Long floating river-body silhouette/native rig retained with fine mane/face surface work'}[id],remaining=['Actual front/back/side/face G source views pending','Original-film likeness and native action contact not approved; source revision is not final art acceptance'])
  if id=='forest-spirit':forest_spirit_face(row)
  if id=='yakul':yakul_head(row)
  meta.append(row);roots.append(root);print('G_CREATURE_REVISED',id,flush=True)
 # Packed F source images still remember their historical disk paths. Every
 # derivative image is redirected before any new pixel save, not afterwards.
 for image in bpy.data.images:
  if image.type!='RENDER_RESULT':
   destination=TARGET/'textures'/(image.name+'.png')
   if image.packed_file:destination.write_bytes(image.packed_file.data)
   image.filepath_raw=str(destination)
 for row in meta:row['sourceVisualReview']='pending-G-source-review'
 G.upgrade_materials();G.share_identical_images();bpy.context.scene.frame_set(0);source=TARGET/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));A.merge_runtime(roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False);out={'schemaVersion':1,'id':'parade-cast-g-'+A.args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(glb),'characters':meta,'runtimeIntegrated':False,'userApproved':False,'reviewStatus':'G selective creature/elder source revisions, multi-angle original-likeness review pending; no final approval','sourceCredits':['New original G geometry/surface/rig additions to read-only original F fan meshes; original official visual references and identity costume artwork retained. F sources never saved or overwritten.']};A.write(TARGET/'layout.json',out);A.write(stage/'layout.json',out);print('G_CREATURE_EXPORT',out['id'],glb.stat().st_size,flush=True)
if __name__=='__main__':
 if A.args.render_only:G.render()
 else:build()
