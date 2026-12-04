"""Author the eight viewing entrances using the existing v5 queue geometry."""
import bpy
import hashlib
import json
import math
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
route_dir = repo / 'assets/world-v1/main-park-construction/routes'
target = repo / 'assets/world-v1/highland-access-004'
source = repo / 'assets/production/507-004-highland'
for folder in (target, source):
    folder.mkdir(parents=True, exist_ok=True)
routes = json.loads((route_dir / 'layout.json').read_text('utf-8'))
centers = json.loads((route_dir.parent / 'highland/layout.json').read_text('utf-8'))['centers']
surfaces = [s for s in routes['walkSurfaces'] if ':Highland queue ' in s['id']]
colliders = [s for s in routes['colliders'] if ':Highland queue ' in s['id']]
lights = []
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(route_dir / 'routes.glb'))
for obj in list(bpy.context.scene.objects):
    if not obj.name.startswith('Highland queue '):
        bpy.data.objects.remove(obj, do_unlink=True)

def material(name, rgb, roughness, metal=0, glow=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metal
    if glow:
        shader.inputs['Emission Color'].default_value = (*rgb, 1)
        shader.inputs['Emission Strength'].default_value = glow
    return mat

granite = material('Highland dressed warm granite', (.29,.275,.25), .82)
border = material('Highland dark stone edging', (.13,.142,.145), .76)
bronze = material('Highland patinated sign bronze', (.115,.065,.031), .44, .68)
enamel = material('Highland petrol enamel', (.035,.088,.087), .48, .15)
letters = material('Highland ivory enamel lettering', (.99,.76,.44), .49, .1, .48)
glass = material('Highland honey fixture', (1,.51,.16), .34, .08, 1.4)

def block(name,x,y,z,w,h,d,mat,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z,y))
    obj=bpy.context.object
    obj.name=name
    obj.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod=obj.modifiers.new('Rounded casting edge','BEVEL')
        mod.width=bevel
        mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj

font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc')
def label(x,y,z):
    text=bpy.data.curves.new('Viewing admission engraving','FONT')
    text.body='仅供观赏'
    text.font=font
    text.align_x='CENTER'
    text.align_y='CENTER'
    text.size=.39
    text.extrude=.005
    text.resolution_u=4
    obj=bpy.data.objects.new('Visitor-facing admission sign',text)
    bpy.context.collection.objects.link(obj)
    obj.location=(x,-z,y)
    obj.rotation_euler.x=math.pi/2
    text.materials.append(letters)
    return obj

def rail(bounds_id,x0,x1,y0,y1,z0,z1):
    colliders.append(dict(id='highland-004:'+bounds_id,gameBounds=dict(minX=x0,maxX=x1,minY=y0,maxY=y1,minZ=z0,maxZ=z1)))

def deck(name,x0,x1,z0,z1):
    height=4.092
    block(name,(x1+x0)/2,3.842,(z1+z0)/2,x1-x0,.5,z1-z0,granite)
    surfaces.append(dict(id='highland-004:'+name,gameVertices=[[x0,height,z0],[x1,height,z0],[x1,height,z1],[x0,height,z1]]))

for z in (-144,-196):
    for x0,x1 in ((-84,-5.5),(5.5,84)):
        deck('Gallery promenade '+str(x0)+' '+str(z),x0,x1,z+18.3,z+21.5)
        block('Stone drainage edging',(x0+x1)/2,3.829,z+21.59,x1-x0,.51,.18,border)
for ride,(x,y,z) in centers.items():
    gate=z+14.15
    # Close the old boarding mouth with an actual waist-high viewing rail.
    # Separate stacked sections give the plaque an enamel face and a brass lip.
    for side in (-1,1):
        block('Guard foot',x+side*2.49,y+.1,gate,.26,.2,.32,bronze,.029)
        block('Taper rail support',x+side*2.49,y+.56,gate,.115,.98,.14,bronze,.018)
    block('Viewing rail',x,y+.94,gate,5.1,.11,.13,bronze,.033)
    block('Lower guard bar',x,y+.4,gate,5.02,.055,.08,bronze,.016)
    block('Cast sign rim',x,y+.74,gate+.085,1.94,.52,.11,bronze,.045)
    block('Enamel inset',x,y+.74,gate+.148,1.88,.466,.031,enamel,.035)
    label(x,y+.75,gate+.17)
    for side in (-1,1):
        block('Capped rail light',x+side*2.49,y+1.1,gate,.16,.18,.17,glass,.04)
        block('Lamp hood',x+side*2.49,y+1.225,gate,.2,.075,.21,bronze,.028)
    rail(ride+'-viewing-rail',x-2.55,x+2.55,y+.12,y+1.075,gate-.09,gate+.17)
    # The little rail caps are emissive markers. A separate hooded wash under
    # the title board lights the enamel without reflecting a point in its brass.
    lights.append(dict(id='highland-004:'+ride,position=[x,y+2.64,z+14.7],candela=9,range=6.5,color='#ffbd7d'))

bpy.ops.wm.save_as_mainfile(filepath=str(source/'access.blend'))
result=target/'access.glb'
bpy.ops.export_scene.gltf(filepath=str(result),export_format='GLB',export_apply=True,export_cameras=False,export_lights=False,export_animations=False)
raw=result.read_bytes()
doc=dict(asset=dict(id='highland-access-004',kind='architecture',url='/assets/world-v1/highland-access-004/access.glb',bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest()),source='assets/production/507-004-highland/access.blend',queueSource=routes['asset']['url'],colliders=colliders,walkSurfaces=surfaces,lightMarkers=lights)
(target/'layout.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('HIGHLAND_ACCESS_READY',len(raw),doc['asset']['sha256'],len(colliders),len(surfaces),flush=True)
