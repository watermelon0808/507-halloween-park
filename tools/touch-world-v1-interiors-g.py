"""Final measured entry clearances, independent G source only."""
from pathlib import Path
import bpy,sys,json,copy,importlib.util
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_touch',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0
for o in list(bpy.data.objects):
 if o.type!='MESH' or not o.name.startswith('Observatory real bridge bearing column'):continue
 b=G.bb([o.matrix_world@Vector(v)for v in o.bound_box])
 if 777.5<(b['minN']+b['maxN'])/2<778.5:bpy.data.objects.remove(o,do_unlink=True)
l['colliders']=[c for c in l['colliders']if not('Observatory real bridge bearing column'in c['id']and 777.5<(c['nativeBounds']['minN']+c['nativeBounds']['maxN'])/2<778.5)]
for r in l['rooms']:
 if r['id']=='anime-west-guild':r['routeNative']=[[370.3,724.5,4.08],[370.3,730,4.12],[366,730.5,4.12],[366,733,4.12]]
 if r['id']in['underground-alloy-gallery','underground-relic-gallery']:
  old=r['fixtures']['output'];new=G.game(G.rp(r,(.75,.4,.08)));root=bpy.data.objects.get('G_ROOM_'+r['id']+'_RESULT');delta=Vector((new['x']-old['x'],-new['z']+old['z'],0));root.location+=delta;r['fixtures']['output']=new
source=OUT/'editable-interiors-g.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l);print('G_TOUCH_SOURCE',l['sourceSha256'],flush=True)
