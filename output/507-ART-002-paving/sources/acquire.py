"""Acquire only the two shortlisted stone materials, from Poly Haven's CC0 asset CDN."""
from pathlib import Path
import urllib.request, hashlib, json, concurrent.futures
from datetime import datetime, timezone, timedelta

root = Path(__file__).resolve().parent
headers = {'User-Agent': 'TwilightPark/1.0'}
def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as data:
        return data.read()

def material(asset):
    api = 'https://api.polyhaven.com/'
    listing = json.loads(fetch(api+'files/'+asset))
    info = json.loads(fetch(api+'info/'+asset))
    directory=root/asset
    directory.mkdir(exist_ok=True)
    record={'id':asset, 'product':'https://polyhaven.com/a/'+asset, 'authors':info.get('authors'),
            'price':0, 'access':'anonymous', 'license':'CC0-1.0', 'licenseURL':'https://polyhaven.com/license',
            'restrictions':'Downloaded asset channels may be used commercially and adapted. Official site renders are separate and excluded.',
            'physicalTileMetres':[round(v/1000,3) for v in info['dimensions'][:2]],
            'retrieved':datetime.now(timezone(timedelta(hours=8))).isoformat(), 'files':{}}
    for logical, key, extension in [('basecolor','Diffuse','jpg'),('normal','nor_gl','png'),('roughness','Rough','jpg')]:
        key=next(k for k in listing if k.lower()==key.lower())
        file=listing[key]['2k'][extension]
        path=directory/(logical+'.'+extension)
        data=path.read_bytes() if path.exists() else fetch(file['url'])
        assert hashlib.md5(data).hexdigest()==file['md5']
        path.write_bytes(data)
        record['files'][logical]={'path':path.name,'bytes':len(data),'md5':file['md5'],
                                  'sha256':hashlib.sha256(data).hexdigest(),'url':file['url'],'pixels':[2048,2048]}
    (directory/'source.json').write_text(json.dumps(record,indent=2),encoding='utf8')
    print(asset,record['physicalTileMetres'])
if __name__=='__main__':
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        list(pool.map(material,['granite_tile_03','slab_tiles']))
