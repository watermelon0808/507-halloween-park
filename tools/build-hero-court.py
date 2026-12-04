"""Prepare the supplied masked hero as a textured, static park landmark."""
import json
import sys
from pathlib import Path

import bpy
from mathutils import Vector


source, runtime, review, qa_dir = map(Path, sys.argv[sys.argv.index("--") + 1:])
review.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
imported, = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"
             and any(modifier.type == "ARMATURE" for modifier in obj.modifiers)]
rig, = [obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE"]
original_faces = len(imported.data.polygons)

# The supplied Wave skin deforms the upper sleeve and pack seams. The bind
# pose keeps the source silhouette for the static monument.
rig.data.pose_position = "REST"
bpy.context.view_layer.update()
evaluated = imported.evaluated_get(bpy.context.evaluated_depsgraph_get())
posed = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True,
                                       depsgraph=bpy.context.evaluated_depsgraph_get())
hero = bpy.data.objects.new("Hero court monument", posed)
bpy.context.scene.collection.objects.link(hero)
hero.matrix_world = imported.matrix_world.copy()
for obj in tuple(bpy.context.selected_objects):
    obj.select_set(False)
for obj in tuple(bpy.context.scene.objects):
    if obj != hero:
        bpy.data.objects.remove(obj, do_unlink=True)
bpy.context.view_layer.objects.active = hero
hero.select_set(True)

# Preserve the existing UV atlas and the recognizable hand/cape silhouette.
simplifier = hero.modifiers.new("Web landmark triangle budget", "DECIMATE")
simplifier.ratio = 110000 / original_faces
bpy.ops.object.modifier_apply(modifier=simplifier.name)
bpy.context.view_layer.update()
corners = [hero.matrix_world @ Vector(p) for p in hero.bound_box]
minimum, maximum = (Vector([operation(p[i] for p in corners) for i in range(3)]) for operation in (min, max))
base_center = (minimum + maximum) * .5
base_center.z = minimum.z
height = maximum.z - minimum.z
assert height > 0 and len(hero.data.uv_layers)
hero.location -= base_center
hero.location *= 13 / height
hero.scale *= 13 / height
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
hero.data.calc_loop_triangles()

runtime.parent.mkdir(parents=True, exist_ok=True)
for material in hero.data.materials:
    for node in material.node_tree.nodes:
        if node.type == "TEX_IMAGE" and max(node.image.size) > 2048:
            ratio = 2048 / max(node.image.size)
            node.image.scale(*(max(1, round(dimension * ratio)) for dimension in node.image.size))
            node.image.pack()
bpy.ops.export_scene.gltf(filepath=str(runtime), export_format="GLB", use_selection=True, export_yup=True,
                          export_animations=False, export_image_format="JPEG", export_jpeg_quality=93)

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 850, 980, 100
scene.world = bpy.data.worlds.new("Court twilight")
scene.world.use_nodes = True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value = (.13, .18, .32, 1)
scene.world.node_tree.nodes.get("Background").inputs[1].default_value = .55

def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()

def area(name, point, color, power, size):
    light = bpy.data.lights.new(name, "AREA")
    light.energy, light.color, light.shape, light.size = power, color, "DISK", size
    obj = bpy.data.objects.new(name, light)
    scene.collection.objects.link(obj)
    obj.location = point
    aim(obj, (0, 0, 7))

area("Warm plaza key", (9, -12, 14), (1, .75, .53), 4800, 10)
area("Cool rim", (-7, 8, 13), (.46, .64, 1), 6500, 8)
area("Front fill", (-7, -6, 7), (.74, .79, 1), 1200, 8)
camera = bpy.data.objects.new("Monument review camera", bpy.data.cameras.new("Monument review camera"))
scene.collection.objects.link(camera)
scene.camera, camera.data.lens = camera, 48
for name, point in (("front", (3, -22, 7)), ("back-three-quarter", (-14, 16, 9))):
    camera.location = point
    aim(camera, (0, 0, 6.5))
    scene.render.filepath = str(review / ("hero-" + name + ".png"))
    bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(review / "hero-monument.blend"))

sys.path.insert(0, str(qa_dir))
import qa_check

quality = qa_check.run(objects=[hero.name], profile="render", max_tris=40000)
(review / "hero-geometry.json").write_text(json.dumps({
    "originalFaces": original_faces, "faces": len(hero.data.polygons), "triangles": len(hero.data.loop_triangles),
    "atlasMaterials": len(hero.data.materials), "dimensions": tuple(hero.dimensions), "runtimeBytes": runtime.stat().st_size,
    "qa": quality,
}, indent=2), encoding="utf-8")
