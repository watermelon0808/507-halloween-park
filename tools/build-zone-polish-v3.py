"""Stage V3 district art without overwriting live models or the V2 sources.

Blender --background --factory-startup --python this_file -- forest sky ...
The archived V2 construction supplies editable base architecture and mechanics.
District extensions replace weak details and author new scenes and discoveries.
"""
import sys, json, hashlib
from pathlib import Path

DRIVER_BASE=Path(__file__).resolve().parents[1]
base_file=DRIVER_BASE/'tools/build-seven-zones.py'
base_code=base_file.read_text(encoding='utf-8').split('\nrequested=sys.argv',1)[0]
base_code=base_code.replace('v2_ecology();v2_gameplay();print(', 'v2_ecology();v2_gameplay();polish_zone();print(')
base_code=base_code.replace("scene['sevenZoneManifest']=json.dumps(manifest,ensure_ascii=False)","manifest['polish']=POLISH_REPORT;manifest['polishColliders']=POLISH_COLLIDERS;manifest['generation']=3;manifest['authoring']='Blender V3 authored regional refinement with embedded original and credited CC0 PBR';scene['sevenZoneManifest']=json.dumps(manifest,ensure_ascii=False)")
exec(compile(base_code,str(base_file),'exec'),globals())
OUT=DRIVER_BASE/'assets/production/seven-zones-v3'
RUNTIME=OUT/'runtime'
OUT.mkdir(parents=True,exist_ok=True);RUNTIME.mkdir(exist_ok=True)
# Deliberately keep the frozen base layout. Added solids are explicit in each
# report and become a separate shared client/server contract during publication.
LAYOUT_SOURCE=DRIVER_BASE/'assets/production/seven-zones-v2/layout.json'
POLISH_REPORT={};POLISH_COLLIDERS=[]
discovery_path=DRIVER_BASE/'output/realm-discoveries-contract.json'
DISCOVERY_CONTRACT=json.loads(discovery_path.read_text(encoding='utf-8')) if discovery_path.exists() else {}
MATERIAL_ROOT=OUT/'materials'
_v2_material=material

def material(name,color,kind='stone',metal=0,emission=False,alpha=1):
    mat=_v2_material(name,color,kind,metal,emission,alpha)
    if emission or alpha<1:return mat
    # Preserve carved masonry/metal/roof and palettes. The old soil and natural
    # rock no longer inherit a small procedural brick texture or brick normal.
    natural_soil=ZONE['id'] in ['forest','expedition'] and name in ['ground','paving']
    natural_rock=(name in ['ground','accent'] and ZONE['id'] in ['sky','underground']) or 'rock' in name.lower() or 'basalt' in name.lower()
    bark='bark' in name.lower() or ZONE['id']=='forest' and name=='wood'
    asset='bark_brown_02' if bark else 'forest_ground_04' if natural_soil else 'rock_boulder_dry' if natural_rock else None
    if not asset:return mat
    folder=MATERIAL_ROOT/asset/'game_512'
    for node in mat.node_tree.nodes:
        if node.type!='TEX_IMAGE' or not node.image:continue
        path=node.image.filepath.lower()
        role='nor_gl' if 'normal' in path else 'Rough' if 'roughness' in path else 'Diffuse' if '-color.' in path else None
        if not role:continue
        source=folder/(role+'.png')
        if not source.exists():raise RuntimeError('Required credited material missing: '+str(source))
        image=bpy.data.images.load(str(source),check_existing=True)
        image.colorspace_settings.name='sRGB' if role=='Diffuse' else 'Non-Color'
        image.pack();node.image=image
    mat['surface_source']='Poly Haven / '+asset+' / CC0-1.0'
    from io_scene_gltf2.blender.com.material_helpers import create_settings_group,get_gltf_node_name
    group_name=get_gltf_node_name();group=bpy.data.node_groups.get(group_name) or create_settings_group(group_name)
    settings=mat.node_tree.nodes.new('ShaderNodeGroup');settings.node_tree=group
    ao=bpy.data.images.load(str(folder/'AO.png'),check_existing=True);ao.colorspace_settings.name='Non-Color';ao.pack()
    ao_node=mat.node_tree.nodes.new('ShaderNodeTexImage');ao_node.image=ao
    mat.node_tree.links.new(ao_node.outputs['Color'],settings.inputs['Occlusion'])
    return mat

def polish_zone():
    global POLISH_REPORT,POLISH_COLLIDERS
    POLISH_REPORT={'stage':'authored-v3-under-review','userApproved':False,'generation':3}
    POLISH_COLLIDERS=[]
    wild=ZONE['id'] in ['forest','sky','underground','anime']
    file=DRIVER_BASE/('tools/zone-polish-wild-v3.py' if wild else 'tools/zone-polish-civil-v3.py')
    exec(compile(file.read_text(encoding='utf-8'),str(file),'exec'),globals())
    (polish_wild_zone if wild else polish_civil_zone)()
    site=next((s for s in DISCOVERY_CONTRACT.get('stations',[]) if s['zoneId']==ZONE['id']),None)
    if site:
        p=site['position'];a=site.get('yaw',0);color=PALETTES[ZONE['id']][6]
        LIGHT_MARKERS.append({'id':'discovery-'+ZONE['id']+'-practical','position':{'x':p['x']+.65*math.sin(a),'y':p['y']+1.9,'z':p['z']+.65*math.cos(a)},'color':'#'+''.join(f'{c:02x}'for c in color),'intensity':260})
    POLISH_REPORT['addedSolidCount']=len(POLISH_COLLIDERS)
    POLISH_REPORT['sourceExtension']=str(file.relative_to(DRIVER_BASE)).replace('\\','/')
    POLISH_REPORT['surfaceSources']='Original project PBR with selective Poly Haven CC0 soil/rock maps; sources.json records authors and hashes.'
    for box in POLISH_COLLIDERS:
        if not all(isinstance(box.get('min'+axis),(int,float)) and box['min'+axis]<box['max'+axis] for axis in ['X','Y','Z']):raise RuntimeError('Invalid authored solid: '+str(box))

_v2_preview=preview
def preview(zone_out):
    site=next((s for s in DISCOVERY_CONTRACT.get('stations',[]) if s['zoneId']==ZONE['id']),None)
    for marker in LIGHT_MARKERS:
        if not marker['id'].endswith('-interior'):continue
        data=bpy.data.lights.new('Authored interior fixture '+marker['id'],'POINT');data.energy=marker.get('intensity',110)*2.5;data.color=(1,.73,.45);data.shadow_soft_size=.65
        if hasattr(data,'use_shadow'):data.use_shadow=False
        lamp=bpy.data.objects.new('PREVIEW existing practical '+marker['id'],data);PREVIEW.objects.link(lamp);p=marker['position'];lamp.location=xyz((p['x'],p['y'],p['z']))
    if site:
        holder=bpy.data.objects.new('PREVIEW discovery at actual station',None);PREVIEW.objects.link(holder)
        p=site['position'];holder.location=xyz((p['x'],p['y'],p['z']));holder.rotation_euler.z=site.get('yaw',0)
        for original in list(ASSET.objects):
            if original.get('runtime_template')!=site['template']:continue
            copy=original.copy();copy.data=original.data;copy.hide_render=False;copy.parent=holder;copy.matrix_parent_inverse.identity();copy.matrix_basis=original.matrix_world.copy();PREVIEW.objects.link(copy)
    _v2_preview(zone_out)
    views=list(POLISH_REPORT.get('reviewViews',[]))
    if site:
        p=site['position'];a=site.get('yaw',0);c=math.cos(a);s=math.sin(a)
        views.insert(0,{'name':'discovery','position':[p['x']+3.2*c+4.5*s,p['y']+2.2,p['z']-3.2*s+4.5*c],'target':[p['x']+.1*s,p['y']+1.35,p['z']+.1*c],'lens':45})
    # Keep the real scene and all walls in these views, never a fake cutaway.
    for view in views:
        cam=bpy.data.objects.new('PREVIEW '+view['name'],bpy.data.cameras.new('Review '+view['name']));PREVIEW.objects.link(cam);bpy.context.scene.camera=cam
        cam.location=xyz(view['position']);cam.rotation_euler=(Vector(xyz(view['target']))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=view.get('lens',24)
        for night in [False,True]:
            for obj in PREVIEW.objects:
                if obj.type=='LIGHT' and obj.data.type=='SUN':obj.data.energy=.65 if night else 2.6;obj.data.color=(.52,.65,1) if night else (1,.92,.8)
                if obj.type=='LIGHT' and obj.data.type=='AREA':obj.data.color=(.5,.66,1) if night else (1,1,1)
            bpy.context.scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.3 if night else .65
            for mat in MAT.values():
                if mat.get('night_glow'):mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=2 if night else .15
            bpy.context.scene.render.filepath=str(zone_out/(view['name']+('-night' if night else '-day')+'.png'));bpy.ops.render.render(write_still=True)

requested=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else list(ZONES)
if any(id not in ZONES for id in requested):raise RuntimeError('V3 only stages the seven districts and two pools; common/train/booths are frozen.')
for id in requested:build(id)
