import bpy
import bmesh
import json
import tempfile
from pathlib import Path
from mathutils import Vector, Matrix
def fix_topology(mesh):
    bm=bmesh.new()
    bm.from_mesh(mesh)
    degenerate=[f for f in bm.faces if f.calc_area()<1.0e-10 or any(e.calc_length()<1.0e-7 for e in f.edges)]
    if degenerate:
        bmesh.ops.delete(bm, geom=degenerate, context='FACES')
    suspect=[e for e in bm.edges if len(e.link_faces)>2 or (e.is_manifold and not e.is_contiguous)]
    # Split every side of the local problem faces. Positions and UVs stay attached to their source corners.
    cut={edge for e in suspect for f in e.link_faces for edge in f.edges}
    if cut:
        bmesh.ops.split_edges(bm,edges=list(cut))
    remaining=set(bm.faces)
    while remaining:
        seed=remaining.pop();island=[seed];closed=True
        for face in island:
            for e in face.edges:
                if not e.is_manifold: closed=False
                for adj in e.link_faces:
                    if adj in remaining:remaining.remove(adj);island.append(adj)
        if not closed:continue
        origin=island[0].verts[0].co
        volume=0.
        for f in island:
            a,b,c=[v.co-origin for v in f.verts]
            volume+=a.dot(b.cross(c))/6.
        if volume < -1.e-9: bmesh.ops.reverse_faces(bm,faces=island)
    bm.to_mesh(mesh);bm.free();mesh.update()
root = Path(__file__).resolve().parent
source_cache = Path(tempfile.gettempdir()) / '507-art003-sources-trees'
names = ('tree_small_02','jacaranda_tree','island_tree_02')
heights=(4.62,6.15,4.25)
for id, target in zip(names, heights):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source_cache/id/'ready.gltf'))
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
    for o in meshes:
        lod='far' if 'far' in o.name else 'near'
        o['tier']=lod
        points=[o.matrix_world @ Vector(c) for c in o.bound_box]
        zmin=min(v.z for v in points)
        source_height=max(v.z for v in points)-zmin
        factor=target/source_height
        # Calibrate both LODs from the near crown; keep identical trunk footing in both tiers.
        if lod=='near': persist=(factor,zmin)
    factor,zmin=persist
    for o in meshes:
        matrix=(Matrix.Scale(factor,4) @ Matrix.Translation((0,0,-zmin)) @ o.matrix_world).copy()
        o.data.transform(matrix);o.matrix_world=Matrix.Identity(4)
        fix_topology(o.data)
        for slot in o.material_slots:
            m=slot.material
            m['tissue']='foliage' if 'leaves' in m.name else 'bark'
    for im in bpy.data.images:
        if im.size[0] and not im.packed_file: im.pack()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(root/(id+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(root/(id+'.glb')),export_format='GLB',export_meshopt_compression_enable=True,export_meshopt_extension='EXT_meshopt_compression',export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
