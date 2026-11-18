"""Revision 3: art-directed side-part and grouped fine-fiber fringe.

Uses the already-probed native CURVES helpers from revision 2. It deliberately
uses fewer fibers, much less noise, a recessed undercoat, and six explicit
fringe guides. Call apply(scene, report_path=None) in the Harry18 working copy.
"""

import importlib.util
import json
import math
import random
from pathlib import Path

import bpy
from mathutils import Vector

VERSION = "harry18-directed-fiber-groom-03"


def _helpers():
    path = Path(__file__).with_name("portrait_hair_fibers.py")
    spec = importlib.util.spec_from_file_location("harry18_fiber_helpers_v3", str(path))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.VERSION = VERSION
    return module


def apply(scene, report_path=None):
    old_v3 = [ob for ob in scene.objects if ob.get("harry18_fiber_groom") == VERSION]
    if old_v3:
        return {"version": VERSION, "alreadyApplied": True,
                "objects": [ob.name for ob in old_v3], "manualChangesPreserved": True}
    base = _helpers()
    body = next(ob for ob in scene.objects if ob.type == "MESH" and ob.name.startswith("Harry_Continuous_Body"))
    rig = next(ob for ob in scene.objects if ob.type == "ARMATURE" and ob.name.startswith("HARRY_PLAYER_RIG"))
    skull = [v.co.copy() for v in body.data.vertices if v.co.z > base.EYE_Z + .035]
    center = Vector((0, (max(p.y for p in skull) + min(p.y for p in skull)) / 2,
                     max(p.z for p in skull) - .088))
    radii = Vector((max(abs(p.x) for p in skull) + .0035,
                    (max(p.y for p in skull) - min(p.y for p in skull)) / 2 + .004, .099))
    old = [ob for ob in scene.objects if ob.name.startswith(("Harry_Messy_Hair_Base", "Harry_Hair_Clump_",
           "Harry18_Hair_", "Harry18_True_Fibers_", "Harry18_Follicular_Undercoat"))]
    collection = bpy.data.collections.new("Harry18_Directed_Fine_Groom_03")
    scene.collection.children.link(collection)
    rng = random.Random(181903)
    groups = [[] for _ in range(3)]

    def add(points, fine=False):
        tone = rng.choices([0, 1, 2], weights=[.66, .29, .05])[0]
        diameter = rng.uniform(50e-6, 66e-6) if fine else rng.uniform(58e-6, 88e-6)
        groups[tone].append((points, diameter / 2))

    def surface(theta, phi, lift=0):
        return center + Vector(((radii.x + lift) * math.sin(theta) * math.sin(phi),
                                (radii.y + lift) * math.sin(theta) * math.cos(phi),
                                (radii.z + lift) * math.cos(theta)))

    # Relative to the measured scalp, six individually directed locks overlap
    # without a single bowl-shaped tip line. These are fiber guides, not solids.
    guide_specs = [
        ((-.021,.020,.092),(-.042,.050,.104),(-.066,.085,.069),(-.064,.091,.025)),
        ((-.018,.026,.092),(-.031,.065,.099),(-.049,.103,.055),(-.043,.104,.009)),
        ((-.014,.022,.095),(-.015,.065,.105),(-.027,.105,.052),(-.018,.108,.025)),
        ((-.012,.014,.096),(.004,.063,.105),(.016,.108,.058),(.010,.108,.011)),
        ((-.009,.009,.094),(.027,.057,.103),(.041,.097,.061),(.039,.102,.035)),
        ((-.006,.003,.090),(.047,.045,.099),(.067,.084,.059),(.064,.090,.018)),
    ]
    for guide in guide_specs:
        controls = [center + Vector(v) for v in guide]
        for _ in range(450):
            spread = rng.uniform(-1, 1)
            depth = rng.uniform(-.0018, .0018)
            tip_length = rng.uniform(-.004, .004)
            phase = rng.uniform(0, math.tau)
            points = []
            for k in range(24):
                t = k / 23
                p = ((1-t)**3 * controls[0] + 3*(1-t)**2*t*controls[1] +
                     3*(1-t)*t*t*controls[2] + t**3*controls[3])
                # Root width is 8--10 mm per lock; tips converge irregularly.
                p.x += spread * (.0048 * (1-t) + .0010 * t)
                p.y += depth * (1-.45*t)
                p.z += tip_length * t**3
                p.x += .00013 * math.sin(t*math.pi*2 + phase) * math.sin(t*math.pi)
                points.append(tuple(p))
            add(points)

    # Lower-amplitude crown comb: diverges from the off-centre part toward
    # the sides, with restrained lift rather than a fuzzy radial hemisphere.
    for style, count in (("Crown", 5400), ("Side", 1000), ("Flyaway", 60)):
        for _ in range(count):
            phi0 = rng.uniform(-math.pi, math.pi)
            side = -1 if math.sin(phi0) < -.20 else 1
            if style == "Crown":
                theta0 = math.acos(1-rng.random()*.76)
                theta1 = min(theta0+rng.uniform(.42,.89), 1.30 if math.cos(phi0)>.62 else 1.98)
                phi1 = phi0 + side*rng.uniform(.19,.40)
                lift = rng.uniform(.003,.010)
            elif style == "Side":
                phi0 = rng.choice([-1,1])*rng.uniform(1.03,2.95)
                theta0 = rng.uniform(.73,1.50)
                theta1 = min(2.06,theta0+rng.uniform(.32,.61))
                phi1 = phi0 + side*rng.uniform(.03,.12)
                lift = rng.uniform(.002,.007)
            else:
                theta0 = rng.uniform(.40,1.25)
                theta1 = min(theta0+rng.uniform(.38,.70), 1.35 if math.cos(phi0)>.65 else 1.99)
                phi1 = phi0 + side*rng.uniform(.20,.40)
                lift = rng.uniform(.009,.016)
            wave = rng.uniform(.00004,.00021)
            phase = rng.uniform(0,math.tau)
            points = []
            for k in range(24):
                t=k/23
                theta=theta0+(theta1-theta0)*t
                phi=phi0+(phi1-phi0)*t
                p=surface(theta,phi,.0006+lift*math.sin(t*math.pi))
                p.x += wave*math.sin(t*math.pi*1.6+phase)*math.sin(t*math.pi)
                points.append(tuple(p))
            add(points, fine=style=="Flyaway")
    materials = [base._hair_material(i) for i in range(3)]
    for i,mat in enumerate(materials):
        hair=next(n for n in mat.node_tree.nodes if n.type=="BSDF_HAIR_PRINCIPLED")
        base._set(hair,"Melanin",(.94,.90,.87)[i])
        base._set(hair,"Melanin Redness",(.10,.15,.20)[i])
        base._set(hair,"Roughness",.62)
        base._set(hair,"Radial Roughness",.64)
    objects = [base._make_curves(collection,"Harry18_Groom3_Fibers_%02d"%i,g,materials[i],rig)
               for i,g in enumerate(groups)]
    undercoat=base._undercoat(scene,collection,rig)
    if undercoat:
        for v in undercoat.data.vertices:
            p=v.co-center
            scaled=Vector((p.x/radii.x,p.y/radii.y,p.z/radii.z))
            shell_radius=scaled.length
            theta=math.acos(max(-1,min(1,scaled.z/shell_radius)))
            phi=math.atan2(scaled.x,scaled.y)
            front=max(0,math.cos(phi))**2
            # Retract the frontal edge by approximately 20--25 mm vertically,
            # as well as several millimetres behind the hanging real fibers.
            theta_new=theta*(1-.25*front)
            v.co=center+Vector((radii.x*math.sin(theta_new)*math.sin(phi)*shell_radius,
                                radii.y*math.sin(theta_new)*math.cos(phi)*shell_radius,
                                radii.z*math.cos(theta_new)*shell_radius))
        undercoat.data.update()
        objects.append(undercoat)
    for ob in old:
        ob.hide_render=True
        for vl in scene.view_layers:
            if ob.name in vl.objects:
                ob.hide_set(True,view_layer=vl)
    report={"version":VERSION,"scene":scene.name,"createdObjects":[ob.name for ob in objects],
            "hiddenEarlierGrooms":[ob.name for ob in old],"strandCount":9160,
            "pointCount":sum(ob.get("pointCount",0) for ob in objects),
            "fringeGuideGroups":6,"flyawayCount":60,"bodyVerticesChanged":0,
            "undercoatFrontRetractionMetresApprox":[.020,.025],
            "highFrequencyJitterReductionApprox":.70,"visualApproval":False,
            "gameExportReady":False,
            "notes":["Inspect actual front/three-quarter Cycles render before approval",
                     "Native fibers retain individual physical radii; no coarse solid locks",
                     "New scalp mesh needs normals/topology QA after frontal retraction"]}
    if report_path:
        path=Path(report_path);path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    return report


def relax_existing_fringe(scene, report_path=None, thin_to_150=True):
    """Disperse existing groom3 fibers in place; no new groom/mesh/material.

    The six previous guides each contained 450 near-coplanar fibers. Replay
    their deterministic assignment to the three tone objects, then shorten
    every fiber independently and give roots, midsections and tips genuinely
    different depths. This breaks six reflective ribbons into separate hair.
    """
    from array import array

    marker = "harry18_fringe_disperse_applied"
    if scene.get(marker):
        return {"alreadyAdjusted": True, "scene": scene.name,
                "manualChangesPreserved": True}
    assignment = [[] for _ in range(3)]
    original_rng = random.Random(181903)
    for guide in range(6):
        for index in range(450):
            original_rng.uniform(-1, 1)
            original_rng.uniform(-.0018, .0018)
            original_rng.uniform(-.004, .004)
            original_rng.uniform(0, math.tau)
            tone = original_rng.choices([0, 1, 2], weights=[.66, .29, .05])[0]
            original_rng.uniform(58e-6, 88e-6)
            assignment[tone].append((guide, index))
    rng = random.Random(18190307)
    changed, thinning = [], []
    for tone in range(3):
        ob = next((o for o in scene.objects if o.type == "CURVES" and
                   o.name.startswith("Harry18_Groom3_Fibers_%02d" % tone)), None)
        if ob is None:
            raise RuntimeError("Existing groom3 tone object missing: " + str(tone))
        data = ob.data
        if len(data.points) != len(data.curves) * 24:
            raise RuntimeError("Unexpected groom3 point layout; refusing a blind rewrite")
        xyz = array("f", [0]) * (len(data.points) * 3)
        data.position_data.foreach_get("vector", xyz)
        drops = []
        for curve_index, (guide, strand_index) in enumerate(assignment[tone]):
            first = curve_index * 24
            original = [Vector(xyz[(first+k)*3:(first+k+1)*3]) for k in range(24)]
            length = .65 + .35 * rng.random() ** .40
            root = Vector((rng.uniform(-.006, .006), rng.uniform(-.0035, .0035),
                           rng.uniform(-.0025, .0025)))
            middle = Vector((rng.uniform(-.005, .005), rng.uniform(-.0065, .0065),
                             rng.uniform(-.004, .004)))
            tip = Vector((rng.uniform(-.007, .007), rng.uniform(-.006, .006),
                          rng.uniform(-.011, .011)))
            for k in range(24):
                t = k / 23
                u = t * length * 23
                low = min(22, int(u))
                blend = min(1, u - low)
                p = original[low].lerp(original[low+1], blend)
                p += root * (1-t)**1.2 + middle * (4*t*(1-t)) + tip * t**1.7
                # The geometry varies in depth rather than all fibers sharing
                # one reflecting sheet; no extra high-frequency fuzzy jitter.
                xyz[(first+k)*3:(first+k+1)*3] = array("f", p)
            if strand_index % 3 != 0:
                drops.append(curve_index)
        data.position_data.foreach_set("vector", xyz)
        did_thin = False
        thin_note = None
        remover = getattr(data, "remove_curves", None)
        if thin_to_150 and callable(remover):
            # Native API, when available, preserves all remaining radius and
            # point attributes. Other crown/side fibers keep their positions.
            try:
                remover(drops)
                did_thin = True
            except TypeError as exc:
                thin_note = "Native removal signature unavailable; dispersion retained: " + str(exc)
        ob["strandCount"] = len(data.curves)
        ob["pointCount"] = len(data.points)
        ob["fringeIndividuallyDispersed"] = True
        changed.append({"object": ob.name, "fringeCurvesDispersed": len(assignment[tone]),
                        "pointCount": len(data.points), "strandCount": len(data.curves)})
        thinning.append({"object": ob.name, "nativeRemoveAvailable": callable(remover),
                         "removedFringeCurves": len(drops) if did_thin else 0,
                         "note": thin_note})
    hidden = []
    for ob in scene.objects:
        coarse = ob.name.startswith(("Harry_Messy_Hair_Base", "Harry_Hair_Clump_",
                  "Harry18_Hair_", "Harry18_True_Fibers_", "Harry18_Follicular_Undercoat"))
        if coarse:
            ob.hide_render = True
            for vl in scene.view_layers:
                if ob.name in vl.objects:
                    ob.hide_set(True, view_layer=vl)
            hidden.append(ob.name)
    audit = []
    for other_scene in bpy.data.scenes:
        vl = other_scene.view_layers[0]
        hair = [ob for ob in other_scene.objects if ob.type in ("MESH", "CURVES") and
                ("Hair" in ob.name or "Fibers" in ob.name or "Undercoat" in ob.name)]
        audit.append({"scene": other_scene.name,
                      "renderableHairObjects": [ob.name for ob in hair if not ob.hide_render],
                      "viewportVisibleHairObjects": [ob.name for ob in hair
                         if ob.visible_get(view_layer=vl) and not ob.hide_get(view_layer=vl)]})
    report = {"version": VERSION, "operation": "existing-fringe-depth-and-length-dispersion",
              "scene": scene.name, "changed": changed, "thinning": thinning,
              "hiddenCoarseHairAndUndercoat": hidden, "allSceneHairVisibilityAudit": audit,
              "newObjects": 0, "newMaterials": 0, "bodyVerticesChanged": 0,
              "visualApproval": False, "gameExportReady": False,
              "notes": ["Each strand has independent root/mid/tip depth and length",
                        "Undercoat is fully hidden for this actual-render experiment",
                        "Other scenes are audited; their view-layer visibility is not edited",
                        "Fresh actual front and three-quarter render review remains necessary"]}
    scene[marker] = True
    if report_path:
        path = Path(report_path); path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    return report
