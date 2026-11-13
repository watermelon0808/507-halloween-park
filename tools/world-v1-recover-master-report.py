"""Recover only the JSON report after a completed render's serialization failure.

No Blender scene is opened, appended, saved or rendered by this script.
"""
from pathlib import Path
import ast,json,hashlib,struct,datetime

ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/master';LOG=ROOT/'output/world-v1-master-gpu-build.txt'
def sha(p):
    with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
log=LOG.read_text(encoding='utf-8',errors='replace')
assert 'TypeError: Object of type Collection is not JSON serializable'in log
assert "json.dumps(report,ensure_ascii=False,indent=2)"in log
builder=ROOT/'tools/build-world-v1-master.py';tree=ast.parse(builder.read_text(encoding='utf-8'))
views=next(ast.literal_eval(n.value)for n in tree.body if isinstance(n,ast.Assign)and any(isinstance(t,ast.Name)and t.id=='views'for t in n.targets))
inputs=[]
def source(report_path,collections):
    r=json.loads((ROOT/report_path).read_text(encoding='utf-8'));p=ROOT/r['source'];expected=r.get('sourceSha256',r.get('sourceSHA256'));observed=sha(p)
    assert expected==observed,(p,expected,observed)
    inputs.append({'path':p.relative_to(ROOT).as_posix(),'sha256':observed,'collections':collections,'frozenSourceReport':report_path,'frozenReportSha256':sha(ROOT/report_path)})
source('assets/production/world-v1/terrain/visual-v2-report.json',['WORLD_V1_TERRAIN_BASE','WORLD_V1_TERRAIN_WATER','WORLD_V1_TERRAIN_STRUCTURES'])
source('assets/production/world-v1/landscape/report.json',['WORLD_V1_PUBLIC_LANDSCAPE'])
for id in['common','sky','forest','ocean','underground','academy','ancient','anime']:source('assets/production/world-v1/regions/'+id+'/report.json',['ASSET_W1_REGION_'+id.upper()])
source('assets/production/world-v1/common/rides-layout.json',['ASSET_W1_RIDES'])
rendered=[]
for view in views:
    for night in[False,True]:
        p=OUT/(view+('-night.png'if night else'-day.png'));b=p.read_bytes();assert b[:8]==b'\x89PNG\r\n\x1a\n';width,height=struct.unpack_from('>II',b,16);assert(width,height)==(1600,900)
        assert p.name in log,('Not recorded as saved by original renderer',p)
        rendered.append({'view':view,'night':night,'path':p.relative_to(ROOT).as_posix(),'sha256':sha(p),'width':width,'height':height,'bytes':len(b)})
report={'status':'actual Blender day/night first renders; lighting-v1 and assets under review','source':'assets/production/world-v1/master/world-v1.blend','sha256':sha(OUT/'world-v1.blend'),'inputs':inputs,'views':{id:{'camera':'W1_CAM_'+id,'positionNative':list(v[0]),'targetNative':list(v[1]),'lens':v[2]}for id,v in views.items()},'rendered':rendered,'previewLightingOnly':True,'gameSourceModified':False,'note':'Actual offline Blender renders, not current game screenshots. Same fixed camera for each day/night pair. Night lighting requires the separately authored lighting-v2 revision.','serializationRecovery':{'recoveredAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'reason':'Blender mutates the library collection request list into Collection objects; all renders and final input-SHA checks completed before JSON serialization failed.','renderLog':LOG.relative_to(ROOT).as_posix(),'renderLogSha256':sha(LOG),'beforeHashEvidence':'The original builder reached the final json.dumps call after its for-entry SHA comparison loop. Every current source also matches its frozen source report. Original in-memory hash strings were not recoverable and are not invented here.','checks':{'allTwentySavedInOriginalLog':True,'allTwentyPngDimensionsValid':True,'allCurrentSourcesMatchFrozenReports':True,'noRerender':True,'masterNotRewritten':True}}}
dest=OUT/'report.json';temp=OUT/'report.recovered.tmp';temp.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8');temp.replace(dest)
print(json.dumps({'recovered':True,'images':len(rendered),'inputs':len(inputs),'masterSha256':report['sha256'],'report':str(dest)},ensure_ascii=False))
