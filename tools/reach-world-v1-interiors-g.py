"""Place hand-operated objects at the reachable front edge of their worktops."""
from pathlib import Path
import bpy,sys,json,copy,importlib.util
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1];argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('g_reach',ROOT/'tools/world-v1-build-interiors-g.py');G=importlib.util.module_from_spec(spec);spec.loader.exec_module(G);sys.argv=argv
OUT=G.OUT;l=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));assert G.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));bpy.context.preferences.filepaths.save_version=0
def delta(a,b):return Vector((b['x']-a['x'],-b['z']+a['z'],0))
for r in l['rooms']:
 if r['id']=='academy-clock-reading':r['doorPlaneOffsetN']=-4.4
 rot=Matrix.Rotation(r['yawNative'],3,'Z');origin=Vector((r['console']['x'],-r['console']['z'],r['console']['y']));side=min(r['width']/2-1.05,2.1);prefix='G_ROOM_'+r['id']+'_'
 for i in range(3):
  old=r['fixtures']['item-'+str(i)];new=G.game(origin+rot@Vector(((i-1)*min(.75,side*.6),-.45,0)));root=bpy.data.objects.get(prefix+'ITEM_'+str(i))
  if root:root.location+=delta(old,new)
  r['fixtures']['item-'+str(i)]=new
 if r['id'].startswith('underground-')and not r.get('serviceShelter'):continue
 oldsource=r['fixtures']['source'];oldoutput=r['fixtures']['output'];newsource=G.game(origin+rot@Vector((-side,-.45,0)));newoutput=G.game(origin+rot@Vector((side,-.45,0)));ds=delta(oldsource,newsource);do=delta(oldoutput,newoutput)
 root=bpy.data.objects.get(prefix+'RESULT')
 if root:root.location+=do
 for o in list(bpy.data.objects):
  if o.type!='MESH'or o.get('roomRoot')!=prefix+'STATIC':continue
  if o.name.startswith(('Tangible archive delivery platform','Heavy engraved hand stamp')):o.matrix_world=Matrix.Translation(do)@o.matrix_world
  if r['kind']in['care','herb']and o.name.startswith(('Hand-thrown planting pot','Curved leaf stem','Serrated healthy herb leaf')):o.matrix_world=Matrix.Translation(ds)@o.matrix_world
 r['fixtures']['source']=newsource;r['fixtures']['output']=newoutput;r['interactionReach']='Worktable items are on its front edge, .8m from the clear central standing point; physical approach radius remains enforced.'
source=OUT/'editable-interiors-g-reachable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=G.sha(source);G.write(OUT/'layout.json',l);G.write(OUT/'staging/layout.json',l);print('G_REACH_SOURCE',l['sourceSha256'],flush=True)
