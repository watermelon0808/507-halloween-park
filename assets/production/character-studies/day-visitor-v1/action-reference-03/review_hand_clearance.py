"""Reimport the shipped GLB, sample contact with the real broom and render the hands."""
import argparse
import json
import math
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Matrix, Vector


HERE = Path(__file__).resolve().parent
SOURCE = next(parent for parent in HERE.parents if (parent / "package.json").is_file())
AUTHOR = runpy.run_path(str(HERE / "build_hand_clearance.py"))
Geometry, stable_broom = AUTHOR["GripGeometry"], AUTHOR["rest_broom"]


def select_action(rig, broom, name):
    action = bpy.data.actions[name]
    rig.animation_data.action = action
    rig.animation_data.action_slot = next(slot for slot in action.slots if slot.name_display == rig.name)
    broom.animation_data.action = None
    if name == "broom":
        stable_broom(broom)
    else:
        broom.animation_data.action = action
        broom.animation_data.action_slot = next(slot for slot in action.slots if slot.name_display == broom.name)
    return action.frame_range


def sample_still(scene, frames, phase):
    first, last = frames
    t = first + (last - first) * phase
    scene.frame_set(math.floor(t), subframe=t % 1)
    bpy.context.view_layer.update()


def verify(scene, rig, broom, geometry, destination, rate, selected, start_phase, end_phase):
    summary = {}
    for name in selected:
        length = select_action(rig, broom, name)
        samples = round((length[1]-length[0]) * rate / scene.render.fps)
        frames = 0
        worst = {}
        for i in range(samples + 1):
            phase = i / samples
            if not start_phase <= phase <= end_phase:
                continue
            if name == "mount" and phase < broom["mountVisiblePhase"]:
                continue
            if name == "land" and phase > broom["landHiddenPhase"]:
                continue
            sample_still(scene, length, phase)
            frames += 1
            for part in geometry.parts:
                hits = geometry.contacts(part, geometry.evaluated(part), target=0.)
                for hit in hits:
                    gap, _normal, _face, _slot, group = hit
                    depth = -gap * 1000
                    prior = worst.get(group)
                    if prior is None or depth > prior["depthMm"]:
                        worst[group] = {"phase": phase, "depthMm": depth}
        maximum = max((record["depthMm"] for record in worst.values()), default=0.)
        summary[name] = {"visibleFrames": frames, "peakMm": maximum, "perBone": worst}
        peak = max(worst, key=lambda k: worst[k]["depthMm"]) if worst else None
        print(name, frames, maximum, peak, worst.get(peak), flush=True)
    (destination / "reimported-hand-contact.json").write_text(
        json.dumps({"samplesPerSecond": rate, "clips": summary}, indent=2), encoding="utf-8")


def render(scene, rig, broom, destination):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 640, 490
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("Contact studio")
    world.use_nodes = True
    background = next(node for node in world.node_tree.nodes if node.type == "BACKGROUND")
    background.inputs["Color"].default_value = (.22, .26, .32, 1)
    background.inputs["Strength"].default_value = .52
    scene.world = world
    camera = bpy.data.objects.new("Contact review", bpy.data.cameras.new("Contact review"))
    scene.collection.objects.link(camera)
    camera.data.type, camera.data.ortho_scale = "ORTHO", .335
    scene.camera = camera
    for name, position, energy, color in (("Key", (-3.2, -4.0, 4), 390, (1, .94, .85)),
                                         ("Fill", (2.9, -.9, 2.2), 270, (.79, .87, 1)),
                                         ("Rim", (.3, 2.4, 3.8), 195, (.90, .95, 1))):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.color, light.size = energy, color, 3
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.location = position
        obj.rotation_euler = (Vector((0, -.25, .9)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    for name, phase, side, label in (
        ("mount", .25, "R", "01-right-catch"),
        ("mount", .695, "L", "02-left-seat"),
        ("broom", .5, "R", "03-right-steady"),
        ("broom", .5, "L", "04-left-steady"),
        ("land", .357, "L", "05-left-release"),
        ("land", .778166, "R", "06-right-release"),
    ):
        frames = select_action(rig, broom, name)
        sample_still(scene, frames, phase)
        hand = rig.pose.bones["Hand_" + side]
        aim = rig.matrix_world @ hand.head.lerp(hand.tail, .76)
        sign = -1 if side == "R" else 1
        camera.location = aim + Vector((sign, -.61, .26))
        camera.rotation_euler = (aim - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(destination / (label + ".png"))
        bpy.ops.render.render(write_still=True)


def main():
    args = argparse.ArgumentParser()
    args.add_argument("character", type=Path)
    args.add_argument("output", type=Path)
    args.add_argument("--rate", type=int, default=240)
    args.add_argument("--clip", choices=AUTHOR["GRIP_CLIPS"])
    args.add_argument("--start-phase", type=float, default=0.)
    args.add_argument("--end-phase", type=float, default=1.)
    args.add_argument("--renders", action="store_true")
    args.add_argument("--renders-only", action="store_true")
    options = args.parse_args(sys.argv[sys.argv.index("--") + 1:])
    options.output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(options.character.resolve()))
    scene = bpy.context.scene
    scene.render.fps = 24
    rig = bpy.data.objects["VisitorRig"]
    broom = bpy.data.objects["VisitorBroomMotion"]
    arms = bpy.data.objects["VisitorArms"]
    bpy.ops.import_scene.gltf(filepath=str(SOURCE / "assets" / "park" / "broom-v1.glb"))
    model = bpy.data.objects["BROOM_MODEL"]
    model.parent = broom
    model.matrix_parent_inverse = Matrix.Identity(4)
    model.matrix_basis = Matrix.Identity(4)
    sample_still(scene, select_action(rig, broom, "broom"), 0.)
    if not options.renders_only:
        clips = (options.clip,) if options.clip else AUTHOR["GRIP_CLIPS"]
        verify(scene, rig, broom, Geometry(rig, arms, broom), options.output, options.rate,
               clips, options.start_phase, options.end_phase)
    if options.renders or options.renders_only:
        render(scene, rig, broom, options.output)


if __name__ == "__main__":
    main()
