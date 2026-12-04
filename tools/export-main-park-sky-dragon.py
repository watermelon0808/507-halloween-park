"""Export the authored dragon only. Run with the isles-and-dragon .blend open.

blender -b <source.blend> --python-exit-code 1 -P export-main-park-sky-dragon.py
"""
from pathlib import Path

import bpy


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'assets' / 'world-v1' / 'main-park-skyline' / 'sky-dragon.glb'
dragon = bpy.data.objects.get('DressingDragon')
if dragon is None or not all(bpy.data.objects.get('DressingDragonWing' + wing) for wing in ('L', 'R')):
    raise RuntimeError('The reviewed dragon and both wing pivots are required')

bpy.ops.object.select_all(action='DESELECT')
dragon.location = (0, 0, 0)
parts = [dragon, *dragon.children_recursive]
for obj in parts:
    obj.select_set(True)
triangles = sum(len(obj.data.loop_triangles) for obj in parts if obj.type == 'MESH')
if not 10_000 <= triangles <= 15_000:
    raise RuntimeError(f'Unexpected triangle count: {triangles}')

result = bpy.ops.export_scene.gltf(
    filepath=str(OUTPUT), export_format='GLB', use_selection=True,
    export_extras=True, export_animations=False,
)
if 'FINISHED' not in result or not OUTPUT.is_file():
    raise RuntimeError('Dragon export did not finish')
print(f'Dragon: {triangles} triangles, {OUTPUT.stat().st_size} bytes')
