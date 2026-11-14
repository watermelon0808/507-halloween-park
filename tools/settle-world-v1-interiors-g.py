"""Move new workstations into measured clear space; preserve original buildings."""
from pathlib import Path
import bpy,sys,json,math,copy,importlib.util
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_settle',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0;rooms=l['rooms'];roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_')};solids=l['colliders'];surfaces=l['walkSurfaces']
def shift(p,delta):p['x']+=delta.x;p['y']+=delta.z;p['z']-=delta.y
for r in rooms:
 if r.get('serviceShelter')and not r.get('workbenchLocalOffset'):
  delta=Matrix.Rotation(r['yawNative'],3,'Z')@Vector((0,-4.1,0));center=Vector(r['centerNative']);rot=Matrix.Rotation(-r['yawNative'],3,'Z')
  for n,o in roots.items():
   if n.startswith('G_ROOM_'+r['id']+'_'):o.location+=delta
  for c in solids:
   b=c['gameBounds'];mid=Vector(((b['minX']+b['maxX'])/2,-(b['minZ']+b['maxZ'])/2,(b['minY']+b['maxY'])/2));q=rot@(mid-center)
   if c.get('roomId')==r['id']or abs(q.x)<r['width']/2+.2 and abs(q.y)<r['depth']/2+.2 and -.5<q.z<5:
    # Service shelters are far apart; no unrelated G body enters this footprint.
    for lo in['min','max']:b[lo+'X']+=delta.x;b[lo+'Y']+=delta.z;b[lo+'Z']-=delta.y
    if c.get('nativeBounds'):
     for lo in['min','max']:
      for ax,d in zip(['X','N','H'],delta):c['nativeBounds'][lo+ax]+=d
  shift(r['console'],delta)
  for p in r['fixtures'].values():shift(p,delta)
  for socket in r['npcWorkSockets']:shift(socket['position'],delta)
  r['npcSocket']=copy.deepcopy(r['npcWorkSockets'][0]);r['workbenchLocalOffset']=[0,-4.1,0]
 if r['id']in['underground-alloy-gallery','underground-relic-gallery']:
  x=r['centerNative'][0];side=-375 if x<-370 else -365;r['routeNative']=[[-370,543,-49.965],[side,543,-50],[side,551.5,-49.98],[x,551.5,-49.98],[x,554.5,-49.98]]
  for j,socket in enumerate(r['npcWorkSockets']):socket['position']=G.game(G.rp(r,((-1 if j==0 else 1)*1.35,.1,.08)))
  r['npcSocket']=copy.deepcopy(r['npcWorkSockets'][0])
 if r['id']=='anime-west-guild':r['routeNative']=[[366,725,4.08],[366,734,4.12],[366,740,4.12]]
 if r['id']=='anime-hanging-guild':
  east=next(z for z in rooms if z['id']=='anime-east-guild');route=[east['routeNative'][0],east['routeNative'][1],east['stairsRoutes'][0][0]]
  for stair in east['stairsRoutes'][:6]:route+=stair
  route +=[[403.3,737.1,29.28],[389,737,29.28],[383.375,737,29.28],[383.375,741.8,30.12],[383.375,743.2,30.12]];r['accessRouteNative']=route
sky=next(r for r in rooms if r['id']=='sky-observatory');sky['accessRouteNative']=[[-25,778,100],[-25,776,100],[-14,776,100],[-14,778,100]]+sky['accessRouteNative'][2:]
k=G.Kit.__new__(G.Kit);k.id='interiors-g';k.out=OUT;k.origin=Vector();k.frames=[Matrix.Identity(4)];k.col=bpy.data.collections.get('G_WALK_IN_ROOM_FURNISHINGS_EDITABLE');k.active=k.col;k.library=None;k.root=roots['G_ROOM_sky-observatory_EXTERNAL_ACCESS'];k.current_room=sky;k.objects=[];k.roots=roots;k.solids=solids;k.surfaces=surfaces;k.mat=G.C.make_materials(prefer_baked=True);k.deck('Observatory supported lower side-entry bypass',(-19.5,776,100),14,2.4,'paving',.22)
source=OUT/'interiors-g-final-draft.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);l['rooms']=rooms;l['colliders']=solids;l['walkSurfaces']=surfaces;G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l);print('G_SETTLED_SOURCE',l['sourceSha256'],flush=True)
