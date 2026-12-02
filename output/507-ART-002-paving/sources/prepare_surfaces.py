"""Remove photographed tile joints (the review models carry those in geometry); align all PBR channels."""
from pathlib import Path
import json
import numpy as np
from PIL import Image,ImageFilter
here=Path(__file__).resolve().parent
out=here.parent/'model'/'maps'
out.mkdir(exist_ok=True,parents=True)
for id in ('granite_tile_03','slab_tiles'):
    directory=here/id
    rgb=np.array(Image.open(directory/'basecolor.jpg').convert('RGB'))
    h,w=rgb.shape[:2]
    red,green,blue=rgb.astype(np.int16).transpose(2,0,1)
    if id.startswith('granite'):
        yy,xx=np.mgrid[:h,:w]
        joint=(abs((xx/w*3+.5)%1-.5)<.021) | (abs((yy/h*2+.5)%1-.5)<.018)
        target=(169,161,147)
    else:
        joint=(red-blue>16) & (red>green+8)
        target=(107,113,114)
    # Include photographed edge bevels surrounding the source grout.
    joint=np.array(Image.fromarray((joint*255).astype('uint8')).filter(ImageFilter.MaxFilter(11)))>0
    remap=np.arange(h*w,dtype=np.int32).reshape(h,w)
    remain=joint.copy()
    rng=np.random.default_rng(507)
    for dx,dy in rng.integers(-1024,1024,(64,2)):
        if not remain.any(): break
        valid=remain & ~np.roll(joint,(dy,dx),(0,1))
        remap[valid]=np.roll(np.arange(h*w,dtype=np.int32).reshape(h,w),(dy,dx),(0,1))[valid]
        remain[valid]=False
    assert remain.sum()<30
    conf=np.array(Image.fromarray((joint*255).astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype('float32')/255
    def repair(arr):
        if arr.ndim==2: return arr*(1-conf)+arr.reshape(-1)[remap]*conf
        return arr*(1-conf[:,:,None])+arr.reshape(-1,arr.shape[-1])[remap]*conf[:,:,None]
    rgb=repair(rgb).astype('float32')
    avg=rgb.mean((0,1))
    rgb=np.clip(np.array(target)+(rgb-avg)*(.88 if id.startswith('granite') else .95),0,255)
    def shrink(a):
        return Image.fromarray(np.clip(a,0,255).astype('uint8')).resize((1024,1024),Image.Resampling.LANCZOS)
    shrink(rgb).save(out/(id+'-base.jpg'),quality=92,optimize=True,subsampling=0)
    nor=repair(np.array(Image.open(directory/'normal.png').convert('RGB')))
    small=np.array(shrink(nor)).astype('float32')/127.5-1.
    small/=np.maximum(.01,np.linalg.norm(small,axis=2,keepdims=True))
    Image.fromarray(((small*.5+.5)*255).clip(0,255).astype('uint8')).save(out/(id+'-normal.png'),optimize=True)
    raw=repair(np.array(Image.open(directory/'roughness.jpg').convert('L')))/255.
    # Rebase originally polished stone to a dry, fine-honed exterior finish.
    low,high=np.percentile(raw,[3,97])
    normalized=np.clip((raw-low)/max(.01,high-low),0,1)
    rough=(.60+.26*normalized) if id.startswith('granite') else (.54+.32*normalized)
    r=np.array(shrink(rough*255))
    Image.fromarray(np.stack([np.full_like(r,255),r,np.zeros_like(r)],axis=2)).save(out/(id+'-orm.png'),optimize=True)
    print(id, target, 'removed source joints:',round(joint.mean(),4),'dry roughness',np.percentile(rough,[5,95]))
