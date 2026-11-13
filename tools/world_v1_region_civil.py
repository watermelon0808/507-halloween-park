"""Three new civil compositions, with different plans and actual openings.

Native local (east,north,height); RegionKit applies the shared world origin.
"""
import math,random
T=math.tau

def hall(k,name,p,w,d,h,door=4,material='stone',roof=True,yaw=0):
    with k.frame(p,yaw):
        k.foundation_deck(name+' bearing finished floor',(0,0,.045),w,d,'paving')
        q=k.point((0,-d/2-6,0));ground=k.ground_height(q.x-k.origin.x,q.y-k.origin.y)
        if ground is not None and ground<p[2]-.18:
            rise=p[2]+.045-ground;k.stairs(name+' grounded entrance steps',(0,-d/2-6,ground-p[2]),door+1,6,rise,max(2,math.ceil(rise/.18)))
        for side in[-1,1]:k.box(name+' returned side masonry',(side*(w/2-.45),0,h/2),(.9,d,h),material,.035,True)
        k.box(name+' rear wall',(0,d/2-.45,h/2),(w,.9,h),material,.035,True)
        # Every front bay contains real recessed air/glass, not a window decal.
        bays=max(3,round(w/4.8));bays+=1 if bays%2==0 else 0;cell=w/bays
        for i in range(bays):
            x=-w/2+cell*(i+.5);ww=min(2.5,cell-.7)
            if i==bays//2:
                for side in[-1,1]:k.box(name+' door jamb',(x+side*(door/2+.20),-d/2,h/2),(.4,.9,h),material,.025,True)
                k.box(name+' portal head',(x,-d/2,(5.8+h)/2),(door,.9,h-5.8),material,.025,True);k.arch(name+' open deep entrance',(x,-d/2-.08,0),door,5.8,1.25,'trim',.35,22,True)
                continue
            for side in[-1,1]:k.box(name+' window pier',(x+side*(ww/2+(cell-ww)/4),-d/2,h/2),((cell-ww)/2,.85,h),material,.02,True)
            cursor=0
            for row in range(max(1,int(h/5.5))):
                low=1.25+row*5.5;high=min(h-.6,low+3.5)
                if high<=low:continue
                k.box(name+' sill masonry',(x,-d/2,(cursor+low)/2),(ww,.85,low-cursor),material,.02,True)
                k.window(name+' framed genuine aperture',(x,-d/2-.25,low),ww,high-low,True);cursor=high
            if cursor<h:k.box(name+' masonry above windows',(x,-d/2,(cursor+h)/2),(ww,.85,h-cursor),material,.02,True)
        for z in[.22,h*.52,h]:k.box(name+' projecting cornice',(0,-d/2-.15,z),(w+.55,.58,.27),'trim',.025)
        if roof:k.roof(name+' thick gabled slate',(0,0,h),w+1.5,d+1.5,min(7,h*.45),'slate')
        k.marker(name+'-door',(0,-d/2-1,0),'building-entrance',door/2)

def books(k,p,width=4):
    with k.frame(p):
        for x in[-width/2,width/2]:k.box('Library shelf carved upright',(x,0,1.7),(.17,.5,3.4),'wood_dark',.035)
        for z in[.2,1.05,1.9,2.75,3.5]:
            k.box('Library full depth shelf',(0,0,z),(width+.3,.64,.14),'wood',.025)
            if z>3:continue
            for i in range(int(width/.20)):
                h=.45+.17*math.sin(i*3+z)**2;k.box('Individual bound book',(i*.2-width/2+.12,-.04,z+h/2+.08),(.14,.42,h),'cloth'if i%3 else'sky_cloth',.018)

def greenhouse(k,p):
    with k.frame(p):
        k.foundation_deck('Conservatory real bearing interior',(0,0,.12),15,22,'paving')
        q=k.point((0,-17,0));ground=k.ground_height(q.x-k.origin.x,q.y-k.origin.y)
        if ground is not None and ground<-.1:k.stairs('Conservatory grounded entrance steps',(0,-17,ground),5,6,.12-ground,max(2,math.ceil((.12-ground)/.18)))
        for n in[-11,-7,-3,1,5,9,11]:
            pts=[(-7.5,n,0),(-7.5,n,4)]+[(-7.5*math.cos(i/16*math.pi),n,4+5.4*math.sin(i/16*math.pi))for i in range(17)]+[(7.5,n,0)]
            k.tube('Conservatory connected iron barrel rib',pts,.11,'teal_metal',8)
        for side in[-1,1]:
            k.mesh('Conservatory transparent side glazing',[(side*7.45,-11,.5),(side*7.45,11,.5),(side*7.45,11,4),(side*7.45,-11,4)],[(0,1,2,3)],'glass')
        v=[]
        for i in range(21):
            a=i/20*math.pi
            for n in[-11,11]:v.append((-7.45*math.cos(a),n,4+5.35*math.sin(a)))
        k.mesh('Conservatory curved thin glass roof',v,[(i*2,i*2+1,i*2+3,i*2+2)for i in range(20)],'glass',True)
        for side in[-1,1]:
            for n in[-6,0,6]:
                k.box('Real nursery bench top',(side*4.7,n,1.1),(3.2,3.6,.15),'wood',.035)
                for x in[-1,1]:k.box('Nursery bench leg',(side*4.7+x,n, .53),(.14,2.8,1.06),'wood_dark',.02)
                for j in range(4):
                    k.lathe('Terracotta seed pot',(side*4.7-.8+(j%2)*1.5,n-.8+(j//2)*1.5,1.18),[(.23,0),(.34,.48),(.39,.52),(.30,.58)],'redwood',14)
                    for q in range(5):a=q/5*T;k.tube('Nursery herb leaf',[(side*4.7-.8+(j%2)*1.5,n-.8+(j//2)*1.5,1.65),(side*4.7-.8+(j%2)*1.5+.45*math.cos(a),n-.8+(j//2)*1.5+.45*math.sin(a),2.2)],[.06,.006],'leaf_green',5)
        k.marker('greenhouse-door',(0,-12,0),'building-entrance',3)

def academy(k):
    k.foundation_deck('Academy terraced cloister courtyard',(0,14,.045),39,74,'paving')
    for side in[-1,1]:k.foundation_deck('Reading-wing courtyard connection',(side*28,24,.045),21,8,'paving')
    hall(k,'Academy great library',(0,54,0),40,25,17,5.2)
    hall(k,'Low west reading wing',(-39,37,0),22,20,10.8,3.5,yaw=-.12)
    hall(k,'East lecture wing',(43,38,0),25,23,12.5,3.8,yaw=.14)
    greenhouse(k,(65,68,0))
    k.foundation_deck('Conservatory courtyard east approach',(42,18,.045),46,5,'paving')
    k.foundation_deck('Conservatory courtyard north approach',(65,37.5,.045),5,39,'paving')
    # Two unequal towers frame a real courtyard instead of one rectangular slab.
    for x,n,h,r in[(-24,62,33,4.5),(24,63,26,3.7)]:
        k.foundation_deck('Tower grounded octagonal plinth',(x,n,.02),r*2.6,r*2.6,'stone_dark')
        k.lathe('Academy offset octagonal tower',(x,n,0),[(r*1.2,0),(r*1.2,.4),(r,.8),(r,h-3),(r*1.16,h-2.7),(r*1.16,h-2.2),(r*.95,h-2),(0,h+8)],'stone',12,True)
        for level in[6,12,18]:
            if level<h-3:k.window('Tower deep opening trim',(x,n-r-.10,level),1.8,3.0,True)
        for j in range(8):a=j/8*T;k.box('Tower parapet merlon',(x+r*math.cos(a),n+r*math.sin(a),h-1.7),(.65,.65,1.1),'trim',.04)
    for side in[-1,1]:
        with k.frame((side*19,25,0),math.pi/2):
            for j in range(5):k.arch('Walk-through cloister arcade',(-12+j*6,0,0),4.5,5.2,.9,'trim',.45,16,True)
            k.roof('Cloister thin slate cover',(0,0,6),32,6,2.5,'slate')
        for j in range(4):
            x=side*(16+j*6);k.tube('Great hall flying buttress',[(x,45,0),(x,46,5),(side*15,50,13)],[.7,.6,.45],'trim',10,True)
    for i,(x,n)in enumerate([(-11,18),(0,21),(11,18)]):
        k.lathe('Element teaching plinth',(x,n,0),[(1.5,0),(1.5,.2),(1.1,.4),(1.1,1.2),(1.6,1.35)],'stone_dark',16,True)
        k.torus('Engraved lesson annulus',(x,n,1.42),1.1,.06,'bronze','Z',32,7);k.marker('element-lesson-'+str(i),(x,n-2,0),'mechanism-reservation',2)
    books(k,(-10,61,.05),6);books(k,(10,61,.05),6)
    k.marker('core-play-entrance',(0,14,0),'core-play',6)
    for x,n in[(-14,-10),(14,-10),(-15,31),(15,31),(61,51),(73,51)]:k.lamp('Academy shielded courtyard lamp',(x,n,0))
    k.features.extend(['Asymmetric library, two unequal towers and stepped wings','Walk-through cloister courtyard, flying buttresses and actual nursery conservatory','Enterable library with individual bound books and three lesson positions','West arena reservation and shared station/road geometry remain outside this pack'])

def reef_garden(k):
    from world_v1_region_wild import rock
    coral=k.tint('reef-coral','rock',(.92,.42,.46));coral.name='W1_eroded_rose_coral'
    rng=random.Random(9721)
    for j in range(24):
        a=.38+j/24*T;r=91+(j%4)*8;x=r*math.cos(a);n=r*math.sin(a)
        if x<0 and abs(n)<15:continue
        h=k.ground_height(x,n)
        if h is None or k.origin.z+h>-4:continue
        rock(k,'Reef sedimented foundation',(x,n,h-.2),(1.7+j%3*.35,1.4,1.1),j+140)
        with k.frame((x,n,h+.4),a):
            for branch in range(7):
                ang=branch/7*T;reach=1.3+rng.random()*1.5;height=2+rng.random()*2.7
                mid=(math.cos(ang)*reach*.45,math.sin(ang)*reach*.45,height*.58);tip=(math.cos(ang)*reach,math.sin(ang)*reach,height)
                k.tube('Coral curved primary skeleton',[(0,0,0),mid,tip],[.21,.13,.035],coral,7)
                for direction in[-1,1]:k.tube('Coral forked growing tip',[mid,(tip[0]+direction*.7,tip[1]+.35,height-.25),(tip[0]+direction*.9,tip[1]+.45,height+.55)],[.09,.06,.015],coral,6)
            for blade in range(5):
                dx=-2+blade*.8;v=[]
                for row in range(12):
                    t=row/11;z=t*(2.4+blade*.4);cx=dx+.38*math.sin(t*5+blade);nn=.7+.5*math.sin(t*3+blade);w=.14*math.sin(t*math.pi)**.5
                    v.extend([(cx-w,nn,z),(cx+w,nn+.04,z)])
                k.mesh('Seabed kelp ribbon',v,[(q*2,q*2+1,q*2+3,q*2+2)for q in range(11)],'leaf_green',True)
        if j%5==0:
            with k.frame((x+2,n+2,h),a):
                k.column('Exterior eroded ancient column',(0,0,0),4.5,.65,'stone_dark')
                k.tube('Fallen submerged column shaft',[(1.7,0,.75),(5,1,1.3)],[.6,.55],'stone',16,True)
    k.features.append('External branching coral, kelp and eroded columns anchored to actual sampled seabed; west transit corridor clear')

def dome(k):
    radius=72;height=30;v=[];f=[];rows=25;sides=128
    for i in range(rows+1):
        a=i/rows*math.pi/2
        for j in range(sides):b=j/sides*T;v.append((radius*math.sin(a)*math.cos(b),radius*math.sin(a)*math.sin(b),height*math.cos(a)))
    for i in range(rows):
        for j in range(sides):
            ids=(i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j)
            if any(v[q][0]<-65 and abs(v[q][1])<6.2 and v[q][2]<10 for q in ids):continue
            f.append(ids)
    glass=k.mesh('Dry-city actual thin half-ellipsoid glass shell with west opening',v,f,'glass',True);glass['w1_role']='dome-shell';glass['w1_occluder']=True;mod=glass.modifiers.new('Real thin glazing thickness','SOLIDIFY');mod.thickness=.025
    for j in range(16):
        b=j/16*T;pts=[]
        for i in range(41):
            a=i/40*math.pi/2;p=(72.05*math.sin(a)*math.cos(b),72.05*math.sin(a)*math.sin(b),30.02*math.cos(a))
            if p[0]<-65 and abs(p[1])<6.3 and p[2]<10:continue
            pts.append(p)
        if len(pts)>1:k.tube('Dry-city structural meridian rib',pts,.16,'teal_metal',10)
    for z in[12,21,27]:r=radius*math.sqrt(1-(z/height)**2);k.torus('Dry-city latitude tension ring',(0,0,z),r,.13,'bronze','Z',128,8)
    for x in[-77,-72,-67,-62]:
        with k.frame((x,0,0),math.pi/2):k.arch('West airlock load-bearing open frame',(0,0,0),10,9,1.3,'teal_metal',.4,22,True)
    k.marker('gate-wet',(-81,0,0),'airlock-wet',3);k.marker('gate-dry',(-62,0,0),'airlock-dry',3)

def ocean(k):
    dome(k)
    reef_garden(k)
    # A scalloped marine rotunda with a genuine open front and radial side rooms.
    center=(0,27,0);r=15;h=11.0
    for j in range(20):
        a=j/20*T;x=r*math.cos(a);n=27+r*math.sin(a)
        if math.sin(a)<-.72:continue
        k.column('Tide-palace fluted perimeter column',(x,n,0),h,.7)
        for flute in range(10):
            t=flute/10*T;k.tube('Carved marine column flute',[(x+.56*math.cos(t),n+.56*math.sin(t),.7),(x+.48*math.cos(t),n+.48*math.sin(t),h-.7)],.036,'stone_dark',5)
    for z,rr in[(11,16.1),(11.5,16.5),(12,16.0)]:k.torus('Tide-palace layered circular entablature',(0,27,z),rr,.28,'trim','Z',96,10)
    # Back semicircle is physically enclosed, while front is an open approach.
    for j in range(32):
        a=j/32*T;b=(j+1)/32*T
        if math.sin((a+b)/2)<-.72:continue
        rr=13.6;v=[]
        for z in[0,8.3]:
            for rad,t in[(rr,a),(rr,b),(rr+.75,b),(rr+.75,a)]:v.append((rad*math.cos(t),27+rad*math.sin(t),z))
        k.mesh('Curved marine masonry bay',v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],'stone',solid=True)
    k.deck('Marine palace interior floor',(0,27,.06),23,18,'paving',.18)
    k.arch('Palace true front entry',(0,15,0),7,9.5,1.4,'trim',.55,28,True)
    k.lathe('Palace tiered drum',(0,29,12),[(10.5,0),(10.5,.5),(9,1),(9,4),(10,4.5)],'stone',48)
    for j in range(12):a=j/12*T;k.column('Upper pearl gallery column',(9*math.cos(a),29+9*math.sin(a),12.5),5,.38)
    # A real fluted fan crown: radial ribs and curved shell panels.
    for j in range(17):
        a=-math.pi/2+math.pi*j/16;pts=[(0,33,16),(math.sin(a)*6,33+1.5*math.sin(a*2),20+2*math.cos(a)),(math.sin(a)*10,33,20+6*math.cos(a))];k.tube('Sculpted shell-crown rib',pts,[.26,.22,.10],'trim',10)
        if j<16:
            b=-math.pi/2+math.pi*(j+1)/16;k.mesh('Curved nacre crown panel',[pts[0],pts[1],pts[2],(math.sin(b)*10,33,20+6*math.cos(b)),(math.sin(b)*6,33+1.5*math.sin(b*2),20+2*math.cos(b))],[(0,1,2,3,4)],'stone',True)
    for side in[-1,1]:
        with k.frame((side*31,12,0),side*.25):
            for j in range(4):k.arch('Marine side arcade',(j*4.8-7.2,0,0),3.8,6.1,.75,'trim',.38,18,True)
            k.roof('Small arcaded market canopy',(0,0,6.8),22,8,2.3,'teal_metal')
        for j in range(2):
            with k.frame((side*27,-15+j*12,0),side*.22):
                k.box('Marine carved market counter',(0,0,1.05),(6,1.1,.2),'stone_dark',.08,True)
                for a in range(4):k.lathe('Pearl trading vessel',(a*1.3-2,0,1.2),[(.2,0),(.35,.3),(.30,.6),(.12,.8)],'bronze',14)
    for side in[-1,1]:
        pts=[]
        for j in range(90):a=j/89*math.pi*4.2;r=.14+j/89*3.4;pts.append((side*17+math.cos(a)*r,13.8,11.5+math.sin(a)*r))
        k.tube('Ammonite spiral architectural relief',pts,.17,'bronze',9)
    for r in[23,38,53]:k.torus('Inlaid marine street compass ring',(0,0,.025),r,.025,'bronze','Z',144,5)
    for x,n in[(-46,-16),(-25,-19),(25,-19),(44,-9),(-25,7),(25,7)]:k.lamp('Marine street caged lamp',(x,n,0))
    k.marker('core-play-entrance',(0,11,0),'core-play',5);k.marker('palace-door',(0,13,0),'building-entrance',4)
    k.features.extend(['72m-radius thin ribbed half-ellipsoid with real west opening','Scalloped tide rotunda, shell fan crown and fluted colonnades','Interior street inlays and trading arcades, without duplicating the terrain city platform','West airlock 10m clear width and9m height, aligned to shared wet/dry points'])

def curved_roof(k,name,p,w,d,h):
    with k.frame(p):
        cols=max(10,round(d/.58));rows=max(12,round(w/.62))
        def z(x,n):return h*(1-abs(x)/(w/2))+.95*(abs(x)/(w/2))**7+.55*(abs(n)/(d/2))**7
        for ix in range(rows):
            x0=-w/2+ix*w/rows;x1=x0+w/rows+.03
            for iy in range(cols):
                n0=-d/2+iy*d/cols;n1=n0+d/cols+.035;v=[]
                for xx,nn in[(x0,n0),(x1,n0),(x1,n1),(x0,n1)]:v.append((xx,nn,z(xx,nn)))
                k.mesh(name+' thick lapped ceramic tile',v+[(x,n,z-.10)for x,n,z in v],[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],'slate')
        for side in[-1,1]:k.tube(name+' uplifted eave timber',[(x,side*d/2,z(x,side*d/2)-.14)for x in[-w/2,-w*.35,0,w*.35,w/2]],.17,'wood_dark',9)
        k.tube(name+' central ridge cap',[(0,-d/2-.3,h+.7),(0,0,h),(0,d/2+.3,h+.7)],.23,'stone_dark',10)

def timber_shop(k,name,p,yaw=0):
    with k.frame(p,yaw):
        w,d,h=9,10,7.8;k.deck(name+' floor',(0,0,.08),w,d,'wood',.24)
        for x in[-4,0,4]:
            for n in[-4.5,4.5]:k.lathe(name+' carved timber column',(x,n,0),[(.27,0),(.3,.2),(.18,.5),(.18,h),(.35,h+.2)],'redwood',12,True)
        for side in[-1,1]:k.box(name+' plaster side infill',(side*4.25,0,3.8),(.3,9,7.6),'plaster',.025,True)
        k.box(name+' rear living wall',(0,4.5,3.8),(8.5,.3,7.6),'wood_dark',.025,True)
        for z in[.5,3.8,7.5]:k.box(name+' joined floor beam',(0,-4.5,z),(9,.38,.30),'redwood',.035)
        for j in[-1,1]:
            k.box(name+' open shop sill',(j*2.4,-4.5,1.0),(3.5,.5,.18),'wood',.035)
            for q in range(8):k.tube(name+' upper carved lattice upright',[(j*2.4-1.5+q*.42,-4.6,4.3),(j*2.4-1.5+q*.42,-4.6,6.9)],.035,'wood_dark',5)
            for zz in[4.8,5.5,6.2]:k.tube(name+' upper lattice rail',[(j*2.4-1.6,-4.6,zz),(j*2.4+1.6,-4.6,zz)],.035,'wood_dark',5)
        curved_roof(k,name+' swept main roof',(0,0,h),11,12,3.5)
        k.box(name+' carved shop sign',(0,-4.8,3.3),(6.6,.18,.75),'wood_dark',.025);k.text(name+' sign letters',name.upper(),(0,-4.91,3.05),.5,'ivory')
        for x in[-3.4,3.4]:
            k.tube(name+' lantern bracket',[(x,-4.6,3.8),(x,-5.7,3.8)],.065,'iron',7)
            k.lathe(name+' pleated paper lantern',(x,-5.7,2.6),[(.15,0),(.38,.15),(.48,.5),(.38,.85),(.15,1)],'window_glow',20)
            for a in range(10):angle=a/10*T;k.tube(name+' thin lantern rib',[(x+.15*math.cos(angle),-5.7+.15*math.sin(angle),2.6),(x+.48*math.cos(angle),-5.7+.48*math.sin(angle),3.1),(x+.15*math.cos(angle),-5.7+.15*math.sin(angle),3.6)],.016,'redwood',5)
        k.marker(name+'-door',(0,-6,0),'building-entrance',2)

def ancient(k):
    for name,p,yaw in[('MOON TEA',(-31,-27,0),math.pi/2),('PAPER WORKS',(-29,3,0),math.pi/2),('HERBAL HOUSE',(-28,27,0),math.pi/2),('NIGHT MARKET',(18,-47,0),0)]:timber_shop(k,name,p,yaw)
    with k.frame((24,-8,0),0):
        k.deck('Opera stage polished boards',(0,0,.75),20,12,'wood',.8);k.stairs('Opera stage public treads',(0,-11,0),8,5,.75,4,'stone')
        for x in[-8,8]:
            for n in[-5,5]:
                k.lathe('Opera carved red column',(x,n,.75),[(.5,0),(.5,.25),(.34,.5),(.34,10),(.68,10.3)],'redwood',16,True)
                for dz in[9.2,9.6,10]:k.box('Stacked interlocking dougong',(x,n,dz),(1.4+(dz-9.2)*1.3,.65,.28),'wood_dark',.025)
        k.box('Opera rear performance screen',(0,5.2,5.0),(16,.22,8),'wood_dark',.035,True)
        curved_roof(k,'Opera double swept roof',(0,0,10.8),24,16,4.8);curved_roof(k,'Opera lower porch eave',(0,-3.3,7),23,10,2.8)
        for side in[-1,1]:
            v=[]
            for j in range(26):x=side*(3.2+4.4*j/25);n=-4.9+.18*math.sin(j/25*math.pi*10);v.extend([(x,n,1),(x,n,8.5)])
            k.mesh('Opera thick pleated side curtain',v,[(j*2,j*2+1,j*2+3,j*2+2)for j in range(25)],'cloth',True)
        k.text('Opera carved heading','SHADOW THEATRE',(0,-7.8,8.5),.75,'ivory')
        for side in[-1,1]:
            k.lathe('Opera performance drum',(side*6,0,1),[(.6,0),(.95,.45),(.95,1.15),(.6,1.55)],'redwood',20,True)
            k.torus('Drum tension rim',(side*6,0,2.5),.6,.07,'bronze','Z',32,7)
    # Open timber paifang lies north-west of the public intersection.
    with k.frame((-5,49,4),0):
        for x in[-7,7]:
            ground=k.ground_height(-5+x,49)
            if ground is not None and ground<4:k.box('Water-street gate pier reaches true riverbed',(x,0,(ground-4)/2),(1.8,1.8,4-ground),'stone_dark',.05,True)
            k.column('Water-street stone gatepost',(x,0,0),7,.5,'stone_dark')
        k.box('Paifang joined carved lintel',(0,0,6.6),(17,.8,.8),'redwood',.06);curved_roof(k,'Paifang floating eave',(0,0,7),20,4,2.6)
    for x,n in[(-10,-13),(-10,16),(11,-24),(36,-22),(-12,42)]:k.lamp('Ancient street lantern',(x,n,0))
    k.marker('core-play-entrance',(16,-22,0),'core-play',5)
    k.features.extend(['Compact operable water-street shops with open fronts and upstairs lattice','Double-eave opera stage, joined dougong, curtains and performance drums','Thick individually lapped swept ceramic roofs','Public north-south road kept between asymmetric shop fronts and performance forecourt; root owns canal geometry'])

def build_civil(k):{'ocean':ocean,'academy':academy,'ancient':ancient}[k.id](k)
