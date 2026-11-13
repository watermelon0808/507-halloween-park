"""New regional compositions: living grove, sky harbor, foundry and urban junction.

No import-time build; only RegionKit creates new native-metre authored objects.
"""
import math,random
from mathutils import Vector
T=math.tau

def rock(k,name,p,size,seed=0,solid=False):
    rng=random.Random(seed);v=[];f=[];sides=13
    for row in range(6):
        t=row/5
        for j in range(sides):
            a=j/sides*T;r=(1-.35*t)*(1+.12*math.sin(a*3+seed)+rng.uniform(-.08,.08));v.append((p[0]+size[0]*r*math.cos(a),p[1]+size[1]*r*math.sin(a),p[2]+size[2]*(t+.07*math.sin(a*4+row))))
    for row in range(5):
        for j in range(sides):a=row*sides+j;b=row*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
    f.extend([tuple(range(sides-1,-1,-1)),tuple(5*sides+j for j in range(sides))]);return k.mesh(name,v,f,'rock',False,.06,solid)

def leaf_spray(k,name,p,r,seed,count=100):
    rng=random.Random(seed);v=[];f=[]
    for i in range(count):
        a=rng.random()*T;rr=math.sqrt(rng.random())*r;x=p[0]+rr*math.cos(a);n=p[1]+rr*math.sin(a);z=p[2]+rng.uniform(-r*.22,r*.22)+(1-rr/r)*r*.18;length=rng.uniform(.35,.9);w=length*.35;aa=rng.random()*T
        corners=[(-length,0,0),(-length*.35,-w,.05),(length*.6,-w*.35,0),(length,0,.10),(length*.6,w*.35,.06),(-length*.35,w,.15),(0,0,.25*length)];start=len(v)
        v.extend((x+dx*math.cos(aa)-dy*math.sin(aa),n+dx*math.sin(aa)+dy*math.cos(aa),z+dz)for dx,dy,dz in corners)
        for j in range(6):f.append((start+6,start+j,start+(j+1)%6))
    return k.mesh(name,v,f,'leaf_green',True)

def fern(k,p,s=1,seed=0):
    rng=random.Random(seed);v=[];f=[]
    for j in range(9):
        a=j/9*T+rng.random()*.3;length=s*rng.uniform(.8,1.45)
        points=[(p[0]+length*t*math.cos(a),p[1]+length*t*math.sin(a),p[2]+s*(.08+.65*math.sin(t*math.pi*.8)))for t in[0,.25,.5,.75,1]];k.tube('Fern curved rachis',points,.012*s,'bark',5)
        for i in range(1,12):
            t=i/12;cx=p[0]+length*t*math.cos(a);cn=p[1]+length*t*math.sin(a);cz=p[2]+s*(.08+.65*math.sin(t*math.pi*.8));w=s*.27*math.sin(t*math.pi)**.5
            for side in[-1,1]:
                start=len(v);v.extend([(cx,cn,cz),(cx+side*w*math.sin(a)-s*.10*math.cos(a),cn-side*w*math.cos(a)-s*.10*math.sin(a),cz+.06*s),(cx+side*w*1.3*math.sin(a),cn-side*w*1.3*math.cos(a),cz+.08*s),(cx+s*.08*math.cos(a),cn+s*.08*math.sin(a),cz)]);f.append((start,start+1,start+2,start+3))
    return k.mesh('Layered serrated fern pinnae',v,f,'leaf_green',True)

def rail(k,name,points,height=1.1,mat='wood_dark'):
    for p in points:k.lathe(name+' post',p,[(.15,0),(.15,.10),(.08,height-.10),(.16,height),(.10,height+.13)],mat,10)
    for a,b in zip(points,points[1:]):
        for h in[height*.5,height]:k.tube(name+' connected rail',[(a[0],a[1],a[2]+h),(b[0],b[1],b[2]+h)],.055,mat,7)

def boardwalk(k,points,width=3.2,name='Side boardwalk'):
    for a,b in zip(points,points[1:]):
        dx,dn=b[0]-a[0],b[1]-a[1];length=math.hypot(dx,dn);steps=max(2,math.ceil(length/.48));yaw=-math.atan2(dx,dn)
        for i in range(steps):
            t=(i+.5)/steps;x=a[0]+dx*t;n=a[1]+dn*t;h=k.height(x,n)
            if h is None:continue
            with k.frame((x,n,h+.20),yaw):k.deck(name+' worn plank',(0,0,0),width,length/steps-.025,'wood',.22)
        for side in[-1,1]:
            d=(-dn/length*side*width/2,dx/length*side*width/2);posts=[]
            for j in range(max(2,round(length/3))+1):
                t=j/max(2,round(length/3));x=a[0]+dx*t+d[0];n=a[1]+dn*t+d[1];h=k.height(x,n)
                if h is not None:posts.append((x,n,h+.2))
            rail(k,name,posts)

def counter(k,name,p,cloth='cloth',yaw=0):
    with k.frame(p,yaw):
        for x in[-2.6,2.6]:
            for n in[-1.9,1.9]:k.tube(name+' carved post',[(x,n,0),(x,n,3.3)],.13,'wood_dark',10,True)
        k.box(name+' joined counter',(0,-1.7,1.0),(5.5,.85,.16),'wood',.06,True)
        for x in[-2.0,-.8,.8,2]:k.box(name+' lower framed panel',(x,-1.7,.49),(1.05,.15,.83),'wood_dark',.02)
        for side in[-1,1]:
            v=[]
            for i in range(15):
                t=i/14;x=-2.9+5.8*t;h=3.25+.65*math.sin(t*math.pi)
                v.extend([(x,-2.4,h),(x,2.25,h-.12)])
            k.mesh(name+' bowed canvas canopy',v,[(i*2,i*2+1,i*2+3,i*2+2)for i in range(14)],cloth,True)
            break
        for x in[-1.8,-.6,.7,1.9]:k.lathe(name+' merchandise jar',(x,-1.6,1.08),[(.14,0),(.19,.12),(.18,.30),(.12,.39),(.15,.42)],'bronze',12)
        k.text(name+' sign',name.upper(),(0,-2.43,2.82),.40,'ivory')

def mother_tree(k):
    x,n=-55,45;base=k.height(x,n)or 0;r=8.8;levels=[0,.8,2,3.6,5.5,8,12,16,20,24,27];v=[];f=[];segments=80
    def point(a,h,inside=False):
        bendx=math.sin(h*.07)*1.1;bendn=h*.08;rad=r-(1.25 if inside else 0)+(.08 if inside else .7)*math.sin(a*7+h*.05)
        if not inside:rad+=3.2*max(0,1-h/10)**3+.32*math.sin(a*17-h*.12)
        rad*=1-.26*(h/27)**2
        return(x+bendx+rad*math.cos(a),n+bendn+rad*math.sin(a),base+h)
    for inside in[False,True]:
        for h in levels:
            for j in range(segments):v.append(point(j/segments*T,h,inside))
    shell=len(levels)*segments
    def door(j):a=(j+.5)/segments*T;return math.sin(a)<-.75 and abs(math.cos(a)*r)<4.2
    for row in range(len(levels)-1):
        for j in range(segments):
            if levels[row+1]<=5.5 and door(j):continue
            a=row*segments+j;b=row*segments+(j+1)%segments;f.extend([(a,b,b+segments,a+segments),(shell+a+segments,shell+b+segments,shell+b,shell+a)])
    for row in range(levels.index(5.5)):
        for j in range(segments):
            if door(j)!=door((j-1)%segments):a=row*segments+j;f.append((a,a+segments,shell+a+segments,shell+a))
    head=levels.index(5.5)*segments
    for j in range(segments):
        if door(j):f.append((head+j,head+(j+1)%segments,shell+head+(j+1)%segments,shell+head+j))
    k.mesh('Living mother-tree thick open hollow and lobed bark',v,f,'bark',True);k.deck('Mother-tree heartwood chamber',(x,n,base+.08),12,12,'wood',.35)
    for j in range(30):
        a=j/30*T
        if door(round(j/30*segments))and j%2==0:continue
        pts=[point(a+.03*math.sin(h*.2+j),h)for h in levels];k.tube('Raised sinuous bark growth ridge',pts,[.11+.055*math.sin(j+h)**2 for h in levels],'bark',6)
    for j in range(9):
        a=j/9*T+.14;start=(x+7*math.cos(a),n+7*math.sin(a),base+12);elbow=(x+11*math.cos(a),n+12*math.sin(a),base+27+j%3);tip=(x+19*math.cos(a),n+18*math.sin(a),base+34+(j%3)*3)
        k.tube('Coalesced slanted mother-tree leader',[start,elbow,tip],[2.6,2,.55],'bark',12,True)
        fork=(tip[0]+math.sin(a)*7,tip[1]-math.cos(a)*7,tip[2]+5);k.tube('Forked crown support',[elbow,tip,fork],[1.35,.7,.14],'bark',9)
        for layer in range(3):leaf_spray(k,'Layered asymmetric mother-tree leaf crown',(tip[0]+math.sin(j+layer)*3,tip[1]+math.cos(j+layer)*3,tip[2]+layer),8-layer*.7,j*17+layer,190)
    for j in range(13):
        a=j/13*T
        if math.sin(a)<-.6 and abs(math.cos(a)*r)<5:continue
        tip=(x+16*math.cos(a),n+16*math.sin(a));h=k.height(*tip)
        if h is None:h=base
        k.tube('Grounded buttress root',[(tip[0],tip[1],h-.15),(x+11*math.cos(a),n+11*math.sin(a),base+2),(x+8*math.cos(a),n+8*math.sin(a),base+9)],[.24,1.05,1.5],'bark',10,True)
    start=(k.height(x,n-14)or 0)+.20;target=base+.08;rise=target-start
    k.stairs('Mother-tree connected threshold stair',(x,n-14,start),4.2,8,rise,max(2,math.ceil(rise/.17)),'wood')
    k.marker('mother-tree-door',(x,n-6.4,target),'building-entrance',3);k.features.extend(['Thick irregular hollow mother-tree with connected limbs and open chamber','Layered leaf geometry; no spherical canopy roof','Actual stepped threshold links the low boardwalk to the hollow interior floor'])

def forest(k):
    k.marker('core-play-entrance',(-24,8,k.height(-24,8)or 0),'core-play',5)
    k.paths.append({'id':'mother-tree-side-walk','nativePoints':[list(k.point((x,n,k.height(x,n)or 0)))for x,n in[(-12,-4),(-22,4),(-34,15),(-55,31)]],'clearWidth':3.5,'status':'authored connected side walk'})
    mother_tree(k);templates=[]
    for variant in range(3):
        with k.component():
            start=len(k.library.objects);k.tube('Grove tree twisted buttressed trunk',[(0,0,0),(.5,0,4),(1.3,.6,10),(.2,1.4,18),(2,2,24)],[2.0,1.55,1.1,.65,.16],'bark',12)
            for j in range(7):
                a=j/7*T+variant*.5;tip=(8*math.cos(a),8*math.sin(a),18+(j%3)*2);k.tube('Grove forked bough',[(.6,.6,10+j*.8),(4*math.cos(a),4*math.sin(a),15+j%2),tip],[.65,.45,.08],'bark',8);leaf_spray(k,'Overlapping grove crown spray',tip,5.6,variant*71+j,160)
            parts=list(k.library.objects)[start:]
            for part in parts:part['w1_assembly']='grove-'+str(variant)
            templates.append(parts)
    rng=random.Random(3817);placed=0
    for i in range(700):
        if placed>=158:break
        x=rng.uniform(-190,115);n=rng.uniform(-145,185)
        if ((x+55)**2+(n-45)**2)<30**2 or not k.dry(x,n,3)or not k.clear((x,n,0),4):continue
        h=k.height(x,n);s=rng.uniform(.65,1.25);yaw=rng.random()*T
        for part in templates[placed%3]:k.instance(part,'Mature layered grove '+str(placed),(x,n,h),(s,s,s),yaw)
        k.record_solid('grove-trunk-'+str(placed),[k.point((x+dx,n+dn,h+dh))for dx in[-2.2*s,2.2*s]for dn in[-2.2*s,2.2*s]for dh in[0,15*s]]);placed+=1
    boardwalk(k,[(-12,-4),(-22,4),(-34,15),(-55,31)],3.5,'Mother-tree approach')
    counter(k,'FIELD NOTES',(-23,-22,k.height(-23,-22)or 0),'sky_cloth',-.15)
    for i in range(80):
        a=i*.93;r=19+(i%7)*6;x=-55+math.cos(a)*r;n=45+math.sin(a)*r
        if not k.dry(x,n,1)or not k.clear((x,n,0),.8):continue
        h=k.height(x,n);fern(k,(x,n,h+.02),.7+(i%4)*.28,i)
        if i%6==0 and k.clear((x+1.6,n,0),2.2,3):rock(k,'Mossy root-bank outcrop',(x+1.6,n,h-.25),(1.6,1.2,1.2),i,True)
    for p in[(-17,-3),(-32,13),(-50,28)]:k.lamp('Forest path lantern',(*p,(k.height(*p)or 0)+.2))
    k.marker('core-play-entrance',(-24,8,k.height(-24,8)or 0),'core-play',5)
    k.features.extend([str(placed)+' distinct placed linked grove tree assemblies','Connected plank side path and study camp','Serrated ferns, root outcrops and functioning tree-hollow entrance'])

def sky(k):
    # Split stone blades and an open observatory, instead of another castle block.
    for side in[-1,1]:
        k.tube('Split weathered celestial blade',[(side*24,45,-.8),(side*29,48,10),(side*26,50,22),(side*14,52,35)],[4.4,4.1,3,.45],'stone',14,True)
        for j in range(6):k.box('Blade plated bronze seam',(side*(24+j*.35),45+j*.5,3+j*3),(.12,4.5,.16),'bronze',.02)
    for axis in['X','Y','Z']:k.torus('Open armillary observatory',(0,49,22),5.6,.12,'bronze',axis,64,10)
    for x in[-15,-5,5,15]:k.column('Open celestial colonnade',(x,45,0),9,.65)
    k.deck('Observatory stepped dais',(0,45,.35),39,20,'paving',.6)
    for side in[-1,1]:
        for j in range(4):
            with k.frame((side*(35+j*9),15+j*4,0),side*.2):k.arch('Broken viaduct rib',(0,0,0),6,9+(j%2)*4,1.1,'stone',.65,18,True)
    # Authored moored airship with curved timber hull and segmented navy envelope.
    with k.frame((-92,-52,8),-.15):
        v=[];f=[];rings=19;sides=24
        for i in range(rings):
            t=-1+2*i/(rings-1);rad=max(.02,math.sqrt(max(0,1-t*t)))
            for j in range(sides):a=j/sides*T;v.append((rad*3.2*math.cos(a),t*13,rad*2.1*math.sin(a)))
        for i in range(rings-1):
            for j in range(sides):a=i*sides+j;b=i*sides+(j+1)%sides;f.append((a,b,b+sides,a+sides))
        k.mesh('Moored airship sculpted timber keel',v,f,'wood',True)
        for yy in[-10,-6,-2,2,6,10]:k.torus('Airship hull rib',(0,yy,0),2.3,.075,'bronze','Y',28,7)
        k.deck('Airship cabin deck',(0,0,1.5),4.7,18,'wood',.25)
        for side in[-1,1]:k.tube('Airship mooring rope',[(side*2,8,1.8),(side*6,12,-6.5),(side*9,13,-8)],.065,'wood_dark',7)
        for j in range(12):
            v=[]
            for i in range(25):
                t=-1+2*i/24;rr=math.sqrt(max(.001,1-t*t))
                for a in[j/12*T,(j+1)/12*T]:v.append((rr*5.1*math.cos(a),t*17,10+rr*5.1*math.sin(a)))
            k.mesh('Airship stitched envelope gores',v,[(i*2,i*2+1,i*2+3,i*2+2)for i in range(24)],'sky_cloth'if j%2 else'ivory',True)
        for side in[-1,1]:
            for nn in[-7,7]:k.tube('Balloon suspension rope',[(side*2,nn,2),(side*4.5,nn,9)],.055,'wood_dark',7)
    k.deck('Airship harbor quay',(-92,-52,.15),28,29,'paving',.35);counter(k,'SKY HARBOR',(-73,-64,.15),'sky_cloth');k.marker('airship-mooring',(-78,-50,0),'transport-reservation',5)
    rings=[(-40,-12,8),(15,-25,13),(75,-7,19),(85,45,14),(18,63,21),(-40,35,11)]
    for i,p in enumerate(rings):
        target=rings[(i+1)%len(rings)];d=Vector((target[0]-p[0],target[1]-p[1],0)).normalized();yaw=math.atan2(-d.x,d.y)
        with k.frame(p,yaw):k.torus('Wind-course engraved brass ring '+str(i),(0,0,0),3.2,.14,'bronze','Y',64,10)
        k.marker('wind-ring-'+str(i),p,'wind-ring',3.2);k.markers[-1]['normalNative']=[d.x,d.y,0];k.markers[-1]['sequence']=i
    for side in[-1,1]:rail(k,'Harbor stone balustrade',[(side*19,-38+j*5,0)for j in range(7)],1.2,'trim')
    for p in[(-22,-35),(22,-35),(-23,6),(23,6),(-65,-37)]:k.lamp('Air-harbor lantern',(*p,0))
    k.features.extend(['Split celestial stone observatory with open armillary','Moored curved-hull airship, envelope seams and mooring ropes; scenic vessel, transport not yet rigged','Six authored wind-course rings at different heights','Short open viaduct ribs; shared island terrain remains owned by terrain pack'])

def underground(k):
    k.marker('core-play-entrance',(25,25,0),'core-play',5)
    # A fault-side foundry and independent timber mine head leave the arrival clear.
    for j in range(18):
        a=j/18*T;x=135*math.cos(a);n=92*math.sin(a)
        if k.clear((x,n,0),6):rock(k,'Stratified cave buttress',(x,n,-1),(6+(j%3)*2,7,20+(j%4)*3),j,True)
    with k.frame((43,48,0),0):
        for x in[-8,8]:k.box('Foundry thick side mass',(x,0,8),(2,17,16),'rock',.10,True)
        k.box('Foundry back mass',(0,7.4,8),(14,2,16),'rock',.1,True)
        for x in[-4.3,4.3]:k.box('Furnace actual open throat side',(x,-7,4.5),(3,1.4,9),'stone_dark',.1,True)
        k.box('Furnace open throat lintel',(0,-7,8.2),(6,1.5,2),'stone_dark',.08,True)
        k.box('Banked embers behind actual furnace opening',(0,-1.8,2.4),(5,.18,4.3),'glow',.01)
        for x in[-2,-1,0,1,2]:k.tube('Furnace iron grate',[(x,-6.8,.4),(x,-6.8,4.2)],.075,'iron',8)
        k.lathe('Riveted stack',(0,0,15),[(4,0),(4,1),(3.2,2),(3.2,11),(3.7,11.5),(3.7,12)],'teal_metal',24,True)
        for z in[17,20,23,26]:k.torus('Foundry stack reinforcing band',(0,0,z),3.25,.13,'bronze','Z',40,8)
        for side in[-1,1]:k.tube('Curved industrial coolant main',[(side*9,5,.5),(side*9,5,12),(side*12,4,14),(side*13,-3,14),(side*13,-6,8)],.42,'teal_metal',12,True)
        k.deck('Foundry service balcony',(0,-5,5),27,5,'iron',.35);rail(k,'Foundry balcony rail',[(-13,-7,5),(-6,-7,5),(0,-7,5),(6,-7,5),(13,-7,5)],1.1,'iron');k.stairs('Foundry side service stair',(-12,-22,0),3.2,15,5,24,'stone_dark')
    with k.frame((-94,50,0),-.2):
        for x in[-6,6]:
            for n in[-5,5]:k.tube('Mine head inclined load-bearing leg',[(x*1.3,n*1.3,0),(x,n,18)],.42,'wood_dark',10,True)
        for z in[5,11,18]:
            for n in[-5,5]:k.tube('Mine head crossbeam',[(-6,n,z),(6,n,z)],.35,'wood',10)
            for x in[-6,6]:k.tube('Mine head triangulated brace',[(x,-5,z-4),(x,5,z)],.22,'wood_dark',8)
        k.torus('Large hoist sheave',(0,0,19),3.8,.30,'iron','Y',64,10)
        for j in range(12):a=j/12*T;k.tube('Hoist wheel radial spoke',[(0,0,19),(3.6*math.cos(a),0,19+3.6*math.sin(a))],.10,'bronze',8)
        k.tube('Visible hoist cable',[(0,0,23),(0,-5,19),(0,-5,1)],.055,'iron',6);k.roof('Mine winding-house slate roof',(0,0,22),17,16,3,'slate')
    counter(k,'MINERS OFFICE',(-26,-28,0),'cloth');k.marker('mine-control-entry',(25,25,0),'core-play',5)
    path=[(-30,-25),(15,-35),(72,-12),(82,45),(37,76),(-12,55)]
    rails=[[],[]]
    for a,b in zip(path,path[1:]):
        dx,dn=b[0]-a[0],b[1]-a[1];l=math.hypot(dx,dn);steps=max(2,round(l/1.3))
        for i in range(steps):
            t=i/steps;x=a[0]+dx*t;n=a[1]+dn*t
            with k.frame((x,n,.04),-math.atan2(dx,dn)):k.box('Mine rail timber sleeper',(0,0,0),(2.4,.18,.16),'wood_dark',.025)
        for side in[-1,1]:k.tube('Connected mine running rail',[(a[0]-dn/l*.75*side,a[1]+dx/l*.75*side,.20),(b[0]-dn/l*.75*side,b[1]+dx/l*.75*side,.20)],.08,'iron',8)
    k.paths.append({'id':'regional-mine-rail-reservation','nativePoints':[list(k.point((x,n,0)))for x,n in path],'gauge':1.5,'status':'authored scenic rails; trajectory/vehicle contract pending integration'})
    for p in[(-22,-12),(25,20),(37,32),(-77,35),(-52,16)]:k.lamp('Mine inspection lantern',(*p,0))
    for j in range(14):
        x=-85+j*5;n=-48+math.sin(j*.7)*6;rock(k,'Exposed mineral seam shelf',(x,n,-.2),(3.5,2.5,2+j%3),j+20,True)
        for a in range(3):k.lathe('Mineral prism',(x+a*.6,n,.7),[(.30,0),(.30,1+a*.3),(0,1.4+a*.3)],'teal_metal',6)
    k.features.extend(['Open furnace throat, service balcony, stairs and curved coolant mains','Timber triangulated winding head with sheave and real cable','Stratified fault buttresses, mineral shelves and connected scenic mine rails','No duplicate cave floor, blanket ceiling or underground lake surface'])

def urban_block(k,p,w,d,h,seed=0):
    with k.frame(p,0):
        k.box('Urban rear service core',(0,d*.36,h/2),(w,d*.28,h),'plaster',.08,True)
        for x in[-w/2+.55,w/2-.55]:k.box('Returned urban corner mass',(x,0,h/2),(1.1,d,h),'stone_dark',.07,True)
        floors=max(2,int(h/3.8));floor_h=h/floors
        for row in range(floors):
            z=row*floor_h;k.box('Urban structural floor band',(0,-d/2,z+.22),(w,.7,.44),'stone_dark',.04)
            bays=max(3,round(w/3));bay=w/bays
            for j in range(bays):
                x=-w/2+bay*(j+.5);k.box('Urban slender window pier',(x-bay/2,-d/2,z+floor_h/2),(.24,.65,floor_h),'plaster',.025)
                k.window('Recessed urban shop or room window',(x,-d/2-.13,z+.75),bay-.5,floor_h-1.2,False)
                if (row*7+j+seed)%11==0:k.box('Occupied room warm interior patch',(x,-d/2+.35,z+floor_h*.48),(bay-.7,.04,floor_h*.42),'window_glow',.01)
        for j in range(3):k.box('Setback rooftop plant',(w*.22*(j-1),d*.2,h+1.2),(w*.22,4.0,2.2),'teal_metal',.09)
        k.box('Heavy roof coping',(0,0,h+.15),(w+.5,d+.5,.30),'stone_dark',.05)
        for j in range(3):
            x=w/2+.35;n=-d*.3+j*d*.25;k.box('Wall mounted condenser',(x,n,3+j*4),(1.1,2.3,1.3),'iron',.07)
            for q in range(6):k.box('Condenser metal louver',(x+.57,n-.8+q*.3,3+j*4),(.06,.10,1.1),'bronze',.01)
            k.tube('Connected utility piping',[(x,n,2.5+j*4),(x+.3,n,2),(x+.3,d/2,2)],.06,'iron',7)

def anime(k):
    k.marker('core-play-entrance',(-24,-38,0),'core-play',5)
    for i,(x,n,w,d,h)in enumerate([(-60,45,24,24,32),(95,85,28,24,46),(-88,105,26,30,52),(140,108,30,28,60),(-65,-85,23,27,24),(72,-90,24,24,30)]):
        if k.clear((x,n,0),min(w,d)*.55):urban_block(k,(x,n,0),w,d,h,i)
    # Human-scale station mouth, a second alley and an off-axis combat court.
    with k.frame((-39,20,0),0):
        for x in[-12,12]:k.box('Station true doorway side wall',(x,0,2.9),(2,16,5.8),'stone_dark',.08,True)
        k.box('Station returned rear wall',(0,7,2.9),(22,2,5.8),'plaster',.06,True)
        k.deck('Station actual waiting hall',(0,0,.08),22,16,'paving',.25)
        for j in range(11):
            x=-14+j*2.8;k.tube('Station curved canopy rib',[(x,-11,3.8),(x,-7,5.9),(x,2,6.7),(x,8,6.1)],.14,'iron',9)
            if j<10:k.mesh('Station bowed metal canopy bay',[(x,-11,3.8),(x+2.8,-11,3.8),(x+2.8,-7,5.9),(x+2.8,2,6.7),(x+2.8,8,6.1),(x,8,6.1),(x,2,6.7),(x,-7,5.9)],[(0,1,2,7),(7,2,3,6),(6,3,4,5)],'teal_metal')
        k.text('Station lettering','MOONLINE',(0,-11.2,4.8),1.0,'ivory')
        for x in[-8,-2,4]:k.box('Station open turnstile',(x,-3,1),(1.0,1.3,1.9),'iron',.09,True)
    for i,p in enumerate([(-25,-24),(32,-28),(61,19)]):counter(k,['BOOKS','NOODLES','ARCADE'][i],(*p,0),'cloth',(-.12 if i%2 else .08))
    with k.frame((-40,-59,0),0):
        for side in[-1,1]:
            for j in range(7):
                z=j*1.7;x=side*(6.7+.7*math.sin(j*.8));rock(k,'Fractured urban barrier gate',(x,0,z),(1.2,1.1,1.9),i*20+j,True)
        for j in range(7):
            a=j/6*math.pi;rock(k,'Broken arch concrete crown',(6.5*math.cos(a),0,10.5+3.2*math.sin(a)),(1.3,1.4,1.8),j+70,True)
        k.deck('Off-street ritual combat court',(0,-5,.06),31,24,'paving',.2);k.torus('Ritual inlaid metal circle',(0,-5,.08),7,.045,'bronze','Z',64,6)
    for x,n in[(-15,34),(18,-38),(-32,-41),(28,40)]:
        k.tube('Urban utility mast',[(x,n,0),(x,n,8)],.14,'iron',10,True)
    k.tube('Overhead street cable',[(-15,34,8),(-4,10,7),(9,-14,6.8),(18,-38,8)],.035,'iron',6)
    k.marker('core-play-entrance',(-24,-38,0),'core-play',5);k.marker('station-door',(-39,10,0),'building-entrance',5)
    for p in[(-26,-12),(18,-22),(-32,-42),(44,22)]:k.lamp('Shielded city wall lantern',(*p,0))
    k.features.extend(['Asymmetric six-block urban silhouette rather than mirrored corridor','Actual open station hall, curved canopy and side shops','Off-public-road fractured ritual gate and combat court','Connected condensers, piping, overhead cables and sparse occupied windows'])

def build_wild(k):
    {'forest':forest,'sky':sky,'underground':underground,'anime':anime}[k.id](k)
