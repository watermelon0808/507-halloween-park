"""Refine the lake camera and exclude virtual softboxes from direct optical view.

Re-render every view from one saved, unchanged geometry assembly. Diffuse/glossy
illumination, true glass, fixture geometry, shadows and the moon remain intact.
"""
import bpy,json,hashlib
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/entrance-lake-v2'
source=OUT/'entrance-lake-v2.blend';report_path=OUT/'report.json'
report=json.loads(report_path.read_text(encoding='utf-8'))
assert len(report['views'])==16
assert hashlib.sha256(source.read_bytes()).hexdigest()==report['sourceSha256']
history=OUT/'reviews/iteration-06-camera-correction';history.mkdir(exist_ok=True)
(history/'report-before.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
for item in report['views']:
    archived=history/item['file']
    if not archived.exists():archived.write_bytes((OUT/item['file']).read_bytes())
bpy.ops.wm.open_mainfile(filepath=str(source))
geometry_before={o.name:(o.data.as_pointer(),tuple(v for row in o.matrix_world for v in row))for o in bpy.data.objects if o.type=='MESH'}
camera=bpy.data.objects['E2_CAM_lake-edge-close'];old=list(camera.location)
camera.location=(7,32.5,1.75);camera.rotation_euler=(Vector((19,43,.5))-camera.location).to_track_quat('-Z','Y').to_euler()
virtual_areas=[]
for obj in bpy.data.objects:
    if obj.type=='LIGHT'and obj.data.type=='AREA':
        obj.visible_camera=False;obj.visible_transmission=False;virtual_areas.append(obj.name)
passenger_heads=[]
for obj in bpy.data.objects:
    if not obj.name.startswith('E2_PASSENGER_'):continue
    parent=obj
    while parent:
        if parent.get('runtime_key')in('head','eyes'):passenger_heads.append(obj);break
        parent=parent.parent
preferences=bpy.context.preferences.addons['cycles'].preferences;preferences.compute_device_type='OPTIX';preferences.get_devices()
assert any(d.type=='OPTIX'for d in preferences.devices)
for device in preferences.devices:device.use=device.type=='OPTIX'
for item in report['views']:
    scene=bpy.data.scenes['E2_DAY'if item['time']=='day'else'E2_NIGHT'];bpy.context.window.scene=scene;scene.frame_set(1)
    scene.camera=bpy.data.objects['E2_CAM_'+item['camera']];scene.cycles.device='GPU'
    for obj in passenger_heads:obj.hide_render='ferris-fp'in item['camera']
    scene.render.filepath=str(OUT/item['file'])
    print('E2_REVIEW_RENDER_BEGIN',item['file'],flush=True);bpy.ops.render.render(write_still=True,scene=scene.name);print('E2_REVIEW_RENDER_DONE',item['file'],flush=True)
for obj in passenger_heads:obj.hide_render=False
for scene in [bpy.data.scenes['E2_DAY'],bpy.data.scenes['E2_NIGHT']]:scene.camera=bpy.data.objects['E2_CAM_entrance']
bpy.context.window.scene=bpy.data.scenes['E2_NIGHT']
geometry_after={o.name:(o.data.as_pointer(),tuple(v for row in o.matrix_world for v in row))for o in bpy.data.objects if o.type=='MESH'}
assert geometry_before==geometry_after
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(source))
report['sourceSha256']=hashlib.sha256(source.read_bytes()).hexdigest()
report['cameras']['lake-edge-close'].update({'position':list(camera.location),'rotationEulerXYZ':list(camera.rotation_euler)})
report['postRenderCameraRefinement']={'old':old,'new':list(camera.location),'reason':'Old camera intersected the tailor rear masonry pier; verified clear new position. Virtual softboxes were directly visible through cabin glass.','geometryDataAndTransformsUnchanged':True,'allSixteenPNGsRerendered':True,'virtualAreaLights':virtual_areas,'cameraAndTransmissionVisibility':False,'diffuseGlossyShadowLightingRetained':True,'script':'tools/refine-entrance-v2-lake-camera.py','sha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
for item in report['scripts']:
    if item['path']=='tools/build-entrance-v2-scene.py':item['sha256']=hashlib.sha256((ROOT/item['path']).read_bytes()).hexdigest()
report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('E2_CAMERA_REFINEMENT_READY',report['sourceSha256'],flush=True)
