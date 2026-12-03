"""Render the actual Stage A GLBs at neutral studio settings."""
from pathlib import Path

import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parent


def target(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def light(name, position, power, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    target(obj, (0, 0, 1.25))


def render(name):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / (name + ".glb")))
    scene = bpy.context.scene
    body = next(obj for obj in scene.objects if obj.type == "MESH" and obj.data.shape_keys and
                "ChinWidth" in obj.data.shape_keys.key_blocks)
    height = max((body.matrix_world @ Vector(point)).z for point in body.bound_box)
    world = bpy.data.worlds.new("Neutral studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (.12, .15, .2, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = .55
    scene.world = world
    light("Key", (-2.7, -3.8, 3.5), 620, 4.2)
    light("Fill", (2.8, -2.5, 2.5), 340, 3.5)
    light("Rim", (0, 2, 3.2), 490, 3.2)
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Neutral lens"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "AgX"
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    visual = ROOT / "visual"
    visual.mkdir(exist_ok=True)
    for label, pos, point, scale, resolution in [
        ("front", (0, -4.1, height * .5), (0, 0, height * .5), height * 1.18, (580, 760)),
        ("side", (4.1, 0, height * .5), (0, 0, height * .5), height * 1.18, (580, 760)),
        ("back", (0, 4.1, height * .5), (0, 0, height * .5), height * 1.18, (580, 760)),
        ("face", (.58, -2.4, height * .918), (0, 0, height * .918), .42, (580, 580)),
    ]:
        camera.location = pos
        target(camera, point)
        camera.data.ortho_scale = scale
        scene.render.resolution_x, scene.render.resolution_y = resolution
        scene.render.filepath = str(visual / (name + "-" + label + ".png"))
        bpy.ops.render.render(write_still=True)


for variant in ("male", "female"):
    render(variant)
