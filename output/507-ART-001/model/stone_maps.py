"""Author repeating, metre-scaled limestone and honed trim texture fields."""
from pathlib import Path
import numpy as np
import OpenImageIO as oiio

def make(folder, size=1024):
    y,x=np.mgrid[0:size,0:size].astype(float)/size
    y=1-y
    rng=np.random.default_rng(507)
    pore=rng.random((size,size))
    def harmonics(freq,count):
        out=np.zeros_like(x)
        for _ in range(count):
            u,v=rng.integers(-freq,freq+1,2)
            if not (u or v): u=1
            out+=np.sin(2*np.pi*(u*x+v*y+rng.random()))/count**.5
        return out
    haze=harmonics(5,8); sand=harmonics(31,12); nib=harmonics(65,6)
    sediment=np.sin(2*np.pi*(3*x+12*y+.11*haze+.1*sand))
    fossils=np.exp(-((sediment-.96)/.035)**2)*np.maximum(0,haze)*.5
    def save(name,data):
        out=oiio.ImageOutput.create(str(folder/name))
        image=np.ascontiguousarray(np.clip(data,0,255).astype('uint8'))
        if image.ndim==2:image=image[:,:,None]
        out.open(str(folder/name),oiio.ImageSpec(size,size,image.shape[2],oiio.UINT8))
        out.write_image(image);out.close()
    for kind in ('Ashlar','Honed','Vault','Slate','SilverSlate'):
        course_y=y*8+.012*haze+.008*nib
        row=np.floor(course_y).astype('int')%8
        rows=np.arange(8)
        split=(x*4+.5*(row%2)+.12*np.sin(np.pi*row/2)+.014*haze+.008*nib)
        col=np.floor(split).astype('int')%4
        bx=(split%1); by=course_y%1
        d=np.minimum(np.minimum(bx,1-bx)/4,np.minimum(by,1-by)/8)*4
        chipped=np.maximum(0,nib+.5*sand)
        face=np.clip((d-.002-chipped*.0039)/.012,0,1)
        block=rng.normal(0,7,(8,4))[row,col]
        if kind in ('Honed','Vault'): face=np.ones_like(x);block=np.zeros_like(x)
        grain=4.4*haze+2.85*sand+1.65*nib+4.4*(pore-.5)-6.5*fossils
        salt=np.maximum(0,.85*haze+.43*sand-.58)*5
        grain+=salt-2.2*np.maximum(0,-.75*haze-.42*nib-.7)
        base=np.array([188,169,143]) if kind=='Ashlar' else np.array([202,181,152])
        if kind=='Vault':base=np.array([149,125,99])
        if kind=='Slate':base=np.array([61,83,102])
        if kind=='SilverSlate':base=np.array([109,130,143])
        pigmentation=(base+grain[:,:,None]+block[:,:,None]) *face[:,:,None]+((base*.84)+grain[:,:,None]*1.1)*(1-face[:,:,None])
        height=face*.006 + sand*.00061+nib*.00021-(pore>.983)*.00095
        step=4/size
        dx=(np.roll(height,-1,1)-np.roll(height,1,1))/(2*step)
        dy=(np.roll(height,1,0)-np.roll(height,-1,0))/(2*step)
        normal=np.stack((-dx,-dy,np.ones_like(dx)),2)
        normal/=np.linalg.norm(normal,axis=2)[:,:,None]
        rough=np.clip(.66+(.19*(1-face))+.037*sand+.01*nib+.025*block/5,.54,.95)
        if kind in ('Slate','SilverSlate'):
            # Hand-laid overlapping slate courses, fissile grain following the roof pitch.
            edge=np.exp(-28*by); pigmentation*= (1-.20*edge)[:,:,None];rough=np.clip(rough-.13,.34,.88)
        if kind=='Ashlar':
            fox=np.clip(.55*haze+.22*sand-.35,0,1)
            pigmentation[:,:,0]+=3.1*fox; pigmentation[:,:,2]-=4.8*fox
        save(kind+'-color.png',pigmentation)
        save(kind+'-normal.png',(normal*.5+.5)*255)
        save(kind+'-roughness.png',rough*255)

