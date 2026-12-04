"""Build the six park slimes from the director's delivered Alchemist mesh."""

from pathlib import Path
import hashlib
import json
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[1]
AUTHORING = ROOT / 'assets/production/world-v1/slime-cast'
RUNTIME = ROOT / 'assets/world-v1/slime-cast'
SOURCE = AUTHORING / 'source-alchemist.glb'

# Hue, saturation gain and exposure for the pigmented gel, leaving cloth,
# leather and fittings on the original Alchemist colour atlas.
PALETTES = {
    'alchemist': None,
    'fire': (.043, 1.30, 1.07),
    'water': (.535, 1.23, .87),
    'bolt': (.139, 1.52, 1.08),
    'ice': (.562, .78, 1.20),
    'shadow': (.824, 1.11, .58),
}

# z (height), x/z body scale, height scale and roll in degrees. The neutral
# ground socket stays at zero and the jump comes from the existing movement code.
CLIPS = {
    'Idle': [(0, 0, 1, 1, 0), (19, 0, 1.022, .976, 1.5), (39, 0, .99, 1.015, -1.2), (60, 0, 1, 1, 0)],
    'Hop': [(0, 0, 1, 1, 0), (4, 0, 1.10, .85, -3), (8, .095, .92, 1.12, 3), (13, .145, .97, 1.05, 1), (18, .055, 1.02, .98, -2), (21, 0, 1.115, .84, 0), (27, 0, 1, 1, 0)],
    'Air': [(0, 0, .95, 1.065, -1), (10, 0, .97, 1.035, 2), (20, 0, .95, 1.065, -1)],
    'Ride': [(0, 0, 1.08, .87, 0), (15, .010, 1.063, .9, 2), (30, 0, 1.08, .87, 0)],
    'Nod': [(0, 0, 1, 1, 0), (8, 0, 1.045, .94, 11), (16, .034, .98, 1.03, -4), (28, 0, 1, 1, 0)],
}


def recolour(image, name, palette):
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgba = pixels.reshape(-1, 4)
    red, green, blue = rgba[:, :3].T
    value = rgba[:, :3].max(axis=1)
    minimum = rgba[:, :3].min(axis=1)
    saturation = (value - minimum) / np.maximum(.001, value)
    mask = np.clip((blue - green - .024) * 13, 0, 1)
    mask *= np.clip((red - green * .93 + .014) * 16, 0, 1)
    mask *= np.clip((saturation - .20) * 8, 0, 1)
    mask *= np.clip((value - .11) * 7, 0, 1)

    hue, chroma, intensity = palette
    sv = np.clip(saturation * chroma, 0, .91)
    vv = np.clip(value * intensity, 0, 1)
    phase = (hue * 6 + np.array([5, 3, 1])) % 6
    ramp = np.clip(np.minimum(phase, 4 - phase), 0, 1)
    target = vv[:, None] * (1 - sv[:, None] * ramp[None, :])
    rgba[:, :3] += (target - rgba[:, :3]) * mask[:, None]

    atlas = bpy.data.images.new('Alchemist colour · ' + name, width=width, height=height, alpha=False)
    atlas.colorspace_settings.name = 'sRGB'
    atlas.pixels.foreach_set(pixels)
    atlas.update()
    # glTF embeds the edited atlas. Keep its colour metadata and the untouched
    # reference separately as part of the editable package.
    atlas.pack()
    return atlas


def setup(source):
    mesh = source.data
    coords = [v.co.copy() for v in mesh.vertices]
    center = Vector(((min(v.x for v in coords) + max(v.x for v in coords)) / 2,
                     (min(v.y for v in coords) + max(v.y for v in coords)) / 2,
                     min(v.z for v in coords)))
    # Rotate the donor once so the face looks down glTF local -Z.
    height = max(v.z for v in coords) - center.z
    mesh.transform(Matrix.Scale(1.096 / height, 4) @ Matrix.Rotation(math.pi / 2, 4, 'Z') @ Matrix.Translation(-center))
    work = bmesh.new()
    work.from_mesh(mesh)
    bmesh.ops.remove_doubles(work, verts=list(work.verts), dist=.00001)
    for edge in work.edges:
        if len(edge.link_faces) > 2:
            excess = sorted(edge.link_faces, key=lambda face: face.calc_area())[:-2]
            bmesh.ops.delete(work, geom=excess, context='FACES_ONLY')

    bag_overlap = Vector((-.096687, -.404453, .421319))
    for face in work.faces:
        if (face.calc_center_median() - bag_overlap).length < .00045:
            bmesh.ops.delete(work, geom=[face], context='FACES_ONLY')
            break
    bmesh.ops.delete(work, geom=[edge for edge in work.edges if edge.is_wire], context='EDGES')

    # The old reconstructed mesh includes tiny unsupported fragments next to
    # the hat and the satchel. Neither fragment contributes to the silhouette.
    unsettled = set(work.verts)
    while unsettled:
        seed = unsettled.pop()
        island = {seed}
        frontier = [seed]
        while frontier:
            vertex = frontier.pop()
            for edge in vertex.link_edges:
                neighbour = edge.other_vert(vertex)
                if neighbour in unsettled:
                    unsettled.remove(neighbour)
                    island.add(neighbour)
                    frontier.append(neighbour)
        island_center = sum((vertex.co for vertex in island), Vector()) / len(island)
        if len(island) in (6, 27) or len(island) < 18 and (island_center - Vector((-.165, .353, .256))).length < .035:
            bmesh.ops.delete(work, geom=list(island), context='VERTS')
    bmesh.ops.delete(work, geom=[vertex for vertex in work.verts if not vertex.link_edges], context='VERTS')
    bmesh.ops.recalc_face_normals(work, faces=list(work.faces))
    work.to_mesh(mesh)
    work.free()
    source.matrix_world = Matrix.Identity(4)
    source.name = 'Alchemist shell'
    mat = source.data.materials[0]
    bsdf = next(node for node in mat.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = .53
    bsdf.inputs['Coat Weight'].default_value = .16
    bsdf.inputs['Coat Roughness'].default_value = .3
    return mat


def animate(root, prefix):
    for name, keys in CLIPS.items():
        for frame, rise, width, height, lean in keys:
            root.location.z = rise
            root.scale = (width, width, height)
            root.rotation_euler.x = math.radians(lean)
            for prop in ('location', 'scale', 'rotation_euler'):
                root.keyframe_insert(prop, frame=frame)
        action = root.animation_data.action
        action.name = f'{prefix}_{name}'
        track = root.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, action)
        track.mute = True
        root.animation_data.action = None
    root.location.z = 0
    root.scale = (1, 1, 1)
    root.rotation_euler.x = 0


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.frame_start = 0
    bpy.ops.import_scene.gltf(filepath=str(SOURCE))
    source, = [obj for obj in scene.objects if obj.type == 'MESH']
    source.data.transform(source.matrix_world)
    source_mat = setup(source)
    source_image = next(node.image for node in source_mat.node_tree.nodes if node.type == 'TEX_IMAGE' and node.image)
    export = []
    for index, (name, palette) in enumerate(PALETTES.items()):
        collection = bpy.data.collections.new('史莱姆 · ' + name)
        scene.collection.children.link(collection)
        motion = bpy.data.objects.new('SlimeMotion_' + name, None)
        collection.objects.link(motion)
        character = source.copy()
        collection.objects.link(character)
        character.name = 'Gelled Alchemist · ' + name
        character.parent = motion
        character.material_slots[0].link = 'OBJECT'
        material = source_mat.copy()
        material.name = f'Alchemist atlas · {name}'
        character.material_slots[0].material = material
        if palette:
            for node in material.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and node.image == source_image:
                    node.image = recolour(source_image, name, palette)
        animate(motion, name)
        bpy.ops.object.select_all(action='DESELECT')
        motion.select_set(True)
        character.select_set(True)
        bpy.context.view_layer.objects.active = motion
        path = RUNTIME / f'slime-{name}.glb'
        bpy.ops.export_scene.gltf(filepath=str(path), use_selection=True, export_format='GLB',
                                 export_animation_mode='NLA_TRACKS', export_frame_range=False,
                                 export_image_format='JPEG', export_jpeg_quality=92)
        motion.location.x = (index - 2.5) * 1.5
        export.append({'id': 'slime-' + name, 'file': path.name, 'bytes': path.stat().st_size,
                       'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
    bpy.data.objects.remove(source, do_unlink=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(AUTHORING / 'slime-cast.blend'))
    receipt = {'sourceSHA256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
               'source': 'DeepSeek NPC kit / glb/npc_slime_final.glb, project-provided Tripo derivative',
               'trianglesPerSlime': sum(len(p.vertices) - 2 for p in bpy.data.objects['Gelled Alchemist · alchemist'].data.polygons),
               'atlas': list(source_image.size), 'animations': list(CLIPS), 'assets': export}
    (RUNTIME / 'layout.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
