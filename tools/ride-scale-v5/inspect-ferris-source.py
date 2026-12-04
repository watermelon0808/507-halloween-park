"""Read-only source inventory for a candidate wheel. Run in a fresh Blender process.

blender --background --factory-startup --python-exit-code 1 --python inspect-ferris-source.py -- --input original.glb --output inspection.json
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import struct
import sys
import tempfile

import bpy
import numpy as np


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--import-triangle-limit", type=int, default=750000)
    parser.add_argument("--mesh-edge-limit", type=int, default=180000)
    parser.add_argument("--total-edge-limit", type=int, default=700000)
    parser.add_argument("--islands-per-mesh", type=int, default=800)
    options = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    if min(options.import_triangle_limit, options.mesh_edge_limit, options.total_edge_limit,
           options.islands_per_mesh) < 0:
        parser.error("limits must be nonnegative")
    if not options.input.is_file() or options.input.suffix.lower() != ".glb":
        parser.error("input must be an existing GLB")
    if options.output.suffix.lower() != ".json" or options.output.resolve() == options.input.resolve():
        parser.error("choose an output JSON file separate from the model")
    if not bpy.app.background:
        parser.error("use a separate background process, not an interactive session")
    return options


def container(path):
    with path.open("rb") as f:
        header = f.read(20)
        if len(header) != 20:
            raise ValueError("truncated GLB header")
        magic, version, length, chunk_length, tag = struct.unpack("<4sIII4s", header)
        if (magic, version, tag) != (b"glTF", 2, b"JSON") or length != path.stat().st_size:
            raise ValueError("expected a complete glTF 2.0 binary container")
        if chunk_length > min(length-20, 32*1024*1024):
            raise ValueError("invalid or unusually large JSON chunk")
        return json.loads(f.read(chunk_length))


def triangle_count(mode, count):
    if mode == 4:
        return count // 3
    return max(0, count-2) if mode in (5, 6) else 0


def describe_file(doc):
    accessors = doc.get("accessors", [])
    meshes = []
    for i, mesh in enumerate(doc.get("meshes", [])):
        primitives = []
        for primitive in mesh["primitives"]:
            attrib = primitive["attributes"]
            pos = accessors[attrib["POSITION"]]
            count = accessors[primitive.get("indices", attrib["POSITION"])]["count"]
            primitives.append({
                "mode":primitive.get("mode", 4),
                "position_accessor":attrib["POSITION"], "position_count":pos["count"],
                "local_position_accessor_min":pos.get("min"), "local_position_accessor_max":pos.get("max"),
                "uv_sets":sorted(k for k in attrib if k.startswith("TEXCOORD_")),
                "normals":"NORMAL" in attrib, "tangents":"TANGENT" in attrib,
                "triangles":triangle_count(primitive.get("mode", 4), count),
                "material":primitive.get("material"),
            })
        meshes.append({"mesh_index":i, "name":mesh.get("name"), "primitives":primitives,
                       "triangles":sum(p["triangles"] for p in primitives)})
    materials = []
    for i, mat in enumerate(doc.get("materials", [])):
        pbr = mat.get("pbrMetallicRoughness", {})
        slots = {k:slots[k] for slots in (pbr, mat) for k in
                 ("baseColorTexture","metallicRoughnessTexture","normalTexture","occlusionTexture","emissiveTexture")
                 if k in slots}
        materials.append({"index":i,"name":mat.get("name"),"texture_slots":slots,
                          "baseColorFactor":pbr.get("baseColorFactor",[1,1,1,1]),
                          "metallicFactor":pbr.get("metallicFactor",1),"roughnessFactor":pbr.get("roughnessFactor",1),
                          "extensions":list(mat.get("extensions",{}))})
    images = []
    for i, img in enumerate(doc.get("images", [])):
        uri = img.get("uri","")
        images.append({"index":i,"name":img.get("name"),"mime_type":img.get("mimeType"),"storage":
                       "bufferView" if "bufferView" in img else "data-uri" if uri.startswith("data:") else "external"})
    return {"axes":"glTF X/Y/Z, Y up", "mesh_definitions":len(meshes),
            "mesh_nodes_all_scenes":sum("mesh" in n for n in doc.get("nodes", [])),
            "unique_mesh_triangles":sum(m["triangles"] for m in meshes),
            "position_entries_across_primitives":sum(p["position_count"] for m in meshes for p in m["primitives"]),
            "meshes":meshes,"materials":materials,"images":images,"textures":doc.get("textures",[]),
            "required_extensions":doc.get("extensionsRequired",[])}


def mesh_islands(mesh, output_limit):
    """Count connected physical points without changing any mesh datablock."""
    pos = np.empty(len(mesh.vertices)*3, np.float32)
    mesh.vertices.foreach_get("co",pos)
    pos = pos.reshape(-1,3)
    unique, original = np.unique(pos,axis=0,return_inverse=True)
    original = original.reshape(-1)
    parents = list(range(len(unique)))
    def find(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i
    edges = np.empty(2*len(mesh.edges),np.int32)
    mesh.edges.foreach_get("vertices",edges)
    for a,b in original[edges].reshape(-1,2).tolist():
        ra, rb = find(a), find(b)
        if ra != rb: parents[rb] = ra
    roots = np.array([find(i) for i in range(len(unique))],dtype=np.int32)
    _, group = np.unique(roots,return_inverse=True)
    group = group.reshape(-1)
    per_vertex = group[original]
    counts = np.bincount(per_vertex)
    lo = np.full((len(counts),3),np.inf)
    hi = -lo.copy()
    np.minimum.at(lo,group,unique)
    np.maximum.at(hi,group,unique)
    starts = np.empty(len(mesh.polygons),np.int32)
    lengths = np.empty_like(starts)
    corner_verts = np.empty(len(mesh.loops),np.int32)
    mesh.polygons.foreach_get("loop_start", starts)
    mesh.polygons.foreach_get("loop_total", lengths)
    mesh.loops.foreach_get("vertex_index",corner_verts)
    tris = np.bincount(per_vertex[corner_verts[starts]],weights=lengths-2,minlength=len(counts)).astype(int)
    # Keep the main shell and large structural pieces if there are many disconnected screws.
    ordered = np.argsort(-tris,kind="stable")[:output_limit]
    return {"status":"measured","total_islands":len(counts),"reported_islands":len(ordered),
            "omitted_smallest":len(counts)-len(ordered),"exact_coincident_position_count":len(unique),
            "items":[{"rank":rank,"vertices":int(counts[i]),"triangles":int(tris[i]),
                      "local_bounds":[lo[i].tolist(),hi[i].tolist()]} for rank,i in enumerate(ordered,1)]}


def inspect_blender(source, opts):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(source),import_pack_images=False):
        raise RuntimeError("glTF import did not finish")
    objects = [ob for ob in bpy.context.scene.objects if ob.type == "MESH"]
    meshes = sorted({ob.data for ob in objects}, key=lambda m:len(m.edges))
    result = []
    remaining = opts.total_edge_limit
    for mesh in meshes:
        edges,vertices = len(mesh.edges),len(mesh.vertices)
        row = {"name":mesh.name,"vertices":vertices,"edges":edges,"triangles":len(mesh.loops)-2*len(mesh.polygons),
               "uv_layers":[uv.name for uv in mesh.uv_layers],
               "material_slots":[mat.name if mat else None for mat in mesh.materials]}
        if not vertices:
            row["islands"] = {"status":"empty"}
        elif edges > opts.mesh_edge_limit or vertices > opts.mesh_edge_limit+1 or edges > remaining:
            row["islands"] = {"status":"skipped_budget","remaining_global_edge_budget":remaining}
        else:
            row["islands"] = mesh_islands(mesh,opts.islands_per_mesh)
            remaining -= edges
        result.append(row)
    return {"status":"imported","version":bpy.app.version_string,"axes":"Blender XYZ, Z up",
            "mesh_objects_in_active_scene":len(objects),"unique_meshes_in_active_scene":len(result),
            "unique_triangles":sum(r["triangles"] for r in result),
            "mesh_placements":[{"name":ob.name,"mesh":ob.data.name,"world_matrix":[list(v) for v in ob.matrix_world],
                                "object_local_bounds":[list(ob.bound_box[0]),list(ob.bound_box[6])]} for ob in objects],
            "unique_meshes":result,
            "island_policy":"Object-local axes. Exactly coincident positions are treated as shared points for connectivity; overlapping but disconnected surfaces are not welded by distance. Figures describe the imported base meshes and rest pose, not mechanical part names. Largest islands by triangle count first."}


def main():
    opts = arguments()
    source, out = opts.input.resolve(), opts.output.resolve()
    doc = container(source)
    inventory = describe_file(doc)
    with source.open("rb") as stream:
        digest = hashlib.file_digest(stream,"sha256").hexdigest()
    budget = {"import_triangle_limit":opts.import_triangle_limit,"import_vertex_entry_limit":2000000,
              "import_decoded_buffer_bytes_limit":384*1024**2, "node_limit":30000,
              "mesh_edge_limit":opts.mesh_edge_limit,"total_edge_limit":opts.total_edge_limit,
              "islands_per_mesh":opts.islands_per_mesh}
    declared = sum(b.get("byteLength",0) for b in doc.get("buffers",[]))
    limits = (inventory["unique_mesh_triangles"]>opts.import_triangle_limit or
              inventory["position_entries_across_primitives"]>budget["import_vertex_entry_limit"] or
              max(source.stat().st_size,declared)>budget["import_decoded_buffer_bytes_limit"] or
              len(doc.get("nodes",[]))>budget["node_limit"])
    result = {"source":str(source),"sha256":digest,"bytes":source.stat().st_size,
              "budget":budget,"gltf":inventory,"blender":
              {"status":"skipped_import_budget","description":"GLB counts and PBR/UV declarations reported from the container. No Blender islands or decoded geometry were measured."}
              if limits else inspect_blender(source,opts)}
    out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile("w",dir=out.parent,suffix=".json",encoding="utf-8",delete=False) as dest:
        temp = Path(dest.name)
        try:
            json.dump(result,dest,ensure_ascii=False,allow_nan=False,indent=2)
            dest.write("\n")
        except Exception:
            dest.close()
            temp.unlink(missing_ok=True)
            raise
    os.replace(temp,out)
    print("FERRIS_INSPECT",result["blender"]["status"],inventory["mesh_definitions"],
          "mesh definitions",inventory["unique_mesh_triangles"],"triangles",str(out),flush=True)


main()
