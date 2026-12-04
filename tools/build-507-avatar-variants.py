"""Derive a locally supplied rigged model without changing its source. Run in Blender."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import bpy


def triangles(mesh):
    return sum(len(face.vertices) - 2 for face in mesh.polygons)


def run(source, target, max_triangles):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if bpy.ops.import_scene.gltf(filepath=str(source)) != {'FINISHED'}:
        raise ValueError(f'Failed to import {source}')
    meshes = [item for item in bpy.context.scene.objects if item.type == 'MESH']
    rigs = [item for item in bpy.context.scene.objects if item.type == 'ARMATURE']
    if not meshes or not rigs:
        raise ValueError('The supplied model does not have a skinned character rig')
    for item in [*meshes, *rigs]:
        item.animation_data_clear()
    total = sum(triangles(item.data) for item in meshes)
    if max_triangles and total > max_triangles:
        ratio = max_triangles / total
        for item in meshes:
            if triangles(item.data) < 128:
                continue
            reducer = item.modifiers.new('Runtime geometry budget', 'DECIMATE')
            reducer.ratio = ratio
            reducer.use_collapse_triangulate = True
            with bpy.context.temp_override(object=item, active_object=item):
                if bpy.ops.object.modifier_apply(modifier=reducer.name) != {'FINISHED'}:
                    raise RuntimeError(f'Failed to simplify {item.name}')
    bpy.context.view_layer.update()
    target.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    bpy.context.scene['avatar_source_filename'] = source.name
    bpy.context.scene['avatar_source_sha256'] = digest
    bpy.ops.wm.save_as_mainfile(filepath=str(target.with_suffix('.blend')))
    if bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB',
                                 export_animations=False, export_image_format='WEBP',
                                 export_image_quality=87, export_all_influences=False) != {'FINISHED'}:
        raise RuntimeError('Failed to export the runtime avatar')
    print(json.dumps(dict(file=str(target), source=source.name, sourceSha256=digest,
                          triangles=sum(triangles(item.data) for item in meshes),
                          originalTriangles=total, bytes=target.stat().st_size,
                          sha256=hashlib.sha256(target.read_bytes()).hexdigest(),
                          boneCounts=[len(rig.data.bones) for rig in rigs]), ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    parser.add_argument('target', type=Path)
    parser.add_argument('--triangles', type=int, default=0)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    run(args.source, args.target, args.triangles)
