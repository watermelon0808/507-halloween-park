"""Task-scoped, read-only metadata and Unicode audit. No image pixels changed."""
from pathlib import Path
import urllib.request, json, base64
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'output/playwright/world-v1-vfx'
def call(route,data=None):
    request=urllib.request.Request('http://127.0.0.1:8765/'+route,data=None if data is None else json.dumps(data).encode(),headers={'Content-Type':'application/json'})
    return json.loads(urllib.request.urlopen(request,timeout=30).read())
health=call('health');capabilities=call('capabilities')
report={'health':health,'capabilities':capabilities,'inspections':[],'limits':['No Layer B, pixel removal or provenance claims about authorship.','Blend/GLB and this WebM are not supported metadata-cleaning containers; unknown is not a clean certification. Ordinary Blender/glTF generator and source credits retained.']}
paths=[ROOT/'assets/production/world-v1/vfx/README.md',ROOT/'dev/world-v1-vfx/index.html']
browser=json.loads((OUT/'browser-verification.json').read_text(encoding='utf-8-sig'))
paths.extend(ROOT/p for p in browser['screenshots'])
paths.extend(OUT.glob('*.webm'))
for path in paths:
    result=call('inspect',{'file':base64.b64encode(path.read_bytes()).decode(),'name':'input'+path.suffix})
    report['inspections'].append({'path':path.relative_to(ROOT).as_posix(),**result})
(OUT/'delivery-hygiene.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps([{'path':r['path'],'kind':r.get('kind'),'verdict':r.get('suspicious',{}).get('verdict')}for r in report['inspections']],ensure_ascii=False))
