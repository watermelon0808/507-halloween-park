"""Derive two complete pool packages from frozen V3 editable scenes.

Run with installed Blender: --background --factory-startup --python this_file
-- trial expedition. No live assets or original sources are overwritten.
"""
import bpy, json, math, sys, hashlib, time
from pathlib import Path
from mathutils import Matrix, Vector

PROJECT = Path(__file__).resolve().parents[1]
base_file = PROJECT / 'tools/build-seven-zones.py'
exec(compile(base_file.read_text(encoding='utf-8').split('\nrequested=sys.argv', 1)[0], str(base_file), 'exec'), globals())
OUT = PROJECT / 'assets/production/pool-content-v4'
RUNTIME = OUT / 'runtime'
RUNTIME.mkdir(parents=True, exist_ok=True)
OLD = PROJECT / 'assets/production/seven-zones-v3'
DEFINITIONS = {
    'trial': ['mission-trial-log', 'mission-trial-crystal', 'mission-trial-calibrator', 'mission-trial-chest'],
    'expedition': ['mission-expedition-log', 'mission-expedition-fire-seal', 'mission-expedition-storm-seal', 'mission-expedition-vault'],
}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def plate(name, outline, z, depth, mat, bevel=.015):
    n = len(outline)
    vertices = [(x, y, z + side * depth / 2) for side in [-1, 1] for x, y in outline]
    faces = [tuple(range(n-1, -1, -1)), tuple(range(n, n*2))]
    faces += [(i, (i+1) % n, (i+1) % n+n, i+n) for i in range(n)]
    return mesh(name, vertices, faces, mat, bevel)


def keeper(start, part, pivot, axis, angle=0):
    p = Vector(xyz(pivot))
    for obj in OBJECTS[start:]:
        if obj.type != 'MESH':
            raise RuntimeError('A moving keeper must be an authored mesh: '+obj.name)
        obj.data.transform(Matrix.Translation(-p))
        obj.location = p
        obj['keep_dynamic'] = True
        obj['mission_part'] = part
        obj['modelPart'] = part
        obj['pool_action_axis'] = axis
        obj['pool_action_angle'] = angle


def element_icon(kind, p, size, mat):
    x, y, z = p
    outlines = {
        'water': [(0,1),(-.46,.25),(-.42,-.2),(-.24,-.48),(.17,-.5),(.43,-.24),(.46,.08),(.23,.56)],
        'fire': [(0,1),(-.12,.48),(-.41,.67),(-.33,.13),(-.6,.24),(-.56,-.3),(-.23,-.58),(.25,-.55),(.58,-.25),(.47,.24),(.28,.57),(.22,.11)],
        'lightning': [(.28,1),(-.48,.1),(-.12,.1),(-.32,-.7),(.53,.35),(.09,.35)],
    }
    return plate('V4 deeply cut '+kind+' emblem', [(x+a*size,y+b*size) for a,b in outlines[kind]], z, .055, mat, .012)


def plinth(name, radius=1):
    lathe(name+' octagonal stepped foot', (0,0,0), [(radius,0),(radius,.10),(radius*.9,.18),(radius*.84,.22)], MAT['trim'], 8)
    for i in range(8):
        a = i/8*TAU
        block(name+' inset bronze foot pin', (math.cos(a)*radius*.84,.17,math.sin(a)*radius*.84), (.075,.05,.075), MAT['v4-bronze'], .01)


def focus(p, radius, material=None):
    start = len(OBJECTS)
    ring('V4 rotating engraved focus ring', p, radius, material or MAT['v4-bronze'], True, .038, 48)
    for i in range(8):
        a = i/8*TAU
        plate('V4 focus ring index lozenge', [(p[0]+radius*math.cos(a)+dx,p[1]+radius*math.sin(a)+dy) for dx,dy in [(0,.055),(.025,0),(0,-.055),(-.025,0)]], p[2]+.018, .025, MAT['v4-ivory'], .005)
    keeper(start, 'focus-ring', p, 'z')


def open_book(p=(0,1.16,.1), field=False):
    x,y,z=p
    for side in [-1,1]:
        # Curved individual paper leaves over a real bound spine.
        rows, cols = 9, 7
        vertices=[]
        for j in range(rows):
            for i in range(cols):
                u=i/(cols-1); v=j/(rows-1)
                vertices.append((x+side*(.035+u*.5), y+.10*math.sin(u*math.pi)-.1*v, z-.35+v*.7))
        faces=[]
        for j in range(rows-1):
            for i in range(cols-1):
                a=j*cols+i;faces.append((a,a+1,a+1+cols,a+cols))
        page=mesh('V4 open field journal curved parchment leaf',vertices,faces,MAT['v4-paper'],smooth=True)
        solid=page.modifiers.new('Parchment true paper thickness','SOLIDIFY');solid.thickness=.014
        block('V4 bound leather cover', (x+side*.29,y-.045,z), (.58,.075,.78), MAT['wood'], .025)
        for line in range(5):
            xx=x+side*.28;zz=z-.21+line*.095
            tube('V4 actual incised journal line', [(xx-side*.15,y+.06-.1*(line/6),zz),(xx+side*.16,y+.055-.1*(line/6),zz)], .0065, MAT['v4-ink'], 4)
    tube('V4 stitched raised journal spine',[(x,y-.01,z-.40),(x,y+.015,z+.4)],.048,MAT['v4-bronze'],8)
    if field:
        for i,pt in enumerate([(-.23,-.18),(.18,-.04),(-.05,.22)]):
            xx=x+pt[0];zz=z+pt[1]
            lathe('V4 pinned map survey reference',(xx,y+.12,zz),[(.018,0),(.018,.04)],MAT['v4-bronze'],8)


def log_shape(field=False):
    plinth('V4 field log' if field else 'V4 mirror lecture', .78)
    if field:
        for side in [-1,1]:
            tube('V4 archaeologist splayed wood trestle',[(side*.48,.2,-.25),(side*.32,.92,0),(side*.48,.2,.35)],.075,MAT['wood'],10)
        tube('V4 trestle steel cross tie',[(-.45,.45,.1),(.45,.45,.1)],.035,MAT['v4-bronze'],8)
    else:
        for side in [-1,1]:
            tube('V4 bifurcated gothic lectern leg',[(side*.44,.2,-.1),(side*.22,.55,-.06),(side*.32,.96,0)],.09,MAT['v4-bronze'],10)
            tube('V4 lectern recurved front scroll',[(side*.24,.48,.08),(side*.47,.7,.08),(side*.5,.9,.08),(side*.35,.96,.08)],.035,MAT['v4-bronze'],7)
    block('V4 chamfered sloping journal shelf',(0,1.05,.02),(1.35,.13,1.0),MAT['wood'],.04)
    open_book(field=field)
    for side in [-1,1]:
        block('V4 page retaining cast-metal corner',(side*.61,1.15,.44),(.11,.10,.18),MAT['v4-bronze'],.025)
    text('V4 journal lectern physical identity','SURVEY / IV' if field else 'MIRROR / I',(0,.84,.55),.10,MAT['v4-bronze'])
    if field:
        tube('V4 rolled parchment copper end',[(.78,.98,-.27),(.78,.98,.27)],.095,MAT['v4-paper'],14)
        for z in [-.28,.28]:ring('V4 parchment roll open lip',(.78,.98,z),.073,MAT['wood'],True,.012,24)


def water_crystal():
    plinth('V4 water-revealed mirror', .9)
    lathe('V4 hollow catch bowl',(0,.22,0),[(.48,0),(.62,.15),(.66,.28),(.54,.30),(.50,.16)],MAT['v4-bronze'],32)
    for side in [-1,1]:
        tube('V4 mirror forked curved frame',[(side*.54,.36,-.1),(side*.7,.9,-.08),(side*.54,1.8,-.06),(side*.18,2.07,-.03)],.055,MAT['v4-bronze'],10)
    lathe('V4 faceted water manifestation crystal',(0,.65,0),[(0,0),(.30,.25),(.25,.75),(0,1.35)],MAT['v4-crystal'],7)
    ring('V4 inner reflected glass belt',(0,1.25,0),.35,MAT['v4-cyan'],False,.015,40)
    element_icon('water',(0,1.35,.35),.30,MAT['v4-cyan'])
    focus((0,1.35,.38),.57)
    for side in [-1,1]:
        tube('V4 visible liquid recovery pipe',[(side*.34,.65,.04),(side*.5,.44,.07),(side*.25,.35,.34)],.028,MAT['v4-bronze'],8)


def instrument(p=(0,1.45,0), radius=.69, compact=False):
    x,y,z=p
    circle=[(x+radius*math.cos(i/64*TAU),y+radius*math.sin(i/64*TAU)) for i in range(64)]
    plate('V4 calibrated recessed dark dial',circle,z-.075,.11,MAT['v4-ink'],.012)
    ring('V4 stepped solid dial bezel',p,radius+.055,MAT['v4-bronze'],True,.06,64)
    for i in range(30):
        a=i/30*TAU; r0=radius*.77; r1=radius*(.94 if i%5==0 else .87)
        tube('V4 engraved radial calibration tick',[(x+math.sin(a)*r0,y+math.cos(a)*r0,z+.015),(x+math.sin(a)*r1,y+math.cos(a)*r1,z+.015)],.009 if compact else .012,MAT['v4-ivory'],5)
    # Inset arc has real thickness; no luminous square panel hiding the needle.
    n=18; verts=[]
    for i in range(n+1):
        a=(.50+i/n*(1.1/5.8 if compact else .9/3.6))*TAU
        for r in [radius*.57,radius*.72]:verts.append((x-math.sin(a)*r,y+math.cos(a)*r,z+.025))
    mesh('V4 restrained illuminated timing window',verts,[(i*2,i*2+1,i*2+3,i*2+2)for i in range(n)],MAT['v4-luminous'])
    start=len(OBJECTS)
    plate('V4 independently moving calibrated needle',[(x-.035,y-radius*.17),(x-.025,y+radius*.56),(x,y+radius*.80),(x+.025,y+radius*.56),(x+.035,y-radius*.17)],z+.07,.035,MAT['v4-ivory'],.006)
    ring('V4 needle counterbalance eye',(x,y-radius*.2,z+.07),radius*.085,MAT['v4-bronze'],True,.014,24)
    keeper(start,'calibration-needle',(x,y,z+.07),'z')
    ellipsoid('V4 fixed visible needle spindle',(x,y,z+.092),(.055,.055,.035),MAT['v4-bronze'],14,8)
    focus((x,y,z+.08),radius+(.14 if not compact else .11))


def calibrator():
    plinth('V4 mirror alignment instrument',1)
    for side in [-1,1]:
        tube('V4 supported observatory dial yoke',[(side*.66,.2,-.12),(side*.69,.72,-.08),(side*.65,1.45,-.04)],.09,MAT['v4-bronze'],10)
        lathe('V4 dial yoke fluted socket',(side*.66,.23,-.12),[(.16,0),(.12,.18)],MAT['trim'],12)
    instrument()
    text('V4 calibrator engraved identity','CALIBRATE / III',(0,.56,.18),.095,MAT['v4-bronze'])
    tube('V4 physical thumb crank axle',[(.84,1.0,0),(1.02,1.0,0),(1.02,1.0,.21)],.038,MAT['v4-bronze'],10)
    tube('V4 physical thumb crank grip',[(1.02,.9,.21),(1.02,1.1,.21)],.055,MAT['wood'],10)


def element_stele(kind):
    plinth('V4 '+kind+' excavation seal',.95)
    outline=[(-.69,.22),(-.72,1.64),(-.43,2.08),(-.18,2.25),(.05,2.15),(.29,2.31),(.65,1.9),(.7,.22)]
    plate('V4 weathered thick broken-top '+kind+' stele',outline,-.12,.39,MAT['stone'],.055)
    for side in [-1,1]:
        tube('V4 deep monolith front edge inlay',[(side*.54,.36,.105),(side*.55,1.55,.105),(side*.31,1.97,.105)],.034,MAT['v4-bronze'],7)
        for h in [.5,.85,1.2]:block('V4 excavation side stone socket',(side*.70,h,-.08),(.15,.16,.30),MAT['trim'],.028)
    element_icon(kind,(0,1.33,.17),.54,MAT['v4-fire'] if kind=='fire' else MAT['v4-storm'])
    focus((0,1.3,.22),.65)
    text('V4 elemental stone inscription','IGNIS' if kind=='fire' else 'FULGUR',(0,.47,.135),.13,MAT['v4-bronze'])
    for x,y in [(-.34,1.85),(.33,.75)]:
        tube('V4 old repaired masonry fracture',[(x-.08,y+.12,.085),(x,y,.095),(x-.05,y-.13,.095)],.018,MAT['v4-ink'],5)


def reward_chest(stone=False):
    mat=MAT['trim'] if stone else MAT['wood']; w,d=1.85,1.25
    plinth('V4 excavated vault' if stone else 'V4 mirror reliquary',1.15)
    # A genuine hollow body: floor and four independent walls, no solid cube.
    block('V4 hollow reward vessel bottom',(0,.30,0),(w,.15,d),mat,.04)
    for side in [-1,1]:
        block('V4 hollow vessel thick side wall',(side*(w/2-.075),.62,0),(.15,.56,d),mat,.04)
        block('V4 hollow vessel front and rear wall',(0,.62,side*(d/2-.075)),(w-.15,.56,.15),mat,.04)
    for side in [-1,1]:
        for z in [-.54,.54]:
            block('V4 reward body corner mounting shoe',(side*.87,.47,z),(.18,.47,.18),MAT['v4-bronze'],.03)
    for side in [-1,1]:
        ring('V4 reward chest real carrying ring',(side*1.0,.59,.02),.15,MAT['v4-bronze'],True,.026,28)
    start=len(OBJECTS); pivot=(0,.95,-.55)
    # A shallow faceted barrel lid; follows the actual open cavity footprint.
    rows=14;verts=[]
    for i in range(rows+1):
        z=-.67+i/rows*1.34; yy=.97+.16*math.sin(i/rows*math.pi)
        for x in [-1.0,1.0]:verts.append((x,yy,z))
    roof=mesh('V4 independent curved reward lid',verts,[(i*2,i*2+1,i*2+3,i*2+2)for i in range(rows)],mat,smooth=True)
    solid=roof.modifiers.new('Lid actual underside thickness','SOLIDIFY');solid.thickness=.10
    for side in [-1,1]:
        tube('V4 lid cast-metal arched strap',[(side*.65,.99+.16*math.sin(i/18*math.pi),-.67+i/18*1.34)for i in range(19)],.032,MAT['v4-bronze'],8)
    block('V4 lid attached hasp',(0,1.0,.70),(.17,.23,.065),MAT['v4-bronze'],.02)
    keeper(start,'reward-lid',pivot,'x',-1.15)
    for side in [-1,1]:
        tube('V4 stationary rear hinge barrel',[(side*.56-.13,.95,-.55),(side*.56+.13,.95,-.55)],.065,MAT['v4-bronze'],12)
        block('V4 hinge anchored rear plate',(side*.56,.79,-.60),(.28,.24,.045),MAT['v4-bronze'],.02)
    if stone:
        instrument((0,.66,.73),.30,True)
        for side in [-1,1]:element_icon('lightning',(side*.58,.64,.65),.18,MAT['v4-storm'])
    else:
        ring('V4 lock inset mirror frame',(0,.65,.65),.19,MAT['v4-bronze'],True,.025,32)
        element_icon('water',(0,.65,.68),.14,MAT['v4-cyan'])
    text('V4 reward vessel discreet inscription','RETURN / IV' if stone else 'MIRROR / IV',(0,.40,.66),.08,MAT['v4-bronze'])


def bounds_yup(objects):
    points=[obj.matrix_world@Vector(corner) for obj in objects for corner in obj.bound_box]
    return {'minX':min(p.x for p in points),'maxX':max(p.x for p in points),'minY':min(p.z for p in points),'maxY':max(p.z for p in points),'minZ':min(-p.y for p in points),'maxZ':max(-p.y for p in points)}


def dynamic_signature(objects):
    return sorted((obj.name,str(obj.get('runtime_template')),str(obj.get('mission_part')),str(obj.get('modelPart')),tuple(round(v,6)for v in obj.location)) for obj in objects if obj.get('runtime_template') and (obj.get('mission_part') or obj.get('modelPart')))


def review(zone_out, names):
    scene=bpy.context.scene;scene.render.engine='BLENDER_EEVEE';scene.eevee.taa_render_samples=24
    scene.render.resolution_x=1040;scene.render.resolution_y=800;scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.2
    world=bpy.data.worlds.new('V4 technical review environment');world.use_nodes=True;scene.world=world
    bg=world.node_tree.nodes.get('Background');bg.inputs['Color'].default_value=(.22,.29,.40,1)
    cam=bpy.data.objects.new('PREVIEW V4 same-position close camera',bpy.data.cameras.new('V4 functional close view'));PREVIEW.objects.link(cam);cam.data.lens=47;scene.camera=cam
    sun=bpy.data.objects.new('PREVIEW V4 sun',bpy.data.lights.new('V4 sun','SUN'));PREVIEW.objects.link(sun);sun.rotation_euler=(.4,-.5,-.7);sun.data.angle=.15
    fill=bpy.data.objects.new('PREVIEW V4 close softbox',bpy.data.lights.new('V4 softbox','AREA'));PREVIEW.objects.link(fill);fill.data.size=4
    for obj in ASSET.objects:
        if obj.get('runtime_template'):obj.hide_render=True
    previews=[]
    for index,name in enumerate(names):
        p=ZONE['activitySpots'][index]['position'];holder=bpy.data.objects.new('PREVIEW placed '+name,None);PREVIEW.objects.link(holder);holder.location=xyz((p['x'],p['y'],p['z']))
        for original in ASSET.objects:
            if original.get('runtime_template')!=name:continue
            copy=original.copy();copy.data=original.data;copy.hide_render=False;PREVIEW.objects.link(copy);copy.parent=holder;copy.matrix_parent_inverse.identity();copy.matrix_basis=original.matrix_world.copy()
        camera_pos=(p['x']+2.85,p['y']+2.5,p['z']+4.0);target=Vector(xyz((p['x'],p['y']+1.05,p['z'])))
        cam.location=xyz(camera_pos);cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
        fill.location=xyz((p['x']-2.5,p['y']+4.0,p['z']+2.0));fill.rotation_euler=(target-fill.location).to_track_quat('-Z','Y').to_euler()
        for night in [False,True]:
            bg.inputs['Strength'].default_value=.12 if night else .55;sun.data.energy=.28 if night else 2.3;sun.data.color=(.43,.56,1)if night else (1,.92,.81);fill.data.energy=210 if night else 260;fill.data.color=(.75,.83,1)if night else (1,.91,.8)
            for material in bpy.data.materials:
                if material.get('night_glow') and material.use_nodes:material.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=1.8 if night else .15
            file=zone_out/(name+('-night.png'if night else '-day.png'));scene.render.filepath=str(file);bpy.ops.render.render(write_still=True);previews.append(str(file.relative_to(PROJECT)))
    for obj in ASSET.objects:obj.hide_render=False
    return previews


def build_pool(id):
    global ZONE,OBJECTS,ASSET,SOURCE,PREVIEW,MAT,ORIGIN,LIGHT_MARKERS
    started=time.time();source_file=OLD/id/(id+'.blend');source_sha=sha(source_file)
    original_report=json.loads((OLD/id/'report.json').read_text(encoding='utf-8'))
    bpy.ops.wm.open_mainfile(filepath=str(source_file))
    ZONE=ZONES[id];o=ZONE['origin'];ORIGIN=(o['x'],o['y'],o['z']);SOURCE=bpy.data.collections['SOURCE_EDITABLE_'+id.upper()]
    original_dynamic=dynamic_signature(SOURCE.objects)
    original_uv={obj.name:len(obj.data.uv_layers) for obj in SOURCE.objects if obj.type=='MESH'}
    for collection in list(bpy.data.collections):
        if collection.name.startswith(('ASSET_ZONE_','PREVIEW_ONLY')):
            for obj in list(collection.objects):bpy.data.objects.remove(obj,do_unlink=True)
            bpy.data.collections.remove(collection)
    ASSET=bpy.data.collections.new('ASSET_ZONE_'+id.upper());PREVIEW=bpy.data.collections.new('PREVIEW_ONLY_V4')
    bpy.context.scene.collection.children.link(ASSET);bpy.context.scene.collection.children.link(PREVIEW)
    SOURCE.hide_viewport=False;SOURCE.hide_render=False
    removed=[]
    for obj in list(SOURCE.objects):
        if obj.name.startswith(('Pool objective','Pool final','Pool reliquary')):
            removed.append(obj.name);bpy.data.objects.remove(obj,do_unlink=True)
    OBJECTS=list(SOURCE.objects);LIGHT_MARKERS=original_report.get('lightMarkers',[])
    MAT={key:bpy.data.materials['Zone_'+id+'_'+key]for key in ['stone','trim','roof','wood','metal','ground','accent','glow','paving']}
    if bpy.data.materials.get('Zone_'+id+'_glass'):MAT['glass']=bpy.data.materials['Zone_'+id+'_glass']
    for key,color,kind,metal in [('v4-bronze',(133,108,69),'metal',.76),('v4-ivory',(191,185,160),'metal',.1),('v4-paper',(179,164,131),'ground',0),('v4-ink',(23,25,32),'metal',.16),('v4-crystal',(48,91,111),'metal',.4)]:MAT[key]=material(key,color,kind,metal)
    for key,color in [('v4-cyan',(69,153,175)),('v4-fire',(194,100,46)),('v4-storm',(135,133,200)),('v4-luminous',(177,155,89))]:MAT[key]=material(key,color,emission=True)
    authors=[lambda:log_shape(id=='expedition'),water_crystal if id=='trial' else lambda:element_stele('fire'),calibrator if id=='trial' else lambda:element_stele('lightning'),lambda:reward_chest(id=='expedition')]
    template_details=[]
    for name,author in zip(DEFINITIONS[id],authors):
        start=len(OBJECTS);template(name,author);new=OBJECTS[start:]
        for obj in new:obj['pool_content_v4']=True
        bpy.context.view_layer.update();bb=bounds_yup(new)
        if bb['maxZ']>1.16 or bb['minZ']< -1.16 or bb['maxX']>1.25 or bb['minX']< -1.25:raise RuntimeError('Approach footprint exceeded '+name+': '+str(bb))
        template_details.append({'name':name,'origin':[0,0,0],'bounds':bb,'sourceObjects':len(new),'movingParts':sorted({o.get('mission_part') for o in new if o.get('mission_part')}),'position':ZONE['activitySpots'][len(template_details)]['position'],'frontStandOffset':{'x':0,'y':0,'z':1.55},'timingWindowFraction':(.9/3.6 if id=='trial' else 1.1/5.8)if name in ['mission-trial-calibrator','mission-expedition-vault']else None})
    if dynamic_signature([o for o in OBJECTS if not o.get('pool_content_v4')])!=original_dynamic:raise RuntimeError('Existing discovery pivots changed')
    for obj in OBJECTS:
        if obj.type=='MESH'and not obj.data.uv_layers:raise RuntimeError('Missing UV '+obj.name)
    count,merged,kept,triangles=merge_export();bpy.context.view_layer.update()
    report={**original_report,'schemaVersion':4,'generation':4,'status':'export-verified','artStatus':'authored-functional-derivative-under-review','gameIntegrated':False,'userApproved':False,'sourceParent':str(source_file.relative_to(PROJECT)),'sourceParentSha256':source_sha,'removedLegacyPoolObjects':removed,'newTemplates':template_details,'sourceObjects':count,'exportedMeshes':len(merged)+len(kept),'triangles':triangles,'collection':ASSET.name,'discoveryDynamicSignature':original_dynamic,'discoveryKeepersUnchanged':True,'collisionDataUnchanged':True,'preservedBaseColliderCount':len(original_report['colliders']),'preservedPolishColliderCount':len(original_report['polishColliders']),'notes':'Complete derived scenes. Original V3 architecture, ecology, discoveries, UV/PBR and collision coordinates preserved. New functionality authored in Blender; runtime shaders and gameplay remain engine work.'}
    scene=bpy.context.scene;scene['sevenZoneManifest']=json.dumps(report,ensure_ascii=False);scene['poolContentVersion']=4
    bpy.ops.object.select_all(action='DESELECT')
    for obj in merged+kept:obj.hide_render=False;obj.select_set(True)
    glb=RUNTIME/(id+'.glb');bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,export_extras=True,export_apply=True,export_yup=True,export_cameras=False,export_lights=False)
    folder=OUT/id;folder.mkdir(exist_ok=True)
    report['previews']=review(folder,DEFINITIONS[id])
    bpy.ops.file.pack_all();scene['sevenZoneManifest']=json.dumps(report,ensure_ascii=False)
    blend=folder/(id+'.blend');bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    if sha(source_file)!=source_sha:raise RuntimeError('Original source mutated')
    report.update({'glb':str(glb.relative_to(PROJECT)),'glbBytes':glb.stat().st_size,'glbSha256':sha(glb),'blend':str(blend.relative_to(PROJECT)),'blendSha256':sha(blend),'seconds':round(time.time()-started,2),'allSourceMeshUv':True})
    (folder/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print('POOL_V4_READY',id,triangles,report['glbBytes'],flush=True)


requested=sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else list(DEFINITIONS)
if any(id not in DEFINITIONS for id in requested):raise RuntimeError('Only the two pool scene derivatives are owned by this build')
for id in requested:build_pool(id)
