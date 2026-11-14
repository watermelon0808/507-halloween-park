"""List current authored deliverables for an exact parent-agent Git checkpoint."""
from pathlib import Path
import json,hashlib
ROOT=Path(__file__).resolve().parents[1]
folders=['assets/production/world-v1/academy-adventure-f','assets/production/world-v1/interiors-f','assets/production/world-v1/parade-cast-f/academy-cast','assets/production/world-v1/parade-cast-f/coco-coraline','assets/production/world-v1/quidditch-f']
files=set();packages=[]
for folder in folders:
 p=ROOT/folder;layout=json.loads((p/'layout.json').read_text(encoding='utf-8'));packages.append({'id':layout['id'],'source':layout['source'],'sourceSha256':layout['sourceSha256'],'runtime':layout['runtime'],'runtimeSha256':layout['runtimeSha256']})
 for path in p.rglob('*'):
  if path.is_file()and not any(k in path.relative_to(p).parts for k in['history','references','__pycache__'])and not path.name.endswith(('.blend1','.blend2','.tmp','.log')):files.add(path)
# Thirteen HP images intentionally retain their real pre-eye-correction source
# hash. This one selected archived source is necessary evidence, not a backup
# dump; all other old sources and all obsolete renders remain excluded.
evidence=ROOT/'assets/production/world-v1/parade-cast-f/academy-cast/source-retention-verification.json';record=json.loads(evidence.read_text(encoding='utf-8'));retained=ROOT/'assets/production/world-v1/parade-cast-f/academy-cast/history'/('editable-'+record['previousSourceSha256'][:12]+'.blend')
tools=['world-v1-build-academy-adventure.py','verify-world-v1-academy-adventure-art.mjs','plan-world-v1-interiors-f.mjs','world-v1-build-interiors-f.py','verify-world-v1-interiors-f.mjs','verify-world-v1-academy-interiors-hygiene.py','world-v1-build-academy-cast-f.py','world-v1-academy-cast-references.py','world-v1-repair-academy-cast-eyes.py','verify-world-v1-academy-source-retention.py','verify-world-v1-academy-cast-visible-eyes.mjs','world-v1-build-coco-coraline-f.py','world-v1-coco-coraline-references.py','compose-world-v1-academy-cast-review.py','verify-world-v1-academy-cast-hygiene.py','world-v1-build-quidditch-f.py','plan-world-v1-quidditch-f.mjs','verify-world-v1-quidditch-f-art.mjs','verify-world-v1-quidditch-f-match.mjs','verify-world-v1-quidditch-f-hygiene.py','list-world-v1-academy-f-deliverables.py']
src=['academy-adventure.js','academy-adventure-view.js','indoor-games.js','indoor-games-view.js','quidditch-f.js','quidditch-view-f.js']
tests=['world-v1-academy-adventure.test.mjs','world-v1-academy-art.test.mjs','world-v1-adventure-server.test.mjs','world-v1-physics-wire.test.mjs','world-v1-indoor-games.test.mjs','world-v1-indoor-art.test.mjs','world-v1-academy-casts.test.mjs','world-v1-quidditch-f.test.mjs','world-v1-quidditch-server.test.mjs']
for sub,names in [('tools',tools),('src/world-v1',src),('tests',tests),('docs',['学院与室内F接线验收.md','学院与亡灵嘉宾模型F验收.md','镜湖魁地奇F接线与验收.md']),('output',['world-v1-academy-interiors-hygiene.json','world-v1-academy-cast-hygiene.json','world-v1-quidditch-f-hygiene.json'])]:
 for name in names:
  p=ROOT/sub/name
  if p.exists():files.add(p)
def info(p):return{'path':p.relative_to(ROOT).as_posix(),'bytes':p.stat().st_size}
report={'scope':'Current own production sources, current textures/runtime exports, current source review pictures and selected verification. Parent owns integrated core/registry/world assets and project history; these are listed separately to avoid overwriting collaborative work.','packages':packages,'files':[info(p)for p in sorted(files)],'selectedRetainedEvidence':[info(retained)],'parentOwnedEditedCore':['world-v1-server.mjs','tests/world-v1-server.test.mjs'],'excluded':'All other history, obsolete source revisions, .blend1/.blend2, .git reference downloads/logs, caches and unrelated sibling assets. One source archive above is necessary for truthful retained-image verification.'}
out=ROOT/'output/academy-f-current-deliverables.json';out.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'files':len(files),'bytes':sum(p.stat().st_size for p in files),'selectedEvidenceBytes':retained.stat().st_size,'list':out.relative_to(ROOT).as_posix()}))
