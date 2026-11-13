"""Independent read-only CPU structural QA for the FINAL E2 master.

Run only after root confirms the final source has been saved. This script does
not render, modify source files, export runtime assets or claim game acceptance.
"""
import bpy
import bmesh
import sys
import argparse
import json
import hashlib
import math
from pathlib import Path
from datetime import datetime,timezone
from mathutils import Vector
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
args=sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[]
parser=argparse.ArgumentParser();parser.add_argument('--input',default='assets/production/entrance-lake-v2/entrance-lake-v2.blend');parser.add_argument('--report',default='output/entrance-v2-final-scene-qa.json');options=parser.parse_args(args)
source=(ROOT/options.input).resolve();target=(ROOT/options.report).resolve()
source_sha=hashlib.sha256(source.read_bytes()).hexdigest()
bpy.ops.wm.open_mainfile(filepath=str(source))
checks=[];details={}


def check(name,passed,evidence=None):checks.append({'name':name,'passed':bool(passed),'evidence':evidence})


def parents(obj):
    result=[]
    while obj.parent:obj=obj.parent;result.append(obj)
    return result


def bsdf(material):return next((n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)if material.use_nodes else None


def linked_image(socket):
    if not socket.is_linked:return None
    node=socket.links[0].from_node
    if node.type=='TEX_IMAGE':return node.image
    if node.type=='NORMAL_MAP'and node.inputs['Color'].is_linked:
        texture=node.inputs['Color'].links[0].from_node
        return texture.image if texture.type=='TEX_IMAGE'else None
    return None


day=bpy.data.scenes.get('E2_DAY');night=bpy.data.scenes.get('E2_NIGHT')
check('Named day and night scenes present',day is not None and night is not None)
scene=day or bpy.context.scene;bpy.context.window.scene=scene;scene.frame_set(1);bpy.context.view_layer.update()
objects=list(scene.objects);meshes=[o for o in objects if o.type=='MESH']
if day and night:
    dm={o.as_pointer()for o in day.objects if o.type=='MESH'and not o.name.startswith('Actual thin atmosphere')}
    nm={o.as_pointer()for o in night.objects if o.type=='MESH'and not o.name.startswith('Actual thin atmosphere')}
    shared=dm&nm;details['sharedDayNightGeometry']={'dayMeshes':len(dm),'nightMeshes':len(nm),'sharedObjects':len(shared),'onlyDay':[o.name for o in day.objects if o.type=='MESH'and o.as_pointer()in dm-nm],'onlyNight':[o.name for o in night.objects if o.type=='MESH'and o.as_pointer()in nm-dm]}
    check('Core ride objects shared between day/night',all(bpy.data.objects.get('ride-'+r)in list(day.objects)and bpy.data.objects.get('ride-'+r)in list(night.objects)for r in ['ferris','carousel','pirate','coaster']))

missing_uv=[];invalid_data=[];seen=set()
for obj in meshes:
    data=obj.data
    if not data.uv_layers:missing_uv.append(obj.name)
    if data.as_pointer()in seen:continue
    seen.add(data.as_pointer())
    coordinates=np.empty(len(data.vertices)*3,dtype=np.float32);data.vertices.foreach_get('co',coordinates)
    if not np.isfinite(coordinates).all():invalid_data.append(data.name+':positions')
    if data.uv_layers:
        uv=np.empty(len(data.uv_layers[0].data)*2,dtype=np.float32);data.uv_layers[0].data.foreach_get('uv',uv)
        if not np.isfinite(uv).all():invalid_data.append(data.name+':UV')
check('All final scene mesh positions and existing UVs finite',not invalid_data,invalid_data)
details['meshInventory']={'objects':len(meshes),'uniqueMeshes':len(seen),'missingUVObjects':missing_uv}
check('All authored visible meshes have UVs',not missing_uv,missing_uv)

# Inspect actual evaluated solids, not custom height labels or decorative planes.
slabs=[o for o in objects if o.type=='MESH'and o.name.startswith('Continuous shop sidewalk ')]
ramps=[o for o in objects if o.type=='MESH'and o.name.startswith('Shop sidewalk solid slope ')]
sidewalk=[];slope_checks=[];sidewalk_deps=bpy.context.evaluated_depsgraph_get()
for obj in slabs+ramps:
    evaluated=obj.evaluated_get(sidewalk_deps);data=evaluated.to_mesh()
    points=[obj.matrix_world@v.co for v in data.vertices]
    bm=bmesh.new();bm.from_mesh(data);closed=all(len(e.link_faces)==2 for e in bm.edges);volume=bm.calc_volume(signed=True);bm.free()
    lo=[min(p[i]for p in points)for i in range(3)];hi=[max(p[i]for p in points)for i in range(3)]
    record={'name':obj.name,'worldMin':lo,'worldMax':hi,'closedManifold':closed,'positiveVolume':volume>0,'finite':all(math.isfinite(v)for p in points for v in p)}
    if obj in slabs:sidewalk.append(record)
    else:
        start_top=max(p.z for p in points if abs(p.y-lo[1])<.00001)
        end_top=max(p.z for p in points if abs(p.y-hi[1])<.00001)
        expected=[4.6,5.1,.065,.17]if'arrival'in obj.name else[34,35,.17,.065]
        record.update({'startTop':start_top,'endTop':end_top,'expectedYAndTop':expected,'correctTransition':abs(lo[1]-expected[0])<.00001 and abs(hi[1]-expected[1])<.00001 and abs(start_top-expected[2])<.00001 and abs(end_top-expected[3])<.00001})
        slope_checks.append(record)
    evaluated.to_mesh_clear()
details['sidewalkSolids']=sidewalk;details['sidewalkSlopes']=slope_checks
check('64 sidewalk slabs are closed finite load-bearing solids at actual top .17 bottom -.14',len(sidewalk)==64 and all(s['closedManifold']and s['positiveVolume']and s['finite']and abs(s['worldMin'][2]+.14)<.00001 and abs(s['worldMax'][2]-.17)<.00001 for s in sidewalk))
coverage=[]
for side in [-1,1]:
    row=sorted([s for s in sidewalk if(s['worldMin'][0]+s['worldMax'][0])*side>0],key=lambda s:s['worldMin'][1])
    gaps=[b['worldMin'][1]-a['worldMax'][1]for a,b in zip(row,row[1:])]
    expected_x=sorted([side*6.25,side*8.55])
    ok=len(row)==32 and all(abs(s['worldMin'][0]-expected_x[0])<.0001 and abs(s['worldMax'][0]-expected_x[1])<.0001 for s in row)and abs(row[0]['worldMin'][1]-5.1)<.01 and abs(row[-1]['worldMax'][1]-34)<.01 and max(gaps,default=0)<=.0061
    coverage.append({'side':side,'slabs':len(row),'ySpan':[row[0]['worldMin'][1],row[-1]['worldMax'][1]]if row else None,'maxIntentionalJointMetres':max(gaps,default=None),'passed':ok})
check('Both sidewalk rows cover X6.25..8.55 / mirrored side and Y5.1..34 with 6mm joints',all(c['passed']for c in coverage),coverage)
check('Four closed finite sidewalk ramps meet actual promenade and slab elevations',len(slope_checks)==4 and all(s['closedManifold']and s['positiveVolume']and s['finite']and s['correctTransition']and abs(s['worldMin'][2]+.14)<.00001 for s in slope_checks),slope_checks)

rigs={};eye_objects=[]
for ride in ['ferris','carousel','pirate','coaster']:
    root=bpy.data.objects.get('ride-'+ride)
    seats=[bpy.data.objects.get('seat-%s-%02d'%(ride,i))for i in range(8)]
    eyes=[bpy.data.objects.get('eye-%s-%02d'%(ride,i))for i in range(8)]
    check(ride+' has root and eight linked seat/eye pairs',root is not None and all(s is not None and e is not None and root in parents(s)and e.parent==s for s,e in zip(seats,eyes)))
    if root:rigs[ride]=root
    eye_objects.extend(e for e in eyes if e is not None)
    details.setdefault('rigs',{})[ride]={'root':root.name if root else None,'position':list(root.location)if root else None,'seats':[s.name for s in seats if s is not None],'eyes':[e.name for e in eyes if e is not None]}
check('Ferris assembly moved together to review location',rigs.get('ferris')is not None and(rigs['ferris'].location-Vector((-15,88,0))).length<.0001)

panes=[o for o in objects if o.type=='MESH'and(o.name.startswith('Cabin_door_glass')or o.name.startswith('Cabin_recessed_glass_panel'))]
pane_checks=[];pane_data={}
for obj in panes:
    data=obj.data;key=data.as_pointer()
    if key not in pane_data:
        bm=bmesh.new();bm.from_mesh(data);closed=all(len(e.link_faces)==2 for e in bm.edges);volume=bm.calc_volume(signed=True);bm.free()
        a,b=data.polygons[:2];p=data.vertices[a.vertices[0]].co;q=data.vertices[b.vertices[0]].co
        pane_data[key]={'closed':closed,'positiveVolume':volume>0,'vertices':len(data.vertices),'faces':len(data.polygons),'flat':all(not f.use_smooth for f in data.polygons),'oppositeNormals':a.normal.dot(b.normal),'thicknessMetres':abs((p-q).dot(a.normal))}
    pane_checks.append({'object':obj.name,'derivedRevision':obj.get('e2_cabin_glass_revision'),'data':data.name,**pane_data[key],'noLegacyOpticalModifiers':not any(m.type in {'SOLIDIFY','BEVEL','SUBSURF','WEIGHTED_NORMAL','NORMAL_EDIT'}for m in obj.modifiers)})
details['cabinGlass']=pane_checks
check('48 actual closed flat 4mm panes replace curved glazing',len(panes)==48 and all(p['closed']and p['positiveVolume']and p['vertices']==8 and p['faces']==6 and p['flat']and p['oppositeNormals']<-.9999 and abs(p['thicknessMetres']-.004)<.00001 and p['noLegacyOpticalModifiers']for p in pane_checks))

used={m.as_pointer():m for obj in meshes for m in obj.data.materials if m}
glass=[m for m in used.values()if m.get('e2_key')=='glass']
glass_record=[]
for m in glass:
    b=bsdf(m)
    if b:glass_record.append({'name':m.name,'roughness':b.inputs['Roughness'].default_value,'transmission':b.inputs['Transmission Weight'].default_value,'IOR':b.inputs['IOR'].default_value,'normalLinked':b.inputs['Normal'].is_linked,'alpha':b.inputs['Alpha'].default_value,'baseColor':list(b.inputs['Base Color'].default_value)})
details['glassMaterials']=glass_record
check('Glazing keeps clear physical transmission and solid alpha',bool(glass_record)and all(g['roughness']<=.015 and g['transmission']>=.999 and 1.4<=g['IOR']<=1.52 and not g['normalLinked']and g['alpha']==1 and min(g['baseColor'][:3])>=.9 for g in glass_record))

albedo_keys={'stone','stone_dark','trim','wood','wood_dark','slate','paving','bark','soil'}
albedos=[];detail_maps=[]
for m in used.values():
    key=m.get('e2_key');b=bsdf(m)
    if not b:continue
    if key in albedo_keys:
        image=linked_image(b.inputs['Base Color']);expected=ROOT/'assets/production/entrance-lake-v2/textures/baked'/(key+'-basecolor.png')
        match=image is not None and Path(bpy.path.abspath(image.filepath)).resolve()==expected.resolve()
        record={'material':m.name,'key':key,'directBakedImage':match,'colorSpace':image.colorspace_settings.name if image else None,'packed':bool(image.packed_file)if image else False,'imagePath':image.filepath if image else None}
        if image and image.packed_file:record['packedBytesMatchLibrary']=hashlib.sha256(bytes(image.packed_file.data)).hexdigest()==hashlib.sha256(expected.read_bytes()).hexdigest()
        albedos.append(record)
    if key in {'cloth','iron','bronze'}:
        normal=linked_image(b.inputs['Normal']);rough=linked_image(b.inputs['Roughness'])
        detail_maps.append({'material':m.name,'key':key,'normal':normal.filepath if normal else None,'roughness':rough.filepath if rough else None,'normalNonColor':normal is not None and normal.colorspace_settings.name=='Non-Color','roughnessNonColor':rough is not None and rough.colorspace_settings.name=='Non-Color'})
details['bakedAlbedos']=albedos;details['detailMaps']=detail_maps
check('Used graded albedos are direct baked sRGB images',bool(albedos)and all(x['directBakedImage']and x['colorSpace']=='sRGB'and x.get('packedBytesMatchLibrary',True)for x in albedos))
check('Three original detail families use independent Non-Color normal/roughness maps',{'cloth','iron','bronze'}.issubset({x['key']for x in detail_maps})and all(x['normalNonColor']and x['roughnessNonColor']for x in detail_maps))
reference_images=[i.filepath for i in bpy.data.images if'proposals/'in i.filepath.replace('\\','/')or'art-review-'in i.filepath]
check('No concept review image is used as a scene image asset',not reference_images,reference_images)

# These are virtual broad fill sources, not visible fixtures or a painted moon.
# Hide only their direct camera/transmission rays; their lighting, reflections
# and shadow participation must remain physically available to scene surfaces.
virtual_areas=[]
for obj in bpy.data.objects:
    if obj.type!='LIGHT'or obj.data.type!='AREA'or not obj.name.startswith(('Overcast sky softbox','Cool readable sky fill')):continue
    virtual_areas.append({'object':obj.name,'camera':obj.visible_camera,'transmission':obj.visible_transmission,'diffuse':obj.visible_diffuse,'glossy':obj.visible_glossy,'shadow':obj.visible_shadow})
details['virtualAreaRayVisibility']=virtual_areas
check('Virtual day/night fill disks are absent from camera/transmission but retain surface lighting and reflection',len(virtual_areas)>=2 and all(not a['camera']and not a['transmission']and a['diffuse']and a['glossy']and a['shadow']for a in virtual_areas),virtual_areas)

motion_errors=[];max_tilt=0;first={};last={}
for frame in range(1,1010,42):
    scene.frame_set(frame);bpy.context.view_layer.update()
    for obj in objects:
        if not all(math.isfinite(v)for row in obj.matrix_world for v in row):motion_errors.append([frame,obj.name])
    for obj in objects:
        if obj.name.startswith('Ferris_cabin_body'):
            up=(obj.matrix_world.to_3x3()@Vector((0,0,1))).normalized();max_tilt=max(max_tilt,math.acos(max(-1,min(1,up.z))))
    if frame in [1,1009]:
        dest=first if frame==1 else last
        for eye in eye_objects:dest[eye.name]=eye.matrix_world.translation.copy()
loop_error=max(((first[k]-last[k]).length for k in first),default=0)
check('25 native timeline samples have finite matrices and level cabins',not motion_errors and max_tilt<.0001,{'invalid':motion_errors,'maxCabinTiltRadians':max_tilt})
check('32 eye sockets close the native 42s loop',len(first)==32 and loop_error<.0001,{'eyeCount':len(first),'maxLoopErrorMetres':loop_error})
scene.frame_set(1);bpy.context.view_layer.update();deps=bpy.context.evaluated_depsgraph_get()


def trace(origin,target):
    origin=Vector(origin);target=Vector(target);direction=(target-origin).normalized();cursor=origin.copy();remaining=(target-origin).length+.03;hits=[]
    for step in range(32):
        hit,p,n,index,obj,matrix=scene.ray_cast(deps,cursor,direction,distance=remaining)
        if not hit:break
        mats=[m for m in obj.data.materials if m]if obj.type=='MESH'else[]
        transparent=bool(mats)and all(m.get('e2_key')=='glass'for m in mats)
        hits.append({'object':obj.name,'glass':transparent,'passenger':obj.name.startswith('E2_PASSENGER_'),'distance':(p-origin).length})
        if not transparent:break
        travel=(p-cursor).length;remaining-=travel+.015;cursor=p+direction*.015
        if remaining<=0:break
    return hits


eye=bpy.data.objects.get('eye-ferris-00');seat=bpy.data.objects.get('seat-ferris-00');actor=bpy.data.objects.get('E2_Ferris_actual_seated_test_passenger')
fp=bpy.data.objects.get('E2_CAM_ferris-fp-seat00');tp=bpy.data.objects.get('E2_CAM_ferris-tp-seat00')
check('Actual seated passenger inherits seat facing once',actor is not None and actor.parent==seat and abs(actor.rotation_euler.z)<.00001)
head_meshes=[]
for obj in objects:
    if obj.type!='MESH'or not obj.name.startswith('E2_PASSENGER_'):continue
    if any(p.get('runtime_key')in {'head','eyes'}for p in [obj]+parents(obj)):head_meshes.append(obj)
head_points=[obj.matrix_world@Vector(v)for obj in head_meshes for v in obj.bound_box]
head_center=sum(head_points,Vector())/len(head_points)if head_points else None
if fp and eye:
    actual=(fp.matrix_world.to_quaternion()@Vector((0,0,-1))).normalized();wanted=(eye.matrix_world.to_3x3()@Vector((0,1,0))).normalized()
    check('FP camera follows authored eye without DOF or eye clipping',not fp.data.dof.use_dof and(fp.matrix_world.translation-eye.matrix_world.translation).length<.16 and actual.dot(wanted)>.999 and fp.data.clip_start<=.05,{'position':list(fp.location),'eye':list(eye.matrix_world.translation),'dof':fp.data.dof.use_dof,'forwardDot':actual.dot(wanted)})
else:check('FP camera and eye exist',False)
if tp and head_center and seat:
    torso=seat.matrix_world.translation+Vector((0,0,.30));paths={'head':trace(tp.location,head_center),'torso':trace(tp.location,torso)}
    solids={key:next((h for h in values if not h['glass']),None)for key,values in paths.items()}
    check('TP sees real head/chest through glass without hiding opaque structures',all(h is not None and h['passenger']for h in solids.values()),paths)
    details['thirdPersonCamera']={'position':list(tp.location),'lens':tp.data.lens,'rays':paths}
else:check('TP camera and passenger targets exist',False)

lake_cam=bpy.data.objects.get('E2_CAM_lake-edge-close')
if lake_cam:
    origin=lake_cam.matrix_world.translation;contained=[]
    for obj in objects:
        if obj.type!='MESH'or not obj.name.startswith('E2_shop_TAILOR'):continue
        corners=[obj.matrix_world@Vector(c)for c in obj.bound_box]
        lo=[min(p[i]for p in corners)for i in range(3)];hi=[max(p[i]for p in corners)for i in range(3)]
        if all(lo[i]-.00001<=origin[i]<=hi[i]+.00001 for i in range(3)):contained.append(obj.name)
    forward=(lake_cam.matrix_world.to_quaternion()@Vector((0,0,-1))).normalized();right=(lake_cam.matrix_world.to_quaternion()@Vector((1,0,0))).normalized();up=(lake_cam.matrix_world.to_quaternion()@Vector((0,1,0))).normalized()
    paths=[trace(origin,origin+(forward+right*x+up*y).normalized()*3)for x,y in [(0,0),(-.35,0),(.35,0),(0,-.2),(0,.2),(-.35,-.2),(.35,.2)]]
    near=[h for hits in paths for h in hits if not h['glass']and h['distance']<.5]
    details['lakeEdgeCamera']={'position':list(origin),'tailorPartBoundsContainingCamera':contained,'nearViewRays':paths}
    check('Repositioned lake-edge camera is outside shop solids and has no near opaque blockage',not contained and not near,details['lakeEdgeCamera'])
else:check('Lake-edge camera exists',False)

after=hashlib.sha256(source.read_bytes()).hexdigest();check('Final master bytes stable throughout read-only QA',after==source_sha)
report={'auditedAt':datetime.now(timezone.utc).isoformat(),'source':source.relative_to(ROOT).as_posix(),'sourceSha256Before':source_sha,'sourceSha256After':after,'sourceWritten':False,'renderPerformed':False,'passed':all(c['passed']for c in checks),'checks':checks,'details':details,'scope':'Saved Blender master structure, shared day/night assets, material graph inputs, physical cabin glazing, authored anchors and sampled native motion.','limits':['No GPU rendering or scene/source save was performed. Frame changes exist only in this inspection process.','Root reviews actual final PNG views separately. This script does not certify image quality, metadata, the absence of render artifacts or user visual approval.','Native timeline and camera/anchor checks are not runtime browser, multiplayer, collision, boarding or 20-device performance acceptance.','Transmissive glass is passed only for geometric sightline checks; opaque ride structures are never hidden.']}
target.parent.mkdir(parents=True,exist_ok=True);target.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('E2_FINAL_SCENE_QA',json.dumps({'passed':report['passed'],'checks':len(checks),'failures':[c['name']for c in checks if not c['passed']],'sourceSha256':source_sha}),flush=True)
