"""Paint original texture maps directly in the UV layouts of the portrait."""
import math, struct, zlib
from pathlib import Path
import numpy as np


def png(path, rgb):
    array = np.ascontiguousarray(np.clip(rgb, 0, 255).astype('uint8')[::-1])
    h, w, channels = array.shape
    def chunk(tag, payload):
        return struct.pack('>I', len(payload)) + tag + payload + struct.pack('>I', zlib.crc32(tag + payload))
    raw = b''.join(b'\0' + row.tobytes() for row in array)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w,h,8,6 if channels==4 else 2,0,0,0)) + chunk(b'IDAT',zlib.compress(raw, 5)) + chunk(b'IEND', b''))


def paint(folder):
    folder = Path(folder)
    folder.mkdir(exist_ok=True, parents=True)
    rng = np.random.default_rng(50719)
    def grid(n):
        q=(np.arange(n,dtype='float32')+.5)/n
        return np.meshgrid(q,q)
    def soften(val):
        t=np.clip(val,0,1)
        return t*t*(3-2*t)
    u,v=grid(1024); x=(u-.5)*.2; ax=np.abs(x); z=1.295+v*.30
    def gg(cx,cz,wx,wz):
        return np.exp(-((ax-cx)/wx)**2-((z-cz)/wz)**2)
    def glaze(rgb, shade, mask):
        rgb+= (np.array(shade)-rgb)*np.clip(mask,0,1)[...,None]
    skin=np.zeros((*u.shape,3), dtype='float32')+[190,147,123]
    broad=np.sin(41*u+np.cos(19*v))*np.cos(33*v)+.45*np.cos(86*u+53*v)
    micro=rng.normal(0,.65,u.shape)
    skin+=((broad*.75+micro)[...,None])*[1.6,1,.8]
    glaze(skin,[204,139,129],.41*gg(.044,1.442,.025,.023)+.42*gg(0,1.433,.018,.010))
    glaze(skin,[156,105,99],.22*gg(.031,1.456,.022,.0075)+.17*gg(.035,1.479,.022,.008))
    glaze(skin,[213,151,135],.55*gg(.081,1.454,.012,.032))
    # Subtle nose-side pigmentation, lacrimal colour and philtrum.
    glaze(skin,[173,106,97],.32*gg(.012,1.432,.004,.009)+.27*gg(.016,1.464,.005,.004))
    for i in range(102):
        xx=rng.uniform(-.063,.063); zz=rng.uniform(1.432,1.455)
        f=math.exp(-((abs(xx)-.039)/.026)**2)
        rr=rng.uniform(.00015,.0006)
        a=np.exp(-((x-xx)/rr)**2-((z-zz)/(rr*.79))**2)*f*rng.uniform(.07,.19)
        glaze(skin,[129,78,63],a)
    # Vermilion border follows the actual lip seam sampled from the mesh.
    line=1.40845+.0035*np.minimum(1,(ax/.025)**1.4)+.0004*np.sin(x*100)
    half=np.minimum(1,ax/.027)
    upper=.0043*(1-half**1.6)+.00085*np.exp(-((ax-.006)/.004)**2)
    lower=.0073*(1-half**1.5)
    edge=np.where(z>line, upper-(z-line), lower-(line-z))
    lips=soften((edge+.00055)/.0015)*soften((.027-ax)/.003)
    glaze(skin,[160,88,86],lips*.60)
    glaze(skin,[196,106,106],lips*.41*soften((line-z)/.004))
    rough=143 + broad*3 + micro*2 - 14*gg(0,1.442,.018,.025) - 15*lips
    # Brows grow from a raised medial cluster into short, tapered lateral tails.
    t=np.clip((ax-.011)/.048,0,1)
    arc=1.483+.0068*np.sin(t*math.pi*.96)-.0033*t+ .00048*np.sign(x)
    width=.0034*(.38+.62*np.sin(math.pi*(t*.84+.11))**.55)*(1-.45*t)
    dist=(z-arc)/width
    envelope=soften((ax-.010)/.004)*soften((.059-ax)/.006)*np.exp(-np.abs(dist)**3.6)
    fiber=(.5+.5*np.cos((ax-(z-arc)*(.28+1.8*t))*9750 + 1.8*np.sin(ax*1500)+.5*np.sin(z*943)))**1.1
    glaze(skin,[64,42,34],envelope*(.39+.48*fiber))
    # Subdued, healed, broken line in the project-confirmed forehead region.
    points=[(-.018,1.531),(-.012,1.520),(-.017,1.522),(-.014,1.514)]
    for (x1,z1),(x2,z2) in zip(points,points[1:]):
        dx=x2-x1;dz=z2-z1
        q=np.clip(((x-x1)*dx+(z-z1)*dz)/(dx*dx+dz*dz),0,1)
        d=((x-x1-q*dx)**2+(z-z1-q*dz)**2)**.5
        glaze(skin,[151,90,81],np.exp(-(d/.00045)**2)*.45)
    png(folder/'portrait-skin-color.png',skin)
    png(folder/'portrait-skin-roughness.png',np.repeat(rough[...,None],3,axis=2))
    height=rng.normal(0,.13,u.shape)
    height+=(np.cos(u*2300+2*np.sin(v*700))*np.sin(v*1300))*.07
    dy,dx=np.gradient(height)
    normal=np.dstack((-dx,-dy,np.ones_like(dx)))
    normal/=np.linalg.norm(normal,axis=2,keepdims=True)
    png(folder/'portrait-skin-normal.png',(normal*.5+.5)*255)
    u,v=grid(512);dx=u-.5;dy=v-.5;r=np.hypot(dx,dy)*2;angle=np.arctan2(dy,dx)
    pupil=soften((r-.303)/.03);limb=1-soften((r-.79)/.20)
    ray=.55*np.sin(angle*57+4*np.sin(r*17)+1.3*np.cos(13*angle))+.30*np.sin(angle*103-7*r)+.15*np.cos(angle*177+2*np.cos(18*r))
    iris=np.zeros((*r.shape,3))+[15,23,27]
    blue=np.zeros_like(iris)+[78,95,96]
    blue+=ray[...,None]*[17,20,20]
    glaze(blue,[112,100,69],np.exp(-((r-.48)/.13)**2)*(.43+.23*ray))
    glaze(iris,blue,pupil*limb);glaze(iris,[11,13,14],1-pupil)
    png(folder/'portrait-iris.png',iris)
    u,v=grid(1024)
    # Four independently layered groups of dark brown fibres laid along U.
    lane=(u*4).astype(int); a=(u*4)%1
    warped=a+.022*np.sin(v*6.2+lane*1.76)+.008*np.sin(v*14.2+lane*.8)
    s=np.zeros_like(a)
    for w,k,p in [(0.46,87,1.4),(.28,151,2.6),(.16,222,.8),(.1,31,.9)]:
        s+=w*np.sin(warped*k*math.tau+p*np.sin(warped*38+lane*2)+.28*np.sin(v*12))
    bundles=(np.cos(warped*31+np.cos(v*7))+.48*np.cos(warped*67-v*4))*.5
    color=np.zeros((*a.shape,3))+[49,34,26]
    color+=s[...,None]*[23,19,15]+bundles[...,None]*[10,8,6]+lane[...,None]*[1.1,.8,.5]
    edge=np.minimum(a,1-a)
    outline=.024+.026*(.5+.5*np.cos(v*15+lane))
    alpha=soften((edge-outline+(s*.026))/ .022)
    tip=1-(.037+.105*(.5+.5*np.sin(warped*29+lane))+.031*np.sin(warped*81))*(1-.32*s)
    alpha*=soften((tip-v)/.024)
    disarray=.5+.5*np.sin(warped*13*math.tau+1.6*np.sin(warped*27+v*.5)+.82*np.cos(v*4.4))
    border=soften((.30-edge)/.22)
    open_tip=soften((v-.63)/.26)
    separations=soften((disarray+.09*(s+.6)-(.15+.20*v+.12*lane/3))/.30)
    alpha*=1-(1-separations)*np.where(lane==0,.18,.35+.63*np.maximum(border,open_tip))
    png(folder/'portrait-hair-rgba.png',np.dstack((color,alpha*255)))
    n=np.dstack((.10*np.cos(warped*87*math.tau+1.4*np.sin(warped*38)),.015*np.sin(v*12),np.ones_like(v)))
    n/=np.linalg.norm(n,axis=2,keepdims=True)
    png(folder/'portrait-hair-normal.png',(n*.5+.5)*255)
