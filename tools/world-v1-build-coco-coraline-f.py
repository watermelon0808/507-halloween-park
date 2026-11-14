"""Nine distinct referenced Coco/Coraline fan performers, original Blender meshes."""
from pathlib import Path
import bpy,importlib.util,math,json,shutil,sys,ast,types
import numpy as np
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('academy_shared_low_level',ROOT/'tools/world-v1-build-academy-cast-f.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A);F=A.F
BASE=ROOT/'assets/production/world-v1/parade-cast-f/coco-coraline';BASE.mkdir(parents=True,exist_ok=True);IDS=['imelda','dante','pepita','ernesto','mama-coco','coraline','other-mother','wybie','coraline-cat'];TAU=math.tau
F.OUT=BASE;F.TARGET=BASE;F.BATCH=IDS;F.args.batch='coco-coraline';A.BASE=BASE;A.IDS=IDS
orb,tube,loft,panel,eye,line,mat=F.orb,F.tube,F.loft,F.panel,F.eye,F.face_line,F.material
helper_path=ROOT/'tools/world-v1-build-cast-second-f.py';tree=ast.parse(helper_path.read_text(encoding='utf-8'));helpers={key:getattr(F,key)for key in['orb','tube','loft','panel','mesh','face_line','material','rig']};helpers.update(circle=A.ellipse,CTX=F.CTX,PARTS=F.PARTS,math=math,TAU=TAU)
# The earlier artist helper has a top-level build dispatcher. Evaluate only
# the two already-reviewed reusable functions; never run that other build.
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in['guitar','bone_hand']],type_ignores=[]),str(helper_path),'exec'),helpers);S=types.SimpleNamespace(**helpers)
def c(name,rgb):return mat('cc_'+name,rgb)
IVORY=lambda:c('warm_bone',(.73,.66,.49));INK=lambda:c('dark_ink',(.012,.015,.019))
def flower(name,p,r,m,bone='Spine'):
 for j in range(6):a=j*TAU/6;orb(name+' petal '+str(j),(p[0]+r*.6*math.cos(a),p[1],p[2]+r*.6*math.sin(a)),(r*.38,r*.13,r*.38),m,bone,14,8)
 orb(name+' stitched centre',p,(r*.20,r*.16,r*.20),c('flower_gold',(.70,.40,.055)),bone,12,8)
def skull(row,h,width=.10):
 bone=IVORY();ink=INK();p=(0,0,.865*h);rx,ry,rz=width*h,.082*h,.102*h;o=orb('real carved sugar-skull cranium',p,(rx,ry,rz),bone,'Head',48,30);arm=o.modifiers[0];arm.show_viewport=False
 for side in[-1,1]:
  centre=(side*.044*h,.075*h,p[2]+.015*h);bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,location=centre);cut=bpy.context.object;cut.scale=(.034*h,.037*h,.042*h);bpy.context.view_layer.objects.active=cut;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);mod=o.modifiers.new('Actual recessed orbital cavity','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut;bpy.context.view_layer.objects.active=o
  bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
  orb('deep shadow inside actual orbit '+str(side),(centre[0],.052*h,centre[2]),(.030*h,.012*h,.036*h),ink,'Head',24,16);orb('gentle living eye inside orbit '+str(side),(centre[0],.067*h,centre[2]-.004*h),(.018*h,.008*h,.020*h),c('skeleton_iris',(.40,.28,.11)),'Head',22,14);orb('dark skeletal pupil '+str(side),(centre[0],.074*h,centre[2]-.004*h),(.008*h,.004*h,.011*h),ink,'Head',18,12)
 # Boolean-created rim vertices all belong to the actual head bone.
 group=o.vertex_groups.get(F.CTX['prefix']+'Head');group.add(list(range(len(o.data.vertices))),1,'REPLACE');arm.show_viewport=True
 uv=o.data.uv_layers.active
 for loop in o.data.loops:v=o.data.vertices[loop.vertex_index].co;uv.data[loop.index].uv=(v.x*.7+v.y*.27,v.z*.7+v.y*.17)
 for side in[-1,1]:orb('modeled skeletal cheekbone '+str(side),(side*.077*h,.035*h,p[2]-.045*h),(.028*h,.044*h,.029*h),bone,'Head',24,16)
 panel('small heart-shaped nasal aperture',[(-.012*h,.083*h,p[2]-.028*h),(0,.092*h,p[2]-.047*h),(.012*h,.083*h,p[2]-.028*h),(0,.09*h,p[2]-.021*h)],ink,'Head',.003*h)
 tube('real curved jaw bone',[(-.071*h,.035*h,p[2]-.049*h),(-.05*h,.072*h,p[2]-.085*h),(0,.080*h,p[2]-.092*h),(.05*h,.072*h,p[2]-.085*h),(.071*h,.035*h,p[2]-.049*h)],.012*h,bone,'Head',16,4)
 for j in range(9):x=(j-4)*.0125*h;orb('individual friendly upper tooth '+str(j),(x,.079*h,p[2]-.059*h),(.006*h,.006*h,.012*h),bone,'Head',12,8)
 F.CTX['socketPoints']=(p,(0,.083*h,p[2]-.07*h));return p[2]
def skeleton_base(row,broad=False):
 h=row['height'];F.simple_rig(row,.69*h,.96*h,(.27 if broad else .21)*h,.36*h);bone=IVORY()
 tube('vertebral neck',[(0,0,.69*h),(0,0,.81*h)],.032*h,bone,'Head',16,4)
 for side,s in[('L',1),('R',-1)]:
  tube('bony leg '+side,[(s*.065*h,0,.45*h),(s*.069*h,0,.25*h),(s*.07*h,.01*h,.07*h)],[.025*h,.018*h,.02*h],bone,'Leg_'+side,14,4);orb('skeletal shoe '+side,(s*.07*h,.05*h,.045*h),(.042*h,.075*h,.04*h),c('leather_black',(.025,.025,.03)),'Leg_'+side,24,14)
  elbow=(s*.27*h,.10*h,(.61 if s==1 else .53)*h)if broad else(s*.23*h,.01*h,.54*h);hand=(.18*h,.255*h,.635*h)if broad and s==1 else(-.02*h,.27*h,.47*h)if broad else(s*.25*h,.05*h,.38*h)
  tube('slender visible forearm '+side,[(s*.16*h,0,.68*h),elbow,hand],[.028*h,.018*h,.019*h],bone,'Arm_'+side,14,4);S.bone_hand('actual bony hand '+side,hand,bone,'Arm_'+side,.025*h);tube('bony thumb '+side,[hand,(hand[0]+s*.03*h,hand[1]+.02*h,hand[2]-.03*h)],[.009*h,.005*h],bone,'Arm_'+side,8,3)
 return h
def imelda(row):
 h=skeleton_base(row);purple=c('imelda_violet_dress',(.22,.045,.25));rose=c('imelda_rose_trim',(.36,.075,.21));hair=c('imelda_ebony_braids',(.025,.018,.025));head=skull(row,h)
 loft('tailored Imelda layered long dress',[(.09*h,.20*h,.13*h,0),(.28*h,.19*h,.11*h,0),(.45*h,.13*h,.08*h,0),(.59*h,.13*h,.08*h,0),(.70*h,.16*h,.085*h,0)],purple,folds=.055,sides=56)
 for side,s in[('L',1),('R',-1)]:
  orb('continuous tailored puff sleeve shoulder '+side,(s*.12*h,0,.68*h),(.074*h,.064*h,.058*h),purple,'Arm_'+side,26,16)
  tube('Imelda gathered puff sleeve '+side,[(s*.10*h,0,.69*h),(s*.145*h,0,.685*h),(s*.19*h,0,.61*h)],[.060*h,.062*h,.04*h],purple,'Arm_'+side,24,4)
 for j in range(4):
  z=(.12+j*.038)*h;tube('dress hem embroidered scallop '+str(j),[(.20*h*math.cos(a),.13*h*math.sin(a),z+.012*h*math.sin(a*12))for a in[jj*TAU/80 for jj in range(81)]],.008*h,rose,'Spine',8,1)
 for side in[-1,1]:
  for j in range(6):a=j*TAU/6;orb('sugar skull violet eye petal '+str(side)+str(j),(side*.044*h+.038*h*math.cos(a),.073*h,head+.015*h+.046*h*math.sin(a)),(.008*h,.003*h,.014*h),rose,'Head',12,8)
  flower('golden flower earring '+str(side),(side*.102*h,.018*h,head-.035*h),.025*h,c('imelda_gold',(.60,.34,.035)),'Head')
 # Full fitted braided crown and a high piled braid bun, not scattered hair dots.
 orb('fitted dark crown',(0,-.025*h,head+.060*h),(.105*h,.074*h,.068*h),hair,'Head',32,20)
 for j in range(26):a=j*TAU/26;orb('individual black braid segment '+str(j),(.073*h*math.cos(a),-.025*h+.055*h*math.sin(a),head+.105*h),(.025*h,.024*h,.025*h),hair,'Head',16,10)
 for j in range(15):a=j*TAU/15;orb('high coiled braided bun '+str(j),(.043*h*math.cos(a),-.04*h,head+.15*h+.038*h*math.sin(a)),(.023*h,.026*h,.023*h),hair,'Head',16,10)
 flower('small clasp at throat',(0,.09*h,.715*h),.021*h,c('imelda_gold',(.60,.34,.035)),'Spine');F.fuse_parts(purple,.005*h)
def ernesto(row):
 h=skeleton_base(row,True);white=c('ernesto_ivory_charro',(.78,.76,.65));gold=c('ernesto_embroidery_gold',(.58,.36,.07));head=skull(row,h,.115)
 loft('broad-shouldered tailored charro jacket',[(.42*h,.18*h,.105*h,0),(.60*h,.21*h,.11*h,0),(.72*h,.225*h,.095*h,0),(.75*h,.11*h,.07*h,0)],white,sides=48)
 for side,s in[('L',1),('R',-1)]:
  elbow=(s*.27*h,.10*h,(.61 if s==1 else .53)*h);hand=(.18*h,.255*h,.635*h)if s==1 else(-.02*h,.27*h,.47*h)
  tube('white guitar-holding full charro sleeve '+side,[(s*.11*h,0,.70*h),(s*.18*h,0,.70*h),elbow,hand],[.071*h,.071*h,.058*h,.036*h],white,'Arm_'+side,24,4);tube('matching fitted charro trouser '+side,[(s*.065*h,0,.45*h),(s*.065*h,0,.24*h),(s*.07*h,0,.07*h)],[.06*h,.048*h,.038*h],white,'Leg_'+side,20,4)
  for j in range(11):orb('metal charro outer trouser button '+side+str(j),(s*.106*h,.012*h,(.12+j*.023)*h),(.008*h,.008*h,.009*h),gold,'Leg_'+side,12,8)
  panel('gold embroidered jacket lapel '+side,[(s*.05*h,.105*h,.74*h),(s*.17*h,.105*h,.69*h),(s*.09*h,.12*h,.56*h),(s*.025*h,.11*h,.69*h)],white)
  for j in range(4):flower('embroidered jacket flower '+side+str(j),(s*(.10+.018*(j%2))*h,.119*h,(.65-j*.034)*h),.014*h,gold)
 # Raised, curved sombrero brim is built from a real radial surface.
 vertices=[];faces=[];rings=[(0,head+.07*h),(.15*h,head+.07*h),(.33*h,head+.10*h),(.36*h,head+.14*h)]
 for r,z in rings:
  for j in range(80):a=j*TAU/80;vertices.append((r*math.cos(a),r*.78*math.sin(a),z+.025*h*math.cos(a*2)*(r/(.36*h))**2))
 for k in range(3):
  for j in range(80):a=k*80+j;b=k*80+(j+1)%80;faces.append((a,b,b+80,a+80))
 F.mesh('wide curved physical white sombrero brim',vertices,faces,white,'Head');loft('sombrero high fitted crown',[(head+.07*h,.13*h,.11*h,0),(head+.16*h,.12*h,.1*h,0),(head+.23*h,.08*h,.07*h,0)],white,'Head',sides=48)
 for j in range(20):a=j*TAU/20;flower('hat brim golden flower '+str(j),(.30*h*math.cos(a),.30*h*.78*math.sin(a),head+.11*h+.02*h*math.cos(a*2)),.013*h,gold,'Head')
 S.guitar('Ernesto original sculpted skull guitar',(-.025*h,.21*h,.42*h),h*.75,white,gold,'Spine')
 # The fretting hand reaches the true neck; the other hand rests over the
 # actual string plane and performs a small continuous picking gesture.
 for side in[-1,1]:panel('folded large charro bow '+str(side),[(0,.11*h,.73*h),(side*.077*h,.11*h,.76*h),(side*.08*h,.11*h,.69*h),(0,.12*h,.715*h)],white)
def quad_rig(row,h,wings=False):
 defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,-.1*h,.4*h),(0,.05*h,.62*h),'Root'),('Head',(0,.2*h,.55*h),(0,.3*h,.82*h),'Spine'),('Tail',(0,-.38*h,.44*h),(0,-.75*h,.5*h),'Spine')]
 for side,s in[('L',1),('R',-1)]:
  defs.extend([('Front_'+side,(s*.12*h,.20*h,.46*h),(s*.12*h,.24*h,.05*h),'Spine'),('Back_'+side,(s*.13*h,-.28*h,.44*h),(s*.13*h,-.3*h,.05*h),'Spine')])
  if wings:defs.append(('Wing_'+side,(s*.12*h,0,.58*h),(s*.7*h,0,.58*h),'Spine'))
 F.rig(row,defs)
def dog_or_cat(row):
 id=row['id'];h=row['height'];dog=id=='dante';quad_rig(row,h);skin=c('dante_xolo_skin',(.20,.16,.15))if dog else c('coraline_slim_cat',(.016,.019,.025));pink=c('dante_living_tongue',(.56,.18,.22));blue=c('cat_cerulean_eyes',(.07,.29,.48));body=orb('lean continuous quadruped ribcage',(0,-.08*h,.44*h),((.12 if dog else .105)*h,.32*h,.145*h),skin,'Spine',40,24);orb('lean quadruped haunch',(0,-.30*h,.43*h),(.11*h,.17*h,.15*h),skin,'Spine',32,20);tube('curved upright animal neck',[(0,.13*h,.43*h),(0,.23*h,.62*h),(0,.28*h,.74*h)],[.085*h,.08*h,.08*h],skin,'Head',24,5)
 head=.78*h;orb('expressive long animal skull',(0,.28*h,head),(.135*h if dog else .12*h,.13*h,.13*h),skin,'Head',36,24)
 for side,s in[('L',1),('R',-1)]:
  panel('thin angular pointed ear '+side,[(s*.055*h,.25*h,head+.08*h),(s*.17*h,.18*h,head+.32*h),(s*.20*h,.22*h,head+.13*h),(s*.10*h,.29*h,head+.055*h)],skin,'Head',.012*h)
  panel('recessed coloured ear inner '+side,[(s*.08*h,.263*h,head+.10*h),(s*.16*h,.20*h,head+.27*h),(s*.165*h,.245*h,head+.13*h)],c('animal_inner_ear',(.29,.16,.17))if dog else skin,'Head',.003*h)
  eye('large expressive animal eye '+side,(s*.062*h,.383*h,head+.023*h),.039*h,.020*h,white=c('animal_sclera',(.72,.68,.53)),dark=c('xolo_iris_brown',(.28,.16,.06))if dog else blue);orb('black animal pupil '+side,(s*.062*h,.398*h,head+.023*h),(.008*h,.005*h,.020*h),INK(),'Head',16,12)
  for prefix,y in[('Front',.20*h),('Back',-.29*h)]:tube('distinct slim jointed leg '+prefix+side,[(s*.12*h,y,.46*h),(s*.13*h,y-.045*h,.23*h),(s*.12*h,y+.03*h,.065*h)],[.035*h,.022*h,.018*h],skin,prefix+'_'+side,16,4);orb('small long-toed animal paw '+prefix+side,(s*.12*h,y+.065*h,.045*h),(.037*h,.065*h,.027*h),skin,prefix+'_'+side,22,12)
 orb('long shaped muzzle',(0,.40*h,head-.05*h),(.075*h,.10*h,.055*h),skin,'Head',32,20);orb('soft triangular animal nose',(0,.485*h,head-.035*h),(.043*h,.025*h,.03*h),INK(),'Head',24,14)
 if dog:
  tube('long naturally lolling pink tongue',[(0,.46*h,head-.10*h),(.01*h,.51*h,head-.19*h),(.035*h,.50*h,head-.25*h)],[.028*h,.029*h,.016*h],pink,'Head',18,5)
  for j in range(6):tube('sparse xolo head tuft '+str(j),[((j-2.5)*.012*h,.25*h,head+.10*h),((j-2.5)*.015*h,.22*h,head+.17*h)],[.008*h,.002*h],skin,'Head',8,3)
 else:
  for side in[-1,1]:
   for j in range(3):tube('long fine black cat whisker '+str(side)+str(j),[(side*.055*h,.45*h,head-.06*h),(side*.23*h,.46*h,head+(.015-j*.04)*h)],.0024*h,c('cat_whisker',(.28,.30,.32)),'Head',6,2)
 tube('very long expressive curved tail',[(0,-.39*h,.43*h),(0,-.68*h,.50*h),(.07*h,-.78*h,.73*h),(.11*h,-.72*h,.89*h)],[.027*h,.021*h,.016*h,.006*h],skin,'Tail',16,6);F.CTX['socketPoints']=((0,.28*h,head),(0,.46*h,head-.10*h));F.fuse_parts(skin,.008*h)
def pepita(row):
 h=row['height'];quad_rig(row,h,True);green=c('pepita_handpainted_green',(.18,.46,.055));blue=c('pepita_cobalt',(.03,.18,.48));violet=c('pepita_violet',(.25,.06,.37));gold=c('pepita_sun_gold',(.70,.38,.045));orb('large imposing feline rib cage',(0,-.10*h,.49*h),(.24*h,.42*h,.25*h),green,'Spine',44,28);orb('muscular feline haunch',(0,-.38*h,.47*h),(.25*h,.23*h,.26*h),green,'Spine',40,24);tube('powerful short feline neck',[(0,.20*h,.47*h),(0,.27*h,.65*h)],[.20*h,.18*h],green,'Head',28,4);head=.75*h;orb('broad alebrije feline head',(0,.29*h,head),(.19*h,.17*h,.17*h),green,'Head',44,26)
 for side,s in[('L',1),('R',-1)]:
  eye('large amber feline eye '+side,(s*.085*h,.432*h,head+.025*h),.044*h,.023*h,white=gold,dark=INK());orb('vertical feline pupil '+side,(s*.085*h,.449*h,head+.025*h),(.008*h,.006*h,.025*h),INK(),'Head',18,12)
  panel('alert alebrije cat ear '+side,[(s*.09*h,.23*h,head+.09*h),(s*.19*h,.20*h,head+.24*h),(s*.23*h,.25*h,head+.10*h)],green,'Head',.014*h)
  tube('curved orange ram horn '+side,[(s*.12*h,.22*h,head+.12*h),(s*.24*h,.18*h,head+.27*h),(s*.29*h,.10*h,head+.18*h),(s*.23*h,.09*h,head+.13*h)],[.050*h,.043*h,.030*h,.006*h],gold,'Head',18,5)
  for prefix,y in[('Front',.23*h),('Back',-.34*h)]:tube('powerful articulated feline leg '+prefix+side,[(s*.18*h,y,.5*h),(s*.20*h,y-.035*h,.25*h),(s*.19*h,y+.04*h,.07*h)],[.10*h,.060*h,.050*h],green,prefix+'_'+side,22,4);orb('wide feline paw '+prefix+side,(s*.19*h,y+.09*h,.05*h),(.09*h,.12*h,.048*h),green,prefix+'_'+side,26,16)
  for j in range(19):A.feather('wide multicolor alebrije primary '+side+str(j),(s*.12*h,(-.15+j*.023)*h,.65*h),(s*(.65+.025*j)*h,(-.32+j*.025)*h,(.65-.014*j)*h),.06*h,[gold,violet,blue][j%3],'Wing_'+side)
  for j in range(15):A.feather('green overlapping wing covert '+side+str(j),(s*.13*h,(-.14+j*.028)*h,.68*h),(s*.55*h,(-.2+j*.028)*h,.60*h),.045*h,green,'Wing_'+side)
 orb('broad pale blue muzzle',(0,.435*h,head-.055*h),(.115*h,.075*h,.07*h),blue,'Head',32,20);orb('orange alebrije nose',(0,.49*h,head-.025*h),(.055*h,.03*h,.038*h),gold,'Head',24,14);tube('long curling green feline tail',[(0,-.56*h,.47*h),(.05*h,-.83*h,.55*h),(.10*h,-.88*h,.84*h)],[.060*h,.045*h,.014*h],green,'Tail',20,5)
 F.fuse_parts(green,.01*h)
 # Original hand-painted spot artwork, baked into this actor's real UV image.
 im=next(n.image for n in green.node_tree.nodes if n.type=='TEX_IMAGE'and n.image.name.endswith('_basecolor'));size=256;u,v=np.meshgrid(np.arange(size)/size,np.arange(size)/size);spot=(np.sin(u*TAU*11+.5*np.sin(v*TAU*7))**2+np.cos(v*TAU*9)**2)<.10;dots=np.ones((size,size,4),np.float32);dots[:,:,:3]=(.18,.46,.055);dots[spot,:3]=(.10,.08,.48)
 if im.packed_file:im.unpack(method='REMOVE')
 im.pixels.foreach_set(dots.ravel());im.save();fresh=bpy.data.images.load(im.filepath_raw,check_existing=False);fresh.pack()
 for node in green.node_tree.nodes:
  if node.type=='TEX_IMAGE'and node.image==im:node.image=fresh
 F.CTX['socketPoints']=((0,.29*h,head),(0,.48*h,head-.07*h))
def puppet_head(row,h,skin,hair,head=.84):
 z=head*h;orb('fitted stop-motion puppet head',(0,.014*h,z),(.13*h,.09*h,.11*h),skin,'Head',40,26);orb('small puppet chin',(0,.035*h,z-.065*h),(.075*h,.065*h,.04*h),skin,'Head',30,18)
 for side in[-1,1]:orb('small puppet ear '+str(side),(side*.12*h,.006*h,z),(.020*h,.020*h,.035*h),skin,'Head',22,14)
 return z
def fitted_bob(h,z,m,long=False,short=False):
 verts=[];faces=[];sides=48;rows=18
 for i in range(rows+1):
  for j in range(sides):
   a=j*TAU/sides;front=max(0,min(1,(math.sin(a)-.38)/.30));front=front*front*(3-2*front);limit=(1.72 if short else 2.4)*(1-front)+(1.15 if long else 1.10)*front;t=.001+(limit-.001)*i/rows
   # Match the actual head centre, including its forward offset. The earlier
   # cap at y=0 intersected the head centered at y=.014h along the temples.
   verts.append((.139*h*math.sin(t)*math.cos(a),.014*h+.101*h*math.sin(t)*math.sin(a),z+.121*h*math.cos(t)))
 for i in range(rows):
  for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
 F.mesh('complete fitted asymmetric bob hair crown',verts,faces,m,'Head')
 if not short:
  for side in[-1,1]:tube('bob side lock '+str(side),[(side*.12*h,.02*h,z+.04*h),(side*.13*h,.04*h,z-.05*h),(side*.12*h,.035*h,z-(.14 if long else .09)*h)],[.035*h,.032*h,.01*h],m,'Head',14,5)
def coraline_human(row):
 id=row['id'];h=row['height'];mother=id=='other-mother';wybie=id=='wybie';skin=c('other_mother_porcelain',(.72,.65,.57))if mother else c('wybie_warm_skin',(.40,.25,.17))if wybie else c('coraline_puppet_skin',(.67,.49,.34));hair=c('coraline_blue_bob',(.035,.11,.24))if id=='coraline'else c('puppet_dark_hair',(.025,.021,.025));cloth=c('coraline_yellow_raincoat',(.67,.44,.025))if id=='coraline'else c('other_mother_white_knit',(.72,.70,.61))if mother else c('wybie_black_raincoat',(.025,.03,.038));F.simple_rig(row,.69*h,.96*h,.23*h,.36*h)
 head=puppet_head(row,h,skin,hair,.84 if not mother else .865)
 for side,s in[('L',1),('R',-1)]:
  if mother:
   orb('actual black four-hole button eye '+side,(s*.055*h,.102*h,head+.015*h),(.027*h,.008*h,.028*h),INK(),'Head',28,16)
   for dx,dz in[(-1,-1),(1,-1),(-1,1),(1,1)]:orb('button eye thread hole '+side+str(dx)+str(dz),(s*.055*h+dx*.008*h,.109*h,head+.015*h+dz*.008*h),(.003*h,.002*h,.003*h),skin,'Head',10,6)
  else:eye('oval puppet eye '+side,(s*.050*h,.092*h,head+.010*h),.030*h,.013*h,white=c('puppet_eye_white',(.78,.77,.68)),dark=c('wybie_iris',(.16,.12,.07))if wybie else c('coraline_iris',(.18,.19,.16)))
  tube('actual trouser leg '+side,[(s*.060*h,0,.41*h),(s*.062*h,0,.23*h),(s*.06*h,.01*h,.06*h)],[.037*h,.030*h,.026*h],c('puppet_denim',(.035,.09,.16))if id=='coraline'else INK(),'Leg_'+side,18,4);orb('rubber rain boot or red flat '+side,(s*.06*h,.045*h,.045*h),(.042*h,.078*h,.041*h),c('coraline_blue_rubber',(.035,.095,.18))if id=='coraline'else c('other_mother_red_shoe',(.45,.02,.025))if mother else INK(),'Leg_'+side,26,16)
  tube('continuous puppet coat sleeve '+side,[(s*.13*h,0,.68*h),(s*.22*h,.015*h,.54*h),(s*.24*h,.025*h,.42*h)],[.055*h,.046*h,.032*h],cloth,'Arm_'+side,20,5)
  tube('closed continuous shoulder crown '+side,[(s*.08*h,0,.695*h),(s*.14*h,0,.69*h),(s*.19*h,.008*h,.63*h)],[.061*h,.066*h,.056*h],cloth,'Arm_'+side,24,5)
  # The puppet's narrow fingers belong to the correct hand bone and skin shade.
  orb('small puppet palm '+side,(s*.24*h,.028*h,.395*h),(.026*h,.018*h,.033*h),skin,'Arm_'+side,22,14)
  for j in range(4):tube('modeled puppet finger '+side+str(j),[(s*.24*h+(j-1.5)*.012*h,.033*h,.385*h),(s*.24*h+(j-1.5)*.012*h,.046*h,.345*h)],[.006*h,.0035*h],skin,'Arm_'+side,8,3)
 loft('tailored puppet raincoat'if not mother else'long slim knitted upper body',[(.32*h,.145*h,.09*h,0),(.45*h,.13*h,.08*h,0),(.61*h,.14*h,.085*h,0),(.71*h,.14*h,.075*h,0),(.75*h,.07*h,.052*h,0)],cloth,folds=.02,sides=44)
 if mother:loft('high-waisted black skirt',[(.26*h,.13*h,.085*h,0),(.45*h,.105*h,.065*h,0),(.53*h,.09*h,.06*h,0)],INK(),sides=40)
 for j in range(5):orb('physical coat front button '+str(j),(0,.091*h,(.38+j*.061)*h),(.006*h,.004*h,.007*h),c('yellow_coat_button',(.57,.35,.02))if id=='coraline'else INK(),'Spine',12,8)
 orb('small sculpted stop-motion nose',(0,.105*h,head-.02*h),(.017*h,.027*h,.021*h),skin,'Head',22,14);line('asymmetric closed puppet smile',[(-.038*h,.077*h,head-.055*h),(0,.096*h,head-.063*h),(.042*h,.079*h,head-.051*h)],c('puppet_lip',(.29,.11,.08)),.0027*h)
 fitted_bob(h,head,hair,mother,wybie)
 if id=='coraline':
  for side in[-1,1]:panel('real angular raincoat collar '+str(side),[(0,.09*h,.74*h),(side*.08*h,.075*h,.75*h),(side*.11*h,.10*h,.68*h),(side*.045*h,.10*h,.66*h)],cloth)
  tube('blue messenger bag strap',[(-.10*h,.095*h,.72*h),(0,.11*h,.52*h),(.13*h,.10*h,.35*h)],.009*h,c('bag_strap',(.04,.095,.16)),'Spine',8,4);orb('small crossbody satchel',(.13*h,.04*h,.34*h),(.065*h,.034*h,.072*h),c('coraline_blue_satchel',(.035,.12,.19)),'Spine',24,16)
  tube('tiny dragonfly hair clip',[(-.11*h,.07*h,head+.055*h),(-.05*h,.10*h,head+.055*h)],.004*h,c('hairclip_blue',(.06,.24,.43)),'Head',8,3)
 if wybie:
  for j in range(18):a=j*TAU/18;tube('individual Wybie curled hair lock '+str(j),[(.07*h*math.cos(a),.045*h*math.sin(a),head+.08*h),(.12*h*math.cos(a),.07*h*math.sin(a),head+.13*h),(.10*h*math.cos(a),.06*h*math.sin(a),head+.09*h)],[.022*h,.018*h,.008*h],c('wybie_brown_curl',(.09,.045,.021)),'Head',10,4)
  for side in[-1,1]:A.ellipse('hanging round protective goggle '+str(side),(side*.046*h,.11*h,.63*h),.031*h,.028*h,c('goggle_rim',(.20,.23,.19)),'Spine',.005*h)
  for z in[.48,.64]:line('light reflective raincoat safety band '+str(z),[(-.12*h,.095*h,z*h),(.12*h,.095*h,z*h)],c('wybie_reflective_band',(.40,.42,.41)),.009*h,'Spine')
 if mother:
  for j in range(12):line('fine knitted collar ridge '+str(j),[(-.06*h+j*.01*h,.065*h,.745*h),(-.06*h+j*.01*h,.061*h,.78*h)],cloth,.002*h,'Spine')
 F.CTX['socketPoints']=((0,.014*h,head),(0,.096*h,head-.063*h));F.fuse_parts(cloth,.0055*h)
def mama_coco(row):
 h=row['height'];pink=c('coco_embroidered_pink',(.48,.21,.23));violet=c('coco_violet_rebozo',(.24,.065,.19));skin=c('coco_elder_skin',(.43,.23,.13));hair=c('coco_silver_hair',(.59,.56,.48));wood=c('coco_woven_chair',(.24,.115,.045));defs=[('Root',(0,0,0),(0,0,.1),None),('Spine',(0,0,.43*h),(0,.04*h,.64*h),'Root'),('Head',(0,.04*h,.64*h),(0,.12*h,.96*h),'Spine')]
 for side,s in[('L',1),('R',-1)]:defs.extend([('Arm_'+side,(s*.14*h,.01*h,.62*h),(s*.19*h,.24*h,.42*h),'Spine'),('Leg_'+side,(s*.08*h,.07*h,.35*h),(s*.08*h,.23*h,.12*h),'Root'),('Wheel_'+side,(s*.28*h,.01*h,.24*h),(s*.28*h+.08*h,.01*h,.24*h),'Root')])
 F.rig(row,defs)
 loft('rounded seated elderly huipil',[(.29*h,.23*h,.15*h,.04*h),(.50*h,.20*h,.16*h,.02*h),(.66*h,.17*h,.12*h,.04*h)],pink,folds=.02,sides=48);loft('purple long seated skirt',[(.10*h,.19*h,.14*h,.13*h),(.35*h,.23*h,.21*h,.10*h),(.45*h,.18*h,.14*h,.03*h)],violet,folds=.025,sides=44)
 head=.82*h;orb('soft rounded deeply aged face',(0,.12*h,head),(.14*h,.10*h,.14*h),skin,'Head',44,28);orb('lower elderly cheek',(0,.145*h,head-.07*h),(.11*h,.07*h,.06*h),skin,'Head',32,20)
 for side,s in[('L',1),('R',-1)]:
  eye('kind tired elder eye '+side,(s*.055*h,.208*h,head+.015*h),.019*h,.009*h,white=c('coco_sclera',(.60,.54,.41)),dark=c('coco_brown_iris',(.17,.08,.025)));tube('resting rounded elderly arm '+side,[(s*.14*h,.01*h,.62*h),(s*.24*h,.08*h,.50*h),(s*.19*h,.24*h,.42*h)],[.068*h,.055*h,.04*h],pink,'Arm_'+side,22,5);orb('resting elder hand '+side,(s*.19*h,.24*h,.42*h),(.043*h,.03*h,.026*h),skin,'Arm_'+side,26,16)
  for j in range(5):line('soft cheek wrinkle '+side+str(j),[(s*(.07+j*.005)*h,.20*h,head+(.0-j*.012)*h),(s*(.11+j*.002)*h,.17*h,head+(.0-j*.012)*h)],c('coco_subtle_wrinkle',(.27,.13,.065)),.0015*h)
  for j in range(12):orb('silver braided pigtail segment '+side+str(j),(s*.10*h,.05*h,head+.08*h-j*.027*h),(.027*h,.026*h,.026*h),hair,'Head',16,10)
 orb('complete silver scalp',(0,.085*h,head+.075*h),(.145*h,.10*h,.072*h),hair,'Head',36,20);orb('gentle aged nose',(0,.228*h,head-.018*h),(.026*h,.027*h,.024*h),skin,'Head',24,16);line('small peaceful elder mouth',[(-.04*h,.21*h,head-.077*h),(0,.23*h,head-.084*h),(.04*h,.21*h,head-.077*h)],c('elder_lip',(.22,.09,.05)),.0025*h)
 # A physically supported transport chair keeps her seated during the parade.
 for s in[-1,1]:
  for y in[-.10*h,.19*h]:tube('real wheelchair upright '+str(s)+str(y),[(s*.26*h,y,.06*h),(s*.26*h,y,.49*h)],.018*h,wood,'Root',12,3)
  tube('chair rounded hand rail '+str(s),[(s*.27*h,-.1*h,.58*h),(s*.27*h,.24*h,.50*h)],.024*h,wood,'Root',14,4)
  # Wheel hoops have true volume and separate spokes, not a billboard disc.
  wheel='Wheel_'+('L'if s==1 else'R');points=[(s*.28*h,.01*h+.22*h*math.cos(j*TAU/48),.24*h+.22*h*math.sin(j*TAU/48))for j in range(49)];tube('real transport wheel hoop '+str(s),points,.022*h,c('chair_rubber',(.035,.03,.026)),wheel,10,1)
  for j in range(10):a=j*TAU/10;tube('transport wheel spoke '+str(s)+str(j),[(s*.28*h,.01*h,.24*h),(s*.28*h,.01*h+.20*h*math.cos(a),.24*h+.20*h*math.sin(a))],.006*h,wood,wheel,6,2)
 panel('woven full chair back',[(-.27*h,-.115*h,.30*h),(.27*h,-.115*h,.30*h),(.27*h,-.115*h,.76*h),(-.27*h,-.115*h,.76*h)],wood,'Root',.035*h)
 for j in range(5):flower('huipil embroidered flower '+str(j),((j-2)*.05*h,.18*h,.60*h-.018*h*abs(j-2)),.021*h,[c('huipil_red',(.55,.045,.035)),c('huipil_yellow',(.64,.36,.045)),c('huipil_blue',(.06,.20,.31))][j%3])
 F.CTX['socketPoints']=((0,.12*h,head),(0,.23*h,head-.084*h));F.fuse_parts(skin,.006*h)
def clips(row):
 if row['id']not in['pepita','mama-coco','ernesto']:return F_BASE_CLIPS(row)
 r=F.CTX['rig'];prefix=F.CTX['prefix'];names=[d[0]for d in F.CTX['defs']]
 for label,duration in[('idle',4),('walk',1.2),('greet',2.2),('parade',2.4)]:
  action=bpy.data.actions.new(row['id']+'__'+label);r.animation_data_create();r.animation_data.action=action
  for frame in range(0,round(duration*30)+1,3):
   u=frame/30/duration;wave=math.sin(u*TAU);envelope=math.sin(u*math.pi)**2
   for b in r.pose.bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
   r.pose.bones[prefix+'Head'].rotation_euler.x=.03*wave if label!='greet'else .12*envelope
   for side in['L','R']:
    if row['id']=='pepita':r.pose.bones[prefix+'Wing_'+side].rotation_euler.x=(.10 if label=='idle'else .45)*wave;r.pose.bones[prefix+'Tail'].rotation_euler.z=.12*wave
    elif row['id']=='ernesto':
     if label in['greet','parade']:r.pose.bones[prefix+'Arm_'+side].rotation_euler.z=(.025 if side=='L'else .065)*math.sin(u*TAU*3)*envelope
     if label=='walk':r.pose.bones[prefix+'Leg_'+side].rotation_euler.x=.25*wave*(1 if side=='L'else -1)
    elif label in['walk','parade']:r.pose.bones[prefix+'Wheel_'+side].rotation_euler.y=u*TAU
    elif label=='greet'and side=='L':r.pose.bones[prefix+'Arm_'+side].rotation_euler.z=.18*envelope
   for b in r.pose.bones:b.keyframe_insert(data_path='rotation_euler',frame=frame);b.keyframe_insert(data_path='location',frame=frame);b.keyframe_insert(data_path='scale',frame=frame)
  track=r.animation_data.nla_tracks.new();track.name=action.name;track.strips.new(action.name,0,action)
 r.animation_data.action=None
F_BASE_CLIPS=F.clips
def build():
 roster=json.loads((ROOT/'assets/production/world-v1/parade-cast-f/roster.json').read_text(encoding='utf-8'));refs={r['id']:r for r in json.loads((BASE/'reference-index.json').read_text(encoding='utf-8'))['records']};rows=[]
 for row in roster['characters']:
  if row['id']not in IDS:continue
  r=refs[row['id']];row.update(referenceImages=[r['image'],*(r.get('additionalImages')or[])],referenceReview='Actual studio/licensed visual reference inspected; original fan rendition, no downloaded character mesh or projected photo',plannedAssetId='parade-cast-coco-coraline');rows.append(row)
 assert len(rows)==9;F.write(BASE/'roster.json',{'total':9,'characters':rows,'scope':'The exact remaining five Coco and four Coraline identities from the frozen 100 roster.'});source=BASE/'editable.blend'
 if source.exists():
  old=json.loads((BASE/'layout.json').read_text(encoding='utf-8'));assert F.sha(source)==old['sourceSha256'];history=BASE/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/('editable-'+F.sha(source)[:12]+'.blend'));source.unlink()
 F.RECIPES={'imelda':imelda,'ernesto':ernesto,'dante':dog_or_cat,'coraline-cat':dog_or_cat,'pepita':pepita,'coraline':coraline_human,'other-mother':coraline_human,'wybie':coraline_human,'mama-coco':mama_coco};F.clips=clips;F.build()
if __name__=='__main__':
 if F.args.render_only:A.render()
 else:build()
