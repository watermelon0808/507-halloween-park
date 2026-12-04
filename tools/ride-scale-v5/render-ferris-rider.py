"""Photograph the installed workshop candidate in the actual review whitebox, without saving the scene."""
import argparse
import json
import math
from pathlib import Path
import sys
import bpy
from mathutils import Vector


ROOT=Path(__file__).resolve().parents[2]
BACKGROUND=ROOT/"output/main-park-whitebox-50-20261201/review-05/main-park-whitebox-50-review-05.blend"


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("model",type=Path)
    cli.add_argument("--out",type=Path,required=True)
    args=cli.parse_args(sys.argv[sys.argv.index("--")+1:])
    bpy.ops.wm.open_mainfile(filepath=str(BACKGROUND),load_ui=False,use_scripts=False)
    s=bpy.context.scene
    for o in list(s.objects):
        if o.name.startswith(("M03 Ferris","M04 Ferris","M05 Ferris","L04 North wheel boarding mass")):
            o.hide_render=True
    with bpy.data.libraries.load(str(args.model.resolve())) as (libraries,out):
        out.collections=[n for n in libraries.collections if n.startswith("FERRIS")]
    for c in out.collections:
        s.collection.children.link(c)
    root=s.objects["ride-ferris"]
    root.location=(89,460,4)
    s.frame_start=0
    s.frame_end=1008
    s.render.engine="CYCLES"
    s.cycles.samples=12
    s.cycles.use_denoising=True
    s.render.resolution_x=960
    s.render.resolution_y=640
    s.render.resolution_percentage=100
    s.render.image_settings.file_format="PNG"
    s.render.film_transparent=False
    s.render.use_stamp=False
    s.view_settings.view_transform="AgX"
    sun=bpy.data.lights.new("Early afternoon key","SUN")
    sun.energy=2.5
    sun.angle=math.radians(12)
    sunob=bpy.data.objects.new(sun.name,sun)
    s.collection.objects.link(sunob)
    sunob.rotation_euler=(math.radians(36),math.radians(-21),math.radians(-35))
    world=bpy.data.worlds.new("Daylight for clearance review")
    s.world=world
    sky=world.node_tree.nodes.get("Background")
    sky.inputs["Color"].default_value=(.37,.49,.67,1)
    sky.inputs["Strength"].default_value=.87
    eye=bpy.data.objects.new("Passenger audit optics",bpy.data.cameras.new("Passenger audit lens"))
    s.collection.objects.link(eye)
    s.camera=eye
    eye.data.clip_start=.035
    eye.data.clip_end=1300
    args.out.mkdir(parents=True,exist_ok=True)
    views={}
    def shot(name,pos,delta,lens):
        eye.location=pos
        eye.rotation_euler=delta.to_track_quat("-Z","Y").to_euler()
        eye.data.lens=lens
        s.render.filepath=str((args.out/(name+".png")).resolve())
        bpy.ops.render.render(write_still=True)
        views[name]={"position":list(eye.location),"direction":list(delta.normalized()),"frame":s.frame_current,"lens":lens}
    for name,frame,pitch in (("boarding-eye",0,-8),("apex-eye",504,-12)):
        s.frame_set(frame)
        seat=s.objects["seat-ferris-00"].matrix_world.translation
        pos=seat+Vector((0,0,.67))
        t=math.radians(pitch)
        shot(name,pos,Vector((0,-math.cos(t),math.sin(t))),14)
    # Photograph a cabin clear of the A-frame and the assembled real berth.
    s.frame_set(756)
    cab=s.objects["cabin_pivot-ferris-00"].matrix_world.translation+Vector((0,0,-1.72))
    pos=cab+Vector((4,-8,1.15))
    shot("cabin-exterior",pos,cab-pos,45)
    s.frame_set(1056)
    pos=root.location+Vector((.06,-6.92,11.47))
    gate=root.location+Vector((-.04,-4.18,10.58))
    shot("dock-open",pos,gate-pos,19)
    (args.out/"views.json").write_text(json.dumps({"asset":args.model.name,"park":str(BACKGROUND.relative_to(ROOT)),
          "installation":[89,460,4],"views":views},indent=2),encoding="utf8")


if __name__=="__main__":
    main()
