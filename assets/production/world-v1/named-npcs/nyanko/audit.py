"""Inspect only this component's new rendered/media deliverables and reader prose."""
from pathlib import Path
import base64,datetime,hashlib,json,os,re,struct,subprocess,urllib.request
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[4]
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def request(route,payload=None):
 req=urllib.request.Request('http://127.0.0.1:8765'+route,headers=headers,data=None if payload is None else json.dumps(payload).encode())
 with urllib.request.urlopen(req,timeout=120)as response:return json.load(response)
sha=lambda raw:hashlib.sha256(raw).hexdigest()
health=request('/health');cap=request('/capabilities');assert health.get('ok')and cap.get('ok')
records=[];protected={};cache={}
def inspect(raw,label,suffix):
 digest=sha(raw)
 if digest in cache:result=cache[digest];reused=True
 else:result=request('/inspect',{'name':'input.'+suffix,'file':base64.b64encode(raw).decode()});assert result.get('ok');cache[digest]=result;reused=False
 report=result.get('report',{});confidence=report.get('findings_confidence',[]);review=bool(report.get('has_ai_metadata')or report.get('has_c2pa')or(report.get('findings')and not confidence)or any(c!='likely_false_positive'for c in confidence));row={'path':label,'sha256':digest,'bytes':len(raw),'inspection':result,'reusedExactSHA':reused,'needsReview':review,'modified':False}
 if raw.startswith(b'\x89PNG\r\n\x1a\n'):
  at=8;chunks=[];marker_chunks=[];metadata_fields=[]
  while at+12<=len(raw):
   length=struct.unpack_from('>I',raw,at)[0];kind=raw[at+4:at+8].decode('ascii');assert at+12+length<=len(raw);chunks.append(kind);body=raw[at+8:at+8+length]
   if any(token in body.lower()for token in[b'c2pa',b'cai:']):marker_chunks.append(kind)
   if kind=='tEXt':metadata_fields.append(body.decode('latin1'))
   at+=length+12
  row['chunks']=chunks
  row['byteScanHintLocations']=marker_chunks;row['nativeTextMetadata']=metadata_fields
  if review and confidence and all(c=='likely_false_positive'for c in confidence)and marker_chunks and set(marker_chunks)=={'IDAT'}and not any(x in chunks for x in['caBX','jumb']):row['needsReview']=False;row['resolution']='Every c2pa/cai byte-scan hint occurs only inside compressed IDAT pixel data. Native Blender render text/EXIF/color/size fields are retained, no C2PA/JUMBF chunk was found, and no image bytes were changed. Unavailable c2patool remains a validation limitation.'
 records.append(row)
report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));paths=[OUT/'README.md']+[ROOT/im['path']for im in report.get('rendered',[])]+[OUT/name for name in['character-contact-sheet.png','animation-contact-sheet.png']if(OUT/name).exists()]
for path in paths:
 raw=path.read_bytes();protected[path]=sha(raw);inspect(raw,path.relative_to(ROOT).as_posix(),path.suffix.lstrip('.'))
raw=(OUT/'character.glb').read_bytes();protected[OUT/'character.glb']=sha(raw);doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]]);at=12;binary=None
while at<len(raw):
 length,kind=struct.unpack_from('<II',raw,at)
 if kind==0x004e4942:binary=raw[at+8:at+8+length]
 at+=length+8
for i,im in enumerate(doc['images']):
 view=doc['bufferViews'][im['bufferView']];start=view.get('byteOffset',0);inspect(binary[start:start+view['byteLength']],'character.glb#image='+str(i),'png')
text=(OUT/'README.md').read_text(encoding='utf-8');text=re.sub(r'`[^`]*`','',text);text=re.sub(r'\[([^\]]+)\]\([^\)]+\)',r'\1',text);reader=OUT/'reader-prose.txt';reader.write_text(text,encoding='utf-8')
python=Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe';cli=Path.home()/'Desktop/GPT SKILL LIST/_runtimes/watermarks-remover/text_cli.py';result=subprocess.run([str(python),'-X','utf8',str(cli),'inspect','--json',str(reader)],capture_output=True,text=True,encoding='utf-8');assert result.returncode==0,result.stderr;layer=json.loads(result.stdout);assert layer['suspicious_total']==0
assert all(sha(path.read_bytes())==digest for path,digest in protected.items())
output={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Only new Nyanko component reader prose, explicitly recorded Blender PNGs/contact sheets, and six actual GLB-embedded PNGs. No original reference or existing source was rewritten.','service':'http://127.0.0.1:8765','health':health,'capabilities':cap,'layerA':layer,'sourceSha256':report['sourceSha256'],'runtimeSha256':report['runtimeSha256'],'records':records,'needsReview':[r['path']for r in records if r['needsReview']],'protectedHashesUnchanged':True,'filesRewritten':0,'keepNonAIMetadata':True,'stripAllMetadata':False,'pixelRemovalEnabled':False,'layerBEnabled':False,'limits':['No claim to remove pixel-domain or secret-key watermarks.','Normal Blender metadata, character/source attribution and color information retained.','Unavailable c2patool limits C2PA validation; it is not a verified absence claim.']}
(OUT/'hygiene-verification.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'records':len(records),'layerAHits':layer['suspicious_total'],'needsReview':output['needsReview'],'filesRewritten':0}))
