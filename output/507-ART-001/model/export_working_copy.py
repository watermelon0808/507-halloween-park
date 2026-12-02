"""Run in background Blender on a saved candidate or hand-edited copy. Requires a new destination."""
from pathlib import Path
import bpy,sys
dest=Path(sys.argv[sys.argv.index('--')+1]).resolve()
if dest.exists():raise FileExistsError(dest)
for obj in bpy.context.scene.objects:
    if obj.get('season') in ('day','night'):
        obj.hide_set(False);obj.hide_render=False
for mat in bpy.data.materials:
    if mat.get('night_glow'):
        shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        shader.inputs['Emission Strength'].default_value=1
status=bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',export_extras=True,export_cameras=False,export_lights=False)
if status!={'FINISHED'}:raise RuntimeError(status)

