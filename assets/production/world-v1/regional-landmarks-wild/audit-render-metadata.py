from pathlib import Path
import base64,concurrent.futures,datetime,hashlib,json,urllib.request
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[3]
catalog=json.loads((OUT/'staged-catalog.json').read_text(encoding='utf-8'))
def get(url):
 with urllib.request.urlopen(url,timeout=10)as response:return json.load(response)
health=get('http://127.0.0.1:8765/health');capabilities=get('http://127.0.0.1:8765/capabilities')
def inspect(row):
 path=ROOT/row['path'];before=path.read_bytes();request=urllib.request.Request('http://127.0.0.1:8765/inspect',data=json.dumps({'file':base64.b64encode(before).decode('ascii'),'name':'input.png'}).encode('utf-8'),headers={'Content-Type':'application/json'},method='POST')
 with urllib.request.urlopen(request,timeout=60)as response:result=json.load(response)
 return{'path':row['path'],'sha256':hashlib.sha256(before).hexdigest(),'bytesUnchanged':before==path.read_bytes(),'inspection':result}
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:rows=list(pool.map(inspect,[r for a in catalog['assets']for r in a['rendered']]))
report={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Only the 16 new final Blender review PNGs, inspected through the local metadata service using anonymized HTTP name input.png. No image pixels or files rewritten; normal Blender/exporter/copyright provenance preserved. This is container metadata inspection, not a secret-key or pixel-watermark guarantee.','health':health,'capabilities':capabilities,'rows':rows,'allImageBytesPreserved':all(r['bytesUnchanged']for r in rows),'cleaningPerformed':False}
(OUT/'render-metadata-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');print(json.dumps({'images':len(rows),'allImageBytesPreserved':report['allImageBytesPreserved'],'suspicious':[{'path':r['path'],'suspicious':r['inspection'].get('suspicious')}for r in rows]},ensure_ascii=False))
