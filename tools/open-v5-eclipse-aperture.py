"""Bore the S01 oculus through the Tripo shell, preserving its authored UVs."""
import json
import hashlib
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

root=Path(__file__).resolve().parents[1]
raw=root/'assets/world-v1/main-park-construction/entrance/tripo-gate-v03.glb'
out=root/'assets/world-v1/main-park-v5/architecture'
source=root/'assets/production/main-park-v5'
bpy.ops.wm.read_factory_settings(use_empty=True)
if bpy.ops.import_scene.gltf(filepath=str(raw))!={'FINISHED'}:
    raise RuntimeError('Source not loaded')
mesh=next(o for o in bpy.context.scene.objects if o.get('tripo_processed'))
for obj in list(bpy.context.scene.objects):
    if obj!=mesh:bpy.data.objects.remove(obj,do_unlink=True)
bm=bmesh.new()
bm.from_mesh(mesh.data)
bm.transform(mesh.matrix_world)
mesh.matrix_world=Matrix.Identity(4)
before=len(bm.faces)
cx,cz=.23,22.5
rx,rz=2.68,2.68/((18.6-4.064)/(22.5-4.064))
front_y=-24.02
rim_slope=(18.6-6.264)/(64-29.4)
slope=rim_slope/((18.6-4.064)/(22.5-4.064))
def aperture_z(vertex):
    return vertex.co.z-(vertex.co.y-front_y)*slope
faces=list(bm.faces)
active=[f for f in faces if min(v.co.x for v in f.verts)<=cx+rx+.04 and max(v.co.x for v in f.verts)>=cx-rx-.04
        and min(aperture_z(v) for v in f.verts)<=cz+rz+.04 and max(aperture_z(v) for v in f.verts)>=cz-rz-.04]
# Subtract a convex cylinder. BMesh interpolates loop data, including the
# source normal-map UVs. Geometry outside the medallion is never selected.
for i in range(64):
    a=math.tau*i/64
    normal=Vector((math.cos(a)/rx,-slope*math.sin(a)/rz,math.sin(a)/rz))
    center=Vector((cx+rx*math.cos(a),front_y,cz+rz*math.sin(a)))
    cut=[]
    for f in active:
        d=[(v.co-center).dot(normal) for v in f.verts]
        if min(d)<-0.000001 and max(d)>0.000001: cut.append(f)
    if cut:
        elements=set(cut)
        for f in cut: elements.update(f.edges);elements.update(f.verts)
        result=bmesh.ops.bisect_plane(bm,geom=list(elements),plane_co=center,plane_no=normal,dist=.000001)
        active.extend(f for f in result['geom'] if isinstance(f,bmesh.types.BMFace))
    active=[f for f in set(active) if f.is_valid and (f.calc_center_median()-center).dot(normal)<.000001]
if active:bmesh.ops.delete(bm,geom=active,context='FACES')
bmesh.ops.dissolve_degenerate(bm,dist=1e-6,edges=list(bm.edges))
bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
uv=bm.loops.layers.uv.active
if uv is None:raise RuntimeError('Source UVs missing')
for face in bm.faces:
    loops=list(face.loops)
    coords=[lp[uv].uv for lp in loops]
    area=(coords[1]-coords[0]).cross(coords[2]-coords[0])
    if abs(area)<1.2e-12:
        # A collapsed texel on a cut triangle should sample its immediate atlas neighborhood.
        u,v=coords[0]
        loops[1][uv].uv=(u+0.000025,v);loops[2][uv].uv=(u,v+0.000025)
# Thin remnant faces on the border moulding and tower cap sit over the
# intact textured surface. Locate these in model metres; exporter face IDs vary.
chips=[Vector(p) for p in [(-3.609375,-23.703125,25.104168),(-4.671875,-23.6875,23.6875),
          (.338542,-24.46875,25.75),(2.356292,-24.734375,24.893852),
          (18.619793,-20.640625,21.723959)]]
overlaps=[f for f in bm.faces if f.calc_area()<.004 and
          any((f.calc_center_median()-p).length_squared<.0000001 for p in chips)]
if overlaps:bmesh.ops.delete(bm,geom=overlaps,context='FACES')
for edge in list(bm.edges):
    if edge.is_valid and len(edge.link_faces)>2:
        # Split an accidental T junction in the source without opening a visible hole.
        bmesh.ops.split_edges(bm,edges=[edge])
bad_winding=[e for e in bm.edges if e.is_manifold and not e.is_contiguous]
if bad_winding:bmesh.ops.split_edges(bm,edges=bad_winding)
slivers=[f for f in bm.faces if f.calc_area()<1e-10]
if slivers:bmesh.ops.delete(bm,geom=slivers,context='FACES')
bm.normal_update()
bvh=BVHTree.FromBMesh(bm)
probes=[]
for u,v in [(0,0),(.7,0),(-.7,0),(0,.7),(0,-.7),(1.22,0),(-1.22,0),(0,1.23)]:
    start=Vector((cx+rx*u,-55,cz+rz*v+slope*(-55-front_y)))
    hit=bvh.ray_cast(start,Vector((0,1,slope)).normalized(),100)[0]
    probes.append({'offset':[u,v],'stone':hit is not None})
if any(p['stone'] for p in probes[:5]) or not all(p['stone'] for p in probes[5:]):
    raise RuntimeError('Aperture/stone border ray test failed '+str(probes))
bm.to_mesh(mesh.data);bm.free();mesh.data.update()
mesh.name='S01 cut stone gate with through oculus'
for image in bpy.data.images:
    if image.source=='FILE' and not image.packed_file: image.pack()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(source/'eclipse-gate.blend'))
p=out/'eclipse-gate.glb'
if bpy.ops.export_scene.gltf(filepath=str(p),export_extras=True,export_format='GLB')!={'FINISHED'}:
    raise RuntimeError('Gate export failed')
(out/'eclipse-gate.json').write_text(json.dumps({'asset':p.name,'sourceSha256':hashlib.sha256(raw.read_bytes()).hexdigest(),
    'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'beforePolygons':before,'afterPolygons':len(mesh.data.polygons),
    'centerGame':[0,18.6,29.4],'clearBoreMeters':5.36,'revealSlope':rim_slope,'rayChecks':probes},indent=2)+'\n',encoding='utf8')
