import bpy,importlib.util,json,sys
from pathlib import Path
from mathutils import Vector
root=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01');out=root/'attempt18-portrait';s=bpy.context.scene
robe=s.objects['Harry_Connected_Tailored_Robe']
bevel=robe.modifiers.get('H18 local sewn edge rounding')
if bevel:
    bevel.show_render=False;bevel.show_viewport=False
    robe['h18_bevel_rejected']='172 degenerate evaluated faces in whole-actor QA; retained disabled study'
spec=importlib.util.spec_from_file_location('h18qa_final',root/'attempt18-hair-study/qa_review_actor.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
qa=m.run('HARRY18_REVIEW',str(out/'actor-qa-game-final.json'))
sys.path.insert(0,r'C:/Users/ROG/Desktop/GPT SKILL LIST/skills/blender-asset-qa/scripts')
import qa_check,review_shots
names=qa['meshSelection']
render_qa=qa_check.run(objects=names,profile='render',eps=.0001,tol=.002)
(out/'actor-qa-render-final.json').write_text(json.dumps(render_qa,indent=2),encoding='utf-8')
wire=review_shots.run(objects=names,out=str(out/'wire-review.png'),views=['back','right','front','three_quarter'],mode='wire',res=480)
random=review_shots.run(objects=names,out=str(out/'parts-review.png'),views=['back','right','front','three_quarter'],mode='random',res=480)
s.render.engine='CYCLES';s.cycles.device='GPU';s.cycles.samples=96
s.render.resolution_x=s.render.resolution_y=1200;s.camera.data.type='PERSP';s.camera.data.lens=100
s.camera.location=(0,1.12,1.465);s.camera.rotation_euler=(Vector((0,.02,1.447))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'14-dense-hair-portrait.png');bpy.ops.render.render(write_still=True)
s.camera.location=(.48,1.10,1.47);s.camera.rotation_euler=(Vector((0,.02,1.447))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'15-dense-hair-threequarter.png');bpy.ops.render.render(write_still=True)
s.camera.data.type='ORTHO';s.camera.data.ortho_scale=1.84;s.render.resolution_x=1000;s.render.resolution_y=1400
s.camera.location=(.55,3.8,1.1);s.camera.rotation_euler=(Vector((0,.01,.79))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'16-dense-hair-fullbody.png');bpy.ops.render.render(write_still=True)
# Preserve a useful three-quarter close camera when reopening the editable file.
s.camera.data.type='PERSP';s.camera.data.lens=100;s.render.resolution_x=s.render.resolution_y=1200
s.camera.location=(.48,1.10,1.47);s.camera.rotation_euler=(Vector((0,.02,1.447))-s.camera.location).to_track_quat('-Z','Y').to_euler()
packed=bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
metrics={'visibleMeshCount':len(names),'renderMeshTris':sum(v.get('triangles',v.get('tris',0)) for v in render_qa['objects'].values()),
         'nativeCurveChecks':qa['nativeCurvesChecks'],'nativeCurveErrors':qa['nativeCurvesErrors'],
         'gameQaPass':qa['pass'],'gameQaErrors':qa['meshQa']['errors'],'renderQaPass':render_qa['pass'],
         'renderQaErrors':render_qa['errors'],'renderQaWarnings':render_qa['warnings'],
         'wireReview':wire,'partsReview':random,'packed':str(packed),'rigBones':len(s.objects['HARRY_PLAYER_RIG'].data.bones),
         'notIntegrated':True,'visualApproved':False,'lookdevShadersNeedBaking':True}
(out/'checkpoint-metrics.json').write_text(json.dumps(metrics,indent=2),encoding='utf-8')
result={'gameQaPass':qa['pass'],'gameErrorCount':len(qa['meshQa']['errors']),'renderQaPass':render_qa['pass'],'renderErrorCount':len(render_qa['errors']),'curveErrors':qa['nativeCurvesErrors'],'sourceSaved':True}
