"""Selected D reader text and explicitly named new game PNGs; inspect only."""
from pathlib import Path
from html.parser import HTMLParser
import argparse,base64,datetime,hashlib,json,os,re,struct,subprocess,urllib.request

ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--images',nargs='*',default=[]);P.add_argument('--output',default='output/world-v1-park-architecture-hygiene-verification.json');args=P.parse_args()
sha=lambda raw:hashlib.sha256(raw).hexdigest()
read=lambda p:Path(p).read_text(encoding='utf-8-sig')
headers={'Content-Type':'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):headers['Authorization']='Bearer '+os.environ['WATERMARKS_SERVER_API_KEY']
def request(route,payload=None):
 req=urllib.request.Request('http://127.0.0.1:8765'+route,headers=headers,data=None if payload is None else json.dumps(payload).encode())
 with urllib.request.urlopen(req,timeout=120)as response:return json.load(response)
health=request('/health');capabilities=request('/capabilities');assert health.get('ok')and capabilities.get('ok')
protected={};texts=[];records=[]
def protect(path):
 raw=path.read_bytes();protected[path]=sha(raw);return raw
def add_text(label,value):
 if value and re.search('[\u4e00-\u9fff]',value):texts.append({'source':label,'text':value})
class ReaderHTML(HTMLParser):
 def __init__(self):super().__init__();self.stack=[]
 def handle_starttag(self,tag,attributes):
  a=dict(attributes);self.stack.append((tag,a.get('data-host')in['parade','parade-stop']))
 def handle_endtag(self,tag):
  for i in range(len(self.stack)-1,-1,-1):
   if self.stack[i][0]==tag:self.stack=self.stack[:i];break
 def handle_data(self,data):
  if any(tag in['script','style','code','pre','kbd']for tag,_ in self.stack):return
  if any(selected for _,selected in self.stack)or any(k in data for k in['万圣夜每小时','圆点是到达点','菱形是主题地标']):add_text('public/world-v1.html:selected D controls/map text',data)
html=ROOT/'public/world-v1.html';parser=ReaderHTML();parser.feed(protect(html).decode('utf-8-sig'))
# Extract literal reader fragments, never execute JS or pass whole code to clean.
quoted=re.compile(r"('(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"|`(?:\\.|[^`\\])*`)",re.S)
def literals(source,label,keywords=None):
 for match in quoted.finditer(source):
  token=match.group();body=token[1:-1]
  if token[0]=='`':
   for expression in re.findall(r'\$\{(.*?)\}',body,re.S):literals(expression,label,keywords)
   body=re.sub(r'\$\{.*?\}','',body,flags=re.S)
  if keywords is None or any(k in body for k in keywords):add_text(label,body)
client=ROOT/'src/world-v1/client.js';literals(protect(client).decode('utf-8-sig'),'client:selected D reader literals',['百鬼','巡游','迎宾城堡','湖畔天象','区域地标建筑','左侧换装室','前方双塔城门','谢幕','主街巡游中'])
server=ROOT/'world-v1-server.mjs';literals(protect(server).decode('utf-8-sig'),'server:parade notices',['巡游'])
npcs=ROOT/'src/world-v1/npcs.js';source=protect(npcs).decode('utf-8-sig');start=source.index('if(park){');end=source.index('return list;',start);literals(source[start:end],'npcs:new park guides and wardrobe reader literals')
doc=ROOT/'docs/1.0入口地标与百鬼巡游.md';raw_doc=protect(doc);prose=raw_doc.decode('utf-8-sig');prose=re.sub(r'```.*?```','',prose,flags=re.S);prose=re.sub(r'`[^`]*`','',prose);prose=re.sub(r'\[([^\]]+)\]\([^\)]+\)',r'\1',prose);add_text(doc.relative_to(ROOT).as_posix()+':prose without code, commands or URLs',prose)
selected='\n'.join(row['text']for row in texts);reader_path=ROOT/'output/world-v1-park-architecture-reader-prose.txt';reader_path.write_text(selected,encoding='utf-8')
runtime=Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe'
cli=Path.home()/'Desktop/GPT SKILL LIST/_runtimes/watermarks-remover/text_cli.py'
command=[str(runtime),'-X','utf8',str(cli),'inspect','--json',str(reader_path)]
result=subprocess.run(command,capture_output=True,text=True,encoding='utf-8');assert result.returncode==0,result.stderr
layer_a=json.loads(result.stdout);assert layer_a['suspicious_total']==0,'Reader text needs semantic review; no code or protected spans are automatically rewritten.'
doc_inspection=request('/inspect',{'name':'input.md','file':base64.b64encode(raw_doc).decode()});assert doc_inspection.get('ok')
for relative in args.images:
 path=(ROOT/relative).resolve();assert path.is_relative_to(ROOT.resolve())and path.is_file(),relative
 raw=protect(path);suffix=path.suffix.lower();assert suffix in['.png','.jpg','.jpeg'],relative
 inspection=request('/inspect',{'name':'input'+('.jpg'if suffix=='.jpeg'else suffix),'file':base64.b64encode(raw).decode()});assert inspection.get('ok')
 report=inspection.get('report',{});confidence=report.get('findings_confidence',[])
 review=bool(report.get('has_ai_metadata')or report.get('has_c2pa')or(report.get('findings')and not confidence)or any(c!='likely_false_positive'for c in confidence))
 row={'path':path.relative_to(ROOT).as_posix(),'sha256':sha(raw),'bytes':len(raw),'inspection':inspection,'needsReview':review,'modified':False}
 if raw.startswith(b'\x89PNG\r\n\x1a\n'):
  row['dimensions']=list(struct.unpack_from('>II',raw,16));at=8;chunks=[]
  while at+12<=len(raw):
   length=struct.unpack_from('>I',raw,at)[0];kind=raw[at+4:at+8].decode('ascii');assert at+12+length<=len(raw);chunks.append(kind);at+=12+length
  row['pngChunks']=chunks
  if review and confidence and all(c=='likely_false_positive'for c in confidence)and set(chunks)<=set(['IHDR','IDAT','IEND','sRGB','gAMA','cHRM','pHYs']):
   row['needsReview']=False;row['manualResolution']='Only standard PNG pixel/color/size chunks; the service flagged a byte sequence inside compressed image data, with likely_false_positive confidence. No textual metadata or C2PA/JUMBF container was found. Pixels and bytes retained. Unavailable c2patool remains a validation limit.'
 records.append(row)
references=[]
for relative in['output/world-v1-arrival-landmarks-hygiene-verification.json','assets/production/world-v1/regional-landmarks-wild/render-metadata-audit.json','assets/production/world-v1/regional-landmarks-civic/metadata-verification.json','output/world-v1-spirits-hygiene-verification.json']:
 path=ROOT/relative;assert path.is_file(),'Required existing component audit missing: '+relative;raw=protect(path);data=json.loads(raw.decode('utf-8-sig'));references.append({'path':relative,'sha256':sha(raw),'scope':data.get('scope'),'sourceSha256':data.get('sourceSha256',data.get('singleCaptureSourceSha256')),'runtimeSha256':data.get('runtimeSha256'),'interpretation':'Existing component audit reference only. No rescan, rewrite or extension of its stated scope.'})
assert all(sha(path.read_bytes())==digest for path,digest in protected.items())
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Only semantically selected new D reader prose, the new D operation document, explicitly named new game screenshots and references to existing component audits.','health':health,'capabilities':capabilities,'layerA':layer_a,'readerFragments':texts,'readerProseFile':reader_path.relative_to(ROOT).as_posix(),'document':{'path':doc.relative_to(ROOT).as_posix(),'sha256':sha(raw_doc),'inspection':doc_inspection},'images':records,'gameScreenshotAuditStatus':'completed_for_explicit_selection'if args.images else'not_requested; final game screenshots remain outside this run','priorComponentAudits':references,'protectedHashesUnchanged':True,'filesRewritten':0,'keepNonAIMetadata':True,'stripAllMetadata':False,'pixelRemovalEnabled':False,'layerBEnabled':False,'needsReview':[r['path']for r in records if r['needsReview']],'limitations':['No image/source pixels or normal author/Blender/texture provenance are removed.','The local service capability report controls what was actually available; unavailable c2patool remains a limitation.','No claim that statistical, pixel-domain or secret-key watermarks were removed.','Prior reports retain their own scope and capture-source hashes; a reference is not a new blanket inspection.']}
output=ROOT/args.output;output.parent.mkdir(parents=True,exist_ok=True);output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'layerAHits':layer_a['suspicious_total'],'readerFragments':len(texts),'explicitImages':len(records),'needsReview':report['needsReview'],'filesRewritten':0}))
