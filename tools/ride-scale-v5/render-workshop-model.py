"""Produce three neutral PBR inspection views of a real model in a clean background process."""
import argparse
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector


def setup_input(path):
    if path.suffix.lower()==".blend":
        bpy.ops.wm.open_mainfile(filepath=str(path),load_ui=False,use_scripts=False)
    elif path.suffix.lower()==".glb":
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path),import_pack_images=True)
    else:
        raise ValueError("expected a .blend or .glb")
    scene=bpy.context.scene
    for obj in list(scene.objects):
        if obj.type in ("LIGHT","CAMERA"):
            obj.hide_render=True
    return scene


def main():
    p=argparse.ArgumentParser()
    p.add_argument("source",type=Path)
    p.add_argument("--out",required=True,type=Path)
    p.add_argument("--size",type=int,default=768)
    p.add_argument("--samples",type=int,default=9)
    p.add_argument("--front-yaw",type=float,default=0)
    p.add_argument("--views",nargs="+",choices=("front","back","three-quarter"),
                   default=("front","back","three-quarter"))
    args=p.parse_args(sys.argv[sys.argv.index("--")+1:])
    if not bpy.app.background or not (128<=args.size<=2048) or not (1<=args.samples<=64):
        p.error("use a separate background process with sensible review resolution")
    scene=setup_input(args.source.resolve(strict=True))
    target=[ob for ob in scene.objects if ob.type=="MESH" and not ob.hide_render]
    if not target:
        raise ValueError("no renderable mesh in this input")
    corners=[obj.matrix_world @ Vector(p) for obj in target for p in obj.bound_box]
    lo=Vector(map(min,zip(*corners)))
    hi=Vector(map(max,zip(*corners)))
    center=(lo+hi)*.5
    span=max(hi-lo)
    if span<.000001:
        raise ValueError("zero-sized model")
    scene.render.engine="CYCLES"
    scene.cycles.samples=args.samples
    scene.cycles.use_denoising=True
    scene.cycles.transparent_max_bounces=8
    scene.render.resolution_x=scene.render.resolution_y=args.size
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="PNG"
    scene.render.image_settings.color_mode="RGB"
    scene.render.film_transparent=False
    scene.view_settings.view_transform="AgX"
    world=bpy.data.worlds.new("Review studio world")
    scene.world=world
    back=next(n for n in world.node_tree.nodes if n.type=="BACKGROUND")
    back.inputs["Color"].default_value=(.32,.36,.43,1)
    back.inputs["Strength"].default_value=.62
    def area(name,offset,diameter,power,colour):
        data=bpy.data.lights.new(name,"AREA")
        data.energy=power*span*span
        data.color=colour
        data.shape="DISK"
        data.size=diameter*span
        ob=bpy.data.objects.new(name,data)
        scene.collection.objects.link(ob)
        ob.location=center+Vector(offset)*span
        ob.rotation_euler=(center-ob.location).to_track_quat("-Z","Y").to_euler()
    area("Studio warm key",(-1.3,-1.5,1.9),1.1,150,(1,.86,.72))
    area("Studio neutral side",(1.5,-.7,.6),1.1,94,(.82,.91,1))
    area("Studio broad fill",(.2,1.7,1.1),1.3,130,(1,.91,.82))
    cam=bpy.data.cameras.new("Inspection optics")
    eye=bpy.data.objects.new("Inspection camera",cam)
    scene.collection.objects.link(eye)
    scene.camera=eye
    cam.type="ORTHO"
    cam.clip_start=span*.001
    cam.clip_end=span*16
    args.out.mkdir(parents=True,exist_ok=True)
    frames={}
    for name,yaw,elev in (("front",0,7),("back",180,7),("three-quarter",32,17)):
        if name not in args.views:
            continue
        y=math.radians(yaw+args.front_yaw)
        e=math.radians(elev)
        direction=Vector((math.sin(y)*math.cos(e),-math.cos(y)*math.cos(e),math.sin(e)))
        rotation=(-direction).to_track_quat("-Z","Y")
        right=rotation @ Vector((1,0,0))
        up=rotation @ Vector((0,1,0))
        horiz=[(pt-center).dot(right) for pt in corners]
        vert=[(pt-center).dot(up) for pt in corners]
        focus=center+right*((max(horiz)+min(horiz))*.5)+up*((max(vert)+min(vert))*.5)
        eye.location=focus+direction*span*3.3
        eye.rotation_euler=rotation.to_euler()
        cam.ortho_scale=max(max(horiz)-min(horiz),max(vert)-min(vert))*1.08
        scene.render.filepath=str((args.out/(name+".png")).resolve())
        bpy.ops.render.render(write_still=True)
        frames[name]={"eye":list(eye.location),"target":list(focus),"orthoScale":cam.ortho_scale}
    (args.out/"camera.json").write_text(json.dumps({"source":args.source.name,"bounds":[list(lo),list(hi)],
          "samples":args.samples,"resolution":args.size,"views":frames},indent=2),encoding="utf-8")


if __name__=="__main__":
    main()
