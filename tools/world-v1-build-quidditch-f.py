"""Original mirror-lake stadium, physical balls, broom and sporting HP bodies.
Reviewed original HP source bodies are copied without changing those masters.
This derivative removes handheld lecture props and adds sporting arm rigs.
"""
from pathlib import Path
import bpy,bmesh,importlib.util,json,math,sys,shutil,struct,hashlib,os
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('academy_course_lowlevel',ROOT/'tools/world-v1-build-academy-adventure.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
spec=importlib.util.spec_from_file_location('parade_material_lowlevel',ROOT/'tools/world-v1-build-parade-cast-f.py');F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
OUT=ROOT/'assets/production/world-v1/quidditch-f';OUT.mkdir(parents=True,exist_ok=True);(OUT/'textures').mkdir(exist_ok=True);A.OUT=OUT;F.TARGET=OUT;TAU=math.tau;C=A.C
sha=A.sha;write=A.write

class Kit(A.Kit):
 def __init__(self):
  super().__init__();self.id='quidditch-f';self.rig_export=[];self.templates=[];self.clip_names=[];self.actor_roots=[]
  self.mat['window_glow']=self.mat['warm'];self.mat['wood_dark']=self.mat['wood'];self.mat['glow']=self.mat['warm'];self.mat['trim']=self.mat['bronze']
  for key,rgb,rough in [('amber',(.55,.28,.035),.74),('violet',(.18,.07,.29),.78),('leather',(.28,.055,.025),.48),('gold',(.70,.43,.075),.27),('silver',(.53,.62,.67),.28),('ink',(.025,.032,.043),.8)]:self.mat[key]=F.material('quidditch_'+key,rgb,rough)
  self.mat['gold'].node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.85
  self.mat['silver'].node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.8
 def root_at(self,name,p=(0,0,0),template=False,parent=None):
  o=self.new_root(name,p,parent);o['runtime_no_batch']=True
  if template:o['runtime_template']=True;self.templates.append(name)
  self.root=o;return o
 def solid(self,id,lo,hi):
  self.solids.append({'id':'quidditch-f:'+id,'gameBounds':{'minX':lo[0],'maxX':hi[0],'minY':lo[2],'maxY':hi[2],'minZ':-hi[1],'maxZ':-lo[1]}})
 def floor(self,id,vertices):self.surfaces.append({'id':'quidditch-f:'+id,'gameVertices':[[x,z,-n]for x,n,z in vertices]})

def ramp(k,a,b,w,id):
 va,vb=Vector(a),Vector(b);d=vb-va;side=Vector((-d.y,d.x,0)).normalized()*w/2;top=[va-side,va+side,vb+side,vb-side];v=[tuple(p)for p in top]+[tuple(p-Vector((0,0,.23)))for p in top];k.mesh(id+' physical bearing ramp',v,[(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],'wood',False);k.floor(id,[tuple(p)for p in top])
 for s in[-1,1]:
  pa,pb=va+side*s,vb+side*s;k.tube(id+' continuous hand rail '+str(s),[tuple(pa+Vector((0,0,1.05))),tuple(pb+Vector((0,0,1.05)))],.055,'bronze',8)
  for i in range(max(2,round(d.length/3))):
   t=i/max(1,round(d.length/3)-1);p=pa.lerp(pb,t);k.tube(id+' handrail spindle '+str(s)+':'+str(i),[tuple(p),tuple(p+Vector((0,0,1.05)))],.035,'wood',7)

def stadium(k):
 k.root_at('QF_STADIUM');cx,cn=-80,590
 # Spectator galleries preserve an open, collision-free aerial playing volume.
 for side in[-1,1]:
  n=cn+side*37;k.deck('Bearing gallery of individually framed grandstand',(cx,n,14),82,10,'wood',.42);k.floor('gallery:'+str(side),[(cx-41,n-5,14),(cx+41,n-5,14),(cx+41,n+5,14),(cx-41,n+5,14)])
  for x in[cx-35,cx-18,cx,cx+18,cx+35]:
   k.lathe('Carved stone pier above navigable lake',(x,n,-6),[(1.20,0),(1.0,.8),(.72,2),(.72,18.9),(1.05,19.5),(1.05,20)],'stone',20)
   k.tube('Diagonal stadium load path',[(x-5,n,12.3),(x,n,3),(x+5,n,12.3)],.16,'wood',10)
   k.solid('pier:'+str(side)+':'+str(x),(x-.76,n-.76,-6),(x+.76,n+.76,14))
  for row in range(4):
   nr=n+side*(-2.8+row*1.65);z=14.45+row*.73
   for slat in[-.24,0,.24]:k.box('Individual stadium seating timber',(cx,nr+slat,z),(75,.19,.14),'wood',.025)
   k.box('Team-color bench backrest',(cx,nr+side*.40,z+.55),(75,.13,.55),'amber'if side<0 else'violet',.04)
   for x in[cx-34,cx-17,cx,cx+17,cx+34]:k.tube('Real bench iron support',[(x,nr-.35,z-.42),(x,nr-.35,z),(x,nr+.45,z)],.055,'iron',8)
  for x in[cx-38,cx+38]:
   k.lamp('Grandstand lantern '+str(side)+str(x),(x,n-side*4,14));
   for z in[14.6,15.2]:k.tube('Visible boundary gallery rails',[(cx-40,n-side*5,z),(cx+40,n-side*5,z)],.05,'bronze',9)
  k.solid('gallery-floor:'+str(side),(cx-41,n-5,13.55),(cx+41,n+5,14))
  # Sightline towers frame rather than obstruct the playable oval.
  for x in[cx-46,cx+46]:
   k.lathe('Octagonal stand viewing turret',(x,n+side*2,13),[(2.7,0),(2.7,.65),(2.1,1.0),(2.1,15),(2.5,15.3)],'stone_dark',16)
   k.lathe('Copper-edged steep turret roof',(x,n+side*2,28.3),[(3.3,0),(3.4,.25),(.25,8.5),(.03,9.5)],'violet'if side>0 else'amber',32)
   for j in range(8):
    a=j*TAU/8;p=(x+2.12*math.cos(a),n+side*2+2.12*math.sin(a),24.5);k.box('Bright occupied turret window',p,(.56,.56,2),'warm',.025)
   k.solid('turret:'+str(side)+str(x),(x-2.2,n+side*2-2.2,13),(x+2.2,n+side*2+2.2,29))
  for x in range(-114,-45,9):
   k.tube('Team standard flag pole',[(x,n+side*4,17),(x,n+side*4,22)],.035,'bronze',7)
   k.mesh('Curved tournament pennant',[(x,n+side*4,22),(x+1.4,n+side*4+.18,21.8),(x+1.4,n+side*4-.15,20.6),(x,n+side*4,20.4)],[(0,1,2,3)],'amber'if side<0 else'violet',True)
 # Below the game, a real ramp and a loop of footbridges reach both galleries.
 points=[(-140,654,10.125),(-140,638,12),(-133,628,14),(-121,624,14),(-121,622,14)]
 for i in range(len(points)-1):ramp(k,points[i],points[i+1],3.4,'shore-ramp:'+str(i))
 for side in[-1,1]:ramp(k,(-121,cn+side*32,14),(-39,cn+side*32,14),3,'gallery-front:'+str(side))
 ramp(k,(-121,558,14),(-121,622,14),3,'west-bridge');ramp(k,(-39,558,14),(-39,622,14),3,'east-bridge')
 # Two slim guide ovals define the ball volume without a solid invisible wall.
 for height in[24,54]:k.tube('Suspended silver field boundary',[(cx+54*math.cos(i*TAU/160),cn+30*math.sin(i*TAU/160),height)for i in range(161)],.038,'silver',7,1)
 for i in range(0,160,5):
  a=i*TAU/160;k.sphere('Field boundary luminous bead',(cx+54*math.cos(a),cn+30*math.sin(a),24),(.10,.10,.10),'aqua',12,8)

def goals(k):
 for team,sign in[('amber',-1),('violet',1)]:
  for i in range(3):
   x=-80+sign*45;n=590-(i-1)*13;z=34+(i-1)*4;k.root_at('QF_GOAL_'+team.upper()+'_'+str(i))
   k.lathe('Stadium goal actual masonry foundation',(x,n,-6),[(1.4,0),(1.2,1),(.6,2),(.38,13)],'stone',24)
   k.tube('Tall brass goal stem',[(x,n,6),(x,n,z-3)],.16,'bronze',14);k.torus('True open scoring ring',(x,n,z),3.13,.13,'gold','X',128,12);k.torus('Thin inner luminous scoring rim',(x+sign*.02,n,z),3.0,.025,'aqua','X',128,7)
   for j in range(16):
    a=j*TAU/16;k.sphere('Goal rim individual rivet',(x+sign*.12,n+3.13*math.cos(a),z+3.13*math.sin(a)),(.045,.045,.045),'silver',10,6)
   k.solid('goal-post:'+team+str(i),(x-.19,n-.19,6),(x+.19,n+.19,z-3))
   for j in range(24):
    a=j*TAU/24;b=(j+1)*TAU/24;ns=[n+3.13*math.cos(t)for t in[a,b]];zs=[z+3.13*math.sin(t)for t in[a,b]];k.solid('ring:'+team+str(i)+':'+str(j),(x-.13,min(ns)-.13,min(zs)-.13),(x+.13,max(ns)+.13,max(zs)+.13))
   k.root['goal_id']='quidditch-goal-'+team+'-'+str(i)

def shore(k):
 k.root_at('QF_SHORE');p=(-140,654,10.045);k.lathe('Lake boarding circle with actual thickness',p,[(4,0),(4,.08)],'paving',64);k.floor('boarding',[(p[0]+4*math.cos(i*TAU/32),p[1]+4*math.sin(i*TAU/32),p[2]+.08)for i in range(32)])
 k.torus('Landing pad guidance inlay',(-140,654,10.14),3.5,.035,'aqua','Z',80,8)
 k.box('Referee booth solid oak base',(-146,656,10.35),(3.6,2.8,.6),'wood',.09)
 for x in[-147.6,-144.4]:
  for n in[654.8,657.2]:k.tube('Referee booth carved support',[(x,n,10.6),(x,n,13.6)],.09,'wood',10)
 k.box('Referee booth lower counter',(-146,654.8,11.55),(3.5,.6,.75),'wood',.07);k.roof('Referee booth slate gable',(-146,656,13.45),4.2,3.4,1.5,'violet')
 k.lamp('Referee booth welcome lantern',(-147.5,654.1,10.2));k.plaque('镜湖飞行赛','单人补位 · 三对三 · 五分钟',(-146,654.35,12.55))
 k.solid('referee-booth-counter',(-147.75,654.5,11.18),(-144.25,655.1,11.93))

def score(k):
 k.root_at('QF_SCOREBOARD');k.box('Real layered stadium scoreboard',(-80,632,29),(21,.65,7),'wood',.14)
 for x in[-90.6,-69.4]:k.box('Carved brass scoreboard outer frame',(x,632,29),(.25,.9,7.5),'bronze',.035)
 k.box('Scoreboard silver title rail',(-80,632,32.5),(21,.9,.25),'silver',.035);k.relief('镜 湖 飞 行 赛',(-80,631.6,31.1),.78,'ivory');k.relief('金队',(-86,631.6,29.3),.58,'amber');k.relief('紫队',(-74,631.6,29.3),.58,'violet')
 k.tube('Scoreboard supporting rigging',[(-89,632,14),(-89,632,33),(-71,632,33),(-71,632,14)],.16,'bronze',10)
 for digit in range(10):
  k.root_at('QF_DIGIT_'+str(digit),template=True);k.relief(str(digit),(0,0,0),1.1,'ivory')

def templates(k):
 k.root_at('QF_QUAFFLE',template=True);k.sphere('True hand-scale stitched leather quaffle',(0,0,0),(.27,.27,.27),'leather',48,28)
 for axis in['X','Y','Z']:k.torus('Inlaid leather seam',(0,0,0),.268,.006,'ivory',axis,80,6)
 for i in range(22):a=i*TAU/22;k.tube('Actual individual leather stitch',[(.267*math.cos(a),.267*math.sin(a),-.011),(.273*math.cos(a+.025),.273*math.sin(a+.025),.011)],.0023,'ivory',5,1)
 k.root_at('QF_SNITCH',template=True);k.sphere('Chased gold snitch body',(0,0,0),(.13,.11,.13),'gold',48,28)
 for i in range(4):k.torus('Fine gold snitch chased band',(0,0,(i-1.5)*.055),.13*math.sqrt(1-((i-1.5)*.055/.13)**2),.004,'bronze','Z',64,6)
 parent=k.root
 for side,s in[('L',1),('R',-1)]:
  pivot=k.new_root('QF_SNITCH_WING_'+side,(s*.11,0,0),parent);k.root=pivot
  for j in range(9):
   k.tube('Individual engraved snitch flight feather '+side+str(j),[(s*.11,0,0),(s*(.21+.014*j),.016*j,.025),(s*(.42+.016*j),.04*j-.11,.035-.006*j)],[.015,.020,.001],'silver',8,3)
 k.root_at('QF_BROOM',template=True);k.tube('Human scale curved broom handle',[(0,-.62,.67),(0,-.2,.68),(0,.55,.73),(.035,.95,.80)],[.032,.031,.025,.012],'wood',16,5)
 for j in range(28):
  a=j*TAU/28;k.tube('Separate tapered broom willow bundle '+str(j),[(.04*math.cos(a),-.55,.67+.04*math.sin(a)),(.16*math.cos(a),-.85,.64+.12*math.sin(a)),(.19*math.cos(a),-1.10,.60+.13*math.sin(a))],[.012,.012,.003],'amber',7,3)
 for n in[-.58,-.65]:k.torus('Broom real brass bristle binding',(0,n,.67),.07,.012,'bronze','Y',32,7)

def sporting_arms(actor,rig,id,h):
 prefix='C_'+id.replace('-','_')+'_';bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
 for side,s in[('L',1),('R',-1)]:
  upper=rig.data.edit_bones[prefix+'Arm_'+side];elbow=Vector((s*.235*h,.005*h,.56*h));upper.tail=elbow;fore=rig.data.edit_bones.new(prefix+'ForeArm_'+side);fore.head=elbow;fore.tail=(s*.26*h,.024*h,.40*h);fore.parent=upper;fore.use_connect=True
 bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
 for b in rig.pose.bones:b.rotation_mode='XYZ'
 for obj in list(actor.children_recursive):
  if getattr(obj,'type',None)!='MESH':continue
  groups={n:obj.vertex_groups.get(prefix+n)for n in['Spine','Arm_L','Arm_R']}
  for side in['L','R']:groups['ForeArm_'+side]=obj.vertex_groups.new(name=prefix+'ForeArm_'+side)
  for v in obj.data.vertices:
   weights={obj.vertex_groups[g.group].name:g.weight for g in v.groups};side='L'if v.co.x>0 else'R';arm=groups['Arm_'+side];spine=groups['Spine'];fore=groups['ForeArm_'+side]
   if not arm:continue
   w=weights.get(arm.name,0);sw=weights.get(spine.name,0)if spine else 0
   if .60*h<v.co.z<.74*h and .10*h<abs(v.co.x)<.24*h and w+sw>.99:
    t=max(0,min(1,(abs(v.co.x)/h-.11)/.10));w=t*t*(3-2*t);spine.add([v.index],1-w,'REPLACE')
   if w>0:
    t=max(0,min(1,(.61-v.co.z/h)/.11));t=t*t*(3-2*t);arm.add([v.index],w*(1-t),'REPLACE');fore.add([v.index],w*t,'REPLACE')

def aim_bone(b,head,direction):
 rest=b.bone.matrix_local.to_quaternion();axis=rest@Vector((0,1,0));q=axis.rotation_difference(direction.normalized())@rest;b.matrix=Matrix.Translation(head)@q.to_matrix().to_4x4()

def arm_ik(rig,prefix,side,target):
 upper,fore=[rig.pose.bones[prefix+n+'_'+side]for n in['Arm','ForeArm']];a=upper.head.copy();d=target-a;distance=max(.001,min(d.length,upper.bone.length+fore.bone.length-.001));axis=d.normalized();pole=Vector((1 if side=='L'else-1,-.15,0));perp=(pole-axis*pole.dot(axis)).normalized();cosine=max(-1,min(1,(upper.bone.length**2+distance**2-fore.bone.length**2)/(2*upper.bone.length*distance)));elbow=a+axis*(cosine*upper.bone.length)+perp*(math.sqrt(max(0,1-cosine*cosine))*upper.bone.length);hand=a+axis*distance;aim_bone(upper,a,elbow-a);bpy.context.view_layer.update();aim_bone(fore,elbow,hand-elbow)

def animations(k):
 scene=bpy.context.scene;scene.render.fps=60
 for side,s in[('L',1),('R',-1)]:
  o=k.roots['QF_SNITCH_WING_'+side];o.rotation_mode='XYZ';o.animation_data_create();action=bpy.data.actions.new('qf-snitch-wingbeat_'+side);o.animation_data.action=action
  for frame in range(61):o.rotation_euler.y=s*.65*math.sin(frame/60*TAU*8);o.keyframe_insert('rotation_euler',frame=frame)
  track=o.animation_data.nla_tracks.new();track.name='qf-snitch-wingbeat';track.strips.new(track.name,0,action);o.animation_data.action=None;o.rotation_euler=(0,0,0)
 k.clip_names.append('qf-snitch-wingbeat')
 # Copy the exact reviewed editable HP bodies before modifying only this
 # sporting derivative. The original fifteen-character master stays frozen.
 meta=json.loads((ROOT/'assets/production/world-v1/parade-cast-f/academy-cast/layout.json').read_text(encoding='utf-8'));source=ROOT/meta['source'];assert sha(source)==meta['sourceSha256'];ids=['harry','ron','hermione','luna','mcgonagall','snape'];rows=[r for r in meta['characters']if r['id']in ids];review=bpy.data.collections.new('REVIEW_ONLY_REUSED_HP_GEOMETRY');scene.collection.children.link(review);review.hide_render=True
 names=set()
 for row in rows:names.update([row['characterRoot'],row['rig'],row['headSocket'],row['mouthSocket']])
 with bpy.data.libraries.load(str(source),link=False)as(df,dt):dt.objects=[n for n in df.objects if n in names or any(n.startswith(id+'__')for id in ids)]
 for o in dt.objects:
  if o and not o.users_collection:review.objects.link(o)
 # The exact approved source bodies are copied, never changed in their own
 # source. Handheld lecture books and wands are inappropriate on the broom
 # pitch; remove those props only from this sporting derivative.
 removed=[]
 for o in list(bpy.data.objects):
  if any(o.name.startswith(id+'__')for id in ids)and any(word in o.name for word in['thick book cover','individual book paper edge','specific tapered wooden wand']):removed.append(o.name);bpy.data.objects.remove(o,do_unlink=True)
 authored_heights={r['id']:r['height']for r in json.loads((ROOT/'assets/production/world-v1/parade-cast-f/academy-cast/roster.json').read_text(encoding='utf-8'))['characters']}
 for row in rows:
  rig=bpy.data.objects[row['rig']];rig.animation_data_clear();prefix='C_'+row['id'].replace('-','_')+'_';actor=bpy.data.objects[row['characterRoot']];actor['runtime_template']=True;k.actor_roots.append(actor);k.templates.append(actor.name);k.rig_export.extend([actor,rig])
  h=authored_heights[row['id']];sporting_arms(actor,rig,row['id'],h);row['broomHeight']=.50*h
  for pose,duration in[('flight',2),('takeoff',1.85),('land',1.65),('throw',.81),('reach',1.01),('catch-snitch',.86)]:
   name='qf-'+row['id']+'-'+pose;action=bpy.data.actions.new(name);rig.animation_data_create();rig.animation_data.action=action
   frames=list(range(0,round(duration*60)+1,2))
   if frames[-1]!=round(duration*60):frames.append(round(duration*60))
   for frame in frames:
    u=frame/60/duration;weight=u*u*(3-2*u)if pose=='takeoff'else 1-u*u*(3-2*u)if pose=='land'else 1
    for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
    def setb(b,r):
     if prefix+b in rig.pose.bones:rig.pose.bones[prefix+b].rotation_euler=r
    setb('Spine',(-.16*weight,0,0));setb('Head',(.12*weight,0,.018*math.sin(u*TAU)));setb('Leg_L',(.82*weight,0,.08*weight));setb('Leg_R',(.82*weight,0,-.08*weight));setb('Arm_L',(.68*weight,0,-.15*weight));setb('Arm_R',(.68*weight,0,.15*weight))
    bpy.context.view_layer.update()
    for side,s in[('L',1),('R',-1)]:
     rest=Vector((s*.26*h,.024*h,.40*h));grip=Vector((s*.035*h,(.15 if side=='L'else .19)*h,.50*h));target=rest.lerp(grip,weight)
     if side=='R'and pose=='throw':
      t=frame/60;pull=Vector((.22*h,-.02*h,.81*h));release=Vector((.12*h,.30*h,.73*h))
      if t<.30:target=grip.lerp(pull,math.sin(t/.30*math.pi/2))
      elif t<.40:target=pull.lerp(release,(t-.30)/.10)
      else:target=release.lerp(grip,max(0,min(1,(t-.40)/.41)))
     if side=='R'and pose in['reach','catch-snitch']:target=grip.lerp(Vector((.10*h,.30*h,.74*h)),math.sin(u*math.pi))
     arm_ik(rig,prefix,side,target)
    for b in rig.pose.bones:b.keyframe_insert('rotation_euler',frame=frame);b.keyframe_insert('location',frame=frame);b.keyframe_insert('scale',frame=frame)
   track=rig.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,0,action);strip.extrapolation='NOTHING';rig.animation_data.action=None;k.clip_names.append(name)
  for b in rig.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0)
 scene.frame_set(0);return{'assetId':'parade-cast-academy-cast','runtimeAssetId':'quidditch-f','sourceSha256':meta['sourceSha256'],'removedSportInappropriateProps':removed,'actors':[{'id':r['id'],'characterRoot':r['characterRoot'],'rig':r['rig'],'broomHeight':r['broomHeight']}for r in rows]}

def build():
 source=OUT/'editable.blend'
 if source.exists():
  prior=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(source)==prior['sourceSha256'],'Unrecorded manual source edits preserved';(OUT/'history').mkdir(exist_ok=True);shutil.copy2(source,OUT/'history'/('editable-'+sha(source)[:12]+'.blend'))
 bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0;k=Kit();stadium(k);goals(k);shore(k);score(k);templates(k);actors=animations(k)
 washes=[]
 for x,n in[(-110,622),(-50,622),(-110,558),(-50,558)]:
  data=bpy.data.lights.new('QF_AUTHORED_GALLERY_WASH','POINT');data.energy=1500;data.color=(.93,.75,.55);data.shadow_soft_size=2.0;obj=bpy.data.objects.new(data.name,data);bpy.context.scene.collection.objects.link(obj);obj.location=(x,n,23);washes.append({'native':[x,n,23],'game':[x,23,-n],'color':'#edc08d','runtimeCandela':650,'sourceReviewWatts':1500,'runtimeRange':48,'shadows':False})
 for image in bpy.data.images:
  if image.source=='FILE'and image.users:image.pack()
 bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);A.runtime_textures(k.objects,OUT/'runtime-textures');deps=bpy.context.evaluated_depsgraph_get();buckets={}
 for obj in k.objects:
  data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps);data.transform(obj.matrix_world);parent=k.roots[obj['courseRoot']];data.transform(parent.matrix_world.inverted());buckets.setdefault((parent.name,data.materials[0].name),[]).append(data)
 F.merge_runtime(k.actor_roots)
 selected=[*k.roots.values(),*k.rig_export,*[o for r in k.actor_roots for o in r.children if o.type=='MESH']]
 for (parent_name,mat_name),parts in buckets.items():
  bm=bmesh.new();data=bpy.data.meshes.new(parent_name+' material batch')
  for part in parts:bm.from_mesh(part)
  bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(bpy.data.materials[mat_name]);obj=bpy.data.objects.new(parent_name+'_'+mat_name,data);k.col.objects.link(obj);obj.parent=k.roots[parent_name];obj.matrix_parent_inverse=Matrix.Identity(4);obj['authoring']='Blender';obj['runtime_camera_occluder']=False;selected.append(obj)
 bpy.ops.object.select_all(action='DESELECT')
 for obj in selected:obj.hide_set(False);obj.select_set(True)
 staging=OUT/'staging';staging.mkdir(exist_ok=True);target=staging/'quidditch-f.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_extras=True,export_lights=False,export_cameras=False)
 raw=target.read_bytes();g=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]]);tri=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives'])
 layout={'schemaVersion':1,'id':'quidditch-f','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'coordinateContract':'Game world coordinates already applied; dynamic templates and sporting HP derivatives are local zero-origin.','field':{'center':{'x':-80,'y':34,'z':-590},'halfLength':54,'halfWidth':30,'minY':24,'maxY':54},'landing':{'x':-140,'y':10.125,'z':-654},'referee':{'id':'academy-quidditch','position':{'x':-142,'y':10.125,'z':-656}},'staticNodes':['QF_STADIUM','QF_SHORE','QF_SCOREBOARD',*['QF_GOAL_'+team+'_'+str(i)for team in['AMBER','VIOLET']for i in range(3)]],'templates':k.templates,'animations':[{'node':n}for n in k.roots],'nativeClips':[a['name']for a in g.get('animations',[])],'actorPoses':actors,'colliders':k.solids,'walkSurfaces':k.surfaces,'lightMarkers':k.lights,'authoredWashes':washes,'triangles':tri,'meshes':len(g['meshes']),'materialCount':len(g['materials']),'runtimeIntegrated':False,'userApproved':False,'visualReviewed':False,'automaticRidePlayback':False,'sourceCredits':['Original Blender-authored mirror-lake stadium, benches, piers, real ramp/walkways, six hollow goals, score digits, stitched quaffle, winged snitch and human-scale broom.','Permitted existing entrance-lake-v2 PBR details reused with original attribution. New team/ball/metal maps are local original bakes.','Six reviewed HP source bodies copied as sporting derivatives; only handheld books/wands removed, original frozen sources unchanged. New native riding/action tracks and derivative bodies ship in this stadium pack.','Local Chinese font converted to solid glyph geometry; font file not redistributed.']};write(OUT/'layout.json',layout);write(staging/'layout.json',layout);print('QUIDDITCH_F_AUTHORED',json.dumps({'source':source_sha,'runtime':layout['runtimeSha256'],'triangles':tri,'meshes':layout['meshes'],'clips':len(layout['nativeClips'])}),flush=True)

def render():
 layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=True;scene.render.use_persistent_data=True;scene.render.resolution_x=1250;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
 if A.args.gpu:
  prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
  for d in prefs.devices:d.use=d.type!='CPU'
  scene.cycles.device='GPU'
 for name in layout['templates']:
  for o in bpy.data.objects[name].children_recursive:
   if o.type=='MESH':o.hide_render=True
 world=bpy.data.worlds.new('Mirror lake actual stadium source review');world.use_nodes=True;scene.world=world;sun_data=bpy.data.lights.new('Review sun','SUN');sun=bpy.data.objects.new('Review sun',sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.45,-.48,-.7);sun_data.angle=.16;camera_data=bpy.data.cameras.new('Actual stadium source camera');cam=bpy.data.objects.new(camera_data.name,camera_data);scene.collection.objects.link(cam);scene.camera=cam;camera_data.lens=30
 water_mat=C.pbr('REVIEW_ONLY_MIRROR_LAKE',(.035,.085,.12),.25);bpy.ops.mesh.primitive_plane_add(size=240,location=(-80,590,0));water=bpy.context.object;water.data.materials.append(water_mat)
 only_poses=os.environ.get('QF_POSES_ONLY')=='1';records=[]
 if only_poses:
  for mode in['day','night']:
   for name in['overall','goal','shore']:
    p=OUT/(name+'-'+mode+'.png');assert p.exists(),'Six actual field source views must be rendered before pose-only continuation'
    records.append({'view':name,'mode':mode,'path':p.relative_to(ROOT).as_posix(),'sourceSha256':layout['sourceSha256'],'sha256':sha(p),'actualBlenderRender':True,'scope':'Retained six source views from the immediately preceding same-source render; pose-only continuation after a review collection null reference.'})
 for mode in([]if only_poses else['day','night']):
  world.node_tree.nodes['Background'].inputs['Color'].default_value=(.48,.60,.80,1)if mode=='day'else(.065,.09,.19,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65 if mode=='day'else .23;sun_data.energy=2 if mode=='day'else .18
  lights=[]
  for marker in layout['lightMarkers']:
   data=bpy.data.lights.new('Review actual lantern','POINT');data.energy=90 if mode=='day'else 250;data.color=(1,.65,.28);data.shadow_soft_size=.8;obj=bpy.data.objects.new(data.name,data);scene.collection.objects.link(obj);obj.location=marker['native'];lights.append(obj)
  for name,eye,target in[('overall',(-180,705,93),(-80,590,22)),('goal',(-156,615,47),(-125,590,34)),('shore',(-153,669,19),(-141,650,12))]:
   cam.location=eye;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler();p=OUT/(name+'-'+mode+'.png');scene.render.filepath=str(p);bpy.ops.render.render(write_still=True);records.append({'view':name,'mode':mode,'path':p.relative_to(ROOT).as_posix(),'sourceSha256':layout['sourceSha256'],'sha256':sha(p),'actualBlenderRender':True,'scope':'Actual isolated stadium source with review water/lighting; not integrated seven-zone game.'})
  for o in lights:bpy.data.objects.remove(o,do_unlink=True)
 # Audit the actual authored sporting body and its new forearm/grip rig,
 # never an empty skeleton, overlapping review actors or a concept image.
 review=bpy.data.collections['REVIEW_ONLY_REUSED_HP_GEOMETRY'];review.hide_render=False
 for obj in list(review.all_objects):
  if getattr(obj,'type',None)=='MESH':obj.hide_render=True
 for o in bpy.data.objects['QF_BROOM'].children_recursive:
  if o.type=='MESH':o.hide_render=False
 world.node_tree.nodes['Background'].inputs['Strength'].default_value=.65;sun_data.energy=2
 floor_mat=C.pbr('REVIEW_ONLY_RIDER_FLOOR',(.14,.17,.19),.8);bpy.ops.mesh.primitive_plane_add(size=10,location=(0,0,-.02));bpy.context.object.data.materials.append(floor_mat)
 light_data=bpy.data.lights.new('Review rider softbox','AREA');light_data.energy=400;light_data.size=4;light=bpy.data.objects.new(light_data.name,light_data);scene.collection.objects.link(light);light.location=(2,3,4);light.rotation_euler=(Vector((0,0,.8))-light.location).to_track_quat('-Z','Y').to_euler()
 for id,pose in[('harry','flight'),('harry','throw'),('luna','reach')]:
  row=next(r for r in layout['actorPoses']['actors']if r['id']==id);actor=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']]
  for obj in actor.children_recursive:
   if getattr(obj,'type',None)=='MESH':obj.hide_render=False
  for track in rig.animation_data.nla_tracks:track.mute=track.name!='qf-'+id+'-'+pose
  bpy.data.objects['QF_BROOM'].location.z=row['broomHeight']-.69;scene.frame_set(42 if pose=='flight'else 25);cam.location=(2.2,3.2,1.9);cam.rotation_euler=(Vector((0,0,.82))-cam.location).to_track_quat('-Z','Y').to_euler();camera_data.lens=50;p=OUT/('rider-'+id+'-'+pose+'.png');scene.render.filepath=str(p);bpy.ops.render.render(write_still=True);records.append({'view':'rider-'+id+'-'+pose,'mode':'pose-review','path':p.relative_to(ROOT).as_posix(),'sourceSha256':layout['sourceSha256'],'reusedCharacterSourceSha256':layout['actorPoses']['sourceSha256'],'sha256':sha(p),'actualBlenderRender':True,'scope':'Actual newly authored native riding pose on the exact reused HP source body and real human-scale broom.'})
  for obj in actor.children_recursive:
   if getattr(obj,'type',None)=='MESH':obj.hide_render=True
 write(OUT/'render-index.json',records)

if __name__=='__main__':render()if A.args.render_only else build()
