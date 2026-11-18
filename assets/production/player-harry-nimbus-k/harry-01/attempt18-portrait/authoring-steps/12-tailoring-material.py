import bpy,importlib.util,json
from pathlib import Path
from mathutils import Vector
root=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01');out=root/'attempt18-portrait'
def load(n,p):
    spec=importlib.util.spec_from_file_location(n,p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
mat=load('h18clothdetail',root/'attempt18-cloth-study/cloth_material_detail.py')
col=load('h18collaredge',root/'attempt18-cloth-study/collar_edge_study.py')
before=mat.inspect_materials()
detail=mat.apply_material_detail(dry_run=False)
collar_dry=col.refine(dry_run=True)
collar=col.refine(dry_run=False)
report={'before':before,'clothMaterial':detail,'collarDry':collar_dry,'collar':collar}
(out/'tailoring-material-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
s=bpy.context.scene
s.camera.location=(.48,1.8,1.47);s.camera.rotation_euler=(Vector((0,.02,1.448))-s.camera.location).to_track_quat('-Z','Y').to_euler();s.camera.data.ortho_scale=.36
s.render.filepath=str(out/'05-tailoring-check.png');bpy.ops.render.render(write_still=True)
result={'detail':detail,'collar':collar,'render':s.render.filepath}
