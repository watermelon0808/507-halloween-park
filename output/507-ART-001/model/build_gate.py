"""507-ART-001. Architectural reconstruction using the sealed V03 envelope and v5 survey."""
import bpy,bmesh,math,sys,json,hashlib
from math import pi,tau,sin,cos,sqrt,atan2
from pathlib import Path
from collections import defaultdict
from mathutils import Vector
out=Path(__file__).resolve().parent
repo=out.parents[2]
sys.path.insert(0,str(out))
import stone_maps
src=repo/'assets/production/main-park-v5/eclipse-gate.blend'
assert Path(bpy.data.filepath).resolve()==src.resolve()
old=next(o for o in bpy.context.scene.objects if o.type=='MESH')
baseline=dict(name=old.name,sourceTriangles=sum(len(f.vertices)-2 for f in old.data.polygons),sourceMaterials=len(old.data.materials),
              bounds=[[round(v,4) for v in old.matrix_world@Vector(p)] for p in [old.bound_box[0],old.bound_box[6]]])
# The opened source remains untouched on disk. Rebuild the single fused surface in a working copy.
bpy.data.objects.remove(old,do_unlink=True)
bpy.ops.outliner.orphans_purge(do_recursive=True)
tex=out/'textures';tex.mkdir(exist_ok=True)
stone_maps.make(tex)
def linear(v):
    v=v/255
    return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
def rgb(value):return tuple(linear(int(value[i:i+2],16)) for i in (0,2,4))
mats={}
def make(key,name,hex,rough=.7,metal=0,glow=None,maps=None):
    m=bpy.data.materials.new(name);m.use_nodes=True
    b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    c=(*rgb(hex),1);m.diffuse_color=c;b.inputs['Base Color'].default_value=c
    b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal
    if glow:
        b.inputs['Emission Color'].default_value=(*rgb(glow[0]),1)
        b.inputs['Emission Strength'].default_value=1.0
        m['night_glow']=True;m['night_emissive_strength']=glow[1]
    if maps:
        for suffix,slot in [('color','Base Color'),('roughness','Roughness'),('normal','Normal')]:
            img=bpy.data.images.load(str(tex/(maps+'-'+suffix+'.png')))
            if suffix!='color':img.colorspace_settings.name='Non-Color'
            img.pack()
            n=m.node_tree.nodes.new('ShaderNodeTexImage');n.image=img
            srcsock=n.outputs['Color']
            if suffix=='normal':
                norm=m.node_tree.nodes.new('ShaderNodeNormalMap')
                m.node_tree.links.new(srcsock,norm.inputs['Color']);srcsock=norm.outputs['Normal']
            m.node_tree.links.new(srcsock,b.inputs[slot])
    mats[key]=m
make('wall','01 | coursed honey limestone · lime mortar','bca98f',maps='Ashlar')
make('cut','02 | honed bead and voussoir','cab598',maps='Honed')
make('foot','03 | bush-hammered water table','92816f',.78)
make('vault','04b | quarried buff vault liner','987959',maps='Vault')
make('seal','04 | deep ochre bedding / soffit recess','786953',.86)
make('slate','05 | blue slate · deep midnight','32485e',maps='Slate')
make('slate2','06 | blue slate · grey weathering','607284',maps='SilverSlate')
make('gold','07 | brushed champagne brass','d6ae6f',.31,1)
make('bronze','08 | rubbed bronze','a58160',.46,1)
make('glass','09 | amber leaded window','755236',.27,0,('ffbf75',.86))
make('iron','10 | blued lantern iron','39454b',.46,.96)
make('lamp','11 | opaline glass','f4dfaa',.32,0,('ffbd70',2.1))
make('wick','12 | inset eclipse filament','e9c27e',.32,.55,('ffc47e',2.2))
make('disc','13 | midnight enamel','1d2d41',.36,.12)
make('navy','14 | jacquard cloth · cornflower','354e77',.83)
make('plum','15 | jacquard cloth · mulberry','75354c',.8)
group=''
parts=defaultdict(lambda:[[],[],[]])
def part(v,f,mat):
    vs,fs,ms=parts[group];start=len(vs);vs.extend(v)
    fs.extend(tuple(start+i for i in face) for face in f);ms.extend([mat]*len(f))
def shell(a,b,mat):
    n=len(a);part(list(a)+list(b),[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],mat)
def xz(poly,y0,y1,mat):
    shell([(x,y0,z) for x,z in poly],[(x,y1,z) for x,z in poly],mat)
def block(x,y,z,w,d,h,mat,lip=0):
    if lip:
        corners=lambda w,d,z:[(x+a*w/2,y+b*d/2,z) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        bridge([corners(w-2*lip,d-2*lip,z-h/2),corners(w,d,z-h/2+lip),corners(w,d,z+h/2-lip),corners(w-2*lip,d-2*lip,z+h/2)],mat)
    else:xz([(x-w/2,z-h/2),(x+w/2,z-h/2),(x+w/2,z+h/2),(x-w/2,z+h/2)],y-d/2,y+d/2,mat)
def bridge(rings,mat):
    n=len(rings[0]);k=len(rings)
    fs=[tuple(reversed(range(n))),tuple(range(n*(k-1),n*k))]
    fs += [(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(k-1) for i in range(n)]
    part([p for ring in rings for p in ring],fs,mat)
def tube(points,r,mat,n=8):
    pts=[Vector(p) for p in points]
    rings=[]
    t0=(pts[1]-pts[0]).normalized()
    axis=Vector((0,1,0)) if abs(t0.y)<.9 else Vector((1,0,0))
    for i,p in enumerate(pts):
        t=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        u=axis-t*axis.dot(t)
        if u.length<.01:u=t.orthogonal()
        u.normalize();v=t.cross(u).normalized()
        rad=r if isinstance(r,(int,float)) else r[i]
        rings.append([tuple(p+rad*(u*cos(tau*j/n)+v*sin(tau*j/n))) for j in range(n)])
        axis=u
    bridge(rings,mat)
def lathe(x,y,profile,mat,n=48):
    bridge([[(x+r*cos(tau*j/n),y+r*sin(tau*j/n),z) for j in range(n)] for z,r in profile],mat)
def archstrip(cx,cz,ri,ro,a,b,front,back,mat,steps=12,zshift=0):
    # A closed radial stone block with controllable front and rear moulding.
    pts=[a+(b-a)*i/steps for i in range(steps+1)]
    ring=lambda rad,t,y:(cx+rad*cos(t),y,cz+rad*sin(t)+(y-front)*zshift)
    poly=[(ri,t) for t in pts]+[(ro,t) for t in reversed(pts)]
    shell([ring(r,t,front) for r,t in poly],[ring(r,t,back) for r,t in poly],mat)
def annulus(cx,cz,ri,ro,front,back,mat,n=96,slope=0):
    loops=[[(cx+r*cos(tau*j/n),y,cz+r*sin(tau*j/n)+(y-front)*slope) for j in range(n)] for r,y in [(ri,front),(ro,front),(ro,back),(ri,back)]]
    fs=[(k*n+i,k*n+(i+1)%n,((k+1)%4)*n+(i+1)%n,((k+1)%4)*n+i) for k in range(4) for i in range(n)]
    part(sum(loops,[]),fs,mat)
F=-29.21;B=-22.15;Z=4.064;SP=7.31;O=18.60
# Masonry envelope. A single extruded portal polygon gives a genuinely open tunnel.
group='01_Portal | ashlar and barrel'
R=7.64
prof=[(-17.65,Z),(-R,Z)]+[(R*cos(pi-i*pi/64),SP+R*sin(pi-i*pi/64)) for i in range(65)]+[(R,Z),(17.65,Z),(17.65,17.33),(5.89,17.33),(5.89,15.18),(-5.89,15.18),(-5.89,17.33),(-17.65,17.33)]
xz(prof,F,B,'wall')
# Four-sided gable with aligned through opening and a rising rear reveal.
group='02_Crown | pierced limestone tympanum'
n=96
def rect(t,back):
    cx,top=5.89,22.74+(2.38 if back else 0);bottom=15.18
    h=(top-O) if sin(t)>=0 else (O-bottom)
    r=min(cx/max(1e-8,abs(cos(t))),h/max(1e-8,abs(sin(t))))
    return r*cos(t),O+r*sin(t)
# Include all four corners for either face, even where angular sampling changes.
angles=sorted(set([round(tau*j/n,8) for j in range(n)]+[round(atan2(z-O,x)%tau,8) for x in [-5.89,5.89] for z in [15.18,22.74,25.12]]))
n=len(angles);loops=[]
for edge,back in [('inner',False),('outer',False),('outer',True),('inner',True)]:
    ring=[]
    for a in angles:
        x,z=rect(a,back) if edge=='outer' else (2.716*cos(a),O+2.716*sin(a)+(2.38 if back else 0))
        ring.append((x,B if back else F,z))
    loops+=ring
part(loops,[(j*n+i,j*n+(i+1)%n,((j+1)%4)*n+(i+1)%n,((j+1)%4)*n+i) for j in range(4) for i in range(n)],'wall')
for yy,h in [(F,22.74),(B,25.12)]:
    block(0,yy,h-.12,12.15,.49,.30,'cut',.043)
    block(0,yy,h+.10,12.43,.68,.19,'cut',.034)
slope=2.38/(B-F)
# Stepped oculus surround, metal lip, backing plate and brushed crescent.
group='03_Oculus | archivolts and bezel'
for yy,zz,sg in [(F,O,-1),(B,O+2.38,1)]:
    for i in range(32):
        a=tau*i/32+.0018;b=tau*(i+1)/32-.0018
        archstrip(0,zz,2.708,3.48,a,b,yy+sg*.018,yy+sg*.267,'cut',3)
    for ri,ro,depth in [(3.469,3.525,.22),(3.532,3.62,.12),(2.684,2.735,.307)]:
        annulus(0,zz,ri,ro,yy-sg*(depth*.04),yy+sg*depth,'cut')
for r,d,th,mat in [(3.14,.21,.066,'bronze'),(2.98,.31,.12,'gold'),(2.854,.294,.048,'wick')]:
    pts=[(r*cos(math.radians(120)+i*tau*5/6/100),F-d,O+r*sin(math.radians(120)+i*tau*5/6/100)) for i in range(101)]
    tube(pts,th,mat,12)
for i in range(24):
    a=tau*i/24
    if pi/3<a<2*pi/3:continue
    x=3.14*cos(a);z=O+3.14*sin(a)
    tube([(x,F-.246,z),(x,F-.307,z)],.065,'gold',8)
group='04_Night | retractable eclipse shutter'
disc=[(2.693*cos(tau*i/96),O+2.693*sin(tau*i/96)) for i in range(96)]
xz(disc,F-.052,F-.092,'disc')
# Circular-arc crescent centred below the eye of the oculus; tapered ends.
outer=[(2.2*cos(pi+.18+i*(pi-.36)/48),O+.12+2.21*sin(pi+.18+i*(pi-.36)/48)) for i in range(49)]
inner=[(x,O+.12+(z-O-.12)+.50*(sin(pi*i/48)**1.25)) for i,(x,z) in enumerate(outer)]
xz(outer+inner[-2:0:-1],F-.083,F-.142,'wick')
# Voussoir courses, keystone, layered surround and structural jambs.
group='05_Portal | carved arch order and keystone'
for i in range(33):
    a=pi*i/33+.0014;b=pi*(i+1)/33-.0014;key=i==16
    # Interior stones use their own longitudinal bonding in 05b.
    for yy,sg in [(F,-1),(B,1)]:
        archstrip(0,SP,7.00,7.91 if key else 7.645,a,b,yy-sg*.12,yy+sg*(.49 if key else .345),'cut',3)
for yy,sg in [(F,-1),(B,1)]:
    for r,dep,w in [(7.73,.32,.095),(7.87,.2,.062)]:
        tube([(r*cos(pi*i/96),yy+sg*dep,SP+r*sin(pi*i/96)) for i in range(97)],w,'cut')
    for x in (-7.355,7.355):
        if sg<0:block(x,(F+B)/2,(Z+SP)/2-.011,.575,B-F-.36,SP-Z-.008,'vault',.027)
        block(x,yy,(Z+SP)/2-.010,.647,.609,SP-Z+.003,'cut',.021)
        block(x,yy,SP-.133,.686,.775,.165,'foot',.025)
# Coffered springing lines and three receding barrel courses; joints have a stone backing.
group='05b_Barrel | longitudinal vault courses and imposts'
archstrip(0,SP,7.119,7.596,0,pi,F+.035,B-.032,'seal',96)
for depth_index in range(5):
    lo=F+.071+depth_index*(B-F-.14)/5
    hi=F+.071+(depth_index+1)*(B-F-.14)/5-.013
    cuts=[0]+[pi*(k+(.5 if depth_index%2 else 0))/31 for k in range(1 if depth_index%2==0 else 0,31) if 0<(k+(.5 if depth_index%2 else 0))<31]+[pi]
    for j in range(len(cuts)-1):
        a=cuts[j]+.0019;b=cuts[j+1]-.0019
        archstrip(0,SP,7.008+.003*((j*3+depth_index)%3),7.142,a,b,lo,hi,'vault',3)
for yy,sg in [(F,-1),(B,1)]:
    for side in [-1,1]:
        # Skin the arch jambs in staggered deep drafted courses; the wall is visible in the mortar.
        for idx in range(6):
            za=Z+.035+idx*.526;zb=za+.503
            for j in range(5):
                ya=F+.17+j*(B-F-.34)/5;yb=F+.17+(j+1)*(B-F-.34)/5-.018
                if sg<0:block(side*7.284,(ya+yb)/2,(za+zb)/2,.564,yb-ya,zb-za,'vault',.014)
        block(side*7.446,yy+sg*.09,SP-.18,.81,.77,.124,'bronze',.017)
# Shaped scroll shoulders below the crown give the silhouette a gently stepped transition.
group='05c_Spalliera | carved shoulders and cove'
for side in [-1,1]:
    curve=[(5.72,17.2),(5.72,19.04),(5.93,19.04),(6.16,18.86),(6.48,18.42),(6.82,18.13),(7.25,17.98),(7.88,17.88),(8.84,17.84),(9.10,17.82),(9.10,17.2)]
    xz([(side*x,z) for x,z in curve],F+.023,B-.041,'cut')
    for yy,sg in [(F,-1),(B,1)]:
        rail=[(side*x,yy+sg*.058,z+.034) for x,z in curve[2:-1]]
        tube(rail,.121,'cut',10)
        tube([(xx,yyy+sg*.015,zz-.16) for xx,yyy,zz in rail],.048,'bronze',8)

# Kept tower and roof envelope dimensions from Tripo's fused gate.
def turret(cx):
    global group
    cy=-25.52;rr=6.36
    label='West' if cx<0 else 'East'
    group='06_'+label+' tower | plinth and cornice'
    for prof,mat in [([(Z+.013,6.54),(Z+.21,6.57),(Z+.43,6.45),(Z+1.12,6.42),(Z+1.26,6.29)],'foot'),
        ([(11.25,6.31),(11.34,6.47),(11.5,6.52),(11.59,6.36)],'cut'),
        ([(16.83,6.28),(16.99,6.4),(17.09,6.46),(17.54,6.64),(17.7,6.75),(17.89,6.72),(18.05,6.37)],'cut'),
        ([(20.15,6.12),(20.35,6.26),(20.55,6.46),(20.70,6.52),(20.85,6.36)],'cut')]:lathe(cx,cy,prof,mat,96)
    group='07_'+label+' tower | recessed windows'
    def drum(r,z0,z1,nw,wb,top,half,offset):
        # Build the circular walls as closed sectors either side of real arched assembly openings.
        for i in range(nw):
            cen=-pi/2+i*tau/nw+offset
            u=half/r
            def pol(a,rad,z):return (cx+rad*cos(a),cy+rad*sin(a),z)
            def slab(aa,bb,bot,cap,n=8):
                # Use one continuous rectangular section swept on the circle.
                rings=[]
                for j in range(n+1):
                    a=aa+(bb-aa)*j/n;lo=bot(j/n);hi=cap(j/n)
                    rings.append([pol(a,r,lo),pol(a,r,hi),pol(a,r-.42,hi),pol(a,r-.42,lo)])
                bridge(rings,'wall')
            slab(cen+u,cen+tau/nw-u,lambda t:z0,lambda t:z1,12)
            slab(cen-u,cen+u,lambda t:z0,lambda t:wb,8)
            ar=lambda t:top+half*math.sqrt(max(0,1-(2*t-1)**2))
            slab(cen-u,cen+u,ar,lambda t:z1,20)
            normal=Vector((cos(cen),sin(cen),0));tan=Vector((-sin(cen),cos(cen),0))
            def p(s,d,z):return tuple(Vector((cx,cy,z))+(r+d)*normal+s*tan)
            polygon=[(-half,wb),(half,wb)]+[(half*cos(pi*j/24),top+half*sin(pi*j/24)) for j in range(25)]
            shell([p(s,-.40,z) for s,z in polygon],[p(s,-.46,z) for s,z in polygon],'glass')
            ring=[p(-half,.018,wb),p(-half,.018,top)]+[p(half*cos(pi-pi*j/20),.018,top+half*sin(pi-pi*j/20)) for j in range(1,21)]+[p(half,.018,wb)]
            tube(ring,.094 if nw==6 else .055,'cut',8)
            tube([p(0,-.36,wb),p(0,-.36,top+half)],.032,'iron',6)
            tube([p(-half,-.36,top-.15),p(half,-.36,top-.15)],.028,'iron',6)
            sill=[p(-half-.16,.13,wb-.04),p(half+.16,.13,wb-.04)]
            tube(sill,.091,'cut',8)
    drum(6.32,Z+1.21,17.04,6,9.05,10.84,.54,0)
    drum(6.27,17.70,20.52,12,18.16,19.35,.35,0)
    group='08_'+label+' tower | machicolations'
    for i in range(40):
        a=tau*i/40
        tup=lambda r,z:(cx+r*cos(a),cy+r*sin(a),z)
        tube([tup(6.27,16.39),tup(6.43,16.57),tup(6.55,17.36)],.18,'cut',5)
    group='09_'+label+' tower | standing seam lantern roof'
    # Segmented blue slate cap with convex lower skirt, raised brass seams and onion finial.
    profile=[(20.68,6.53),(20.85,6.64),(21.12,6.55),(21.70,6.30),(22.55,5.83),(23.43,5.14),(24.34,4.37),(25.31,3.48),(26.22,2.57),(26.97,1.75),(27.56,1.12),(28.17,.50),(28.54,.20)]
    for j in range(16):
        a=tau*j/16;b=tau*(j+1)/16
        rings=[]
        for z,r in profile:
            aa=[a+(b-a)*k/6 for k in range(7)]
            rings.append([(cx+r*cos(q),cy+r*sin(q),z) for q in aa]+[(cx+(r-.065)*cos(q),cy+(r-.065)*sin(q),z) for q in reversed(aa)])
        bridge(rings,'slate' if j%4 else 'slate2')
        tube([(cx+(r+.014)*cos(a),cy+(r+.014)*sin(a),z) for z,r in profile],.037,'bronze',6)
    for z,r in profile[2:-2:2]:
        lathe(cx,cy,[(z-.035,r-.058),(z-.019,r+.036),(z+.035,r+.017),(z+.075,r-.063)],'slate',96)
    lathe(cx,cy,[(28.50,.24),(28.65,.24),(28.72,.33),(28.88,.31),(29.05,.17),(29.14,.105),(29.48,.024)],'gold',20)
for cx in [-17.70,17.70]:turret(cx)

# Engaged pilasters, their buttresses and frieze.
group='10_Orders | jamb piers with profiled capitals'
for x in [-8.35,8.35]:
    for yy,sg in [(F,-1),(B,1)]:
        block(x,yy+sg*.14,10.226,1.54,.70,12.27,'cut',.06)
        for zz,w,d,h in [(4.354,2.37,1.40,.54),(4.74,2.18,1.26,.30),(5.13,1.97,1.14,.57),
            (5.48,1.85,1.19,.15),(7.30,1.84,1.13,.19),(15.45,1.81,1.05,.20),
            (15.75,1.94,1.2,.43),(16.08,2.17,1.37,.25),(16.30,2.36,1.53,.21),(16.48,2.42,1.51,.12)]:
            block(x,yy+sg*.14,zz,w,d,h,'cut' if zz>5 else 'foot',.042)
        for ox in [-.58,.58]:
            # Allied shafts, integral to the pilaster with foot and necking.
            lathe(x+ox,yy+sg*.54,[(5.53,.151),(5.66,.173),(7.12,.148),(7.41,.151),(15.24,.128),(15.44,.153)],'cut',14)
for sign in [-1,1]:
    for yy,sg in [(F,-1),(B,1)]:
        for z,w,h,d,mat in [(5.17,7.70,.24,.59,'foot'),(16.93,11.2,.31,.69,'cut'),(17.25,11.35,.24,1.0,'cut'),(17.47,11.54,.19,1.20,'cut')]:
            block(sign*11.5,yy+sg*.03,z,w,d,h,mat,.042)
        for i in range(11):
            x=sign*(6.39+i*.69)
            block(x,yy+sg*.265,16.62,.28,.47,.35,'cut',.033)
# Shallow relief scrolls in tympanum and flanking spandrels.
group='11_Filigrane | scroll-carved spandrels and setting'
# C1-continuous cubic scrolls are cast with a rolled round section.
# At each internal knot, preserve handle lengths and resolve both handles onto their common tangent.
def bezier(ctl,samples=19):
    v=[Vector(a) for a in ctl];ans=[]
    for k in range(3,len(v)-2,3):
        before=v[k]-v[k-1];after=v[k+1]-v[k]
        direction=(before.normalized()+after.normalized()).normalized()
        v[k-1]=v[k]-direction*before.length
        v[k+1]=v[k]+direction*after.length
    for i in range(0,len(v)-3,3):
        for k in range(samples):
            if i and not k:continue
            t=k/(samples-1);s=1-t
            ans.append(v[i]*s**3+3*v[i+1]*s*s*t+3*v[i+2]*s*t*t+v[i+3]*t**3)
    return ans

def leaf(anchors,width,rib=True):
    # Tapering hammered blades curve away from the wall. The folded central ridge
    # is part of the leaf section, with scalloped outside shoulders and a closed back.
    curve=bezier(anchors,17)
    rings=[];ridge=[]
    for i,mid in enumerate(curve):
        t=i/(len(curve)-1);d=curve[min(i+1,len(curve)-1)]-curve[max(i-1,0)]
        d.y=0;d.normalize();side=Vector((-d.z,0,d.x))
        bulge=sin(pi*t)**.73
        envelope=.017+bulge*(1-.23*t)*(.93+.07*cos(3*pi*t))
        w=width*envelope
        h=(.006+.035*bulge)*min(1,width/.11)
        coords=[(-1,0),(-.79,.30),(-.51,.51),(-.17,.83),(0,1.03),(.17,.83),(.51,.51),(.79,.30),(1,0),(.63,-.23),(0,-.36),(-.63,-.23)]
        rings.append([tuple(mid+side*(u*w)+Vector((0,-q*h,0))) for u,q in coords])
        ridge.append(tuple(mid+Vector((0,-h*.98,0))))
    bridge(rings,'bronze')
    if rib:
        tube(ridge[1:-2],[.002+.007*max(0,sin(pi*j/(len(ridge)-4)))**.5 for j in range(len(ridge)-3)],'gold',8)
for sg in [-1,1]:
    for zz,flip in [(22.08,-1),(15.68,1)]:
        ox=sg*5.40
        def pos(x,z,d=.064):return (ox+sg*x,F-d,zz+flip*z)
        ctl=[(0,0),(-.77,.04),(-1.42,.02),(-1.58,.33),(-1.84,.80),(-1.02,1.08),(-1.07,.55),(-1.09,.33),(-1.38,.40),(-1.35,.53)]
        pts=bezier([pos(x,z) for x,z in ctl],24)
        tube(pts,[.059*(1-.95*(i/(len(pts)-1))**1.55) for i in range(len(pts))],'bronze',14)
        ctl=[(0,0),(-.03,.52),(.02,.89),(-.35,.99),(-.67,1.12),(-.91,.76),(-.64,.61),(-.51,.55),(-.44,.66),(-.50,.73)]
        pts=bezier([pos(x,z,.062) for x,z in ctl],22)
        tube(pts,[.048*(1-.945*(i/(len(pts)-1))**1.8) for i in range(len(pts))],'gold',12)
        # The leaves fan from the same soldered collar. The outer long blade ties
        # into the left volute and two inner leaves turn back toward the smaller curl.
        for coords,width in [
            ([(0.008,.01,.064),(-.15,.035,.12),(-.29,.24,.115),(-.59,.30,.083)],.111),
            ([(-.24,.066,.068),(-.45,.075,.114),(-.58,.225,.11),(-.86,.17,.077)],.076),
            ([(-.045,.42,.066),(-.066,.55,.103),(-.24,.43,.121),(-.36,.59,.081)],.072),
            ([(-1.56,.30,.064),(-1.61,.42,.085),(-1.76,.39,.095),(-1.78,.61,.074)],.057)]:
            leaf([pos(a,b,c) for a,b,c in coords],width)
        # Four-lobed corner ferrule spans the rail and the two stems.
        centre=pos(.055,-.034,.057)
        tube([(centre[0],F-.015,centre[2]),(centre[0],F-.117,centre[2])],.139,'bronze',28)
        for r,depth in [(.08,.146),(.043,.165)]:
            tube([(centre[0],F-depth+.045,centre[2]),(centre[0],F-depth,centre[2])],r,'gold',20)
    # Mitered beading turns on a small real corner radius.
    frame=[(sg*5.55,F-.05,15.58),(sg*5.55,F-.05,22.01)]
    frame.extend((sg*(5.42+.13*cos(t*pi/16)),F-.05,22.01+.13*sin(t*pi/16)) for t in range(1,9))
    frame.append((sg*3.45,F-.05,22.14))
    tube(frame,.043,'bronze',12)
    ctl=[(8.92,14.36),(10.2,14.28),(10.07,15.55),(11.16,15.61),(12.16,15.70),(12.28,14.72),(11.65,14.72),(11.38,14.69),(11.29,15.00),(11.48,15.04)]
    pts=bezier([(sg*x,F-.051,z) for x,z in ctl],21)
    tube(pts,[.086*(1-.94*(i/(len(pts)-1))**2.4) for i in range(len(pts))],'bronze',12)

# Day clean blue and gold, night garnet with shorter split tails. Shared mounts.
for x in [-8.35,8.35]:
    group='12_Hangers | flag mounts'
    tube([(x-.87,F-.88,15.25),(x+.87,F-.88,15.25)],.053,'bronze')
    for side in [-1,1]:
        tube([(x+side*.68,F-.24,15.16),(x+side*.68,F-.88,15.25)],.056,'bronze')
    for day in [True,False]:
        group=('13_Day' if day else '14_Night')+' | embroidered gonfalons'
        mat='navy' if day else 'plum'
        def cloth(u,v,dy=0):
            ztop=15.19;end=10.70 if day else 11.13
            z=ztop+(end-ztop)*v+v**5*.58*(1-abs(2*u-1))
            return (x+(u-.5)*1.30,F-.91-.125*sin(2.1*pi*u)-.044*sin(pi*(v+u))+dy,z)
        us=[0,.045,.072,.25,.375,.5,.625,.75,.928,.955,1]
        ring0=[];ring1=[]
        for i,(u,v) in enumerate(zip(us,us[1:])):
            p=[cloth(u,0),cloth(v,0),cloth(v,1),cloth(u,1)]
            q=[(x,y+.028,z) for x,y,z in p]
            shell(p,q,'gold' if i in [1,8] else mat)
        # Closed strips held by a gilded cord from the beam.
        for u in [.08,.5,.92]:
            p=cloth(u,0);tube([(p[0],F-.87,15.32),p],.028,'bronze',6)
        # Embroidered elongated compass motif across front folds.
        for degree in range(0,360,45):
            a=math.radians(degree);sx=.5;sy=.51
            lim=.29 if degree%90==0 else .205
            poly=[cloth(sx+.047*cos(a+pi/2),sy+.015*sin(a+pi/2),-.022),cloth(sx+lim*cos(a),sy-.086*sin(a),-.022),cloth(sx+.047*cos(a-pi/2),sy+.015*sin(a-pi/2),-.022)]
            shell(poly,[(xx,yy+.018,zz) for xx,yy,zz in poly],'gold')
# Corrected for cloth aspect ratio: four sides of each diamond form a small sewn star.
# Lanterns project out from individual wall plates; emitted illumination is switched locally by preview.
group='15_Sconces | forged bracket, opal panes and crown'
def lamp(x,y,z,small=False,orient=0):
    sc=.66 if small else 1
    def p(a,b,c):return (x+sc*(a*cos(orient)-b*sin(orient)),y+sc*(a*sin(orient)+b*cos(orient)),z+sc*c)
    yc=-.25
    def cage(prof,mat,n=6):
        bridge([[p(r*cos(tau*i/n+pi/6),yc+r*sin(tau*i/n+pi/6),hh) for i in range(n)] for r,hh in prof],mat)
    # A turned backplate is bedded into the wall; the bracket lower anchor crosses this disc.
    tube([p(0,.453,-.065),p(0,.409,-.065),p(0,.363,-.065)],[.215*sc,.222*sc,.183*sc],'iron',32)
    tube([p(0,.384,-.065),p(0,.351,-.065)],[.177*sc,.148*sc],'bronze',32)
    for h in [-.188,.06]:
        tube([p(0,.368,h),p(0,.336,h)],.025*sc,'gold',14)
    bracket=bezier([p(0,.39,-.12),p(0,.35,-.30),p(0,.08,-.332),p(0,-.012,-.126),p(0,-.07,.025),p(0,-.10,.145),p(0,-.25,.175)],16)
    tube(bracket,.049*sc,'iron',12)
    cage([(.045,-.008),(.097,.026),(.10,.102),(.132,.128),(.127,.149),(.19,.18),(.265,.265),(.273,.314)],'bronze',12)
    cage([(.231,.276),(.253,.293),(.238,.318),(.219,.326)],'gold')
    cage([(.217,.307),(.301,.903)],'lamp')
    # Crown includes a rolled hem, a faceted swept lower canopy, a brass seam cap,
    # and a vent lantern under a second domed rain cap.
    cage([(.289,.872),(.323,.890),(.34,.916),(.343,.951),(.337,.963)],'iron')
    cage([(.325,.912),(.354,.921),(.356,.937),(.351,.945),(.325,.947)],'gold')
    cage([(.33,.953),(.347,.965),(.343,.985),(.309,1.000),(.253,1.021),(.198,1.058),(.145,1.109),(.119,1.144)],'iron')
    cage([(.106,1.128),(.133,1.142),(.131,1.160),(.104,1.173)],'bronze',18)
    cage([(.064,1.150),(.070,1.222)],'iron',18)
    for j in range(6):
        a=tau*j/6+pi/6
        def polar(r,h):return p(r*cos(a),yc+r*sin(a),h)
        tube([polar(.234,.286),polar(.307,.903)],.018*sc,'bronze',10)
        beadpath=[polar(r,h) for r,h in [(.336,.965),(.301,1.002),(.249,1.03),(.191,1.067),(.144,1.115),(.114,1.146)]]
        tube(beadpath,.0095*sc,'bronze',8)
        tube([polar(.103,1.154),polar(.098,1.218)],.013*sc,'bronze',8)
    cage([(.092,1.207),(.134,1.213),(.139,1.229),(.129,1.243),(.109,1.252),(.081,1.270),(.056,1.291)],'iron',24)
    cage([(.043,1.279),(.056,1.291),(.052,1.31),(.027,1.322),(.012,1.35)],'gold',20)

for x in [-11.57,11.57]:
    lamp(x,F-.40,8.76)
    lamp(x,B+.40,8.76,orient=pi)
for side in [-1,1]:
    # Tall sconces remain above the clear low-level walking survey, set into the reveal.
    for yy in [-27.25,-24.14]:lamp(side*7.21,yy,7.33,small=True,orient=side*(-pi/2))
# Convert semantic batches to both editable manifold components and runtime-friendly material batches.
def flush():
    for name,(verts,faces,materials) in parts.items():
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update()
        matkeys=list(dict.fromkeys(materials))
        for key in matkeys:mesh.materials.append(mats[key])
        for face,key in zip(mesh.polygons,materials):face.material_index=matkeys.index(key)
        bm=bmesh.new();bm.from_mesh(mesh)
        bmesh.ops.dissolve_degenerate(bm,dist=.000001,edges=list(bm.edges))
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
        if name.startswith(('11_Filigrane','15_Sconces')):
            for face in bm.faces:face.smooth=True
            for edge in bm.edges:edge.smooth=edge.is_manifold and edge.calc_face_angle(0)<math.radians(39)
        bm.to_mesh(mesh);bm.free();mesh.update()
        obj=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(obj)
        if '_Day' in name:obj['season']='day'
        if '_Night' in name:obj['season']='night'
        uv=mesh.uv_layers.new(name='Metre-scaled masonry')
        for f in mesh.polygons:
            normal=f.normal
            isdrum='tower' in name and abs(normal.z)<.5
            if isdrum:
                tx=-17.7 if 'West' in name else 17.7
                centre=atan2(f.center.y+25.52,f.center.x-tx)
            for ix in f.loop_indices:
                x,y,z=mesh.vertices[mesh.loops[ix].vertex_index].co
                if isdrum:
                    yaw=atan2(y+25.52,x-tx)
                    yaw=centre+((yaw-centre+pi)%tau-pi)
                    coord=(yaw*6.32/4,z/4)
                elif abs(normal.z)>max(abs(normal.x),abs(normal.y)):
                    coord=(x/4,y/4)
                elif abs(normal.y)>abs(normal.x):
                    coord=((x if normal.y<0 else -x)/4,z/4)
                else:coord=((-y if normal.x<0 else y)/4,z/4)
                uv.data[ix].uv=coord
        # Nontextured metallic and glass edges use their physical facets.
flush()
badge=out.parent/'relief/lunar-badge.blend'
if badge.exists():
    with bpy.data.libraries.load(str(badge)) as (data,copy):copy.objects=['ART001_LunarBadge']
    original=copy.objects[0]
    for j,x in enumerate([-8.35,8.35]):
        ob=original if not j else original.copy()
        ob.name='16_Badge | lunar heraldry '+('west' if x<0 else 'east')
        bpy.context.scene.collection.objects.link(ob)
        ob.location=(x,F-.549,8.53)
else:raise RuntimeError('Missing authored relief')
# Correct any singular cylindrical projection on the radial cuts with an orthogonal face-local UV chart.
for obj in bpy.context.scene.objects:
    if obj.type!='MESH':continue
    mesh=obj.data;uv=mesh.uv_layers.active
    if uv is None:continue
    for f in mesh.polygons:
        ids=list(f.loop_indices);pp=[uv.data[ix].uv.copy() for ix in ids]
        area=sum(a.x*b.y-b.x*a.y for a,b in zip(pp,pp[1:]+pp[:1]))
        if abs(area)>1e-10:continue
        normal=f.normal;t=normal.orthogonal().normalized();bit=normal.cross(t)
        for ix in ids:
            v=mesh.vertices[mesh.loops[ix].vertex_index].co-f.center
            uv.data[ix].uv=(.5+v.dot(t)/4,.5+v.dot(bit)/4)

for img in bpy.data.images:
    if img.packed_file:img.filepath='//textures/'+Path(img.filepath).name
bpy.context.scene.unit_settings.system='METRIC'
bpy.context.scene['task']='507-ART-001'
bpy.context.scene['source_v5_sha256']=hashlib.sha256(src.read_bytes()).hexdigest()
bpy.context.preferences.filepaths.save_version=0
bpy.context.view_layer.update()
blend=out/'eclipse-gate-art001.blend';glb=out/'eclipse-gate-art001.glb'
bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_extras=True,export_cameras=False,export_lights=False)
(out/'source-survey.json').write_text(json.dumps(baseline,indent=2),encoding='utf-8')

# Store a ready-to-inspect editorial view after exporting all seasonal meshes.
from master_display import prepare
prepare(blend)
