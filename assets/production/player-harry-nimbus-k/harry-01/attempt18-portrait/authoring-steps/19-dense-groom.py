import bpy,importlib.util
from pathlib import Path
from mathutils import Vector
out=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01/attempt18-portrait');s=bpy.context.scene
spec=importlib.util.spec_from_file_location('h18dense',out/'dense_groom_study.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
result=m.apply(s,str(out/'dense-groom-report.json'))
s.render.resolution_x=s.render.resolution_y=1200;s.camera.data.type='PERSP';s.camera.data.lens=100
s.camera.location=(0,1.12,1.465);s.camera.rotation_euler=(Vector((0,.02,1.447))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'14-dense-hair-portrait.png');bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
