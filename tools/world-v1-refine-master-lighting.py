"""Light the actual W1 scene and author a small independent practical-fixture pack.

Default: CPU apply/save/export only. No render is launched without --render.
After that: Blender -b --python this-file -- --reuse --render --gpu --views entrance,park-lake
"""
from pathlib import Path
import bpy,math,json,hashlib,sys,argparse,datetime,array,struct,shutil
from mathutils import Vector,Matrix

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_common_support import runtime_textures
MASTER=ROOT/'assets/production/world-v1/master';SOURCE=MASTER/'world-v1.blend';TARGET=MASTER/'world-v1-lighting-v2.blend';OUT=MASTER/'lighting-v2';OUT.mkdir(exist_ok=True)
PACK=ROOT/'assets/production/world-v1/practicals';PACK.mkdir(parents=True,exist_ok=True);RUNTIME=ROOT/'assets/world-v1';(RUNTIME/'practicals').mkdir(exist_ok=True)
parser=argparse.ArgumentParser();parser.add_argument('--reuse',action='store_true');parser.add_argument('--render',action='store_true');parser.add_argument('--gpu',action='store_true');parser.add_argument('--views',default='entrance,park-lake,overview,sky,forest,ocean,underground,academy,ancient,anime');parser.add_argument('--samples',type=int,default=64);parser.add_argument('--width',type=int,default=1600)
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
def sha(p):
    with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,value):Path(p).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def game(p):return {'x':p[0],'y':p[2],'z':-p[1]}
def bbox(obj):return [obj.matrix_world@Vector(p)for p in obj.bound_box]
def centroid(obj):return sum(bbox(obj),Vector())/8
def vector(p):return Vector((p['x'],-p['z'],p['y']))
def ride_id(obj):
    while obj:
        if obj.name.startswith('ride-'):return obj.name[5:]
        obj=obj.parent
    return None
def geometry_signature(objects):
    h=hashlib.sha256();seen=set()
    for obj in sorted(objects,key=lambda o:o.name):
        h.update(obj.name.encode());h.update(array.array('d',[v for row in obj.matrix_world for v in row]).tobytes())
        if obj.data.as_pointer()in seen:continue
        seen.add(obj.data.as_pointer());values=array.array('f',[0])*(len(obj.data.vertices)*3);obj.data.vertices.foreach_get('co',values);h.update(values.tobytes())
    return h.hexdigest()

PROFILES={
 'common':{'color':(1,.65,.34),'night':180,'day':12,'cap':40},
 'sky':{'color':(1,.80,.52),'night':190,'day':10,'cap':10},
 'forest':{'color':(1,.65,.33),'night':160,'day':10,'cap':10},
 'ocean':{'color':(.45,.78,1),'night':230,'day':140,'cap':16},
 'underground':{'color':(1,.48,.19),'night':220,'day':135,'cap':16},
 'academy':{'color':(1,.76,.49),'night':175,'day':12,'cap':12},
 'ancient':{'color':(1,.51,.23),'night':180,'day':22,'cap':18},
 'anime':{'color':(.68,.82,1),'night':210,'day':20,'cap':16},
}
if not args.reuse:
    before_master=sha(SOURCE);old_report=json.loads((MASTER/'report.json').read_text(encoding='utf-8'));assert before_master==old_report['sha256'],'Original master differs from first-render report'
    if TARGET.exists():
        prior=json.loads((MASTER/'lighting-v2-report.json').read_text(encoding='utf-8'));previous_sha=sha(TARGET);assert previous_sha==prior['sourceSha256'],'Lighting derivative was manually edited; refusing overwrite'
        archive=MASTER/'history';archive.mkdir(exist_ok=True);archived=archive/('lighting-v2-'+previous_sha+'.blend')
        if not archived.exists():shutil.copy2(TARGET,archived)
        write(archive/('lighting-v2-'+previous_sha+'-report.json'),prior)
    frozen={entry['path']:sha(ROOT/entry['path'])for entry in old_report['inputs']}
    for entry in old_report['inputs']:assert frozen[entry['path']]==entry['sha256'],entry['path']
    print('LIGHT_V2_OPENING_ORIGINAL_MASTER',flush=True);bpy.ops.wm.open_mainfile(filepath=str(SOURCE));scene=bpy.context.scene;scene.frame_set(1);bpy.context.view_layer.update()
    originals=[obj for obj in scene.objects if obj.type=='MESH'];original_names=[o.name for o in originals];original_signature=geometry_signature(originals)
    # The old 72-item loop happened to include all 68 current sockets. Its true
    # omissions are ride emitters/queue fixtures, not an invented truncation.
    original_socket_count=sum(len(json.loads((ROOT/'assets/production/world-v1/regions'/id/'layout.json').read_text())['lightMarkers'])for id in PROFILES)
    for obj in list(scene.objects):
        if obj.type=='LIGHT'and obj.name.startswith('W1_PREVIEW_')and obj.name not in['W1_PREVIEW_SUN','W1_PREVIEW_MOON']:bpy.data.objects.remove(obj,do_unlink=True)
    lights=bpy.data.collections.new('WORLD_V1_LIGHTING_V2');scene.collection.children.link(lights)
    practicals=bpy.data.collections.new('WORLD_V1_PRACTICALS');scene.collection.children.link(practicals)
    root=bpy.data.objects.new('W1_PRACTICALS_ROOT',None);practicals.objects.link(root)
    fixtures=bpy.data.objects.new('W1_PRACTICAL_STATIC_FIXTURES',None);practicals.objects.link(fixtures);fixtures.parent=root
    markers=[];fixture_records=[];new_colliders=[];bindings=[];selection=[];counts={};emitter_objects=[];material_copies={};geometry_copies={}
    def emitter_policy(obj,day=.14,night=2.8,color=None):
        # A closed opaque luminous diffuser would swallow the point placed in it.
        # Only this transmitting emitter stops casting shadow; iron/caps retain it.
        obj.visible_shadow=False;obj['runtime_cast_shadow']=False;obj['w1_diffuser_shadow_policy']='Emissive transmitting diffuser only; cage and surroundings still cast shadows';emitter_objects.append(obj.name)
        for i,m in enumerate(obj.data.materials):
            if not m or not m.use_nodes:continue
            key=(m.as_pointer(),day,night,tuple(color or()))
            if key not in material_copies:
                copied=m.copy();copied.name=m.name+'_M2_'+str(len(material_copies));copied['w1_m2_day_emission']=day;copied['w1_m2_night_emission']=night
                if color is not None:copied['w1_m2_emission_color']=list(color)
                material_copies[key]=copied
            # Avoid changing a shared source mesh's material slot.
            if not obj.get('w1_m2_private_material_mesh'):
                data_key=(obj.data.as_pointer(),day,night,tuple(color or()))
                if data_key not in geometry_copies:geometry_copies[data_key]=obj.data.copy()
                obj.data=geometry_copies[data_key];obj['w1_m2_private_material_mesh']=True
            obj.data.materials[i]=material_copies[key]
    def add_light(id,p,region='common',night=None,day=None,color=None,radius=.22,owner=None,collection=None,source_object=None,binding=None,area=None):
        profile=PROFILES[region];night=profile['night']if night is None else night;day=profile['day']if day is None else day;color=profile['color']if color is None else color
        data=bpy.data.lights.new('M2_'+id,'AREA'if area else'POINT');data.energy=day;data.color=color
        if area:
            data.shape='RECTANGLE';data.size=area['width'];data.size_y=area['height']
        else:data.shadow_soft_size=radius
        obj=bpy.data.objects.new(data.name,data);(collection or lights).objects.link(obj);obj.location=p
        if area:obj.rotation_euler=Vector(area['normal']).to_track_quat('-Z','Y').to_euler()
        if binding and collection is None:
            obj.parent=bpy.data.objects[binding['node']];obj.matrix_world=Matrix.Translation(Vector(p))
        obj['w1_lighting_v2']=True;obj['day_energy']=day;obj['night_energy']=night;obj['region']=region;obj['source_object']=source_object or''
        marker={'id':id,'region':region,'native':list(p),'game':[p[0],p[2],-p[1]],'position':game(p),'color':[float(v)for v in color],'candela':round(night*2.5,2),'dayCandela':round(day*2.5,2),'previewWatts':{'day':day,'night':night},'sourceKind':owner or'existing-authored-fixture','sourceObject':source_object,'range':22 if region in['ocean','underground']else 18}
        if binding:marker['binding']=binding
        if area:marker['previewArea']=area;marker['runtimeApproximation']='Point pool at the actual emissive panel; offline area emitter is panel-sized.'
        markers.append(marker);counts[region]=counts.get(region,0)+1;return obj
    layouts={id:json.loads((ROOT/'assets/production/world-v1/regions'/id/'layout.json').read_text(encoding='utf-8'))for id in PROFILES}
    for region,layout in layouts.items():
        assert len(layout['lightMarkers'])<=PROFILES[region]['cap'],('Review region budget, never silently omit',region)
        for i,m in enumerate(layout['lightMarkers']):
            p=m.get('native')
            if p is None:p=vector(m['position'])
            night=None
            if region=='common'and'E2 'in m['id']:night=110 if'gate'in m['id']else 85
            add_light('socket-'+region+'-'+str(i),p,region,night=night,source_object=m['id'])
    for obj in originals:
        name=obj.name.lower()
        if any(w in name for w in['flame diffuser','restrained_amber_bulb','pleated paper lantern'])and any(m and m.get('e2_emission')for m in obj.data.materials):emitter_policy(obj,night=8 if'restrained_amber_bulb'in name else 2.8)
    # A single already-authored eight-part caged-lantern template. No primitive
    # approximation and no old landscape placement map is introduced.
    reference=Vector((-11,10,6.6));template=[o for o in originals if o.name.startswith('Carnival promenade lantern')and(centroid(o)-reference).length<3.5]
    assert len(template)==8,('Expected actual authored lamp assembly',[(o.name,list(centroid(o)))for o in template])
    template_floor=4.;head=[o for o in template if'plinth'not in o.name.lower()];head_top=max(p.z for o in head for p in bbox(o))-reference.z
    ground=json.loads((ROOT/'assets/production/world-v1/regions/ground-reference.json').read_text());g=ground['grid'];nx=ground['columns']
    def floor_at(x,n,region):
        if region in['sky','ocean','underground']:h={'sky':100.,'ocean':-38.,'underground':-50.}[region]
        else:
            xx=(x-g['minX'])/g['step'];zz=(-n-g['minZ'])/g['step'];ix,iz=math.floor(xx),math.floor(zz);a,b=xx-ix,zz-iz;hs=[ground['heights'][(iz+dn)*nx+ix+dx]for dx,dn in[(0,0),(1,0),(1,1),(0,1)]];assert None not in hs,(x,n);h=hs[0]+(hs[1]-hs[0])*a+(hs[3]-hs[0])*b if a+b<=1 else hs[2]+(hs[3]-hs[2])*(1-a)+(hs[1]-hs[2])*(1-b)
        # Authored terraces/stairs, when present, are actual support surfaces.
        for surface in layouts[region]['walkSurfaces']:
            vs=surface.get('nativeVertices')
            if not vs:continue
            inside=False;j=len(vs)-1
            for i,v in enumerate(vs):
                u=vs[j]
                if(v[1]>n)!=(u[1]>n)and x<(u[0]-v[0])*(n-v[1])/(u[1]-v[1])+v[0]:inside=not inside
                j=i
            if inside:h=max(h,sum(v[2]for v in vs)/len(vs))
        return h
    def new_fixture(id,p,region='common',hanging=False,bind=None,color=None,night=None):
        group=bpy.data.objects.new('W1_PRACTICAL_'+id,None);practicals.objects.link(group);group.parent=root if hanging else fixtures;group['w1_fixture_id']=id
        if hanging:delta=Vector(p)-reference;parts=head
        else:delta=Vector(p)-Vector((reference.x,reference.y,template_floor));parts=template
        for old in parts:
            obj=old.copy();obj.data=old.data;obj.name='W1_FIXTURE_'+id+'__'+old.name;practicals.objects.link(obj);obj.parent=group;obj.matrix_world=Matrix.Translation(delta)@old.matrix_world;obj['w1_fixture_id']=id;obj['source_mesh']=old.name;obj['w1_source_pack']='assets/production/world-v1/regions/common/editable.blend';obj['w1_m2_private_material_mesh']=False;selection.append(obj)
            if any(m and m.get('e2_emission')for m in obj.data.materials):emitter_policy(obj,color=color or PROFILES[region]['color'])
        emitter=Vector(p)if hanging else Vector(p)+Vector((0,0,2.6));binding=None
        if bind:
            target=bpy.data.objects[bind];inverse=target.matrix_world.inverted();local=inverse@emitter;binding={'ride':ride_id(target),'node':bind,'localNative':list(local),'localPosition':game(local)};basis=Matrix.Rotation(-math.pi/2,4,'X');game_matrix=basis@inverse@basis.inverted();bindings.append({'rootNode':group.name,'ride':ride_id(target),'node':bind,'localMatrixNative':[v for row in inverse for v in row],'nativeMatrixOrder':'row-major','localMatrixGameColumnMajor':[game_matrix[row][column]for column in range(4)for row in range(4)],'attachPreservingWorldPoseAtTimeZero':True})
        point=add_light('fixture-'+id,emitter,region,color=color,night=night,owner='new-instance-of-authored-caged-lantern',collection=practicals,source_object=group.name,binding=binding);point.parent=group
        fixture_records.append({'id':id,'rootNode':group.name,'region':region,'hanging':hanging,'nativeBaseOrEmitter':list(p),'binding':binding,'sourceTemplateMeshNames':[o.name for o in parts]})
        if not hanging:new_colliders.append({'id':'w1-practical:'+id,'minX':p[0]-.34,'maxX':p[0]+.34,'minY':p[2],'maxY':p[2]+3.02,'minZ':-p[1]-.34,'maxZ':-p[1]+.34})
    sites=[
      ('ferris-queue-left',(92,196),'common'),('ferris-queue-right',(108,207),'common'),('ferris-stair-side',(96,212),'common'),
      ('carousel-queue-left',(-58,146),'common'),('carousel-queue-right',(-42,157),'common'),('carousel-stair-side',(-54,162),'common'),
      ('pirate-queue-left',(262,201),'common'),('pirate-queue-right',(278,212),'common'),('pirate-stair-side',(266,216),'common'),
      ('coaster-queue-left',(-208,226),'common'),('coaster-queue-right',(-190,245),'common'),('coaster-stair-side',(-197,243),'common'),
      ('sky-observatory-west',(86,856),'sky'),('sky-observatory-east',(114,856),'sky'),
      ('forest-door',(-339,386),'forest'),('forest-hollow',(-339,399.5),'forest'),
      ('ocean-palace-west',(344,106),'ocean'),('ocean-palace-east',(356,106),'ocean'),
      ('mine-workshop-west',(-232,608),'underground'),('mine-workshop-east',(-205,608),'underground'),
      ('academy-library-west',(-136,710),'academy'),('academy-library-east',(-124,710),'academy'),
      ('ancient-stage-west',(312,362),'ancient'),('ancient-stage-east',(336,362),'ancient'),
      ('anime-station-west',(181,698),'anime'),('anime-station-east',(201,698),'anime'),
    ]
    for id,(x,n),region in sites:
        color=(.52,1,.73)if id=='forest-hollow'else((1,.72,.43)if region=='ocean'else None)
        new_fixture(id,(x,n,floor_at(x,n,region)),region,color=color,night=75 if id=='forest-hollow'else None)
    # Hanging heads touch real roofs/yard bars. They remain separate named nodes
    # in the runtime pack and carry explicit attachments for animated owners.
    bodies=[o for o in scene.objects if o.type=='EMPTY'and o.name.startswith('Ferris_cabin_body')]
    assert len(bodies)==8,len(bodies)
    for i,body in enumerate(sorted(bodies,key=lambda o:o.name)):
        top=body.matrix_world@Vector((0,0,2.085));new_fixture('ferris-cabin-'+str(i),top-Vector((0,0,head_top)),'common',True,body.name,night=18)
    carousel=bpy.data.objects['rotor-carousel']
    for i in range(4):
        a=i/4*math.tau;local=Vector((5.8*math.cos(a),5.8*math.sin(a),5.78-.07-head_top));new_fixture('carousel-eave-'+str(i),carousel.matrix_world@local,'common',True,carousel.name,night=65)
    hull=bpy.data.objects['hull-pirate'];new_fixture('pirate-yard',hull.matrix_world@Vector((0,-1.25,6.21-head_top)),'common',True,hull.name,night=65)
    station=bpy.data.objects['W1 coaster passenger station']
    for i,(x,n)in enumerate([(-2.4,-3),(-2.4,3),(2.4,-3),(2.4,3)]):
        roof=8.2+.8*math.sin(math.pi*(x/7.2+.5));new_fixture('coaster-platform-'+str(i),station.matrix_world@Vector((x,n,roof-.13-head_top)),'common',True,station.name,night=100)
    bulbs=sorted((o for o in originals if o.name.startswith('Ferris_restrained_amber_bulb')),key=lambda o:math.atan2((centroid(o)-Vector((100,220,21))).z,(centroid(o)-Vector((100,220,21))).x))
    assert len(bulbs)==96,len(bulbs)
    for i,obj in enumerate(bulbs[::8]):
        p=centroid(obj);power=85 if p.z<12 else 8;add_light('ferris-rim-'+str(i),p,'common',night=power,day=1,radius=.08,source_object=obj.name,binding={'ride':ride_id(obj),'node':obj.parent.name,'localNative':list(obj.parent.matrix_world.inverted()@p),'localPosition':game(obj.parent.matrix_world.inverted()@p)})
    for i,obj in enumerate(o for o in originals if'pleated paper lantern'in o.name.lower()):
        p=centroid(obj);emitter_policy(obj,.8,3.3,(1,.52,.23));add_light('ancient-paper-'+str(i),p,'ancient',night=65,day=18,radius=.19,source_object=obj.name)
    for i,obj in enumerate(o for o in originals if'banked embers behind actual furnace opening'in o.name.lower()):
        p=centroid(obj);p.y-=.11;emitter_policy(obj,4,6,(1,.30,.07));add_light('mine-real-furnace-'+str(i),p,'underground',night=420,day=330,source_object=obj.name,area={'width':5,'height':4.3,'normal':[0,-1,0]})
    windows=sorted((o for o in originals if'occupied room warm interior patch'in o.name.lower()and centroid(o).z<18),key=lambda o:(centroid(o)-Vector((230,690,7))).length)
    for i,obj in enumerate(windows[:10]):
        p=centroid(obj);p.y-=.4;emitter_policy(obj,.14,2.6,(1,.70,.40));add_light('anime-occupied-window-'+str(i),p,'anime',night=55,day=3,source_object=obj.name,area={'width':2.2,'height':1.5,'normal':[0,-1,0]})
    # Natural cool moon/HDR, while the original outdoor day setup stays intact.
    sun=bpy.data.objects['W1_PREVIEW_SUN'];moon=bpy.data.objects['W1_PREVIEW_MOON']
    for obj,day,night in[(sun,2.4,.005),(moon,0,.70)]:obj['w1_lighting_v2']=True;obj['day_energy']=day;obj['night_energy']=night
    moon.data.color=(.33,.48,1);moon.data.angle=math.radians(3)
    world=scene.world;nodes=world.node_tree.nodes;links=world.node_tree.links;bg=next(n for n in nodes if n.type=='BACKGROUND');source_link=bg.inputs['Color'].links[0].from_socket;mix=nodes.new('ShaderNodeMixRGB');mix.name='W1_LIGHT_V2_HDR_TINT';mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;links.new(source_link,mix.inputs[1]);links.new(mix.outputs[0],bg.inputs['Color'])
    scene['w1_lighting_revision']='lighting-v2-under-review';scene['w1_lighting_v2_source_master_sha256']=before_master
    def mood(night):
        bg.inputs['Strength'].default_value=.30 if night else .60;mix.inputs[2].default_value=(.12,.26,.65,1)if night else(1,1,1,1)
        for obj in scene.objects:
            if obj.type=='LIGHT'and obj.get('w1_lighting_v2'):obj.data.energy=float(obj['night_energy']if night else obj['day_energy'])
        for m in bpy.data.materials:
            if not m.use_nodes:continue
            bs=m.node_tree.nodes.get('Principled BSDF')
            if not bs:continue
            if m.get('w1_m2_night_emission')is not None:
                bs.inputs['Emission Strength'].default_value=float(m['w1_m2_night_emission']if night else m['w1_m2_day_emission'])
                if m.get('w1_m2_emission_color')is not None:bs.inputs['Emission Color'].default_value=(*m['w1_m2_emission_color'],1)
            elif m.get('e2_emission'):bs.inputs['Emission Strength'].default_value=1.8 if night else .14
    mood(False);bpy.context.view_layer.update()
    # Only the new independent collection and its dependencies enter editable.blend.
    source=PACK/'editable.blend';bpy.data.libraries.write(str(source),{practicals},path_remap='RELATIVE_ALL',fake_user=True,compress=False)
    practical_source_sha=sha(source)
    for binding in bindings:
        group=bpy.data.objects[binding['rootNode']];target=bpy.data.objects[binding['node']];matrix=group.matrix_world.copy();group.parent=target;group.matrix_world=matrix
    bpy.context.view_layer.update();assert geometry_signature([bpy.data.objects[name]for name in original_names])==original_signature,'Original mesh or transform changed'
    bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(TARGET))
    target_sha=sha(TARGET)
    # Export independent world-space fixtures. Reparent only in this disposable
    # in-memory export state; the already saved full-resolution master stays bound.
    for binding in bindings:
        group=bpy.data.objects[binding['rootNode']];matrix=group.matrix_world.copy();group.parent=root;group.matrix_world=matrix
    bpy.context.view_layer.update();texture_report=runtime_textures(selection,PACK/'runtime-textures')
    bpy.ops.object.select_all(action='DESELECT')
    for obj in practicals.all_objects:
        if obj.type!='LIGHT':obj.select_set(True)
    glb=RUNTIME/'practicals.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_gpu_instances=True,export_animations=False,export_cameras=False,export_lights=False)
    glb_bytes=glb.read_bytes();json_bytes=struct.unpack_from('<I',glb_bytes,12)[0];gltf=json.loads(glb_bytes[20:20+json_bytes]);emitter_materials=[m['name']for m in gltf.get('materials',[])if m.get('extras',{}).get('w1_m2_night_emission')is not None]
    layout={'schemaVersion':1,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':practical_source_sha,'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'coordinates':'Absolute game X,H,-N; GLB already Y-up. No second translation/scale.','collection':'WORLD_V1_PRACTICALS','fixtures':fixture_records,'bindings':bindings,'lightMarkers':markers,'colliders':new_colliders,'diffuserPolicy':{'runtimeCastShadow':False,'appliesOnlyTo':'Small luminous diffusers; never metal cages, caps, walls or terrain','existingRuntimeRecommendation':'For pure emissive diffuser material batches, disable mesh castShadow so their inside source can escape.'},'runtimePointPool':{'suggestedActive':8,'markersAreCandidatesNotSimultaneouslyActive':True,'previewWattsAreNotThreeCandela':True},'status':'Blender-authored derived practicals; export produced; not visually approved or integrated','textures':texture_report}
    layout['diffuserPolicy']['materialNames']=emitter_materials;write(PACK/'layout.json',layout);write(RUNTIME/'practicals/layout.json',layout)
    for p,expected in frozen.items():assert sha(ROOT/p)==expected,p
    assert sha(SOURCE)==before_master
    report={'revision':'lighting-v2-r3-collision-fixed','status':'lighting-v2 authored; actual image review pending','source':TARGET.relative_to(ROOT).as_posix(),'sourceSha256':target_sha,'originalMaster':SOURCE.relative_to(ROOT).as_posix(),'originalMasterSha256':before_master,'originalMasterUnchanged':True,'frozenInputChecks':frozen,'originalMeshGeometryAndMatricesUnchanged':True,'originalMeshSignature':original_signature,'newFixtureSource':source.relative_to(ROOT).as_posix(),'practicalsLayout':'assets/world-v1/practicals/layout.json','existingSocketCount':original_socket_count,'original72CapActuallyTriggered':False,'lightCountsByRegion':counts,'pointAndAreaLights':len(markers),'newFixtureGroups':len(fixture_records),'newColumns':len(new_colliders),'hangingBoundFixtures':len(bindings),'diffusersWithSelfShadowFixed':emitter_objects,'dayExterior':{'hdrStrength':.6,'hdrTint':[1,1,1],'sun':2.4,'exposure':scene.view_settings.exposure},'night':{'hdrStrength':.3,'hdrTint':[.12,.26,.65],'moonEnergy':.70,'moonColor':[.33,.48,1]},'removedUnmotivatedStudioAreaLights':['W1_PREVIEW_city_air_fill','W1_PREVIEW_foundry_worklight','W1_PREVIEW_cave_read_fill'],'dayNotPixelIdentical':'Added real fixture instances, fixed diffuser self-shadow and kept operating interior practicals on. Outdoor sun/HDR/exposure remain unchanged.','rendered':[],'visibleArtApproved':False,'gpuRenderPerformed':False}
    write(MASTER/'lighting-v2-report.json',report);print('LIGHT_V2_APPLY_READY '+json.dumps({'source':str(TARGET),'practicalsBytes':glb.stat().st_size,'newFixtures':len(fixture_records),'lights':len(markers)}),flush=True)
else:report=json.loads((MASTER/'lighting-v2-report.json').read_text(encoding='utf-8'));assert sha(TARGET)==report['sourceSha256']

if args.render:
    bpy.ops.wm.open_mainfile(filepath=str(TARGET));scene=bpy.context.scene;scene.cycles.samples=args.samples;scene.render.resolution_x=args.width;scene.render.resolution_y=round(args.width*9/16);scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.use_persistent_data=True
    if args.gpu:
        prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
        for d in prefs.devices:d.use=d.type=='OPTIX'
        assert any(d.use for d in prefs.devices);scene.cycles.device='GPU'
    else:scene.cycles.device='CPU'
    bg=next(n for n in scene.world.node_tree.nodes if n.type=='BACKGROUND');mix=scene.world.node_tree.nodes['W1_LIGHT_V2_HDR_TINT']
    for view in args.views.split(','):
        camera=bpy.data.objects.get('W1_CAM_'+view);assert camera and camera.type=='CAMERA',view;scene.camera=camera
        for night in[False,True]:
            bg.inputs['Strength'].default_value=.30 if night else .60;mix.inputs[2].default_value=(.12,.26,.65,1)if night else(1,1,1,1)
            for obj in scene.objects:
                if obj.type=='LIGHT'and obj.get('w1_lighting_v2'):obj.data.energy=float(obj['night_energy']if night else obj['day_energy'])
            for material in bpy.data.materials:
                if not material.use_nodes:continue
                bs=material.node_tree.nodes.get('Principled BSDF')
                if not bs:continue
                if material.get('w1_m2_night_emission')is not None:bs.inputs['Emission Strength'].default_value=float(material['w1_m2_night_emission']if night else material['w1_m2_day_emission'])
                elif material.get('e2_emission'):bs.inputs['Emission Strength'].default_value=1.8 if night else .14
            file=OUT/(view+('-night.png'if night else'-day.png'));scene.render.filepath=str(file);bpy.ops.render.render(write_still=True);report['rendered'].append({'path':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'view':view,'night':night,'camera':camera.name,'width':args.width,'height':scene.render.resolution_y})
    report['gpuRenderPerformed']=args.gpu;write(MASTER/'lighting-v2-report.json',report)
assert sha(SOURCE)==report['originalMasterSha256'];assert sha(TARGET)==report['sourceSha256'];print('LIGHTING_V2_READY',flush=True)
