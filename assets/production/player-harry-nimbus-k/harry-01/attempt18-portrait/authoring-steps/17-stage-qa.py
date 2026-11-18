import bpy,importlib.util,json,sys
from pathlib import Path
from mathutils import Vector
root=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01');out=root/'attempt18-portrait';s=bpy.context.scene
robe=s.objects['Harry_Connected_Tailored_Robe']
mod=robe.modifiers.get('H18 authoring cloth surface')
if mod:
    mod.show_render=False;mod.show_viewport=False
    robe['rejected_whole_robe_subdivision']='Lining protruded at front edge; retained disabled study, not accepted'
# Refit the retained chest badge to the actually evaluated cloth surface.
from mathutils.bvhtree import BVHTree
tree=BVHTree.FromObject(robe,bpy.context.evaluated_depsgraph_get())
for name in ['Harry_Chest_Crest_Cloth','Harry_Crest_Edge_Stitch']:
    ob=s.objects[name]
    for v in ob.data.vertices:
        hit=tree.ray_cast(Vector((v.co.x,.4,v.co.z)),Vector((0,-1,0)),.6)[0]
        if hit:v.co.y=hit.y+(.0014 if 'Edge' in name else .0008)
    ob.data.update()
spec=importlib.util.spec_from_file_location('h18qa',root/'attempt18-hair-study/qa_review_actor.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
qa=m.run('HARRY18_REVIEW',str(out/'actor-qa-game.json'))
result={'qa':qa}
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
