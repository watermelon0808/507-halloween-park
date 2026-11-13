"""Add-only R4 repairs from the evaluated R3 master; original packs stay frozen.

CPU author/export: Blender -b --python tools/world-v1-correct-master-r4.py --
Render existing derivative: ... -- --reuse --render --gpu --views underground,academy
"""
from pathlib import Path
import argparse,array,bmesh,bpy,datetime,hashlib,json,math,subprocess,sys
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
from world_v1_common_support import runtime_textures
from entrance_v2_common import uv_project
MASTER=ROOT/'assets/production/world-v1/master';SOURCE=MASTER/'world-v1-lighting-v2.blend';TARGET=MASTER/'world-v1-lighting-r4.blend'
PACK=ROOT/'assets/production/world-v1/corrections';RUN=ROOT/'assets/world-v1';OUT=MASTER/'lighting-r4'
for p in[PACK,RUN/'corrections',OUT]:p.mkdir(parents=True,exist_ok=True)
parser=argparse.ArgumentParser();parser.add_argument('--reuse',action='store_true');parser.add_argument('--rebuild',action='store_true');parser.add_argument('--finalize-camera',action='store_true');parser.add_argument('--render',action='store_true');parser.add_argument('--gpu',action='store_true');parser.add_argument('--views',default='underground,academy');parser.add_argument('--samples',type=int,default=32);parser.add_argument('--width',type=int,default=1600)
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
def sha(p):
    with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def write(p,x):Path(p).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def game(p):return {'x':float(p[0]),'y':float(p[2]),'z':float(-p[1])}
def points(o):return[o.matrix_world@v.co for v in o.data.vertices]
def bound(v):
    lo=[min(p[i]for p in v)for i in range(3)];hi=[max(p[i]for p in v)for i in range(3)]
    return {'nativeBounds':{'minX':lo[0],'maxX':hi[0],'minN':lo[1],'maxN':hi[1],'minH':lo[2],'maxH':hi[2]},'gameBounds':{'minX':lo[0],'maxX':hi[0],'minY':lo[2],'maxY':hi[2],'minZ':-hi[1],'maxZ':-lo[1]}}
def center(o):v=points(o);return sum(v,Vector())/len(v)
def geometry_signature(objects):
    h=hashlib.sha256();seen=set()
    for o in sorted(objects,key=lambda x:x.name):
        h.update(o.name.encode());h.update(array.array('d',[v for row in o.matrix_world for v in row]).tobytes())
        if o.data.as_pointer()in seen:continue
        seen.add(o.data.as_pointer());a=array.array('f',[0])*(len(o.data.vertices)*3);o.data.vertices.foreach_get('co',a);h.update(a.tobytes())
    return h.hexdigest()
def sky_camera(scene):
    cam=bpy.data.objects['W1_CAM_sky'];cam.location=(-30,740,117);target=Vector((80,820,117));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.lens=28
    return {'view':'sky','camera':cam.name,'nativePosition':list(cam.location),'nativeTarget':list(target),'lens':28,'reason':'Show the actually authored airship/harbor; R4 camera differs from R3, same R4 camera used for day/night. City density remains under review.'}

if not args.reuse:
    r3=json.loads((MASTER/'lighting-v2-report.json').read_text(encoding='utf-8'));assert sha(SOURCE)==r3['sourceSha256'],'R3 master changed'
    if TARGET.exists():
        prior=json.loads((MASTER/'lighting-r4-report.json').read_text(encoding='utf-8'));assert args.rebuild and sha(TARGET)==prior['sourceSha256'],'R4 already authored or manually changed; use --reuse or deliberate --rebuild'
        write(PACK/'initial-r4-report.json',prior)
    frozen={p:sha(ROOT/p)for p in r3['frozenInputChecks']};assert frozen==r3['frozenInputChecks']
    print('R4_OPEN_R3',flush=True);bpy.ops.wm.open_mainfile(filepath=str(SOURCE));scene=bpy.context.scene;scene.frame_set(1);bpy.context.view_layer.update()
    originals=[o for o in scene.objects if o.type=='MESH'];old_signature=geometry_signature(originals)
    collection=bpy.data.collections.new('WORLD_V1_CORRECTIONS_R4');scene.collection.children.link(collection)
    root=bpy.data.objects.new('W1_CORRECTIONS_R4_ROOT',None);collection.objects.link(root)
    new_objects=[];colliders=[];surfaces=[];repairs=[];light_changes=[]
    BOX=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    def mesh(name,verts,faces,material,bevel=0,region='common',occluder=True):
        data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();data.materials.append(material)
        bm=bmesh.new();bm.from_mesh(data)
        if not any(e.is_boundary for e in bm.edges):
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
            if bm.calc_volume(signed=True)<0:bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
            bm.to_mesh(data)
        bm.free();o=bpy.data.objects.new(name,data);collection.objects.link(o);o.parent=root;o['authoring']='Blender';o['w1_region']=region;o['w1_correction']='R4';o['w1_occluder']=occluder
        uv_project(o,2.0)
        if bevel:m=o.modifiers.new('Physical softened repair edges','BEVEL');m.width=bevel;m.segments=2
        new_objects.append(o);return o
    def box(name,p,size,material,bevel=.008,region='common',occluder=True):
        x,n,h=p;a,b,c=[v/2 for v in size]
        return mesh(name,[(x+i*a,n+j*b,h+k*c)for i,j,k in[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]],BOX,material,bevel,region,occluder)
    def collider(name,v):colliders.append({'id':'w1-r4:'+name,**bound(v)})
    # Reconstruct actual world-space end profiles, including each wing's rotation.
    for prefix in['Academy great library','Low west reading wing','East lecture wing']:
        strips=[o for o in originals if o.name.startswith(prefix+' thick gabled slate thick roof strip ')]
        assert len(strips)==18,(prefix,len(strips))
        first=min(strips,key=lambda o:int(o.name.split('strip ')[1].split('.')[0]));vs=points(first)
        ux=vs[1]-vs[0];ux.z=0;ux.normalize();un=vs[3]-vs[0];un.z=0;un.normalize()
        top=[p for o in strips for p in points(o)[:4]];xmin=min(p.dot(ux)for p in top);xmax=max(p.dot(ux)for p in top);nmin=min(p.dot(un)for p in top);nmax=max(p.dot(un)for p in top);h=min(p.z for p in top);mid=(xmin+xmax)/2;peak=max(p.z for p in top)
        walls=[o for o in originals if o.name.startswith(prefix+' returned side masonry')];assert len(walls)==2
        material=walls[0].data.materials[0]
        wallpoints=[p for o in walls for p in points(o)];left=min(p.dot(ux)for p in wallpoints);right=max(p.dot(ux)for p in wallpoints)
        def roofz(x):return h+(peak-h)*(1-abs(x-mid)/((xmax-xmin)/2))-.16
        def native(x,n,z):return ux*x+un*n+Vector((0,0,z))
        for end,n in[('front',nmin+.75),('rear',nmax-.75)]:
            profile=[(left,h),(right,h),(right,roofz(right)),(mid,peak-.16),(left,roofz(left))]
            v=[native(x,n+dn,z)for dn in[-.18,.18]for x,z in profile]
            faces=[(4,3,2,1,0),(5,6,7,8,9)]+[(i,(i+1)%5,(i+1)%5+5,i+5)for i in range(5)]
            o=mesh('R4 '+prefix+' '+end+' solid gable closure',v,faces,material,.012,'academy')
            for i in range(48):
                a=left+(right-left)*i/48;b=left+(right-left)*(i+1)/48;z=max(roofz(a),roofz(b));collider(o.name+' narrow slice '+str(i),[native(x,n+dn,zz)for x in[a,b]for dn in[-.18,.18]for zz in[h,z]])
            repairs.append({'kind':'gable-end-closure','object':o.name,'derivedFromRoofObjects':[o.name for o in strips],'wallMaterial':material.name,'thickness':.36,**bound(v)})
    # Keep queue's actual XY footprint. Sample the same authoritative ground
    # triangles used by the authored terrain; no coordinates from the old park.
    node=Path('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe')
    terrain_uri=(ROOT/'src/world-v1/terrain-rules.js').as_uri()
    query="import {readFileSync} from 'node:fs';import {getGroundSurface} from "+json.dumps(terrain_uri)+";const a=JSON.parse(readFileSync(0,'utf8'));console.log(JSON.stringify(a.map(p=>getGroundSurface(p,{layer:'ground',maxStep:999})?.height??null)));"
    for ride in['ferris','carousel','pirate','coaster']:
        old=next(o for o in originals if o.name==ride+' boarding approach');oldvs=points(old);bb=bound(oldvs)['nativeBounds'];nx=14;nn=18
        coords=[(bb['minX']+(bb['maxX']-bb['minX'])*i/nx,bb['minN']+(bb['maxN']-bb['minN'])*j/nn)for j in range(nn+1)for i in range(nx+1)]
        ground=json.loads(subprocess.run([str(node),'--input-type=module','-e',query],input=json.dumps([{'x':x,'y':500,'z':-n}for x,n in coords]),text=True,capture_output=True,check=True,cwd=str(ROOT)).stdout);assert all(isinstance(h,(float,int))for h in ground)
        # Some original bearing decks intentionally span a bank. Their existing
        # floor is support too: never contour a replacement queue down to seabed.
        supports=[max(bb['maxH'],h)for h in ground];support=max(supports);lift=min(.065,.095-(support-min(supports)));assert lift>=.02,(ride,min(supports),support)
        height=support+lift;top=[Vector((x,n,height))for x,n in[(bb['minX'],bb['minN']),(bb['maxX'],bb['minN']),(bb['maxX'],bb['maxN']),(bb['minX'],bb['maxN'])]]
        o=box('R4 '+ride+' grounded queue finished paving',((bb['minX']+bb['maxX'])/2,(bb['minN']+bb['maxN'])/2,height-.045),(bb['maxX']-bb['minX'],bb['maxN']-bb['minN'],.09),old.data.materials[0],0)
        surfaces.append({'id':'w1-r4:'+ride+'-queue-finished-surface','kind':'walkable-polygon','nativeVertices':[list(p)for p in top],'gameVertices':[[p.x,p.z,-p.y]for p in top]});collider(ride+'-queue-thin-bearing-finish',points(o))
        repairs.append({'kind':'queue-ground-contact','ride':ride,'object':o.name,'derivedFromObject':old.name,'oldTop':bb['maxH'],'supportDefinition':'max(existing real bearing platform top, authoritative terrain at each sample)','supportHeightRange':[min(supports),max(supports)],'rawTerrainHeightRange':[min(ground),max(ground)],'addedHeightAboveExistingSupportRange':[height-max(supports),height-min(supports)],'slabThickness':.09,'newHeightRange':[height,height],'actualFootprint':bb,'sampleCount':len(top),'terrainSampleCount':len(ground),'terrainRulesSha256':sha(ROOT/'src/world-v1/terrain-rules.js')})
    # Below the existing opaque lower cap, add a real connected downlight lens
    # and four-sided rim. Old cap remains an upper heat/weather shield in runtime.
    practicals=json.loads((ROOT/'assets/world-v1/practicals/layout.json').read_text(encoding='utf-8'));markers=json.loads(json.dumps(practicals['lightMarkers']));marker_by_id={m['id']:m for m in markers}
    gold=next(o.data.materials[0]for o in originals if o.name=='Marine street caged lamp cap')
    lightmat=next(o.data.materials[0]for o in originals if o.name=='Marine street caged lamp flame diffuser').copy();lightmat.name='W1_R4_real_downlight_diffuser';lightmat['w1_m2_day_emission']=2.;lightmat['w1_m2_night_emission']=4.;lightmat['runtime_cast_shadow']=False
    caps=[o for o in originals if 'cap'in o.name.lower()and o.type=='MESH']
    for o in list(scene.objects):
        if o.type!='LIGHT'or o.get('region')not in['ocean','underground']or o.data.type!='POINT':continue
        p=o.matrix_world.translation.copy();near=[c for c in caps if abs(center(c).x-p.x)<.10 and abs(center(c).y-p.y)<.10 and p.z-.6<center(c).z<p.z-.05]
        assert near,('No real lower cap',o.name,list(p));cap=min(near,key=lambda c:abs(p.z-center(c).z));cb=bound(points(cap))['nativeBounds'];z=cb['minH'];half=min(cb['maxX']-cb['minX'],cb['maxN']-cb['minN'])/2
        for side in[-1,1]:
            box('R4 '+o.name+' connected downlight rim-X',(p.x+side*(half-.025),p.y,z-.023),(.05,half*2,.046),gold,.006,o['region'])
            box('R4 '+o.name+' connected downlight rim-N',(p.x,p.y+side*(half-.025),z-.023),(max(.1,half*2-.1),.05,.046),gold,.006,o['region'])
        outer=half-.0525;inner=min(.185,outer*.70);ring=(outer+inner)/2;gap=outer-inner;panes=[]
        # A genuine aperture around the existing central support, not a full
        # luminous plate intersecting it. The point is beneath the right pane.
        for side in[-1,1]:
            panes.append(box('R4 '+o.name+' transmitting downward glass-X',(p.x+side*ring,p.y,z-.035),(gap,outer*2,.016),lightmat,.003,o['region'],False))
            panes.append(box('R4 '+o.name+' transmitting downward glass-N',(p.x,p.y+side*ring,z-.035),(inner*2,gap,.016),lightmat,.003,o['region'],False))
        for lens in panes:lens.visible_shadow=False;lens['runtime_cast_shadow']=False
        lens=panes[2]
        oldpos=list(p);p.x+=ring;p.z=z-.080;o.matrix_world.translation=p;o.data.shadow_soft_size=.055
        day,night=(850,1100)if o['region']=='ocean'else(1350,1600)
        o['day_energy']=day;o['night_energy']=night;o.data.energy=day
        mid=o.name[3:];m=marker_by_id[mid];m.update({'native':list(p),'game':[p.x,p.z,-p.y],'position':game(p),'candela':night*2.5,'dayCandela':day*2.5,'previewWatts':{'day':day,'night':night},'sourceKind':'R4-authored-downlight-attached-below-existing-cap','sourceObject':lens.name,'range':36})
        light_changes.append({'id':mid,'region':o['region'],'sourceObject':cap.name,'addedLens':lens.name,'oldNativePosition':oldpos,'newNativePosition':list(p),'placement':'Below existing opaque cap; existing cap/cage shadows retained','previewWatts':{'day':day,'night':night},'runtimeCandela':{'day':day*2.5,'night':night*2.5}})
    # The real hot furnace opening radiates from its aperture, not behind a
    # recessed back plate where the balcony/throat walls absorb most output.
    furnace=next(o for o in scene.objects if o.type=='LIGHT'and o.name.startswith('M2_mine-real-furnace-'))
    sides=[o for o in originals if o.name.startswith('Furnace actual open throat side')];sb=bound([p for o in sides for p in points(o)])['nativeBounds']
    fp=furnace.matrix_world.translation.copy();fp.y=sb['minN']-.10;fp.z=sb['minH']+2.6;furnace.matrix_world.translation=fp;furnace['day_energy']=7200.;furnace['night_energy']=8500.;furnace.data.energy=7200.;furnace.data.size=5.;furnace.data.size_y=4.3
    fm=marker_by_id[furnace.name[3:]];fm.update({'native':list(fp),'game':[fp.x,fp.z,-fp.y],'position':game(fp),'candela':21250,'dayCandela':18000,'previewWatts':{'day':7200,'night':8500},'range':55,'sourceKind':'Existing-authored-hot-furnace-aperture','sourceObject':sides[0].name,'previewArea':{'width':5.,'height':4.3,'normal':[0,-1,0]}})
    light_changes.append({'id':fm['id'],'region':'underground','sourceObject':sides[0].name,'newNativePosition':list(fp),'previewWatts':{'day':7200,'night':8500},'actualRadiantApertureMetres':[5.,4.3]})
    bpy.context.view_layer.update();assert geometry_signature(originals)==old_signature,'Original geometry or matrices changed'
    rays=[];deps=bpy.context.evaluated_depsgraph_get()
    for changed in light_changes:
        if 'addedLens'not in changed:continue
        p=Vector(changed['newNativePosition']);hit,at,normal,face,obj,matrix=scene.ray_cast(deps,p,Vector((0,0,-1)),distance=1.7)
        rays.append({'id':changed['id'],'source':list(p),'downward1_7mUnblocked':not hit,'hitObject':obj.name if hit else None,'distance':(at-p).length if hit else None})
        assert not hit,('New downlight is still buried in a solid',rays[-1])
    for image in bpy.data.images:
        if image.source=='FILE'and not image.packed_file:image.pack()
    bpy.context.preferences.filepaths.save_version=0;src=PACK/'editable.blend';bpy.data.libraries.write(str(src),{collection},fake_user=True,compress=True)
    # libraries.write saves only this collection and its dependencies, not master.
    camera_reframing=sky_camera(scene);scene['w1_lighting_revision']='lighting-r4-under-review';scene.render.use_persistent_data=True;bpy.ops.wm.save_as_mainfile(filepath=str(TARGET));mastersha=sha(TARGET)
    tex=runtime_textures(new_objects,PACK/'runtime-textures');bpy.ops.object.select_all(action='DESELECT')
    for o in collection.all_objects:o.select_set(True)
    target=RUN/'corrections.glb';bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_cameras=False,export_lights=False)
    tris=0
    for o in new_objects:o.data.calc_loop_triangles();tris+=len(o.data.loop_triangles)
    layout={'schemaVersion':1,'revision':'R4-add-only-corrections','status':'authored-derived-under-review; image/runtime verification pending','userApproved':False,'collection':collection.name,'coordinates':'Absolute native X,N,H; exported game X,H,-N, no extra transform','source':src.relative_to(ROOT).as_posix(),'sourceSha256':sha(src),'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'colliders':colliders,'walkSurfaces':surfaces,'lightMarkers':markers,'lightMarkersMode':'complete replacement candidates: original142 plus future additions, with exact R4 overrides; never concatenate with practicals','lightOverrides':light_changes,'bindings':[],'bindingScope':'New correction geometry is static. Existing moving light-marker bindings remain on their original markers; old fixture geometry bindings remain exclusively in practicals/layout.json.','repairs':repairs,'downlightGeometryRays':rays,'diffuserPolicy':{'runtimeCastShadow':False,'materialNames':[lightmat.name],'appliesOnlyTo':'New small transmitting downlight lenses; all existing caps, metal cages, buildings and terrain keep shadows.'},'preservedInputs':frozen,'inputR3':{'path':SOURCE.relative_to(ROOT).as_posix(),'sha256':r3['sourceSha256']},'textures':tex}
    layout['photoMaterialSourceRecords']=[{'path':p,'sha256':sha(ROOT/p)}for p in['assets/production/entrance-lake-v2/textures/sources.json','assets/production/entrance-lake-v2/textures/baked/material-bake-report.json','assets/production/seven-zones-v3/materials/sources.json']if(ROOT/p).is_file()]
    write(PACK/'layout.json',layout);write(RUN/'corrections/layout.json',layout)
    for p,h in frozen.items():assert sha(ROOT/p)==h,p
    assert sha(SOURCE)==r3['sourceSha256']
    report={'revision':'R4-add-only-corrections','source':TARGET.relative_to(ROOT).as_posix(),'sourceSha256':mastersha,'inputR3':layout['inputR3'],'frozenInputChecks':frozen,'originalMeshGeometryAndMatricesUnchanged':True,'originalMeshSignature':old_signature,'correctionsSource':layout['source'],'correctionsSourceSha256':layout['sourceSha256'],'runtime':layout['runtime'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':target.stat().st_size,'newMeshes':len(new_objects),'newMeshTriangles':tris,'meshUVCount':sum(bool(o.data.uv_layers)for o in new_objects),'gableClosures':sum(q['kind']=='gable-end-closure'for q in repairs),'queueSurfaces':sum(q['kind']=='queue-ground-contact'for q in repairs),'lightOverrides':light_changes,'lightCandidateCount':len(markers),'rendered':[],'visibleArtApproved':False,'gpuRenderPerformed':False}
    report['photoMaterialSourceRecords']=layout['photoMaterialSourceRecords'];report['cameraReframing']=[camera_reframing];write(MASTER/'lighting-r4-report.json',report);write(PACK/'report.json',report);print('R4_APPLY_READY '+json.dumps({'sourceSha256':mastersha,'bytes':target.stat().st_size,'meshes':len(new_objects),'gableClosures':report['gableClosures'],'queueCorrections':report['queueSurfaces']}),flush=True)
else:
    report=json.loads((MASTER/'lighting-r4-report.json').read_text(encoding='utf-8'));assert sha(TARGET)==report['sourceSha256']

if args.finalize_camera:
    bpy.ops.wm.open_mainfile(filepath=str(TARGET));scene=bpy.context.scene;report['cameraReframing']=[sky_camera(scene)];bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(TARGET));report['sourceSha256']=sha(TARGET)
    for file in[PACK/'layout.json',RUN/'corrections/layout.json']:
        layout=json.loads(file.read_text(encoding='utf-8'));layout['bindings']=[];layout['bindingScope']='New correction geometry is static. Original moving geometry bindings stay in practicals/layout.json; original moving light markers retain their own bindings.';write(file,layout)
    write(MASTER/'lighting-r4-report.json',report);write(PACK/'report.json',report)

if args.render:
    bpy.ops.wm.open_mainfile(filepath=str(TARGET));scene=bpy.context.scene;scene.cycles.samples=args.samples;scene.render.resolution_x=args.width;scene.render.resolution_y=round(args.width*9/16);scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.render.use_persistent_data=True
    if args.gpu:
        prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
        for d in prefs.devices:d.use=d.type=='OPTIX'
        assert any(d.use for d in prefs.devices);scene.cycles.device='GPU'
    else:scene.cycles.device='CPU'
    bg=next(n for n in scene.world.node_tree.nodes if n.type=='BACKGROUND');mix=scene.world.node_tree.nodes['W1_LIGHT_V2_HDR_TINT']
    for view in args.views.split(','):
        scene.camera=bpy.data.objects['W1_CAM_'+view]
        for night in[False,True]:
            bg.inputs['Strength'].default_value=.30 if night else .60;mix.inputs[2].default_value=(.12,.26,.65,1)if night else(1,1,1,1)
            for o in scene.objects:
                if o.type=='LIGHT'and o.get('w1_lighting_v2'):o.data.energy=float(o['night_energy']if night else o['day_energy'])
            for m in bpy.data.materials:
                if not m.use_nodes:continue
                bs=m.node_tree.nodes.get('Principled BSDF')
                if not bs:continue
                if m.get('w1_m2_night_emission')is not None:bs.inputs['Emission Strength'].default_value=float(m['w1_m2_night_emission']if night else m['w1_m2_day_emission'])
                elif m.get('e2_emission'):bs.inputs['Emission Strength'].default_value=1.8 if night else .14
            file=OUT/(view+('-night.png'if night else'-day.png'));scene.render.filepath=str(file);bpy.ops.render.render(write_still=True)
            entry={'path':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'view':view,'night':night,'camera':scene.camera.name,'width':args.width,'height':scene.render.resolution_y}
            report['rendered']=[x for x in report['rendered']if(x['view'],x['night'])!=(view,night)]+[entry];write(MASTER/'lighting-r4-report.json',report)
    report['gpuRenderPerformed']=args.gpu;write(MASTER/'lighting-r4-report.json',report)
assert sha(SOURCE)==report['inputR3']['sha256'];assert sha(TARGET)==report['sourceSha256'];print('LIGHTING_R4_READY',flush=True)
