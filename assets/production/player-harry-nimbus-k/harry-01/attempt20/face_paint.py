"""Paint the first-year face and eyes into the UVs of the existing rig. No photographic inputs."""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

def smooth(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)

def grid(n):
    p=(np.arange(n,dtype='float32')+.5)/n
    return np.meshgrid(p,p)

def paint(folder):
    folder=Path(folder)
    folder.mkdir(exist_ok=True,parents=True)
    rng=np.random.default_rng(5072008)
    n=1024
    u,v=grid(n)
    x=(u-.5)*.2
    ax=np.abs(x)
    z=1.295+v*.30
    def g(cx,cz,sx,sz):
        return np.exp(-((ax-cx)/sx)**2-((z-cz)/sz)**2)
    def noise(width):
        a=rng.normal(size=(width,width)).astype('float32')
        return np.asarray(Image.fromarray(a).resize((n,n),Image.Resampling.BICUBIC))
    def glaze(rgb,c,alpha):
        rgb+=(np.asarray(c)-rgb)*np.clip(alpha,0,1)[...,None]
    def save(name,data):
        img=Image.fromarray(np.clip(data[::-1],0,255).astype('uint8'))
        img.save(folder/name,optimize=True)
    broad=noise(11)
    medium=noise(40)
    fine=noise(160)
    seed=rng.normal(0,.6,(n,n))
    skin=np.zeros((n,n,3),dtype='float32')+[183,130,103]
    skin+=(1.0*broad+.65*medium+.46*fine+.5*seed)[...,None]*[1.45,1.40,1.20]
    glaze(skin,[194,118,108],.40*g(.047,1.441,.024,.019)+.48*g(.080,1.452,.012,.034))
    glaze(skin,[199,127,110],.48*g(.003,1.434,.017,.011))
    glaze(skin,[131,85,78],.43*g(.034,1.4575,.020,.008)+.37*g(.032,1.480,.023,.009))
    upper_edge=np.interp(ax,[.019,.021,.024,.027,.030,.033,.036,.039,.042,.044],
                            [1.465,1.4657,1.4677,1.4691,1.4695,1.4695,1.4690,1.4683,1.4670,1.4658])
    lower_edge=np.interp(ax,[.019,.021,.024,.028,.032,.036,.039,.042,.044],
                            [1.465,1.4651,1.4636,1.4630,1.4623,1.4623,1.4629,1.4644,1.4658])
    canthus=smooth((ax-.018)/.005)*smooth((.046-ax)/.006)
    glaze(skin,[107,67,60],.72*canthus*np.exp(-((z-upper_edge-.00032)/.0009)**2))
    glaze(skin,[178,100,92],.47*canthus*np.exp(-((z-lower_edge+.00024)/.00071)**2))
    glaze(skin,[131,82,70],.34*canthus*np.exp(-((z-upper_edge-.0032)/.00128)**2))
    glaze(skin,[142,85,80],.43*g(.034,1.4554,.018,.0033))
    glaze(skin,[151,89,82],.28*g(.017,1.457,.004,.005))
    glaze(skin,[160,93,77],.28*g(.012,1.433,.005,.008)+.43*g(.017,1.465,.0053,.004))
    glaze(skin,[169,113,97],.28*g(0,1.421,.004,.006)+.21*g(.028,1.414,.004,.007))
    glaze(skin,[201,151,130],.25*g(.055,1.452,.018,.008)+.22*g(0,1.390,.02,.013))
    # Small irregular melanin spots, concentrated over nose and medial cheeks.
    freckles=Image.new('L',(n,n),0); painter=ImageDraw.Draw(freckles)
    for _ in range(250):
        px=rng.uniform(-.067,.067)
        pz=rng.uniform(1.426,1.462)
        dist=.40+.60*math.exp(-((abs(px)-.035)/.029)**2)*math.exp(-((pz-1.446)/.014)**2)
        sx=(.5+px/.2)*n; sy=(pz-1.295)/.30*n
        rr=rng.uniform(.35,1.75); a=round(dist*rng.uniform(10,58))
        painter.ellipse((sx-rr,sy-rr*.76,sx+rr,sy+rr*.76),fill=a)
    glaze(skin,[119,73,49],np.asarray(freckles.filter(ImageFilter.GaussianBlur(.65)))/255)
    line=1.40845+.0035*np.minimum(1,(ax/.025)**1.4)+.0004*np.sin(x*100)
    t=np.minimum(1,ax/.027)
    upper=.0043*(1-t**1.7)+.00085*np.exp(-((ax-.006)/.004)**2)
    lower=.0072*(1-t**1.5)
    edge=np.where(z>line,upper-(z-line),lower+(z-line))
    lips=smooth((edge+.00055)/.00145)*smooth((.027-ax)/.003)
    glaze(skin,[161,82,79],lips*.77)
    glaze(skin,[185,97,95],lips*.66*smooth((line-z)/.0035))
    glaze(skin,[117,61,60],.25*lips*np.exp(-((z-line)/.00062)**2))
    breaks=np.sin(7000*x+1.2*np.sin(845*x)+310*(z-line))
    skin+=(lips*(1.3*breaks+1.1*fine))[...,None]*[1.1,.67,.52]
    # Match the brow's existing hair-bearing topography. Root hairs grow upright;
    # the body runs outwards, with twice the inclination at the lateral tail.
    t=np.clip((ax-.010)/.049,0,1)
    arc=1.483+.0068*np.sin(t*np.pi*.96)-.0033*t+.00048*np.sign(x)
    wid=.00345*(1-.55*t)+.0006*np.sin(np.pi*t)
    brow=smooth((ax-.009)/.005)*smooth((.060-ax)/.012)*np.exp(-np.abs((z-arc)/wid)**3.35)
    glaze(skin,[59,36,30],brow*(.76+.04*medium))
    fibers=Image.new('L',(n*2,n*2),0); draw=ImageDraw.Draw(fibers)
    def pix(px,pz):
        return ((.5+px/.2)*n*2,(pz-1.295)/.30*n*2)
    for s in (-1,1):
        for _ in range(310):
            t=rng.uniform(.012,.995); xx=.010+.049*t
            zz=1.483+.0068*math.sin(t*math.pi*.96)-.0033*t+.00048*s
            ww=.0035*(1-.54*t)+.0005*math.sin(math.pi*t)
            zz+=rng.uniform(-.91,.66)*ww
            length=rng.uniform(.0025,.0059)*(1-.5*t)
            ddx=length*(.27+1.20*t); ddz=length*(.60-.34*t)+rng.uniform(-.0006,.0006)
            end=math.sin(min(1,t/.11)*math.pi/2)*min(1,(1-t)/.19)
            pts=[pix(s*xx,zz),pix(s*(xx+ddx*.44),zz+ddz*.71),pix(s*(xx+ddx),zz+ddz)]
            draw.line(pts,fill=round(rng.uniform(73,175)*end),width=int(rng.integers(1,3)))
    fib=np.asarray(fibers.resize((n,n),Image.Resampling.LANCZOS))/255
    glaze(skin,[46,30,25],fib*.90)
    # Narrow healed scar falls under the parted fringe.
    for (x1,z1),(x2,z2) in zip([(-.018,1.531),(-.012,1.520),(-.017,1.522)],[(-.012,1.520),(-.017,1.522),(-.014,1.514)]):
        dx=x2-x1; dz=z2-z1
        f=np.clip(((x-x1)*dx+(z-z1)*dz)/(dx*dx+dz*dz),0,1)
        d=np.hypot(x-x1-f*dx,z-z1-f*dz)
        glaze(skin,[147,85,73],.42*np.exp(-(d/.00043)**2))
    save('face20-albedo.png',skin)
    rough=145+1.7*broad+2.2*medium+1.8*fine+1.1*seed
    rough-=20*g(.002,1.441,.021,.025)+15*lips+6*g(.033,1.464,.018,.003)
    rough+=7*brow
    save('face20-roughness.png',rough)
    # Local pore relief is stronger on the lateral nose and forehead, weaker on eyelids.
    height=.12*noise(570)+.12*noise(308)+.09*noise(170)+.028*seed
    pores=(1+.6*g(.016,1.440,.012,.020)-.48*g(.032,1.466,.020,.006))*(1-.83*smooth((ax-.045)/.028))
    height=height*pores+.11*breaks*lips
    zy,xx=np.gradient(height)
    normal=np.dstack((-xx,-zy,np.ones_like(xx)))
    normal/=np.linalg.norm(normal,axis=2,keepdims=True)
    save('face20-normal.png',(normal*.5+.5)*255)
    u,v=grid(512)
    r=2*np.hypot(u-.5,v-.5); a=np.arctan2(v-.5,u-.5)
    fibers=.40*np.sin(73*a+5*np.cos(5*a)+2*np.sin(22*r))+.34*np.sin(111*a-9*r+1.4*np.sin(a*11))+.13*np.cos(181*a+2*np.sin(r*18))+.13*np.sin(27*a+17*r)
    iris=np.zeros((*r.shape,3),dtype='float32')+[59,76,82]
    iris+=fibers[...,None]*[24,27,26]
    glaze(iris,[120,101,67],np.exp(-((r-.535)/.12)**2)*(.51+.21*fibers))
    glaze(iris,[34,45,49],.24*np.exp(-((r-.58-.027*np.sin(17*a))/.024)**2))
    glaze(iris,[22,31,34],smooth((r-.79)/.19))
    glaze(iris,[9,12,14],1-smooth((r-.365)/.033))
    save('face20-iris.png',iris)
    # Albedo across the limbal transition into peripheral conjunctiva.
    phi=u*np.pi*2
    theta=v*np.pi
    rr=np.sin(theta)
    lateral=np.abs(np.cos(phi))*rr
    sclera=np.zeros((*r.shape,3),dtype='float32')+[181,172,164]
    glaze(sclera,[169,123,115],.72*smooth((lateral-.62)/.37))
    glaze(sclera,[143,147,145],.53*np.exp(-((theta-.54)/.12)**2))
    veins=.5+.5*np.sin(phi*37+3*np.sin(theta*18+np.cos(phi*6)))
    glaze(sclera,[138,88,87],.095*smooth((lateral-.65)/.27)*veins**9)
    save('face20-sclera.png',sclera)

if __name__=='__main__':
    paint(Path(__file__).resolve().parent/'textures')
