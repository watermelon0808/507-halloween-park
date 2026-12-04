"""Build the S01 day parterre and the S04 centrepiece footing in a new Blender file."""
from collections import defaultdict
import hashlib
import json
import math
from pathlib import Path
import random
import bpy

root = Path(__file__).resolve().parents[1]
runtime = root / 'assets/world-v1/main-park-v5/architecture'
source = root / 'assets/production/main-park-v5'
runtime.mkdir(parents=True, exist_ok=True)
source.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = 'METRIC'
palette = {
    'carved chalk': ('D4C6A8', .67, 0), 'aged brass': ('AA895B', .36, .55),
    'garden soil': ('423A2F', .98, 0), 'boxwood': ('3D6343', .83, 0),
    'foliage': ('759157', .72, 0), 'coral': ('D37588', .76, 0),
    'ivory': ('F1E7C9', .77, 0), 'honey': ('E9AD56', .76, 0),
    'lilac': ('AC9AC8', .79, 0), 'dark basalt': ('383746', .46, .20),
    'cut stone': ('696571', .58, .10), 'amethyst': ('9A76A8', .39, .26),
}
materials = {}
for name, (colour, rough, metal) in palette.items():
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    p = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    rgb = [int(colour[k:k+2],16)/255 for k in (0,2,4)]
    p.inputs['Base Color'].default_value = [((v+.055)/1.055)**2.4 if v>.04045 else v/12.92 for v in rgb]+[1]
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    materials[name]=material

# All building pieces are in metres. Share geometry per material and phase.
batches = defaultdict(lambda: ([], []))
tau = math.tau
def geometry(mode, material, vertices, faces):
    points, polygons = batches[mode,material]
    start=len(points)
    points.extend(vertices)
    polygons.extend(tuple(start+i for i in face) for face in faces)

def profile(mode, material, xy, rings, segments=96, cap=False):
    vertices=[(xy[0]+r*math.cos(i*tau/segments),xy[1]+r*math.sin(i*tau/segments),z)
              for r,z in rings for i in range(segments)]
    faces=[]
    for row in range(len(rings)-1):
        for i in range(segments):
            n=(i+1)%segments
            faces.append((row*segments+i,row*segments+n,(row+1)*segments+n,(row+1)*segments+i))
    if cap:
        last=(len(rings)-1)*segments
        center=len(vertices); vertices.append((*xy,rings[-1][1]))
        faces.extend((center,last+i,last+(i+1)%segments) for i in range(segments))
    geometry(mode,material,vertices,faces)

def foliage(x,y,z,r,height,shade,angle):
    # Five rounded tips and a raised folded centre keep the foliage legible in oblique sun.
    verts=[(x,y,z+height)]
    for j in range(10):
        a=angle+j*tau/10; length=r*(1 if j%2==0 else .55)
        verts.append((x+length*math.cos(a),y+length*math.sin(a),z+(.03 if j%2 else 0)))
    geometry('day',shade,verts,[(0,1+j,1+(j+1)%10) for j in range(10)])

def bloom(x,y,z,r,shade,angle):
    petals=6
    for i in range(petals):
        a=angle+i*tau/petals
        coords=[(.07,0,0),(.48,-.36,.14),(.93,-.27,.34),(1,0,.39),(.93,.27,.34),(.48,.36,.14),(.51,0,.23)]
        lift=.002*i
        verts=[(x+r*(u*math.cos(a)-v*math.sin(a)),y+r*(u*math.sin(a)+v*math.cos(a)),z+r*h+u*lift) for u,v,h in coords]
        geometry('day',shade,verts,[(6,j,(j+1)%6) for j in range(6)])
    profile('day','honey',(x,y),[(r*.14,z-.08),(r*.23,z+.016),(r*.175,z+.049)],7,True)

rng=random.Random(507)
floor=4.064
# The three tiers replace the sparse daytime planting, inside the approved Ø12 bed.
for outer,inner,top,shade in [(5.80,4.45,.47,'ivory'),(4.16,2.87,.72,'coral'),(2.63,0,1.00,'lilac')]:
    profile('day','carved chalk',(0,-49),[(outer-.03,floor+.345),(outer,floor+top-.07),
        (outer-.055,floor+top),(outer-.19,floor+top)],96)
    profile('day','garden soil',(0,-49),[(outer,floor+top-.07),(outer-.20,floor+top-.01)],96,True)
    r=outer-.33
    while r>inner:
        count=max(6,round(tau*r/.33))
        for j in range(count):
            a=tau*(j+.22*r+rng.uniform(-.12,.12))/count
            x,y=(r+rng.uniform(-.04,.04))*math.cos(a),-49+r*math.sin(a)
            z=floor+top+.015+rng.uniform(0,.035)
            foliage(x,y,z,.29,.18,rng.choice(('boxwood','foliage')),a)
            bloom(x+.045,y-.03,z+.13,rng.uniform(.117,.156),shade if rng.random()>.16 else 'ivory',a)
        r-=.34

# Broad stepped podium, concentric tooling marks, and a single seating
# surface at the recorded Hero sole elevation of 5.658 m.
for material,rings in [
    ('dark basalt',[(3.72,floor),(3.72,4.214),(3.62,4.264),(3.28,4.264),(3.28,4.432),(3.19,4.477),(2.91,4.477)]),
    ('cut stone',[(2.91,4.477),(2.91,4.632),(2.83,4.691),(2.64,4.691)]),
    ('aged brass',[(2.64,4.691),(2.65,4.744),(2.53,4.769)]),
    ('dark basalt',[(2.53,4.769),(2.42,4.846),(2.42,5.447),(2.51,5.501)]),
    ('cut stone',[(2.51,5.501),(2.56,5.546),(2.56,5.622),(2.48,5.658)]),
]:
    profile('both',material,(0,197),rings,96,material=='cut stone' and rings[-1][1]==5.658)
profile('night','amethyst',(0,197),[(2.410,4.898),(2.431,4.902),(2.431,4.932),(2.410,4.936)],96)
for i in range(24):
    a=tau*i/24;c=math.cos(a);s=math.sin(a)
    outline=[(0,5.322),(-.048,5.164),(0,5.01),(.048,5.164)]
    geometry('both','aged brass',[(r*c-u*s,197+r*s+u*c,z)
        for r in (2.405,2.425) for u,z in outline],
        [(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)])

for (mode,material),(vertices,faces) in batches.items():
    mesh=bpy.data.meshes.new(material+' '+mode)
    mesh.from_pydata(vertices,[],faces)
    mesh.validate();mesh.update()
    obj=bpy.data.objects.new(mesh.name,mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj['season']=mode;mesh.materials.append(materials[material])
    if material=='amethyst':
        shader=next(n for n in materials[material].node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        shader.inputs['Emission Color'].default_value=(.34,.14,.42,1)
        shader.inputs['Emission Strength'].default_value=1.5
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(source/'court-gardens.blend'))
p=runtime/'court-gardens.glb'
if bpy.ops.export_scene.gltf(filepath=str(p),export_format='GLB',export_extras=True)!= {'FINISHED'}:
    raise RuntimeError('Garden export failed')
(runtime/'court-gardens.json').write_text(json.dumps({'asset':p.name,
    'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'flowerbed':[0,4.064,49],
    'podiumHeight':1.594,'top':[0,5.658,-197]},indent=2)+'\n',encoding='utf8')
