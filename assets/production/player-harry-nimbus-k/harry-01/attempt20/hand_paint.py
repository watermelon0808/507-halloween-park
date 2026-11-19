"""Paint the hand's dorsal, palmar, keratin and cuticular tissue into its cylindrical finger charts."""
from pathlib import Path
import numpy as np
from PIL import Image

def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3.-2.*t)

def paint(folder):
    w,h=1536,768
    u,v=np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h)
    col=np.floor(u*6).astype(int)
    a=(u*6-col-.5)*2*np.pi
    t=(v-.74)/.19
    palmar=smooth((-np.cos(a)+.3)/1.20)
    dorsal=smooth((np.cos(a)+.05)/.95)
    rng=np.random.default_rng(2007)
    def noise(x,y):
        ar=rng.normal(0,1,(y,x)).astype('float32')
        return np.asarray(Image.fromarray(ar).resize((w,h),Image.Resampling.BICUBIC))
    coarse=noise(95,51);fine=noise(487,210)
    base=np.zeros((h,w,3),dtype='float32')+[185,137,112]
    base+=(.97*coarse+.58*fine)[...,None]*[1.35,1.1,.93]
    def tint(color,mask):
        base[:]+=(np.asarray(color)-base)*np.clip(mask,0,1)[...,None]
    digits=col<5
    tint([199,145,128],.54*palmar*digits)
    tint([186,117,103],.38*palmar*np.exp(-((t-.63)/.75)**2)*digits)
    tint([158,103,86],.27*np.exp(-((t+.04)/.20)**2)*dorsal*digits)
    # Flexural skin at DIP and PIP, with two fine interrupted folds at each joint.
    height=.038*coarse+.060*fine
    for ax,dep in [(-.12,.32),(-.30,.14),(-1.44,.25),(-1.66,.13)]:
        c=t-ax-.10*np.cos(a*1.6)-.025*np.sin(a*7+col)
        crease=np.exp(-(c/.039)**2)*np.maximum(palmar,.60*dorsal)*digits
        tint([134,86,68],dep*crease)
        height-=.26*crease
    nails=np.array([.99,.73,.76,.71,.66])[np.minimum(col,4)]
    length=np.array([1.43,.72,.68,.70,.69])[np.minimum(col,4)]
    # A softly squared free edge and a rounder proximal lunula.
    centre=np.where(col==0,.16,.55)
    pos=(t-centre)/length*2
    power=np.where(pos>0,3.8,2.3)
    ell=(np.abs(a/nails)**power + np.abs(pos)**power)**(1/power)
    nail=smooth((1.028-ell)/.075)*digits
    tint([148,92,82],.25*np.exp(-((ell-1.045)/.085)**2)*digits)
    tint([192,139,131],.95*nail)
    tint([218,177,162],.62*nail*smooth((pos-.68)/.14))
    moon=np.maximum(0,1-(a/(.77*nails))**2)
    tint([209,160,149],.55*nail*smooth((-.60+moon*.20-pos)/.27))
    height+=.55*(1-np.minimum(1,ell)**3)*nail
    height-=.48*np.exp(-((ell-1.013)/.054)**2)*digits
    ridge=np.sin(a*85+col*3.8+1.6*np.sin(t*2.48))
    base+=.44*(nail*ridge)[...,None]
    # Guard against asymmetric UV overlap bleeding into the wrist chart.
    palm=(col==5)
    tint([199,143,127],.38*palm*palmar)
    rough=147+3*coarse+2*fine-13*palmar-29*nail
    dy,dx=np.gradient(height)
    norm=np.dstack((-dx*.82,-dy*.82,np.ones_like(dx)))
    norm/=np.linalg.norm(norm,axis=2,keepdims=True)
    def write(name,ary):
        Image.fromarray(np.clip(ary[::-1],0,255).astype('uint8')).save(folder/name,optimize=True)
    write('hands-tissue.png',base)
    write('hands-surface.png',rough)
    write('hands-relief.png',(norm*.5+.5)*255)

if __name__=='__main__':
    paint(Path(__file__).resolve().parent/'textures')
