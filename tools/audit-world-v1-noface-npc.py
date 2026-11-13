"""Read-only component image/reader-text hygiene and actual embedded PNG checks."""
from pathlib import Path
import base64,datetime,hashlib,io,json,os,re,struct,subprocess,urllib.request
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/named-npcs/noface';sha=lambda b:hashlib.sha256(b).hexdigest()
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def call(route,payload=None):
 request=urllib.request.Request('http://127.0.0.1:8765'+route,headers=headers,data=None if payload is None else json.dumps(payload).encode())
 with urllib.request.urlopen(request,timeout=90)as response:return json.load(response)
health=call('/health');capabilities=call('/capabilities');assert health.get('ok')and capabilities.get('ok')
protected={};records=[];cache={}
def inspect(raw,label,suffix):
 digest=sha(raw)
 if digest not in cache:cache[digest]=call('/inspect',{'name':'input.'+suffix,'file':base64.b64encode(raw).decode()})
 result=cache[digest];assert result.get('ok');report=result.get('report',{});confidence=report.get('findings_confidence',[]);review=bool(report.get('has_ai_metadata')or report.get('has_c2pa')or(report.get('findings')and not confidence)or any(c!='likely_false_positive'for c in confidence));row={'path':label,'sha256':digest,'bytes':len(raw),'inspection':result,'needsReview':review,'modified':False}
 if suffix=='png':
  im=Image.open(io.BytesIO(raw));im.load();row['dimensions']=list(im.size);at=8;chunks=[]
  while at+12<=len(raw):length=struct.unpack_from('>I',raw,at)[0];chunks.append(raw[at+4:at+8].decode('ascii'));assert at+length+12<=len(raw);at+=length+12
  row['pngChunks']=chunks
  if review and confidence and all(c=='likely_false_positive'for c in confidence)and set(chunks)<=set(['IHDR','IDAT','IEND','sRGB','gAMA','cHRM','pHYs']):row['needsReview']=False;row['manualResolution']='Standard PNG image/color chunks only; likely_false_positive byte scan inside compressed pixels. No textual or C2PA/JUMBF chunk found. Pixels retained; unavailable c2patool remains a validation limit.'
 records.append(row)
def preserve(p):raw=p.read_bytes();protected[p]=sha(raw);return raw
readme=OUT/'README.md';text=preserve(readme).decode('utf-8');selected=re.sub(r'`[^`]+`','',text);selected=re.sub(r'\[([^\]]+)\]\([^\)]+\)',r'\1',selected);selected=re.sub(r'\b\d+(?:\.\d+)?(?:秒|米)?','',selected)
temporary=ROOT/'.git/noface-reader-prose.txt';temporary.write_text(selected,encoding='utf-8');python=Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe';cli=Path.home()/'Desktop/GPT SKILL LIST/_runtimes/watermarks-remover/text_cli.py';run=subprocess.run([str(python),'-X','utf8',str(cli),'inspect','--json',str(temporary)],capture_output=True,text=True,encoding='utf-8');assert run.returncode==0,run.stderr;layer=json.loads(run.stdout);assert layer['suspicious_total']==0
inspect(readme.read_bytes(),readme.relative_to(ROOT).as_posix(),'md')
layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));raw=preserve(OUT/'character.glb');assert sha(raw)==layout['runtimeSha256'];doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]]);at=12;binary=None
while at<len(raw):
 length,kind=struct.unpack_from('<II',raw,at)
 if kind==0x004e4942:binary=raw[at+8:at+8+length]
 at+=length+8
assert binary is not None
images=[]
for index,image in enumerate(doc['images']):
 view=doc['bufferViews'][image['bufferView']];start=view.get('byteOffset',0);image_bytes=binary[start:start+view['byteLength']];inspect(image_bytes,'character.glb#'+image.get('name',str(index)),'png');im=Image.open(io.BytesIO(image_bytes));im.load();images.append({'name':image.get('name'),'dimensions':list(im.size),'mode':im.mode,'decoded':True,'sha256':sha(image_bytes)})
rendered=json.loads((OUT/'render-index.json').read_text(encoding='utf-8'));assert rendered['sourceSha256']==layout['sourceSha256'];assert len(rendered['images'])==3
for capture in rendered['images']:
 p=ROOT/capture['path'];raw=preserve(p);assert sha(raw)==capture['sha256'];assert capture['captureSourceSha256']==layout['sourceSha256'];inspect(raw,capture['path'],'png')
assert sha(preserve(ROOT/layout['source']))==layout['sourceSha256'];assert all(sha(p.read_bytes())==digest for p,digest in protected.items())
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Only this new No-Face source/export, its 12 embedded textures, 3 actual Blender PNGs and component README. Read-only inspection.','health':health,'capabilities':capabilities,'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'layerA':layer,'embeddedImages':images,'records':records,'needsReview':[r['path']for r in records if r['needsReview']],'protectedHashesUnchanged':True,'filesRewritten':0,'layerBEnabled':False,'requiredAttributionRetained':True,'keepNonAIMetadata':True,'stripAllMetadata':False,'pixelRemovalEnabled':False,'limitations':['Blender source and normal exporter provenance retained; no unsupported binary rewrite.','C2patool unavailable is not verified absence of every possible content credential.','No claim to remove pixel-domain, secret-key or statistical watermarks.']}
(OUT/'hygiene-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'layerAHits':layer['suspicious_total'],'imagesActuallyDecoded':len(images),'metadataRecords':len(records),'needsReview':report['needsReview'],'filesRewritten':0}))
