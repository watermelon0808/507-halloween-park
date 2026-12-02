"""Fetch only the CC0 specimens selected for the entrance. Requires Pillow and numpy.
Run with an explicit source-cache directory outside the evidence package."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import base64, hashlib, json, io, os, sys, time, urllib.request, zipfile
from PIL import Image
ROOT=Path(__file__).resolve().parent
CACHE=Path(sys.argv[1]); CACHE.mkdir(parents=True,exist_ok=True)
def fetch(url):
    for n in range(4):
        try:
            req=urllib.request.Request(url, headers={'User-Agent':'TwilightPark507/asset-review'})
            with urllib.request.urlopen(req,timeout=45) as r: return r.read()
        except OSError:
            if n==3: raise
            time.sleep(2+n)
def file_asset(file,dst):
    dst.parent.mkdir(parents=True,exist_ok=True)
    if not dst.exists() or hashlib.md5(dst.read_bytes()).hexdigest()!=file['md5']:
        dst.write_bytes(fetch(file['url']))
    data=dst.read_bytes(); assert len(data)==file['size'] and hashlib.md5(data).hexdigest()==file['md5']
    return {'path':dst.relative_to(CACHE).as_posix(),'url':file['url'],'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
def model(asset):
    root=CACHE/asset
    api=json.loads(fetch('https://api.polyhaven.com/files/'+asset))
    info=json.loads(fetch('https://api.polyhaven.com/info/'+asset))
    entry=api['gltf']['1k']['gltf']
    src={asset+'.gltf':entry,**entry['include']}
    alpha=api['Alpha']['1k']['png'];src['textures/alpha.png']=alpha
    with ThreadPoolExecutor(max_workers=5) as pool: receipt=list(pool.map(lambda pair:file_asset(pair[1],root/pair[0]),src.items()))
    # glTF exports provide alpha as separate channel. Build a genuine cutout prior to Blender import.
    j=json.loads((root/(asset+'.gltf')).read_bytes())
    i=next(i for i in j['images'] if '_diff_' in i['uri'])
    im=Image.open(root/i['uri']).convert('RGBA')
    im.putalpha(Image.open(root/'textures/alpha.png').convert('L').resize(im.size))
    im.save(root/'textures/albedo-mask.png');i['uri']='textures/albedo-mask.png'
    for m in j['materials']:m.update(alphaMode='MASK',alphaCutoff=.42,doubleSided=True)
    (root/'source.gltf').write_text(json.dumps(j),encoding='utf-8')
    return dict(id=asset,source='https://polyhaven.com/a/'+asset,authors=info['authors'],format='1K glTF 2.0 and separate cutout',license='CC0-1.0',licenseURL='https://polyhaven.com/license',acquired='2026-12-02',rawFiles=receipt)
def lawn():
    uri='https://ambientcg.com/get?file=Grass005_1K-JPG.zip'; f=CACHE/'Grass005_1K-JPG.zip'
    if not f.exists(): f.write_bytes(fetch(uri))
    maps=ROOT/'models';maps.mkdir(exist_ok=True)
    receipt=[]
    with zipfile.ZipFile(f) as z:
        for suffix,new in [('Color','lawn-color'),('NormalGL','lawn-normal'),('Roughness','lawn-roughness')]:
            name=next(n for n in z.namelist() if n.endswith('_'+suffix+'.jpg')); b=z.read(name)
            target=maps/(new+'.jpg');im=Image.open(io.BytesIO(b))
            stream=io.BytesIO();im.save(stream,format='JPEG',quality=94,subsampling=0,xmp=im.info.get('xmp',b''),dpi=im.info.get('dpi',(72,72)))
            target.write_bytes(stream.getvalue())
            receipt.append(dict(sourceEntry=name, sha256=hashlib.sha256(b).hexdigest(),bytes=len(b),
                derivative=target.name,derivativeSHA256=hashlib.sha256(target.read_bytes()).hexdigest(),derivativeBytes=target.stat().st_size,encoding='JPEG Q94 4:4:4, 1024x1024; source XMP preserved'))
    return dict(id='Grass005',source='https://ambientcg.com/view?id=Grass005',acquired='2026-12-02',authors='ambientCG / Lennart Demes',license='CC0-1.0',licenseURL='https://docs.ambientcg.com/license/',format='1K JPG, original commercial-use PBR channels',download=uri,archiveSHA256=hashlib.sha256(f.read_bytes()).hexdigest(),rawFiles=receipt)
if __name__=='__main__':
    with ThreadPoolExecutor(max_workers=3) as p:
        jobs=[p.submit(model,'shrub_02'),p.submit(model,'shrub_sorrel_01'),p.submit(lawn)]
        source=[job.result() for job in jobs]
    for key,asset,author,path in [('gazania','flower_gazania','James Ray Cock and Jenelle van Heerden','garden/flower-gazania-1k.glb'),('grass','grass_medium_01','Rico Cilliers and Rob Tuytel','plant/grass-tuft.glb')]:
        src=ROOT.parent.parent/'507-ART-002/samples'/path
        source.append(dict(id=asset,source='https://polyhaven.com/a/'+asset,authors=author,license='CC0-1.0',licenseURL='https://polyhaven.com/license',format='Prior licensed 1K embedded GLB',obtained='2026-12-02',projectFile=src.name,sha256=hashlib.sha256(src.read_bytes()).hexdigest()))
    (ROOT/'sources.json').write_text(json.dumps(source,indent=2),encoding='utf-8')

