"""Read-only comparison of a wheel fitting guide or mechanical assembly.

Blender -b --factory-startup -P check-ferris-fit.py -- SOURCE --mode guides|assembly
    --output report.json [--installation-scale 2.75] [--rim-node NAME]

The neutral guide supplies no renderable geometry. A mechanical assembly must
expose the project's rotor, eight upright cabin pivots and eight seat nodes.
The explicit rim object must be metal geometry and exclude all cabins/feet.
"""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "output/main-park-v5/production-art/ferris"
GUIDE = ART / "workshop/ferris-fit-guides-v01.json"
UP = Vector((0,0,1))
HINGES = [f"cabin_pivot-ferris-{i:02}" for i in range(8)]
SEATS = [f"seat-ferris-{i:02}" for i in range(8)]


def read_file(path):
    if path.suffix.lower() == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
    elif path.suffix.lower() == ".glb":
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path), import_pack_images=True)
    else:
        raise ValueError("source must be a Blender or binary glTF file")
    return bpy.context.scene


def ancestor(obj, names):
    while obj:
        if obj.name in names:
            return obj.name
        obj = obj.parent
    return None


def vertices(obj):
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    data = mesh.to_mesh()
    try:
        coords = np.empty(3*len(data.vertices), dtype=np.float32)
        data.vertices.foreach_get("co", coords)
        matrix = np.asarray(mesh.matrix_world, dtype=np.float64)
        return coords.reshape(-1,3) @ matrix[:3,:3].T + matrix[:3,3]
    finally:
        mesh.to_mesh_clear()


def inspect_guides(scene, guide):
    objects = scene.objects
    errors = []
    target_samples = {name:guide["targets"][name] for name in HINGES+SEATS}
    target_samples["AXLE • static support and rim rotation"] = guide["targetAxle"]
    residuals = {name:(objects[name].matrix_world.translation - Vector(expected)).length
                 for name,expected in target_samples.items()}
    ring = next(obj for obj in objects if obj.name.startswith("Nominal outer rim"))
    diameter = ring.empty_display_size*2
    floor = objects["Station finished floor"].matrix_world.translation.z
    hinge0 = objects[HINGES[0]].matrix_world.translation
    hip0 = objects[SEATS[0]].matrix_world.translation
    if max(residuals.values())>.001 or abs(diameter-guide["worldDiameterMetres"])>.001:
        errors.append("guide transformed or rim radius differs from the engineering data")
    if not (floor<hip0.z<hinge0.z):
        errors.append("dock seat or cable pivot lies below its station contact")
    return {"errors":errors,"diameterMetres":diameter,"stationDeckMetres":floor,
            "dockHipMetres":list(hip0),"dockHingeMetres":list(hinge0),
            "maxMarkerErrorMetres":max(residuals.values()),"checkedContacts":len(residuals),
            "physicalMeshes":sum(obj.type=="MESH" for obj in objects),
            "evidence":"guide marker positions only; there is no artwork or playback in this test"}


def check_assembly(scene, guide, factor, rim_name):
    objects = scene.objects
    rotor = objects["rotor"]
    root = objects["ride-ferris"]
    meshes = [obj for obj in objects if obj.type=="MESH"]
    labels = set(HINGES+["rotor"])
    groups = {name:[] for name in (*HINGES,"rotor","fixed")}
    for mesh in meshes:
        group = ancestor(mesh,labels) or "fixed"
        groups[group].append(mesh)
    errors = []
    if any(ancestor(obj,{"ride-ferris"}) is None for obj in meshes):
        errors.append("visible mesh outside ride root; raw review or helper mesh would be exported")
    missing_groups = [k for k,v in groups.items() if not v]
    if missing_groups:
        errors.append(f"missing freestanding mesh groups: {missing_groups}")
    if rim_name not in {obj.name for obj in groups["rotor"]}:
        raise ValueError("specified metal rim must belong directly to the rotating wheel")
    for hinge,seat in zip(HINGES,SEATS):
        if ancestor(objects[seat],set(HINGES))!=hinge or not ancestor(objects[hinge],{"rotor"}):
            errors.append(f"invalid parented seat or hinge mapping: {seat}")
    # Play the same nine component actions as the game. Record Blender's
    # imported default configuration first, leaving the source file untouched.
    clips = {}
    for obj in [rotor,*[objects[n] for n in HINGES]]:
        ad = obj.animation_data
        if not ad:
            raise ValueError(f"missing animation data on {obj.name}")
        choices = {(strip.action, strip.action_slot) for track in ad.nla_tracks
                   for strip in track.strips if strip.action}
        if ad.action:
            choices.add((ad.action,ad.action_slot))
        if len(choices)!=1:
            raise ValueError(f"expected exactly one mechanical rotation clip for {obj.name}; got {len(choices)}")
        clips[obj.name]=choices.pop()
    first,last = clips["rotor"][0].frame_range
    for name,(clip,_) in clips.items():
        if max(abs(a-b) for a,b in zip(clip.frame_range,(first,last)))>.001:
            errors.append(f"clip does not cover the wheel period: {name}")
    def at(f):
        scene.frame_set(math.floor(f),subframe=f-math.floor(f))
    def world_pos(obj):
        return obj.matrix_world.translation.copy()
    def angle_deg(vec,other):
        return math.degrees(vec.angle(other,0.0))
    def seat_up(name):
        return (objects[name].matrix_world.to_quaternion() @ UP).normalized()
    at(first+(last-first)/4)
    authored_tilt = max(angle_deg(seat_up(n),UP) for n in HINGES)
    for name,(action,slot) in clips.items():
        ad = objects[name].animation_data
        for track in ad.nla_tracks:
            track.mute=True
        ad.action=action
        if slot:
            ad.action_slot=slot
    at(first)
    origin=world_pos(root)
    axle=world_pos(rotor)
    axle_m=(axle-origin)*factor
    rim_points=(vertices(objects[rim_name])-np.array(axle))*factor
    diameter=2*np.hypot(rim_points[:,0],rim_points[:,2]).max().item()
    # Shoot actual rays from the front through the upper wheel interior;
    # skip the hub, cabins, ground, stairs and A-frame below the axle.
    # A textured disc can depict beautiful spokes but blocks every ray.
    graph=bpy.context.evaluated_depsgraph_get()
    aperture_rows=[]
    for fraction in (.34,.56,.76):
        hits=[]
        radius=diameter*.5/factor
        for angle in range(-78,79,3):
            radians=math.radians(angle)
            start=axle+Vector((fraction*radius*math.sin(radians),-2*radius,
                               fraction*radius*math.cos(radians)))
            hit=scene.ray_cast(graph,start,Vector((0,1,0)),distance=4*radius)
            if hit[0]:
                hits.append(angle)
        aperture_rows.append({"fractionOfRimRadius":fraction,"rays":53,"clear":53-len(hits),
                              "anglesHittingGeometry":hits})
    if not any(row["clear"] for row in aperture_rows):
        errors.append("all upper-wheel interior sightlines hit physical geometry; inspect for filled or fused spans")
    dock_error=max((((world_pos(objects[k])-origin)*factor)-Vector(guide["targets"][k])).length
                   for k in HINGES+SEATS)
    if (axle_m-Vector(guide["targetAxle"])).length>.01 or dock_error>.01:
        errors.append("axle, docking seats or hinge positions differ from game targets by more than 1 cm")
    if abs(diameter-guide["worldDiameterMetres"])>.02:
        errors.append("physical metal rim differs from engineering diameter by over 2 cm")
    start_fixed = {obj.name:obj.matrix_world.copy() for obj in groups["fixed"]}
    cabin_frames = {}
    for name in HINGES:
        inverse = objects[name].matrix_world.inverted()
        for mesh in groups[name]:
            cabin_frames[mesh.name] = inverse @ mesh.matrix_world
    marker_radius=math.hypot(guide["targets"][HINGES[0]][0]-guide["targetAxle"][0],
                            guide["targets"][HINGES[0]][2]-guide["targetAxle"][2])
    anchor_starts={name:world_pos(objects[name]) for name in SEATS}
    highest={"radius":0,"axial":0,"tilt":0,"support":0,"supportRotation":0,"axle":0,
             "seatToHinge":0,"visibleCabinShellLocalDrift":0,"visibleCabinShellLocalRotation":0}
    phase = []
    for tick in range(97):
        at(first+(last-first)*tick/96)
        highest["axle"]=max(highest["axle"],(world_pos(rotor)-axle).length*factor)
        for hinge,seat in zip(HINGES,SEATS):
            hp=world_pos(objects[hinge])
            sp=world_pos(objects[seat])
            radial=(hp-axle)*factor
            highest["radius"]=max(highest["radius"],abs(math.hypot(radial.x,radial.z)-marker_radius))
            true_offset=Vector(guide["targets"][seat])-Vector(guide["targets"][hinge])
            highest["seatToHinge"]=max(highest["seatToHinge"],((sp-hp)*factor-true_offset).length)
            highest["axial"]=max(highest["axial"],abs(radial.y-(guide["targets"][hinge][1]-guide["targetAxle"][1])))
            highest["tilt"]=max(highest["tilt"],angle_deg(seat_up(hinge),UP))
            inverse = objects[hinge].matrix_world.inverted()
            for mesh in groups[hinge]:
                rest = cabin_frames[mesh.name]
                local = inverse @ mesh.matrix_world
                highest["visibleCabinShellLocalDrift"] = max(highest["visibleCabinShellLocalDrift"],
                                                              (local.translation-rest.translation).length*factor)
                angle = rest.to_quaternion().rotation_difference(local.to_quaternion()).angle
                highest["visibleCabinShellLocalRotation"] = max(highest["visibleCabinShellLocalRotation"],
                                                                 math.degrees(min(angle,abs(2*math.pi-angle))))
        for name,m0 in start_fixed.items():
            matrix = objects[name].matrix_world
            highest["support"]=max(highest["support"],(matrix.translation-m0.translation).length*factor)
            angle = m0.to_quaternion().rotation_difference(matrix.to_quaternion()).angle
            highest["supportRotation"]=max(highest["supportRotation"],math.degrees(min(angle,abs(2*math.pi-angle))))
        hp=world_pos(objects[HINGES[0]])-axle
        phase.append(math.atan2(hp.x,hp.z))
    winding = abs(math.degrees(np.unwrap(phase)[-1]-np.unwrap(phase)[0]))
    loop_error = max((world_pos(objects[k])-anchor_starts[k]).length*factor for k in SEATS)
    if max(highest[k] for k in ("radius","axial","support","axle","seatToHinge","visibleCabinShellLocalDrift"))>.015:
        errors.append("sampled contacts or fixed structure drift beyond 1.5 cm")
    if max(highest["tilt"],highest["supportRotation"],highest["visibleCabinShellLocalRotation"])>.15 or abs(winding-360)>.02 or loop_error>.015:
        errors.append("wrong wheel winding, cabin leveling, support rotation or loop closure")
    return {"errors":errors,"installedMetresPerBlendUnit":factor,"axleMetres":list(axle_m),
            "rimMesh":rim_name,"diameterMetres":diameter,"hingeRadiusMetres":marker_radius,
            "clips":len(clips),"cabinCount":len(HINGES),"uniformlySampledFrames":97,
            "clipRange":list((first,last)),"defaultBlenderPreviewTiltAtQuarterDegrees":authored_tilt,
            "defaultPreviewNeedsCombinedActions":authored_tilt>.15,"runtimeCombinedMaxima":highest,
            "windingDegrees":winding,"maxDockingContactErrorMetres":dock_error,
            "upperWheelThroughAir":aperture_rows,
            "loopSeatDriftMetres":loop_error,"meshCountByMechanicalParent":{k:len(v) for k,v in groups.items()},
            "splitContract":{"fixed":"support legs, footings, platform and drive housing",
                             "rotor":"wheel rims, spokes, hub and rotating shackle ears",
                             "gondola":"one container shell with floor, seat and independent opening on each upright pivot"},
            "evidence":"rest pose and combined action playback, no source edits and no game changes"}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("source",type=Path)
    parser.add_argument("--mode",choices=("guides","assembly"),required=True)
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--installation-scale",type=float,default=1)
    parser.add_argument("--rim-node",default="W1_rotor__E2_iron")
    parser.add_argument("--require-editor-playback",action="store_true",
                        help="also reject a finished .blend that previews cabins sideways by default")
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    source=args.source.resolve(strict=True)
    output=args.output.resolve()
    if output.suffix.lower()!=".json" or output==GUIDE.resolve():
        parser.error("choose a separate JSON report")
    def digest():
        with source.open("rb") as stream:
            return hashlib.file_digest(stream,"sha256").hexdigest()
    before=digest()
    scene=read_file(source)
    guide=json.loads(GUIDE.read_text(encoding="utf-8"))
    report=(inspect_guides(scene,guide) if args.mode=="guides" else
            check_assembly(scene,guide,args.installation_scale,args.rim_node))
    if args.require_editor_playback and report.get("defaultPreviewNeedsCombinedActions"):
        report["errors"].append("saved Blender preview does not play all cabin counter-rotations")
    after=digest()
    if before!=after:
        raise RuntimeError("source was concurrently changed")
    report.update(mode=args.mode,source=source.name,sha256=before,sourceUnchanged=True)
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(report,ensure_ascii=True))
    if report["errors"]:
        raise ValueError("; ".join(report["errors"]))


if __name__ == "__main__":
    main()
