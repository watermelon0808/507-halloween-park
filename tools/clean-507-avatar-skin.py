"""Clean the two intake rig candidates before their local browser export."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector


def clean_mesh(obj):
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.remove_doubles(mesh, verts=list(mesh.verts), dist=0.0000003)
    bmesh.ops.delete(mesh, geom=[face for face in mesh.faces if face.calc_area() < 1e-10], context='FACES')
    bmesh.ops.delete(mesh, geom=[edge for edge in mesh.edges if not edge.link_faces], context='EDGES')
    bmesh.ops.delete(mesh, geom=[vert for vert in mesh.verts if not vert.link_edges], context='VERTS')
    deform = mesh.verts.layers.deform.active
    for vert in mesh.verts:
        weights = vert[deform]
        kept = sorted(weights.items(), key=lambda row: row[1], reverse=True)[:4]
        total = sum(value for _, value in kept)
        if total <= 1e-8:
            raise ValueError(f'Unweighted mesh vertex on {obj.name}')
        weights.clear()
        for joint, value in kept:
            weights[joint] = value / total

    uv = mesh.loops.layers.uv.active
    for face in mesh.faces:
        loops = list(face.loops)
        a, b, c = [loop[uv].uv.copy() for loop in loops]
        u, v = b-a, c-a
        if abs(u.x*v.y-u.y*v.x)>=2e-12:
            continue
        if u.length < 0.00002:
            b = a + Vector((0.00002 if a.x < .5 else -0.00002, 0))
            loops[1][uv].uv = b
            u = b-a
        perpendicular = Vector((-u.y,u.x)).normalized()*0.00002
        replacement = c + perpendicular
        if not all(0 <= coordinate <= 1 for coordinate in replacement):
            replacement = c-perpendicular
        loops[2][uv].uv = replacement

    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.update()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('target', type=Path)
    target = parser.parse_args(sys.argv[sys.argv.index('--')+1:]).target
    for item in bpy.context.scene.objects:
        if item.type == 'MESH' and item.vertex_groups:
            clean_mesh(item)
    bpy.context.view_layer.update()
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(target.with_suffix('.blend')), compress=True)
    if bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', export_animations=False,
                                 export_image_format='WEBP', export_image_quality=87) != {'FINISHED'}:
        raise RuntimeError(f'GLB export failed for {target}')
    print(json.dumps({'file': str(target), 'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
                      'bytes': target.stat().st_size}))
