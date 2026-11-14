"""Loft furniture clearances and visible input guides for every game family."""
from pathlib import Path
import bpy,sys,json,math,copy,importlib.util
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_model_finish',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0;rooms=l['rooms'];col=bpy.data.collections.get('G_WALK_IN_ROOM_FURNISHINGS_EDITABLE');roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY'and o.name.startswith('G_ROOM_')};cabinet=('Rounded carved cabinet upright','Recessed cabinet panel','Real shelf plank','Individual upright bound folio','Raised spine foil panel','Tapered glazed apothecary vessel','Separate turned cork','Recessed paper bottle label')
for r in rooms:
 if not r.get('smallShopFloorplan')or r.get('loftCabinetAligned'):continue
 B=Matrix.Translation(Vector(r['centerNative']))@Matrix.Rotation(r['yawNative'],4,'Z');old=(-r['width']/2+2,min(r['depth']/2-1,2),0);new=(-r['width']/2+.4,.3,0);cab=B@Matrix.Translation(Vector(new))@Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Translation(-Vector(old))@B.inverted();plaque=B@Matrix.Translation(Vector((-r['width']/2+.7,.3,0)))@Matrix.Rotation(-math.pi/2,4,'Z')@Matrix.Translation(-Vector((-r['width']/2+2.2,2.4,0)))@B.inverted();lamp=Matrix.Translation(Matrix.Rotation(r['yawNative'],3,'Z')@Vector((-1,.3,0)))
 for o in list(bpy.data.objects):
  if o.type!='MESH'or o.get('roomRoot')!='G_ROOM_'+r['id']+'_STAIRS':continue
  if o.name.startswith(cabinet):o.matrix_world=cab@o.matrix_world
  elif o.name.startswith(('Turned bronze reading lamp','Shaped parchment lamp shade','Warm emissive lamp core')):o.matrix_world=lamp@o.matrix_world
  elif o.name.startswith(('Joined beveled mechanism instruction panel','Engraved ','G_BAKED_Engraved')):o.matrix_world=plaque@o.matrix_world
 for c in l['colliders']:
  if 'Rounded carved cabinet upright'not in c['id']:continue
  b=c['gameBounds'];local=B.inverted()@Vector(((b['minX']+b['maxX'])/2,-(b['minZ']+b['maxZ'])/2,(b['minY']+b['maxY'])/2))
  if abs(local.x)<r['width']/2 and abs(local.y)<r['depth']/2 and local.z>3:
   a=G.bb([cab@Vector((x,-z,y))for x in[b['minX'],b['maxX']]for z in[b['minZ'],b['maxZ']]for y in[b['minY'],b['maxY']]]);c['nativeBounds']=a;c['gameBounds']=G.gamebounds(a)
 r['loftCabinetAligned']=True
k=G.Kit.__new__(G.Kit);k.id='interiors-g';k.out=OUT;k.origin=Vector();k.frames=[Matrix.Identity(4)];k.col=col;k.active=col;k.library=None;k.root=None;k.current_room=None;k.objects=[];k.roots=roots;k.solids=l['colliders'];k.surfaces=l['walkSurfaces'];k.mat=G.C.make_materials(prefer_baked=True)
for key,color in[('wind',(.31,.51,.69)),('pearl',(.14,.55,.57)),('ember',(.72,.23,.055)),('leaf',(.27,.52,.23)),('arcane',(.48,.27,.70)),('tea',(.82,.45,.18)),('seal',(.63,.20,.39))]:k.mat[key]=G.C.pbr('INTERIOR_'+key.upper()+'_GLOW',color,.45,emission=.7)
for r in rooms:
 k.current_room=r;prefix='G_ROOM_'+r['id']+'_'
 if r['kind']in['costume','paper','theatre']and prefix+'GUIDANCE'not in roots:
  p=(r['console']['x'],-r['console']['z'],r['console']['y']+1.65);k.pivot('GUIDANCE',(0,0,0));k.root.matrix_world=Matrix.Translation(Vector(p))
  for axis in['X','Y']:k.torus('Visible three-dimensional gesture alignment guide',p,.16,.018,'arcane'if r['regionId']=='academy'else'tea',axis,32,6)
 if r['kind']=='care'and prefix+'ITEM_0'not in roots:
  carry=roots[prefix+'CARRY_TEMPLATE'];p=Vector((r['console']['x'],-r['console']['z'],r['console']['y']+1.3));k.pivot('ITEM_0',(0,0,0));item=k.root;item.matrix_world=Matrix.Translation(p);offset=Matrix.Translation(p-carry.matrix_world.translation)
  for child in list(carry.children):
   o=child.copy();o.data=child.data;col.objects.link(o);matrix=offset@child.matrix_world;o.parent=item;o.matrix_world=matrix;o['roomRoot']=item.name;o['gRoom']=r['id'];o['gRegion']=r['regionId']
  r['fixtures']['source']=copy.deepcopy(r['console']);r['foodVisibleAtConsole']=True
source=OUT/'editable-interiors-g-ready.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);l['colliders']=k.solids;l['walkSurfaces']=k.surfaces;l['sharedNodes']=[n for n in roots if n.endswith(('_STATIC','_STAIRS','_EXTERNAL_ACCESS'))];l['animations']=[{'node':n}for n in roots if n not in l['sharedNodes']];G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l);print('G_READY_SOURCE',l['sourceSha256'],flush=True)
