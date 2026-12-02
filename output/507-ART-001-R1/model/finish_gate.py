"""Targeted architectural revision on an immutable, hash-checked ART-001 master."""
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy

HERE = Path(__file__).resolve().parent
OLD = HERE.parents[1] / '507-ART-001/model'
F, B = -29.21, -22.15
O = 18.60
TAU = math.tau
ROOT = HERE / 'eclipse-gate-art001-r1'
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
base = Path(bpy.data.filepath)
assert base.resolve()==(OLD/'eclipse-gate-art001.blend').resolve()
assert digest(base)=='a6ba4cd75bfc84f0e0f2caa41a10a928e34e0c5aee03103609063678a9ea4519'
def mat(prefix):
    return next(m for m in bpy.data.materials if m.name.startswith(prefix))
def write_json(path, data):
    path.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
def sha_mesh(obj):
    import struct
    h=hashlib.sha256()
    for vertex in obj.data.vertices:h.update(struct.pack('<3f',*vertex.co))
    for poly in obj.data.polygons:
        h.update(struct.pack('<I',len(poly.vertices)))
        for idx in poly.vertices:h.update(struct.pack('<I',idx))
    return h.hexdigest()
before={o.name:sha_mesh(o) for o in bpy.context.scene.objects if o.type=='MESH'}
def apply_maps(material, prefix):
    for node in material.node_tree.nodes:
        if node.type!='TEX_IMAGE':continue
        name=node.image.name
        channel=next(ch for ch in ['color','roughness','normal'] if '-'+ch+'.' in name)
        file=HERE/'textures'/(prefix+'-'+channel+('.jpg' if channel=='color' else '.png'))
        img=bpy.data.images.load(str(file), check_existing=True)
        img.colorspace_settings.name='sRGB' if channel=='color' else 'Non-Color'
        img.pack()
        node.image=img
        node.label=prefix+' '+channel
wall=mat('01 |');cut=mat('02 |');roof=mat('05 |');roofalt=mat('06 |')
for m,name in [(wall,'Ashlar'),(cut,'Cut'),(roof,'Slate0'),(roofalt,'Slate1')]:
    apply_maps(m,name)
# Azimuthal charts follow the roof pitch and exclude finials and standing seam metal.
# Separate gore islands avoid pinching and circumferential stretch when approaching the finial.
def rechart():
    for ob in bpy.context.scene.objects:
        if ob.type!='MESH':continue
        mesh=ob.data
        if not any(m in (wall,roof,roofalt) for m in mesh.materials):continue
        uv=mesh.uv_layers.active
        tx=-17.7 if 'West' in ob.name else 17.7
        for p in mesh.polygons:
            material=mesh.materials[p.material_index]
            if material==wall:
                for idx in p.loop_indices:
                    u,v=uv.data[idx].uv
                    uv.data[idx].uv=(u*.5+(.157 if 'East' in ob.name else .03),v*.5+.271)
            if material not in (roof,roofalt) or 'standing seam' not in ob.name:continue
            if abs(p.normal.z)>.985 or p.area<.00001:continue
            sector=math.pi/8
            ca=math.atan2(p.center.y+25.52,p.center.x-tx)
            g=math.floor((ca+math.pi)/sector)
            mid=(g+.5)*sector-math.pi
            values=[]
            for idx in p.loop_indices:
                x,y,z=mesh.vertices[mesh.loops[idx].vertex_index].co
                a=math.atan2(y+25.52,x-tx)
                theta=(a-mid+math.pi)%TAU-math.pi
                length=math.hypot(x-tx,y+25.52)*theta
                values.append((length/3.18 + g*.113+.49, (z-20.68)*1.38/2.93+g*.018))
            # Preserve source's non-singular charts on the narrow overlap edges.
            if len(values)==3:
                a,b,c=values
                area=abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))
                if area<1.e-10:continue
            for idx,coord in zip(p.loop_indices,values):uv.data[idx].uv=coord
rechart()
# Very short radial reveals can collapse when reducing a 4m atlas to an 8m chart.
# Give only these narrow cut faces a tangent-plane projection about their own centre.
for ob in bpy.context.scene.objects:
    if ob.type!='MESH' or not any(m in (wall,roof,roofalt) for m in ob.data.materials):continue
    mesh=ob.data;uv=mesh.uv_layers.active
    for poly in mesh.polygons:
        coords=[uv.data[i].uv.copy() for i in poly.loop_indices]
        area=sum(p.x*q.y-p.y*q.x for p,q in zip(coords,coords[1:]+coords[:1]))
        if abs(area)>1.e-10:continue
        t=poly.normal.orthogonal().normalized();s=poly.normal.cross(t)
        for idx in poly.loop_indices:
            v=mesh.vertices[mesh.loops[idx].vertex_index].co-poly.center
            uv.data[idx].uv=(.5+v.dot(t)/4,.5+v.dot(s)/4)

class Pieces:
    def __init__(self): self.verts=[];self.faces=[]
    def shell(self,rings,cyclic):
        n=len(rings[0]); m=len(rings); offset=len(self.verts)
        self.verts.extend(p for ring in rings for p in ring)
        for j in range(m if cyclic else m-1):
            for i in range(n):
                jj=(j+1)%m;ii=(i+1)%n
                self.faces.append(tuple(offset+k for k in (j*n+i,j*n+ii,jj*n+ii,jj*n+i)))
        if not cyclic:
            self.faces.append(tuple(offset+i for i in reversed(range(n))))
            self.faces.append(tuple(offset+(m-1)*n+i for i in range(n)))
    def finish(self,name,material,season=None):
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(self.verts,[],self.faces);mesh.update()
        bm=bmesh.new();bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        for face in bm.faces:face.smooth=True
        for edge in bm.edges:edge.smooth=edge.is_manifold and edge.calc_face_angle(0)<math.radians(24)
        issues=dict(boundary_edges=sum(not e.is_manifold for e in bm.edges),
                    min_face_m2=min(f.calc_area() for f in bm.faces))
        assert not issues['boundary_edges'] and issues['min_face_m2']>1.e-9, (name,issues)
        bm.to_mesh(mesh);bm.free();mesh.update()
        ob=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(ob)
        mesh.materials.append(material)
        uv=mesh.uv_layers.new(name='Metric moulding charts')
        for poly in mesh.polygons:
            n=poly.normal
            for idx in poly.loop_indices:
                x,y,z=mesh.vertices[mesh.loops[idx].vertex_index].co
                if abs(n.z)>max(abs(n.x),abs(n.y)):coord=x,y
                elif abs(n.y)>abs(n.x):coord=(x if n.y<0 else -x),z
                else:coord=(-y if n.x<0 else y),z
                uv.data[idx].uv=(coord[0]/2.36, coord[1]/2.36)
        if season:ob['season']=season
        qa[name]=issues
        return ob

def rect(x,y,z,w,d,corner=.035):
    a=w*.5;b=d*.5;c=min(corner,a*.45,b*.45)
    return [(x+i,y+j,z) for i,j in [(-a+c,-b),(a-c,-b),(a,-b+c),(a,b-c),(a-c,b),(-a+c,b),(-a,b-c),(-a,-b+c)]]
def box_profile(batch, x, y, samples):
    batch.shell([rect(x,y,z,w,d) for z,w,d in samples],False)
def cylinder_band(batch, x, profile):
    # Ring section is a closed loop entirely within the structural stone below its lip.
    batch.shell([[(x+radius*math.cos(TAU*i/96),-25.52+radius*math.sin(TAU*i/96),z)
                  for i in range(96)] for z,radius in profile],True)
def linear_cornice(batch,xmin,xmax,yy,sg,profile):
    def at(x): return [(x,yy+sg*depth,z) for z,depth in profile]
    batch.shell([at(xmin),at(xmax)],False)
qa={}
stone=Pieces()
for x in (-17.70,17.70):
    cylinder_band(stone,x,[(16.99,6.31),(17.05,6.43),(17.14,6.52),(17.19,6.55),
        (17.24,6.55),(17.265,6.56),(17.32,6.62),(17.38,6.68),(17.44,6.71),
        (17.465,6.71),(17.48,6.69),(17.50,6.67),(17.53,6.68),(17.58,6.73),
        (17.60,6.79),(17.645,6.82),(17.715,6.84),(17.755,6.82),(17.79,6.73),
        (17.805,6.57),(17.05,6.29)])
    cylinder_band(stone,x,[(11.305,6.37),(11.341,6.49),(11.368,6.53),(11.394,6.545),
        (11.419,6.544),(11.446,6.534),(11.459,6.508),(11.474,6.455),(11.44,6.40)])
for x in (-8.35,8.35):
    for yy,sg in [(F,-1),(B,1)]:
        py=yy+sg*.14
        box_profile(stone,x,py,[(15.53,1.76,1.04),(15.565,1.92,1.18),(15.61,1.99,1.25),
            (15.654,2.02,1.28),(15.693,2.015,1.27),(15.724,1.98,1.245),
            (15.765,1.956,1.222),(15.81,1.966,1.23),(15.86,2.026,1.29),(15.905,2.12,1.37),
            (15.944,2.228,1.47),(15.979,2.29,1.505),(16.018,2.30,1.51),
            (16.039,2.272,1.48),(16.05,2.15,1.35)])
        box_profile(stone,x,py,[(16.302,2.35,1.50),(16.348,2.418,1.563),
            (16.365,2.45,1.59),(16.389,2.443,1.587),(16.402,2.413,1.549),
            (16.419,2.432,1.57),(16.448,2.53,1.65),(16.476,2.61,1.71),
            (16.544,2.61,1.71),(16.578,2.548,1.65),(16.591,2.39,1.46)])
        a,b=sorted([math.copysign(5.90,x),math.copysign(12.55,x)])
        linear_cornice(stone,a,b,yy,sg,[(17.079,.26),(17.09,.395),(17.129,.465),
            (17.173,.495),(17.213,.512),(17.239,.555),(17.274,.589),(17.317,.594),
            (17.349,.566),(17.37,.552),(17.392,.572),(17.428,.651),(17.454,.695),
            (17.509,.699),(17.54,.676),(17.558,.588),(17.49,.23)])
# Restore the drip and shadow under the rectangular crown, with a full carved cyma section.
for yy,sg,ztop in [(F,-1,22.74),(B,1,25.12)]:
    linear_cornice(stone,-6.207,6.207,yy,sg,[(ztop-.33,.095),(ztop-.31,.19),(ztop-.275,.25),
       (ztop-.235,.278),(ztop-.198,.28),(ztop-.163,.30),(ztop-.12,.344),(ztop-.102,.383),
       (ztop-.071,.392),(ztop-.046,.38),(ztop-.039,.32),(ztop-.065,.18)])
stone.finish('R1_Chiselled orders | tower cyma, crown drips, shoulder cornices and capitals',cut)

metal=bpy.data.materials.new('R1 | chased sun-brass · daytime eclipse bezel')
metal.use_nodes=True
shader=next(n for n in metal.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
shader.inputs['Base Color'].default_value=(.70,.44,.19,1)
shader.inputs['Metallic'].default_value=1;shader.inputs['Roughness'].default_value=.305
metal.diffuse_color=(.70,.44,.19,1)
# Smooth rounded front lip across the arc; deep side cove makes the rim readable from the pavement.
# The dark front-night shutter and original three emitter/archivolt rails are not edited.
brass=Pieces()
section=[(2.904,.305),(2.899,.390),(2.909,.448),(2.927,.499),(2.953,.525),
    (2.985,.528),(3.008,.516),(3.029,.482),(3.059,.441),(3.092,.419),
    (3.12,.424),(3.145,.449),(3.165,.450),(3.183,.428),(3.187,.39),
    (3.174,.358),(3.129,.300),(3.09,.244),(2.965,.258)]
steps=144
brass.shell([[(rad*math.cos(a),F-depth,O+rad*math.sin(a)) for rad,depth in section]
            for a in [math.radians(120.28+299.44*i/steps) for i in range(steps+1)]],False)
brass.finish('R1_Day | eclipse chased brass cove',metal,'day')

# Remove only old disconnected image datablocks from the working copy.
for photo in list(bpy.data.images):
    if photo.users == 0 and photo.type=='IMAGE':bpy.data.images.remove(photo)
for obj in bpy.context.scene.objects:
    if obj.get('season') in ('day','night'):obj.hide_set(False);obj.hide_render=False
for m in bpy.data.materials:
    if m.get('night_glow'):
        next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED').inputs['Emission Strength'].default_value=1.
bpy.context.view_layer.update()
assert all(sha_mesh(bpy.data.objects[n])==sha for n,sha in before.items())
write_json(HERE/'geometry-integrity.json',dict(parentBlend=digest(base),originalMeshes=before,
    allParentMeshCoordinatesAndFacesUnchanged=True,newMeshPreflight=qa,
    thicknessM=.528-.244,dayArcInnerRadiusM=2.899,dayArcOuterRadiusM=3.187,dayArcDegrees=299.44))
result=bpy.ops.export_scene.gltf(filepath=str(ROOT.with_suffix('.glb')),export_format='GLB',
                                 export_extras=True,export_cameras=False,export_lights=False)
assert result=={'FINISHED'},result
sys.path.insert(0,str(OLD))
import master_display
master_display.prepare(ROOT.with_suffix('.blend'))
print('ART001-R1 EXPORTED',ROOT)

