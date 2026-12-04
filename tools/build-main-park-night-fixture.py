"""Build the sealed glass and fluted metal practical shared by main-park rides."""
import hashlib
import json
from math import cos, pi, sin
from pathlib import Path

import bmesh
import bpy

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/production/world-v1/ride-night-lights-01/night-fixture.blend"
OUTPUT = ROOT / "assets/world-v1/rides/night-fixture.glb"


def material(name, color, roughness, metallic, tint):
    result = bpy.data.materials.new(name)
    result.diffuse_color = color
    result.use_nodes = True
    shader = next(n for n in result.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    image = bpy.data.images.new(name + " finish", width=32, height=32, alpha=False)
    pixels = []
    for row in range(32):
        for col in range(32):
            value = .87 + .04*sin(col*.8 + row*.18) + .055*sin(row*.49)
            pixels.extend((value, value, value, 1))
    image.pixels = pixels
    image.pack()
    tex = result.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tint_node = result.node_tree.nodes.new("ShaderNodeMixRGB")
    tint_node.blend_type = "MULTIPLY"
    tint_node.inputs[0].default_value = 1
    tint_node.inputs[2].default_value = tint
    result.node_tree.links.new(tex.outputs["Color"], tint_node.inputs[1])
    result.node_tree.links.new(tint_node.outputs[0], shader.inputs["Base Color"])
    return result


def turned_mesh(name, profile, surface, ribs=0, sides=24):
    vertices, faces, uv_coords, loops = [], [], [], []
    for i, (height, radius) in enumerate(profile):
        loops.append(len(vertices))
        if radius == 0:
            vertices.append((0,0,height))
        else:
            for j in range(sides):
                angle = 2*pi*j/sides
                modulation = 1 + (ribs*cos(8*angle) if 3 <= i <= 5 else 0)
                vertices.append((radius*modulation*cos(angle),radius*modulation*sin(angle),height))
    for i in range(len(profile)-1):
        for j in range(sides):
            k=(j+1)%sides
            a,b=loops[i],loops[i+1]
            u,v=j/sides,(j+1)/sides
            low,high=i/(len(profile)-1),(i+1)/(len(profile)-1)
            if profile[i][1] == 0:
                faces.append((a,b+k,b+j));uv_coords.append((((u+v)/2,low),(v,high),(u,high)))
            elif profile[i+1][1] == 0:
                faces.append((a+j,a+k,b));uv_coords.append(((u,low),(v,low),((u+v)/2,high)))
            else:
                faces.append((a+j,a+k,b+k,b+j));uv_coords.append(((u,low),(v,low),(v,high),(u,high)))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    mesh.materials.append(surface)
    uv=mesh.uv_layers.new(name="Pressed Finish")
    for polygon,coords in zip(mesh.polygons,uv_coords):
        polygon.use_smooth=True
        for index,value in zip(polygon.loop_indices,coords):
            uv.data[index].uv=value
    edit=bmesh.new()
    edit.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(edit, faces=list(edit.faces))
    assert edit.calc_volume(signed=True)>0
    assert all(edge.is_manifold for edge in edit.edges)
    assert all(face.calc_area()>1e-6 for face in edit.faces)
    edit.to_mesh(mesh);edit.free()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


bpy.ops.wm.read_factory_settings(use_empty=True)
SOURCE.parent.mkdir(parents=True,exist_ok=True)
metal=material("Cast Bronze, Brushed",(.13,.079,.043,1),.53,.54,(.49,.34,.24,1))
glass=material("Pressed Optical Glass",(.57,.28,.12,1),.46,.06,(.92,.59,.34,1))
turned_mesh("Ride Light Housing",[
    (-.35,0),(-.35,.69),(-.30,.87),(-.18,.94),(-.06,.91),(.05,.95),
    (.14,.90),(.21,.98),(.27,.96),(.32,.90),(.34,.75),(.34,0)
],metal,.044)
turned_mesh("Ride Light Lens",[
    (.255,0),(.255,.715),(.34,.76),(.45,.745),(.58,.69),(.68,.60),
    (.75,.45),(.79,.29),(.812,.14),(.82,0)
],glass)
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE))
bpy.ops.export_scene.gltf(filepath=str(OUTPUT),export_format="GLB",export_animations=False)
payload=OUTPUT.read_bytes()
OUTPUT.with_suffix(".layout.json").write_text(json.dumps({"schemaVersion":1,"asset":{
    "id":"ride-night-fixture","kind":"fixture-template","url":"/assets/world-v1/rides/night-fixture.glb",
    "bytes":len(payload),"sha256":hashlib.sha256(payload).hexdigest()
}},indent=2)+"\n",encoding="utf-8")
