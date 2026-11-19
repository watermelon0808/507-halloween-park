"""Repaintable, seamless fabric maps and original heraldic school badge."""
from pathlib import Path
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out = Path(__file__).resolve().parent / "textures"
out.mkdir(exist_ok=True)
N = 512
y, x = np.mgrid[:N, :N] / N
rng = np.random.default_rng(180109)
def save(name, data):
    Image.fromarray(np.uint8(np.clip(data, 0, 255))).save(out/(name+".png"), optimize=True)
def low(sz):
    a = rng.normal(size=(sz,sz))
    u, v = x*sz, y*sz
    i=u.astype(int); j=v.astype(int); p=u-i; q=v-j
    return (a[j,i]*(1-p)+a[j,(i+1)%sz]*p)*(1-q)+(a[(j+1)%sz,i]*(1-p)+a[(j+1)%sz,(i+1)%sz]*p)*q

coarse, fine = low(8), low(32)
T = 2*math.pi
wefts = np.sin(T*64*x)
warp = np.cos(T*64*y)
twill = .37*wefts+.34*warp+.36*np.cos(T*(32*x-32*y))*(.65+.35*warp)
wale = np.sin(T*(36*x + .35*np.abs(np.sin(T*18*y))))*.68+.32*np.sin(T*(36*y+18*x))
satin = np.cos(T*90*x)*.65 + np.sin(T*(30*x+30*y))*.3
grain = low(96)*.74+low(12)*.38
for label, relief, scale, rough in [('flannel',twill,.16,.85),('knit',wale,.29,.87),('sateen',satin,.115,.50),('calfskin',grain,.13,.42)]:
    gx=(np.roll(relief,-1,1)-np.roll(relief,1,1))*scale
    gy=(np.roll(relief,-1,0)-np.roll(relief,1,0))*scale
    V=np.stack((-gx,gy,np.ones_like(gx)),axis=-1); V/=np.linalg.norm(V,axis=-1)[...,None]
    save(label+'-normal',127.5*(V+1))
    save(label+'-rough',(rough+coarse*.025+relief*.02)*255)
for label,hue,detail in [
    ('school-wool',(39,42,47),twill), ('charcoal-knit',(77,76,77),wale),
    ('school-trousers',(57,59,64),twill), ('wine-facing',(86,34,39),satin),
    ('shirt-poplin',(216,211,196),twill),('polished-oxford',(37,31,30),grain)]:
    tint = (detail*.065+coarse*.035+fine*.027+rng.normal(0,.012,(N,N)))
    save(label+'-color',np.array(hue)[None,None,:]*(1+tint[...,None]))
# Diagonal bands repeat around the knot and blade at separately tailored scales.
stripe=(y-.40*x)%1
rgb=np.zeros((N,N,3))+[112,35,40]
rgb[(stripe>.52)&(stripe<.70)] = (202,147,55)
rgb[(stripe>.76)&(stripe<.81)] = (171,111,44)
save('regimental-silk-color',rgb*(1+(.057*satin+.018*fine)[...,None]))

# An original rampant lion worked as gold thread onto a wine and charcoal shield.
S=768
im=Image.new('RGB',(S,S),'#682b32'); g=ImageDraw.Draw(im)
def pts(a): return [(int(u*S),int(v*S)) for u,v in a]
def poly(a,c): g.polygon(pts(a),fill=c)
def line(a,c,w):g.line(pts(a),fill=c,width=int(S*w),joint='curve')
def ellipse(c,box): g.ellipse(tuple(int(t*S) for t in box),fill=c)
shield=[(.08,.04),(.29,.07),(.50,.025),(.71,.07),(.92,.04),(.90,.50),(.84,.67),(.71,.80),(.50,.965),(.29,.80),(.16,.67),(.10,.50),(.08,.04)]
poly(shield,'#9e733a')
ins=[(.5+(u-.5)*.91,.5+(v-.5)*.915) for u,v in shield]
poly(ins,'#492d30')
ins2=[(.5+(u-.5)*.83,.5+(v-.5)*.84) for u,v in shield]
poly(ins2,'#812b31')
poly([(.15,.33),(.30,.32),(.80,.77),(.64,.86)],'#5d2830')
poly([(.38,.12),(.52,.10),(.87,.41),(.85,.56)],'#68272d')
gold='#d4a34f'; lit='#edc776'; dark='#795124'
# Raised forelegs, rear hock and hind feet, chest and lion mane.
body=[(.39,.29),(.36,.26),(.40,.25),(.39,.20),(.44,.22),(.49,.18),(.54,.22),(.57,.21),(.55,.26),(.62,.34),(.59,.36),(.62,.41),(.58,.41),(.61,.47),(.57,.49),(.58,.54),(.62,.58),(.61,.63),(.56,.66),(.56,.70),(.65,.74),(.66,.78),(.56,.78),(.51,.75),(.49,.68),(.46,.66),(.42,.71),(.35,.77),(.37,.80),(.34,.82),(.26,.81),(.26,.77),(.32,.73),(.38,.64),(.40,.60),(.45,.56),(.45,.50),(.41,.48),(.36,.53),(.28,.54),(.25,.50),(.21,.49),(.23,.46),(.27,.46),(.30,.49),(.33,.49),(.39,.42),(.41,.39),(.37,.38),(.32,.40),(.29,.37),(.25,.33),(.22,.33),(.21,.30),(.24,.30),(.22,.27),(.25,.28),(.28,.30),(.29,.33),(.33,.34),(.39,.31),(.34,.32),(.33,.29),(.36,.28)]
line([(.56,.59),(.65,.58),(.71,.53),(.74,.45),(.72,.38),(.69,.33),(.69,.29),(.72,.26)],dark,.043)
line([(.56,.59),(.65,.58),(.71,.53),(.74,.45),(.72,.38),(.69,.33),(.69,.29),(.72,.26)],gold,.023)
poly([(.72,.29),(.68,.26),(.68,.22),(.71,.24),(.72,.19),(.75,.23),(.78,.20),(.77,.26)],gold)
line(body+[body[0]],dark,.022); poly(body,gold)
line([(.42,.26),(.48,.24),(.52,.26),(.51,.30),(.55,.34)],lit,.013)
line([(.51,.31),(.48,.36),(.51,.39)],dark,.010)
line([(.56,.33),(.53,.38),(.55,.42)],dark,.009)
line([(.53,.53),(.50,.57),(.46,.61)],lit,.014)
ellipse('#312628',(.405,.255,.425,.271))
for a,b in zip(ins[:-1],ins[1:]):
    u,v=np.array(a); du,dv=np.array(b)-np.array(a); L=math.hypot(du,dv); count=max(1,round(L/.019))
    for i in range(count):
        t=(i+.18)/count; e=(i+.67)/count
        line([(u+t*du,v+t*dv),(u+e*du,v+e*dv)],lit,.006)
arr=np.array(im.resize((512,512),Image.Resampling.LANCZOS),dtype=float)
save('lion-bullion-badge-color',arr*(1+(.06*warp+.022*fine)[...,None]))
