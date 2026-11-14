"""Enter the observatory between existing columns instead of through a pillar."""
from pathlib import Path
import bpy,sys,json,math,importlib.util
from mathutils import Vector,Matrix
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_bridge',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0;r=next(r for r in l['rooms']if r['id']=='sky-observatory');prefix='G_ROOM_sky-observatory_EXTERNAL_ACCESS'
for o in list(bpy.data.objects):
 if o.type=='MESH'and o.get('roomRoot')==prefix and o.name.startswith('Observatory shallow drum threshold'):bpy.data.objects.remove(o,do_unlink=True)
l['walkSurfaces']=[s for s in l['walkSurfaces']if not s['id'].startswith('Observatory shallow drum threshold')]
k=G.Kit.__new__(G.Kit);k.id='interiors-g';k.out=OUT;k.origin=Vector();k.frames=[Matrix.Identity(4)];k.col=bpy.data.collections.get('G_WALK_IN_ROOM_FURNISHINGS_EDITABLE');k.active=k.col;k.library=None;k.root=bpy.data.objects[prefix];k.current_room=r;k.objects=[];k.roots={};k.solids=l['colliders'];k.surfaces=l['walkSurfaces'];k.mat=G.C.make_materials(prefer_baked=True)
k.deck('Observatory genuine offset entry landing',(-13.2,798.6,108),3.8,2.2,'bronze',.22);k.deck('Observatory between-column entry bridge',(-12.4,800.2,108),1.8,3.2,'bronze',.22);k.stairs('Observatory offset drum threshold',(-12.4,800.7,108),1.8,1.8,.35,3,'bronze')
for x in[-13.25,-11.55]:k.tube('Offset observatory handrail',[(x,798.7,109.05),(x,800.5,109.05)],.035,'bronze',7)
route=r['accessRouteNative'];r['accessRouteNative']=route[:68]+[[-14,778,108],[-14,798.5,108],[-12.4,798.5,108],[-12.4,802.5,108.35],[-14,805.7,108.35]]
source=OUT/'editable-interiors-g-accessible.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);l['colliders']=k.solids;l['walkSurfaces']=k.surfaces;G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l);print('G_BRIDGE_SOURCE',l['sourceSha256'],flush=True)
