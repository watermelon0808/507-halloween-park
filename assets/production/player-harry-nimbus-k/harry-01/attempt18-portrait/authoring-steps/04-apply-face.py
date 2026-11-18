import bpy, importlib.util, json
from pathlib import Path
out=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01/attempt18-portrait')
spec=importlib.util.spec_from_file_location('harry18_portrait',out/'refine_portrait.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
result=module.apply(bpy.context.scene)
(out/'portrait-sculpt-report.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
bpy.context.scene.render.filepath=str(out/'01-face-sculpt-before-hair.png')
bpy.ops.render.render(write_still=True)
