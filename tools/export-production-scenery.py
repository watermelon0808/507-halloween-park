"""Export the approved-for-integration static master, without modifying its blend."""
import bpy, bmesh, json, math, hashlib, struct
from collections import Counter, defaultdict
from pathlib import Path
from mathutils import Vector

BASE=Path(__file__).resolve().parents[1]
SOURCE=BASE/'assets/production/entrance-lake-v1/entrance-lake-v1.blend'
OUT=BASE/'assets/park'
source_hash=hashlib.sha256(SOURCE.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
bpy.context.window.scene=bpy.data.scenes['DAY_Overall']
scene=bpy.context.scene
allowed_names=['ASSET_ARCHITECTURE','ASSET_LANDSCAPE','ASSET_WATERFRONT_TERRAIN','ASSET_ENTRY_FESTIVAL_DETAILS']
allowed=set(o.as_pointer() for name in allowed_names for o in bpy.data.collections[name].all_objects)
instance_sources={'LANTERN_V1_EDITABLE','AUTHORED_HANGING_LANTERN_HEAD'}
export_collection=bpy.data.collections.new('RUNTIME_PRODUCTION_SCENERY')
scene.collection.children.link(export_collection)
dg=bpy.context.evaluated_depsgraph_get()
objects=[];mesh_cache={};removed=[];colliders=[]
rect={'minX':-64,'maxX':64,'minZ':-68,'maxZ':100}

def park(p):return [float(p.x),float(p.z),float(-p.y)]
def bounds(obj):
    p=[obj.matrix_world@Vector(c) for c in obj.bound_box]
    return {'minX':min(v.x for v in p),'maxX':max(v.x for v in p),'minY':min(v.z for v in p),'maxY':max(v.z for v in p),'minZ':min(-v.y for v in p),'maxZ':max(-v.y for v in p)}
def collider(name,b):
    b={k:round(float(v),4) for k,v in b.items()}
    b.update(id='production:'+name,source='production-scenery',category='main-scenery')
    colliders.append(b)

records=[]
for instance in dg.object_instances:
    evaluated=instance.object
    if evaluated.type!='MESH':continue
    original=evaluated.original
    is_instance=instance.is_instance
    parent=instance.parent.original if instance.parent else None
    is_allowed=original.as_pointer() in allowed
    if is_instance:
        is_allowed=bool(parent and parent.instance_collection and parent.instance_collection.name in instance_sources and parent.as_pointer() in allowed)
        # The tall street-lamp instance empties are direct authored master assets.
        if parent and parent.instance_collection and parent.instance_collection.name=='LANTERN_V1_EDITABLE':
            is_allowed=parent.name.startswith('Lantern_authored_instance_')
    if not is_allowed:continue
    if original.name.startswith(('Wheel_rim_practical','Carousel_eave_practical')):continue
    if original.name in {'rail_201','rail_202'}:
        removed.append(original.name)
        continue
    key=evaluated.data.as_pointer()
    if key not in mesh_cache:
        mesh_cache[key]=evaluated.data.copy()
    fixture_kind=parent.instance_collection.name if is_instance and parent and parent.instance_collection and parent.instance_collection.name in instance_sources else ''
    records.append((key,original,instance.matrix_world.copy(),fixture_kind,parent.name if fixture_kind else '',parent.matrix_world.copy() if fixture_kind else None))
fixture_roots={}
for key,original,instance_matrix,fixture_kind,fixture_id,fixture_matrix in records:
    data=mesh_cache[key]
    obj=bpy.data.objects.new(original.name,data)
    obj.matrix_world=instance_matrix
    obj['source_name']=original.name
    obj['runtimeRole']='architecture' if original.get('architecture_part') else 'landscape' if original.get('asset_kind') else 'scenery'
    obj['asset_kind']=original.get('asset_kind','')
    if fixture_kind:
        obj['fixtureKind']=fixture_kind;obj['fixtureId']=fixture_id
        fixture_roots[fixture_id]=fixture_matrix
    obj['castShadow']=bool(original.get('architecture_part') or original.get('asset_kind') in ['bare_oak','copper_beech','silver_birch','drooping_cedar','bench','barrel'] or 'Lantern' in original.name)
    export_collection.objects.link(obj)
    if original.name.startswith('Sculpted_lake_terrain'):
        obj.data=data.copy()
        bm=bmesh.new();bm.from_mesh(obj.data);bm.transform(obj.matrix_world);obj.matrix_world.identity()
        planes=[((64,0,0),(1,0,0)),((-64,0,0),(-1,0,0)),((0,68,0),(0,1,0)),((0,-100,0),(0,-1,0))]
        for co,no in planes:
            bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=.00001,plane_co=co,plane_no=no,clear_outer=True,clear_inner=False)
        for v in bm.verts:
            distance=min(v.co.x+64,64-v.co.x,v.co.y+100,68-v.co.y)
            factor=max(0,min(1,distance/8))
            v.co.z=-.08+(v.co.z+.08)*factor
        bm.to_mesh(obj.data);bm.free();obj.data.update()
        obj['runtimeRole']='terrain'
    if any(material and material.name=='Lake_water_preview' for material in data.materials):
        obj['runtimeRole']='water'
    objects.append(obj)
    kind=original.get('asset_kind','')
    if kind in ['bare_oak','copper_beech','silver_birch','drooping_cedar']:
        p=obj.matrix_world.translation;scale=max(obj.scale)
        collider(original.name,{'minX':p.x-.40*scale,'maxX':p.x+.40*scale,'minZ':-p.y-.40*scale,'maxZ':-p.y+.40*scale,'minY':0,'maxY':2.7*scale})
    elif kind in ['bench','barrel','urn','rail']:
        b=bounds(obj)
        if b['maxY']>.35:collider(original.name,b)
    elif original.name.startswith(('Lantern_authored_','Lantern_base')):
        pass

# Stable authored building proxies keep the central passage and manor approach open.
for side in [-1,1]:
    x=side*11
    collider('entrance-'+str(side),{'minX':x-1.65,'maxX':x+1.65,'minZ':54.35,'maxZ':57.9,'minY':0,'maxY':14.55})
for x,z,name in [(-11.7,43.5,'west-candle'),(11.7,43.5,'east-curiosity'),(-11.7,51.1,'west-ticket'),(11.7,51.1,'east-confectioner')]:
    collider(name,{'minX':x-2.45,'maxX':x+2.45,'minZ':z-2.9,'maxZ':z+2.9,'minY':0,'maxY':8.1})
collider('clock',{'minX':-13.55,'maxX':-8.45,'minZ':-24.55,'maxZ':-19.45,'minY':0,'maxY':22})
collider('manor-main',{'minX':-8.6,'maxX':8.6,'minZ':-46.5,'maxZ':-33.7,'minY':0,'maxY':15.8})
for x,z,r,h in [(-10,-40.4,2.85,22.4),(10,-38.7,2.5,18.5)]:
    collider('manor-tower-'+str(x),{'minX':x-r,'maxX':x+r,'minZ':z-r,'maxZ':z+r,'minY':0,'maxY':h})
for x in [-2.2,2.2]:collider('porch-column-'+str(x),{'minX':x-.3,'maxX':x+.3,'minZ':-32.7,'maxZ':-32.1,'minY':0,'maxY':5.1})

# Small near-entrance clutter is reduced, while benches, major shrubs and route structure remain.
for obj in list(objects):
    kind=obj.get('asset_kind','');p=obj.matrix_world.translation
    if kind in ['pumpkin','carved_pumpkin','leaf_litter','autumn_flowers'] and -p.y>34 and abs(p.x)<8:
        removed.append(obj['source_name']);objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)

def join_authored(name, parts, matrix=None):
    """Preserve exact evaluated source surfaces/UV/PBR; only reorganize meshes."""
    copies=[]
    inverse=matrix.inverted() if matrix is not None else None
    for part in parts:
        obj=bpy.data.objects.new('RUNTIME_join_source',part.data.copy())
        export_collection.objects.link(obj)
        obj.matrix_world=(inverse@part.matrix_world) if inverse is not None else part.matrix_world.copy()
        obj.data.transform(obj.matrix_world);obj.matrix_world.identity()
        copies.append(obj)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in copies:obj.select_set(True)
    bpy.context.view_layer.objects.active=copies[0]
    if len(copies)>1:bpy.ops.object.join()
    joined=bpy.context.object;joined.name=name
    unique=[];remap=[]
    for material in joined.data.materials:
        if material not in unique:unique.append(material)
        remap.append(unique.index(material))
    indices=[remap[polygon.material_index] for polygon in joined.data.polygons]
    joined.data.materials.clear()
    for material in unique:joined.data.materials.append(material)
    for polygon,index in zip(joined.data.polygons,indices):polygon.material_index=index
    if matrix is not None:joined.matrix_world=matrix
    return joined

fixture_templates={};fixture_before=0;fixture_after=0
fixtures=defaultdict(list)
for obj in objects:
    if obj.get('fixtureKind'):fixtures[(obj['fixtureKind'],obj['fixtureId'])].append(obj)
for (kind,identity),parts in fixtures.items():
    fixture_before+=len(parts)
    if kind not in fixture_templates:
        template=join_authored('Authored_fixture_'+kind,parts,fixture_roots[identity])
        fixture_templates[kind]=template.data
    else:
        template=bpy.data.objects.new('Authored_fixture_'+kind,fixture_templates[kind]);export_collection.objects.link(template)
        template.matrix_world=fixture_roots[identity]
    template['runtimeRole']='fixture';template['source_name']='Blender fixture material-batched '+kind;template['castShadow']=True
    for obj in parts:objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    objects.append(template);fixture_after+=1

# Shared plants/bulbs remain real instances. Unique authored curb, pier and
# architecture fragments consolidate only within a 20m spatial/material cell.
data_use=Counter(obj.data.as_pointer() for obj in objects)
cells=defaultdict(list)
for obj in objects:
    role=obj.get('runtimeRole')
    if role not in ['scenery','architecture'] or data_use[obj.data.as_pointer()]>=3:continue
    b=bounds(obj);x=(b['minX']+b['maxX'])/2;z=(b['minZ']+b['maxZ'])/2
    materials_key=tuple(material.name for material in obj.data.materials)
    cells[(role,math.floor(x/20),math.floor(z/20),materials_key,bool(obj.get('castShadow')))].append(obj)
cell_before=0;cell_after=0
for key,parts in cells.items():
    if len(parts)<2:continue
    joined=join_authored('Authored_static_cell_'+str(cell_after),parts)
    joined['runtimeRole']=key[0];joined['source_name']='Authored material/spatial cell';joined['castShadow']=key[4]
    for obj in parts:objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    objects.append(joined);cell_before+=len(parts);cell_after+=1

lights=[]
for obj in bpy.data.scenes['NIGHT_Overall'].objects:
    if obj.type!='LIGHT' or obj.data.type=='SUN':continue
    if obj.name.startswith(('Lantern_pool','Walkway_hanging_pool','Gate_stone_uplight','Gate_copper_letter_graze','Near_shore_low_graze','Pier_low_candle','Architectural_warm_pool')):
        lights.append({'id':obj.name,'position':park(obj.matrix_world.translation),'color':list(obj.data.color),'kind':obj.data.type.lower(),'sourcePower':obj.data.energy,'recommendedCandela':90 if obj.data.type=='POINT' else 140,'castShadow':False})

manifest={'schemaVersion':1,'status':'integrated-under-review','sourceBlend':'assets/production/entrance-lake-v1/entrance-lake-v1.blend','sourceSha256':source_hash,'coordinateSystem':'glTF Y-up, park world coordinates','replacementRegion':rect,'colliders':colliders,'lightMarkers':lights,'declutteredObjects':removed,'excluded':['ASSET_RIDES','PREVIEW_SKY','PREVIEW_ONLY','SOURCE_*','DAY_Lighting','NIGHT_Lighting','Wheel_rim_practical','Carousel_eave_practical'],'sourceUnchanged':True,'batching':{'fixturePiecesBefore':fixture_before,'fixtureNodesAfter':fixture_after,'fixtureSharedTemplates':len(fixture_templates),'staticCellPiecesBefore':cell_before,'staticCellsAfter':cell_after,'cellMeters':20},'adaptations':['Terrain clipped to the main park replacement rectangle; outer8m height blends to the old ground seam.','Sparse small pumpkin/leaf/flower clutter removed near the central entry path.','Offline main lake and inlet water shaders replaced with existing browser water shader.','Authored fixture parts joined by material into shared local templates; other static fragments grouped by material/20m cell, retaining their actual vertices and UV.']}
for image in bpy.data.images:
    if image.source=='FILE' and not image.packed_file:image.pack()
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
destination=OUT/'production-scenery.glb'
bpy.ops.export_scene.gltf(filepath=str(destination),export_format='GLB',use_selection=True,export_apply=True,export_texcoords=True,export_normals=True,export_materials='EXPORT',export_extras=True,export_cameras=False,export_lights=False,export_yup=True)
# Embed runtime contracts in the GLB, so clients need only one local asset request.
blob=destination.read_bytes();json_len=struct.unpack_from('<I',blob,12)[0]
gltf=json.loads(blob[20:20+json_len]);gltf['scenes'][gltf.get('scene',0)].setdefault('extras',{})['productionManifest']=manifest
encoded=json.dumps(gltf,separators=(',',':')).encode();encoded+=b' '*((-len(encoded))%4)
tail=blob[20+json_len:]
destination.write_bytes(struct.pack('<III',0x46546c67,2,12+8+len(encoded)+len(tail))+struct.pack('<II',len(encoded),0x4e4f534a)+encoded+tail)
manifest.update({'file':'assets/park/production-scenery.glb','bytes':destination.stat().st_size,'sha256':hashlib.sha256(destination.read_bytes()).hexdigest(),'meshes':len(gltf['meshes']),'nodes':len(gltf['nodes']),'materials':len(gltf.get('materials',[])),'embeddedImages':len(gltf.get('images',[])),'objects':len(objects),'sourceUnchanged':hashlib.sha256(SOURCE.read_bytes()).hexdigest()==source_hash})
(OUT/'production-scenery-report.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
layout='// Generated from the same Blender export contract embedded in production-scenery.glb.\n'
layout+='export const MAIN_SCENERY_REGION = Object.freeze('+json.dumps(rect,separators=(',',':'))+');\n'
layout+='export const MAIN_ROAD_CLEAR = Object.freeze({minX:-5,maxX:5,minZ:30,maxZ:100,minY:.3,maxY:2.4});\n'
layout+='export const MAIN_SCENERY_COLLIDERS = Object.freeze('+json.dumps(colliders,separators=(',',':'))+'.map(Object.freeze));\n'
layout+="export const MAIN_SCENERY_INDOORS = Object.freeze(MAIN_SCENERY_COLLIDERS.filter(box=>/production:(entrance-|west-candle|east-curiosity|west-ticket|east-confectioner|clock|manor-)/.test(box.id)));\n"
(BASE/'src/production-layout.js').write_text(layout,encoding='utf-8')
assert manifest['sourceUnchanged']
print('PRODUCTION_SCENERY_EXPORTED',json.dumps({k:v for k,v in manifest.items() if k not in ['colliders','lightMarkers']}),flush=True)
