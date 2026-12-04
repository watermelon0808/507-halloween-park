"""Build fitted, editable food displays for the two existing v5 entrance carts."""
from pathlib import Path
from math import cos, sin, pi, tau
import hashlib
import json
import random

import bpy
import bmesh

root = Path(__file__).resolve().parents[1]
runtime = root / "assets/world-v1/main-park-v5/architecture"
production = root / "assets/production/main-park-v5"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
rng = random.Random(50712)


def linear(value):
    x = value / 255
    return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4


def material(name, rgb, roughness, metallic=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    mat.diffuse_color = tuple(map(linear, rgb)) + (1,)
    bsdf.inputs["Base Color"].default_value = mat.diffuse_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


palette = {
    "linen": material("Warm cream sailcloth", (240, 214, 172), .82),
    "ochre": material("Marigold woven canvas", (209, 111, 57), .78),
    "rose": material("Brick-pink woven canvas", (180, 71, 62), .76),
    "trim": material("Dark oak and stitched edge", (104, 49, 30), .62),
    "metal": material("Old brushed brass", (193, 148, 79), .42, 1),
    "paper": material("Butter-cream paper", (240, 226, 187), .82),
    "waffle": material("Toasted waffle cones", (191, 125, 64), .74),
    "mango": material("Mango sorbet", (231, 166, 68), .86),
    "strawberry": material("Strawberry sorbet", (213, 106, 123), .82),
    "mint": material("Mint ice cream", (129, 190, 155), .79),
    "caramel": material("Caramelised popcorn", (211, 155, 66), .72),
    "enamel": material("Bottle-green enamel", (57, 136, 123), .32),
}


class Cart:
    def __init__(self, name, x, z, fabric):
        self.name = name
        self.origin = (x, -z, 4.084)
        self.fabric = fabric
        self.vertices, self.faces, self.colors = [], [], []

    def part(self, vertices, faces, color):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(offset + index for index in face) for face in faces)
        self.colors.extend([color] * len(faces))

    def cuboid(self, x, y, z, w, d, h, color):
        vertices = [(x+u*w/2, y+v*d/2, z+t*h/2)
                    for t in (-1, 1) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
        self.part(vertices, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], color)

    def lathe(self, x, y, rings, color, n=10, wobble=0):
        vertices = []
        for j, (radius, height) in enumerate(rings):
            for i in range(n):
                angle = i * tau / n
                t = radius * (1 + wobble * sin(angle*3 + j*.47))
                vertices.append((x + t*cos(angle), y + t*sin(angle), height))
        faces = [tuple(reversed(range(n)))]
        for row in range(len(rings)-1):
            for k in range(n):
                a = row*n+k
                b = row*n+(k+1)%n
                faces.append((a,b,b+n,a+n))
        last=(len(rings)-1)*n
        faces.append(tuple(last+i for i in range(n)))
        self.part(vertices, faces, color)

    def canopy(self):
        # Each woven panel has thickness, a tailored arch and a weighted hem.
        strips = 11
        length = 1.99
        for j in range(strips):
            lo = (j/strips - .5)*length + .0016
            hi = ((j+1)/strips - .5)*length - .0016
            panel_color = self.fabric if j%2 == 0 else "linen"
            profile = [
                (-.668,1.835),(-.658,1.97),(-.54,2.05),(-.34,2.15),
                (-.14,2.196),(.10,2.214),(.35,2.16),(.58,2.039),(.628,1.986),
            ]
            section = profile + [(y+.017,z-.018) for y,z in reversed(profile)]
            size = len(section)
            vertices = [(x,y,z) for x in (lo,hi) for y,z in section]
            faces = [tuple(reversed(range(size))),tuple(range(size,2*size))]
            faces.extend((i,(i+1)%size,(i+1)%size+size,i+size) for i in range(size))
            self.part(vertices, faces, panel_color)
            # Edge cord and alternating soft scallops operate at a separate depth.
            center=(lo+hi)/2
            for k in range(5):
                u=(k+.5)/5
                x=lo+(hi-lo)*u
                drop=.065*sin(pi*u)
                self.cuboid(x,-.659,1.82-drop*.5,(hi-lo)/5-.002,.034,.063+drop,panel_color)
            self.cuboid(center,-.645,1.878,hi-lo,.024,.014,"trim")
        for x in (-.65,.65):
            self.cuboid(x,0,1.909,.052,1.028,.064,"trim")

    def finish(self):
        mesh = bpy.data.meshes.new(self.name + " · physical details")
        mesh.from_pydata(self.vertices, [], self.faces)
        used = list(dict.fromkeys(self.colors))
        for color in used:
            mesh.materials.append(palette[color])
        for face, color in zip(mesh.polygons, self.colors):
            face.material_index = used.index(color)
        bm=bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        assert all(edge.is_manifold for edge in bm.edges)
        assert all(face.calc_area() > 1e-9 for face in bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        obj=bpy.data.objects.new(self.name,mesh)
        obj.location=self.origin
        obj["season"]="day"
        scene.collection.objects.link(obj)
        return obj


west=Cart("冰淇淋车 · 橙白条纹篷与七款雪糕", -9.4,42.2,"ochre")
west.canopy()
west.cuboid(0,.10,1.133,1.34,.31,.092,"trim")
west.cuboid(0,.218,1.279,1.22,.159,.063,"metal")
for i in range(7):
    x=(i-3)*.169
    y=.215
    z=1.315
    west.lathe(x,y,[(.014,z),(.028,z+.042),(.058,z+.148),(.061,z+.166)],"waffle",10,.08)
    west.lathe(x,y,[(.040,z+.145),(.070,z+.190),(.060,z+.233),(.028,z+.266),(.010,z+.277)],
              ("mint","mango","strawberry","paper")[i%4],12,.09)
for x in (-.58,.58):
    west.lathe(x,-.25,[(.055,1.105),(.072,1.235),(.077,1.270)],"enamel",12)
    west.lathe(x,-.25,[(.079,1.270),(.082,1.286)],"metal",12)
west.finish()

east=Cart("爆米花车 · 砖粉条纹篷与爆米花纸杯",9.4,41.5,"rose")
east.canopy()
east.cuboid(0,.10,1.13,1.32,.36,.078,"trim")
east.cuboid(0,.219,1.25,1.27,.21,.066,"metal")
for i in range(5):
    x=(i-2)*.222
    y=.13 if i%2 == 0 else .217
    z=1.285 if i%2 == 0 else 1.292
    h=.225-.03*(i%2)
    east.lathe(x,y,[(.055,z),(.063,z+.04),(.089,z+h-.018),(.094,z+h)],"rose",12)
    east.lathe(x,y,[(.095,z+h-.004),(.098,z+h+.018)],"paper",12)
    for k in range(13):
        angle=rng.random()*tau
        r=.081*rng.random()**.5
        px,py=x+cos(angle)*r,y+sin(angle)*r
        pz=z+h-.004+rng.uniform(0,.035)
        size=rng.uniform(.021,.036)
        east.lathe(px,py,[(.008,pz),(size*.60,pz+size*.48),(size*.53,pz+size*.86),(.006,pz+size)],
                  "paper" if k%5 else "caramel",7,.18)
east.finish()

production.mkdir(parents=True,exist_ok=True)
runtime.mkdir(parents=True,exist_ok=True)
blend=production/"entrance-food-displays.blend"
asset=runtime/"entrance-food-displays.glb"
bpy.ops.wm.save_as_mainfile(filepath=str(blend))
bpy.ops.export_scene.gltf(filepath=str(asset),export_format="GLB",export_extras=True,
                         export_texcoords=False,export_animations=False)
manifest = {
    "url": "/assets/world-v1/main-park-v5/architecture/" + asset.name,
    "bytes": asset.stat().st_size,
    "sha256": hashlib.sha256(asset.read_bytes()).hexdigest(),
    "editableBlenderSha256": hashlib.sha256(blend.read_bytes()).hexdigest(),
    "mode":"day",
    "gameOrigins":[[-9.4,4.084,42.2],[9.4,4.084,41.5]],
    "meshes": [{"name":o.name,"triangles":len(o.data.polygons)} for o in scene.objects],
    "meshQA":"All triangle areas positive, all solid component edges manifold, normals reconciled.",
}
asset.with_suffix(".json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
print(json.dumps(manifest,ensure_ascii=False))
