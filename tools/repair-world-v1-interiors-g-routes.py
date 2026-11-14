"""Address measured world collisions; never hide failing entrances in metadata."""
from pathlib import Path
import bpy,sys,json,math,importlib.util,copy
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_repair',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0;rooms=l['rooms'];col=bpy.data.collections.get('G_WALK_IN_ROOM_FURNISHINGS_EDITABLE');roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_')}
k=G.Kit.__new__(G.Kit);k.id='interiors-g';k.out=OUT;k.origin=Vector();k.frames=[Matrix.Identity(4)];k.col=col;k.active=col;k.library=None;k.objects=[o for o in list(bpy.data.objects)if o.type=='MESH'and o.get('roomRoot')];k.roots=roots;k.solids=l['colliders'];k.surfaces=l['walkSurfaces'];k.markers=[];k.lights=[];k.features=[];k.paths=[];k.root=None;k.current_room=None;k.mat=G.C.make_materials(prefer_baked=True)
for key,color in[('wind',(.31,.51,.69)),('pearl',(.14,.55,.57)),('ember',(.72,.23,.055)),('leaf',(.27,.52,.23)),('arcane',(.48,.27,.70)),('tea',(.82,.45,.18)),('seal',(.63,.20,.39))]:k.mat[key]=G.C.pbr('INTERIOR_'+key.upper()+'_GLOW',color,.45,emission=.7)
def vec(p,delta):p['x']+=delta[0];p['y']+=delta[2];p['z']-=delta[1]
def move_room(r,delta):
 original=r['centerNative'][:]
 for n,o in roots.items():
  if n.startswith('G_ROOM_'+r['id']+'_'):o.location+=Vector(delta)
 for c in k.solids:
  a=c.get('nativeBounds');b=c['gameBounds'];center=Vector(((b['minX']+b['maxX'])/2,-(b['minZ']+b['maxZ'])/2,(b['minY']+b['maxY'])/2))
  if abs(center.x-original[0])<r['width']/2+1 and abs(center.y-original[1])<r['depth']/2+1 and original[2]-.5<center.z<original[2]+10:
   for lo in['min','max']:b[lo+'X']+=delta[0];b[lo+'Y']+=delta[2];b[lo+'Z']-=delta[1]
   if a:
    for lo in['min','max']:
     for ax,d in zip(['X','N','H'],delta):a[lo+ax]+=d
 for p in[r['room'],r['console'],*r['fixtures'].values(),*[v['position']for v in r['npcWorkSockets']]]:vec(p,delta)
 r['npcSocket']=copy.deepcopy(r['npcWorkSockets'][0]);r['centerNative']=[original[i]+delta[i]for i in range(3)]
 for p in r['routeNative']:
  for i in range(3):p[i]+=delta[i]
 a=r['interiorBounds']
 for lo in['min','max']:a[lo+'X']+=delta[0];a[lo+'Y']+=delta[2];a[lo+'Z']-=delta[1]
for r in rooms:
 if r['id']in['underground-alloy-gallery','underground-relic-gallery']and r['centerNative'][2]>-49.9:move_room(r,(0,-3,-1.05))
 if r['id']=='academy-clock-reading':r['routeNative']=[[-232,757,6.26],[-232,763.8,6.26],[-248,763.8,6.26],[-248,766,6.26],[-248,769,6.26]]
 if r['id']=='anime-east-guild':r['routeNative']=[[400,723,4.08],[400,729,4.08],[400,737,4.08]]
 # A worktop rotated thirty degrees must not acquire an enormous axis-aligned
 # invisible box. Eight accurate narrow proxies preserve the real footprint.
 k.solids[:]=[c for c in k.solids if c['id']!='g-room:'+r['id']+':worktable']
 w=min(3.4,r['width']-1.4);workn=min(r['depth']/2-1.05,1.6)
 for j in range(8):
  a=-w/2+w*j/8;b=-w/2+w*(j+1)/8;bounds=G.bb([G.rp(r,(x,workn+n,z))for x in[a,b]for n in[-.55,.55]for z in[.08,1.05]]);k.solids.append({'id':'g-room:'+r['id']+':worktop-strip-'+str(j),'roomId':r['id'],'nativeBounds':bounds,'gameBounds':G.gamebounds(bounds)})

sky=next(r for r in rooms if r['id']=='sky-observatory');old=roots.pop('G_ROOM_sky-observatory_EXTERNAL_ACCESS',None)
if old:
 for o in list(old.children_recursive):
  if o in k.objects:k.objects.remove(o)
  bpy.data.objects.remove(o,do_unlink=True)
 bpy.data.objects.remove(old,do_unlink=True)
k.surfaces[:]=[s for s in k.surfaces if not s['id'].startswith('Observatory')]
k.current_room=sky;k.pivot('EXTERNAL_ACCESS',(0,0,0));center=Vector((-14,783,100));radius=5;count=64;route=[]
for i in range(count):
 a=-math.pi/2+i/count*math.tau;z=(i+1)/count*8;p=center+Vector((radius*math.cos(a),radius*math.sin(a),z))
 with k.frame(p,a):k.deck('Observatory forward helical public tread',(0,0,0),1.9,.52,'bronze',.16)
 route.append(list(p))
k.deck('Observatory supported lower approach',(-19.5,778,100),14,2.2,'paving',.3);k.deck('Observatory actual raised entrance bridge',(-14,789.5,108),2.2,25,'bronze',.22)
for n in[778,784,790,796]:
 for x in[-14.95,-13.05]:k.column('Observatory real bridge bearing column',(x,n,100),8,.14,'bronze')
for side in[-1,1]:k.tube('Observatory long connected gallery handrail',[(-14+side*1.05,778,109.05),(-14+side*1.05,801.8,109.05)],.035,'bronze',7)
k.stairs('Observatory shallow drum threshold',(-14,801.8,108),2.2,1.8,.35,3,'bronze');points=[Vector((-14+6.7*math.cos(i/48*math.tau),807+6.7*math.sin(i/48*math.tau),108.35))for i in range(48)];k.surfaces.append({'id':'g-observatory-actual-circular-gallery','kind':'walkable-polygon','nativeVertices':[list(p)for p in points],'gameVertices':[[p.x,p.z,-p.y]for p in points]})
sky['accessRouteNative']=[[-25,778,100],[-14,778,100]]+route+[[-14,778,108],[-14,801.8,108],[-14,803.6,108.35],[-14,805.7,108.35]]

east=next(r for r in rooms if r['id']=='anime-east-guild');hanging=next(r for r in rooms if r['id']=='anime-hanging-guild');east['extraCuts']=[{'id':'upper-gallery-exit','centerLocal':[-8.5,-3,26.93],'size':[1.5,2.6,3.3]}]
k.current_room=hanging;k.pivot('EXTERNAL_ACCESS',(0,0,0));k.deck('Guild real upper cross-building bridge',(385.8,737,29.28),12.5,2.2,'iron',.22);k.stairs('Guild final hanging hall threshold',(383.375,737,29.28),2.2,4.8,.84,6,'iron')
for n in[735.95,738.05]:k.tube('Guild upper link continuous guard rail',[(389.6,n,30.33),(383.375,n,30.33)],.035,'bronze',7)
route=[east['routeNative'][0],east['routeNative'][1],east['stairsRoutes'][0][0]]
for stair in east['stairsRoutes'][:6]:route+=stair
route +=[[389,737,29.28],[383.375,737,29.28],[383.375,741.8,30.12],[383.375,743.2,30.12]];hanging['accessRouteNative']=route

# Replace unused book-shaped care carry props with tangible seedling/food forms.
for r in rooms:
 if r['kind']not in['care','herb']:continue
 k.current_room=r;root=roots.get('G_ROOM_'+r['id']+'_CARRY_TEMPLATE')
 if not root:continue
 for o in list(root.children_recursive):
  if o in k.objects:k.objects.remove(o)
  bpy.data.objects.remove(o,do_unlink=True)
 with k.frame(r['centerNative'],r['yawNative']):
  k.root=root
  if r['kind']=='herb':
   k.lathe('Held seedling actual soil and root plug',(0,0,0),[(.13,0),(.22,.25),(.20,.35)],'wood',20)
   for j in range(5):
    a=j/5*math.tau;x=.04*math.cos(a);n=.04*math.sin(a);k.tube('Held seedling fine living stem',[(x,n,.25),(x*2,n*2,.6),(x*4,n*4,.8)],.015,'wood_dark',6);k.mesh('Held seedling individual pointed leaves',[(x*2,n*2,.50),(x*2-.16,n*2,.66),(x*4,n*4,.83),(x*2+.16,n*2,.66)],[(0,1,2,3)],'leaf_green',True)
  else:
   for j in range(3):k.lathe('Washed round food morsel',((j-1)*.16,0,.03),[(.07,0),(.1,.05),(.09,.13),(0,.17)],'ivory',16)

source=OUT/'walk-in-repaired-g.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);l['rooms']=rooms;l['colliders']=k.solids;l['walkSurfaces']=k.surfaces;objects=[o for o in k.objects if not o.get('gRuntimeExclude')];packs=[]
for region in l['assetIds']:
 selected={r['id']for r in rooms if r['regionId']==region};objs=[o for o in objects if any(o.get('roomRoot','').startswith('G_ROOM_'+id+'_')for id in selected)];rs={n:o for n,o in roots.items()if any(n.startswith('G_ROOM_'+id+'_')for id in selected)};dest=OUT/'staging'/('interiors-g-'+region+'.glb');G.export_batch(objs,rs,col,dest,lambda o:o['roomRoot']);raw=dest.read_bytes();d=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')]);packs.append({'id':'interiors-g-'+region,'regionId':region,'runtime':dest.relative_to(ROOT).as_posix(),'runtimeSha256':G.sha(dest),'rooms':sorted(selected),'bytes':len(raw),'triangles':sum(d['accessors'][p['indices']]['count']//3 for m in d['meshes']for p in m['primitives']),'meshes':len(d['meshes'])});print('G_REPAIRED',region,len(raw),flush=True)
l['packs']=packs;l['runtime']=packs[0]['runtime'];l['runtimeSha256']=packs[0]['runtimeSha256'];l['triangles']=sum(p['triangles']for p in packs);l['meshes']=sum(p['meshes']for p in packs);l['sharedNodes']=[n for n in roots if n.endswith('_STATIC')or n.endswith('_STAIRS')or n.endswith('_EXTERNAL_ACCESS')];l['animations']=[{'node':n}for n in roots if n not in l['sharedNodes']];G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l)
