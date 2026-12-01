"""Restore the legible Chinese atelier front from the real V5 Tripo Blender shell.

Run Blender in background with the source wardrobe-editable.blend open, from the
repository directory. All world coordinates below are local Blender metres.
The negative X side is the public facade.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib
import json
import math
import runpy

import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = Path.cwd()
OUT = ROOT / 'output/main-park-v5/wardrobe-review'
ASSET = ROOT / 'assets/world-v1/main-park-v5/architecture/atelier-front-v6.glb'
SOURCE = ROOT / 'output/main-park-v5/asset-generation/wardrobe/blender-candidate-v02/wardrobe-editable.blend'
TITLE = '月影换装室'
OUT.mkdir(parents=True, exist_ok=True)
if Path(bpy.data.filepath).resolve() != SOURCE.resolve():
    raise ValueError('Open the measured v02 Tripo editable shell first.')

scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 3
shell = next(o for o in scene.objects if 'opened public shell' in o.name)
floor = next(o for o in scene.objects if 'solid waxed oak boards' in o.name)
original_faces = len(shell.data.polygons)
authored = []

def material(name, srgb, metal, rough, emission=None):
    mat = bpy.data.materials.new('Atelier v6 / '+name)
    mat.use_nodes = True
    def channel(x):
        x=x/255
        return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    col = tuple(channel(x) for x in bytes.fromhex(srgb)) + (1,)
    mat.diffuse_color = col
    sh = next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    sh.inputs['Base Color'].default_value = col
    sh.inputs['Metallic'].default_value = metal
    sh.inputs['Roughness'].default_value = rough
    if emission:
        sh.inputs['Emission Color'].default_value = col
        sh.inputs['Emission Strength'].default_value = emission
        mat['night_glow'] = True
        mat['night_emissive_strength'] = emission
    return mat

walnut = material('oil rubbed walnut','523b30',.04,.46)
bronze = material('satin architectural bronze','aa8550',.50,.42)
teal = material('glazed bottle-green enamel','244b48',.17,.42)
letters = material('champagne cut Chinese characters','ebd19b',.42,.38,.52)
pearl = material('hammered pale gold pinstripe','c7a56e',.44,.45)
stone = material('honed threshold limestone','cfbfaa',.02,.72)

def activate(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj

def bevel(obj, r):
    if r<=0:return
    mod=obj.modifiers.new('Hand-dressed edges','BEVEL')
    mod.width=r;mod.segments=3;mod.affect='EDGES'
    activate(obj);bpy.ops.object.modifier_apply(modifier=mod.name)

def repair(obj):
    bm=bmesh.new();bm.from_mesh(obj.data)
    if len(bm.faces):
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=0.000012)
        bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.000008)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(obj.data);bm.free();obj.data.update()

def prism(name, outline, front, rear, mat, edge=0):
    pts=[(x,y,z) for x in (front,rear) for y,z in outline]
    n=len(outline);faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    faces+= [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    data=bpy.data.meshes.new(name);data.from_pydata(pts,[],faces)
    obj=bpy.data.objects.new(name,data);scene.collection.objects.link(obj);data.materials.append(mat)
    repair(obj);bevel(obj,edge);authored.append(obj);return obj

def rounded_panel(w, z0, z1, clip):
    return [(-w+clip,z0),(w-clip,z0),(w,z0+clip),(w,z1-clip),(w-clip,z1),(-w+clip,z1),(-w,z1-clip),(-w,z0+clip)]

def box(name, center, dims, mat, edge):
    x,y,z=center;dx,dy,dz=dims
    return prism(name,[(y-dy/2,z-dz/2),(y+dy/2,z-dz/2),(y+dy/2,z+dz/2),(y-dy/2,z+dz/2)],x-dx/2,x+dx/2,mat,edge)

# The fantasy glyphs occupy a physical projecting awning, not just a flat
# texture. Cut through the awning body into its recessed support, leaving
# the original window pediments, limestone corbel above, and shop UVs in place.
bpy.ops.mesh.primitive_cube_add(size=1,location=(-4.82,0,2.765))
cutter=bpy.context.object;cutter.dimensions=(1.83,4.80,.815)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
cutter.data.materials.append(walnut)
cut=shell.modifiers.new('Remove obsolete lettering and old sign face','BOOLEAN')
cut.operation='DIFFERENCE';cut.solver='EXACT';cut.material_mode='TRANSFER';cut.object=cutter
activate(shell);bpy.ops.object.modifier_apply(modifier=cut.name)
bpy.data.objects.remove(cutter,do_unlink=True);shell.data.update()
cuts=[]
for y in [-1.45,-.9,-.45,0,.45,.9,1.45]:
    for z in [2.60,2.75,2.90,3.04]:
        hit,p,_,_=shell.ray_cast(Vector((-7,y,z)),Vector((1,0,0)))
        if not hit or p.x< -3.907: raise RuntimeError(('Old glyph remains',y,z,p[:]))
        cuts.append(p.x)

# A restrained Art Deco transom. Ring mouldings are offset and have distinct
# profiles; only the five characters carry warm glow at night.
prism('Enamel sign / tulip-shaped walnut transom',
      [(-2.28,2.365),(2.28,2.365),(2.28,2.43),(2.13,2.53),(2.04,2.71),(2.01,3.12),
       (1.95,3.16),(-1.95,3.16),(-2.01,3.12),(-2.04,2.71),(-2.13,2.53),(-2.28,2.43)],
      -4.304,-3.903,walnut,.015)
prism('Enamel sign / chased bronze bed',rounded_panel(2.035,2.403,3.131,.105),-4.340,-4.303,bronze,.009)
prism('Enamel sign / recessed green field',rounded_panel(1.987,2.439,3.102,.089),-4.346,-4.339,teal,.003)
# Real solids for cornice lips and the tall interior jamb faces. The leaves
# remain open, so the 2.84 m public entry is kept clear below the sign.
box('Sign eave / drip edge',(-4.114,0,3.146),(.59,4.17,.052),bronze,.012)
box('Sign eave / bottom moulding',(-4.137,0,2.387),(.52,4.55,.040),bronze,.009)
for side in (-1,1):
    y=side*1.615
    box('Door case / recessed walnut stile',(-3.82,y,1.205),(.28,.27,2.41),walnut,.015)
    box('Door case / outer bead',(-3.974,y+.083*side,1.21),(.04,.030,2.27),bronze,.007)
    box('Door case / inner bead',(-3.967,y-.083*side,1.28),(.036,.019,2.10),bronze,.005)
    box('Door case / limestone plinth',(-3.826,y,.12),(.36,.30,.22),stone,.018)
    box('Door case / reeded capital',(-3.836,y,2.245),(.34,.31,.16),bronze,.012)
box('Door case / lintel',(-3.84,0,2.296),(.31,3.52,.093),walnut,.012)
box('Door case / lintel inlay',(-4.000,0,2.304),(.018,3.44,.029),bronze,.006)

# The outline is converted to triangles; no font installation is needed in
# the browser. Individual stems remain crisp at the actual S11 approach.
curve=bpy.data.curves.new('Carved Simplified Chinese lettering','FONT')
curve.font=bpy.data.fonts.load('C:/Windows/Fonts/Dengb.ttf')
curve.body=TITLE;curve.align_x='CENTER';curve.align_y='CENTER'
curve.size=1.;curve.space_character=1.045;curve.resolution_u=5
curve.extrude=.013;curve.bevel_depth=.0019;curve.bevel_resolution=0
obj=bpy.data.objects.new('S11 Chinese fascia - '+TITLE,curve);scene.collection.objects.link(obj);curve.materials.append(letters)
activate(obj);bpy.ops.object.convert(target='MESH');obj=bpy.context.object
lo=Vector([min(v.co[k] for v in obj.data.vertices) for k in range(3)])
hi=Vector([max(v.co[k] for v in obj.data.vertices) for k in range(3)])
ratio=min(2.99/(hi.x-lo.x),.497/(hi.y-lo.y))
for v in obj.data.vertices:
    p=v.co.copy()
    v.co=(-4.345-(p.z-lo.z)*ratio, -(p.x-(lo.x+hi.x)/2)*ratio, 2.768+(p.y-(lo.y+hi.y)/2)*ratio)
repair(obj);obj['inscription']=TITLE;authored.append(obj)
# Geometric inlaid wing motifs produce a recognisable outline in peripheral view.
for side in (-1,1):
    for i in range(2):
        middle=side*(1.64+i*.105);height=.040+i*.019
        prism('Brass wing lozenge',[(middle-.038,2.766),(middle,2.766-height),(middle+.038,2.766),(middle,2.766+height)],
              -4.356,-4.345,pearl,.002)
for o in authored:
    o['commission']='S11 atelier / restored shop entrance'
# Merge rigid trim by material, retaining the inscription as a named editable mesh.
groups={}
for o in authored:
    if o.get('inscription'):continue
    groups.setdefault(o.data.materials[0],[]).append(o)
for mat,parts in groups.items():
    if len(parts)>1:
        activate(parts[0])
        for p in parts[1:]:p.select_set(True)
        bpy.ops.object.join()
    parts[0].name='S11 joinery / '+mat.name.split('/')[-1].strip()
pieces=[parts[0] for parts in groups.values()]+[obj]
bpy.context.view_layer.update()
# Save a clean, editable local derivative next to the proof renders.
for o in [shell,floor]+pieces: o.hide_render=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'atelier-editable-v6.blend'),compress=True)
activate(shell)
for o in [floor]+pieces:o.select_set(True)
helpers=runpy.run_path(str(ROOT/'tools/refine-main-park-tripo-gate.py'))
with TemporaryDirectory(prefix='twilight-atelier-front-maps-') as temp:
    helpers['runtime_maps']([shell,floor]+pieces,2048,temp)
    bpy.ops.export_scene.gltf(filepath=str(ASSET),use_selection=True,export_format='GLB',
        export_animations=False,export_cameras=False,export_lights=False,export_extras=True,
        export_meshopt_compression_enable=True,export_jpeg_quality=91)
audit={'source':str(SOURCE.relative_to(ROOT)), 'originalShellFaces':original_faces,
       'physicalCutBounds':{'removedToX':-3.905,'yz':[[-2.4,2.3575],[2.4,3.1725]]},
       'twentyEightOldInscriptionRaysAfterCut':{'count':len(cuts),'min':min(cuts),'max':max(cuts)},
       'inscription':TITLE,'glyphBounds':[(hi.x-lo.x)*ratio,(hi.y-lo.y)*ratio],
       'newTrimMeshObjects':len(pieces),'newTriangles':{}}
for o in pieces:
    o.data.calc_loop_triangles();audit['newTriangles'][o.name]=len(o.data.loop_triangles)
audit['sha256']=hashlib.sha256(ASSET.read_bytes()).hexdigest()
(OUT/'front-model-qa.json').write_text(json.dumps(audit,ensure_ascii=False,indent=2),encoding='utf-8')
print('ATELIER_V6_READY',len(pieces),ASSET.stat().st_size,flush=True)
