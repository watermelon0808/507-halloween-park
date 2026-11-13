"""Fetch verified CC0 photo PBR maps only from the official Poly Haven API."""
import concurrent.futures,hashlib,json,shutil,urllib.request,datetime
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/entrance-lake-v2/textures';OUT.mkdir(parents=True,exist_ok=True)
SOURCES={'stone':'old_sandstone_02','wood':'wood_planks','slate':'roof_slates_02','bark':'bark_brown_02','soil':'brown_mud_leaves_01','paving':'cobblestone_floor_001'}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Class507-asset-review/1.0'}),timeout=90)as r:return r.read()
def source(item):
    key,asset=item;files=json.loads(get('https://api.polyhaven.com/files/'+asset));info=json.loads(get('https://api.polyhaven.com/info/'+asset));records=[]
    roles=[('color',['Diffuse','diff']),('roughness',['Rough','rough']),('normal',['nor_gl'])]
    if key=='paving':roles.append(('height',['Displacement']))
    for suffix,names in roles:
        node=next(files[n]for n in names if n in files)['2k']['jpg'];assert node['url'].startswith('https://dl.polyhaven.org/')
        target=OUT/(key+'-'+suffix+'.jpg');data=target.read_bytes()if target.exists()else b''
        if hashlib.md5(data).hexdigest()!=node['md5']:
            if data:
                old=OUT/'initial-1k';old.mkdir(exist_ok=True);shutil.copyfile(target,old/target.name)
            data=get(node['url']);target.write_bytes(data)
        assert hashlib.md5(data).hexdigest()==node['md5'];assert len(data)==node['size']
        if not target.exists():target.write_bytes(data)
        records.append({'path':target.relative_to(ROOT).as_posix(),'url':node['url'],'bytes':len(data),'md5':node['md5'],'sha256':hashlib.sha256(data).hexdigest(),'role':suffix})
    return {'key':key,'asset':asset,'name':info.get('name'),'authors':info.get('authors'),'officialScale':info.get('scale'),'page':'https://polyhaven.com/a/'+asset,'license':'CC0','licensePage':'https://polyhaven.com/license','resolution':'2k','files':records}
with concurrent.futures.ThreadPoolExecutor(max_workers=5)as pool:records=list(pool.map(source,SOURCES.items()))
report={'downloadedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sources':records,'allDownloadedMd5Verified':True,'existingRuntimeFilesChanged':False}
(OUT/'sources.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
lines=['# Entrance/lake V2 surface sources','','Official CC0 photo textures; source authors and licenses are preserved. New scene geometry is authored locally in Blender.','']
for row in records:lines.append('- '+row['key']+': ['+row['asset']+']('+row['page']+'), '+', '.join(row['authors'])+', CC0, '+row['resolution']+'.')
lines+=['','Color maps are sRGB. OpenGL normals and roughness maps use Non-Color. Downloaded 2K JPEGs are verified against official API MD5 and byte counts; SHA-256 is in sources.json. Existing runtime assets were not changed.']
(OUT/'README.md').write_text('\n'.join(lines)+'\n',encoding='utf-8');print(json.dumps({'sets':len(records),'files':sum(len(r['files'])for r in records),'allMd5Verified':True}),flush=True)
