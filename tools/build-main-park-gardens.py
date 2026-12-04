"""Build the main park's autumn planting, stone edging and landscape lanterns."""
from collections import defaultdict
from dataclasses import dataclass, field
import hashlib
import json
import math
from pathlib import Path
import random
import sys

import bmesh
import bpy
from mathutils import Vector


root = Path(__file__).resolve().parents[1]
placement_path = (Path(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else
                  root / "assets/production/world-v1/main-park-gardens/placement.json")
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(50719)
tau = math.tau

scene = bpy.context.scene
scene.unit_settings.system = "METRIC"


def material(name, roughness, metallic=0, emission=0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    bsdf = next(node for node in result.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission:
        bsdf.inputs["Base Color"].default_value = (.57, .23, .055, 1)
        bsdf.inputs["Emission Color"].default_value = (1, .40, .13, 1)
        bsdf.inputs["Emission Strength"].default_value = emission
    return result


materials = {
    "leaf": material("Park garden / autumn leaves", .83),
    "canopy": material("Park garden / clipped myrtle", .89),
    "bark": material("Park garden / old bark", .94),
    "stone": material("Park garden / exposed basalt", .74),
    "iron": material("Park garden / painted iron", .65),
    "ember": material("Park garden / amber lantern", .35, emission=.85),
}

ico = bmesh.new()
bmesh.ops.create_icosphere(ico, subdivisions=2, radius=1)
ico.verts.index_update()
ico_vertices = [tuple(v.co) for v in ico.verts]
ico_faces = [tuple(v.index for v in face.verts) for face in ico.faces]
ico.free()


@dataclass
class Batch:
    vertices: list = field(default_factory=list)
    faces: list = field(default_factory=list)
    colors: list = field(default_factory=list)

    def add(self, vertices, faces, color, shading=None):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(offset + i for i in face) for face in faces)
        for idx in range(len(vertices)):
            scale = shading[idx] if shading is not None else 1
            self.colors.append(tuple(min(1, c * scale) for c in color) + (1,))


batches = defaultdict(Batch)
colliders = []
lights = []
spills = []


def branch(batch, start, end, radii, color, count=7):
    heading = Vector(end) - Vector(start)
    rotation = heading.to_track_quat("Z", "Y")
    triangles = []
    vertices = []
    side_tones = [rng.uniform(.62, 1.3) for _ in range(count)]
    for center, radius in zip((start, end), radii):
        for i in range(count):
            angle = tau * i / count
            edge = rotation @ Vector((radius * math.cos(angle), radius * math.sin(angle), 0))
            vertices.append(tuple(Vector(center) + edge))
    for i in range(count):
        following = (i + 1) % count
        triangles.append((i, following, count + following, count + i))
    triangles.extend((tuple(reversed(range(count))), tuple(range(count, 2 * count))))
    batch.add(vertices, triangles, color, side_tones * 2)


def crown(batch, center, radii, color, phase, leafy=False):
    def contour(x, y, z):
        return 1 + .14 * math.sin(7*x + 3*y + phase) * math.cos(8*y + 3*z) + .06 * math.sin(12*z + phase)

    vertices = [
        tuple(center[j] + value * radii[j] * contour(x, y, z) for j, value in enumerate((x, y, z)))
        for x, y, z in ico_vertices
    ]
    tones = [(.64 + .39 * (.50 + z * .50)) * rng.uniform(.82, 1.18) for x, y, z in ico_vertices]
    batch.add(vertices, ico_faces, color, tones)
    if not leafy:
        return
    # Irregular spatulate leaf tips break the surface and silhouette.
    for _ in range(32):
        height = rng.uniform(-.84,1)
        angle = rng.random()*tau
        span = math.sqrt(1-height*height)
        normal=Vector((span*math.cos(angle),span*math.sin(angle),height))
        x,y,z=normal
        offset=contour(x,y,z)*rng.uniform(.92,1.13)
        location=Vector(center)+Vector(tuple(normal[j]*radii[j]*offset for j in range(3)))
        axis=normal.cross(Vector((.15,.2,1))).normalized()
        tangent=normal.cross(axis)
        length=rng.uniform(.095,.23)
        width=length*rng.uniform(.42,.69)
        shard=(location-tangent*length*.82,location-axis*width,location+tangent*length,
               location+axis*width,location+normal*length*.38,location-normal*length*.09)
        wedge=((0,1,4),(1,2,4),(2,3,4),(3,0,4),(0,5,1),(1,5,2),(2,5,3),(3,5,0))
        shade=rng.uniform(.57,1.43)
        batch.add([tuple(v) for v in shard],wedge,color,(shade*.88,shade,shade*1.07,shade,shade*1.23,shade*.62))


def bounds(id, x, y, z, radius, height):
    colliders.append({
        "id": id,
        "gameBounds": {"minX": x-radius, "maxX": x+radius, "minY": y-.03, "maxY": y+height, "minZ": z-radius, "maxZ": z+radius},
    })


def collar(zone, at):
    stone = batches[zone, "stone"]
    x, north, y = at
    count = 16
    for block in range(count):
        a, b = tau*(block+.04)/count, tau*(block+.96)/count
        profile = [(1.13, -.025), (1.22, .045), (1.22, .29), (1.16, .37), (.93, .37), (.88, .29), (.88, -.025)]
        corners = [(x+r*math.cos(angle), north+r*math.sin(angle), y+h) for angle in [a,b] for r,h in profile]
        length = len(profile)
        sides = [(i, (i+1)%length, (i+1)%length+length, i+length) for i in range(length)]
        sides.extend((tuple(reversed(range(length))), tuple(range(length,2*length))))
        gray = rng.uniform(.105,.175)
        stone.add(corners, sides, (gray, gray*.97, gray*.91))


def bed(zone, at, phase):
    x, north, y = at
    for i in range(5):
        angle = i*tau/5 + phase
        p = (x + .63*math.cos(angle), north + .63*math.sin(angle), y + .19)
        radius = rng.uniform(.25, .43)
        crown(batches[zone,"canopy"], p, (radius, radius*.9, radius*.68), (.092,.123,.038), angle)
    for i in range(7):
        angle = rng.random()*tau
        distance = rng.uniform(.45,.79)
        p = (x + distance*math.cos(angle), north + distance*math.sin(angle), y + .18)
        crown(batches[zone,"leaf"], p, (.13,.14,.18), (.46,.16,.034), angle)


def lantern(zone, x, z, height):
    north = -z
    base = (x, north, height)
    iron, bulb = batches[zone,"iron"], batches[zone,"ember"]
    for bottom, top, radius, taper in [(0,.16,.29,.27),(.16,1.00,.08,.068),(1.0,1.08,.22,.22),(1.49,1.57,.235,.20),(1.57,1.70,.20,.044)]:
        branch(iron,(x,north,height+bottom-.013),(x,north,height+top),(radius,taper),(.108,.090,.075),8)
    branch(bulb,(x,north,height+1.075),(x,north,height+1.497),(.156,.19),(1,1,1),8)
    for i in range(8):
        angle = tau*i/8
        dx,dn = math.cos(angle),math.sin(angle)
        branch(iron,(x+.162*dx,north+.162*dn,height+1.076),(x+.198*dx,north+.198*dn,height+1.50),(.014,.014),(.095,.077,.056),4)
    key = "garden-beacon-" + zone + "-" + str(len(lights))
    gp = [x,height+1.27,z]
    lights.append({"id":key, "position":gp, "candela":56, "color":"#ffb05d", "range":9.5})
    spills.append({"id":key+"-spill", "position":[x,height+.012,z], "kind":"ground-light-spill",
                   "radius":2.2, "intensity":.22, "color":"#fcb078"})
    bounds(key,x,base[2],z,.29,1.70)


palettes = {
    "arrival": ((.38,.174,.039), (.50,.264,.055), (.30,.144,.055)),
    "midway": ((.43,.184,.032), (.29,.075,.024), (.39,.238,.048)),
    "south": ((.31,.172,.046), (.43,.24,.05), (.18,.143,.061)),
    "lake": ((.132,.172,.071), (.22,.16,.073), (.15,.197,.089)),
    "north": ((.155,.191,.058), (.116,.159,.065), (.235,.192,.059)),
}
for zone, group in json.loads(placement_path.read_text(encoding="utf-8")):
    key = zone.split("-")[0]
    colors = palettes.get(key,palettes["lake"])
    for i,(x,z,y) in enumerate(group):
        north = -z
        closed_edge = key in {"north","lake","lakeside","western"}
        height = rng.uniform(4.9,7.8) if closed_edge else rng.uniform(5.3,8.1)
        trunk = batches[zone,"bark"]
        leaves = batches[zone,"leaf"]
        angle = rng.random()*tau
        lean = Vector((math.cos(angle),math.sin(angle),0)) * rng.uniform(.23,.61)
        start = Vector((x,north,y-.19))
        knee = start + Vector((0,0,height*.34)) + lean*.30
        upper = start + Vector((0,0,height*.63)) + lean
        bark = (.081,.050,.034)
        branch(trunk,start,knee,(height*.048,height*.031),bark,9)
        branch(trunk,knee.lerp(start,.065),upper,(height*.031,height*.016),bark,8)
        size = height*.275
        leaf_color = colors[i%len(colors)]
        rootlets = 4 if i%3==0 else 3
        for j in range(rootlets):
            ang = angle+j*tau/rootlets
            p = (x+math.cos(ang)*height*.17,north+math.sin(ang)*height*.17,y-.04)
            branch(trunk,p,start+Vector((.10*math.cos(ang),.10*math.sin(ang),.59+.03*j)),(.03,height*.030),bark,6)
        for j in range(7 if not closed_edge else 5):
            ang = angle + j*tau/5
            reach = size*rng.uniform(.48,1.13)
            tip = upper + Vector((reach*math.cos(ang),reach*math.sin(ang),size*rng.uniform(-.24,.85)))
            branch(trunk,knee.lerp(upper,rng.uniform(.28,.91)),tip,(height*.014,.020),bark,6)
            scale = size*rng.uniform(.61,.95)
            crown(leaves,tip,(scale*1.13,scale,scale*rng.uniform(.77,1.04)),leaf_color,ang,leafy=True)
        crown(leaves,upper+Vector((0,0,size*.91)),(size*.94,size*.90,size*.81),leaf_color,angle,leafy=True)
        has_collar = not closed_edge and i in (0,3,6,10,13)
        if has_collar:
            collar(zone,(x,north,y))
            bed(zone,(x,north,y),angle)
        bounds("garden-tree-"+zone+"-"+str(i),x,y,z,height*.048,height*.62)
        if has_collar:
            bounds("garden-planter-"+zone+"-"+str(i),x,y,z,1.20,.37)
        if i in (0,5) and key in {"midway","north","south"}:
            lantern(zone,x+.95,z+1.22,y)

def block(batch, x, y, z, dx, dy, dz, color):
    verts = [(x+a*dx/2,-z+b*dz/2,y+c*dy/2) for c in (-1,1) for a,b in ((-1,-1),(1,-1),(1,1),(-1,1))]
    faces = ((3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7))
    batch.add(verts,faces,color,(.65,.76,.81,.69,1.04,1.11,1.14,1.05))


# Positions are the actual H2/Books exterior glazing bounds in game metres.
# Only the end elevations are altered, outside the glass and door layouts.
facades = (
    ("apothecary",-49,(-27.2,-21.3),7.25,(4.81,8.41),2.10,(.113,.174,.133)),
    ("clockwork",-78,(-27.2,-21.3),7.25,(4.81,8.41,12.01),2.10,(.132,.087,.066)),
    ("lanterns",-135,(-27.2,-21.3),7.25,(4.81,8.41),2.10,(.164,.115,.066)),
    ("curios",-55,(21.35,27.25),7.25,(4.81,8.41),2.10,(.105,.135,.163)),
    ("books",-110,(21.45,27.50),7.03,(4.96,9.46),2.30,(.119,.106,.073)),
    ("tailor",-150,(21.35,27.25),7.25,(4.81,8.41),2.10,(.164,.091,.112)),
)
for shop, north_axis, x_positions, edge, levels, width, shutter in facades:
    masonry = batches["frontage-"+shop,"stone"]
    wood = batches["frontage-"+shop,"bark"]
    fall = batches["frontage-"+shop,"leaf"]
    stem = batches["frontage-"+shop,"canopy"]
    stone = (.226,.207,.166)
    glass_height = 2.50 if shop=="books" else 2.25
    for side in (-1,1):
        face=north_axis+edge*side
        for x in x_positions:
            for level in levels:
                # Limestone lintel, projecting sill and individual jamb stones.
                block(masonry,x,level-.06,face+side*.20,width+.44,.22,.50,stone)
                block(masonry,x,level+.11,face+side*.17,width+.21,.11,.40,stone)
                cap_y=level+glass_height+.17
                block(masonry,x,cap_y,face+side*.15,width+.43,.21,.35,stone)
                block(masonry,x,cap_y+.14,face+side*.16,width+.56,.08,.38,stone)
                for column in (-1,1):
                    tx=x+column*(width/2+.08)
                    for row in range(6):
                        block(masonry,tx,level+.20+row*(glass_height-.09)/6,face+side*.105,
                              .20+(row%2)*.045,(glass_height-.13)/6,.25,stone)
                if not side==1:
                    continue
                if level==levels[0]:
                    for column in (-1,1):
                        tx=x+column*(width/2+.54)
                        block(wood,tx,level+glass_height/2,face+.09,.59,glass_height-.14,.19,shutter)
                        for rail in (-1,1):
                            block(wood,tx+rail*.248,level+glass_height/2,face+.196,.052,glass_height-.092,.065,shutter)
                        for rail in range(8):
                            block(wood,tx,level+.24+rail*.24,face+.194,.51,.09,.071,
                                  tuple(c*(.85 if rail%2==0 else 1.16) for c in shutter))
                else:
                    block(wood,x,level+.11,face+.37,width*.83,.27,.47,shutter)
                    for flower in range(8):
                        fx=x+(flower/7-.5)*width*.69
                        y=level+.31+rng.uniform(0,.12)
                        crown(stem,(fx,-face-.42,y),(.186,.132,.16),(.096,.154,.047),flower)
                        if flower%2:
                            crown(fall,(fx,-face-.38,y+.12),(.084,.086,.078),(.42,.158,.061),flower)

parts = []
for (zone, role), batch in batches.items():
    mesh = bpy.data.meshes.new(f"{zone} / {role}")
    mesh.from_pydata(batch.vertices, [], batch.faces)
    mesh.update()
    assert not mesh.validate(), "Invalid geometry in " + mesh.name
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.triangulate(bm, faces=[face for face in bm.faces if len(face.verts)>4])
    bm.to_mesh(mesh)
    bm.free()
    # Metre-scaled box projection preserves texture scale across the kit.
    uv = mesh.uv_layers.new(name="Metre-scale surface UV")
    for polygon in mesh.polygons:
        normal = polygon.normal
        axis = max(range(3), key=lambda a: abs(normal[a]))
        u,v = (a for a in range(3) if a != axis)
        for index in polygon.loop_indices:
            co = mesh.vertices[mesh.loops[index].vertex_index].co
            uv.uv[index].vector = (co[u]*.23, co[v]*.23)
    obj = bpy.data.objects.new(mesh.name, mesh)
    scene.collection.objects.link(obj)
    mesh.materials.append(materials[role])
    attr = mesh.color_attributes.new(name="Surface tone", type="FLOAT_COLOR", domain="POINT")
    attr.data.foreach_set("color", [v for color in batch.colors for v in color])
    if role in ("leaf","bark","canopy"):
        for face in mesh.polygons:
            face.use_smooth = True
    obj["runtime_camera_occluder"] = False
    obj["runtime_cast_shadow"] = zone in {"arrival-east","arrival-west","midway-east","avenue-west"} and role in {"leaf","bark"}
    obj["authoring"] = "Blender mesh and vertex colors"
    obj.select_set(True)
    mesh.calc_loop_triangles()
    parts.append([obj.name,len(mesh.loop_triangles)])

source = root / "assets/production/world-v1/main-park-gardens"
runtime = root / "assets/world-v1/main-park-gardens"
source.mkdir(parents=True,exist_ok=True)
runtime.mkdir(parents=True,exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(source/"gardens.blend"), compress=True)
file = runtime/"gardens.glb"
bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_selection=True,
                          export_extras=True,export_animations=False,export_vertex_color="ACTIVE",export_texcoords=False,
                          export_meshopt_compression_enable=True)
layout = {
    "asset": {"id":"main-park-gardens","url":"/assets/world-v1/main-park-gardens/gardens.glb","kind":"architecture",
              "bytes":file.stat().st_size,"sha256":hashlib.sha256(file.read_bytes()).hexdigest()},
    "parkLandscape": {"colliders":colliders,"lightMarkers":lights,"featureMarkers":spills},
}
(runtime/"layout.json").write_text(json.dumps(layout, indent=2)+"\n", encoding="utf-8")
print("PARTS", len(parts), "TRIANGLES",sum(n for _,n in parts),"TREES",sum(c["id"].startswith("garden-tree-") for c in colliders),
      "LANTERNS",len(lights),"GLB BYTES",file.stat().st_size)
