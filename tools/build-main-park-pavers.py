"""Author the entrance apron as individually beveled stone geometry."""
import hashlib
import json
from pathlib import Path
import random
import sys

import bpy


root = Path(sys.argv[sys.argv.index("--") + 1])
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(31017)
vertices, faces, colors = [], [], []

# Metres. Game Y is Blender Z and game Z is negative Blender Y.
# The shallow bevel sits over the existing continuous collision plane.
def block(x, north, width, depth, top, shade):
    bevel = min(width, depth) * rng.uniform(.065, .115)
    w, d = width / 2, depth / 2
    perimeter = [(-w + bevel, -d), (w - bevel, -d), (w, -d + bevel), (w, d - bevel),
                 (w - bevel, d), (-w + bevel, d), (-w, d - bevel), (-w, -d + bevel)]
    base = len(vertices)
    corner = [rng.uniform(.968, 1.026) for _ in perimeter]
    heights = [rng.uniform(-.002, .002) for _ in perimeter]
    for layer, (scale, y, light) in enumerate(((.99, 3.997, .42), (1, top - .014, .64), (.93, top, 1))):
        for idx, (a, b) in enumerate(perimeter):
            vertices.append((x + a * scale * corner[idx], north + b * scale * corner[idx], y+heights[idx]))
            tone = shade * light * rng.uniform(.92, 1.09)
            colors.append((tone, tone * .943, tone * .86, 1))
    for band in range(2):
        for i in range(8):
            a = base + band * 8 + i
            b = base + band * 8 + (i + 1) % 8
            faces.append((a, b, b + 8, a + 8))
    faces.append(tuple(base+i for i in reversed(range(8))))
    cap = len(vertices)
    vertices.append((x, north, top + .0015))
    colors.append((shade, shade*.947, shade*.87, 1))
    for i in range(8):
        faces.append((base+16+i,base+16+(i+1)%8,cap))

for row in range(61):
    north = -70 + .39 * row
    x = -5.25
    if row % 2:
        block(x+.145, north, .277, .375, 4.036, .205)
        x += .30
    while x < 5.15:
        width = min(5.26-x,rng.uniform(.45,.66))
        if width < .15:
            break
        center = x + width/2
        edge = abs(center) > 4.25
        block(center,north,width-.016,.374,4.034+rng.uniform(-.004,.005),
              rng.uniform(.14,.26)*(1.24 if edge else 1))
        x += width

mesh=bpy.data.meshes.new("Individually cut limestone setts")
mesh.from_pydata(vertices,[],faces)
mesh.update()
rock=bpy.data.objects.new("Entrance limestone paver apron",mesh)
bpy.context.scene.collection.objects.link(rock)
material=bpy.data.materials.new("Warm-grey worn limestone")
material.use_nodes=True
bsdf=next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
bsdf.inputs["Roughness"].default_value=.79
bsdf.inputs["Base Color"].default_value=(1,1,1,1)
mesh.materials.append(material)
vertex_color=mesh.color_attributes.new(name="Stone tone",type="FLOAT_COLOR",domain="POINT")
for value,color in zip(vertex_color.data,colors):
    value.color=color
rock["runtime_cast_shadow"]=False
rock["runtime_camera_occluder"]=False
bpy.context.view_layer.objects.active=rock
rock.select_set(True)
source=root/"assets/production/world-v1/entrance-paving"
runtime=root/"assets/world-v1/entrance-paving"
source.mkdir(parents=True,exist_ok=True)
runtime.mkdir(parents=True,exist_ok=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(source/"limestone.blend"),compress=True)
glb=runtime/"limestone.glb"
bpy.ops.export_scene.gltf(filepath=str(glb),export_format="GLB",use_selection=True,
                          export_extras=True,export_animations=False,export_vertex_color="ACTIVE",
                          export_meshopt_compression_enable=True)
data=glb.read_bytes()
mesh.calc_loop_triangles()
assert not mesh.validate(verbose=False), "Geometry changed during validation"
(runtime/"layout.json").write_text(json.dumps({"asset":{
    "id":"entrance-paving","kind":"architecture","url":"/assets/world-v1/entrance-paving/limestone.glb",
    "bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),
}},indent=2),encoding="utf-8")
print(f"{len(vertices)} vertices, {len(mesh.loop_triangles)} triangles, {len(data)} bytes")
