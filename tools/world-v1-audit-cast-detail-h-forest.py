"""Explicit H source progress; no automatic game registration or quality promotion."""
from pathlib import Path
import hashlib,json
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-h'
def read(p):return json.loads(Path(p).read_text(encoding='utf-8'))
def write(p,d):Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
LATEST=['forest-noface-02','forest-nyanko-04','forest-hagrid-07','forest-chihiro-03','forest-jiji-01','forest-calcifer-02','forest-totoro-family-02','forest-howl-01','forest-kodama-01','forest-helper-oshira-01','forest-helper-kamaji-03','forest-helper-turnip-01','forest-helper-boh-01']
VIEWED={'forest-noface-01':5,'forest-noface-02':5,'forest-nyanko-02':5,'forest-nyanko-04':5,'forest-hagrid-03':5,'forest-hagrid-04':5,'forest-hagrid-06':6,'forest-hagrid-07':4,'forest-chihiro-01':4,'forest-chihiro-02':4,'forest-chihiro-03':1}
FINDINGS={
 'forest-hagrid-03':['Actual five views: beak-like nasal projection, sparse crown/rows of hanging hair rods, hard shell beard and disconnected-looking crouch trousers. Rejected for integration; geometry reworked in 04.'],
 'forest-hagrid-04':['Actual five views: beak and fence-like hair corrected; continuous curly head/back volume and trouser joint connection visibly improved. Remaining face side plane and moustache look hard/flat; hair volume is shorter/rounder than the actual film portrait. 05 changes the real cheek cross-section and surface-following moustache; its views remain pending.'],
 'forest-hagrid-06':['All six exact views opened: calmer smaller eyes, continuous hair/beard volume, fingers and back-cloth coverage improve on F/G. Actual native feeding front still shows bulbous crouch knee deformation and a folded-looking shoe/welt; face remains softer and younger than the film, with a shallow bridge and short round hair silhouette. Not integration-selected. 07 changes actual weighted knee-joint cross-sections, fitted boot/welt geometry, nose/alae and shoulder-length side/back hair.'],
 'forest-hagrid-07':['Exact side, native feeding front/back and face were opened. Rest boot/welt section is more coherent, back feeding cloth stays covered, and actual knee diameter preservation improves from 60.18% to 99.97% in CPU skin samples. Nevertheless feeding trouser silhouette still reads as bulging bent columns and the ankle/boot sits at an unnatural angle; the flat soft face and thick moustache remain unlike the mature film portrait. Technical joint regression passes do not make this art integration-ready. Keep WIP, not ready or public. Root requested no additional revision in this release.'],
 'forest-chihiro-01':['Actual four views: original-film long striped shirt/socks/trainers present, but shoulder caps visibly notch, trousers poke through the shallow hem, and legs poke through the socks. Reworked in 02.'],
 'forest-chihiro-02':['Actual four views: shoulder/hem/sock failures corrected. Forehead wisps read as detached hanging rods in the face view, socks too deep in side profile. 03 removes those wisps, rounds real hair edge and cheek cross-section and fits shorter socks; its source images remain pending.'],
 'forest-chihiro-03':['Only exact face image completed and opened this GPU window: cheek side transition is smoother and detached forehead wires are removed. Angular sawtooth fringe and round/doll-like eye proportions remain; full-body/back/side/native-action views are still missing, not integration-selected.'],
}


def main():
 helper=read(BASE/'forest-helper-delivery.json')
 for f in helper['files']:assert sha(ROOT/f['path'])==f['sha256']and(ROOT/f['path']).stat().st_size==f['bytes'],f['path']
 ready=read(BASE/'forest-index.json');ready_ids={id for b in ready['batches']for id in b['characterIds']};records=[];ids=set();native=0;cub=0
 for batch in LATEST:
  folder=BASE/batch;l=read(folder/'layout.json');assert sha(ROOT/l['source'])==l['sourceSha256'];assert sha(ROOT/l['runtime'])==l['runtimeSha256'];verification=read(folder/'geometry-verification.json');assert verification['passed']and verification['runtimeSha256']==l['runtimeSha256']
  for r in l['characters']:ids.add(r['id']);native+=len(r['clips']);cub+=len(r.get('creature',{}).get('clips',{}))
  records.append({'batch':batch,'layout':(folder/'layout.json').relative_to(ROOT).as_posix(),'source':l['source'],'sourceSha256':l['sourceSha256'],'sourceBytes':(ROOT/l['source']).stat().st_size,'runtime':l['runtime'],'runtimeSha256':l['runtimeSha256'],'runtimeBytes':(ROOT/l['runtime']).stat().st_size,'characterIds':[r['id']for r in l['characters']],'geometryVerification':(folder/'geometry-verification.json').relative_to(ROOT).as_posix(),'latestSourceImagesActuallyViewed':VIEWED.get(batch,0)>=5,'currentActualViewsViewed':VIEWED.get(batch,0),'integrationEligible':all(r['id']in ready_ids for r in l['characters']),'originalFidelityAccepted':False,'userApproved':False,'remaining':[{'id':r['id'],'items':r.get('remaining',[])}for r in l['characters']]})
 actual=[]
 for batch,count in VIEWED.items():
  folder=BASE/batch;l=read(folder/'layout.json');views=read(folder/'render-index.json')['records'];assert len(views)==count
  assert all(v['sourceSha256']==l['sourceSha256']and sha(ROOT/v['path'])==v['sha256']for v in views)
  actual.append({'batch':batch,'sourceSha256':l['sourceSha256'],'actuallyViewed':True,'views':views,'findings':FINDINGS.get(batch,[]),'scope':'Exact source pictures were opened and inspected; this is not final original-film fidelity acceptance.'})
 work=read(BASE/'forest-h-worklist.json')
 selected={id:r for r in records for id in r['characterIds']}
 for r in work['work']:
  if r['id']in selected:
   s=selected[r['id']];r.update(HStatus='agent-source-reviewed-integration-candidate'if r['id']in ready_ids else'actual-H-source-viewed-further-rework-needed'if s['latestSourceImagesActuallyViewed']else'actual-H-source-built-exact-latest-views-pending',selectedHBatch=s['batch'],integrationEligible=r['id']in ready_ids,latestSourceImagesActuallyViewed=s['latestSourceImagesActuallyViewed'])
 work['selectedSourceCandidates']=LATEST;work['actualHSourceCoverage']=len(ids);work['integrationCandidateCount']=len(ready_ids);work['userApproved']=False;write(BASE/'forest-h-worklist.json',work)
 write(BASE/'forest-h-source-audit.json',{'scope':'Actual H source progress and explicit visual evidence, not an automatic ready list. Read forest-index.json for the only selected integration candidates.','ownedCount':46,'actualHSourceCoverage':len(ids),'integrationCandidateCount':len(ready_ids),'userApprovedCount':0,'originalFidelityAcceptedCount':0,'currentHeroNativeClips':native,'originalAdditionalCubClips':cub,'latestSources':records,'actuallyExaminedSourceRevisions':actual,'notYetHModeledIds':[r['id']for r in work['work']if r['id']not in ids],'sourceViewsStillNeeded':[r['batch']for r in records if not r['latestSourceImagesActuallyViewed']],'rejectedSources':[{'batch':'forest-nyanko-01','reason':'Actual GLB lost the calico material; rejected, corrected with explicit source body material selection.'},{'batch':'forest-calcifer-01','reason':'Actual GLB face ray found the mouth behind the flame envelope; rejected, corrected in 02 and the actual ray now reaches the mouth.'}],'gpu':'No GPU render started without parent window. No background render after the second 51.19-second source window.','userApproved':False})
 # Verify frozen read-only G sources/exports and the three original native
 # NPC masters. Never recover/overwrite someone else\'s work automatically.
 protected=[];g=read(ROOT/'assets/production/world-v1/cast-detail-g/forest-delivery-g.json')
 for f in g['files']:
  if Path(f['path']).suffix.lower()in['.blend','.glb']:
   actual_hash=sha(ROOT/f['path']);assert actual_hash==f['sha256'],f['path'];protected.append({'path':f['path'],'sha256':actual_hash,'unchanged':True})
 for id in['noface','nyanko','hagrid']:
  l=read(ROOT/'assets/production/world-v1/named-npcs'/id/'layout.json')
  for key in['source','runtime']:
   actual_hash=sha(ROOT/l[key]);assert actual_hash==l[key+'Sha256'];protected.append({'path':l[key],'sha256':actual_hash,'unchanged':True})
 write(BASE/'forest-h-protected-source-integrity.json',{'scope':'Read-only G freeze and original native NPC .blend/.glb only; no files restored or changed.','checked':len(protected),'files':protected,'helperDelivery':{'path':'assets/production/world-v1/cast-detail-h/forest-helper-delivery.json','sha256':sha(BASE/'forest-helper-delivery.json'),'all27ListedFilesMatch':True}})
 refs=read(BASE/'forest-references/references.json');known={r['file']for r in refs['references']}
 additional=[]
 for number in[17,18]:
  file='assets/production/world-v1/cast-detail-h/forest-references/hagrid-film-'+str(number)+'.jpg';additional.append((file,'https://www.harrypotter.com/fact-file/characters-and-pets/rubeus-hagrid','https://www.harrypotter.com/fact-file/characters-and-pets/rubeus-hagrid','Actually viewed official film face/full-body photos: broad mature face, small deep eyes, coherent dark curly hair/beard and heavy worn coat.'))
 for number in[1,2,6]:
  file='assets/production/world-v1/cast-detail-h/forest-references/chihiro-'+str(number).zfill(3)+'.jpg';additional.append((file,'https://www.ghibli.jp/gallery/chihiro'+str(number).zfill(3)+'.jpg','https://www.ghibli.jp/works/chihiro/','Actually viewed official close/full-body still: child face, fine tied fringe, long loose striped shirt, red shorts, folded white socks and yellow trainers.'))
 for work,numbers,use in[
  ('majo',[11,14,25],'Actually viewed official stills: small black Jiji with a broad triangular head, large offwhite eyes, tall ears and a long curved tail.'),
  ('howl',[5,12,14],'Actually viewed official stills: narrow blue-eyed blonde Howl/diamond cape and the broad asymmetric Calcifer flame, cream eyes, bean mouth, raised fire hands and logs.'),
  ('totoro',[19,30,42],'Actually viewed official large/small Totoro stills: distinct ear/body scales, cream eye shapes, nasal alae, broad muzzle and the quiet small-mouth state.'),
  ('mononoke',[8],'Actually viewed official still showing the tilted asymmetrical Kodama head with three dark apertures, rounded short limbs and calm forest presence.'),
 ]:
  for number in numbers:
   name=work+str(number).zfill(3)+'.jpg';additional.append(('assets/production/world-v1/parade-cast-f/_references/'+name,'https://www.ghibli.jp/gallery/'+name,'https://www.ghibli.jp/works/'+work+'/',use))
 for file,url,page,use in additional:
  if file not in known:refs['references'].append({'file':file,'sha256':sha(ROOT/file),'url':url,'officialPage':page,'actuallyViewed':True,'visualUse':use,'runtimeImageProjection':False});known.add(file)
 write(BASE/'forest-references/references.json',refs)
 prose=[]
 for b in ready['batches']:
  review=read(ROOT/b['sourceReview'])
  for key in['reworkAfterActualSourceViews','actuallyObserved','remaining']:
   prose.extend(review[key])
 (BASE/'forest-h-reader-prose.txt').write_text('\n'.join(prose)+'\n',encoding='utf-8')
 print(json.dumps({'HSourceCharacters':len(ids),'nativeHeroClips':native,'additionalCubClips':cub,'integrationCandidates':len(ready_ids),'protectedFilesUnchanged':len(protected),'notYetHModeled':46-len(ids),'userApproved':False}))


if __name__=='__main__':main()
