"""Export the same compressed source using the original G runtime filters."""
from pathlib import Path
import copy,importlib.util,json,sys
import bpy
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/interior-fixes-k/anime-house3-01'
read=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
argv=sys.argv;sys.argv=[argv[0]];spec=importlib.util.spec_from_file_location('k_export_helpers',ROOT/'tools/world-v1-build-spacious-bookshop-h2.py');M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M);sys.argv=argv
l=read(OUT/'layout.json');assert M.sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']))
prefix='G_ROOM_anime-street-house-3_';objects=[o for o in bpy.data.objects if o.type=='MESH'and str(o.get('roomRoot','')).startswith(prefix)and not o.get('gRuntimeExclude')];roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY'and o.name.startswith(prefix)};col=bpy.data.collections['K_ANIME_HOUSE3_LANTERN_CLEARANCE_EDITABLE']
M.runtime_textures([o for o in objects if not o.get('gRuntimeOnly')],OUT/'runtime-textures');target=OUT/'interior-anime-house3-k-runtime.glb';assert not target.exists(),'Keep all prior exports';M.export_batch(objects,roots,col,target,lambda o:o['roomRoot'])
raw=target.read_bytes();g=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')]);old=copy.deepcopy(l)
l.update(runtime=target.relative_to(ROOT).as_posix(),runtimeSha256=M.sha(target),runtimeObjects=len(objects),triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']),meshes=len(g['meshes']))
l['exportCorrection']={'firstExportRetained':old['runtime'],'originalRuntimeFiltersRestored':True,'editableHighResolutionGlyphMeshesRetainedInSource':True,'runtimeExcludesHighResolutionGlyphs':True,'exactGlyphAtlasImagesNotReencoded':True,'sourceUnchanged':M.sha(ROOT/l['source'])==l['sourceSha256']}
write(OUT/'layout-first-export.json',old);write(OUT/'layout.json',l);p=read(OUT/'migration-patch.json');p['newAsset']=l;write(OUT/'migration-patch.json',p)
print(json.dumps({'runtime':l['runtime'],'triangles':l['triangles'],'sourceUnchanged':True,'excludedSourceOnlyGlyphMeshes':old['sourceObjects']-len(objects)}))
