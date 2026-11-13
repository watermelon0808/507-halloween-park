"""Craft the new open carnival and migrate reviewed detailed assemblies as units.

Original E2 sources are only appended/read. New editable source is saved before
material/animation-parent-aware export batching. Native coordinates X,N,H.
"""
import bpy,bmesh,math,json,sys,importlib.util,hashlib,shutil,random
from pathlib import Path
from mathutils import Vector,Matrix,Quaternion
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
import entrance_v2_common as C
from entrance_v2_cabin_glass import refine_cabin_glass
from world_v1_region_kit import RegionKit
from world_v1_common_support import architecture_physics,runtime_textures,ride_contract,gltf_animation_timing,prepare_doors,attach_boarding,ride_static_surfaces
OUT=ROOT/'assets/production/world-v1/common';OUT.mkdir(parents=True,exist_ok=True)
RUNTIME=ROOT/'assets/world-v1/rides';RUNTIME.mkdir(parents=True,exist_ok=True)

def sha(p):
    with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()

def append(path,collection):
    with bpy.data.libraries.load(str(path),link=False)as(a,b):b.collections=[collection]
    return b.collections[0]

def write_layout(path,data):path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

k=RegionKit('common');k.origin=Vector((0,0,0))
architecture=append(C.OUT/'packs/architecture.blend','ASSET_E2_ARCHITECTURE');k.col.children.link(architecture)
sources=[{'path':'assets/production/entrance-lake-v2/packs/architecture.blend','sha256':sha(C.OUT/'packs/architecture.blend'),'reuse':'Actual detailed gates/ticket houses and six street-house assemblies, moved as complete metre-scale groups.'}]
manor=bpy.data.objects.get('E2_MANOR_ASYMMETRIC')
if manor:
    for child in list(manor.children_recursive):bpy.data.objects.remove(child,do_unlink=True)
    bpy.data.objects.remove(manor,do_unlink=True)
for obj in list(architecture.all_objects):
    if obj.parent is None:obj.location.z+=4
shops={name:(side*(18+depth/2),north,4)for name,side,north,depth in[
('E2_shop_APOTHECARY',-1,45,5.8),('E2_shop_CLOCKWORK',-1,90,6.4),('E2_shop_LANTERNS',-1,135,5.5),
('E2_shop_CURIOS',1,55,6),('E2_shop_BOOKS',1,110,6.8),('E2_shop_TAILOR',1,150,5.4)]}
for name,pos in shops.items():bpy.data.objects[name].location=pos
bpy.context.view_layer.update()
for obj in list(architecture.all_objects):
    if obj.type=='MESH':
        for i,m in enumerate(obj.data.materials):
            if m and m.get('e2_key')in k.mat:obj.data.materials[i]=k.mat[m['e2_key']]
        obj['w1_region']='common';k.objects.append(obj)
    elif obj.get('light_socket'):
        p=obj.matrix_world.translation;k.lights.append({'id':obj.name,'position':{'x':p.x,'y':p.z,'z':-p.y},'native':list(p),'game':[p.x,p.z,-p.y],'power':float(obj.get('energy',140)),'candela':float(obj.get('energy',140)),'matrixVerifiedAfterRestaging':True})
architecture_proxy_report=architecture_physics(k,architecture)

# A broad open spine; small terraces are recessed off the through route.
k.deck('Entry promenade',(0,82,4.06),18,240,'paving',.24)
for side in[-1,1]:
    for north in[42,90,138]:k.deck('Recessed shop approach',(side*14,north,4.06),12,19,'paving',.26)
    for north in range(10,201,19):
        k.lamp('Carnival promenade lantern',(side*11,north,4))
        for offset in[-1,1]:
            k.lathe('Carved limestone planter',(side*12.6,north+offset*2.1,4),[(.58,0),(.65,.18),(.42,.32),(.65,1.0),(.72,1.10),(.63,1.16)],'trim',24,True)
            for j in range(7):
                a=j/7*math.tau;k.tube('Authored curled planter leaf',[(side*12.6,north+offset*2.1,5.04),(side*12.6+.35*math.cos(a),north+offset*2.1+.35*math.sin(a),5.65),(side*12.6+.50*math.cos(a),north+offset*2.1+.50*math.sin(a),5.35)],.045,'leaf_green',6)
    for north in[55,107,155]:
        with k.frame((side*11.7,north,4.06),-side*math.pi/2):
            for x in[-.92,.92]:
                for y in[-.25,.25]:k.box('Promenade bench iron leg',(x,y,.25),(.10,.12,.50),'iron',.018,True)
            for y in[-.28,-.14,0,.14,.28]:k.box('Promenade bench real walnut seat slat',(0,y,.49),(2.2,.11,.09),'wood',.025,True)
            for z in[.73,.91,1.09]:k.box('Promenade bench returned back slat',(0,.34,z),(2.2,.09,.13),'wood',.025,True)
            for x in[-1.03,1.03]:k.tube('Promenade bench connected curved arm',[(x,-.30,.45),(x,-.33,.72),(x,.10,.77),(x,.34,.52)],.035,'bronze',8)
for name,pos in shops.items():
    side=-1 if pos[0]<0 else 1;north=pos[1]
    k.deck('Shop actual shallow entry tread',(side*17.5,north,4.16),.8,3,'stone_dark',.10)
    k.deck('Shop actual doorway landing',(side*17.95,north,4.24),.55,3,'stone_dark',.18)
for side in[-1,1]:
    with k.frame((side*13.6,34,4.06),-side*math.pi/2):
        for x in[-.60,.60]:k.tube('Park map board connected post',[(x,0,0),(x,0,2.30)],.065,'wood_dark',10,True)
        k.box('Park map carved real notice board',(0,0,1.74),(1.5,.12,1.02),'wood_dark',.045,True)
        k.box('Park map recessed bronze field',(0,-.071,1.74),(1.31,.035,.85),'bronze',.02)
        k.text('Park map physical caption','PARK MAP',(0,-.10,1.98),.16,'ivory')
        k.torus('Engraved visitor loop',(0,-.098,1.69),.24,.009,'iron','Y',32,5)
        for x,z in[(-.39,1.55),(.36,1.55),(-.34,1.80),(.35,1.79)]:k.tube('Map etched wayfinding spoke',[(0,-.10,1.69),(x,-.10,z)],.008,'iron',5)

# Roof fabrics have seams, curved sag and supported frames, not coloured boxes.
for index,(x,north,yaw)in enumerate([(-32,70,.2),(34,80,-.2),(-34,115,.16),(35,128,-.12),(-30,180,.1),(40,190,-.2)]):
    with k.frame((x,north,4),yaw):
        for sx in[-2,2]:
            for sy in[-1.3,1.3]:k.tube('Market carved upright',[(sx,sy,0),(sx,sy,3.3)],.075,'wood',10,True)
        k.box('Market real counter',(0,-1.15,.92),(4.3,.65,.18),'wood',.035,True)
        for sx in[-1.92,1.92]:k.box('Counter leg',(sx,-1.15,.45),(.14,.45,.9),'wood',.02,True)
        vv=[];ff=[]
        for j in range(13):
            y=-1.65+3.3*j/12
            for i in range(25):
                x0=-2.3+4.6*i/24;vv.append((x0,y,3.65-.25*(abs(x0)/2.3)**1.4-.12*math.sin(j/12*math.pi)))
        for j in range(12):
            for i in range(24):a=j*25+i;ff.append((a,a+1,a+26,a+25))
        roof=k.mesh('Thick sewn market awning',vv,ff,'cloth',True);solid=roof.modifiers.new('Real cloth seam thickness','SOLIDIFY');solid.thickness=.018
        for j in range(7):k.tube('Gilt awning seam',[(-2.3,-1.65+j*.55,3.4),(0,-1.65+j*.55,3.65),(2.3,-1.65+j*.55,3.4)],.012,'bronze',6)
        k.text('Market carved sign',['CANDY','MASKS','LANTERNS','POTIONS','TICKETS','MOON TEA'][index],(-1.45,-1.72,2.45),.33)
        for j in range(12):
            xx=-1.65+(j%6)*.65;yy=-1+(j//6)*.28
            k.lathe('Glass potion bottle',(xx,yy,1.03),[(.09,0),(.12,.07),(.12,.25),(.05,.32),(.05,.43),(.07,.46)],'glass',12)
            k.lathe('Bottle copper stopper',(xx,yy,1.49),[(.075,0),(.075,.07)],'bronze',12)
        k.marker('market-'+str(index),(0,-3,0),'merchant',3)

for north in[35,75,120,165]:
    points=[]
    for j in range(49):
        x=-14+28*j/48;points.append((x,north,11-2.2*(1-(x/14)**2)))
    k.tube('Supported festival festoon',points,.018,'iron',6)
    for side in[-1,1]:k.tube('Festoon iron mast',[(side*14,north,4),(side*14,north,11.2)],.09,'iron',10,True)
    for j in range(13):
        x=-13+26*j/12;h=11-2.2*(1-(x/14)**2);k.lathe('Festoon luminous glass',(x,north,h-.20),[(.05,0),(.12,.10),(.09,.25),(0,.30)],'glow',12)

# Complete off-route queue loops; physical meshes and interaction markers agree.
ride_positions={'carousel':(-50,170,4),'ferris':(100,220,4),'pirate':(270,225,4),'coaster':(-180,250,5)}
for id,p in ride_positions.items():
    x,n,h=p
    if id=='coaster':x-=20
    with k.frame((x,n-15,h)):
        k.foundation_deck(id+' boarding approach',(0,0,-.05),14,18,'paving')
        for xx in[-5.6,-2.2,2.2,5.6]:
            for yy in[-7,-3,1,5]:
                k.lathe('Queue turned brass post',(xx,yy,0),[(.16,0),(.16,.08),(.06,.15),(.045,.85),(.10,.95),(.08,1.04)],'bronze',16,True)
            for a,b in[(-7,-3),(-3,1),(1,5)]:k.tube('Hanging queue rope',[(xx,a,.9),(xx,(a+b)/2,.73),(xx,b,.9)],.025,'cloth',8)
        k.arch(id+' ticket entrance',(-6,-7,0),2.4,3.2,.35,'wood',.16,14,False)
        k.text(id+' boarding sign',id.upper(),(-5.9,-7.27,3.5),.35)
        k.marker(id+' ticket',(-6.5,-8,0),'ticket',3)
        k.marker(id+' safe exit',(6.5,-7,0),'exit',3)

# Reuse the licensed plant meshes, never the previous composed placement map.
botanical_source=C.OUT/'packs/botanicals.blend';botanicals=append(botanical_source,'ASSET_E2_BOTANICALS');k.library.children.link(botanicals);botanicals.hide_render=True
variants={}
for obj in botanicals.all_objects:
    if obj.type=='MESH'and obj.get('source_object'):variants.setdefault(obj['source_object'],obj)
rng=random.Random(181105);plant_count=0
def plant(prefix,p,height,index=0):
    global plant_count
    candidates=[o for name,o in variants.items()if name.startswith(prefix)];source=candidates[index%len(candidates)];bounds=[v.co.z for v in source.data.vertices];s=height/(max(bounds)-min(bounds));source['w1_assembly']='licensed-'+source['source_object'];source['w1_occluder']=False
    obj=k.instance(source,'W1 credited botanical '+str(plant_count),p,(s,s,s),rng.random()*math.tau);obj['source_asset']=source.get('mesh_source_asset','');obj['source_object']=source['source_object'];obj['license']='CC0';plant_count+=1
for side in[-1,1]:
    for north in[22,70,120,178]:
        k.box('Recessed botanical bed soil',(side*15.1,north,4.06),(2.6,8.4,.18),'soil',.06)
        for i in range(10):plant('periwinkle',(side*(14.2+rng.random()*1.6),north-3.7+rng.random()*7.4,4.15),rng.uniform(.32,.57),i)
        for i in range(5):plant('fern_02',(side*(14+rng.random()*2),north-3.5+rng.random()*7,4.15),rng.uniform(.40,.70),i)
        for i in range(3):plant('shrub_03',(side*16,north-2.5+i*2.5,4.15),rng.uniform(.70,1.05),i)
    for north in range(10,201,19):
        for offset in[-1,1]:
            for i in range(2):plant('periwinkle',(side*12.6+(i-.5)*.32,north+offset*2.1,5.08),.42+i*.06,(north+i)%6)
            plant('fern_02',(side*12.6,north+offset*2.1+.18,5.08),.35,north%4)
    for i,north in enumerate([52,101,154]):
        x=side*45;h=k.height(x,north)or 4;plant('fir_tree_01',(x,north,h),10.5+i*.8,i)
sources.append({'path':botanical_source.relative_to(ROOT).as_posix(),'sha256':sha(botanical_source),'reuse':'17 credited CC0 botanical mesh variants, newly composed beds/urns/trees, source layout not transplanted. Per-asset authors and URLs retained in botanicals.json.','credits':'assets/production/entrance-lake-v2/packs/botanicals.json','placements':plant_count})
k.features=['Protected detailed gate and six complete shops restaged around open carnival','Six new supported market stalls with sewn roofs, counters and bottle wares','Four independent boarding/queue/exit forecourts','Authored festoons, real lanterns and planted limestone urns','No old manor closing the main entrance sightline']
k.features.append('Credited real-plant flower beds, ferns, shrubs and firs; original simple curled urn leaves removed below')
for obj in list(k.objects):
    if obj.name.startswith('Authored curled planter leaf'):k.objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
k.reused=sources;k.finish()
write_layout(OUT/'common-physics-report.json',{'architecture':architecture_proxy_report,'lightMatrices':'Evaluated after all assembly translations','botanicalPlacements':plant_count,'botanicalVariants':len(variants),'originalBotanicalLayoutReused':False})
if '--common-only'in sys.argv:raise SystemExit(0)

# Re-open a new ride source process state, retaining original editable donors.
bpy.ops.wm.read_factory_settings(use_empty=True);col=C.reset('ASSET_W1_RIDES')
donor=append(C.OUT/'packs/rides.blend','ASSET_E2_RIDES');col.children.link(donor);M=C.make_materials(prefer_baked=True)
for obj in list(donor.all_objects):
    if obj.type=='MESH':
        for i,m in enumerate(obj.data.materials):
            if m and m.get('e2_key')in M:obj.data.materials[i]=M[m['e2_key']]
refine_cabin_glass(col)
old=bpy.data.objects.get('ride-coaster')
for obj in list(old.children_recursive):bpy.data.objects.remove(obj,do_unlink=True)
bpy.data.objects.remove(old,do_unlink=True)
for id in['ferris','carousel','pirate']:bpy.data.objects['ride-'+id].location=ride_positions[id]
spec=importlib.util.spec_from_file_location('w1_ride_geometry',ROOT/'tools/build-entrance-v2-rides.py');rv=importlib.util.module_from_spec(spec);spec.loader.exec_module(rv)
rv.collection=col;rv.iron,rv.copper,rv.wood,rv.wine,rv.stone,rv.ivory,rv.glass,rv.glow=[M[k]for k in['iron','copper','wood','cloth','stone','ivory','glass','glow']]
root=rv.group('ride-coaster');root['ride_id']='coaster';root['w1_ride']='coaster'
controls=[(-180,250,9),(-290,280,18),(-405,380,46),(-390,500,56),(-250,530,15),(-170,490,24),(-190,390,11),(-150,290,10)]
count=900;track=[rv.catmull(controls,i/count,True)for i in range(count)]
frames=[]
for i,p in enumerate(track):
    tangent=(track[(i+1)%count]-track[(i-1)%count]).normalized();right=Vector((tangent.y,-tangent.x,0)).normalized();up=right.cross(tangent).normalized();frames.append((p,tangent,right,up))
for sign in[-1,1]:rv.tube('W1 real continuous coaster running rail',[p+right*sign*.57 for p,_,right,_ in frames],.075,rv.copper,root,10,True)
rv.tube('W1 continuous triangular spine',[p-up*.47 for p,_,_,up in frames],.13,rv.iron,root,10,True)
for i in range(0,count,4):
    p,t,r,u=frames[i];rv.beam('Coaster deep cross tie',p-r*.7,p+r*.7,.06,rv.iron,root,sides=8)
    if i%20==0:
        for sign in[-1,1]:
            foot=None
            for distance in[1,3,6,9,12,16,20,25,32]:
                for along in[0,-distance*.6,distance*.6,-distance,distance]:
                    candidate=p+r*sign*distance+t*along;ground=k.ground_height(candidate.x,candidate.y)
                    if ground is not None and ground<p.z-1 and k.clear((candidate.x,candidate.y,ground),1.5,3):foot=candidate;break
                if foot is not None:break
            if foot is None:raise RuntimeError('Coaster support has no safe foundation near '+str(tuple(p)))
            foot.z=ground+.25
            rv.box('Concrete pier footing',foot,(1.4,1.4,.5),rv.stone,root,.08);rv.beam('Coaster braced support',foot,p+r*sign*.25-u*.6,.18,rv.iron,root,.12,10)
    q=frames[(i+4)%count][0];rv.beam('Track lattice diagonal',p+r*.5,q-u*.47,.04,rv.iron,root,sides=6)
station=rv.group('W1 coaster passenger station',(-180,250,4),root)
station.rotation_euler.z=math.atan2(-frames[0][1].x,frames[0][1].y)
platform_top=track[0].z+.12-4
for side in[-1,1]:
    rv.box('Real covered station platform',(side*2.4,0,platform_top-.175),(2.1,12,.35),rv.stone,station,.05)
    for n in[-5,0,5]:rv.beam('Station canopy column',(side*3.3,n,platform_top),(side*3.3,n,8),.10,rv.iron,station,sides=10)
rv.surface('Curved station canopy',lambda u,v:((u*2-1)*3.6,(v*2-1)*6,8.2+.8*math.sin(math.pi*u)),20,16,rv.wood,station,.12)
stair_base=k.ground_height(-194,239.75)
stair_base=max(stair_base,4.95);stair_rise=track[0].z+.145-stair_base;stair=rv.group('W1 grounded coaster boarding stair',(-194,239.75,stair_base),root)
rv.steps('W1 true station access tread',(0,0),2.4,stair_rise/24,7.5/24,24,stair)
for side in[-1,1]:rv.beam('W1 station stair connected handrail',(side*1.25,-.15,1.0),(side*1.25,7.5,stair_rise+1.0),.035,rv.iron,stair,sides=8)
rv.box('W1 true elevated station connecting gangway',(-189.9,247.6,track[0].z+.145-.175),(8.2,2.2,.35),rv.stone,root,.04)
for n in[246.5,248.7]:rv.beam('W1 station gangway connected handrail',(-194,n,track[0].z+1.17),(-185.8,n,track[0].z+1.17),.035,rv.iron,root,sides=8)
rv.group('entrance-coaster',(-206.5,227,5),root,'entrance');rv.group('exit-coaster',(-193.5,228,5),root,'exit')

# Arc-length, height and lift-aware timeline. Two traversals, consistent in source/export.
segments=[(track[(i+1)%count]-track[i]).length for i in range(count)];clock=[0]
for i in range(count):
    lift=i<count*.30 and track[(i+1)%count].z>track[i].z
    speed=4.0 if lift else min(32,max(8,math.sqrt(2*7.8*max(0,56-track[i].z)+40)))
    clock.append(clock[-1]+segments[i]/speed)
def pose(t):
    t=t%1;target=t*clock[-1];i=next((i for i in range(count)if clock[i+1]>=target),count-1);f=(target-clock[i])/(clock[i+1]-clock[i]);p=track[i].lerp(track[(i+1)%count],f);tangent=(track[(i+1)%count]-track[(i-1)%count]).normalized();return p,tangent
for train_index in range(2):
    train=rv.group('train-coaster-%02d'%train_index,parent=root)
    for car_index in range(2):
        car=rv.group('car-coaster-%02d-%02d'%(train_index,car_index),parent=train);rv.coaster_cart(car);car.rotation_mode='QUATERNION'
        shell=next(o for o in car.children if o.name.startswith('Coaster_sculpted_cast_car_shell'));bm=bmesh.new();bm.from_mesh(shell.data);bm.faces.ensure_lookup_table();bmesh.ops.delete(bm,geom=[bm.faces[i]for i in[8,9,10,11]],context='FACES');bm.to_mesh(shell.data);bm.free();shell['w1_geometry_revision']='Open middle cockpit and genuine left boarding aperture; original donor unchanged'
        previous_rotation=None
        for frame in range(1,2162,4):
            p,t=pose((frame-1)/2160*2-train_index*.07-car_index*.002);car.location=p;rotation=t.to_track_quat('Y','Z')
            if previous_rotation is not None and rotation.dot(previous_rotation)<0:rotation.negate()
            car.rotation_quaternion=rotation;previous_rotation=rotation.copy();car.keyframe_insert('location',frame=frame);car.keyframe_insert('rotation_quaternion',frame=frame)
seats=[o for o in rv.MARKERS if o.get('role')=='seat_hip_anchor']
for i,s in enumerate(seats):
    s.name='seat-coaster-%02d'%i;s['seat_index']=i
    for eye in s.children:
        if eye.get('role')=='eye_anchor':eye.name='eye-coaster-%02d'%i
scene=bpy.context.scene;scene.render.fps=24;scene.frame_start=1;scene.frame_end=2161;scene.frame_set(1)
roots={id:bpy.data.objects['ride-'+id]for id in['ferris','carousel','pirate','coaster']};bpy.context.view_layer.update();door_report=prepare_doors(roots)
for obj in col.all_objects:
    if obj.animation_data and obj.animation_data.action:
        for layer in obj.animation_data.action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        for key in curve.keyframe_points:key.interpolation='LINEAR'
for image in bpy.data.images:
    if image.source=='FILE':image.pack()
source=OUT/'rides-editable.blend'
if source.exists():
    history=OUT/'history';history.mkdir(exist_ok=True);previous=sha(source);saved=history/('rides-'+previous+'.blend')
    if not saved.exists():shutil.copy2(source,saved)
bpy.ops.wm.save_as_mainfile(filepath=str(source))
contract=ride_contract(roots);attach_boarding(contract,roots)
for id,physics in ride_static_surfaces(roots).items():contract['rides'][id].update(physics)
contract['boardingGeometry']=door_report
contract['source']=source.relative_to(ROOT).as_posix();contract['sourceSha256']=sha(source)
texture_report=runtime_textures(list(col.all_objects),OUT/'ride-runtime-textures')

# Batch visual meshes by nearest moving ancestor. Seat/eye and pivot nodes survive.
deps=bpy.context.evaluated_depsgraph_get();buckets={};original=[]
for obj in list(col.all_objects):
    if obj.type!='MESH':continue
    parent=obj.parent
    while parent and not parent.animation_data and not parent.name.startswith('ride-')and parent.get('role')not in['door_hinge','safety_bar_hinge']:parent=parent.parent
    parent=parent or obj.parent
    data=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps);data.transform(parent.matrix_world.inverted()@obj.matrix_world)
    mat=data.materials[0];buckets.setdefault((parent,mat),[]).append(data);original.append(obj)
for (parent,mat),parts in buckets.items():
    bm=bmesh.new()
    for part in parts:bm.from_mesh(part)
    data=bpy.data.meshes.new('W1 rig material batch');bm.to_mesh(data);bm.free();data.materials.clear();data.materials.append(mat)
    for f in data.polygons:f.material_index=0
    obj=bpy.data.objects.new('W1_'+parent.name+'__'+mat.name,data);col.objects.link(obj);obj.parent=parent
for obj in original:bpy.data.objects.remove(obj,do_unlink=True)
ride_reports=[]
for id in['ferris','carousel','pirate','coaster']:
    root=bpy.data.objects['ride-'+id];scene.frame_start=1;scene.frame_end=2161 if id=='coaster'else 1009;scene.frame_set(1);bpy.context.view_layer.update();bpy.ops.object.select_all(action='DESELECT');root.select_set(True)
    for obj in root.children_recursive:obj.select_set(True)
    path=RUNTIME/(id+'.glb');bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=True,export_force_sampling=True,export_anim_slide_to_zero=True,export_frame_range=True,export_cameras=False,export_lights=False)
    timing=gltf_animation_timing(path);contract['rides'][id]['animation']=timing;contract['rides'][id]['hinges']=timing['hinges'];contract['rides'][id]['path']=path.relative_to(ROOT).as_posix();contract['rides'][id]['sha256']=sha(path)
    if abs(timing['start'])>1e-6 or abs(timing['end']-contract['rides'][id]['duration'])>1e-5:raise RuntimeError('Native and exported timeline do not agree '+id)
    markers=[]
    for o in[root]+list(root.children_recursive):
        if o.name.startswith(('seat-','eye-','entrance-','exit-')):
            p=o.matrix_world.translation;markers.append({'name':o.name,'position':{'x':p.x,'y':p.z,'z':-p.y}})
    meshes=[o for o in root.children_recursive if o.type=='MESH'];ride_reports.append({'id':id,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'bytes':path.stat().st_size,'meshes':len(meshes),'markers':markers,'runtimeTimingPending':True})
write_layout(OUT/'rides-layout.json',{'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'rides':ride_reports,'coasterTrackLength':sum(segments),'coasterNativeSeconds':90,'coasterLaps':2,'status':'authored and export produced; browser rig/camera validation pending','sourceDonor':'assets/production/entrance-lake-v2/packs/rides.blend','materials':'Baked PBR from preserved E2 source, flat closed 4mm cabin panes retained.'})
contract['runtimeTextureDerivatives']=texture_report;write_layout(RUNTIME/'layout.json',contract)
print('WORLD_COMMON_RIDES_READY',json.dumps({'rides':[(r['id'],r['meshes'],r['bytes'])for r in ride_reports],'coasterLength':sum(segments)}),flush=True)
