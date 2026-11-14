"""Explicit unique-source H WIP backup inventory. Does not stage or activate assets."""
from pathlib import Path
import hashlib,json
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-h'
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
audit=read(BASE/'forest-h-source-audit.json');deps=read(BASE/'forest-h-source-dependencies.json');ready=read(BASE/'forest-index.json');helper=read(BASE/'forest-helper-delivery.json')
assert deps['allSourcesSelfContained']
ready_ids={id for b in ready['batches']for id in b['characterIds']};files={}
def add(path,role):
 p=Path(path);p=p if p.is_absolute()else ROOT/p
 assert p.is_file(),p
 key=p.relative_to(ROOT).as_posix()
 if key not in files:files[key]={'path':key,'sha256':sha(p),'bytes':p.stat().st_size,'roles':[]}
 if role not in files[key]['roles']:files[key]['roles'].append(role)

selected=[]
for source in audit['latestSources']:
 folder=BASE/source['batch'];layout=read(folder/'layout.json');verification=read(folder/'geometry-verification.json')
 assert source['sourceSha256']==sha(ROOT/source['source'])and source['runtimeSha256']==sha(ROOT/source['runtime'])
 assert verification['passed']and verification['runtimeSha256']==source['runtimeSha256']
 add(source['source'],'one selected editable source per current batch');add(source['runtime'],'one selected raw runtime export per current batch')
 for p in folder.glob('*.json'):add(p,'selected batch metadata or actual CPU evidence')
 views=next((r['views']for r in audit['actuallyExaminedSourceRevisions']if r['batch']==source['batch']),[])
 for v in views:add(v['path'],'exact current source image actually opened by agent')
 ids=source['characterIds'];first=layout['characters'][0];row={**source,'selectedForBackupOnly':True,'actualCurrentViews':[v['view']for v in views],'currentViewCompleteness':'reviewed-five-or-more'if len(views)>=5 else'partial-actual-source-views'if views else'not-yet-viewed','integrationEligible':all(id in ready_ids for id in ids),'publicActivationAuthorizedByThisList':False,'status':'agent-reviewed-under-review-integration-candidate'if all(id in ready_ids for id in ids)else'WIP-not-ready-not-public','userApproved':False,'originalFidelityAccepted':False,'nativeContracts':[{'id':r['id'],'root':r['characterRoot'],'headSocket':r.get('headSocket'),'mouthSocket':r.get('mouthSocket'),'handSocket':r.get('handSocket'),'clips':r['clips'],'props':r.get('props',{}),'creature':r.get('creature')}for r in layout['characters']],'imagesPackedInEditableSource':True,'meshStatistics':verification.get('characters',verification.get('records',[]))}
 selected.append(row)

# Historical views remain small provenance evidence. No historical .blend,
# .glb, compressed runtime or auto-generated texture folder is included.
for r in audit['actuallyExaminedSourceRevisions']:
 for v in r['views']:add(v['path'],'historical exact-source image actually opened; superseded binary excluded')
 add(BASE/r['batch']/'render-index.json','exact source hash and camera/clip evidence for viewed image')
for path in[BASE/'forest-hagrid-06/knee-motion-verification.json',BASE/'forest-hagrid-06/wardrobe-motion-verification.json',BASE/'forest-hagrid-05/wardrobe-motion-verification.json']:
 if path.exists():add(path,'bounded real-GLB baseline failure/correction evidence; not selected model')
refs=read(BASE/'forest-references/references.json')
for row in refs['references']:assert sha(ROOT/row['file'])==row['sha256'];add(row['file'],'actually viewed official source reference, separate from authored model')
for p in(BASE/'forest-helper-references').glob('*'):
 if p.is_file():add(p,'helper actual inspected reference archive; rights remain with original owners')
for name in['forest-index.json','forest-h-ready.json','forest-h-worklist.json','forest-h-source-audit.json','forest-h-protected-source-integrity.json','forest-h-source-dependencies.json','forest-helper-delivery.json','forest-h-first-pair-hygiene.json','forest-h-wip-hygiene.json','forest-h-text-hygiene.json','forest-h-reader-prose.txt','forest-references/references.json','forest-helper-diagnostics/h-four-cpu-summary.json','forest-helper-diagnostics/oshira-source-hierarchy.json','forest-helper-diagnostics/oshira-f-glb-motion.json']:
 add(BASE/name,'explicit status, provenance, hygiene or dependency evidence')
tools=['world-v1-build-cast-detail-h-'+k+'.py'for k in['noface','nyanko','hagrid','chihiro','jiji','calcifer','totoro','howl','kodama','helper-four','helper-inspect']]+['world-v1-audit-cast-detail-h-forest.py','world-v1-freeze-cast-detail-h-forest.py','world-v1-derive-h-hero-runtime.py','world-v1-h-forest-source-dependencies.py','world-v1-package-h-forest-wip.py','world-v1-h-forest-wip-hygiene.py','world-v1-render-cast-detail-h-forest.py','verify-world-v1-cast-detail-h-forest.mjs','verify-world-v1-cast-detail-h-helper.mjs','verify-world-v1-hagrid-h-wardrobe.mjs','verify-world-v1-hagrid-h-knee.mjs','verify-world-v1-hagrid-h-contact.mjs']
for name in tools:add(ROOT/'tools'/name,'H source recipe, derivative or actual verification tool')
current_source_paths={r['source']for r in selected};current_runtime_paths={r['runtime']for r in selected}
binary_files=[f for f in files.values()if Path(f['path']).suffix.lower()in['.blend','.glb']]
assert {f['path']for f in binary_files}==current_source_paths|current_runtime_paths
binary_total=sum(f['bytes']for f in binary_files);total=sum(f['bytes']for f in files.values())
out={'schemaVersion':1,'scope':'FOREST H unique-source WIP backup only. This manifest neither activates models nor claims original-character acceptance. Keep public candidate registration separate.','ownedCharacters':46,'actualHSourceCharacters':audit['actualHSourceCoverage'],'uniqueSelectedSourceFiles':len(current_source_paths),'uniqueSelectedRuntimeFiles':len(current_runtime_paths),'sourceReviewedIntegrationCandidates':sorted(ready_ids),'pendingNotReadyNotPublicCount':audit['actualHSourceCoverage']-len(ready_ids),'notYetHModeledIds':audit['notYetHModeledIds'],'originalFidelityAcceptedCount':0,'userApprovedCount':0,'allEditableImagePixelsPacked':True,'sources':selected,'rights':{'models':'New project-authored fan meshes, UVs, texture pixels, rigs and animations. Character identities and original designs remain with their respective owners; no official-model license is claimed.','references':'Official Ghibli film stills, Natsume anime character art, Harry Potter official portraits and secondary licensed-product photography used for visual study. A public reference page or licensed product is not a general license to redistribute its imagery or commercially use character IP. Reference pixels are not projected into runtime textures.','originalAttributionPreserved':True,'referenceRegistry':'assets/production/world-v1/cast-detail-h/forest-references/references.json','helperReferenceEvidence':'assets/production/world-v1/cast-detail-h/forest-helper-delivery.json'},'excluded':['Superseded source .blend and runtime .glb/.gz binaries including Hagrid06 and all failed/old drafts','Unviewed generated pictures and automatic texture exports; all selected source image dependencies are packed','Other agents assets and runtime/core/registry/public changes','Any assertion that 14 model identities or passing CPU checks means 14 original-character art acceptances'],'files':sorted(files.values(),key=lambda f:f['path']),'fileCount':len(files),'totalBytesExcludingThisManifest':total,'selectedSourceAndRuntimeBytes':binary_total,'metadataImagesReferencesAndToolsBytes':total-binary_total,'noStageNoCommitNoRegistryChange':True}
write(BASE/'forest-h-wip-delivery.json',out)
print(json.dumps({'files':len(files),'sourceFiles':len(current_source_paths),'runtimeFiles':len(current_runtime_paths),'characters':audit['actualHSourceCoverage'],'totalBytes':total,'selectedSourceAndRuntimeBytes':binary_total,'candidateCount':len(ready_ids),'pendingNotReadyNotPublic':audit['actualHSourceCoverage']-len(ready_ids),'manifestSha256':sha(BASE/'forest-h-wip-delivery.json')}))
