"""Surgical source correction after actual bird-eye occlusion review.
Only two actors' native eye vertices change; preserve the retained source and
all other geometry, costumes, bone weights, clips, sockets and materials.
"""
from pathlib import Path
import bpy,hashlib,json,shutil,importlib.util
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/parade-cast-f/academy-cast';layout=json.loads((BASE/'layout.json').read_text(encoding='utf-8'));sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest();source=ROOT/layout['source'];assert sha(source)==layout['sourceSha256'];assert layout['sourceSha256']=='5cc75b8d5cf9716d7d524cda213a3452ad731263c1e0d170dc6c92ef6525dbe3','This one-time repair only applies to the specifically reviewed old source; do not move eyes again on a repaired or rebuilt source';history=BASE/'history';history.mkdir(exist_ok=True);shutil.copy2(source,history/('editable-'+layout['sourceSha256'][:12]+'.blend'));previous_source=layout['sourceSha256'];previous_runtime=layout['runtimeSha256'];bpy.ops.wm.open_mainfile(filepath=str(source))
changes=[]
for id,prefix,delta in[('fawkes','fawkes__large yellow avian eye ',.05*1.4),('buckbeak','buckbeak__amber hippogriff eye ',.030*1.85)]:
 objects=[o for o in bpy.data.objects if o.type=='MESH'and o.name.startswith(prefix)];assert len(objects)==4,(id,len(objects))
 for obj in objects:
  for v in obj.data.vertices:v.co.y+=delta
 changes.append({'id':id,'objects':len(objects),'nativeForwardCorrectionMetres':delta})
bpy.context.scene.frame_set(0);bpy.ops.wm.save_as_mainfile(filepath=str(source));layout['sourceSha256']=sha(source)
spec=importlib.util.spec_from_file_location('academy_export_helpers',ROOT/'tools/world-v1-build-parade-cast-f.py');F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F);F.merge_runtime([bpy.data.objects[r['characterRoot']]for r in layout['characters']]);target=ROOT/layout['runtime'];bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False);layout['runtimeSha256']=sha(target);layout['sourceCorrections']={'previousSourceSha256':previous_source,'previousRuntimeSha256':previous_runtime,'changes':changes,'scope':'Only explicitly named eye meshes moved to the visible surface of the actual head ellipsoid.'}
for path in[BASE/'layout.json',BASE/'staging/layout.json']:path.write_text(json.dumps(layout,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('ACADEMY_BIRD_EYES_CORRECTED',json.dumps({'source':layout['sourceSha256'],'runtime':layout['runtimeSha256'],'changes':changes}),flush=True)
