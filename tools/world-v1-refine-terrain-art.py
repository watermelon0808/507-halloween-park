"""Refine terrain art in Blender without changing the frozen physical contract.

The original editable source and exports are retained as the first-build baseline.
Only base/structures are re-exported; water and every authoritative surface stay.
"""
from pathlib import Path
import bpy, json, math, hashlib, random, shutil, sys
import numpy as np
from mathutils import Vector

R = Path(__file__).resolve().parents[1]
P = R / 'assets/production/world-v1/terrain'
OUT = R / 'assets/world-v1'
BASELINE = P / 'reviews/first-build'
BASELINE.mkdir(parents=True, exist_ok=True)
for name in ['terrain-base.glb', 'terrain-structures.glb']:
    if not (BASELINE / name).exists():
        shutil.copy2(OUT / name, BASELINE / name)
if not (BASELINE / 'report.json').exists():
    shutil.copy2(P / 'report.json', BASELINE / 'report.json')

digest = lambda path: hashlib.sha256(Path(path).read_bytes()).hexdigest()
protected = {str(p.relative_to(R)): digest(p) for p in [
    P / 'editable.blend', P / 'shared-terrain.json',
    R / 'src/world-v1/terrain-rules.js', OUT / 'terrain-water.glb',
]}
D = json.loads((P / 'shared-terrain.json').read_text(encoding='utf-8'))
bpy.ops.wm.open_mainfile(filepath=str(P / 'editable.blend'))
sys.path.insert(0, str(R / 'tools'))
import entrance_v2_common as C
base = bpy.data.collections['WORLD_V1_TERRAIN_BASE']
structures = bpy.data.collections['WORLD_V1_TERRAIN_STRUCTURES']
sky = D['sky']
cx, cy, floor = sky['center']['x'], -sky['center']['z'], sky['floor']
rx, ry = sky['radii']['x'], sky['radii']['z']
rng = random.Random(20261113)

def underside(x, y):
    r = math.hypot((x-cx)/rx, (y-cy)/ry)
    if r > 1 + 1e-5:
        return None
    r = min(1, r)
    profile = sky['undersideProfile']
    for (a, h), (b, k) in zip(profile, profile[1:]):
        if r <= b:
            return floor + h + (k-h)*(r-a)/(b-a)
    return floor-.5

def image_nodes(material):
    return [n for n in material.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]

old_soil = next(m for m in bpy.data.materials if m.get('e2_key') == 'soil')
old_slate = next((m for m in bpy.data.materials if m.get('e2_key') == 'slate'), None)
if old_slate is None:
    old_slate = C.texture_material('slate', (.065,.082,.092), .78, 0, 'slate', prefer_baked=True)
soil_color = next(n.image for n in image_nodes(old_soil) if 'basecolor' in n.image.name)

# The turf color is a packed Blender-authored derivative of the retained CC0
# soil photograph, with fine blades/grain rather than a uniform green factor.
texture_dir = P / 'visual-v2-textures'
texture_dir.mkdir(exist_ok=True)
w = h = 1024
photo = soil_color.copy()
if photo.packed_file:
    photo.unpack(method='REMOVE')
photo.scale(w, h)
pixels = np.empty(w*h*4, dtype=np.float32)
photo.pixels.foreach_get(pixels)
pixels = pixels.reshape(h, w, 4)
yy, xx = np.mgrid[0:h, 0:w]
noise = np.random.default_rng(151).random((h,w))
grain = np.clip(pixels[:,:,:3].mean(axis=2)*1.5, .11, .78)
fibres = (np.sin(xx*2.4 + np.sin(yy*.055)*6) > .82).astype(float)
patch = .86 + .12*np.sin(xx*.017)*np.cos(yy*.023) + .12*noise
color = np.stack([grain*.50, grain*.76, grain*.32], axis=2)*patch[:,:,None]
color += fibres[:,:,None] * np.array([.024,.037,.010])
rgba = np.ones((h,w,4), dtype=np.float32)
rgba[:,:,:3] = np.clip(color, 0, 1)
turf_image = bpy.data.images.new('W1_visual_v2_damp_turf_basecolor', width=w, height=h, alpha=True)
turf_image.colorspace_settings.name = 'sRGB'
turf_image.pixels.foreach_set(rgba.ravel())
turf_image.filepath_raw = str(texture_dir/'damp-turf-basecolor.png')
turf_image.file_format = 'PNG'; turf_image.save(); turf_image.pack()
bpy.data.images.remove(photo)

grass = old_soil.copy(); grass.name = 'W1_visual_v2_damp_meadow_turf'
grass['source_note'] = 'Blender-authored turf-color derivative of credited original CC0 soil photo; original untouched'
for node in image_nodes(grass):
    if 'basecolor' in node.image.name:
        node.image = turf_image
grass.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = .93
rock = old_slate.copy(); rock.name = 'W1_visual_v2_cold_dark_stratified_rock'
rock_light = next(m for m in bpy.data.materials if m.get('e2_key') == 'stone_dark').copy()
rock_light.name = 'W1_visual_v2_cliff_fracture_faces'
for mat in [rock, rock_light]:
    mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = .91
    mat['source_note'] = 'Existing credited CC0 slate/limestone photos; no unsupported shader-node dependency'

# No vertex is altered on any supporting terrain or road. Every material has
# the same UVs and existing tangent-normal map scale as its real photo source.
terrain_before = {}
material_counts = {'grass':0, 'soil':0, 'rock':0}
for obj in base.all_objects:
    if obj.type != 'MESH':
        continue
    terrain_before[obj.name] = digest_bytes = hashlib.sha256(np.array([v.co[:] for v in obj.data.vertices], dtype='<f4').tobytes()).hexdigest()
    obj.data.materials.clear()
    for m in [old_soil, grass, rock]: obj.data.materials.append(m)
    for face in obj.data.polygons:
        p = face.center
        slope = math.sqrt(max(0, 1-face.normal.z**2))
        patch = math.sin(p.x*.039 + math.sin(p.y*.021)*1.6) + .52*math.sin(p.y*.071-p.x*.021)
        # Beaches/riverbeds stay mineral. Meadow on gentle dry ground; exposed
        # sloping banks and high relief use the cold-rock photo material.
        if slope > .38 or p.z > 21 and slope > .16:
            idx = 2; key = 'rock'
        elif p.z > .9 and patch > -1.10:
            idx = 1; key = 'grass'
        else:
            idx = 0; key = 'soil'
        face.material_index = idx; material_counts[key] += 1
    obj['visual_v2_only_material_assignment'] = True

old_shell = bpy.data.objects.get('sky-island-sculpted-rock-underside')
assert old_shell
old_shell.data.materials.clear()
old_shell.data.materials.append(rock)
old_shell.data.materials.append(rock_light)
for v in old_shell.data.vertices:
    x,y = v.co.x,v.co.y
    r = math.hypot((x-cx)/rx,(y-cy)/ry)
    angle = math.atan2((y-cy)/ry,(x-cx)/rx)
    bound = underside(x,y)
    assert bound is not None
    # Recess facets INTO the physical island, exposing suspended columns below
    # that shell while staying strictly above the already-tested lower bound.
    relief = .28 + (4.2+4.8*math.sin(angle*11+r*13)**2+3*math.sin(angle*23-r*9)**2)*max(0,1-r)**.35
    v.co.z = min(floor-.15, bound+relief)
for f in old_shell.data.polygons:
    f.use_smooth = False
    f.material_index = int(rng.random()<.21)
C.uv_project(old_shell, 5)
old_shell['visual_envelope'] = 'All relief recessed above frozen analytic underside; support/top unchanged'

def new_rock(name, x, y, scale, seed):
    rand = random.Random(seed)
    n = 9
    vertices=[]; faces=[]
    low = underside(x,y)
    # Irregular fractured rings, with broad upper attachment and narrower
    # hanging layers. Actual surfaces are clipped inside the analytic island.
    depth = min(27, max(5, floor-low-1))
    for ring,(radius,t) in enumerate([(.30,0),(.63,.18),(1,.53),(.85,.8),(.74,1)]):
        for i in range(n):
            a = i/n*math.tau + .14*math.sin(ring*1.7+i*3.1)
            rad=scale*radius*(.85+.24*rand.random())
            px=x+math.cos(a)*rad; py=y+math.sin(a)*rad*.82
            r=math.hypot((px-cx)/rx,(py-cy)/ry)
            if r>.994:
                px=cx+(px-cx)*.994/r;py=cy+(py-cy)*.994/r
            b=underside(px,py)
            z=min(floor-.2,max(b+.33, low+.5+depth*t + (rand.random()-.5)*1.3))
            vertices.append((px,py,z))
    faces.append(tuple(reversed(range(n))))
    for row in range(4):
        for i in range(n):
            a=row*n+i; b=row*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    faces.append(tuple(4*n+i for i in range(n)))
    data=bpy.data.meshes.new(name);data.from_pydata(vertices,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);structures.objects.link(obj)
    for m in [rock,rock_light]:data.materials.append(m)
    for f in data.polygons:f.material_index=1 if rand.random()<.18 else 0
    C.uv_project(obj,5)
    obj['authoring']='Blender';obj['visual_v2_sky_rock']=True
    return obj

rocks=[]
for band,(radial,count,scale) in enumerate([(.30,16,11),(.52,30,12),(.73,40,9),(.88,48,6.5)]):
    for i in range(count):
        a=(i+.32*(band%2))/count*math.tau
        r=radial+rng.uniform(-.035,.035)
        rocks.append(new_rock('sky-v2-hanging-strata-%02d-%02d'%(band,i),cx+rx*r*math.cos(a),cy+ry*r*math.sin(a),scale*rng.uniform(.75,1.18),8100+band*100+i))

# Source keeps every authored rock separate; runtime joins by128m locality.
source=P/'editable-visual-v2.blend'
bpy.context.scene['terrain_visual_revision']='v2 grass/soil/rock biome materials and inward-clipped floating crags'
bpy.context.scene['physics_unchanged']=True
for im in bpy.data.images:
    if im.source=='FILE' and not im.packed_file:
        _=im.pixels[0];im.pack()
bpy.ops.wm.save_as_mainfile(filepath=str(source))

envelope_errors=[];samples=0;clearance=999
for obj in [old_shell,*rocks]:
    for f in obj.data.polygons:
        vs=[obj.data.vertices[i].co for i in f.vertices]
        probes=vs+[sum(vs,Vector())/len(vs)]
        probes += [(a+b)*.5 for a,b in zip(vs,vs[1:]+vs[:1])]
        for p in probes:
            bound=underside(p.x,p.y)
            if bound is None or p.z<bound-.03 or p.z>floor+.01:
                envelope_errors.append({'object':obj.name,'point':list(p),'bound':bound})
            if bound is not None:clearance=min(clearance,p.z-bound)
            samples+=1
assert not envelope_errors, envelope_errors[:3]
for name,sha in terrain_before.items():
    current=hashlib.sha256(np.array([v.co[:] for v in bpy.data.objects[name].data.vertices],dtype='<f4').tobytes()).hexdigest()
    assert current==sha,name

# Export compatible1K/512 derivatives, leaving packed2K source photos intact.
runtime_images={};texdir=P/'runtime-textures-visual-v2';texdir.mkdir(exist_ok=True)
for mat in bpy.data.materials:
    if not mat.use_nodes:continue
    for node in image_nodes(mat):
        old=node.image
        if old not in runtime_images:
            im=old.copy();im.name='W1_v2_runtime_'+old.name
            if im.packed_file:im.unpack(method='REMOVE')
            limit=512 if 'roughness' in old.name.lower() else 1024
            if max(im.size)>limit:
                factor=limit/max(im.size);im.scale(max(1,round(im.size[0]*factor)),max(1,round(im.size[1]*factor)))
            color='basecolor' in old.name.lower();im.file_format='JPEG' if color else 'PNG'
            im.filepath_raw=str(texdir/(im.name.replace('/','_').replace('\\','_')+('.jpg'if color else'.png')))
            im.save();im.pack();runtime_images[old]=im
        node.image=runtime_images[old]
deps=bpy.context.evaluated_depsgraph_get();groups={}
for obj in list(structures.all_objects):
    if obj.type!='MESH':continue
    if obj.modifiers:
        data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps));obj.modifiers.clear();obj.data=data
    c=obj.matrix_world@sum((Vector(p)for p in obj.bound_box),Vector())/8
    semantic='sky-rock'if obj.get('visual_v2_sky_rock')else'bridge'if'bridge'in obj.name else'road'if obj.get('roadId')else obj.name
    key=(math.floor(c.x/128),math.floor(c.y/128),tuple(m.name for m in obj.data.materials),semantic)
    groups.setdefault(key,[]).append(obj)
for key,items in groups.items():
    if len(items)<2:continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in items:o.select_set(True)
    bpy.context.view_layer.objects.active=items[0];bpy.ops.object.join();items[0].name='W1-visual-v2-batched-'+str(key)
exports=[]
for kind,col in [('base',base),('structures',structures)]:
    bpy.ops.object.select_all(action='DESELECT')
    for obj in col.all_objects:obj.select_set(True)
    path=OUT/f'terrain-{kind}.glb'
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_extras=True,export_materials='EXPORT',export_yup=True)
    exports.append({'id':kind,'path':path.relative_to(R).as_posix(),'sha256':digest(path),'bytes':path.stat().st_size})
assert all(digest(R/p)==sha for p,sha in protected.items())
report={'status':'authored visual revision; real viewer review pending','source':source.relative_to(R).as_posix(),'sourceSHA256':digest(source),'exports':exports,'protectedSHA256':protected,'allFrozenPhysicsAndWaterUnchanged':True,'supportingTerrainVerticesUnchanged':True,'terrainMaterialFaces':material_counts,'hangingRockObjects':len(rocks),'skyEnvelopeSurfaceSamples':samples,'minimumEnvelopeClearance':clearance,'skyEnvelopeViolations':envelope_errors,'originalSourceAndFirstBuildRetained':True,'visibleArtApproved':False,'runtimeFPSVerified':False}
(P/'visual-v2-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
(R/'output/world-v1-terrain-visual-v2-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('WORLD_V1_TERRAIN_VISUAL_V2_READY',json.dumps(report),flush=True)
