"""Save a useful editing view without filtering either season out of the runtime export."""
from pathlib import Path
import bpy
from mathutils import Vector

def prepare(master):
    switches=bpy.data.texts.get('507 | switch gate season.py') or bpy.data.texts.new('507 | switch gate season.py')
    switches.clear()
    switches.write('''# Run this text in Blender; change the line below to "night" for the festival set.
import bpy
mode = "day"
for node in bpy.context.scene.objects:
    season = node.get("season")
    if season in ("day", "night"):
        node.hide_set(season != mode)
        node.hide_render = season != mode
for material in bpy.data.materials:
    if not material.get("night_glow"):
        continue
    shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Emission Strength"].default_value = material.get("night_emissive_strength", 1) if mode == "night" else 0
''')
    for ob in bpy.context.scene.objects:
        if ob.get('season')=='night':
            ob.hide_set(True);ob.hide_render=True
    for mat in bpy.data.materials:
        if mat.get('night_glow'):
            shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
            shader.inputs['Emission Strength'].default_value=0
    for area in (a for screen in bpy.data.screens for a in screen.areas if a.type=='VIEW_3D'):
        space=area.spaces.active
        space.region_3d.view_location=(0,-25.8,15.50)
        space.region_3d.view_distance=60
        space.region_3d.view_rotation=Vector((-18,55,-9)).to_track_quat('-Z','Y')
        space.shading.color_type='MATERIAL'
        space.overlay.show_overlays=False
    bpy.context.scene['editing_view']='Day pennants visible on open. Embedded text offers day/night inspection. The GLB includes both seasons.'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(master),compress=True)

if __name__=='__main__':prepare(Path(bpy.data.filepath))

