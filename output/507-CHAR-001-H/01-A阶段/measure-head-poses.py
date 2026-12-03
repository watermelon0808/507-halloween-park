"""Read-only Blender audit of Stage A head, hair, collar and gaze fit.

blender -b --factory-startup --python-exit-code 1 -P measure-head-poses.py -- PREFIX male.blend female.blend [male.glb female.glb]
"""

import hashlib
import json
import math
import re
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree


HERE = Path(__file__).resolve().parent
FRONT = Vector((0, -1, 0))
UP = Vector((0, 0, 1))
RIGHT = Vector((1, 0, 0))


def mesh_kind(obj):
    name = obj.name.casefold()
    if any(term in name for term in ('eyebrow', 'eye_brow', 'lash')):
        return 'brows and lashes'
    if re.search(r'(?<![a-z])(?:eye(?:balls?|s)?|cornea|iris)(?![a-z])', name):
        return 'eyes'
    if any(term in name for term in ('hair', 'scalp')):
        return 'hair'
    if any(term in name for term in ('clothes', 'shirt', 'collar')):
        return 'clothing'
    if name.startswith(('male body', 'female body')) or name in {'body','skin'}:
        return 'body'
    return 'other'


def record_weights(obj):
    names = [group.name for group in obj.vertex_groups]
    arm = next((modifier.object for modifier in obj.modifiers
                if modifier.type == 'ARMATURE' and modifier.object is not None), None)
    deform_names = {bone.name for bone in arm.data.bones if bone.use_deform} if arm else set()
    totals, head_points, max_weights, no_weights = {}, 0, 0, 0
    for vertex in obj.data.vertices:
        weights = {names[group.group]: group.weight for group in vertex.groups
                   if names[group.group] in deform_names and group.weight > 1e-5}
        if not weights:
            no_weights += 1
        normalized = sum(weights.values())
        for name, weight in weights.items():
            totals[name] = totals.get(name, 0) + weight / normalized
        head_points += weights.get('head', 0) > .99
        max_weights = max(len(weights), max_weights)
    return {'vertices': len(obj.data.vertices), 'maxActualWeights': max_weights,
            'noWeights': no_weights, 'rigidToHeadVertices': head_points,
            'weightedBones': dict(sorted((name, round(value, 3)) for name, value in totals.items())),
            'shapeKeys': [key.name for key in obj.data.shape_keys.key_blocks] if obj.data.shape_keys else [],
            'materialSlots': [slot.material.name if slot.material else None for slot in obj.material_slots]}


def material_inputs(obj):
    rows = {}
    for slot in obj.material_slots:
        material = slot.material
        if material is None or material.node_tree is None:
            continue
        nodes = material.node_tree.nodes
        shader = next((node for node in nodes if node.type == 'BSDF_PRINCIPLED'),None)
        supports = {}
        for name in ('Base Color','Roughness','IOR','Alpha','Coat Weight','Transmission Weight'):
            socket = shader.inputs.get(name) if shader else None
            if socket is None:
                continue
            v = socket.default_value
            supports[name] = {'default': v if isinstance(v,(int,float)) else list(v),
                              'connected': [link.from_node.type for link in socket.links]}
        rows[material.name] = {'principled':supports,'images':[
            {'name':node.image.name,'pixels':list(node.image.size),'colourSpace':node.image.colorspace_settings.name}
            for node in nodes if node.type=='TEX_IMAGE' and node.image]}
    return rows


def surface(obj):
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    matrix = evaluated.matrix_world
    points = [matrix @ vertex.co for vertex in mesh.vertices]
    triangles = [tuple(poly.vertices) for poly in mesh.polygons]
    evaluated.to_mesh_clear()
    return points, BVHTree.FromPolygons(points, triangles, epsilon=1e-6)


def forward_hit(tree, x, z):
    point, _, _, _ = tree.ray_cast(Vector((x, -.65, z)), -FRONT)
    return point.y if point is not None else None


def nearest_depth(tree, point):
    hit, normal, _, distance = tree.find_nearest(point)
    return (float(distance), float((point-hit).dot(normal))) if hit is not None else None


def stats(samples, scale=1):
    if not samples:
        return None
    rows = sorted(samples)
    return {key: round(rows[round((len(rows)-1)*q)]*scale, 3)
            for key,q in [('minimum',0), ('median',.5), ('p95',.95), ('maximum',1)]}


def rotate_bone(rig, name, axis, degrees):
    bone = rig.pose.bones[name]
    orientation = (rig.matrix_world @ bone.matrix).to_quaternion()
    local_axis = orientation.inverted() @ axis
    bone.rotation_mode = 'QUATERNION'
    bone.rotation_quaternion = Quaternion(local_axis, math.radians(degrees))
    bpy.context.view_layer.update()


def reset(rig):
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()


def eye_regions(records, rig, names):
    points = [point for _, (positions, _) in records for point in positions]
    sides = {}
    for sign,label in ((-1, 'x-negative'), (1, 'x-positive')):
        side = [point for point in points if point.x*sign>0]
        if not side:
            continue
        x = (min(point.x for point in side)+max(point.x for point in side))*.5
        z = (min(point.z for point in side)+max(point.z for point in side))*.5
        head = next((rig.matrix_world @ rig.pose.bones[name].head for name in names
                     if (rig.matrix_world @ rig.pose.bones[name].head).x*sign>0),None)
        sides[label] = {'x': x, 'z': z, 'rx': (max(p.x for p in side)-min(p.x for p in side))*.5,
                        'rz': (max(p.z for p in side)-min(p.z for p in side))*.5,
                        'pivot': list(head) if head is not None else None}
    return sides


def eye_apertures(body, records, bounds):
    checks = {}
    for label, bound in bounds.items():
        visible, covered, background, gaps, row_widths = 0, 0, 0, [], []
        for height in range(-6,7):
            visible_here = 0
            for horizontal in range(-12,13):
                x = bound['x']+bound['rx']*horizontal/12
                z = bound['z']+bound['rz']*height/8
                skin_y = forward_hit(body, x, z)
                layers = [hit for _, (_,tree) in records if (hit := forward_hit(tree,x,z)) is not None]
                if not layers:
                    background += 1
                    continue
                eye_y = min(layers)
                if skin_y is None or eye_y<skin_y-.0001:
                    visible += 1
                    visible_here += 1
                else:
                    covered += 1
                    if skin_y is not None:
                        gaps.append(eye_y-skin_y)
            row_widths.append(visible_here)
        checks[label] = {'visibleEyeRays': visible,'skinCoversEyeRays': covered,
                         'noEyeRay': background,'visibleRaysPerRow':row_widths,
                         'eyeDepthBehindOccludingSkinMm':stats(gaps,1000)}
    return checks


def frame(rig):
    return rig.matrix_world @ rig.pose.bones['head'].matrix


def audit(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if path.suffix.casefold() == '.blend':
        bpy.ops.wm.open_mainfile(filepath=str(path.resolve()), load_ui=False)
    else:
        bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    mesh_objects = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    rig = next(obj for obj in bpy.context.scene.objects if obj.type == 'ARMATURE')
    reset(rig)
    body = next(obj for obj in mesh_objects if mesh_kind(obj) == 'body')
    meshes = {obj.name:obj for obj in mesh_objects}
    by_kind = {kind:[obj for obj in mesh_objects if mesh_kind(obj)==kind] for kind in ('eyes','hair','clothing')}
    eye_bones = [bone.name for bone in rig.data.bones
                 if re.search(r'(?<![a-z])eyes?(?![a-z])',bone.name.casefold())]
    bone_info = {bone.name:{'parent':bone.parent.name if bone.parent else None,
                            'pivot': list(rig.matrix_world @ bone.head_local)} for bone in rig.data.bones
                 if bone.name in ['neck_01','head',*eye_bones]}
    initial_frame = frame(rig)
    body_points, body_tree = surface(body)
    neutral = {obj.name:surface(obj) for obj in mesh_objects if mesh_kind(obj) in {'hair','clothing','eyes'}}
    eye_records = [(obj.name,neutral[obj.name]) for obj in by_kind['eyes']]
    bounds = eye_regions(eye_records, rig, eye_bones)
    head_top = max(point.z for point in body_points)
    neck_z = bone_info['neck_01']['pivot'][2]
    head_root_z = bone_info['head']['pivot'][2]
    collar,roots = {},{}
    for obj in by_kind['hair']:
        ranked = sorted((entry[0],index) for index, point in enumerate(neutral[obj.name][0])
                        if point.z>head_root_z+.035 and (entry:=nearest_depth(body_tree,point)) is not None)
        roots[obj.name] = [index for _,index in ranked[:min(80,len(ranked))]]
    for obj in by_kind['clothing']:
        collar[obj.name] = [index for index, point in enumerate(neutral[obj.name][0])
                            if neck_z-.055 < point.z < head_root_z+.025 and abs(point.x)<.09 and abs(point.y)<.16]

    head_tests = {}
    for name, yaw, neck_pitch in [('neutral',0,0),('head_left_25',25,0),('head_right_25',-25,0),('head_down_20',0,20),('head_left_25_down_20',25,20)]:
        reset(rig)
        rotate_bone(rig,'neck_01',RIGHT,neck_pitch)
        rotate_bone(rig,'head',UP,yaw)
        current_frame = frame(rig)
        head_motion = current_frame @ initial_frame.inverted()
        _, posed_skin = surface(body)
        shirt_report, hair_report = {},{}
        for table, target in ((collar,shirt_report),(roots,hair_report)):
            for label, indices in table.items():
                if not indices:
                    continue
                positions,_ = surface(meshes[label])
                observed = [positions[index] for index in indices]
                depths = [entry for point in observed if (entry:=nearest_depth(posed_skin,point)) is not None]
                motion = [(posed-(head_motion @ neutral[label][0][index])).length
                          for posed,index in zip(observed,indices)]
                target[label] = {'samples':len(indices),'nearestSkinMm':stats([d for d,_ in depths],1000),
                                 'signedClosestSurfaceMm':stats([s for _,s in depths],1000),
                                 'differenceFromRigidHeadMotionMm':stats(motion,1000)}
        head_tests[name] = {'collar':shirt_report, 'hairRoots':hair_report}

    reset(rig)
    observations = {obj.name:record_weights(obj) for obj in mesh_objects}
    eye_weights = {bone for obj in by_kind['eyes'] for bone in observations[obj.name]['weightedBones']}
    eye_tests = {'neutral': {'aperture': eye_apertures(body_tree, eye_records, bounds)},
                 'independentControl': len(set(eye_bones)&eye_weights) >= 2}
    if eye_tests['independentControl']:
        witness = {obj.name:surface(obj)[0] for obj in mesh_objects if mesh_kind(obj) in {'body','brows and lashes'}}
        isolated = sorted(eye_bones)[0]
        for name,yaw,bone_names in [('eyes_left_12',12,eye_bones),('eyes_right_12',-12,eye_bones),
                                    (f'{isolated}_only_10',10,[isolated])]:
            reset(rig)
            for bone in bone_names:
                rotate_bone(rig,bone,UP,yaw)
            records = [(obj.name,surface(obj)) for obj in by_kind['eyes']]
            sides = [[],[]]
            for key,(points,_) in records:
                for moved,rest in zip(points,neutral[key][0]):
                    sides[rest.x>0].append((moved-rest).length)
            eye_tests[name] = {'aperture':eye_apertures(body_tree,records,bounds),
                               'rotatedBones':bone_names,'yawDegrees':yaw,
                               'geometryDisplacementMm':{k:stats(samples,1000)
                                                         for k,samples in zip(('x-negative','x-positive'),sides)},
                               'witnessMaximumDisplacementMm':{
                                   key:round(max(((p-q).length for p,q in zip(surface(meshes[key])[0],baseline)),default=0)*1000,5)
                                   for key,baseline in witness.items()}}
    else:
        eye_tests['limitation'] = 'No two independently skinning eye controls. Only the neutral aperture can be sampled.'
    return {'file':str(path.resolve()),'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),'armature':rig.name,
            'headBones':bone_info,'bodyVisibleTopM':head_top,'eyeSamplingRegion':bounds,
            'meshWeights':observations,'eyeTests':eye_tests,'headTests':head_tests,
            'facialMaterialInputs':{obj.name:material_inputs(obj) for obj in [body,*by_kind['eyes']]}}


if __name__ == '__main__':
    arguments = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    prefix,*paths = arguments
    rows = [audit(Path(path)) for path in paths]
    result = {'Blender':bpy.app.version_string,
              'method':'Blender world metres, front -Y, up +Z. Rays only measure geometry projected onto the fixed frontal aperture. Signed nearest surface distances are observations, not collision gates or optical quality scores.',
              'assets':rows}
    (HERE / f'{prefix}-head-audit.json').write_text(json.dumps(result, indent=2),encoding='utf-8')
    for row in rows:
        print(Path(row['file']).name, sorted(row['headBones']), row['eyeTests']['independentControl'])
