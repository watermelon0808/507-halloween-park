"""Local metadata inspection of only the new K review/delivery copies."""
from pathlib import Path
import argparse,base64,hashlib,json,struct,urllib.request
ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--folders',default='sky-wind-tea-01,anime-house3-01');parser.add_argument('--screenshots-only',action='store_true');args=parser.parse_args()
sha=lambda b:hashlib.sha256(b).hexdigest()
def call(endpoint,payload=None):
 request=urllib.request.Request('http://127.0.0.1:8765'+endpoint,json.dumps(payload).encode()if payload is not None else None,{'Content-Type':'application/json'})
 with urllib.request.urlopen(request,timeout=30)as response:return json.load(response)
health,capabilities=call('/health'),call('/capabilities');cache={}
def inspect(blob,suffix):
 key=sha(blob)
 if key not in cache:cache[key]=call('/inspect',{'name':'input'+suffix,'file':base64.b64encode(blob).decode()})
 return cache[key]
for name in ([]if args.screenshots_only else args.folders.split(',')):
 folder=ROOT/'assets/production/world-v1/interior-fixes-k'/name;records=[];assets=[]
 files=list(folder.glob('*.png'))+list(folder.glob('*.glb'))
 for file in files:
  blob=file.read_bytes()
  if file.suffix=='.png':records.append({'file':file.relative_to(ROOT).as_posix(),'sha256':sha(blob),'result':inspect(blob,'.png'),'modified':False});continue
  size=struct.unpack_from('<I',blob,12)[0];g=json.loads(blob[20:20+size]);binary=blob[28+size:];assets.append({'file':file.relative_to(ROOT).as_posix(),'sha256':sha(blob),'assetMetadata':g['asset']})
  for i,image in enumerate(g.get('images',[])):
   v=g['bufferViews'][image['bufferView']];imageBlob=binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']];suffix='.jpg'if image.get('mimeType')=='image/jpeg'else'.png'
   records.append({'file':file.relative_to(ROOT).as_posix()+'#image-'+str(i),'sha256':sha(imageBlob),'result':inspect(imageBlob,suffix),'modified':False})
 flagged=[r for r in records if r['result'].get('suspicious',{}).get('verdict')or r['result'].get('report',{}).get('has_ai_metadata')or r['result'].get('report',{}).get('has_c2pa')]
 report={'schemaVersion':1,'scope':'Only new K review PNGs and embedded GLB texture metadata; localhost inspection; no pixel operations.','health':health,'capabilities':capabilities,'records':records,'assets':assets,'flagged':flagged,'filesModified':0,'ordinaryBlenderAttributionPreserved':True,'layerBRequestedOrRun':False,'limits':['No claim about pixel or secret-key watermark removal.','Editable Blender source originals retained.']}
 (folder/'metadata-hygiene.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print('K_METADATA',name,'images',len(records),'flagged',len(flagged),'modified 0')
if args.screenshots_only:
 files=sorted((ROOT/'output/playwright').glob('J-*-facade-*.png'));assert len(files)==10,('Expected exactly the authorized ten current facade screenshots',len(files));records=[]
 for file in files:
  blob=file.read_bytes();digest=sha(blob);records.append({'file':file.relative_to(ROOT).as_posix(),'sha256':digest,'bytes':len(blob),'result':inspect(blob,'.png'),'modified':False});assert sha(file.read_bytes())==digest,'Screenshot changed during inspection'
 flagged=[r for r in records if r['result'].get('suspicious',{}).get('verdict')or r['result'].get('report',{}).get('has_ai_metadata')or r['result'].get('report',{}).get('has_c2pa')]
 report={'schemaVersion':1,'scope':'Only the ten explicitly authorized current J facade PNG originals. Read-only local AI-metadata inspection; ordinary browser/software fields and all pixels retained.','intendedEvidence':'Transition/failure/intermediate state; alphaHash/nightBlend not settled, not final visual approval.','health':health,'capabilities':capabilities,'records':records,'flagged':flagged,'filesModified':0,'pixelsModified':False,'ordinaryBrowserMetadataPreserved':True,'originalsPreserved':True,'layerBRequestedOrRun':False,'limits':['Detection limited to the recorded localhost service capabilities.','No claim about pixel or secret-key watermark removal.']}
 (ROOT/'output/J-facade-intermediate-metadata-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print('J_FACADE_METADATA','images',len(records),'flagged',len(flagged),'modified 0')
