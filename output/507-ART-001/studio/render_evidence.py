"""Render neutral studio evidence in a temporary Blender process. Input file is read only."""
import argparse
import hashlib
import json
import sys
from math import cos, sin, pi
from pathlib import Path

import bpy
from mathutils import Vector


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


parser = argparse.ArgumentParser()
parser.add_argument("--out", type=Path, required=True)
parser.add_argument("--preview", action="store_true")
parser.add_argument("--only", nargs="*")
parser.add_argument("--cpu", action="store_true")
parser.add_argument("--settings", type=Path)
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
args.out.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
source = Path(bpy.data.filepath)
source_sha = hashlib.sha256(source.read_bytes()).hexdigest()
studio = bpy.data.collections.new("Review lighting & cameras (session only)")
scene.collection.children.link(studio)
for obj in scene.objects:
    if obj.type == 'LIGHT':
        obj.hide_render = True
season_nodes=[obj for obj in scene.objects if obj.get('season') in {'day','night'}]
switched_emission=[]
for mat in bpy.data.materials:
    if not mat.get('night_glow') or not mat.node_tree: continue
    bsdf=next((n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
    if bsdf:
        switched_emission.append((bsdf.inputs['Emission Strength'],mat.get('night_emissive_strength',1)))
scene.world = bpy.data.worlds.new("Neutral grey studio")
scene.world.use_nodes = True
world_light = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
world_light.inputs[0].default_value = (.42, .45, .49, 1)
world_light.inputs[1].default_value = .56

floor_z = 4.058
floor_mesh = bpy.data.meshes.new("Studio seamless floor")
# Circular cyclorama keeps the background continuous in opposite orthographic views.
meridian=[(104.0,0.0)]
for band in range(1,13):
    angle=band*pi/24
    meridian.append((104+35*sin(angle),35*(1-cos(angle))))
meridian.append((139.0,150.0))
count=128
vertices=[(0,-20,floor_z)]
faces=[]
for band,(radius,height) in enumerate(meridian):
    for index in range(count):
        angle=index*2*pi/count
        vertices.append((radius*cos(angle),-20+radius*sin(angle),floor_z+height))
        first=1+band*count+index
        second=1+band*count+(index+1)%count
        if band==0: faces.append((0,first,second))
        else: faces.append((first-count,first,second,second-count))
floor_mesh.from_pydata(vertices, [], faces)
for polygon in floor_mesh.polygons: polygon.use_smooth=True
floor = bpy.data.objects.new("Studio floor for contact shadow",floor_mesh)
studio.objects.link(floor)
gray = bpy.data.materials.new("Neutral grey floor")
gray.diffuse_color = (.18,.192,.205,1)
gray.use_nodes = True
bsdf=next(n for n in gray.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
bsdf.inputs['Base Color'].default_value=gray.diffuse_color
bsdf.inputs['Roughness'].default_value=.86
floor.data.materials.append(gray)
lights=[
    ("Key", (-29,-62,52), (0,-23,15), 63000, 28, (1,.96,.90)),
    ("Return", (38,-48,35),(0,-21,18), 35000, 23, (.88,.94,1)),
    ("Rear", (0,20,42), (0,-15,17), 61000, 24, (1,1,1)),
]
for name, pos, focus, power, size, tint in lights:
    data=bpy.data.lights.new(name,"AREA")
    data.energy=power
    data.size=size
    data.color=tint
    obj=bpy.data.objects.new(name,data)
    studio.objects.link(obj)
    obj.location=pos
    aim(obj,focus)
scene.render.engine="CYCLES"
scene.cycles.samples=8 if args.preview else 36
scene.cycles.use_denoising=True
scene.cycles.use_adaptive_sampling=True
scene.cycles.adaptive_threshold=.035 if args.preview else .02
scene.cycles.max_bounces=5
scene.render.threads_mode='FIXED'
scene.render.threads = 5 if args.preview else 10
device="CPU"
if not args.cpu:
    prefs=bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type="OPTIX"
    prefs.refresh_devices()
    devices=[]
    for item in prefs.devices:
        item.use=item.type=="OPTIX"
        if item.use: devices.append(item.name)
    if not devices: raise RuntimeError("OptiX unavailable. Use --cpu explicitly for CPU capture.")
    scene.cycles.device="GPU"
    device=", ".join(devices)+" / OptiX"
else:
    scene.cycles.device="CPU"
scene.view_settings.view_transform='AgX'
scene.view_settings.look='None'
scene.view_settings.exposure=0
scene.view_settings.gamma=1
scene.render.film_transparent=False
scene.render.use_compositing=False
scene.render.use_sequencer=False
scene.render.resolution_x=1920
scene.render.resolution_y=1080
scene.render.resolution_percentage=32 if args.preview else 100
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGB'
scene.render.image_settings.color_depth='8'
camera_data=bpy.data.cameras.new("Asset review")
camera=bpy.data.objects.new("Asset review", camera_data)
studio.objects.link(camera)
scene.camera=camera
camera_data.clip_start=.1
camera_data.clip_end=1300
# Each overview uses the same horizontal orthographic width. Close-ups use real focal lengths.
shots={
    "01-front": ((0,-111,22.2),(0,-21,16.7),"ORTHO",58),
    "02-right": ((91,-20,22.2),(0,-20,16.7),"ORTHO",58),
    "03-rear": ((0,74,22.2),(0,-21,16.7),"ORTHO",58),
    "04-three-quarter": ((42,-100,31),(0,-23,16.7),"PERSP",46),
    "05-eclipse-ring": ((2.5,-49,21.8),(0,-29.1,18.6),"PERSP",47),
    "06-column": ((5.1,-47.3,14.0),(8.2,-29.4,13.7),"PERSP",46),
    "07-limestone": ((-14.7,-41.2,9.7),(-17,-31,8.5),"PERSP",61),
    "08-carving": ((6.7,-37.4,21.7),(4.52,-29.25,21.63),"PERSP",74),
    "09-lamp": ((13.5,-35.7,10.0),(11.57,-29.86,9.38),"PERSP",68),
    "10-heraldry": ((8.62,-34.9,9.0),(8.35,-29.8,8.6),"PERSP",79),
    "11-shutter-engaged": ((2.5,-49,21.8),(0,-29.1,18.6),"PERSP",47),
}
if args.settings:
    shots.update(json.loads(args.settings.read_text(encoding='utf-8-sig')))
report_path=args.out/'neutral-cameras.json'
records={}
if args.only and report_path.exists():
    prior=json.loads(report_path.read_text(encoding='utf-8'))
    if prior['sourceSHA256']==source_sha: records=prior['frames']
for name,(eye,target,mode,val) in shots.items():
    if args.only and name not in args.only: continue
    season='night' if name=='11-shutter-engaged' else 'day'
    for obj in season_nodes:
        obj.hide_set(obj.get('season')!=season)
        obj.hide_render=obj.get('season')!=season
    for strength,night_strength in switched_emission:
        strength.default_value=night_strength if season=='night' else 0
    camera.location=eye
    camera.data.type=mode
    if mode=="ORTHO":
        camera.data.ortho_scale=val
    else:
        camera.data.lens=val
        camera.data.sensor_width=36
    aim(camera,target)
    path=args.out/(name+'.png')
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)
    records[name]=dict(eye=eye,target=target,projection=mode,displayedSeason=season,horizontalOrthoWidthMeters=val if mode=="ORTHO" else None,lensMM=val if mode=="PERSP" else None,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    report_path.write_text(json.dumps(dict(source=source.name,sourceSHA256=source_sha,blender=bpy.app.version_string,renderer="Cycles",device=device,samples=scene.cycles.samples,viewTransform='AgX',backgroundStrength=.56,floorZ=floor_z,lights=lights,frames=records),indent=2),encoding="utf-8")

