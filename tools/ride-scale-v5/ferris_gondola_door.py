"""Refit a dock-side front passenger gate from the V02 Tripo gondola, in hinge-local metres."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector


ENTRY = (-.664, .433, -1.40, -.16, -2.64, -.625)
AXIS = Vector((-.62, -1.04, -2.13))
OPEN_DEGREES = -103.0
FLOOR = -2.57


def metal(name, color, metallic, roughness):
    material = bpy.data.materials.get(name)
    if material:
        return material
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Roughness'].default_value = roughness
    material.diffuse_color = (*color, 1)
    return material


def local_uv(mesh):
    layer = mesh.uv_layers.new(name='UVMap')
    for face in mesh.polygons:
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        u, v = (axis + 1) % 3, (axis + 2) % 3
        for index in face.loop_indices:
            position = mesh.vertices[mesh.loops[index].vertex_index].co
            layer.data[index].uv = (position[u], position[v])


def solid(name, points, faces, collection, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.materials.append(material)
    mesh.update()
    local_uv(mesh)
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def block(name, limits, collection, material):
    x0, x1, y0, y1, z0, z1 = limits
    points = [(x0,y0,z0), (x1,y0,z0), (x1,y1,z0), (x0,y1,z0),
              (x0,y0,z1), (x1,y0,z1), (x1,y1,z1), (x0,y1,z1)]
    faces = [(0,3,2,1), (4,5,6,7), (0,1,5,4), (1,2,6,5), (2,3,7,6), (3,0,4,7)]
    return solid(name, points, faces, collection, material)


def rod(name, start, end, radius, collection, material):
    steps = 12
    start, end = Vector(start), Vector(end)
    along = (end - start).normalized()
    u = along.orthogonal().normalized()
    v = along.cross(u)
    points = []
    for center in (start, end):
        for i in range(steps):
            theta = 2 * math.pi * i / steps
            points.append(center + radius * (math.cos(theta) * u + math.sin(theta) * v))
    sides = [(i, (i+1) % steps, steps+(i+1) % steps, steps+i) for i in range(steps)]
    caps = [tuple(reversed(range(steps))), tuple(range(steps, 2*steps))]
    obj = solid(name, points, sides+caps, collection, material)
    for face in list(obj.data.polygons)[:steps]:
        face.use_smooth = True
    return obj


def apply_modifier(obj, modifier):
    with bpy.context.temp_override(object=obj, active_object=obj):
        result = bpy.ops.object.modifier_apply(modifier=modifier.name)
    if 'FINISHED' not in result:
        raise ValueError(f'Failed to apply {modifier.name} to {obj.name}')


def round_edges(obj, radius):
    modifier = obj.modifiers.new('Rolled metal edge', 'BEVEL')
    modifier.width = radius
    modifier.segments = 3
    apply_modifier(obj, modifier)
    return obj


def section(obj, limits, mode, collection, material):
    cutter = block('Gondola workshop cutter', limits, collection, material)
    modifier = obj.modifiers.new('Cut original panels and inner return', 'BOOLEAN')
    modifier.object = cutter
    modifier.operation = mode
    modifier.solver = 'EXACT'
    modifier.material_mode = 'TRANSFER'
    try:
        apply_modifier(obj, modifier)
    finally:
        mesh = cutter.data
        bpy.data.objects.remove(cutter, do_unlink=True)
        bpy.data.meshes.remove(mesh)
    if not obj.data.polygons:
        raise ValueError('Empty source panel')


def assemble(target, pieces):
    objects = [target, *pieces]
    with bpy.context.temp_override(object=target, active_object=target, selected_objects=objects,
                                   selected_editable_objects=objects):
        if 'FINISHED' not in bpy.ops.object.join():
            raise ValueError(f'Failed to fit hardware to {target.name}')


def finish_inner_lintel(mesh):
    """Give the thin inner skin exposed above the doorway a formed 12 mm return."""
    inner = set()
    for face in mesh.polygons:
        x, y, z = face.center
        if not (-.70 < x < -.44 and -1.10 < y < -.98 and -.64 < z < -.43):
            continue
        if face.material_index != 0 or face.normal.y <= .90:
            continue
        for index in face.vertices:
            point = mesh.vertices[index].co
            if -.75 < point.x < -.42 and -.65 < point.z < -.42:
                inner.add(index)
    for index in inner:
        mesh.vertices[index].co.y += .012
    mesh.update()


def triangulate_caps(mesh):
    """Lock the cut-cap and cylinder tessellation in object space before instancing."""
    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        bmesh.ops.triangulate(bm, faces=[face for face in bm.faces if len(face.verts) > 4])
        bm.to_mesh(mesh)
    finally:
        bm.free()
    mesh.update()


def fit_hardware(shell, leaf, collection, graphite, brass):
    fixed = [
        # A 14 mm reveal covers the cut return and leaves room for the outer hinge sleeve.
        round_edges(block('Hinge jamb', (-.715,-.650,-1.083,-.996,-2.59,-1.624), collection, graphite), .013),
        round_edges(block('Latch jamb', (.438,.495,-1.075,-1.010,-2.59,-1.624), collection, graphite), .013)
    ]
    moving = [
        rod('Gate top rail', (-.552,-.991,-1.656), (.394,-.991,-1.656), .021, collection, brass)
    ]
    for z in (-2.335, -1.848):
        # Identical spindle axis, alternating stationary and mobile knuckles with end clearance.
        fixed.append(rod('Hinge carrier', (-.683,-1.04,z-.052), (-.62,-1.04,z-.052),
                         .017, collection, brass))
        fixed.append(rod('Lower knuckle', (-.62,-1.04,z-.077), (-.62,-1.04,z-.031),
                         .023, collection, brass))
        moving.append(rod('Pivot sleeve', (-.62,-1.04,z-.022), (-.62,-1.04,z+.028),
                          .021, collection, brass))
        moving.append(rod('Gate leaf strap', (-.62,-1.04,z+.003), (-.54,-1.04,z+.003),
                          .014, collection, brass))
    for z in (-1.928, -1.748):
        moving.append(rod('Pull mounting boss', (.314,-1.035,z), (.314,-1.102,z),
                          .018, collection, brass))
    moving.append(rod('Passenger pull', (.314,-1.102,-1.936), (.314,-1.102,-1.74),
                      .020, collection, graphite))
    assemble(shell, fixed)
    assemble(leaf, moving)


def set_opening(door, fraction):
    """0 shuts the guard. 1 parks it outside the local -Y boarding face."""
    f = max(0.0, min(1.0, float(fraction)))
    door.rotation_euler.z = math.radians(OPEN_DEGREES) * f*f*(3-2*f)


def fit_gondola_door(cabin, hinge, collection=None):
    """Fit one independent V02 shell. Call set_opening with a station-dwell fraction only."""
    if cabin.type != 'MESH' or cabin.parent is not hinge:
        raise ValueError('Pass a V02 source cabin attached to its existing upright hinge')
    basis = cabin.matrix_basis
    if any(abs(basis[r][c] - int(r == c)) > 1e-5 for r in range(4) for c in range(4)):
        raise ValueError('Expected fitted cabin geometry in hinge-local metres')
    collection = collection or cabin.users_collection[0]
    graphite = metal('Gondola | graphite door returns', (.105,.12,.122), .42, .53)
    brass = metal('Gondola | brushed hardware brass', (.39,.231,.091), .70, .35)

    # The original shell data can remain linked to the seven other gondolas.
    shell = bpy.data.objects.new('Temporary fitted shell', cabin.data.copy())
    leaf = bpy.data.objects.new('Gondola passenger gate', cabin.data.copy())
    collection.objects.link(shell)
    collection.objects.link(leaf)
    section(shell, ENTRY, 'DIFFERENCE', collection, graphite)
    finish_inner_lintel(shell.data)

    # The original lower apron sits below its raised passenger deck. Move its actual
    # curved, UV-mapped enamel panel to guard height, retaining the original seat behind.
    donor = (-.570,.409,-1.36,-.938,-3.39,-2.64)
    section(leaf, donor, 'INTERSECT', collection, graphite)
    for vertex in leaf.data.vertices:
        vertex.co.z = -2.54 + (vertex.co.z-donor[4]) * (.88 / (donor[5]-donor[4]))
    leaf.data.update()
    fit_hardware(shell, leaf, collection, graphite, brass)
    triangulate_caps(shell.data)
    triangulate_caps(leaf.data)
    cabin.data = shell.data
    bpy.data.objects.remove(shell, do_unlink=True)
    leaf.data.transform(Matrix.Translation(-AXIS))
    leaf.parent = hinge
    leaf.location = AXIS
    leaf['source'] = 'UV-mapped lower front panel from original V02 gondola at local -Y'
    threshold = block('Gondola entry sill', (-.658,.427,-1.067,-.152,FLOOR-.066,FLOOR),
                      collection, graphite)
    round_edges(threshold, .012)
    threshold.parent = hinge
    set_opening(leaf, 0)
    bpy.context.view_layer.update()
    return {'shell': cabin, 'door': leaf, 'sill': threshold, 'axis': tuple(AXIS),
            'open_degrees': OPEN_DEGREES, 'opening_width': .90, 'opening_height': 1.75,
            'clear_x_local': (-.50, .40), 'rough_cut_width': ENTRY[1]-ENTRY[0],
            'boarding_floor_local_z': FLOOR}
