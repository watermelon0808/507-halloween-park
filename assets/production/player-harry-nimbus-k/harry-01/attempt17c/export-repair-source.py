"""Re-export existing attempt17 only, preserving its failed GLB and all sources.

Official Blender glTF defaults export the armature binding rest. This isolated
repair explicitly exports the already authored current neutral node pose while
the exporter retains actual binding-rest inverseBindMatrices. No model rebuild.
"""
from pathlib import Path
import ast
import hashlib
import importlib.util
import json
import shutil
import struct

import bpy
from mathutils import Matrix, Vector, Quaternion

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'assets/production/player-harry-nimbus-k/harry-01/attempt17'
OUT = BASE.parent / 'attempt17c'
SHA = lambda path: hashlib.sha256(Path(path).read_bytes()).hexdigest()
if not bpy.app.background or bpy.context.preferences.filepaths.use_scripts_auto_execute:
    raise RuntimeError('Owned background Blender with autoexec disabled required')
if OUT.exists():
    raise FileExistsError(OUT)
if Path(bpy.data.filepath).resolve() != (BASE / 'editable.blend').resolve():
    raise RuntimeError('Load the exact saved attempt17 model')
if SHA(BASE / 'harry-player-candidate.glb') != '7566193d41f87d196c1f1c0cc5534482c165981c21d7b604550a2543b39207fc':
    raise RuntimeError('Unexpected failed source GLB')
profile = json.loads((BASE / 'rig-profile.json').read_text())
before = {name: SHA(BASE / name) for name in ['editable.blend', 'rig-profile.json', 'harry-player-candidate.glb', 'builder-source.py', 'foot-patch-source.py']}
if profile['builderSha256'] != before['builder-source.py']:
    raise RuntimeError('Model source/profile pin mismatch')
OUT.mkdir()
(OUT / 'export-repair-source.py').write_text(Path(__file__).read_text(), encoding='utf-8')
for name in ['builder-source.py',
             'attempt17-actual-layer-samples.json', 'README.md', 'harry-atlas-basecolor-2048.png',
             'harry-atlas-normal-2048.png', 'harry-atlas-orm-2048.png']:
    shutil.copy2(BASE / name, OUT / name)
RIG = bpy.data.objects[profile['rootNode']]
BODY = bpy.data.objects['Harry_Continuous_Body']
patch_source = ROOT / 'output/harry-foot-patch-03.py'
if SHA(patch_source) != '8d2e00a25830236ecba32903e855a69be90193f6d83f25d01cd12bfd2ebab313':
    raise RuntimeError('Reviewed Foot03 source changed')
shutil.copy2(patch_source, OUT / 'foot-patch-source.py')
spec = importlib.util.spec_from_file_location('harry17c_foot_sign_repair', OUT / 'foot-patch-source.py')
foot_patch = importlib.util.module_from_spec(spec); spec.loader.exec_module(foot_patch)
BODY.data.calc_loop_triangles()
frames, foot_report = foot_patch.fit_final_body([tuple(v.co) for v in BODY.data.vertices],
    [tuple(t.vertices) for t in BODY.data.loop_triangles], floor_z=profile['restBoundsBlender']['min'][2])
with (OUT / 'foot-authoring-frames.json').open('x', encoding='utf-8') as handle:
    json.dump({'frames': frames, 'report': foot_report}, handle, indent=2); handle.write('\n')
new_basis = {name: q.to_matrix().to_4x4() for name, q in foot_patch.neutral_basis(RIG, frames).items()}
pose_rows = profile['clothTopologyAndWeights']['attempt17ReviewPoseBasisRows']
for kind, rows in pose_rows.items():
    for name, matrix in new_basis.items():
        rows[name] = [list(row) for row in matrix]
    if kind == 'riding':
        for name, matrix in new_basis.items():
            profile['actualNimbusContact']['authoredRideBoneBasisRows'][name] = [list(row) for row in matrix]
profile['footBindingAndAuthoredNeutral'].update(foot_report)
profile['footBindingAndAuthoredNeutral']['patchSha256'] = SHA(patch_source)
profile['footBindingAndAuthoredNeutral']['authoredNeutralPoseLocalQuaternionsWXYZ'] = {name: list(q) for name, q in foot_patch.neutral_basis(RIG, frames).items()}
profile['footBindingAndAuthoredNeutral']['authoredNeutralPoseLocalBasisRows'] = {name: [list(row) for row in matrix] for name, matrix in new_basis.items()}
profile['footBindingAndAuthoredNeutral']['neutralHeadingSignRepair'] = {
    'oldError': 'atan2(x,y) heading decreases under positive +Z rotation; old target-minus-source sign turned the shoes farther outward.',
    'correctDelta': 'sourceSoleAreaHeading minus targetHeading', 'old17And17bPreserved': True,
    'bodyGeometryChanged': False, 'legBindingRestChanged': False, 'actualGLBValidationPending': True}
MESHES = [BODY] + [obj for obj in RIG.children if obj.type == 'MESH' and obj != BODY]
if len(MESHES) != profile['runtimeMeshConsolidation']['editableMeshObjects']:
    raise RuntimeError('Actual character object set differs from saved candidate')
neutral = pose_rows['stand']
if set(neutral) != {b.name for b in RIG.pose.bones}:
    raise RuntimeError('Actual neutral pose bone set mismatch')
RIG.data.pose_position = 'POSE'
profile['authoredReviewPoseWorldBlender'] = {}
fresh_skin = None
root_world = RIG.matrix_world.copy()
for kind in ['stand', 'raised-hand', 'riding']:
    rows = pose_rows[kind]
    for bone in RIG.pose.bones:
        bone.matrix_basis = Matrix(rows[bone.name])
    bpy.context.view_layer.update()
    profile['authoredReviewPoseWorldBlender'][kind] = {b.name: [list(row) for row in RIG.matrix_world @ b.matrix] for b in RIG.pose.bones}
    if kind == 'stand':
        evaluated = BODY.evaluated_get(bpy.context.evaluated_depsgraph_get()); mesh = evaluated.to_mesh()
        fresh_skin = [v.co.copy() for v in mesh.vertices]; evaluated.to_mesh_clear()
for bone in RIG.pose.bones:
    bone.matrix_basis = Matrix(neutral[bone.name])
bpy.context.view_layer.update()
evaluated = BODY.evaluated_get(bpy.context.evaluated_depsgraph_get()); mesh = evaluated.to_mesh()
return_error = max((p - v.co).length for p, v in zip(fresh_skin, mesh.vertices)); evaluated.to_mesh_clear()
basis_error = max(abs(b.matrix_basis[i][j] - new_basis.get(b.name, Matrix.Identity(4))[i][j])
    for b in RIG.pose.bones for i in range(4) for j in range(4))
root_error = max(abs(RIG.matrix_world[i][j] - root_world[i][j]) for i in range(4) for j in range(4))
if return_error > 1e-6 or basis_error > 1e-7 or root_error > 1e-9:
    raise RuntimeError('Corrected neutral reset failed: ' + str((return_error, basis_error, root_error)))
profile['clothTopologyAndWeights']['neutralReset'] = {
    'protected48RestBoneMatrixMaximumDifferenceFrom15': 0,
    'freshVersusRideThenNeutralSkinMaximumDifferenceMeters': return_error,
    'maximumMatrixBasisExpectedNeutralError': basis_error, 'rootMatrixMaximumChange': root_error,
    'allPoseBonesResetWithFullMatrixBasis': True, 'authoredNeutralIsNotBindingRest': True,
    'identityRequiredExceptTwoExplicitFootQuaternions': True, 'measuredAfterFoot03SignRepair': True}
profile['authoredNeutralBonesBlender'] = [{'name': b.name, 'parent': b.parent.name if b.parent else None,
    'worldMatrixRows': [list(row) for row in RIG.matrix_world @ b.matrix],
    'armatureObjectPoseMatrixRows': [list(row) for row in b.matrix],
    'localBasisRows': [list(row) for row in b.matrix_basis]} for b in RIG.pose.bones]
profile['authoredNeutralRigWorldMatrixRows'] = [list(row) for row in RIG.matrix_world]
# Save the corrected authored neutral before creating temporary export copies.
# The old attempt17 source blend is never overwritten.
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'editable.blend'))

# These exact two model-copy and profile readers are the known authoring
# functions. No builder main, appended library texts, rig creation, or shaping.
tree = ast.parse((BASE / 'builder-source.py').read_text())
for name in ['only', 'runtime_mesh_copies', 'gltf_profile']:
    function = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == name)
    exec(compile(ast.Module(body=[function], type_ignores=[]), str(BASE / 'builder-source.py') + ':' + name, 'exec'), globals())
copies = runtime_mesh_copies()
bpy.ops.object.select_all(action='DESELECT'); RIG.select_set(True)
for obj in copies:
    obj.select_set(True)
for obj in RIG.children_recursive:
    if obj.type == 'EMPTY':
        obj.select_set(True)
options = {'export_format': 'GLB', 'use_selection': True, 'export_yup': True,
    'export_animations': False, 'export_skins': True, 'export_all_influences': False,
    'export_apply': True, 'export_image_format': 'AUTO', 'export_materials': 'EXPORT',
    'export_extras': True, 'export_current_frame': True, 'export_rest_position_armature': False}
glb = OUT / 'harry-player-candidate.glb'
bpy.ops.export_scene.gltf(filepath=str(glb), **options)
exported = gltf_profile(glb); profile.update(exported)
if exported['actualExportedJointCount'] != 56 or exported['triangles'] != profile['runtimeBudget']['actualTriangles']:
    raise RuntimeError('Unexpected geometry/joint count change during pose-only re-export')
profile['glbSha256'] = SHA(glb); profile['blendSha256'] = SHA(OUT / 'editable.blend')
profile['exportRepair'] = {'sourceAttempt': str(BASE.relative_to(ROOT)), 'sourcePins': before,
    'repairScriptSha256': SHA(__file__), 'exportOptions': options,
    'geometryRebuilt': False, 'bindingRestChanged': False, 'bodyCoordinatesChanged': False,
    'sourceCandidateUnchanged': all(SHA(BASE / name) == pin for name, pin in before.items()),
    'sourceFailure': 'Attempt17 GLB omitted Foot pose; attempt17b exported the authored pose but independent real vertices proved Foot02 yaw sign reversed (approximately +/-43 degrees).',
    'footPatch03Sha256': SHA(patch_source), 'allThreeReviewPoseFootBasisUpdated': True,
    'actualThreeValidationPending': True,
    'poseBridgeWarning': 'Derive replay bridge from true sourceNeutralWorld or correct IBM bind frame; do not confuse bindingRest-to-default neutral with an axis-only bridge or apply Foot neutral twice.'}
profile['exportedDefaultNodesAreAuthoredNeutralNotBindingRest'] = True
profile['userApproved'] = False; profile['actorLikenessAccepted'] = False; profile['runtimeIntegrated'] = False
if not profile['exportRepair']['sourceCandidateUnchanged']:
    raise RuntimeError('Protected attempt17 input changed')
with (OUT / 'rig-profile.json').open('x', encoding='utf-8') as handle:
    json.dump(profile, handle, indent=2); handle.write('\n')
with (OUT / 'export-repair-report.json').open('x', encoding='utf-8') as handle:
    json.dump({'completed': True, 'actualThreeValidationPending': True, 'glbSha256': profile['glbSha256'],
        'sourceCandidateUnchanged': True, 'authoredNeutralBoneWorldMatricesRecorded': len(profile['authoredNeutralBonesBlender']),
        'imagesRenderedHere': False, 'visualReviewSource': str((BASE.parent / 'attempt17-poses').relative_to(ROOT)),
        'filmQualityAccepted': False, 'options': options}, handle, indent=2); handle.write('\n')
print(json.dumps({'completed': True, 'out': str(OUT.relative_to(ROOT)), 'glbSha256': profile['glbSha256'],
    'triangles': exported['triangles'], 'joints': exported['actualExportedJointCount'], 'actualThreeValidationPending': True}), flush=True)
