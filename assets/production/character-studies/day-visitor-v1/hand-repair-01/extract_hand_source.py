"""Extract the clothed visitor's hand from CC0 MakeHuman system assets (hm08)."""
from pathlib import Path
import sys, json, gzip, zipfile, math, re
from collections import defaultdict
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
root=Path(__file__).resolve().parent
workspace=Path('C:/Users/ROG/Desktop/507')
vendor=workspace/'halloween-park/third-party/mpfb-2.0.18-pilot-20261116'
source=vendor/'evidence/official-makehuman130-base.obj'
dst=root/'hand_source'
dst.mkdir(exist_ok=True)
v=[];uv=[];groups=defaultdict(list);g=None
for line in source.open():
    parts=line.split()
    if not parts:continue
    if parts[0]=='v':v.append(list(map(float,parts[1:4])))
    if parts[0]=='vt':uv.append(list(map(float,parts[1:3])))
    if parts[0]=='g':g=parts[1]
    if parts[0]=='f':groups[g].append([[int(val)-1 for val in z.split('/')[:2]] for z in parts[1:]])
v=np.array(v);uv=np.array(uv)
def center(group):return v[sorted({a[0] for f in groups[group] for a in f})].mean(0)
def unit(a):return np.asarray(a)/np.linalg.norm(a)
def frame(d,r):
    d=unit(d);r=unit(r-np.dot(r,d)*d)
    return np.stack([d,r,np.cross(d,r)],axis=1)
sw=center('joint-l-hand')
finger=[[center(f'joint-l-finger-{i}-{j}') for j in range(1,5)] for i in range(1,6)]
palm=np.mean([f[0] for f in finger[1:]],axis=0)
raw=frame(palm-sw,finger[1][0]-finger[4][0])
basis=frame([.43,-.22,-.875],np.array([.08,-1,.00]))
matrix=basis@np.diag([.056,.058,.055])@raw.T
wrist=np.array([.248,-.004,.538])
def rot_between(a,b):
    a=unit(a);b=unit(b);v=np.cross(a,b);c=float(a@b)
    k=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]])
    return np.eye(3)+k+k@k/(1+c)
def eased(lo,hi,x):
    u=np.clip((x-lo)/(hi-lo),0,1)
    return (u*u*(3-2*u))[:,None]
def affine_segment(co,a0,b0,a1,b1):
    d=b0-a0;t=((co-a0)@d)/(d@d)
    transverse=co-(a0+t[:,None]*d)
    return a1+t[:,None]*(b1-a1)+transverse@rot_between(d,b1-a1).T,t
se=center('joint-l-elbow');ss=center('joint-l-shoulder')
raw_el=wrist+(se-sw)@matrix.T
raw_sh=wrist+(ss-sw)@matrix.T
el=np.array([.182,.031,.645]);sh=np.array([.102,.028,.787])
def transform(co):
    p=wrist+(co-sw)@matrix.T
    low,t=affine_segment(p,wrist,raw_el,wrist,el)
    upper,s=affine_segment(p,raw_el,raw_sh,el,sh)
    lower_upper=eased(-.11,.14,s)
    mapped=(1-lower_upper)*low+lower_upper*upper
    blend=eased(.00,.65,t)
    return (1-blend)*p+blend*mapped
with zipfile.ZipFile(next((vendor/'archives').glob('*mpfb*.zip'))) as zz:
    wt=json.load(zz.open('data/rigs/standard/weights.default.json'))['weights']
limb_ids={i for nm,vals in wt.items() if nm.endswith('.L') and nm.startswith(('finger','metacarpal','wrist','lowerarm','upperarm')) for i,w in vals if w>.02}
faces=[]
for face in groups['body']:
    ids=[a for a,b in face]
    if not all(i in limb_ids for i in ids):continue
    p=transform(v[ids])
    if np.min(p[:,2]-.65*p[:,0])<.606:faces.append(face)
# One atlas for both hands; crop and repack only the two islands used on the hand.
adj=defaultdict(set)
for ff in faces:
    ids=[j for i,j in ff]
    for a,b in zip(ids,ids[1:]+ids[:1]):adj[a].add(b);adj[b].add(a)
un=set(adj);islands=[]
while un:
    i=un.pop();seen={i};todo=[i]
    while todo:
        n=todo.pop()
        for b in adj[n]&un: un.remove(b);seen.add(b);todo.append(b)
    islands.append(seen)
islands.sort(key=len,reverse=True)
skin=np.asarray(Image.open(vendor/'selected-assets/skins/textures/young_lightskinned_male_diffuse.png').convert('RGB')).astype(float)
# Palette-matched to the measured midtone of the visitor's upper wrist.
skin=np.clip((skin-np.array([217.,161.,132.]))*[.75,.78,.79]+[190.,137.,117.],0,255).astype(np.uint8)
sourceimage=Image.fromarray(skin)
sz=1024
atlas=Image.new('RGB',(sz,sz),(190,137,117))
newuv={}
for index,isl in enumerate(islands):
    ids=sorted(isl)
    pix=uv[ids]*[2048,-2048]+[0,2048]
    low=np.floor(pix.min(0)).astype(int)-6;high=np.ceil(pix.max(0)).astype(int)+6
    patch=sourceimage.crop((*low,*high))
    # Reserve more texels for the actual hand and fewer for the upper forearm fragment.
    if index==0:
        ofs=np.array([8,8]);scale=min(775/patch.width,850/patch.height)
    else:
        ofs=np.array([800,16]); scale=min(210/patch.width,445/patch.height)
    ww,hh=np.rint(np.array(patch.size)*scale).astype(int)
    atlas.paste(patch.resize((ww,hh),Image.Resampling.LANCZOS),tuple(ofs))
    for n,xy in zip(ids,pix):
        pi=ofs+(xy-low)*[ww/patch.width,hh/patch.height]
        newuv[n]=(float(pi[0]/sz),float(1-pi[1]/sz))
# Retain only samples actually used by hand faces plus filtering padding.
mask=Image.new('L',(sz,sz)); dr=ImageDraw.Draw(mask)
for f in faces:
    dr.polygon([(newuv[j][0]*sz,(1-newuv[j][1])*sz) for i,j in f],fill=255)
mask=mask.filter(ImageFilter.MaxFilter(13))
atlas=Image.composite(atlas,Image.new('RGB',(sz,sz),(190,137,117)),mask)
atlas.save(dst/'hands-skin.png',optimize=True)
with zipfile.ZipFile(next((vendor/'archives').glob('*mpfb*.zip'))) as zz:
    wt=json.load(zz.open('data/rigs/standard/weights.default.json'))['weights']
names=['Thumb','Index','Middle','Ring','Pinky']
vw=defaultdict(lambda:defaultdict(float))
for bn,entries in wt.items():
    if not bn.endswith('.L'):continue
    hit=re.match(r'finger([1-5])-([1-3])',bn)
    if hit: nm=names[int(hit[1])-1]+['','Mid','Tip'][int(hit[2])-1]
    elif bn.startswith(('wrist','metacarpal')):nm='Hand'
    elif bn.startswith('lowerarm'):nm='ForeArm'
    elif bn.startswith('upperarm'):nm='UpperArm'
    else:continue
    for vi,w in entries: vw[vi][nm]+=w
ids=sorted({n for face in faces for n,j in face});indices={id:i for i,id in enumerate(ids)}
data={"license":"MakeHuman core basemesh and core skin assets: CC0 1.0. Local donor stored in halloween-park/third-party/mpfb-2.0.18-pilot-20261116.","verts":transform(v[ids]).round(8).tolist(),"faces":[[indices[i] for i,j in f] for f in faces],"uv":[[tuple(round(k,7) for k in newuv[j]) for i,j in f] for f in faces],"weights":[dict(vw[i]) for i in ids]}
with gzip.open(dst/'hand.json.gz','wt',encoding='utf-8') as h: json.dump(data,h,separators=(',',':'))
print("prepared",len(ids),len(faces),len(islands),dst)

# Nail plates use their own roughness response, with the colour preserved from the registered UV.
from hand_landmarks import FINGER_REST

arr=np.asarray(atlas).astype(float)
rough=np.full((sz,sz),.565,np.float32)
occupied=np.zeros((sz,sz),bool)
world=np.asarray(data['verts'])
for ff,uc in zip(data['faces'],data['uv']):
    w=defaultdict(float)
    for vid in ff:
        for name,value in data['weights'][vid].items():w[name]+=value/len(ff)
    name=max(names,key=lambda n:w[n+'Tip'])
    if w[name+'Tip']<.38:continue
    pips=np.array(FINGER_REST[name])
    a,b=pips[2],pips[3]
    length=np.linalg.norm(b-a);axis=unit(b-a)
    for ix in range(1,len(ff)-1):
        ids=[0,ix,ix+1];pts=world[[ff[k] for k in ids]];texcoord=np.array([uc[k] for k in ids])
        xy=texcoord*[sz,-sz]+[-.5,sz-.5];lo=np.maximum(0,np.floor(xy.min(0)).astype(int));hi=np.minimum(sz-1,np.ceil(xy.max(0)).astype(int))
        if np.any(hi<lo):continue
        p,q,r=xy;d=q-p;e=r-p;det=d[0]*e[1]-d[1]*e[0]
        if abs(det)<1e-8:continue
        yy,xx=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
        ex=xx-p[0];ey=yy-p[1]
        s=(e[1]*ex-e[0]*ey)/det;t=(d[0]*ey-d[1]*ex)/det
        hit=(s>=0)&(t>=0)&(s+t<=1)
        yy,xx=yy[hit],xx[hit];s,t=s[hit],t[hit]
        if not len(xx):continue
        coord=pts[0]+s[:,None]*(pts[1]-pts[0])+t[:,None]*(pts[2]-pts[0]);along=(coord-a)@axis/length
        red,green,blue=arr[yy,xx].T
        # Nail beds have more blue/pink relative to their surrounding matched skin;
        # limit to distal phalanges so flexion creases or the palm cannot turn glossy.
        chroma=np.clip((blue-red+71)/21,0,1);long=np.clip((along-.22)/.18,0,1)*np.clip((1.07-along)/.13,0,1)
        wd=chroma*long
        rough[yy,xx]=.565-.20*wd
        occupied[yy,xx]=True
# UV padding without spreading colour from other regions.
green=Image.fromarray(np.uint8(np.rint(255*rough))).filter(ImageFilter.MinFilter(5))
img=Image.merge('RGB',(Image.new('L',(sz,sz),255),green,Image.new('L',(sz,sz),0)))
img.save(dst/'hands-roughness.png',optimize=True)
print("polished nail coverage",int((rough<.49).sum()))

