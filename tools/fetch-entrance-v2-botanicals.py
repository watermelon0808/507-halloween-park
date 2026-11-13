"""Official CC0 botanical source downloads, verified before Blender authoring."""
import urllib.request,concurrent.futures,json,hashlib,datetime
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/entrance-lake-v2/third-party';OUT.mkdir(parents=True,exist_ok=True)
IDS=['periwinkle_plant','shrub_03','fern_02','fir_tree_01']
def get(url):
    assert url.startswith(('https://api.polyhaven.com/','https://dl.polyhaven.org/'))
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Class507-Blender-art-review/1.0'}),timeout=120)as r:return r.read()
def load(asset):
    files=json.loads(get('https://api.polyhaven.com/files/'+asset));info=json.loads(get('https://api.polyhaven.com/info/'+asset));node=files['blend']['2k']['blend'];folder=OUT/asset;folder.mkdir(exist_ok=True)
    requests=[(asset+'.blend',node)]+list(node.get('include',{}).items())
    def download(item):
        name,record=item;target=(folder/name).resolve();assert target.is_relative_to(folder.resolve()),(asset,name,str(target),str(folder.resolve()));target.parent.mkdir(parents=True,exist_ok=True)
        data=target.read_bytes()if target.exists()else get(record['url']);assert len(data)==record['size'];assert hashlib.md5(data).hexdigest()==record['md5']
        if not target.exists():target.write_bytes(data)
        return {'path':target.relative_to(ROOT).as_posix(),'url':record['url'],'bytes':len(data),'md5':record['md5'],'sha256':hashlib.sha256(data).hexdigest()}
    with concurrent.futures.ThreadPoolExecutor(max_workers=6)as pool:downloads=list(pool.map(download,requests))
    return {'id':asset,'name':info.get('name'),'authors':info.get('authors'),'page':'https://polyhaven.com/a/'+asset,'license':'CC0','licensePage':'https://polyhaven.com/license','editableSource':(folder/(asset+'.blend')).relative_to(ROOT).as_posix(),'files':downloads}
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as pool:assets=list(pool.map(load,IDS))
report={'downloadedAtUTC':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source':'Official Poly Haven API','assets':assets,'allMd5Verified':True,'gameFilesChanged':False,'authorshipScope':'Licensed botanical source meshes/textures, not claimed as original. Blender placement and artistic adaptation will be recorded separately.'}
(OUT/'sources.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
lines=['# Licensed botanical sources','','CC0 sources used inside the Blender scene; not claimed as original meshes.','']
for a in assets:lines.append('- ['+a['name']+']('+a['page']+'), '+', '.join(a['authors'])+', CC0. All source files verified against official MD5 and byte counts.')
(OUT/'README.md').write_text('\n'.join(lines)+'\n',encoding='utf-8');print(json.dumps({'verifiedAssets':len(assets),'files':sum(len(a['files'])for a in assets),'bytes':sum(f['bytes']for a in assets for f in a['files'])}),flush=True)
