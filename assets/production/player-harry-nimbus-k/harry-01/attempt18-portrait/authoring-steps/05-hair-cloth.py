import bpy, importlib.util, json
from pathlib import Path
root=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01')
out=root/'attempt18-portrait'
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
hair=load('h18hair',root/'attempt18-hair-study/portrait_hair.py')
cloth=load('h18cloth',root/'attempt18-cloth-study/cloth_study.py')
hair_report=hair.apply(bpy.context.scene,out/'hair-report.json')
cloth_report=cloth.refine_neutral(dry_run=False, material_study=True)
(out/'cloth-report.json').write_text(json.dumps(cloth_report,indent=2),encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
bpy.context.scene.render.filepath=str(out/'02-face-hair-cloth.png')
bpy.ops.render.render(write_still=True)
result={'hair':hair_report,'cloth':cloth_report,'image':str(out/'02-face-hair-cloth.png')}
