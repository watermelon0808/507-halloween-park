import bpy,importlib.util,json
from pathlib import Path
from mathutils import Vector
root=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01');out=root/'attempt18-portrait';s=bpy.context.scene
spec=importlib.util.spec_from_file_location('h18groom_relax',root/'attempt18-hair-study/portrait_hair_groom3.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
report=m.relax_existing_fringe(s,str(out/'fringe-relax-report.json'),thin_to_150=True)
s.cycles.samples=96;s.render.resolution_x=s.render.resolution_y=1200;s.camera.data.type='PERSP';s.camera.data.lens=100
target=Vector((0,.02,1.447))
renders=[]
for name,location in [('09-portrait-front',(0,1.12,1.465)),('10-portrait-threequarter',(.48,1.10,1.47)),('11-portrait-profile',(.97,.42,1.47))]:
    s.camera.location=location;s.camera.rotation_euler=(target-s.camera.location).to_track_quat('-Z','Y').to_euler()
    s.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True);renders.append(s.render.filepath)
s.render.resolution_x=1000;s.render.resolution_y=1400;s.camera.data.type='ORTHO';s.camera.data.ortho_scale=1.84
s.camera.location=(.55,3.8,1.1);s.camera.rotation_euler=(Vector((0,.01,.79))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'12-fullbody-front.png');bpy.ops.render.render(write_still=True);renders.append(s.render.filepath)
s.camera.location=(-.6,-3.8,1.1);s.camera.rotation_euler=(Vector((0,.01,.79))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'13-fullbody-back.png');bpy.ops.render.render(write_still=True);renders.append(s.render.filepath)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
result={'fringe':report,'renders':renders,'approved':False}
