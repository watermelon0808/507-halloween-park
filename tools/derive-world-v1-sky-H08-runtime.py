from pathlib import Path
import bpy,ast,json,hashlib,sys,math,re
import numpy as np
from mathutils import Vector
ROOT=Path.cwd();OUT=ROOT/'assets/production/world-v1/sky-world-H-08';l=json.loads((OUT/'layout.json').read_text(encoding='utf8'));sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest();assert sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));target=OUT/'near-1k-textures';target.mkdir(exist_ok=True);replacements={}
images={n.image for o in bpy.context.scene.objects if o.type=='MESH'for m in o.data.materials if m and m.use_nodes for n in m.node_tree.nodes if n.type=='TEX_IMAGE'and n.image}
for im in images:
 if max(im.size[:])<=1024:continue
 _=im.pixels[0];w,h=im.size[:];arr=np.empty(w*h*4,np.float32);im.pixels.foreach_get(arr);copy=bpy.data.images.new('H_runtime_1k_'+im.name,width=w,height=h,alpha=True);copy.colorspace_settings.name=im.colorspace_settings.name;copy.pixels.foreach_set(arr);scale=1024/max(w,h);copy.scale(round(w*scale),round(h*scale));p=target/(bpy.path.clean_name(im.name)+'.png');copy.filepath_raw=str(p);copy.file_format='PNG';copy.save();new=bpy.data.images.load(str(p),check_existing=False);new.colorspace_settings.name=im.colorspace_settings.name;new.pack();replacements[im]=new
for m in bpy.data.materials:
 if m.use_nodes:
  for n in m.node_tree.nodes:
   if n.type=='TEX_IMAGE'and n.image in replacements:n.image=replacements[n.image]
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
tree=ast.parse((ROOT/'tools/world-v1-build-sky-world-H.py').read_text(encoding='utf8'));namespace=dict(globals());exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in['merge','select_root','export']],type_ignores=[]),'H export helper','exec'),namespace)
for asset in l['assets']:
 if asset['id']not in['sky-island-H-08','sky-landmark-H-08','sky-island-night-H-08']:continue
 root=bpy.data.objects[asset['rootNode']];namespace['merge'](root,0 if asset['id']=='sky-island-night-H-08'else 80);record=namespace['export'](root,OUT/'staging'/(asset['id']+'-1k.glb'));asset.setdefault('originalFullTextureRuntime',asset['runtime']);asset.update(record)
distant=bpy.data.objects.new('H_SKY_DISTRICT_DISTANT',None);bpy.context.scene.collection.objects.link(distant)
for name in['H_ISLAND_SHARED','H_AIRCASTLE_SHARED']:bpy.data.objects[name].parent=distant
old=set(bpy.context.scene.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'assets/world-v1/regions/sky.glb'));loaded=set(bpy.context.scene.objects)-old
for o in loaded:
 if o.parent not in loaded:world=o.matrix_world.copy();o.parent=distant;o.matrix_world=world
for o in list(distant.children_recursive):
 if o.type=='MESH'and len(o.data.polygons)>120:
  bpy.context.view_layer.objects.active=o;m=o.modifiers.new('Far-only silhouette decimation','DECIMATE');m.ratio=.18;m.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=m.name)
namespace['merge'](distant,0);fartex=OUT/'far-textures';fartex.mkdir(exist_ok=True);images={n.image for o in distant.children_recursive if o.type=='MESH'for m in o.data.materials if m and m.use_nodes for n in m.node_tree.nodes if n.type=='TEX_IMAGE'and n.image};far_replacements={}
for im in images:
 if max(im.size[:])<=256:continue
 _=im.pixels[0];w,h=im.size[:];arr=np.empty(w*h*4,np.float32);im.pixels.foreach_get(arr);copy=bpy.data.images.new('H_far_private_'+im.name,width=w,height=h,alpha=True);copy.colorspace_settings.name=im.colorspace_settings.name;copy.pixels.foreach_set(arr);scale=256/max(w,h);copy.scale(round(w*scale),round(h*scale));p=fartex/(bpy.path.clean_name(im.name)+'.png');copy.filepath_raw=str(p);copy.file_format='PNG';copy.save();new=bpy.data.images.load(str(p),check_existing=False);new.colorspace_settings.name=im.colorspace_settings.name;new.pack();far_replacements[im]=new
for m in {m for o in distant.children_recursive if o.type=='MESH'for m in o.data.materials if m and m.use_nodes}:
 for n in m.node_tree.nodes:
  if n.type=='TEX_IMAGE'and n.image in far_replacements:n.image=far_replacements[n.image]
asset=next((a for a in l['assets']if a['id']=='sky-district-lod-H-08'),None)
if asset is None:asset={'id':'sky-district-lod-H-08','rootNode':'H_SKY_DISTRICT_DISTANT'};l['assets'].append(asset)
asset.update(namespace['export'](distant,OUT/'staging/sky-district-lod-H-08-phase-safe.glb'))
l['nightNodes']=['WILD_SKY_NIGHT_ROOT'];l['phaseBoundaryPolicy']='Batching preserves night visibility ancestors; distant assembly preserves the old terminal night root too.'
l['lod']={'switchDistance':430,'preloadDistance':1100,'farAsset':'sky-district-lod-H-08','hideNearAssets':['sky-island-H-08','sky-landmark-H-08','sky']}
l['nearTexturePolicy']='Editable source retains full photographic maps. Private runtime derivatives cap only >1k maps at1k; far remains256px. No geometry/UV/top coordinates changed.';write(OUT/'layout.json',l);assert sha(ROOT/l['source'])==l['sourceSha256'];print('H_NEAR_1K',[(r['id'],r['bytes'])for r in l['assets']])
