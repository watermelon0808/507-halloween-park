"""Separate wool/lining material experiment for the HARRY18_REVIEW copy.

Never edits source images/materials or repeats geometric tailoring. The shader
uses procedural object-space detail and MUST be baked/checked before glTF use.
No blend load/save, export, render, or game changes occur on import or apply.
"""
import math

import bpy

SCENE = "HARRY18_REVIEW"
ROBE = "Harry_Connected_Tailored_Robe"
HOOD = "Harry_Folded_Back_Hood"
MARK = "h18_independent_wool_material"


def _guard():
    if bpy.context.scene.name != SCENE:
        raise RuntimeError("Only execute in independent scene " + SCENE)


def _principled(material):
    if not material or not material.use_nodes:
        return None
    return next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def _input_info(node, name):
    socket = node.inputs.get(name)
    if socket is None:
        return None
    value = socket.default_value
    if not isinstance(value, (float, int, bool, str)):
        value = list(value)
    return {"default": value,
            "links": [{"node": link.from_node.name,
                       "type": link.from_node.type,
                       "socket": link.from_socket.name}
                      for link in socket.links]}


def inspect_materials(object_names=(ROBE, HOOD)):
    _guard()
    report = {}
    for name in object_names:
        obj = bpy.data.objects.get(name)
        if obj is None or obj.type != "MESH":
            continue
        mats = []
        uv = obj.data.uv_layers.active
        for index, material in enumerate(obj.data.materials):
            shader = _principled(material)
            entry = {"slot": index, "name": material.name if material else None,
                     "polygonCount": sum(p.material_index == index for p in obj.data.polygons)}
            if shader:
                entry["inputs"] = {s: _input_info(shader, s) for s in
                                   ["Base Color", "Roughness", "Metallic", "Sheen Weight", "Specular IOR Level"]}
                orm = next((n.image for n in material.node_tree.nodes
                            if n.type == "TEX_IMAGE" and n.image
                            and "orm" in n.image.name.lower()), None)
                if orm and uv and orm.size[0] and orm.size[1]:
                    # Tiny bounded readback, not a full 2048px image copy.
                    samples = []
                    polys = [p for p in obj.data.polygons if p.material_index == index]
                    stride = max(1, len(polys) // 24)
                    for poly in polys[::stride][:24]:
                        point = uv.data[poly.loop_start].uv
                        x = min(orm.size[0] - 1, int((point.x % 1) * orm.size[0]))
                        y = min(orm.size[1] - 1, int((point.y % 1) * orm.size[1]))
                        offset = 4 * (y * orm.size[0] + x)
                        samples.append({"uv": list(point), "roughnessG": orm.pixels[offset + 1],
                                        "metallicB": orm.pixels[offset + 2]})
                    entry["ormUvSamples"] = samples
            mats.append(entry)
        report[name] = {"mesh": obj.data.name, "materials": mats,
                        "alreadyApplied": bool(obj.get(MARK))}
    return report


def _node(nodes, kind, name):
    node = nodes.new(kind)
    node.name = name
    node.label = name
    return node


def _math(nodes, operation, name, value=None):
    node = _node(nodes, "ShaderNodeMath", name)
    node.operation = operation
    if value is not None:
        node.inputs[1].default_value = value
    return node


def _cloth(lining=False):
    material = bpy.data.materials.new("H18_DarkWine_WovenLining" if lining else "H18_Charcoal_WovenWool")
    material.use_nodes = True
    material["requires_game_bake"] = True
    material["bake_scope"] = "baseColor, roughness, tangentNormal; preserve opacity=1 and metallic=0"
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    output = _node(nodes, "ShaderNodeOutputMaterial", "Cloth Output")
    shader = _node(nodes, "ShaderNodeBsdfPrincipled", "Nonmetallic Fine Wool")
    links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    shader.inputs["Metallic"].default_value = 0.0
    shader.inputs["IOR"].default_value = 1.45
    shader.inputs["Specular IOR Level"].default_value = .22
    shader.inputs["Coat Weight"].default_value = 0.0
    shader.inputs["Sheen Weight"].default_value = .12 if lining else .23
    shader.inputs["Sheen Roughness"].default_value = .72
    coords = _node(nodes, "ShaderNodeTexCoord", "Rest Object Coordinates In Meters")
    noise = _node(nodes, "ShaderNodeTexNoise", "Quiet Cloth Dye Variation")
    noise.inputs["Scale"].default_value = 34
    noise.inputs["Detail"].default_value = 2
    noise.inputs["Roughness"].default_value = .55
    links.new(coords.outputs["Object"], noise.inputs["Vector"])
    dye = _node(nodes, "ShaderNodeMixRGB", "Low Contrast Charcoal Dye")
    dye.blend_type = "MIX"
    if lining:
        dark, light = (.045, .0025, .006, 1), (.080, .0055, .014, 1)
    else:
        dark, light = (.006, .008, .011, 1), (.012, .015, .019, 1)
    dye.inputs[1].default_value = dark
    dye.inputs[2].default_value = light
    material.diffuse_color = tuple((a + b) * .5 for a, b in zip(dark, light))
    links.new(noise.outputs["Fac"], dye.inputs[0])
    links.new(dye.outputs["Color"], shader.inputs["Base Color"])
    rough = _node(nodes, "ShaderNodeMapRange", "Wool Roughness Range")
    rough.inputs["From Min"].default_value = 0
    rough.inputs["From Max"].default_value = 1
    rough.inputs["To Min"].default_value = .80 if lining else .86
    rough.inputs["To Max"].default_value = .88 if lining else .94
    links.new(noise.outputs["Fac"], rough.inputs["Value"])
    links.new(rough.outputs["Result"], shader.inputs["Roughness"])
    split = _node(nodes, "ShaderNodeSeparateXYZ", "Vertical Fabric Axes")
    links.new(coords.outputs["Object"], split.inputs["Vector"])
    signals = []
    for axis, pitch in [("X", .0012), ("Z", .0016)]:
        frequency = _math(nodes, "MULTIPLY", axis + " Yarn Pitch", math.tau / pitch)
        wave = _math(nodes, "SINE", axis + " Rounded Yarn")
        links.new(split.outputs[axis], frequency.inputs[0])
        links.new(frequency.outputs[0], wave.inputs[0])
        signals.append(wave)
    weave = _math(nodes, "MULTIPLY", "Interleaved Micro Weave")
    links.new(signals[0].outputs[0], weave.inputs[0])
    links.new(signals[1].outputs[0], weave.inputs[1])
    fine_noise = _node(nodes, "ShaderNodeTexNoise", "Soft Irregular Wool Fibers")
    fine_noise.inputs["Scale"].default_value = 820
    fine_noise.inputs["Detail"].default_value = 2
    links.new(coords.outputs["Object"], fine_noise.inputs["Vector"])
    fibers = _node(nodes, "ShaderNodeMixRGB", "Restrained Weave And Fibers")
    fibers.inputs[0].default_value = .32
    links.new(weave.outputs[0], fibers.inputs[1])
    links.new(fine_noise.outputs["Fac"], fibers.inputs[2])
    bump = _node(nodes, "ShaderNodeBump", "Submillimeter Cloth Relief")
    bump.inputs["Strength"].default_value = .20 if lining else .30
    bump.inputs["Distance"].default_value = .00011 if lining else .00018
    links.new(fibers.outputs["Color"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return material


def apply_material_detail(dry_run=True, object_names=(ROBE, HOOD)):
    _guard()
    objects = [bpy.data.objects[name] for name in object_names
               if name in bpy.data.objects and bpy.data.objects[name].type == "MESH"]
    if not any(obj.name == ROBE for obj in objects):
        raise RuntimeError("Authored robe is missing")
    if any(obj.get(MARK) for obj in objects):
        raise RuntimeError("Material study already applied; inspect the retained old meshes")
    report = {"objects": [obj.name for obj in objects], "dryRun": dry_run,
              "outerRoughness": [.86, .94], "metallic": 0,
              "proceduralBakeRequired": True, "geometryChanged": False,
              "rendered": False, "saved": False, "assetQaAccepted": False}
    if dry_run:
        return report
    wool, lining = _cloth(False), _cloth(True)
    for obj in objects:
        old = obj.data
        obj.data = old.copy()
        obj.data.name = old.name + "_H18_WoolStudy"
        obj[MARK + "_old_mesh"] = old.name
        obj[MARK + "_old_materials"] = ";".join(m.name if m else "" for m in old.materials)
        for index, material in enumerate(old.materials):
            lower = material.name.lower() if material else ""
            # Applied Solidify gives the robe its separate interior slot.
            # Never replace a crest, button, collar, or skin material here.
            if "lining" in lower:
                obj.data.materials[index] = lining
            elif "robe" in lower:
                obj.data.materials[index] = wool
        obj[MARK] = True
    report["newMaterials"] = [wool.name, lining.name]
    report["limitation"] = "Real cloth folds/shoulder silhouette still need geometry and actual multiview review"
    return report
