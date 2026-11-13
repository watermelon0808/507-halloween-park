"""Read-only metadata audit of the three selected new civic asset packages."""
from pathlib import Path
import base64,datetime,hashlib,json,os,struct,urllib.request
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/regional-landmarks-civic'
sha=lambda raw:hashlib.sha256(raw).hexdigest()
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def request(route,payload=None):
 req=urllib.request.Request('http://127.0.0.1:8765'+route,headers=headers,data=None if payload is None else json.dumps(payload).encode())
 with urllib.request.urlopen(req,timeout=120)as response:return json.load(response)
health=request('/health');capabilities=request('/capabilities')
assert health.get('ok')and capabilities.get('ok')
records=[];models=[];cache={};protected={};requests=0
def inspect(raw,label,suffix):
 global requests
 digest=sha(raw)
 if digest in cache:result=cache[digest];reused=True
 else:
  result=request('/inspect',{'name':'input.'+suffix,'file':base64.b64encode(raw).decode()});requests+=1;assert result.get('ok');cache[digest]=result;reused=False
 report=result.get('report',{});confidence=report.get('findings_confidence',[])
 confirmed=bool(report.get('has_ai_metadata')or report.get('has_c2pa')or(report.get('findings')and not confidence)or any(c!='likely_false_positive'for c in confidence))
 records.append({'path':label,'sha256':digest,'bytes':len(raw),'reusedExactSHA':reused,'inspection':result,'needsReview':confirmed,'modified':False})
def preserve(path):
 raw=path.read_bytes();protected[path]=sha(raw);return raw
for id in['ocean','academy','ancient']:
 r=json.loads((OUT/id/'report.json').read_text(encoding='utf-8'));path=ROOT/r['stagedRuntime'];raw=preserve(path)
 assert sha(raw)==r['runtimeSha256'];assert raw[:4]==b'glTF'
 doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
 at=12;binary=None
 while at<len(raw):
  length,kind=struct.unpack_from('<II',raw,at)
  if kind==0x004e4942:binary=raw[at+8:at+8+length]
  at+=8+length
 assert binary is not None
 models.append({'path':r['stagedRuntime'],'sha256':sha(raw),'assetMetadataPreserved':doc.get('asset'),'sourceCredits':r['sourceCredits'],'embeddedImageCount':len(doc.get('images',[]))})
 for index,img in enumerate(doc.get('images',[])):
  view=doc['bufferViews'][img['bufferView']];start=view.get('byteOffset',0);payload=binary[start:start+view['byteLength']]
  suffix='png'if payload.startswith(b'\x89PNG')else'jpg';inspect(payload,r['stagedRuntime']+'#image='+str(index),suffix)
 assert len(r['rendered'])==4
 for image in r['rendered']:
  assert image['actualBlenderRender']and image['captureSourceSha256']==r['sourceSha256'];path=ROOT/image['path'];raw=preserve(path);assert sha(raw)==image['sha256'];inspect(raw,image['path'],'png')
 source=ROOT/r['source'];assert sha(preserve(source))==r['sourceSha256']
readme=OUT/'README.md'
if readme.exists():inspect(preserve(readme),readme.relative_to(ROOT).as_posix(),'md')
assert all(sha(path.read_bytes())==digest for path,digest in protected.items())
report={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Only the three selected new civic runtime GLBs, their embedded textures, 12 actual Blender PNGs and package README. Original masters untouched.','service':'http://127.0.0.1:8765','health':health,'capabilities':capabilities,'httpInspectionRequests':requests,'models':models,'records':records,'needsReview':[r['path']for r in records if r['needsReview']],'filesModified':0,'protectedHashesUnchanged':True,'requiredAttributionRetained':True,'keepNonAIMetadata':True,'stripAllMetadata':False,'pixelRemovalEnabled':False,'limitations':['No confirmed AI-specific metadata is automatically inferred from a mention of a tool or from Blender generator metadata.','Blender source binary metadata is not rewritten; source hashes and materials/source credits are preserved.','C2patool capability is reported by the local service; an unavailable validator is not equivalent to verified absence.','This audit does not remove or claim to remove invisible pixel or secret-key watermarks.']}
(OUT/'metadata-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'httpInspectionRequests':requests,'records':len(records),'needsReview':report['needsReview'],'modified':0}))
