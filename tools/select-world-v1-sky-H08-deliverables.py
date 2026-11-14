"""Explicit current H08 source/runtime selection; never scans older revisions."""
from pathlib import Path
import json,hashlib

ROOT=Path(__file__).resolve().parents[1]
base=ROOT/'assets/production/world-v1/sky-world-H-08'
read=lambda p:json.loads(Path(p).read_text(encoding='utf8'))
layout=read(base/'layout.json');compression=read(ROOT/'output/world-v1-sky-stream-h-01-compression.json');renders=read(base/'render-index.json')
paths=[ROOT/layout['source']]
paths += [base/name for name in ['layout.json','integration-contract.json','legacy-visual-replacements.json','floor-support.json','exact-solid-meshes.json','cpu-export-verification.json','visual-review.json','render-index.json']]
paths += [ROOT/a['runtime']for a in layout['assets']]
for directory in ['textures','near-1k-textures','far-textures']:paths += sorted((base/directory).glob('*.png'))
for a in compression['assets']:
 p=ROOT/a['url'].lstrip('/');paths += [p,p.with_suffix('.glb.gz')]
paths += [ROOT/x['url'].lstrip('/')for x in compression['externalTextures']]
paths += [ROOT/r['path']for r in renders['records']]
paths += [ROOT/p for p in [
 'src/world-v1/sky-world-collision-h.js','src/world-v1/sky-shape-h-data.js',
 'tests/world-v1-sky-world-collision-h.test.mjs','tests/world-v1-park-architecture.test.mjs',
 'tools/world-v1-build-sky-world-H.py','tools/world-v1-build-sky-world-H08.py',
 'tools/fix-world-v1-sky-H08-ramp.py','tools/derive-world-v1-sky-H08-runtime.py',
 'tools/generate-world-v1-sky-H08-data.py','tools/verify-world-v1-sky-world-H08.mjs',
 'tools/render-world-v1-sky-world-H.py','tools/verify-world-v1-sky-H08-lossless.mjs',
 'tools/register-world-v1-sky-H08.py','tools/select-world-v1-sky-H08-deliverables.py',
 'tools/verify-world-v1-park-architecture.mjs',
 'output/world-v1-sky-stream-h-01-compression.json',
 'output/sky-H-01/H08-legacy-physics-migration.json',
 'output/sky-H-01/H08-texture-metadata-audit.json','output/sky-H-01/H08-text-hygiene.json',
 'output/sky-H-01/H08-lossless-runtime-verification.json','output/sky-H-01/H08-park-architecture-tests.txt']]
records=[{'path':p.relative_to(ROOT).as_posix(),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}for p in sorted(set(paths))]
result={'id':'sky-world-H-08','status':'Source-reviewed engineering candidate; final art not accepted. Runtime registry prepared; native integration review belongs to root.','source':layout['source'],'sourceSha256':layout['sourceSha256'],'sourceVisualReviewed':True,'sourceVisualAccepted':False,'userApproved':False,'published':False,'files':records,'totalBytes':sum(r['bytes']for r in records),'selectedSourceRenderCount':len(renders['records']),'excluded':['All failed H01–07 source/model/image candidates','H08/editable.blend first CPU ramp draft','H08 original full-texture staging GLBs; packed source plus current1k near/256 far derivatives selected','Temporary compression-input/world copies and superseded duplicate-texture patch','assets/world-v1/world.json and parent-owned scene/physics core snapshots; root stages its own current checkpoint','Unrelated characters/buildings, dependencies and credentials'],'notes':['Current runtime source images are shared by exact encoded SHA; geometry compression is lossless with NONE filter and no quantization.','The reusable H primitive authoring script is included as H08 builder code dependency; its older source outputs are not selected.','No art acceptance: regular cone-like rock silhouette, stretched mapping, sparse city/street detail and dark preview night lighting remain documented in visual-review.json.']}
out=ROOT/'output/sky-H-01/H08-selected-current-deliverables.json';out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps({'files':len(records),'bytes':result['totalBytes'],'sourceSha256':layout['sourceSha256'],'renders':len(renders['records']),'sourceVisualAccepted':False}))
