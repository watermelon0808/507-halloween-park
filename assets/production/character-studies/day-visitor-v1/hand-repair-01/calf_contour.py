"""Refine the two exposed lower legs for deep knee flexion during the step-over."""

import bmesh
import bpy


def refine_calves(body, components):
    mesh = body.data
    islands = components(mesh, [vertex.co for vertex in mesh.vertices])
    calves = set()
    shorts = set()
    for island in islands:
        heights = [mesh.vertices[index].co.z for index in island]
        low, high = min(heights), max(heights)
        if 0.30 < low < 0.47:
            shorts.update(island)
        if low < 0.29 < high < 0.50:
            calves.update(island)
    if len(calves) != 338:
        raise RuntimeError("Expected both calf islands in the approved visitor source")

    # The original texture put skin pixels on the inner hems. Both bands can sample
    # undamaged fabric from the back of these same shorts, including their PBR channels.
    uvs = mesh.uv_layers.active.data
    for face in mesh.polygons:
        if face.vertices[0] not in shorts or face.normal.z >= -0.52 or face.center.z >= 0.36:
            continue
        for loop_index in face.loop_indices:
            position = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            uvs[loop_index].uv = (
                0.690 + 0.15 * (abs(position.x) - 0.055),
                0.065 + 0.40 * (position.y - 0.026),
            )

    original_objects = {obj.name for obj in bpy.context.scene.objects}
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    for vertex in mesh.vertices:
        vertex.select = vertex.index in calves
    for edge in mesh.edges:
        edge.select = all(index in calves for index in edge.vertices)
    for face in mesh.polygons:
        face.select = all(index in calves for index in face.vertices)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.context.tool_settings.mesh_select_mode = (True, False, False)
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    leg = next(obj for obj in bpy.context.scene.objects if obj.name not in original_objects)

    bpy.ops.object.select_all(action="DESELECT")
    leg.select_set(True)
    bpy.context.view_layer.objects.active = leg
    editable = bmesh.new()
    editable.from_mesh(leg.data)
    # Split corner normals on the source quads produced squares of reflected light on
    # the flexed patella. Interpolate a continuous skin surface over the control mesh.
    bmesh.ops.remove_doubles(editable, verts=list(editable.verts), dist=1.0e-6)
    for edge in editable.edges:
        edge.smooth = True
    for face in editable.faces:
        face.smooth = True
    bmesh.ops.recalc_face_normals(editable, faces=list(editable.faces))
    editable.to_mesh(leg.data)
    editable.free()
    if leg.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    subdivision = leg.modifiers.new("Round knee surface", "SUBSURF")
    subdivision.levels = 2
    subdivision.render_levels = 2
    leg.modifiers.move(len(leg.modifiers) - 1, 0)
    bpy.ops.object.modifier_apply(modifier=subdivision.name)

    # At a deep bend the compressed side needs a wider transition than the kneecap.
    # Both sides keep the existing thigh and shin bones.
    def ease(low, high, value):
        t = max(0.0, min(1.0, (value - low) / (high - low)))
        return t * t * (3.0 - 2.0 * t)

    for vertex in leg.data.vertices:
        x, y, z = vertex.co
        if not 0.197 < z < 0.384:
            continue
        posterior = ease(0.018, 0.049, y)
        if not posterior:
            continue
        side = "L" if x > 0 else "R"
        thigh = leg.vertex_groups["Thigh_" + side]
        shin = leg.vertex_groups["Shin_" + side]
        original = sum(group.weight for group in vertex.groups if group.group == thigh.index)
        folded = ease(0.201, 0.372, z)
        weight = original + (folded - original) * posterior
        thigh.add([vertex.index], weight, "REPLACE")
        shin.add([vertex.index], 1.0 - weight, "REPLACE")
    leg.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    if not all(vertex.groups for vertex in body.data.vertices):
        raise RuntimeError("Skinning lost during calf join")
    return body
