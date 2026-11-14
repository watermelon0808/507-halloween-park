"""Blender-derived distant landmark. Near source and materials stay untouched."""
from pathlib import Path
import bpy,sys,json,hashlib
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/sky-landmark-lod-g-02';OUT.mkdir(exist_ok=True)
if (OUT/'editable.blend').exists():raise RuntimeError('Preserve existing derivative source.')
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
from mathutils import Matrix
src=ROOT/'assets/world-v1/landmark-sky.glb';parts=[]
for asset,path in[('landmark-sky',src),('sky',ROOT/'assets/world-v1/regions/sky.glb')]:
 old=set(bpy.context.scene.objects);bpy.ops.import_scene.gltf(filepath=str(path));new=set(bpy.context.scene.objects)-old;root=bpy.data.objects.new('DISTANT_SKY_'+asset.replace('-','_').upper(),None);bpy.context.scene.collection.objects.link(root)
 for o in new:
  if o.parent not in new:world=o.matrix_world.copy();o.parent=root;o.matrix_world=world
 parts.append({'node':root.name,'nearAssetId':asset,'source':path.relative_to(ROOT).as_posix(),'sourceSha256':hashlib.sha256(path.read_bytes()).hexdigest()})
objects=[o for o in bpy.context.scene.objects if o.type=='MESH'];before=0;after=0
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
layout={'id':'sky-landmark-lod-g-02','parts':parts,'animations':[{'node':p['node']}for p in parts],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':sha(runtime),'derivedFrom':src.relative_to(ROOT).as_posix(),'derivedFromSha256':sha(src),'sourceFaces':before,'distantFaces':after,'fullDetailAssetId':'landmark-sky','switchDistance':430,'preloadDistance':1100,'userApproved':False,'note':'Far-only skyline derivative; full original geometry and texture resolution are used nearby.'};(OUT/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print('SKY_LOD_EXPORTED',runtime.stat().st_size,before,after,flush=True)
