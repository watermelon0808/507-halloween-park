import bpy,json
from pathlib import Path
from mathutils import Vector
s=bpy.context.scene;report={}
for name in ['Harry_Connected_Tailored_Robe','Harry_Gray_V_Neck_Sewn_Panels','Harry_Loose_Charcoal_Trousers','Harry_Folded_Back_Hood']:
    ob=s.objects[name]
    for p in ob.data.polygons:p.use_smooth=True
    if not ob.modifiers.get('H18 authoring cloth surface'):
        mod=ob.modifiers.new('H18 authoring cloth surface','SUBSURF');mod.levels=1;mod.render_levels=2 if name=='Harry_Connected_Tailored_Robe' else 1
        s.view_layers[0].objects.active=ob
        # Cloth smoothing is evaluated before armature deformation.
        i=len(ob.modifiers)-1
        while i>0:
            ob.modifiers.move(i,i-1);i-=1
    report[name]={'smoothFaces':len(ob.data.polygons),'renderSubdiv':mod.render_levels if 'mod' in locals() else None}
for name in ['Harry_Chest_Crest_Cloth','Harry_Crest_Edge_Stitch']:
    ob=s.objects[name];pts=[ob.matrix_world@v.co for v in ob.data.vertices]
    report[name]={'hidden':ob.hide_render,'bounds':{'min':[min(p[i] for p in pts) for i in range(3)],'max':[max(p[i] for p in pts) for i in range(3)]},'materials':[m.name for m in ob.data.materials]}
out=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01/attempt18-portrait')
(out/'cloth-surface-study.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
s.render.filepath=str(out/'08-cloth-surface-study.png');bpy.ops.render.render(write_still=True)
result=report
