"""R1 finish baker. Run with numpy and Pillow. Image coordinates are top-left, OpenGL normals."""
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[1] / '507-ART-001-material-study/source/white_sandstone_blocks_02'
OUT = HERE / 'textures'
OUT.mkdir(exist_ok=True)
STEM = 'white_sandstone_blocks_02_'
source = json.loads((SOURCE / 'source.json').read_text(encoding='utf8'))
for item in source['channels']:
    path = SOURCE / item['url'].split('/')[-1]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == item['sha256']
def read(channel):
    return np.asarray(Image.open(SOURCE / (STEM + channel + '_1k.png')).convert('RGB'), dtype=np.float32)
color, normal, rough = [read(channel) for channel in ['diff', 'nor_gl', 'rough']]
# Crops taken only on intact slab interiors of the actual public-domain scan. Coordinates
# indexed on its 420px contact print, converted back to its full 1024px scan for sampling.
patches = np.array([(9,10,103,31),(128,11,217,30),(319,10,345,29),
    (89,44,153,66),(181,43,244,62),(283,44,346,58),
    (57,89,108,108),(132,85,214,104),(253,86,292,104),(336,87,384,108),
    (58,130,91,156),(120,127,226,150),(257,129,334,151),
    (14,174,69,196),(172,171,221,193),(252,170,318,196),
    (69,219,124,234),(152,217,198,235),(248,217,278,233),
    (73,288,150,302),(185,285,262,302),(32,324,120,343),
    (157,322,214,342),(248,320,296,343),(135,359,204,379)], float) * (1024/420)

def sample(img, x, y):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
    dx, dy = (x-xi)[...,None], (y-yi)[...,None]
    return ((1-dy)*((1-dx)*img[yi,xi]+dx*img[yi,xi+1])
            +dy*((1-dx)*img[yi+1,xi]+dx*img[yi+1,xi+1]))

def save_maps(key, col, slope_x, slope_y, rgh):
    den = np.sqrt(slope_x*slope_x+slope_y*slope_y+1)
    normals = np.dstack([slope_x/den, slope_y/den, 1/den])*127.5+127.5
    Image.fromarray(np.uint8(np.clip(col,0,255))).save(OUT/(key+'-color.jpg'),quality=94,subsampling=0)
    Image.fromarray(np.uint8(np.clip(normals,0,255))).save(OUT/(key+'-normal.png'),optimize=True)
    Image.fromarray(np.uint8(np.clip(rgh,0,255))).save(OUT/(key+'-roughness.png'),optimize=True)

def quarry(trim=False):
    size = 1024 if trim else 1536
    rows = 5 if trim else 12
    y,x = (a.astype(np.float32)+.5 for a in np.indices((size,size)))
    rng = np.random.default_rng(1453 if trim else 9917)
    c = np.zeros((size,size,3)); nx=np.zeros_like(x); ny=nx.copy(); r=nx.copy(); height=nx.copy()
    heights = rng.uniform(.78,1.22,rows); heights*=size/heights.sum()
    starts = np.r_[0,heights.cumsum()]
    for row in range(rows):
        count = 4 if trim else rng.integers(5,8)
        widths=rng.uniform(.68,1.34,count); widths*=size/widths.sum()
        edges=np.r_[0,widths.cumsum()]
        offset=rng.uniform(.1,.85)*widths.mean()
        for col in range(count):
            tx=(x-offset-edges[col])%size
            ty=y-starts[row]
            mask=(tx<widths[col])&(ty>=0)&(ty<heights[row])
            fx,fy=tx[mask]/widths[col],ty[mask]/heights[row]
            x0,y0,x1,y1=patches[rng.integers(len(patches))]
            flipx,flipy=rng.choice([-1,1],size=2)
            xx=x0+(fx if flipx>0 else 1-fx)*(x1-x0)
            yy=y0+(fy if flipy>0 else 1-fy)*(y1-y0)
            cc,nn,rr=sample(color,xx,yy),sample(normal,xx,yy),sample(rough,xx,yy)[:,0]
            # Distinct stone beds, warm fossil-mineral tones; never place scanned mortar inside a cut block.
            grain=cc-cc.mean(axis=0)*.65-np.array([183,167,144])*.35
            body=np.array([195,177,151]) if trim else np.array([181,163,139])
            bed=rng.uniform(-3.9,3.9) if not trim else 0
            surface=body + grain*(.40 if trim else .66) + bed*np.array([.67,.89,1.1])
            dd=np.minimum(np.minimum(fx,1-fx)*widths[col],np.minimum(fy,1-fy)*heights[row])
            grainlum=grain.mean(axis=-1)
            if trim:
                # Crossfade trim crop boundaries to a common honed face, no fictitious masonry beds.
                blend=np.clip(dd/11,0,1)
                surface=body+(surface-body)*blend[:,None]
                nx[mask]=((nn[:,0]-127.5)/126)*flipx*.25*blend
                ny[mask]=((nn[:,1]-127.5)/126)*flipy*.25*blend
                r[mask]=166+((rr-180)*.21+grainlum*.14)*blend
            else:
                margin=np.clip((dd-.48-np.clip(-grainlum/35,0,1)*.85)/1.62,0,1)
                # Grayer bedding and tooling relief mainly within a few millimetres of the joint.
                patina=np.exp(-dd/6.1)*np.clip((15-grainlum)/32,.1,.9)
                cbed=np.array([147,136,120])+grain*.16
                surface=(surface*(1-patina[:,None]*.07))*margin[:,None]+cbed*(1-margin[:,None])
                height[mask]=margin
                nx[mask]=(nn[:,0]-127.5)/126*flipx*.43*margin
                ny[mask]=(nn[:,1]-127.5)/126*flipy*.43*margin
                r[mask]=181+(rr-179)*.45 + (1-margin)*14 + bed
            c[mask]=surface
    nx-=.43*(np.roll(height,-1,1)-np.roll(height,1,1))
    ny+=.43*(np.roll(height,-1,0)-np.roll(height,1,0))
    save_maps('Cut' if trim else 'Ashlar',c,nx,ny,r)

def slate(variant):
    size=768
    y,x=(a.astype(np.float32)+.5 for a in np.indices((size,size)))
    rng=np.random.default_rng(5307+variant)
    c=np.zeros((size,size,3)); height=np.zeros_like(x); roughness=height.copy()
    for row in range(8):
        h=size/8
        count=int(rng.integers(7,10)); widths=rng.uniform(.80,1.24,count); widths*=size/widths.sum()
        edges=np.r_[0,widths.cumsum()]
        for j in range(count):
            px=(x-edges[j]-(.48 if row%2 else .02)*widths.mean())%size
            py=y-row*h
            mask=(px<widths[j])&(py>=0)&(py<h)
            u,v=px[mask]/widths[j],py[mask]/h
            # Rock cleavage and the silver damp line develop along each slate, beneath its lap.
            phase=rng.uniform(0,6.28)
            lam=np.sin((u*.82+v*1.72)*22+phase+np.sin(v*11+phase)*.5)
            lam2=np.sin((u*.57+v*.96)*67+phase)
            groove=np.exp(-((u-.24-.09*np.sin(v*4+phase))/.043)**2)*np.maximum(0,v-.3)
            width=widths[j]
            edge=np.minimum(u,1-u)*width
            lip=np.clip((1-v)*h/2.0,0,1)*np.clip(edge/1.36,0,1)
            wet=rng.normal(-1 if variant==0 else 1,4.1)
            charcoal=np.array([60,77,94]) if variant==0 else np.array([62,79,94])
            colorv=charcoal+wet+lam[:,None]*1.3+lam2[:,None]*.8+groove[:,None]*7
            colorv+=np.exp(-v[:,None]*10)*np.array([-6,-6,-5])
            colorv+=np.exp(-(1-v[:,None])*7)*np.array([4,4,3])
            c[mask]=colorv*(.86+.14*lip[:,None])
            height[mask]=lip*(v*.59+.38)+.012*lam+.007*lam2
            roughness[mask]=145+wet*1.4+lam*2+groove*12
    slope_x=-(np.roll(height,-1,1)-np.roll(height,1,1))*.43
    slope_y=(np.roll(height,-1,0)-np.roll(height,1,0))*.43
    save_maps('Slate'+str(variant),c,slope_x,slope_y,roughness)

if __name__=='__main__':
    quarry(False)
    quarry(True)
    slate(0)
    slate(1)
    print('R1 derived finish maps ready')

