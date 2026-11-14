"""Record only source PNG views actually opened and examined by this agent.

This is a reproducible evidence index, not an automated likeness score. Newly
built CPU candidates are never given the review of an older source revision.
"""
from pathlib import Path
import json,hashlib
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-g'
def audit(ids,views,notes,fatal=False):return {id:{'views':views,'findings':notes if isinstance(notes,list)else[notes],'fatalGeometry':fatal}for id in ids.split(',')}
rows={
 'forest-ghibli-06':{
  **audit('lin,chihiro,ashitaka,kiki,howl,sophie',['front','face'],['Continuous limbs and actual facial landmarks visible, but round doll-like faces and heavy scalp volumes remain below original-character refinement.']),
  'lin':{'views':['front','face'],'findings':['Ankles connect, but adult facial identity remains generic and apron is an overly flat dark panel.'],'fatalGeometry':False},
  'chihiro':{'views':['front','face'],'findings':['Two actual short legs and crotch gap visible, waistband no longer protrudes. Face and combed cap remain an overly simplified doll interpretation.'],'fatalGeometry':False},
  'howl':{'views':['front','face'],'findings':['Full sleeves have pointed upper caps; hair looks like a heavy helmet, face remains generic.'],'fatalGeometry':False},
  'sophie':{'views':['front','face'],'findings':['Long-sleeve caps form sharp shoulders; ageing too subtle, face still resembles a young generic doll.'],'fatalGeometry':False},
  'san':{'views':['front','face'],'findings':['Sleeveless shoulders and upper arms are actually disconnected. Headband floats and pelt is a stiff rectangular shell.'],'fatalGeometry':True}},
 'forest-armhole-07':audit('san',['front','face'],['Actual source confirms upper arms now connect into deltoids. Floating cylindrical headband, rectangular pelt shell, oversimplified face and stiff red mask still fail original fidelity.']),
 'forest-jjk-g-01':{
  **audit('yuji,megumi,nobara,gojo,sukuna,mahito,yuta',['front','face'],['Actual visible faces remain generic; oversized detached-looking forehead locks form a crown. Shoes look round and clothing lacks original silhouette.']),
  'gojo':{'views':['front','face'],'findings':['Defining blindfold was erased by garment voxel fusion; erroneous high gold button appears beside jaw.'],'fatalGeometry':True},
  'mahito':{'views':['front','face'],'findings':['Defining facial stitches and shirt seams were erased by uniform voxel fusion. Hair hangs in coarse planks.'],'fatalGeometry':True}},
 'forest-jjk-signature-02':audit('gojo',['front','face'],['Actual new source shows the black blindfold and removes misplaced gold buttons. Rooted white spikes are less wreath-like, but still thick, face too generic and blindfold needs tailored cloth folds.']),
 'forest-kimetsu-g-02':{
  **audit('tanjiro,nezuko,zenitsu,inosuke,giyu,rengoku',['front','face'],['Human faces are overly shared/generic. Hair uses an obvious detached front wreath or flat side boards; leg silhouette too slim for the original loose corps trousers.']),
  'tanjiro':{'views':['front','face'],'findings':['Forehead mark mostly hidden by the thick forehead wreath. Hanafuda earrings lack their full drawn motif. Trousers too tight.'],'fatalGeometry':False},
  'inosuke':{'views':['front','face'],'findings':['Boar mask resembles a round toy pig. Separate raised abdomen/pectorals look like beads rather than integrated anatomy.'],'fatalGeometry':False},
  'shinobu':{'views':['front'],'findings':['Butterfly ornament resembles two large ear-like plates; face and slim corps trousers remain simplified. Face close view not yet examined.'],'fatalGeometry':False}},
 'forest-creatures-a-01':{
  **audit('totoro,totoro-small,kodama,jiji,calcifer,turnip-head,oshira,boh',['front','face'],['Source front and face were actually examined; simplified fan draft, not original-character refinement.']),
  'totoro':{'views':['front','face'],'findings':['New gray silhouette tufts sampled belly UV and become tiny white fang-like marks beside the eyes. Leaf is too flat.'],'fatalGeometry':False},
  'kodama':{'views':['front','face'],'findings':['Dark interior eye balls escape cavity rims and form Pac-Man-like notches.'],'fatalGeometry':False},
  'jiji':{'views':['front','face'],'findings':['Large eye whites and old pupil islands are not conformal to actual skull and leave awkward corner cuts.'],'fatalGeometry':False},
  'calcifer':{'views':['front','face'],'findings':['Added gold columns look like candles and cover the right eye.'],'fatalGeometry':True},
  'boh':{'views':['front','face'],'findings':['New fingers are hidden inside old palms; bib lettering is a large flat raised plate.'],'fatalGeometry':False}},
 'forest-creatures-b-01':{
  **audit('yubaba,zeniba,kamaji,catbus,forest-spirit,yakul,haku,river-spirit',['front','face'],['Front and face images actually opened. Core shape remains a simplified F-derived fan reconstruction, not final original likeness.']),
  'yubaba':{'views':['front','face'],'findings':['Added white updo strands make comb teeth on forehead; underlying face remains orb-like.'],'fatalGeometry':False},
  'zeniba':{'views':['front','face'],'findings':['Added updo strands form comb teeth rather than following the real hair volume.'],'fatalGeometry':False},
  'kamaji':{'views':['front','face'],'findings':['Initial new-finger selector missed fused original palm geometry, so visible six hands were not substantively reconstructed.'],'fatalGeometry':False},
  'forest-spirit':{'views':['front','face'],'findings':['Narrow red plank-like face and hanging white straight strips do not reproduce the original broad face.'],'fatalGeometry':False},
  'yakul':{'views':['front','face'],'findings':['Front-facing white googly eyes and round cream muzzle do not match the original antelope.'],'fatalGeometry':False}},
 'forest-deity-sculpt-03':audit('forest-spirit',['front','face'],['Rebuilt wide facial volume, green/red eyes and under-eye folds are visible. Cylindrical UV wrap creates a thin central red seam; white cheek/chest clumps remain too parallel and rigid. No fidelity acceptance.']),
 'forest-yakul-head-03':audit('yakul',['front','face'],['Lateral dark eyes now visible. Linear paint projection is buried by cubic loft, leaving broken blaze/muzzle patches. A spatial cut leaves a visible open throat collar gap; exclude from G activation.'],True),
 'forest-noface-01':audit('noface',['front','back','side','face','offer'],['Porcelain mask/offer silhouette visibly stronger than F, but original robe rings created stepped back surface and cowl ridge.']),
 'forest-noface-02':audit('noface',['back','side'],['New robe side/back shows smoother continuous contour and removes old cowl ridge. Front/face/offer of this exact revision still await visual review.']),
 'forest-nyanko-01':audit('nyanko',['front','back','side','face','interact'],['Low broad body improved, but extended belly UV repeats orange forehead paint on abdomen.']),
 'forest-nyanko-02':audit('nyanko',['front','side'],['Orange abdomen repetition is gone in actual source front/side. Still a simplified statue-like cat; face/back/native interaction of exact revision await source review.']),
 'forest-hagrid-06':audit('hagrid',['front','face'],['Transported sleeves remove jagged creases, actual nose is visible and boot shape improves. Doll-like face, coarse under-hair plus fine wire-like curls still fall short of film actor likeness. Back/side/interact of this revision pending.'])}
report={'scope':'Only actually viewed Blender source PNGs. No original-character fidelity or user approval is granted.','userApproved':False,'sourceOriginalLikenessAccepted':0,'batches':[]}
for batch,characters in rows.items():
 folder=BASE/batch
 if not(folder/'layout.json').exists():continue
 layout=json.loads((folder/'layout.json').read_text(encoding='utf-8'));renderpath=folder/'render-index.json';renders=json.loads(renderpath.read_text(encoding='utf-8'))['records']if renderpath.exists()else[];auditrows=[]
 for id,row in characters.items():
  evidence=[]
  for view in row['views']:
   record=next((r for r in renders if r['id']==id and r['view']==view and r['sourceSha256']==layout['sourceSha256']),None)
   if record:
    file=ROOT/record['path'];assert hashlib.sha256(file.read_bytes()).hexdigest()==record['sha256'];evidence.append(record)
  if not evidence:continue
  auditrows.append({'id':id,'actualViewsExamined':[e['view']for e in evidence],'evidence':evidence,'findings':row['findings'],'fatalGeometry':row['fatalGeometry'],'originalLikenessAccepted':False,'gameActivationEligible':False,'userApproved':False})
 record={'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'scope':report['scope'],'characters':auditrows,'userApproved':False};(folder/'source-review.json').write_text(json.dumps(record,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');report['batches'].append({'batch':batch,**record})
(BASE/'forest-source-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'actuallyExaminedSourceRevisions':sum(len(b['characters'])for b in report['batches']),'originalLikenessAccepted':0}))
