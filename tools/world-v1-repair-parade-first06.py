"""Preserve the reviewed source, replace two stale packed bitmaps in a new revision."""
from pathlib import Path
import bpy,hashlib,importlib.util,json,shutil,sys
ROOT=Path(__file__).resolve().parents[1];OLD=ROOT/'assets/production/world-v1/parade-cast-f/first-05';NEW=OLD.parent/'first-06'
if (NEW/'editable.blend').exists():raise RuntimeError('Preserve existing source revision')
NEW.mkdir(exist_ok=True);shutil.copytree(OLD/'textures',NEW/'textures',dirs_exist_ok=True);(NEW/'staging').mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(OLD/'editable.blend'))
for name in ['totoro_fur_basecolor','calcifer_orange_basecolor']:
 im=bpy.data.images[name]
 if im.packed_file:im.unpack(method='REMOVE')
 im.filepath=str(NEW/'textures'/(name+'.png'));im.reload();assert tuple(im.size)==(1024,1024);im.pack()
for im in bpy.data.images:
 if im.source=='FILE':im.filepath=str(NEW/'textures'/Path(im.filepath).name)
bpy.ops.wm.save_as_mainfile(filepath=str(NEW/'editable.blend'))
spec=importlib.util.spec_from_file_location('_parade_authoring',ROOT/'tools/world-v1-build-parade-cast-f.py');A=importlib.util.module_from_spec(spec);spec.loader.exec_module(A)
meta=json.loads((OLD/'layout.json').read_text(encoding='utf-8'));meta['id']='parade-cast-first-06';meta['source']=(NEW/'editable.blend').relative_to(ROOT).as_posix();meta['runtime']=(NEW/'staging/characters.glb').relative_to(ROOT).as_posix();meta['sourceSha256']=A.sha(ROOT/meta['source']);A.merge_runtime([bpy.data.objects[r['characterRoot']]for r in meta['characters']]);bpy.ops.export_scene.gltf(filepath=str(ROOT/meta['runtime']),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False);meta['runtimeSha256']=A.sha(ROOT/meta['runtime']);meta['reviewStatus']='Packed painted bitmaps reloaded to 1024px; source visual review pending'
for r in meta['characters']:r['visualReviewed']=False;r.pop('sourceVisualReview',None)
A.write(NEW/'layout.json',meta);A.write(NEW/'staging/layout.json',meta);print('REPAIRED',meta['sourceSha256'],meta['runtimeSha256'],flush=True)
