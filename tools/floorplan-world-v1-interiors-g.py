"""Clear every storey: real narrow-shop layouts and nonintersecting guild stairs."""
from pathlib import Path
import bpy,sys,json,math,copy,importlib.util
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_floorplan',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0;rooms=l['rooms'];col=bpy.data.collections.get('G_WALK_IN_ROOM_FURNISHINGS_EDITABLE');roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_')}
cabinet=('Rounded carved cabinet upright','Recessed cabinet panel','Real shelf plank','Individual upright bound folio','Raised spine foil panel','Tapered glazed apothecary vessel','Separate turned cork','Recessed paper bottle label')
def basis(r):return Matrix.Translation(Vector(r['centerNative']))@Matrix.Rotation(r['yawNative'],4,'Z')
def transform_point(p,m):q=m@Vector((p['x'],-p['z'],p['y']));return G.game(q)
for r in rooms:
 if not r['id'].startswith('main-street-')or r.get('smallShopFloorplan'):continue
 B=basis(r);desk=B@Matrix.Translation(Vector((-1.2,0,0)))@Matrix.Diagonal((.5,1,1,1))@B.inverted();sw=min(3.2,r['width']*.45);old=(-max(.8,r['width']/2-sw/2-.6),r['depth']/2-.75,0);new=(-r['width']/2+.4,.3,0);cab=B@Matrix.Translation(Vector(new))@Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Translation(-Vector(old))@B.inverted();prefix='G_ROOM_'+r['id']+'_'
 for o in list(bpy.data.objects):
  if o.type=='MESH'and o.get('roomRoot')==prefix+'STATIC':o.matrix_world=(cab if o.name.startswith(cabinet)else desk)@o.matrix_world
 for name,o in roots.items():
  if name.startswith(prefix)and not name.endswith(('_STATIC','_STAIRS')):
   position=desk@o.matrix_world.translation;o.location=position;o.scale*=.65
 for c in l['colliders']:
  b=c['gameBounds'];mid=Vector(((b['minX']+b['maxX'])/2,-(b['minZ']+b['maxZ'])/2,(b['minY']+b['maxY'])/2));local=B.inverted()@mid;m=desk if c['id'].startswith('g-room:'+r['id']+':worktop')else cab if 'Rounded carved cabinet upright'in c['id']and abs(local.x)<r['width']/2 and abs(local.y)<r['depth']/2 and 0<local.z<4 else None
  if m:
   points=[m@Vector((x,-z,y))for x in[b['minX'],b['maxX']]for y in[b['minY'],b['maxY']]for z in[b['minZ'],b['maxZ']]];a=G.bb(points);c['nativeBounds']=a;c['gameBounds']=G.gamebounds(a)
 r['console']=transform_point(r['console'],desk);r['fixtures']={name:transform_point(p,desk)for name,p in r['fixtures'].items()};r['heldPropScale']=.65;r['smallShopFloorplan']=True;r['worktopWidthScale']=.5;r['worktopCenterLocalX']=-1.2
 r['npcWorkSockets']=[{'position':G.game(G.rp(r,(-1.8,-1.5,.08))),'yaw':-r['yawNative']+.6,'work':'greet'},{'position':G.game(G.rp(r,(-.8,-.4,.08))),'yaw':-r['yawNative']-.7,'work':'prepare'}];r['npcSocket']=copy.deepcopy(r['npcWorkSockets'][0])

# Delete only the two G-authored stair assemblies/surfaces. Original detailed
# architecture is regenerated separately from its immutable source with new holes.
changing=[r for r in rooms if r['id']in['anime-west-guild','anime-hanging-guild']]
def is_old_surface(s):
 if not s['id'].startswith('G '):return False
 points=s.get('nativeVertices')or([s['nativeFoot']]if s.get('nativeFoot')else[])
 if not points:return False
 center=Vector(tuple(sum(p[i]for p in points)/len(points)for i in range(3)))
 return any(abs(center.x-r['centerNative'][0])<r['width']/2 and abs(center.y-r['centerNative'][1])<r['depth']/2 and r['centerNative'][2]-.2<center.z<r['centerNative'][2]+r['height']+1 for r in changing)
l['walkSurfaces']=[s for s in l['walkSurfaces']if not is_old_surface(s)]
for r in changing:
 root=roots.pop('G_ROOM_'+r['id']+'_STAIRS')
 for o in list(root.children_recursive):bpy.data.objects.remove(o,do_unlink=True)
 bpy.data.objects.remove(root,do_unlink=True)
k=G.Kit.__new__(G.Kit);k.id='interiors-g';k.out=OUT;k.origin=Vector();k.frames=[Matrix.Identity(4)];k.col=col;k.active=col;k.library=None;k.root=None;k.current_room=None;k.objects=[];k.roots=roots;k.solids=l['colliders'];k.surfaces=l['walkSurfaces'];k.mat=G.C.make_materials(prefer_baked=True)
for key,color in[('wind',(.31,.51,.69)),('pearl',(.14,.55,.57)),('ember',(.72,.23,.055)),('leaf',(.27,.52,.23)),('arcane',(.48,.27,.70)),('tea',(.82,.45,.18)),('seal',(.63,.20,.39))]:k.mat[key]=G.C.pbr('INTERIOR_'+key.upper()+'_GLOW',color,.45,emission=.7)
for r in changing:
 r['stairwellXOverride']=-5.3 if r['id']=='anime-west-guild'else -1.5;r['stairwellNOverride']=4.5 if r['id']=='anime-west-guild'else -1.8;r['upperShelfX']=-1.5 if r['id']=='anime-west-guild'else 4.5;r['upperShelfN']=-6 if r['id']=='anime-west-guild'else 1.5;r['floorSigns']='number-only';G.add_stairs(k,r)
source=OUT/'editable-interiors-g-floorplan.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);l['colliders']=k.solids;l['walkSurfaces']=k.surfaces;l['sharedNodes']=[n for n in k.roots if n.endswith(('_STATIC','_STAIRS','_EXTERNAL_ACCESS'))];l['animations']=[{'node':n}for n in k.roots if n not in l['sharedNodes']];G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l);print('G_FLOORPLAN_SOURCE',l['sourceSha256'],flush=True)
