"""Rebuild source inputs exactly as documented in sources.json. Requires Python, Pillow, NumPy, and repo Node modules."""
from pathlib import Path
import concurrent.futures, hashlib, json, tempfile, urllib.request, time, subprocess
import numpy as np
from PIL import Image, ImageFilter
O=Path(__file__).resolve().parent
D=Path(tempfile.gettempdir())/'507-art003-sources-trees'
D.mkdir(exist_ok=True)
catalog=json.loads((O/'sources.json').read_text(encoding='utf8'))
def fetch(record):
    p=D/record['file'];p.parent.mkdir(exist_ok=True,parents=True)
    if p.is_file() and hashlib.sha256(p.read_bytes()).hexdigest()==record['sha256']:return
    chunk=4*1024*1024
    def download(start):
        last=min(record['bytes'],start+chunk)-1
        headers={'User-Agent':'507-TwilightPark-Art/1.0 (independent theme park asset study)'}
        url=record['url']
        if record['bytes']>chunk:
            headers['Range']=f'bytes={start}-{last}'
            url+='?art003seg='+str(start)
        for i in range(5):
            try:
                with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=60) as resp:data=resp.read()
                assert len(data)==last-start+1
                return data
            except Exception:
                if i==4:raise
                time.sleep(2**i)
    with concurrent.futures.ThreadPoolExecutor(4) as e:
        data=b''.join(e.map(download,range(0,record['bytes'],chunk)))
    assert hashlib.sha256(data).hexdigest()==record['sha256']
    p.write_bytes(data)
for tree in catalog:
    for f in tree['sources']: fetch(f)
subprocess.run(['node','--max-old-space-size=6144',str(O/'simplify.mjs'),*[r['id'] for r in catalog]],check=True)
IDS=[r['id'] for r in catalog]
def meta(k):return json.loads((D/(k+'.gltf')).read_bytes())
from PIL import Image, ImageFilter
import numpy as np
for k in IDS:
 folder=D/k/'textures'
 src=Image.open(folder/(k+'_leaves_diff_1k.jpg')).convert('RGB')
 arr=np.asarray(Image.open(folder/'alpha.png'))
 if arr.ndim==3:arr=arr[:,:,0]
 if arr.dtype==np.uint16 or arr.max()>255:arr=(arr/257).astype('uint8')
 a=Image.fromarray(arr.astype('uint8'))
 a=a.filter(ImageFilter.MaxFilter(3)) if k=='jacaranda_tree' else a
 # Replicate edge colours one texel beyond the visible silhouette to protect filtered mip levels.
 colour=Image.composite(src,src.filter(ImageFilter.MaxFilter(5)),a)
 colour.putalpha(a);colour.save(folder/'leaf-atlas.png',optimize=True)
 j=meta(k);outdir=D/k/'runtime-textures';outdir.mkdir(exist_ok=True)
 selected=json.loads((D/k/'selected.gltf').read_text())
 for image in selected['images']:
  name=Path(image['uri']).name
  if name=='leaf-atlas.png':continue
  im=Image.open(folder/name).convert('RGB')
  size=768 if '_diff_' in name and not 'branch' in name else 512
  im.thumbnail((size,size),Image.Resampling.LANCZOS);im.save(outdir/name,quality=88 if '_diff_' in name else 85,subsampling=0)
  image['uri']='runtime-textures/'+name
 (D/k/'ready.gltf').write_text(json.dumps(selected))
