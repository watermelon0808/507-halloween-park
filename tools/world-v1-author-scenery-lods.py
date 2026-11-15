"""Author independent Blender L1/L2 templates; never overwrite current L0.

Run only in the parent's assigned single-Blender execution window, e.g.:
blender --background --threads 4 --python THIS_FILE -- --apply [--render-pilots]
Without --apply this prints the plan and writes nothing. No child processes.
"""
from pathlib import Path
import argparse, copy, datetime, hashlib, json, math, struct, sys

ROOT = Path(__file__).resolve().parents[1]
SPEC_PATH = ROOT / 'assets/production/world-v1/lod-candidates/batch-01/spec.json'
P = argparse.ArgumentParser()
P.add_argument('--spec', type=Path, default=SPEC_PATH)
P.add_argument('--apply', action='store_true')
P.add_argument('--render-pilots', action='store_true')
ARGS = P.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
SPEC_PATH = ARGS.spec.resolve()
SPEC = json.loads(SPEC_PATH.read_text(encoding='utf-8'))
if not ARGS.apply:
    print(json.dumps({'revision': SPEC['revision'], 'templates': sum(len(f['templates']) for f in SPEC['families']), 'applied': False}))
    raise SystemExit(0)

import bpy, bmesh
from mathutils import Matrix, Vector
if not bpy.app.background:
    raise RuntimeError('Use a dedicated background Blender; do not clear the user workspace.')

def sha(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def inside(relative, prefix):
    path = (ROOT / relative).resolve()
    if not path.is_relative_to((ROOT / prefix).resolve()):
        raise ValueError('Output outside candidate directory: ' + relative)
    return path

def read_glb(path):
    data = Path(path).read_bytes()
    if struct.unpack_from('<I', data)[0] != 0x46546c67:
        raise ValueError('Invalid GLB')
    length = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + length])

def triangles(mesh):
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)

def bounds(mesh):
    if not mesh.vertices:
        raise ValueError('Empty candidate geometry')
    return [min(v.co[i] for v in mesh.vertices) for i in range(3)] + [max(v.co[i] for v in mesh.vertices) for i in range(3)]

def geometry_uv_signature(mesh, material_slot=None):
    """Exact native polygon-corner content, independent of polygon/vertex order.

    Cyclic face starts may differ after join; winding and UV layer order must
    not. Normalize signed zero only, without rounding real coordinate changes.
    This checks Blender geometry before export, not final rendered coverage.
    """
    layers = list(mesh.uv_layers)
    if not layers:
        raise ValueError('Protected geometry has no UV layers')
    faces, corner_count = [], 0
    for polygon in mesh.polygons:
        if material_slot is not None and polygon.material_index != material_slot:
            continue
        corners = []
        for loop_index in polygon.loop_indices:
            loop = mesh.loops[loop_index]
            values = list(mesh.vertices[loop.vertex_index].co)
            for layer in layers:
                values.extend(layer.data[loop_index].uv)
            if not all(math.isfinite(value) for value in values):
                raise ValueError('Nonfinite protected position or corner UV')
            values = [0.0 if value == 0 else value for value in values]
            corners.append(struct.pack('<' + 'f' * len(values), *values))
        canonical = min(b''.join(corners[i:] + corners[:i]) for i in range(len(corners)))
        faces.append(struct.pack('<I', len(corners)) + canonical)
        corner_count += len(corners)
    if not faces:
        raise ValueError('Protected material has no polygon corners')
    layer_names = [layer.name for layer in layers]
    digest = hashlib.sha256(json.dumps(layer_names, ensure_ascii=False).encode('utf-8') + b'\0')
    for face in sorted(faces):
        digest.update(face)
    return {'sha256': digest.hexdigest(), 'polygons': len(faces),
            'corners': corner_count, 'uvLayers': layer_names}

protected_materials = set(SPEC.get('protectedMaterialNames', []))
planar_materials = set(SPEC.get('planarMaterialNames', []))
if protected_materials & planar_materials:
    raise ValueError('Protected material cannot also be simplified')

output = inside(SPEC['outputRoot'], 'assets/production/world-v1/lod-candidates')
runtime = inside(SPEC['runtimeOutputRoot'], 'assets/world-v1/lod-candidates')
if output.exists() or runtime.exists():
    raise FileExistsError('Candidate already exists; choose a new revision, never overwrite it.')
protected = {}
for family in SPEC['families']:
    for relative, expected in [(family['source'], family['sourceSha256']), (family['l0Asset']['file'], family['l0Asset']['sha256'])]:
        value = sha(ROOT / relative)
        if value != expected:
            raise ValueError('Source changed: ' + relative)
        protected[relative] = value
output.mkdir(parents=True)
runtime.mkdir(parents=True)
reports, asset_rows = [], []

def runtime_materials(gltf_path, exported, family):
    """Keep exactly the current runtime's PBR JSON and original encoded images.

    Blender's geometry export is retained. Its re-encoded texture files are
    replaced by original content-addressed URLs, preventing duplicate VRAM.
    """
    source = read_glb(ROOT / family['l0Asset']['file'])
    names = {m['name']: (i, m) for i, m in enumerate(source.get('materials', []))}
    material_rows, texture_rows, image_rows, sampler_rows = [], [], [], []
    textures, images, samplers = {}, {}, {}
    frozen = (ROOT / SPEC['frozenBaseRoot']).resolve()
    def texture(index):
        if index in textures:
            return textures[index]
        original = copy.deepcopy(source['textures'][index])
        if original.get('extensions'):
            raise ValueError('Unsupported source texture extension; retain original and review.')
        image_index = original['source']
        if image_index not in images:
            image = copy.deepcopy(source['images'][image_index])
            if 'uri' not in image or 'bufferView' in image:
                raise ValueError('Expected existing content-addressed external image')
            uri = image['uri']
            path = frozen / uri.lstrip('/') if uri.startswith('/') else (ROOT / family['l0Asset']['file']).parent / uri
            path = path.resolve()
            if not path.is_relative_to(frozen):
                raise ValueError('Image outside frozen source')
            if sha(path) != path.stem:
                raise ValueError('Image content identity mismatch')
            image['uri'] = '/' + path.relative_to(frozen).as_posix()
            images[image_index] = len(image_rows)
            image_rows.append(image)
        original['source'] = images[image_index]
        if 'sampler' in original:
            index_sampler = original['sampler']
            if index_sampler not in samplers:
                samplers[index_sampler] = len(sampler_rows)
                sampler_rows.append(copy.deepcopy(source['samplers'][index_sampler]))
            original['sampler'] = samplers[index_sampler]
        result = len(texture_rows)
        textures[index] = result
        texture_rows.append(original)
        return result
    def rewrite(value):
        if isinstance(value, dict):
            for key, item in value.items():
                if key.endswith('Texture') and isinstance(item, dict) and 'index' in item:
                    item['index'] = texture(item['index'])
                rewrite(item)
        elif isinstance(value, list):
            for item in value:
                rewrite(item)
    for material in exported.get('materials', []):
        key = material.get('extras', {}).get('lodSourceMaterial')
        if key not in names:
            raise ValueError('Unresolved original runtime material: ' + str(key))
        original = copy.deepcopy(names[key][1])
        rewrite(original)
        original.setdefault('extras', {})['lodSourceMaterial'] = key
        material_rows.append(original)
    exported['materials'] = material_rows
    for key, value in [('textures', texture_rows), ('images', image_rows), ('samplers', sampler_rows)]:
        if value:
            exported[key] = value
        else:
            exported.pop(key, None)
    extensions = set()
    def used_extensions(value):
        if isinstance(value, dict):
            extensions.update(value.get('extensions', {}))
            for item in value.values():
                used_extensions(item)
        elif isinstance(value, list):
            for item in value:
                used_extensions(item)
    used_extensions(exported)
    exported['extensionsUsed'] = sorted(extensions)
    required = set(exported.get('extensionsRequired', [])) | set(source.get('extensionsRequired', []))
    if required & extensions:
        exported['extensionsRequired'] = sorted(required & extensions)
    else:
        exported.pop('extensionsRequired', None)
    return {'materials': len(material_rows), 'originalExternalImages': len(image_rows), 'originalSamplerStates': len(sampler_rows)}

def pack_glb(gltf_path, family, destination):
    exported = json.loads(gltf_path.read_text(encoding='utf-8'))
    if len(exported.get('buffers', [])) != 1:
        raise ValueError('Expected one geometry buffer')
    binary = (gltf_path.parent / exported['buffers'][0]['uri']).read_bytes()
    texture_report = runtime_materials(gltf_path, exported, family)
    source = read_glb(ROOT / family['l0Asset']['file'])
    expected = {t['id']: t for t in family['templates']}
    verified = []
    for node in exported.get('nodes', []):
        extras = node.get('extras', {})
        template_id, level = extras.get('lodTemplate'), extras.get('lodLevel')
        if template_id is None:
            continue
        if template_id not in expected or level not in [1, 2] or 'mesh' not in node:
            raise ValueError('Unknown exported LOD node')
        if node.get('translation', [0, 0, 0]) != [0, 0, 0] or node.get('rotation', [0, 0, 0, 1]) != [0, 0, 0, 1] or node.get('scale', [1, 1, 1]) != [1, 1, 1] or 'matrix' in node:
            raise ValueError('LOD must export in the current geometry-local game basis')
        template = expected[template_id]
        original_bounds, original_attributes = {}, {}
        for original_node in source['nodes']:
            if 'mesh' not in original_node:
                continue
            original_mesh = source['meshes'][original_node['mesh']]
            match = template['match']
            matches = original_node.get('extras', {}).get('template') == match['template'] if 'template' in match else match['meshNameIncludes'] in original_mesh.get('name', '')
            if not matches:
                continue
            for primitive in original_mesh['primitives']:
                name = source['materials'][primitive['material']]['name']
                original_attributes.setdefault(name, set()).update(primitive['attributes'])
                accessor = source['accessors'][primitive['attributes']['POSITION']]
                a = accessor['min'] + accessor['max']
                if name in original_bounds:
                    a = [min(a[i], original_bounds[name][i]) for i in range(3)] + [max(a[i], original_bounds[name][i]) for i in range(3, 6)]
                original_bounds[name] = a
        names, budget, material_triangles = set(), 0, {}
        for primitive in exported['meshes'][node['mesh']]['primitives']:
            if 'NORMAL' not in primitive['attributes'] or 'TEXCOORD_0' not in primitive['attributes']:
                raise ValueError('Export lost normal/UV interpretation')
            name = exported['materials'][primitive['material']]['name']
            names.add(name)
            if name not in original_bounds:
                raise ValueError('LOD changed source material identity')
            if not original_attributes[name].issubset(primitive['attributes']):
                raise ValueError('Export lost original secondary UV/color/tangent vertex channels')
            a = exported['accessors'][primitive['attributes']['POSITION']]
            bound = original_bounds[name]
            tolerance = max(1, math.sqrt(sum((bound[i + 3] - bound[i]) ** 2 for i in range(3)))) * 1e-5
            if any(a['min'][i] < bound[i] - tolerance or a['max'][i] > bound[i + 3] + tolerance for i in range(3)):
                raise ValueError('Exported material primitive exceeds current L0 bounds')
            primitive_triangles = exported['accessors'][primitive['indices']]['count'] // 3 if 'indices' in primitive else a['count'] // 3
            budget += primitive_triangles
            material_triangles[name] = material_triangles.get(name, 0) + primitive_triangles
        if names != set(template['sourcePrimitiveMaterialNames']):
            raise ValueError('Export lost or added a material component')
        verified.append({'template': template_id, 'level': level, 'node': node['name'], 'triangles': budget, 'materialNames': sorted(names), 'materialTriangles': material_triangles})
    if {(r['template'], r['level']) for r in verified} != {(t['id'], level) for t in family['templates'] for level in [1, 2]}:
        raise ValueError('Incomplete exported LOD template set')
    texture_report['geometryMaterialBoundsAndUvVerified'] = verified
    exported['buffers'][0].pop('uri', None)
    encoded = json.dumps(exported, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    encoded += b' ' * (-len(encoded) % 4)
    binary += b'\0' * (-len(binary) % 4)
    data = struct.pack('<III', 0x46546c67, 2, 12 + 8 + len(encoded) + 8 + len(binary)) + struct.pack('<II', len(encoded), 0x4e4f534a) + encoded + struct.pack('<II', len(binary), 0x004e4942) + binary
    destination.write_bytes(data)
    return texture_report

for family in SPEC['families']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 4
    family_dir = output / family['id']
    family_dir.mkdir()
    stage = family_dir / 'export-stage'
    stage.mkdir()
    source_file = ROOT / family['source']
    wanted = [t['sourceObject'] for t in family['templates']]
    with bpy.data.libraries.load(str(source_file), link=True) as (available, loaded):
        if any(name not in available.objects for name in wanted):
            raise ValueError('Missing exact Blender source object')
        # Blender replaces the requested names with linked data-blocks in place.
        loaded.objects = list(wanted)
    objects = dict(zip(wanted, loaded.objects))
    materials, local_images, authored, records, pilots = {}, {}, [], [], {}
    for row, template in enumerate(family['templates']):
        original = objects[template['sourceObject']]
        if original.type != 'MESH' or not original.data.uv_layers:
            raise ValueError('Source must retain real UV-mapped Blender mesh')
        reference = bpy.data.objects.new('REFERENCE_L0_' + template['id'], original.data.copy())
        scene.collection.objects.link(reference)
        reference.location = (0, row * 4, 0)
        reference['sourceObject'] = original.name
        reference['lodOriginalRuntimeSha256'] = family['l0Asset']['sha256']
        original_budget = triangles(original.data)
        original_bounds = bounds(original.data)
        slot_counts = {i: sum(max(0, len(p.vertices) - 2) for p in original.data.polygons if p.material_index == i) for i in range(len(original.data.materials))}
        for level, budget in enumerate(template['levels'], 1):
            pieces = []
            material_records = []
            for slot, count in slot_counts.items():
                if not count:
                    continue
                source_material = original.data.materials[slot]
                if source_material is None:
                    raise ValueError('Unassigned source material')
                key = source_material.name
                if key not in materials:
                    material = source_material.copy()
                    material.name = 'LOD_' + family['id'] + '_' + key
                    material['lodSourceMaterial'] = key
                    for node in material.node_tree.nodes if material.use_nodes else []:
                        if node.type == 'TEX_IMAGE' and node.image:
                            image_key = node.image.as_pointer()
                            if image_key not in local_images:
                                image = node.image.copy()
                                image.pack()
                                local_images[image_key] = image
                            node.image = local_images[image_key]
                    materials[key] = material
                mesh = original.data.copy()
                bm = bmesh.new()
                bm.from_mesh(mesh)
                bmesh.ops.delete(bm, geom=[p for p in bm.faces if p.material_index != slot], context='FACES')
                bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
                bm.to_mesh(mesh)
                bm.free()
                mesh.materials.clear()
                mesh.materials.append(materials[key])
                for polygon in mesh.polygons:
                    polygon.material_index = 0
                material_bounds = bounds(mesh)
                protected_slot = key in protected_materials
                protected_before = geometry_uv_signature(mesh) if protected_slot else None
                obj = bpy.data.objects.new('LOD_PART', mesh)
                scene.collection.objects.link(obj)
                bpy.ops.object.select_all(action='DESELECT')
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                target = max(SPEC['minimumMaterialTriangles'], round(budget * count / original_budget))
                method = 'protected-original-positions-and-corner-uv' if protected_slot else 'unchanged'
                if count > target and not protected_slot:
                    modifier = obj.modifiers.new('Authored distance LOD; UV/material preserved', 'DECIMATE')
                    if key in planar_materials or key in {'FESTIVAL_real_unlit_cavity', 'FESTIVAL_pumpkin_wick_glow'}:
                        # Keep cut-outs and luminous openings on their original surface.
                        method = 'planar-dissolve-basket-body' if key in planar_materials else 'planar-dissolve-protected-opening'
                        modifier.decimate_type = 'DISSOLVE'
                        modifier.angle_limit = math.radians(7.5 if level == 1 else 16)
                        modifier.delimit = {'UV', 'MATERIAL', 'SEAM'}
                        modifier.use_dissolve_boundaries = False
                    else:
                        method = 'collapse-with-bounded-envelope-correction'
                        modifier.decimate_type = 'COLLAPSE'
                        modifier.ratio = min(1.0, target / count)
                        modifier.use_collapse_triangulate = True
                    bpy.ops.object.modifier_apply(modifier=modifier.name)
                corrected, maximum_correction = 0, 0.0
                diagonal = math.sqrt(sum((original_bounds[i + 3] - original_bounds[i]) ** 2 for i in range(3)))
                # This bounds only the envelope correction, not the simplifier's
                # total image error. Whole-asset visual comparison remains required.
                correction_limit = diagonal * .5 / (32 if level == 1 else 8)
                for vertex in obj.data.vertices:
                    constrained = Vector(tuple(min(material_bounds[i + 3], max(material_bounds[i], vertex.co[i])) for i in range(3)))
                    correction = (constrained - vertex.co).length
                    if correction > correction_limit + 1e-7:
                        raise ValueError('Excessive LOD bounds correction: ' + template['id'] + '/' + key + '/L' + str(level))
                    if correction > 1e-9:
                        vertex.co = constrained
                        corrected += 1
                        maximum_correction = max(maximum_correction, correction)
                obj.data.update()
                protected_after = geometry_uv_signature(obj.data) if protected_slot else None
                if protected_slot and protected_after != protected_before:
                    raise ValueError('Protected geometry/UV changed after reduction: ' + template['id'] + '/' + key + '/L' + str(level))
                material_triangles = triangles(obj.data)
                material_records.append({'material': key, 'method': method, 'originalTriangles': count,
                                         'requestedTriangles': target, 'triangles': material_triangles,
                                         'overRequestedBudget': material_triangles > target,
                                         'actualReductionRatio': 1 - material_triangles / count,
                                         'protected': protected_slot,
                                         'protectedSignatureBefore': protected_before,
                                         'protectedSignatureAfterReduction': protected_after,
                                         'correctedVertices': corrected,
                                         'maximumCorrectionMeters': maximum_correction,
                                         'correctionLimitMeters': correction_limit})
                if not obj.data.polygons or len(obj.data.uv_layers) < len(original.data.uv_layers):
                    raise ValueError('LOD lost source material island or UV channel')
                pieces.append(obj)
            bpy.ops.object.select_all(action='DESELECT')
            for piece in pieces:
                piece.select_set(True)
            bpy.context.view_layer.objects.active = pieces[0]
            bpy.ops.object.join()
            obj = bpy.context.object
            for material_record in material_records:
                if not material_record['protected']:
                    continue
                key = material_record['material']
                slots = [i for i, material in enumerate(obj.data.materials)
                         if material and material.get('lodSourceMaterial') == key]
                if len(slots) != 1:
                    raise ValueError('Protected material identity lost during join: ' + key)
                joined_signature = geometry_uv_signature(obj.data, slots[0])
                if joined_signature != material_record['protectedSignatureBefore']:
                    raise ValueError('Protected geometry/UV changed after join: ' + template['id'] + '/' + key + '/L' + str(level))
                material_record['protectedSignatureAfterJoin'] = joined_signature
            obj.name = 'LOD_' + family['id'] + '_' + template['id'] + '_L' + str(level)
            obj.data.name = obj.name
            obj['lodTemplate'] = template['id']
            obj['lodLevel'] = level
            obj['lodSourceAsset'] = family['id']
            obj['lodSourceRuntimeSha256'] = family['l0Asset']['sha256']
            obj['authoring'] = 'Blender authored distance derivative; visual review pending'
            obj.location = (4 * level, row * 4, 0)
            result_bounds = bounds(obj.data)
            tolerance = max(1, max(abs(v) for v in original_bounds)) * 1e-4
            if any(result_bounds[i] < original_bounds[i] - tolerance or result_bounds[i + 3] > original_bounds[i + 3] + tolerance for i in range(3)):
                raise ValueError('LOD expanded beyond original culling envelope')
            after = triangles(obj.data)
            if after > original_budget:
                raise ValueError('LOD increased triangle budget')
            authored.append(obj)
            records.append({'template': template['id'], 'sourceObject': original.name, 'node': obj.name, 'level': level, 'originalTriangles': original_budget, 'requestedTriangles': budget, 'triangles': after, 'overRequestedBudget': after > budget, 'actualReductionRatio': 1 - after / original_budget, 'sourceBoundsNative': original_bounds, 'boundsNative': result_bounds, 'materialNames': [m['lodSourceMaterial'] for m in obj.data.materials], 'materialReduction': material_records})
            if template['id'] in SPEC['pilotRenderTemplates']:
                pilots[(template['id'], level)] = obj
        if template['id'] in SPEC['pilotRenderTemplates']:
            pilots[(template['id'], 0)] = reference
    source = family_dir / 'editable.blend'
    bpy.ops.wm.save_as_mainfile(filepath=str(source))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in authored:
        obj.matrix_world = Matrix.Identity(4)
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(stage / 'templates.gltf'), export_format='GLTF_SEPARATE', use_selection=True, export_yup=True, export_extras=True, export_cameras=False, export_lights=False, export_animations=False, export_vertex_color='MATERIAL', export_all_vertex_colors=True)
    target = runtime / (family['id'] + '-lods.glb')
    textures = pack_glb(stage / 'templates.gltf', family, target)
    for exported_record in textures['geometryMaterialBoundsAndUvVerified']:
        record = next(r for r in records if r['template'] == exported_record['template'] and r['level'] == exported_record['level'])
        record['exportedTriangles'] = exported_record['triangles']
        record['exportedOverRequestedBudget'] = record['exportedTriangles'] > record['requestedTriangles']
        record['exportedActualReductionRatio'] = 1 - record['exportedTriangles'] / record['originalTriangles']
        for material_record in record['materialReduction']:
            material_record['exportedTriangles'] = exported_record['materialTriangles'][material_record['material']]
            material_record['exportedOverRequestedBudget'] = material_record['exportedTriangles'] > material_record['requestedTriangles']
            material_record['exportedActualReductionRatio'] = 1 - material_record['exportedTriangles'] / material_record['originalTriangles']
    row = {'family': family['id'], 'source': source.relative_to(ROOT).as_posix(), 'sourceSha256': sha(source), 'runtime': target.relative_to(ROOT).as_posix(), 'runtimeSha256': sha(target), 'runtimeBytes': target.stat().st_size, 'templates': records, 'textures': textures, 'renders': [], 'visualReviewed': False, 'nativeVerified': False}
    if ARGS.render_pilots:
        scene.render.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.samples = 16
        scene.cycles.use_denoising = True
        scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1280, 720, 100
        if scene.world is None:
            scene.world = bpy.data.worlds.new('LOD isolated review environment')
        scene.world.use_nodes = True
        bpy.ops.object.camera_add()
        camera = bpy.context.object
        camera.data.sensor_fit = 'VERTICAL'
        camera.data.sensor_height = 24
        camera.data.lens = 24 / (2 * math.tan(math.radians(62) / 2))
        scene.camera = camera
        bpy.ops.object.light_add(type='AREA')
        key_light = bpy.context.object
        key_light.location = (3, -4, 6)
        key_light.data.shape = 'DISK'
        key_light.data.size = 4
        key_light.rotation_euler = (Vector((0, 0, .5)) - key_light.location).to_track_quat('-Z', 'Y').to_euler()
        render_dir = family_dir / 'renders'
        render_dir.mkdir()
        for (template_id, level), obj in pilots.items():
            for candidate in scene.objects:
                if candidate.type == 'MESH':
                    candidate.hide_render = candidate is not obj
            obj.location = (0, 0, 0)
            center = (Vector(bounds(obj.data)[:3]) + Vector(bounds(obj.data)[3:])) * .5
            for mode in ['day', 'night']:
                background = scene.world.node_tree.nodes.get('Background')
                background.inputs['Color'].default_value = (.28, .33, .40, 1) if mode == 'day' else (.025, .035, .065, 1)
                background.inputs['Strength'].default_value = .7 if mode == 'day' else .18
                key_light.data.energy = 500 if mode == 'day' else 120
                for distance in [3, 30, 90]:
                    camera.location = center + Vector((0, -distance, .1 * distance))
                    camera.rotation_euler = (center - camera.location).to_track_quat('-Z', 'Y').to_euler()
                    destination = render_dir / (template_id + '-L' + str(level) + '-' + mode + '-' + str(distance) + 'm.png')
                    scene.render.filepath = str(destination)
                    bpy.ops.render.render(write_still=True)
                    row['renders'].append({'path': destination.relative_to(ROOT).as_posix(), 'sha256': sha(destination), 'template': template_id, 'level': level, 'mode': mode, 'distance': distance, 'scope': 'Actual isolated Blender geometry preview; not in-game rendering or performance verification.'})
    reports.append(row)
    asset_rows.append({'id': 'lod-' + family['id'] + '-batch-01', 'url': '/' + target.relative_to(ROOT).as_posix(), 'bytes': target.stat().st_size, 'sha256': sha(target), 'kind': 'lod-template', 'authoringState': 'exported-visual-and-native-review-pending'})

for relative, value in protected.items():
    if sha(ROOT / relative) != value:
        raise ValueError('Protected L0/source changed: ' + relative)
report = {'schemaVersion': 1, 'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'revision': SPEC['revision'], 'authoringScriptSha256': sha(Path(__file__)), 'specPath': SPEC_PATH.relative_to(ROOT).as_posix(), 'specSha256': sha(SPEC_PATH), 'blenderVersion': bpy.app.version_string, 'blenderExecuted': True, 'originalL0SourcesUnchanged': True, 'protected': protected, 'protectedMaterialNames': sorted(protected_materials), 'planarMaterialNames': sorted(planar_materials), 'protectedSignatureScope': 'Exact native Blender polygon positions and all corner UV layers, checked after reduction and join; not an exported-render quality seal.', 'retainedL0Families': SPEC.get('retainedL0Families', []), 'families': reports, 'visualReviewed': False, 'nativePerformanceVerified': False, 'userVisualApproval': False}
(output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
patch = {'schemaVersion': 1, 'state': 'exported-review-pending-not-applied', 'assets': asset_rows, 'appendTemplateAssetIds': [a['id'] for a in asset_rows], 'instancedLod': {'revision': SPEC['revision'], 'thresholds': SPEC['thresholds'], 'hysteresis': SPEC['hysteresis'], 'families': [{'sourceAssetId': f['id'], 'sourceSha256': f['l0Asset']['sha256'], 'lodAssetId': 'lod-' + f['id'] + '-batch-01', 'templates': [{'id': t['id'], 'match': t['match'], 'sourcePrimitiveMaterialNames': t['sourcePrimitiveMaterialNames'], 'runtimeTemplateNodes': t['runtimeTemplateNodes']} for t in f['templates']]} for f in SPEC['families']]}, 'enabledByDefault': False, 'requiresVisualAndNativeVerification': True}
(output / 'pending-world-patch.json').write_text(json.dumps(patch, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'authored': True, 'revision': SPEC['revision'], 'assets': asset_rows, 'worldModified': False, 'visualReviewed': False}))
