"""SOURCE PREPARATION: derive an isolated matched FP asset from full17c.

Run only in the explicitly assigned background Blender window:
 blender --background --factory-startup --disable-autoexec --threads 4
  .../attempt17c/editable.blend --python output/harry17c-derive-first-person-draft.py

No default client, animation clock, physics, full source, or earlier attempt is
changed. FP removes head-owned meshes and the continuous body's neck/head cap;
hands, sleeves, torso, lower body, 56 bones, binding rest and neutral are retained.
"""
from pathlib import Path
import ast
import hashlib
import json
import struct
import traceback

import bpy
import bmesh
from mathutils import Matrix, Vector, Quaternion

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'assets/production/player-harry-nimbus-k/harry-01/attempt17c'
OUT = BASE.parent / 'attempt17c-first-person01'
SHA = lambda path: hashlib.sha256(Path(path).read_bytes()).hexdigest()
EXPECTED = {'editable.blend': '9d6e6e4c7c704908ec180a6dbe9bc2065bdedc606486557674784cd8ffe5d150',
    'harry-player-candidate.glb': 'b2f56f4ba39a96593db66fd40b4384736a8fbae5a74ea7a72f6c4da14880046b',
    'rig-profile.json': '00e509bef377b5db4c897a0f1272dc141090a46c4d9b496a724a82c86cf869c1'}


def glb_data(path):
    raw = Path(path).read_bytes()
    if raw[:4] != b'glTF' or struct.unpack_from('<I', raw, 4)[0] != 2:
        raise RuntimeError('Expected glTF2 GLB')
    size, kind = struct.unpack_from('<II', raw, 12)
    if kind != 0x4e4f534a:
        raise RuntimeError('Missing JSON chunk')
    data = json.loads(raw[20:20 + size]); binary = b''; offset = 20 + size
    if offset < len(raw):
        count, kind = struct.unpack_from('<II', raw, offset)
        if kind == 0x004e4942:
            binary = raw[offset + 8:offset + 8 + count]
    return data, binary


def joints_and_ibms(path):
    data, binary = glb_data(path)
    parents = {child: i for i, node in enumerate(data['nodes']) for child in node.get('children', [])}
    memo = {}
    def world(i):
        if i not in memo:
            node = data['nodes'][i]
            if 'matrix' in node:
                matrix = Matrix([node['matrix'][j:j + 4] for j in range(0, 16, 4)]).transposed()
            else:
                q = node.get('rotation', [0, 0, 0, 1])
                matrix = Matrix.LocRotScale(Vector(node.get('translation', [0, 0, 0])),
                    Quaternion((q[3], q[0], q[1], q[2])), Vector(node.get('scale', [1, 1, 1])))
            memo[i] = world(parents[i]) @ matrix if i in parents else matrix
        return memo[i]
    records = []
    for skin in data.get('skins', []):
        accessor = data['accessors'][skin['inverseBindMatrices']]
        if accessor['componentType'] != 5126 or accessor['type'] != 'MAT4' or 'sparse' in accessor:
            raise RuntimeError('Unexpected inverse-bind accessor')
        view = data['bufferViews'][accessor['bufferView']]
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        stride = view.get('byteStride', 64)
        rows = {}
        for j, index in enumerate(skin['joints']):
            values = struct.unpack_from('<16f', binary, start + j * stride)
            matrix = Matrix([values[k:k + 4] for k in range(0, 16, 4)]).transposed()
            name = data['nodes'][index]['name']
            rows[name] = {'inverseBindRows': [list(row) for row in matrix],
                          'defaultWorldRows': [list(row) for row in world(index)]}
        records.append(rows)
    if not records:
        raise RuntimeError('FP must have a real weighted skin')
    return records


def body_row(obj, vertex):
    return {obj.vertex_groups[g.group].name: g.weight for g in vertex.groups}


def derive():
    global RIG, BODY, MESHES
    if not bpy.app.background or bpy.context.preferences.filepaths.use_scripts_auto_execute:
        raise RuntimeError('Owned background Blender with autoexec disabled required')
    if Path(bpy.data.filepath).resolve() != (BASE / 'editable.blend').resolve():
        raise RuntimeError('Load the exact full17c source blend')
    if OUT.exists():
        raise FileExistsError(OUT)
    if any(SHA(BASE / name) != value for name, value in EXPECTED.items()):
        raise RuntimeError('Protected full17c source pin changed')
    profile = json.loads((BASE / 'rig-profile.json').read_text())
    RIG = bpy.data.objects[profile['rootNode']]
    BODY = bpy.data.objects['Harry_Continuous_Body']
    source_bones = {b.name: [list(row) for row in b.matrix_local] for b in RIG.data.bones}
    if len(source_bones) != 56:
        raise RuntimeError('Expected the same56 source bones')
    source_neutral = profile['clothTopologyAndWeights']['attempt17ReviewPoseBasisRows']['stand']
    RIG.data.pose_position = 'POSE'
    for bone in RIG.pose.bones:
        bone.matrix_basis = Matrix(source_neutral[bone.name])
    bpy.context.view_layer.update()
    OUT.mkdir()
    (OUT / 'derive-source.py').write_text(Path(__file__).read_text(), encoding='utf-8')
    source_points = [v.co.copy() for v in BODY.data.vertices]
    source_weights = [body_row(BODY, v) for v in BODY.data.vertices]
    source_faces = [tuple(p.vertices) for p in BODY.data.polygons]
    source_uvs = {p.index: {BODY.data.loops[i].vertex_index: tuple(BODY.data.uv_layers.active.data[i].uv)
                          for i in p.loop_indices} for p in BODY.data.polygons}
    # No BODY below the collar is hidden to mask existing cloth problems. The
    # sole explicit camera cut is the head/upper-neck skin above this plane.
    cut_z = 1.345
    mesh = BODY.data
    source_index = mesh.attributes.new('fp_source_vertex_index', 'INT', 'POINT')
    for i, row in enumerate(source_index.data):
        row.value = i
    source_face_index = mesh.attributes.new('fp_source_face_index', 'INT', 'FACE')
    for i, row in enumerate(source_face_index.data):
        row.value = i
    bm = bmesh.new(); bm.from_mesh(mesh)
    removed = [v for v in bm.verts if v.co.z > cut_z]
    bmesh.ops.delete(bm, geom=removed, context='VERTS')
    bm.to_mesh(mesh); bm.free(); mesh.update()
    vertex_ids = [row.value for row in mesh.attributes['fp_source_vertex_index'].data]
    face_ids = [row.value for row in mesh.attributes['fp_source_face_index'].data]
    maximum_position_error = max((v.co - source_points[old]).length for v, old in zip(mesh.vertices, vertex_ids))
    if maximum_position_error > 1e-9:
        raise RuntimeError('FP derivation moved retained body/hand vertices')
    maximum_weight_error = 0
    for vertex, old in zip(mesh.vertices, vertex_ids):
        actual, expected = body_row(BODY, vertex), source_weights[old]
        if set(actual) != set(expected):
            raise RuntimeError('Retained body/hand vertex lost source influences')
        maximum_weight_error = max(maximum_weight_error, max((abs(actual[k] - expected[k]) for k in actual), default=0))
    if maximum_weight_error > 1e-8:
        raise RuntimeError('FP derivation altered source skin weights')
    maximum_uv_error = 0
    for face, old in zip(mesh.polygons, face_ids):
        actual_ids = [vertex_ids[mesh.loops[i].vertex_index] for i in face.loop_indices]
        old_ids = list(source_faces[old])
        if not any(actual_ids == old_ids[j:] + old_ids[:j] for j in range(len(old_ids))):
            raise RuntimeError('FP retained body face winding changed')
        for loop in face.loop_indices:
            old_vertex = vertex_ids[mesh.loops[loop].vertex_index]
            a, b = mesh.uv_layers.active.data[loop].uv, source_uvs[old][old_vertex]
            maximum_uv_error = max(maximum_uv_error, abs(a.x - b[0]), abs(a.y - b[1]))
    if maximum_uv_error > 1e-8:
        raise RuntimeError('FP derivation altered retained body/hand UV corners')
    retained_ids = set(vertex_ids); hand_counts = {}
    for side in ['L', 'R']:
        hands = [i for i, row in enumerate(source_weights) if sum(w for name, w in row.items()
            if name.endswith('.' + side) and any(token in name for token in ['_Hand.', '_Thumb.', '_Index.', '_Middle.', '_Ring.', '_Little.'])) > .2]
        if not set(hands).issubset(retained_ids):
            raise RuntimeError('FP head cut removed a hand vertex')
        hand_counts[side] = len(hands)
    expected_hands = profile['clothTopologyAndWeights']['preservedAttempt15']['preservedContactSampleCounts']
    if hand_counts != expected_hands:
        raise RuntimeError('FP does not retain the tested614/615 actual hand samples')
    head_owned = [obj for obj in list(RIG.children) if obj.type == 'MESH' and obj.get('rigidBone') == 'HARRY_Head']
    if not head_owned:
        raise RuntimeError('Source head ownership not found; do not guess mesh names')
    dropped_names = [obj.name for obj in head_owned]
    for obj in head_owned:
        bpy.data.objects.remove(obj, do_unlink=True)
    # Exclude the separate reference Nimbus from this FP character-only asset.
    for name in ['broom-wooden-shaft', 'broom-bindings', 'broom-bristle-tail', 'BROOM_MODEL']:
        obj = bpy.data.objects.get(name)
        if obj:
            bpy.data.objects.remove(obj, do_unlink=True)
    MESHES = [BODY] + [obj for obj in RIG.children if obj.type == 'MESH' and obj != BODY]
    if max((obj.matrix_world @ v.co).z for obj in MESHES for v in obj.data.vertices) >= profile['eyeHeight'] - .035:
        raise RuntimeError('Unexpected rest geometry remains near the eye; inspect before exporting')
    if any([list(row) for row in b.matrix_local] != source_bones[b.name] for b in RIG.data.bones):
        raise RuntimeError('FP derivation changed binding rest')
    blend = OUT / 'editable-first-person.blend'
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    # Preserve exact material names with no embedded image payload. Official
    # PLACEHOLDER preserves groups but does not create named material entries.
    # Named non-textured temporary materials make the runtime pairing explicit.
    originals = {material.name: material for obj in MESHES for material in obj.data.materials}
    dummy = {}
    for name, material in originals.items():
        material.name = 'FP_SOURCE_ONLY_' + name
        replacement = bpy.data.materials.new(name); replacement.use_nodes = True
        if replacement.name != name:
            raise RuntimeError('Cannot preserve the exact full material name: ' + name)
        dummy[material] = replacement
    for obj in MESHES:
        for i, material in enumerate(obj.data.materials):
            obj.data.materials[i] = dummy[material]
    # Known source helpers only. No builder top-level/rig/shaping is executed.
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
    glb = OUT / 'harry-first-person-candidate.glb'
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
        export_yup=True, export_animations=False, export_skins=True, export_all_influences=False,
        export_def_bones=False, export_apply=True, export_materials='EXPORT', export_extras=True,
        export_current_frame=True, export_rest_position_armature=False, export_texcoords=True,
        export_normals=True, export_vertex_color='NAME', export_vertex_color_name='SkinTint',
        export_all_vertex_colors=False, export_attributes=False, export_unused_images=False)
    data, _ = glb_data(glb)
    if data.get('images') or data.get('textures'):
        raise RuntimeError('FP GLB unexpectedly duplicates full texture payload')
    material_names = [m.get('name') for m in data.get('materials', [])]
    if set(material_names) != set(originals) or not set(material_names).issubset(profile['materials']):
        raise RuntimeError('FP material names cannot be matched exactly to full17c')
    attrs = [p['attributes'] for mesh in data['meshes'] for p in mesh['primitives']]
    if any(not {'POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'}.issubset(a) for a in attrs):
        raise RuntimeError('FP skin is missing a source rendering/skinning attribute')
    skin_index = material_names.index('Harry_Skin')
    if not all('COLOR_0' in p['attributes'] for mesh in data['meshes'] for p in mesh['primitives'] if p.get('material') == skin_index):
        raise RuntimeError('FP skin lost actual SkinTint COLOR_0')
    full_skins = joints_and_ibms(BASE / 'harry-player-candidate.glb')
    fp_skins = joints_and_ibms(glb)
    source = full_skins[0]; maximum_ibm = maximum_node = 0
    for skin in [*full_skins, *fp_skins]:
        if set(skin) != set(source) or len(skin) != 56:
            raise RuntimeError('FP/full56 bone set mismatch')
        for name in source:
            maximum_ibm = max(maximum_ibm, max(abs(skin[name]['inverseBindRows'][i][j] - source[name]['inverseBindRows'][i][j]) for i in range(4) for j in range(4)))
            maximum_node = max(maximum_node, max(abs(skin[name]['defaultWorldRows'][i][j] - source[name]['defaultWorldRows'][i][j]) for i in range(4) for j in range(4)))
    if maximum_ibm > 2e-6 or maximum_node > 1e-5:
        raise RuntimeError('FP/full binding or authored neutral mismatch: ' + str((maximum_ibm, maximum_node)))
    if any(SHA(BASE / name) != value for name, value in EXPECTED.items()):
        raise RuntimeError('Protected full17c source changed')
    report = {'schema': 'matched17c-first-person-derived-asset-1', 'sourcePins': EXPECTED,
        'sourceFullModel': str(BASE.relative_to(ROOT)), 'deriveSourceSha256': SHA(__file__),
        'licenseAttribution': profile['licenseAttribution'],
        'glbSha256': SHA(glb), 'blendSha256': SHA(blend), 'rootNode': RIG.name,
        'sourceRigProfile': str((BASE / 'rig-profile.json').relative_to(ROOT)),
        'bodyCutPlaneRestZ': cut_z, 'removedHeadOwnedMeshes': dropped_names,
        'retainedBodyVertices': len(vertex_ids), 'removedBodyVertices': len(source_points) - len(vertex_ids),
        'retainedBodySourceVertexIndices': vertex_ids, 'handContactSampleCounts': hand_counts,
        'retainedBodyPositionMaximumErrorMeters': maximum_position_error,
        'retainedBodyWeightMaximumError': maximum_weight_error, 'retainedBodyCornerUVMaximumError': maximum_uv_error,
        'actualExported': gltf_profile(glb), 'pairedSkinCount': len(fp_skins),
        'maximumInverseBindDifferenceFromFull': maximum_ibm, 'maximumDefaultNodeWorldDifferenceFromFull': maximum_node,
        'embeddedImages': 0, 'embeddedTextures': 0, 'borrowFullMaterialsByExactName': material_names,
        'materialOwnership': 'Borrow actual full17c materials after loading, before making FP visible; FP must not dispose borrowed materials/textures.',
        'disposeGeneratedPlaceholderMaterialsAfterRemap': True,
        'same56BindingRestAndAuthoredNeutral': True, 'doNotApplyFootNeutralTwice': True,
        'newAnimationClipsOrActionClock': False, 'fullSourceUnchanged': True,
        'headCameraOcclusionAndNativePoseValidationPending': True,
        'runtimeIntegrated': False, 'userApproved': False, 'filmQualityAccepted': False}
    with (OUT / 'first-person-profile.json').open('x', encoding='utf-8') as handle:
        json.dump(report, handle, indent=2); handle.write('\n')
    print(json.dumps({'completed': True, 'candidate': str(glb.relative_to(ROOT)), 'glbSha256': SHA(glb),
        'embeddedImages': 0, 'bones': 56, 'nativeValidationPending': True}), flush=True)


if __name__ == '__main__':
    try:
        derive()
    except Exception:
        if OUT.exists():
            path = OUT / 'failure.txt'
            if not path.exists():
                path.write_text(traceback.format_exc(), encoding='utf-8')
            failure_scene = OUT / 'failure-first-person.blend'
            if not failure_scene.exists():
                bpy.ops.wm.save_as_mainfile(filepath=str(failure_scene))
        raise
