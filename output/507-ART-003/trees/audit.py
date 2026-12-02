import bpy
import sys
import json
from pathlib import Path
here=Path(__file__).resolve().parent
skills=Path.home()/'Desktop/GPT SKILL LIST/skills'
sys.path.insert(0,str(skills/'blender-asset-qa/scripts'))
sys.path.insert(0,str(skills/'blender-core/scripts'))
import qa_check
records={}
for identifier in ('tree_small_02','jacaranda_tree','island_tree_02'):
    bpy.ops.wm.open_mainfile(filepath=str(here/(identifier+'.blend')))
    info={}
    for o in list(bpy.context.scene.objects):
        if o.type!='MESH': continue
        data=qa_check.run(objects=[o.name],profile='game',eps=.0005,tol=.003,max_tris=40000,uv=False)
        info[o.get('tier',o.name)]=data
    records[identifier]=info
(here/'qa.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf8')
