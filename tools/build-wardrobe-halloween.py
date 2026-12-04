"""Fit three Halloween pieces to the day visitor's authored rest pose."""

from math import cos, pi, sin
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'assets/world-v1/wardrobe-halloween'
MASTER = ROOT / 'assets/production/world-v1/wardrobe-halloween'
FRONT = Vector((0, 1, 0))


def material(name, color, roughness=.55, metallic=0):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1)
    result.use_nodes = True
    shader = next(n for n in result.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metallic
    return result


def mesh_object(collection, name, vertices, faces, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    if mat:
        mesh.materials.append(mat)
    return obj


def collection(name):
    result = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(result)
    return result


def normalize_faces(obj, close_open_ends=False):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00001)
    if close_open_ends:
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()


def unwrap_flat_color(obj):
    if obj.data.uv_layers:
        return
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(island_margin=.02)
    bpy.ops.object.mode_set(mode='OBJECT')


def make_raven(source):
    result = collection('Raven eye mask')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(source))
    imported = set(bpy.data.objects) - before
    bpy.context.view_layer.update()
    for old in sorted(imported, key=lambda o: o.name):
        if old.type != 'MESH':
            continue
        copy = old.data.copy()
        copy.transform(old.matrix_world)
        # The original beak points toward -Y in Blender (glTF +Z). Fit the eye
        # openings to the visitor and shorten the rear cords to the scalp.
        for v in copy.vertices:
            x, y, z = v.co
            v.co = (x * .265, -.091 + y * .28, 1.564 + (z - .185) * .29)
        item = bpy.data.objects.new('Raven | ' + copy.materials[0].name, copy)
        result.objects.link(item)
        normalize_faces(item, close_open_ends='iron' in item.name)
        if 'iron' in item.name:
            item.modifiers.new('Export triangles', 'TRIANGULATE')
        unwrap_flat_color(item)
    for old in imported:
        bpy.data.objects.remove(old, do_unlink=True)
    return result


def beveled_prism(collection, name, outline, center_y, thickness, bevel, mat):
    n = len(outline)
    vertices = [(x, center_y + sign * thickness / 2, z) for sign in (-1, 1) for x, z in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, n * 2))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    obj = mesh_object(collection, name, vertices, faces, mat)
    normalize_faces(obj)
    modifier = obj.modifiers.new('Rounded foam edges', 'BEVEL')
    modifier.width, modifier.segments = bevel, 3
    obj.modifiers.new('Export triangles', 'TRIANGULATE')
    unwrap_flat_color(obj)
    return obj


def make_headband():
    result = collection('Foam dagger headband')
    plum = material('Cloth | blackcurrant', (.047, .018, .06), .89)
    foam = material('Foam | satin silver blue', (.32, .39, .49), .68)
    amber = material('Foam | honey guard', (.69, .235, .039), .6)
    tab = material('Foam | lavender grip', (.155, .05, .235), .75)
    vertices, faces = [], []
    count = 44
    for i in range(count + 1):
        a = -.28 + (pi + .56) * i / count
        for sign, side in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            # The headband drops just behind the visitor's temples.
            x = (.086 + sign * .0025) * cos(a)
            z = 1.636 + (.104 + sign * .0025) * sin(a)
            vertices.append((x, .015 + side * .008, z))
        if i:
            for j in range(4):
                a0, a1 = 4 * (i - 1) + j, 4 * (i - 1) + (j + 1) % 4
                faces.append((a0, a1, a1 + 4, a0 + 4))
    faces.extend([(0, 1, 2, 3), tuple(reversed(range(count * 4, count * 4 + 4)))])
    band = mesh_object(result, 'Curved fabric headband', vertices, faces, plum)
    normalize_faces(band)
    for face in band.data.polygons:
        face.use_smooth = True
    unwrap_flat_color(band)

    # A broad, rounded blade and a large coloured grip read as a costume prop.
    # The grip assembly connects to the crown; the other piece joins the band.
    base = Vector((.033, 1.732))
    axis = Vector((.79, .61)).normalized()
    side = Vector((-axis.y, axis.x))

    def part(name, profile, thick, bev, mat):
        outline = [tuple(base + u * axis + v * side) for u, v in profile]
        return beveled_prism(result, name, outline, .015, thick, bev, mat)

    part('Foam blade with rounded clip', [(-.091, -.013), (.023, -.017), (.026, .017),
         (-.053, .018), (-.082, .010), (-.103, -.006)], .019, .004, foam)
    part('Gold toy guard', [(.020, -.026), (.034, -.028), (.037, .026), (.019, .023)], .029, .004, amber)
    part('Purple toy grip', [(.031, -.012), (.114, -.015), (.123, -.008), (.123, .008),
         (.113, .014), (.032, .012)], .023, .004, tab)
    part('Grip end cap', [(.111, -.016), (.125, -.012), (.129, .008), (.117, .017)], .026, .0028, amber)
    return result


def make_facepaint(body_source=ROOT / 'assets/world-v1/day-visitor/player.glb', mesh_name='VisitorBody',
                   width=1.0, height=0.0):
    result = collection('Ghost moon makeup')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(body_source))
    body = bpy.data.objects[mesh_name]
    rig = next(o for o in set(bpy.data.objects) - before if o.type == 'ARMATURE')
    rig.animation_data_clear()
    for bone in rig.pose.bones:
        bone.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    tree = BVHTree.FromObject(body, depsgraph)
    transform = body.matrix_world.copy()
    inverse = transform.inverted()
    bruise = material('Makeup | plum', (.073, .014, .097), .83)
    ash = material('Makeup | moon chalk', (.76, .67, .61), .83)
    glint = material('Makeup | copper', (.46, .128, .043), .81)

    def decal(name, outline, mat):
        silhouette = [Vector((x * width, z + height, 0)) for x, z in outline]
        faces = [tuple(triangle) for triangle in tessellate_polygon([silhouette])]
        # Subdividing before projection keeps long diagonal strokes on the
        # sculpted cheeks at grazing angles.
        obj = mesh_object(result, name, silhouette, faces, mat)
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=4, use_grid_fill=True, use_single_edge=True)
        for v in bm.verts:
            x, z = v.co.xy
            hit, normal, _, _ = tree.ray_cast(inverse @ Vector((x, -0.9, z)), inverse.to_3x3() @ FRONT)
            if hit is None:
                bm.free()
                raise RuntimeError(f'Face paint extends past the face: {name} at {x:.4f}, {z:.4f}')
            face = transform @ hit
            v.co = face + Vector((0, -.00115, 0))
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(obj.data)
        bm.free()
        for face in obj.data.polygons:
            face.use_smooth = True
        return obj

    for sign in (-1, 1):
        sign_name = 'left' if sign < 0 else 'right'
        decal('Ghost tear ' + sign_name, [(sign*x,z) for x,z in [(.020, 1.562), (.029,1.568),
              (.046,1.565), (.055,1.573), (.047,1.548), (.039,1.527), (.028,1.547)]], bruise)
        decal('Ivory tear seam ' + sign_name, [(sign*x,z) for x,z in [(.018,1.548),(.025,1.546),(.023,1.538),(.018,1.540)]], ash)
        decal('Smile edge ' + sign_name, [(sign*x,z) for x,z in [(.024,1.507),(.046,1.516),
              (.055,1.533),(.051,1.523),(.030,1.512)]], bruise)
        for i in range(2):
            x, z = .054 + .010*i, 1.547 + .008*i
            decal('Copper stitch ' + sign_name + str(i), [(sign*x,z-.002),(sign*(x+.003),z-.001),
                  (sign*(x-.001),z+.005),(sign*(x-.004),z+.004)], glint)
    decal('Ivory moon', [(-.011,1.632),(-.003,1.640),(.007,1.642),(.003,1.637),
          (.001,1.632),(.004,1.627),(.009,1.626),(.002,1.620),(-.006,1.620),(-.011,1.625)], ash)
    for old in set(bpy.data.objects) - before - set(result.objects):
        bpy.data.objects.remove(old, do_unlink=True)
    for mat in (bruise, ash, glint):
        pieces = [piece for piece in result.objects if piece.data.materials[0] == mat]
        bpy.ops.object.select_all(action='DESELECT')
        for piece in pieces:
            piece.select_set(True)
        bpy.context.view_layer.objects.active = pieces[0]
        bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        obj.name = mat.name
        unwrap_flat_color(obj)
    return result


def export_part(name, part):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in part.objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / (name + '.glb')), export_format='GLB',
                             use_selection=True, export_apply=True)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in part.objects:
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        evaluated.to_mesh_clear()
    print(f'{name}: {total} triangles, {len(part.objects)} meshes')


def refit_source_piece(name, dimensions, offset):
    """Bake the fitting to the new neutral head while retaining the authored UVs."""
    result = collection(name)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(OUTPUT / (name + '.glb')))
    imported = set(bpy.data.objects) - before
    bpy.context.view_layer.update()
    for source in sorted(imported, key=lambda obj: obj.name):
        if source.type != 'MESH':
            continue
        mesh = source.data.copy()
        mesh.transform(source.matrix_world)
        for vertex in mesh.vertices:
            co = vertex.co
            co.x = co.x * dimensions[0] + offset[0]
            co.y = co.y * dimensions[1] + offset[1]
            co.z = (co.z - 1.62) * dimensions[2] + 1.62 + offset[2]
        mesh.update()
        result.objects.link(bpy.data.objects.new(source.name, mesh))
    for source in imported:
        bpy.data.objects.remove(source, do_unlink=True)
    return result


def build_female(body_source):
    parts = {
        'raven-mask-female': refit_source_piece('raven-mask', (.84, 1, 1), (0, .004, .039)),
        'foam-blade-female': refit_source_piece('foam-blade', (.95, 1.02, 1), (0, .006, -.007)),
        'ghost-paint-female': make_facepaint(body_source, mesh_name='VisitorFace', width=.83, height=.003),
    }
    for name, part in parts.items():
        export_part(name, part)
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(MASTER / 'female-fit.blend'))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    MASTER.mkdir(parents=True, exist_ok=True)
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if args and args[0] == '--female':
        build_female(Path(args[1]))
        return
    source = Path(args[0]) if args else MASTER / 'raven-source.glb'
    parts = {'raven-mask': make_raven(source), 'foam-blade': make_headband(), 'ghost-paint': make_facepaint()}
    for key, part in parts.items():
        export_part(key, part)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(MASTER / 'editable.blend'))


if __name__ == '__main__':
    main()
