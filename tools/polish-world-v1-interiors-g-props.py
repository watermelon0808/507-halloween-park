"""Resolve source-review prop defects: supported delivery stands and real herbs."""
from pathlib import Path
import bpy,sys,json,math,random,importlib.util
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_prop_polish',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0;col=bpy.data.collections.get('G_WALK_IN_ROOM_FURNISHINGS_EDITABLE');roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_')}
k=G.Kit.__new__(G.Kit);k.id='interiors-g';k.out=OUT;k.origin=Vector();k.frames=[Matrix.Identity(4)];k.col=col;k.active=col;k.library=None;k.root=None;k.current_room=None;k.objects=[];k.roots=roots;k.solids=l['colliders'];k.surfaces=l['walkSurfaces'];k.mat=G.C.make_materials(prefer_baked=True)
def herb(p,yaw,size=1,seed=0):
 rng=random.Random(seed);R=Matrix.Rotation(yaw,3,'Z');p=Vector(p)
 for j in range(7):
  a=j/7*math.tau+rng.uniform(-.2,.2);h=(.58+rng.random()*.24)*size;tip=Vector((.18*math.cos(a)*size,.18*math.sin(a)*size,h));bend=Vector((.07*math.cos(a)*size,.07*math.sin(a)*size,h*.48));k.tube('Botanical curved living sage stem',[p,p+R@bend,p+R@tip],[.018*size,.012*size,.006*size],'wood_dark',7)
  for side in[-1,1]:
   start=tip*.65;direction=Vector((math.cos(a+side*.95),math.sin(a+side*.95),.35));length=(.30+rng.random()*.10)*size;width=.09*size;cross=Vector((-direction.y,direction.x,0)).normalized();v=[];f=[]
   for row in range(13):
    t=row/12;center=start+direction*t*length+Vector((0,0,.07*size*math.sin(t*math.pi)));w=width*math.sin(t*math.pi)**.65*(1+.12*math.sin(t*math.pi*10))
    for u in[-1,0,1]:v.append(p+R@(center+cross*w*u+Vector((0,0,-abs(u)*.018*size))))
   for row in range(12):
    for c in range(2):q=row*3+c;f.append((q,q+1,q+4,q+3))
   leaf=k.mesh('Curved serrated sage leaf with raised midrib',v,f,'leaf_green',True);leaf.modifiers.new('Thin living leaf rim','SOLIDIFY').thickness=.003*size;k.tube('Fine visible botanical leaf midrib',[p+R@(start+direction*t*length+Vector((0,0,.07*size*math.sin(t*math.pi)+.003)))for t in[0,.25,.5,.75,1]],.004*size,'wood',5)
for r in l['rooms']:
 k.current_room=r;prefix='G_ROOM_'+r['id']+'_';k.root=roots[prefix+'STATIC'];out=r['fixtures']['output'];p=Vector((out['x'],-out['z'],out['y']))
 if r['kind']in['cargo','book']:
  k.lathe('Archive platform actual turned bearing pedestal',p,[(.24,0),(.28,.06),(.18,.12),(.12,.30),(.13,.62),(.23,.70),(.24,.75)],'wood_dark'if r['regionId']not in['ocean','underground','anime']else'bronze',28)
 if r['kind']=='riddle':
  k.lathe('Lamp-riddle receiver real bearing pedestal',p,[(.28,0),(.31,.08),(.13,.2),(.13,.72),(.30,.78),(.30,.84)],'bronze',32);k.lathe('Lamp-riddle actual hollow receiving bowl',p+Vector((0,0,.84)),[(.24,0),(.40,.12),(.43,.25),(.39,.27),(.35,.15),(.26,.09)],'ivory',40)
 if r['kind']=='care':
  food=roots.get(prefix+'ITEM_0')
  if food:food.location.z-=.08
 if r['kind']in['care','herb']:
  pots=[]
  for o in list(bpy.data.objects):
   if o.type!='MESH'or o.get('roomRoot')!=prefix+'STATIC':continue
   if o.name.startswith('Hand-thrown planting pot'):
    b=G.bb([o.matrix_world@Vector(v)for v in o.bound_box]);pots.append(Vector(((b['minX']+b['maxX'])/2,(b['minN']+b['maxN'])/2,b['minH']+.43)))
   elif o.name.startswith(('Curved leaf stem','Serrated healthy herb leaf')):bpy.data.objects.remove(o,do_unlink=True)
  if pots:
   inverse=Matrix.Rotation(-r['yawNative'],3,'Z');pot=min(pots,key=lambda p:(inverse@(p-Vector(r['centerNative']))).x);herb(pot,r['yawNative'],r.get('heldPropScale',1),sum(map(ord,r['id'])))
source=OUT/'editable-interiors-g-reviewed.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);l['colliders']=k.solids;l['walkSurfaces']=k.surfaces;l['propReview']={'supportedArchiveStands':True,'realRiddleReceivers':True,'curvedSerratedHerbs':True,'note':'Source-review corrections, no user visual approval.'};G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l);print('G_REVIEWED_SOURCE',l['sourceSha256'],flush=True)
