"""Blender-derived distant landmark. Near source and materials stay untouched."""
from pathlib import Path
import bpy,sys,json,hashlib
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/sky-landmark-lod-g';OUT.mkdir(exist_ok=True)
if (OUT/'editable.blend').exists():raise RuntimeError('Preserve existing derivative source.')
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
src=ROOT/'assets/world-v1/landmark-sky.glb';bpy.ops.import_scene.gltf(filepath=str(src));objects=[o for o in bpy.context.scene.objects if o.type=='MESH'];before=0;after=0
for o in objects:
 before+=len(o.data.polygons)
 if len(o.data.polygons)>120:
  bpy.context.view_layer.objects.active=o;m=o.modifiers.new('Distant skyline only; full near mesh retained separately','DECIMATE');m.ratio=.15;m.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=m.name)
 after+=len(o.data.polygons);o['runtime_camera_occluder']=False
for image in bpy.data.images:
 if image.source=='FILE':image.pack()
source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source))
for image in list(bpy.data.images):
 if max(image.size[:])>128:
  scale=128/max(image.size[:]);image.scale(max(1,round(image.size[0]*scale)),max(1,round(image.size[1]*scale)));image.filepath_raw=str(OUT/(bpy.path.clean_name(image.name)+'.png'));image.file_format='PNG';image.save();derivative=bpy.data.images.load(image.filepath_raw,check_existing=False);derivative.colorspace_settings.name=image.colorspace_settings.name;derivative.pack()
  for mat in bpy.data.materials:
   if mat.use_nodes:
    for node in mat.node_tree.nodes:
     if node.type=='TEX_IMAGE' and node.image==image:node.image=derivative
runtime=OUT/'sky-landmark-lod-g.glb';bpy.ops.export_scene.gltf(filepath=str(runtime),export_format='GLB',export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_animations=False)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
layout={'id':'sky-landmark-lod-g','source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':sha(runtime),'derivedFrom':src.relative_to(ROOT).as_posix(),'derivedFromSha256':sha(src),'sourceFaces':before,'distantFaces':after,'fullDetailAssetId':'landmark-sky','switchDistance':430,'preloadDistance':1100,'userApproved':False,'note':'Far-only skyline derivative; full original geometry and texture resolution are used nearby.'};(OUT/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('SKY_LOD_EXPORTED',runtime.stat().st_size,before,after,flush=True)
