"""Freeze hashes for the current owned G sources and comparison candidates."""
from pathlib import Path
import datetime,hashlib,json
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-g'
def read(path):return json.loads(path.read_text(encoding='utf-8'))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
index=read(BASE/'forest-index.json');candidates=read(BASE/'forest-current-candidates.json');audit=read(BASE/'forest-hygiene-current-source-views.json')
assert candidates['characters']==46 and candidates['nativeHeroClips']==193
assert all(batch['actualExportVerified']for batch in candidates['batches'])
tools=['world-v1-build-cast-detail-g-forest-human.py','world-v1-build-cast-detail-g-anime.py','world-v1-build-cast-detail-g-creatures.py','world-v1-build-cast-detail-g-noface.py','world-v1-build-cast-detail-g-nyanko.py','world-v1-build-cast-detail-g-hagrid.py','world-v1-render-cast-detail-g-named.py','world-v1-contact-forest-cast-g.py','world-v1-list-forest-cast-g.mjs','world-v1-record-forest-g-source-audit.py','world-v1-freeze-forest-g-delivery.py','verify-world-v1-cast-detail-g.mjs','verify-world-v1-cast-anatomy-g.mjs','audit-forest-cast-g-delivery.py']
manifestFiles=['forest-index.json','forest-current-candidates.json','forest-source-audit.json','forest-hygiene-current-source-views.json','forest-prose-for-hygiene.txt']
files=sorted(set(candidates['files']+['tools/'+name for name in tools]+[(BASE/name).relative_to(ROOT).as_posix()for name in manifestFiles]))
records=[]
for file in files:
 path=ROOT/file;assert path.is_file();records.append({'path':file,'sha256':sha(path),'bytes':path.stat().st_size})
for batch in candidates['batches']+candidates['comparisonBatches']:
 assert sha(ROOT/batch['source'])==batch['sourceSha256']
 assert sha(ROOT/batch['runtime'])==batch['runtimeSha256']
fullviews=sum(set(row['actualViewsExamined'])>={'front','back','side','face'}for batch in index['batches']for row in batch['characters'])
textFile=BASE/'forest-prose-for-hygiene.txt';textReport={'path':textFile.relative_to(ROOT).as_posix(),'sha256':sha(textFile),'tool':'Watermarks-Text.cmd inspect','actualObservedResult':{'lengthChars':16609,'suspicious':0},'layer':'A only; no rewrite or metadata change'}
(BASE/'forest-text-hygiene.json').write_text(json.dumps(textReport,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
out={'schemaVersion':1,'frozenAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'owner':'forest','scope':'G source candidates and explicit comparison evidence only. None is accepted as final original-film fidelity and none is automatically activated in game. Subsequent edits require a new source revision directory.','userApproved':False,'sourceCoverage':46,'comparisonViewerEligible':index['comparisonCandidateCount'],'currentComparisonAllFourViewsActuallyExamined':fullviews,'latestCpuRevisionsAwaitingSourceReview':sum(len(b['characterIds'])for b in index['pendingCandidateBatches']),'originalLikenessAccepted':0,'gameActivationEligible':0,'nativeHeroClips':193,'additionalOriginalHagridCubClips':3,'currentSourceRuntimeBytesIncludingFullLoadedLibraries':candidates['runtimeBytes'],'currentSelectedIdentityTriangles':candidates['triangles'],'allLatestActualGlbIntegrityAndWeightedNativeMotionVerified':True,'sourceIndex':'assets/production/world-v1/cast-detail-g/forest-index.json','currentSourceAndComparisonManifest':'assets/production/world-v1/cast-detail-g/forest-current-candidates.json','sourceAudit':'assets/production/world-v1/cast-detail-g/forest-source-audit.json','noGComparisonKeepFrozenF':[row['id']for row in index['work']if not row['viewerSourceRevision']],'newSourceDirectories':sorted({str(Path(batch['source']).parent).replace('\\','/')for batch in candidates['batches']}),'comparisonSourceDirectories':sorted({str(Path(batch['source']).parent).replace('\\','/')for batch in candidates['comparisonBatches']}),'originalSpecialNpcContract':'NoFace/Nyanko/Hagrid retain original seven semantic hero clips each; Hagrid additionally retains original cub with three native clips; props, contact times, mouth/head/hand sockets retained and export verified. Service home/path/dialogue/quest configuration remains separate.','metadataAudit':{'images':audit['checkedImages'],'confirmedAiMetadata':audit['confirmedAiMetadata'],'allBytesUnchanged':True,'limitations':audit['limitations']},'textAudit':textReport,'files':records,'notIncluded':'Superseded rejected large G drafts, import-recovery copies, textures already packed in editable Blender sources, generated QA contact sheets and frozen F source copies are not part of this manifest.'}
out['excludedFromGComparisonReasons']={
 'calcifer':'Actually examined old G source: gold columns cover an eye and resemble candles. New repair02 reweights real flame tips without columns, but this exact revision has not been visually examined.',
 'mahito':'Actually examined old G source: defining face stitches/shirt seams erased by garment fusion. New JJK02 protects those meshes but its Mahito source images have not yet been examined.',
 'muzan':'Actual G geometry/native clips exported and CPU-tested, but no G source view examined; do not substitute frozen F art and label it G.',
 'akaza':'New conformal blue pigment and actual arm bands exported and CPU-tested; exact signature03 source views not yet examined.',
 'douma':'Actual G geometry/native clips exported and CPU-tested, but no G source view examined.',
 'tamayo':'Actual G geometry/native clips exported and CPU-tested, but no G source view examined.',
 'yushiro':'Actual G geometry/native clips exported and CPU-tested, but no G source view examined.',
 'kokushibo':'Actual new six eyes pass six eye-occlusion rays and skin-motion checks; exact signature03 source views not yet examined.'}
(BASE/'forest-delivery-g.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({k:out[k]for k in['sourceCoverage','comparisonViewerEligible','currentComparisonAllFourViewsActuallyExamined','latestCpuRevisionsAwaitingSourceReview','originalLikenessAccepted','gameActivationEligible','nativeHeroClips']}));print('MANIFEST',BASE/'forest-delivery-g.json')
