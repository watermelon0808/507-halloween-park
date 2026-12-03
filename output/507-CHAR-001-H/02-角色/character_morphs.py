"""Build independent native MPFB character controls and transfer fit to the visible meshes."""

import gzip
import json
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree


HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[2]
ASSETS = PROJECT / ".runtime/507-char-001-a-mpfb/profile/extensions"
TARGETS = ASSETS / "user_default/mpfb/data/targets"
PROXIES = ASSETS / ".user/user_default/mpfb/data"
ORIGINAL = PROJECT / "output/507-CHAR-001-A/02-人体技术候选"

BODY = "全身比例"
TORSO = "躯干"
LIMBS = "四肢"
FACE = "脸型与五官"


def paired(folder, part, suffix):
    return [
        f"{folder}/l-{part}-{suffix}",
        f"{folder}/r-{part}-{suffix}",
    ]


def controls():
    """The amount scales an independently sculpted MakeHuman target or target pair."""
    return [
        ("height", "身高", BODY, .43, ["@height-{size}"]),
        ("weight", "体型胖瘦", BODY, .38, ["@weight-{size}"]),
        ("muscle", "肌肉量", BODY, .40, ["@muscle-{size}"]),
        ("legLength", "腿长", LIMBS, .32, ["legs/upperlegs-height-{direction}", "legs/lowerlegs-height-{direction}"]),
        ("armLength", "臂长", LIMBS, .30, ["arms/measure-upperarm-length-{direction}", "arms/measure-lowerarm-length-{direction}"]),
        ("shoulders", "肩宽", TORSO, .46, ["torso/measure-shoulder-dist-{direction}"]),
        ("chest", "胸廓厚度", TORSO, .42, ["torso/measure-frontchest-dist-{direction}", "torso/measure-bust-circ-{direction}"]),
        ("waist", "腰围", TORSO, .42, ["torso/measure-waist-circ-{direction}"]),
        ("hips", "臀围", TORSO, .38, ["torso/measure-hips-circ-{direction}"]),
        ("neckWidth", "颈围", TORSO, .40, ["neck/measure-neck-circ-{direction}"]),
        ("upperArms", "上臂围", LIMBS, .48, ["arms/measure-upperarm-circ-{direction}"]),
        ("forearms", "前臂围", LIMBS, .45, paired("arms", "lowerarm-scale-horiz", "{direction}") + paired("arms", "lowerarm-scale-depth", "{direction}")),
        ("thighs", "大腿围", LIMBS, .48, ["legs/measure-thigh-circ-{direction}"]),
        ("calves", "小腿围", LIMBS, .45, ["legs/measure-calf-circ-{direction}"]),
        ("headWidth", "头部宽度", FACE, .48, ["head/head-scale-horiz-{direction}"]),
        ("eyeSize", "眼型大小", FACE, .35, paired("eyes", "eye-scale", "{direction}")),
        ("eyeSpacing", "眼距", FACE, .36, paired("eyes", "eye-trans", "{horizontal}")),
        ("noseWidth", "鼻翼宽度", FACE, .54, ["nose/nose-scale-horiz-{direction}"]),
        ("noseLength", "鼻梁长度", FACE, .52, ["nose/nose-scale-vert-{direction}"]),
        ("mouthWidth", "嘴宽", FACE, .50, ["mouth/mouth-scale-horiz-{direction}"]),
        ("lipFullness", "唇厚", FACE, .49, ["mouth/mouth-upperlip-volume-{direction}", "mouth/mouth-lowerlip-volume-{direction}"]),
        ("jawWidth", "下巴宽度", FACE, .51, ["chin/chin-width-{direction}"]),
        ("ears", "耳朵大小", FACE, .51, paired("ears", "ear-scale", "{direction}")),
    ]


EXPRESSIONS = {
    "expr_blink_l": (.90, ["eye-left-closure"]),
    "expr_blink_r": (.90, ["eye-right-closure"]),
    "expr_smile": (.50, ["mouth-corner-puller"]),
    "expr_brow_raise": (.59, ["eyebrows-left-inner-up", "eyebrows-right-inner-up"]),
}

PROXY_FILES = {
    "Eyes low-poly": "eyes/low-poly/low-poly",
    "Eyebrows eyebrow004": "eyebrows/eyebrow004/eyebrow004",
    "Eyelashes eyelashes02": "eyelashes/eyelashes02/eyelashes02",
    "Clothes male_casualsuit01": "clothes/male_casualsuit01/male_casualsuit01",
    "Clothes female_casualsuit01": "clothes/female_casualsuit01/female_casualsuit01",
    "Clothes shoes02": "clothes/shoes02/shoes02",
    "Hair short01": "hair/short01/short01",
    "Hair ponytail01": "hair/ponytail01/ponytail01",
}


def mesh_points(points):
    result = np.empty((len(points), 3), dtype=np.float32)
    points.foreach_get("co", result.reshape(-1))
    return result


def coords_in_world(obj, points):
    matrix = np.asarray(obj.matrix_world)
    return points @ matrix[:3, :3].T + matrix[:3, 3]


def closest_vertices(destination, source):
    """Match baked glTF UV splits back to their MakeHuman vertices, measuring distance."""
    tree = KDTree(len(source))
    for index, point in enumerate(source):
        tree.insert(point, index)
    tree.balance()
    matched = [tree.find(point) for point in destination]
    return np.array([point[1] for point in matched]), np.array([point[2] for point in matched])


def target_file(relative, count):
    with gzip.open(TARGETS / (relative + ".target.gz"), "rt", encoding="utf-8") as source:
        rows = [line.split() for line in source if line.strip() and not line.lstrip().startswith(("#", '"'))]
    result = np.zeros((count, 3), dtype=np.float32)
    if not rows:
        return result
    index = np.array([int(row[0]) for row in rows])
    assert index.max() < count
    values = np.array([row[1:4] for row in rows], dtype=np.float32)
    result[index] = values[:, [0, 2, 1]] * np.array([1, -1, 1])
    return result


def read_mhclo(name):
    path = PROXIES / (name + ".mhclo")
    scales, triangles, barycentric, offsets = {}, [], [], []
    reading = False
    for line in path.read_text(encoding="utf-8").splitlines():
        tokens = line.split()
        if not tokens or tokens[0].startswith("#"):
            continue
        field = tokens[0].lower()
        if field in {"x_scale", "y_scale", "z_scale"}:
            scales[field[0]] = (int(tokens[1]), int(tokens[2]), float(tokens[3]))
        elif field == "verts":
            reading = True
        elif field == "delete_verts":
            break
        elif reading and field.isnumeric():
            if len(tokens) == 1:
                triangles.append([int(tokens[0])] * 3)
                barycentric.append([1., 0., 0.])
                offsets.append([0., 0., 0.])
            elif len(tokens) >= 9:
                triangles.append([int(value) for value in tokens[:3]])
                barycentric.append([float(value) for value in tokens[3:6]])
                dx, dy, dz = (float(value) for value in tokens[6:9])
                offsets.append([dx, -dz, dy])
            else:
                raise ValueError(f"Unsupported native clothing map entry {name}: {line}")
    if not triangles:
        raise ValueError(f"Empty native clothing map: {name}")
    return np.asarray(triangles), np.asarray(barycentric), np.asarray(offsets), scales


def fit_proxy(body_points, proxy_map, uniform_scale):
    indices, barycentric, offsets, scales = proxy_map
    scale = np.full((3,), uniform_scale)
    for axis, scale_axis in enumerate("xzy"):
        if scale_axis in scales:
            a, b, distance = scales[scale_axis]
            scale[axis] = abs(body_points[a, axis] - body_points[b, axis]) / distance
    return (body_points[indices] * barycentric[..., None]).sum(axis=1) + offsets * scale


def named_candidate_meshes():
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    return {obj.name: obj for obj in meshes if obj.name in PROXY_FILES or obj.name.endswith(" body")}


def binding_reference(variant):
    """Read baked Macro A coordinates via a temporary collection. Close it before editing."""
    current = named_candidate_meshes()
    wanted = set(current)
    body_name = variant.title() + " body"
    source_file = ORIGINAL / (variant + ".blend")
    with bpy.data.libraries.load(str(source_file), link=False) as (available, requested):
        requested.objects = [name for name in available.objects if name in wanted]
        source_names = tuple(requested.objects)
    reference = dict(zip(source_names, requested.objects))
    transient = bpy.data.collections.new("Temporary native CC0 correspondence")
    bpy.context.scene.collection.children.link(transient)
    for obj in reference.values():
        transient.objects.link(obj)
    if reference[body_name].parent and reference[body_name].parent.name not in transient.objects:
        transient.objects.link(reference[body_name].parent)
    try:
        bpy.context.view_layer.update()
        body = reference[body_name]
        native_key = body.data.shape_keys.key_blocks["ChinWidth"]
        known_delta = mesh_points(native_key.data) - mesh_points(native_key.relative_key.data)
        model_delta = target_file("chin/chin-width-incr", len(known_delta))
        factor = float(np.linalg.norm(known_delta) / np.linalg.norm(model_delta))
        if not np.allclose(known_delta, model_delta * factor, atol=1e-6):
            raise RuntimeError("Native MakeHuman load scale does not match Stage A source.")
        rest_key = body.shape_key_add(name="Native correspondence rest", from_mix=True)
        rest = mesh_points(rest_key.data)
        body_world = coords_in_world(body, rest)
        basis = {
            "body": rest, "uniformScale": factor, "meshes": {},
            "nativeRigAnchors": joint_anchors(body),
        }
        for name, obj in current.items():
            points = coords_in_world(obj, mesh_points(obj.data.vertices))
            if name == body_name:
                fitted_world = body_world
                proxy_map = None
                center = body.matrix_world.to_3x3()
            else:
                old = reference[name]
                proxy_map = read_mhclo(PROXY_FILES[name])
                fitted = fit_proxy(rest, proxy_map, factor)
                fitted_world = coords_in_world(old, fitted)
                center = old.matrix_world.to_3x3()
            remap, distances = closest_vertices(points, fitted_world)
            if np.percentile(distances, 95) > .002 or np.max(distances) > .015:
                raise RuntimeError(f"Native correspondence failed for {name}: "
                                   f"{float(np.percentile(distances, 95)):.4f} m at P95")
            to_object = np.asarray(obj.matrix_world.to_3x3().inverted() @ center)
            basis["meshes"][name] = {
                "proxyMap": proxy_map, "remap": remap, "toObject": to_object,
                "rest": None if proxy_map is None else fitted,
                "fittedWorld": fitted_world,
                "fitP95Metres": float(np.percentile(distances, 95)),
                "fitWorstMetres": float(np.max(distances)),
            }
        return basis
    finally:
        for obj in list(transient.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.collections.remove(transient)


def joint_anchors(body):
    definitions = ASSETS / "user_default/mpfb/data/rigs/standard/rig.game_engine.json"
    config = json.loads(definitions.read_text(encoding="utf-8"))
    result = {}
    groups = {group.index: [] for group in body.vertex_groups if group.name.startswith("joint-")}
    by_name = {group.name: group.index for group in body.vertex_groups if group.index in groups}
    for vertex in body.data.vertices:
        for weight in vertex.groups:
            if weight.group in groups and weight.weight > .5:
                groups[weight.group].append(vertex.index)
    for joint, record in config.items():
        anchor = record["head"]
        if anchor["strategy"] == "MEAN":
            result[joint] = anchor["vertex_indices"]
        elif anchor["strategy"] == "CUBE" and anchor.get("cube_name") in by_name:
            result[joint] = groups[by_name[anchor["cube_name"]]]
    return result


def source_terms(variant, name, sign):
    if name == "@height-{size}":
        return [(f"macrodetails/height/{variant}-young-averagemuscle-averageweight-{sign}height", 1)]
    if name == "@weight-{size}":
        all_adults = f"macrodetails/universal-{variant}-young-averagemuscle-"
        return [(all_adults + sign + "weight", 1), (all_adults + "averageweight", -1)]
    if name == "@muscle-{size}":
        all_adults = f"macrodetails/universal-{variant}-young-"
        return [(all_adults + sign + "muscle-averageweight", 1), (all_adults + "averagemuscle-averageweight", -1)]
    direction = "incr" if sign == "max" else "decr"
    horizontal = "out" if sign == "max" else "in"
    return [(name.format(direction=direction, horizontal=horizontal), 1)]


def add_shape_key(obj, name, delta):
    if obj.data.shape_keys is None:
        obj.shape_key_add(name="Basis", from_mix=False)
    key = obj.shape_key_add(name=name, from_mix=False)
    baseline = mesh_points(key.relative_key.data)
    key.data.foreach_set("co", np.asarray(baseline + delta, dtype=np.float32).reshape(-1))
    key.slider_min = 0
    key.slider_max = 1
    key.value = 0


def morph_manifest():
    result = {"controls": [
        {"id": key, "label": label, "group": group, "positive": f"shape_{key}_plus", "negative": f"shape_{key}_minus"}
        for key, label, group, _, _ in controls()
    ]}
    result["expressionTargets"] = list(EXPRESSIONS)
    return result


def apply_character_morphs(variant, basis=None):
    """Return measured per-target coverage after authoring shape keys on an open stage candidate."""
    if variant not in {"male", "female"}:
        raise ValueError("Expected male or female.")
    if basis is None:
        basis = binding_reference(variant)
    meshes = named_candidate_meshes()
    for name, data in basis["meshes"].items():
        obj = meshes[name]
        if len(obj.data.vertices) == len(data["remap"]):
            continue
        if not name.startswith("Hair "):
            raise RuntimeError(f"Unexpected non-groom topology change on {name}.")
        points = coords_in_world(obj, mesh_points(obj.data.vertices))
        remap, differences = closest_vertices(points, data["fittedWorld"])
        if np.percentile(differences, 95) > .006 or np.max(differences) > .015:
            raise RuntimeError(f"Removed hair cards cannot be mapped reliably for {name}.")
        data["remap"] = remap
        data["fitP95Metres"] = float(np.percentile(differences, 95))
        data["fitWorstMetres"] = float(np.max(differences))
    full_body = basis["body"]
    count = len(full_body)
    global_scale = basis["uniformScale"]
    native_cache = {}
    rig = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE" and "head" in obj.data.bones)
    worklist = []
    for key, _, _, amount, paths in controls():
        for suffix, sign in (("plus", "max"), ("minus", "min")):
            terms = [term for path in paths for term in source_terms(variant, path, sign)]
            worklist.append((f"shape_{key}_{suffix}", amount, terms))
    for expression, (amount, units) in EXPRESSIONS.items():
        worklist.append((expression, amount, [(f"expression/units/asian/{unit}", 1) for unit in units]))

    groom = bpy.context.scene.objects.get("Groom framing strands")
    groom_binding = None
    if groom:
        hair = next(obj for name, obj in meshes.items() if name.startswith("Hair "))
        groom_world = coords_in_world(groom, mesh_points(groom.data.vertices))
        hair_world = coords_in_world(hair, mesh_points(hair.data.vertices))
        index, _ = closest_vertices(groom_world, hair_world)
        groom_binding = (hair.name, index, np.asarray(
            groom.matrix_world.to_3x3().inverted() @ hair.matrix_world.to_3x3()
        ))

    proof = {
        "variant": variant,
        "sourceScale": global_scale,
        "topology": {obj.name: len(obj.data.vertices) for obj in meshes.values()},
        "correspondence": {
            name: {key: data[key] for key in ("fitP95Metres", "fitWorstMetres")}
            for name, data in basis["meshes"].items()
        },
        "targets": {}, "boneOffsets": {},
    }
    for key, amount, terms in worklist:
        delta = np.zeros_like(full_body)
        for path, multiplier in terms:
            if path not in native_cache:
                native_cache[path] = target_file(path, count)
            delta += native_cache[path] * (amount * multiplier * global_scale)
        # Whole length and stature must preserve contact under both shoes.
        if key.startswith(("shape_height_", "shape_legLength_")):
            shoe = basis["meshes"].get("Clothes shoes02")
            if shoe:
                before = shoe["rest"][shoe["remap"]]
                after = fit_proxy(full_body + delta, shoe["proxyMap"], global_scale)[shoe["remap"]]
                delta[:, 2] -= np.min(after[:, 2]) - np.min(before[:, 2])
            height_limit = .085 if key.startswith("shape_height_") else .045
            head_indices = basis["nativeRigAnchors"].get("head")
            change = abs(delta[head_indices, 2].mean()) if head_indices else np.max(np.abs(delta[:, 2]))
            if change > height_limit:
                amount *= height_limit / change
                delta *= height_limit / change
        moved = full_body + delta
        records = {}
        eye_deltas = {}
        for name, data in basis["meshes"].items():
            obj = meshes[name]
            if name == "Eyes low-poly" and key.startswith(("expr_blink_", "shape_eyeSize_")):
                continue
            if data["proxyMap"] is None:
                part_delta = delta[data["remap"]]
            else:
                fitted = fit_proxy(moved, data["proxyMap"], global_scale)
                part_delta = (fitted - data["rest"])[data["remap"]]
                if name == "Eyes low-poly":
                    # Eyeball anatomy stays spherical even as its socket moves.
                    x = mesh_points(obj.data.vertices)[:, 0]
                    for joint, side in (("eye_l", x > 0), ("eye_r", x <= 0)):
                        average = part_delta[side].mean(axis=0)
                        part_delta[side] = average
                        eye_deltas[joint] = average
            local_delta = part_delta @ data["toObject"].T
            magnitude = np.linalg.norm(local_delta, axis=1)
            if magnitude.max() < .00010:
                continue
            if len(obj.data.vertices) != len(local_delta):
                raise RuntimeError(f"Native fit topology changed on {name}; rebuild correspondence first.")
            add_shape_key(obj, key, local_delta)
            records[name] = {"verticesMoved": int(np.count_nonzero(magnitude > .0001)),
                             "maxDisplacementMetres": float(magnitude.max())}
            if groom_binding and groom_binding[0] == name:
                groom_delta = local_delta[groom_binding[1]] @ groom_binding[2].T
                add_shape_key(groom, key, groom_delta)
                groom_movement = np.linalg.norm(groom_delta, axis=1)
                records[groom.name] = {"verticesMoved": int(np.count_nonzero(groom_movement > .0001)),
                                       "maxDisplacementMetres": float(groom_movement.max())}
        if variant.title() + " body" not in records and not records:
            raise RuntimeError(f"No visible mesh responds to {key}.")
        proof["targets"][key] = {"nativeSources": [path for path, _ in terms],
                                 "safeTargetAmount": float(amount), "meshes": records}
        # World-axis joint offsets for browser rebinding at rig rest (Y up / +Z forward).
        world_offsets = {}
        if key.startswith(("shape_height_", "shape_legLength_", "shape_armLength_", "shape_shoulders_")):
            for joint, indices in basis["nativeRigAnchors"].items():
                if joint not in rig.data.bones or not indices:
                    continue
                dx, dy, dz = delta[indices].mean(axis=0)
                if max(abs(dx), abs(dy), abs(dz)) > 1e-5:
                    world_offsets[joint] = [float(dx), float(dz), float(-dy)]
        for joint, (dx, dy, dz) in eye_deltas.items():
            if joint in rig.data.bones and max(abs(dx), abs(dy), abs(dz)) > 1e-5:
                world_offsets[joint] = [float(dx), float(dz), float(-dy)]
        if world_offsets:
            proof["boneOffsets"][key] = world_offsets
    return proof
