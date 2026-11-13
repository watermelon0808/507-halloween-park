"""V3 authored polish for forest, sky, underground and anime.

Executed by the parent's staging-only driver in the V2 Blender build globals.
No live export, layout mutation, renderer setup or material-system replacement.
Coordinates passed to existing helpers are world Y-up metres.
"""
import random as _wild_random


def _wild_distance(x, z, a, b):
    dx, dz = b['x']-a['x'], b['z']-a['z']
    t = max(0, min(1, ((x-a['x'])*dx+(z-a['z'])*dz)/(dx*dx+dz*dz or 1)))
    return math.hypot(x-a['x']-t*dx, z-a['z']-t*dz)


def _wild_discovery_contract():
    data = json.loads((BASE/'output/realm-discoveries-contract.json').read_text(encoding='utf-8'))
    return next(item for item in data['stations'] if item['id'] == ZONE['id'])


def _wild_clear(x, z, radius=1, roads=True):
    b=ZONE['bounds']
    if not (b['minX']+radius+1<x<b['maxX']-radius-1 and b['minZ']+radius+1<z<b['maxZ']-radius-1):return False
    if ZONE.get('radius') and math.hypot(x-ORIGIN[0],z-ORIGIN[2])>ZONE['radius']-radius-2:return False
    if math.hypot(x-ZONE['spawn']['x'],z-ZONE['spawn']['z'])<8+radius:return False
    for h in ZONE['buildings']:
        p=h['position']
        if abs(x-p['x'])<h['width']/2+radius+1.0 and abs(z-p['z'])<h['depth']/2+radius+1.0:return False
    for a in ZONE['activitySpots']:
        if math.hypot(x-a['position']['x'],z-a['position']['z'])<a['radius']+radius+1.5:return False
    game=LAYOUT.get('gameplay',{}).get(ZONE['id'],{})
    for a in list(game.get('targets',[]))+list(game.get('hazards',[])):
        if math.hypot(x-a['position']['x'],z-a['position']['z'])<a.get('radius',4)+radius+2:return False
    discovery=_wild_discovery_contract()
    for p in [discovery['position'],discovery['stand']]:
        if math.hypot(x-p['x'],z-p['z'])<radius+3.5:return False
    if roads:
        for path in ZONE['paths']:
            if any(_wild_distance(x,z,a,b)<path['width']/2+radius+.55 for a,b in zip(path['points'],path['points'][1:])):return False
    if ZONE['id']=='underground':
        if any(math.hypot(x-p['x'],z-p['z'])<radius+2.3 for p in LAYOUT.get('minecartSamples',[])):return False
    return True


def _wild_box(name, bounds):
    record={'id':'polish:'+ZONE['id']+':'+name+':'+str(len(POLISH_COLLIDERS)),**bounds}
    if all(math.isfinite(record[k])for k in ['minX','maxX','minY','maxY','minZ','maxZ']):POLISH_COLLIDERS.append(record)
    return record


def _wild_solid(name, centre, size, mat=None, bevel=.04):
    obj=block('V3 '+name,centre,size,mat or MAT['stone'],bevel)
    x,y,z=centre;w,h,d=size
    _wild_box(name,{'minX':x-w/2,'maxX':x+w/2,'minY':y-h/2,'maxY':y+h/2,'minZ':z-d/2,'maxZ':z+d/2})
    return obj


def _wild_branch(name, points, radii, mat=None, physical=False, sides=9):
    obj=tapered_branch('V3 '+name,points,radii,mat or MAT['wood'],sides)
    if physical:
        for i,(a,b)in enumerate(zip(points,points[1:])):
            r=max(radii[i],radii[i+1])
            _wild_box(name,{'minX':min(a[0],b[0])-r,'maxX':max(a[0],b[0])+r,'minY':min(a[1],b[1])-r,'maxY':max(a[1],b[1])+r,'minZ':min(a[2],b[2])-r,'maxZ':max(a[2],b[2])+r})
    return obj


def _wild_stations(path, spacing=10):
    remaining=spacing
    for a,b in zip(path['points'],path['points'][1:]):
        dx,dz=b['x']-a['x'],b['z']-a['z'];length=math.hypot(dx,dz)
        if length<.001:continue
        while remaining<length:
            t=remaining/length
            yield(a['x']+dx*t,a['z']+dz*t,dx/length,dz/length)
            remaining+=spacing
        remaining-=length


def _wild_leaf_spray(name,p,radius,seed,leaves=48):
    rng=_wild_random.Random(seed);x,y,z=p;vertices=[];faces=[]
    for i in range(leaves):
        a=i*2.399963+seed*.17;r=math.sqrt((i+.5)/leaves)*radius
        cx=x+math.cos(a)*r;cz=z+math.sin(a)*r;cy=y+.32*math.sin(a*2)+.38*(1-r/radius)
        angle=a+rng.uniform(-1,1);L=radius*rng.uniform(.22,.35);w=L*.37
        profile=[(-L/2,0,0),(-L*.18,.015,-w),(L*.28,.035,-w*.7),(L/2,.065,0),(L*.25,.015,w*.75),(-L*.24,-.01,w)]
        k=len(vertices);vertices.append((cx,cy+.11,cz))
        for xx,yy,zz in profile:vertices.append((cx+xx*math.cos(angle)-zz*math.sin(angle),cy+yy,cz+xx*math.sin(angle)+zz*math.cos(angle)))
        for j in range(6):faces.append((k,k+1+(j+1)%6,k+1+j))
    return mesh('V3 '+name+' individual folded foliage',vertices,faces,MAT.get('wild-canopy',MAT['leaves']),smooth=True)


def _wild_log(p,length=3.4,angle=0):
    x,y,z=p;sides=14;vertices=[];faces=[]
    for radius in [.34,.215]:
        for end in [-1,1]:
            for j in range(sides):
                a=j/sides*TAU;rr=radius*(1+.045*math.sin(j*2.7));along=end*length/2+.06*math.sin(j)
                vertices.append((x+along*math.cos(angle)-rr*math.sin(a)*math.sin(angle),y+.36+rr*math.cos(a),z+along*math.sin(angle)+rr*math.sin(a)*math.cos(angle)))
    for j in range(sides):
        n=(j+1)%sides
        faces.extend([(j,n,n+sides,j+sides),(j+2*sides,j+3*sides,n+3*sides,n+2*sides),(j,j+2*sides,n+2*sides,n),(j+sides,n+sides,n+3*sides,j+3*sides)])
    mesh('V3 decaying hollow fallen log with true open ends',vertices,faces,MAT['wood'])
    _wild_box('fallen-log',{'minX':min(v[0]for v in vertices),'maxX':max(v[0]for v in vertices),'minY':y,'maxY':y+.72,'minZ':min(v[2]for v in vertices),'maxZ':max(v[2]for v in vertices)})
    for j in range(3):
        a=angle+j*2.1
        _wild_branch('split log bark ridge',[(x-length*.48*math.cos(angle),y+.55+j*.035,z-length*.48*math.sin(angle)),(x,y+.66,z),(x+length*.46*math.cos(angle),y+.57,z+length*.46*math.sin(angle))],[.025,.04,.015],sides=5)


def _wild_fragment(name,p,size,seed=0,physical=True):
    x,y,z=p;sx,sy,sz=size;vertices=[];faces=[];n=10
    for k in range(4):
        t=k/3
        for j in range(n):
            a=j/n*TAU;rr=(1-.36*t)*(.87+.12*math.sin(j*3.1+seed))
            vertices.append((x+math.cos(a)*sx*rr,y+sy*t+.055*sy*math.sin(j*1.8+seed)*t,z+math.sin(a)*sz*rr))
    for k in range(3):
        for j in range(n):a=k*n+j;b=k*n+(j+1)%n;faces.append((a,b,b+n,a+n))
    faces.extend([tuple(range(n-1,-1,-1)),tuple(3*n+j for j in range(n))]);mesh('V3 '+name,vertices,faces,MAT.get('wild-rock',MAT['stone']))
    if physical:_wild_box(name,{'minX':min(v[0]for v in vertices),'maxX':max(v[0]for v in vertices),'minY':y,'maxY':max(v[1]for v in vertices),'minZ':min(v[2]for v in vertices),'maxZ':max(v[2]for v in vertices)})


def _wild_mother_tree():
    h=next(h for h in ZONE['buildings']if h['architecture']=='hollow-mother-tree');p=h['position'];x,y,z=p['x'],p['y'],p['z'];rx,rz=h['width']/2,h['depth']/2
    old=[]
    for obj in list(OBJECTS):
        if obj.get('architecture_program')=='hollow-mother-tree':old.append(obj.name);OBJECTS.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    bark=material('hero-bark',(62,48,33),'wood');MAT['hero-bark']=bark
    n=96;heights=[0,.7,1.4,2.5,3.6,4.5,5.5,6.8,8.5,11,14,17,19,21,23,25,27,29,30.3,31.2]
    def point(angle,hy,inner=False):
        if hy<=21:scale=1
        else:scale=max(.025,math.cos((hy-21)/10.2*math.pi/2))
        if inner:
            rr=-h['wall'];ripple=.035*math.sin(angle*19+hy*.2)
        else:
            # Coalesced lobes, wound swellings and root flare are real vertices.
            rr=1.0+2.3*max(0,1-hy/11)**3
            ripple=.62*(1+math.sin(angle*7+hy*.055))+.30*(1+math.sin(angle*17-hy*.13))
            ripple+=1.2*math.exp(-((hy-9)/4)**2)*max(0,math.sin(angle*5-.4))**5
        return(x+(rx+rr+ripple)*scale*math.cos(angle),y+hy,z+(rz+rr+ripple)*scale*math.sin(angle))
    vertices=[];faces=[];nr=len(heights)
    for inner in [False,True]:
        for hy in heights:
            for j in range(n):vertices.append(point(j/n*TAU,hy,inner))
    shell=nr*n
    def doorway(j):
        # Match the original 32-segment physical doorway exactly (three subdivisions).
        a=(j//3+.5)/32*TAU
        return math.sin(a)>.65 and abs(math.cos(a)*rx)<h['doorWidth']/2+.75
    for row in range(nr-1):
        for j in range(n):
            if heights[row+1]<=h['doorHeight']and doorway(j):continue
            k=row*n+j;kn=row*n+(j+1)%n;faces.append((k,kn,kn+n,k+n));faces.append((shell+k+n,shell+kn+n,shell+kn,shell+k))
    # True thickness at the sides/head of the tree hollow, never a door decal.
    for row in range(nr-1):
        if heights[row]>=h['doorHeight']:continue
        for j in range(n):
            if doorway(j)!=doorway((j-1)%n):
                a=row*n+j;b=a+n;faces.append((a,b,shell+b,shell+a))
    head=heights.index(h['doorHeight'])*n
    for j in range(n):
        if doorway(j):faces.append((head+j,head+(j+1)%n,shell+head+(j+1)%n,shell+head+j))
    for j in range(n):
        a=(nr-1)*n+j;b=(nr-1)*n+(j+1)%n;faces.append((a,b,shell+b,shell+a))
    mesh('V3 fused irregular living tree cave thick bark shell',vertices,faces,bark,smooth=True)
    floor=[(x,y+.015,z)]+[(x+(rx-h['wall'])*math.cos(j/n*TAU),y+.015,z+(rz-h['wall'])*math.sin(j/n*TAU))for j in range(n)]
    mesh('V3 genuine mother-tree heartwood interior floor',floor,[(0,(j+1)%n+1,j+1)for j in range(n)],MAT['wood'])
    # A narrow outer layer around the retained old wall, with the exact open door.
    # Only visible bark is enclosed; no box fills the hollow chamber.
    for sector in range(32):
        angle=(sector+.5)/32*TAU
        for lo,hi in [(0,5.5),(5.5,14),(14,21)]:
            if lo==0 and doorway(sector*3):continue
            points=[]
            for j in range(4):
                a=(sector*3+j)/n*TAU
                for hy in [lo,(lo+hi)/2,hi]:points.extend([point(a,hy),point(a,hy,True)])
            _wild_box('hero-tree-thick-bark',{'minX':min(v[0]for v in points),'maxX':max(v[0]for v in points),'minY':y+lo,'maxY':y+hi,'minZ':min(v[2]for v in points),'maxZ':max(v[2]for v in points)})
    # Bark ridges twist with growth instead of a vertical curtain texture.
    for j in range(42):
        a=j/42*TAU;points=[]
        for k in range(15):
            hy=.15+k*1.95;angle=a+.055*math.sin(hy*.17+j);q=point(angle,hy);points.append((q[0]+math.cos(angle)*.07,q[1],q[2]+math.sin(angle)*.07))
        _wild_branch('mother-tree sinuous raised bark ridge',points,[.13+.06*math.sin(k*.6+j)**2 for k in range(15)],bark,sides=7)
    for number,(a,hy)in enumerate([(math.pi*.32,6),(math.pi*.68,11),(math.pi*1.2,8),(math.pi*1.7,15)]):
        q=point(a,hy);cx=q[0]+math.cos(a)*.45;cz=q[2]+math.sin(a)*.45;verts=[];faces=[];sides=18;rows=9
        for k in range(rows):
            t=k/(rows-1);radius=math.sin(t*math.pi)**.6
            for j in range(sides):
                aa=j/sides*TAU;r=radius*(1+.12*math.sin(aa*5+t*4+number));verts.append((cx+2.2*r*math.cos(aa),y+hy+(t-.5)*5,cz+1.7*r*math.sin(aa)))
        for k in range(rows-1):
            for j in range(sides):a0=k*sides+j;b0=k*sides+(j+1)%sides;faces.append((a0,b0,b0+sides,a0+sides))
        mesh('V3 mother-tree lobed wound burl with folded grain',verts,faces,bark,smooth=True)
        _wild_box('hero-bark-burl',{'minX':min(v[0]for v in verts),'maxX':max(v[0]for v in verts),'minY':min(v[1]for v in verts),'maxY':max(v[1]for v in verts),'minZ':min(v[2]for v in verts),'maxZ':max(v[2]for v in verts)})
    # Tall fused leaders and slanted forked limbs replace the hemisphere silhouette.
    for j in range(8):
        a=j/8*TAU+.22;cx=x+math.cos(a)*(rx+1.6);cz=z+math.sin(a)*(rz+1.6)
        start=(cx,y+8,cz);elbow=(x+math.cos(a)*(rx+2.5),y+22+(j%3),z+math.sin(a)*(rz+3.5));tip=(x+math.cos(a)*((rx+8)+(j%3)*2),y+31+(j%3)*2.5,z+math.sin(a)*(rz+9))
        _wild_branch('mother-tree heavy slanted primary limb',[start,elbow,tip],[1.9,2.1,.6],bark,True,12)
        fork=(tip[0]+math.sin(a)*6,tip[1]+5,tip[2]-math.cos(a)*5)
        _wild_branch('mother-tree split high fork',[elbow,(tip[0],tip[1]-1,tip[2]),fork],[1.3,.65,.13],bark,True,10)
        for layer in range(3):_wild_leaf_spray('asymmetric mother-tree crown',(tip[0]+math.sin(j+layer)*3,tip[1]+1+layer*.9,tip[2]+math.cos(j*.7+layer)*3),8.5-layer*.85,j*31+layer,48)
    # Plate-like roots have a broad ground heel and a thin, raised dorsal edge.
    for j in range(12):
        a=j/12*TAU
        if math.sin(a)>.5 and abs(math.cos(a)*(rx+4))<7:continue
        q=point(a,1.0);reach=4.8+(j%3)*.9;tip=(q[0]+math.cos(a)*reach,y+.03,q[2]+math.sin(a)*reach)
        centre=(q[0]+math.cos(a)*1.5,y+2.3,q[2]+math.sin(a)*1.5)
        _wild_branch('mother-tree broad grounded buttress root',[tip,centre,(q[0],y+7.5,q[2])],[.18,.95,1.15],bark,True,10)
        width=.7;tx,tz=-math.sin(a)*width,math.cos(a)*width
        mesh('V3 mother-tree raised plate root dorsal fin',[(tip[0]+tx,y+.03,tip[2]+tz),(tip[0]-tx,y+.03,tip[2]-tz),(q[0]-tx,y+.1,q[2]-tz),(q[0],y+5.2,q[2]),(q[0]+tx,y+.1,q[2]+tz)],[(0,1,2,3,4)],bark)
    POLISH_REPORT['motherTree']={'replacedEditableComponents':len(old),'thickHollowBody':True,'oldDoorAngularSegmentsPreserved':True,'oldInteriorFloor':y,'primaryForks':8,'barkRidges':42,'canopyLayers':24,'noHemisphereRoofComponent':True}


def _wild_forest():
    MAT['wild-canopy']=material('wild-canopy',(42,65,42),'ground')
    _wild_mother_tree()
    paths=ZONE['paths'][:3];y=ZONE['floor'];rank=[]
    for i,item in enumerate(LAYOUT['ecology']['forest']):
        p=item['position'];distance=min(_wild_distance(p['x'],p['z'],a,b)for path in paths for a,b in zip(path['points'],path['points'][1:]))
        rank.append((distance,i,item))
    for _,i,item in sorted(rank,key=lambda a:a[0])[:27]:
        top=item['trunk'][-1];s=item['size'];x,z=top['x'],top['z']
        for layer in range(3):
            _wild_leaf_spray('interlocking mature canopy tier',(x+math.sin(i+layer)*2.3*s,top['y']+1.7+layer*1.05,z+math.cos(i*.8+layer)*2*s),(5.5-layer*.55)*s,i*7+layer,42)
    pockets=0
    for path in paths:
        for i,(x,z,tx,tz)in enumerate(_wild_stations(path,9)):
            for side in [(-1 if i%2 else 1),(1 if i%2 else -1)]:
                offset=path['width']/2+2.35;xx=x-tz*offset*side;zz=z+tx*offset*side
                if not _wild_clear(xx,zz,1.25):continue
                for j in range(2):fern((xx+math.sin(j*2.4)*.6,y,zz+math.cos(j*2.4)*.6),1.0+j*.2,i+j)
                for j in range(3):lathe('V3 clustered shelf mushroom',(xx+.6+j*.22,y,zz-.3),[(.045,0),(.045,.2+j*.045),(.19,.24+j*.045),(.22,.3+j*.045),(.08,.37+j*.045)],MAT['accent'],10)
                if pockets%4==0 and _wild_clear(xx,zz,2.3):_wild_log((xx,y,zz),3.5,math.atan2(tz,tx)+.3)
                if pockets%3==0:_wild_fragment('mossy off-trail soil and root hummock',(xx,y-.08,zz),(1.35,.43,1.1),pockets)
                pockets+=1;break
            if pockets>=34:break
        if pockets>=34:break
    # The root spans are overhead landmarks, not new walkable/fake bridge decks.
    arrival=paths[0];a,b=arrival['points'][:2];dx,dz=b['x']-a['x'],b['z']-a['z'];L=math.hypot(dx,dz);nx,nz=-dz/L,dx/L
    for number,t in enumerate([.30]):
        cx=a['x']+dx*t;cz=a['z']+dz*t;points=[];radii=[]
        for j in range(19):
            s=j/18;u=(s*2-1)*8.5;h=5.8*math.sin(s*math.pi)**.64
            points.append((cx+nx*u+math.sin(s*TAU)*.5,y+h,cz+nz*u));radii.append(.44+.32*abs(s*2-1))
        _wild_branch('ancient overhead wind-fallen root span '+str(number),points,radii,physical=True,sides=10)
        for j in [5,9,13]:
            p=points[j];_wild_leaf_spray('root crown moss fern',(p[0],p[1]+.4,p[2]),1.5,number*9+j,18)
    POLISH_REPORT['understoryPockets']=pockets
    POLISH_REPORT['features']=['Rebuilt thick hollow mother-tree with fused leaders, burls and asymmetric crown','Interlocking folded-leaf canopy above retained trunks',str(pockets)+' paired understory pockets with hollow logs and fungi','One connected overhead root span; no new walking level']
    POLISH_REPORT['reviewViews']=[{'name':'hero-tree','position':[-520,3.2,-400],'target':[-520,19,-466],'lens':16},{'name':'arrival-roots','position':[-409,2.2,-417],'target':[-443,3,-407],'lens':29}]


def _wild_sky():
    x,y,z=ORIGIN
    # Replace the old uniformly round ecological stones in this V3 copy only.
    removed=[]
    for obj in list(OBJECTS):
        if obj.name.startswith('Sky wind cut weathered floating stone'):
            removed.append(obj.name);OBJECTS.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    for index,item in enumerate(LAYOUT['ecology']['sky']):
        p=item['position'];s=item['size']
        _wild_fragment('split wind-eroded air-port crag',(p['x'],p['y'],p['z']),(1.7*s,4.8*s,1.5*s),index,False)
    POLISH_REPORT['replacedRoundStoneCount']=len(removed)
    # A moored aerial work skiff is scenery: no new transport or boarding claim.
    hx,hz=x+22,z+58
    hull=[];faces=[];n=12
    for k in range(7):
        t=k/6;long=-5.5+11*t;w=1.5*math.sin(math.pi*t)**.55+.08
        for j in range(n):a=j/n*TAU;hull.append((hx+w*math.cos(a),y+8.2+.8*math.sin(a),hz+long))
    for k in range(6):
        for j in range(n):a=k*n+j;b=k*n+(j+1)%n;faces.append((a,b,b+n,a+n))
    faces.extend([tuple(range(n-1,-1,-1)),tuple(6*n+j for j in range(n))]);mesh('V3 suspended copper-ribbed air-port work skiff',hull,faces,MAT['wood'],.04)
    _wild_box('suspended-skiff-hull',{'minX':hx-1.6,'maxX':hx+1.6,'minY':y+7.35,'maxY':y+9.05,'minZ':hz-5.55,'maxZ':hz+5.55})
    for zz in [-4,-2,0,2,4]:
        pts=[(hx+1.55*math.cos(j/16*math.pi),y+8.2+.85*math.sin(j/16*math.pi),hz+zz)for j in range(17)]
        tube('V3 skiff transverse copper rib',pts,.055,MAT['metal'],6)
    for side in [-1,1]:
        tube('V3 skiff sculpted rising bow rail',[(hx+side*1.2,y+8.6,hz-3.8),(hx+side*.75,y+9.4,hz-5),(hx,y+9.7,hz-5.65)],.075,MAT['metal'],9)
        for zz in [-3.2,-1.6,0,1.6,3.2]:tube('V3 aerial workboat open rail stanchion',[(hx+side*1.35,y+8.35,hz+zz),(hx+side*1.35,y+9.1,hz+zz)],.045,MAT['metal'],7)
        tube('V3 skiff open longitudinal guardrail',[(hx+side*1.35,y+9.1,hz-3.3),(hx+side*1.35,y+9.1,hz+3.3)],.055,MAT['metal'],7)
        fin=[(hx+side*1.1,y+8.1,hz+3.4),(hx+side*3.0,y+8.8,hz+4.7),(hx+side*1.0,y+9.25,hz+4.4)]
        mesh('V3 workboat swept stabilizer fin',fin,[(0,1,2)],MAT['roof'])
    for zz in [-1.6,1.0]:
        pts=[(hx-1.5+3*j/16,y+9.0+1.7*math.sin(j/16*math.pi),hz+zz)for j in range(17)]
        _wild_branch('workboat curved open canopy rib',pts,[.065]*17,MAT['metal'],True,8)
    cloth=[]
    for zz in [-1.6,1.0]:
        for j in range(17):cloth.append((hx-1.5+3*j/16,y+9.0+1.7*math.sin(j/16*math.pi),hz+zz))
    mesh('V3 air-port boat curved canvas half shelter',cloth,[(j,j+1,j+18,j+17)for j in range(16)],MAT['roof'])
    for side in [-1,1]:
        px=hx+side*5;pz=hz+3
        lathe('V3 air-port mooring bollard foot',(px,y,pz),[(.7,0),(.7,.2),(.45,.35),(.35,.7)],MAT['metal'],14)
        _wild_branch('forked air-port tether mast',[(px,y+.3,pz),(px,y+4,pz),(px-side*.8,y+6.2,pz-.5)],[.28,.19,.12],MAT['metal'],True,10)
        ring('V3 mooring rope anchor eye',(px-side*.8,y+6.25,pz-.5),.37,MAT['metal'],True,.065,24)
        tube('V3 visible taut skiff mooring rope',[(px,y+5.8,pz),(hx+side*2,y+6.5,hz+1),(hx+side*1.2,y+8.65,hz-1)],.045,MAT['wood'],7)
        for j in range(6):tube('V3 windsock curved cloth seam',[(px-side*.8,y+5.5,pz-.5),(px+side*(.2+j*.1),y+5.2,pz+1+j*.22)],.018,MAT['trim'],5)
    # Broken ribs frame the side skyline without entering the flight-ring route.
    for side in [-1,1]:
        cx=x+side*77;cz=z-7
        points=[(cx,y+.6+19*math.sin(j/20*math.pi),cz-12+24*j/20)for j in range(17)]
        _wild_branch('fractured outer sky-buttress rib',points,[.65-j*.022 for j in range(17)],MAT['trim'],True,10)
        for j in [0,5,11,16]:
            p=points[j];tube('V3 exposed broken rib iron strap',[(p[0]-.65,p[1]-.12,p[2]),(p[0],p[1]+.55,p[2]),(p[0]+.65,p[1]-.12,p[2])],.055,MAT['metal'],7)
    # Armillary mounted on the existing observatory roof: clear centre and rings.
    roof=(x,y+15.5,z-32)
    lathe('V3 roof observatory instrument plinth',roof,[(.8,0),(.8,.3),(.45,.5),(.35,1.6)],MAT['metal'],14)
    _wild_box('observatory-instrument-plinth',{'minX':x-.8,'maxX':x+.8,'minY':roof[1],'maxY':roof[1]+1.6,'minZ':roof[2]-.8,'maxZ':roof[2]+.8})
    for tilt in [-.72,0,.72]:
        points=[]
        for j in range(49):
            a=j/48*TAU;points.append((x+2.4*math.cos(a),roof[1]+3+2.4*math.sin(a)*math.cos(tilt),roof[2]+2.4*math.sin(a)*math.sin(tilt)))
        _wild_branch('observatory thin brass armillary ring',points,[.055]*len(points),MAT['metal'],True,7)
    POLISH_REPORT['features']=['Tethered authored aerial skiff and forked mooring masts','Two fractured sky buttress ribs','Roof-mounted three-axis open armillary instrument']


def _wild_underground():
    x,y,z=ORIGIN;count=0
    for path in ZONE['paths'][:3]:
        for i,(cx,cz,tx,tz)in enumerate(_wild_stations(path,14)):
            side=-1 if i%2 else 1;off=path['width']/2+3.5;xx=cx-tz*off*side;zz=cz+tx*off*side
            if not _wild_clear(xx,zz,2.1):continue
            _wild_fragment('tilted exposed ore-seam strata',(xx,y-.05,zz),(2.0,2.6+(i%3)*.7,1.6),i)
            for j in range(4):
                tube('V3 mineral vein in fractured rock',[(xx-1.5+j*.18,y+.45+j*.42,zz+1.35),(xx+.15,y+.7+j*.44,zz+1.48),(xx+1.25,y+.55+j*.44,zz+1.2)],.035,MAT['glow']if j==1 else MAT['metal'],5)
            count+=1
            if count>=14:break
        if count>=14:break
    # External forge furniture hugs an existing factory flank, away from its door.
    h=next(h for h in ZONE['buildings']if h['id'].endswith('workshop'));p=h['position'];wx=p['x']+h['width']/2+2.0;wz=p['z']
    _wild_solid('forge workbench thick top',(wx,y+.95,wz),(1.25,.16,3.4),MAT['wood'])
    for dz in [-1.25,1.25]:
        for dx in [-.43,.43]:_wild_solid('forge workbench angled leg',(wx+dx,y+.45,wz+dz),(.17,.9,.2),MAT['metal'])
    lathe('V3 forged anvil pedestal',(wx,y+1.03,wz),[(.36,0),(.28,.35),(.5,.48),(.52,.68)],MAT['metal'],8)
    _wild_box('anvil',{'minX':wx-.52,'maxX':wx+.52,'minY':y+1.03,'maxY':y+1.71,'minZ':wz-.52,'maxZ':wz+.52})
    for j in range(4):tube('V3 blacksmith curved tongs',[(wx-.2+j*.14,y+1.08,wz+.6),(wx-.1+j*.14,y+1.13,wz+1),(wx-.3+j*.14,y+1.12,wz+1.3)],.025,MAT['metal'],6)
    # A real furnace mouth with iron arch, curved chimney and slatted hood.
    fx=wx;fz=wz-4
    for side in [-1,1]:_wild_solid('forge firebox jamb',(fx+side*.7,y+.65,fz),(.24,1.3,1.3),MAT['stone'])
    _wild_solid('forge firebox rear',(fx,y+.65,fz-.55),(1.4,1.3,.2),MAT['stone'])
    _wild_solid('forge hearth base',(fx,y+.12,fz),(1.6,.24,1.4),MAT['stone'])
    for j in range(8):tube('V3 forge iron hearth grate',[(fx-.55+j*.15,y+.35,fz-.5),(fx-.55+j*.15,y+.35,fz+.45)],.025,MAT['metal'],6)
    for j in range(4):_wild_fragment('forged ember-stained clinker',(fx-.4+j*.25,y+.36,fz),( .16,.12,.28),j,False)
    _wild_branch('forge curved chimney uptake',[(fx,y+1.5,fz),(fx,y+3.5,fz),(p['x']+h['width']/2,y+4.1,fz),(p['x']+h['width']/2-.3,y+9,fz)],[.55,.43,.3,.3],MAT['metal'],True,12)
    LIGHT_MARKERS.append({'id':'polish-underground-forge','position':{'x':fx,'y':y+.7,'z':fz+.35},'color':'#d29459','intensity':75})
    # Ventilation detail is attached high on the existing mine-head, not a new room.
    head=next(h for h in ZONE['buildings']if h['id'].endswith('landmark'));p=head['position'];vx=p['x']-9;vz=p['z']
    _wild_branch('mine-head ventilation riser',[(vx,y+12,vz),(vx,y+24,vz),(vx+4,y+25.5,vz)],[.65,.65,1.2],MAT['metal'],True,12)
    for j in range(5):ring('V3 ventilation expansion joint',(vx,y+13+j*2,vz),.7,MAT['metal'],False,.055,24)
    for dx in [-.65,.65]:tube('V3 ventilation service ladder rail',[(vx+dx,y+3,vz+.8),(vx+dx,y+22,vz+.8)],.055,MAT['metal'],7)
    for j in range(25):tube('V3 ventilation ladder rung',[(vx-.65,y+3+j*.7,vz+.8),(vx+.65,y+3+j*.7,vz+.8)],.038,MAT['metal'],6)
    POLISH_REPORT['features']=['Fourteen layered ore-seam outcrops along retained routes','Connected external forge workbench, anvil, firebox and chimney','Mine-head ventilation expansion joints and service ladder; cart/handrail untouched']


def _wild_anime():
    x,y,z=ORIGIN
    paint=material('polish-transit-enamel',(30,51,57),'metal',metal=.35)
    # Distinct fan-vault station entrance on the existing first transit shop.
    h=next(h for h in ZONE['buildings']if h['id']=='anime:street-north-0');p=h['position'];sx,sz=p['x'],p['z']+h['depth']/2
    for side in [-1,1]:
        _wild_solid('station portal fluted bronze pier',(sx+side*3.8,y+2.1,sz+1),(.24,4.2,.3),MAT['metal'])
        for j in range(3):tube('V3 station pier carved flute',[(sx+side*3.8-.07+j*.07,y+.3,sz+1.17),(sx+side*3.8-.07+j*.07,y+4,sz+1.17)],.013,MAT['trim'],5)
    for depth in [.2,2.2]:
        pts=[(sx-4.3+8.6*j/24,y+4.2+1.9*math.sin(j/24*math.pi),sz+depth)for j in range(25)]
        _wild_branch('arched transit fan-vault roof rim',pts,[.1]*25,MAT['metal'],True,8)
    for j in range(9):
        xx=sx-4.3+j*8.6/8;hy=y+4.2+1.9*math.sin(j/8*math.pi)
        tube('V3 fan-vault radial roof batten',[(xx,hy,sz+.2),(xx,hy-.08,sz+2.2)],.055,MAT['metal'],7)
    verts=[]
    for depth in [.2,2.2]:
        for j in range(25):verts.append((sx-4.3+j*8.6/24,y+4.2+1.9*math.sin(j/24*math.pi),sz+depth))
    mesh('V3 curved enamel transit canopy plates',verts,[(j,j+1,j+26,j+25)for j in range(24)],paint)
    for j in range(24):
        a,b=verts[j],verts[j+1];_wild_box('transit-canopy-plate',{'minX':a[0],'maxX':b[0],'minY':min(a[1],b[1])-.035,'maxY':max(a[1],b[1])+.035,'minZ':sz+.2,'maxZ':sz+2.2})
    text('V3 small cast station lettering','VEIL LINE',(sx,y+4.7,sz+2.28),.34,MAT['trim'])
    # Store bays are display/repair spaces, not extra solid rooms or fake doors.
    stores=[h for h in ZONE['buildings']if 'street-'in h['id']]
    for index,h in enumerate(stores):
        p=h['position'];xx,zz=p['x'],p['z'];front=1 if 'north'in h['id']else-1;face=zz+front*h['depth']/2
        if index%3==0:
            # Curved scalloped canvas awning, mounted above existing side windows.
            bx=xx+4.5;vertices=[]
            for row in range(7):
                t=row/6
                for j in range(11):vertices.append((bx-2.1+j*.42,y+3.8-.6*math.sin(t*math.pi/2)+.03*math.sin(j*math.pi),face+front*(.1+1.7*t)))
            mesh('V3 repair-shop curved scalloped canvas awning',vertices,[(r*11+j,r*11+j+1,(r+1)*11+j+1,(r+1)*11+j)for r in range(6)for j in range(10)],MAT['roof'])
            _wild_box('shop-awning',{'minX':bx-2.1,'maxX':bx+2.1,'minY':y+3.17,'maxY':y+3.85,'minZ':min(face,face+front*1.8),'maxZ':max(face,face+front*1.8)})
            for side in [-1,1]:tube('V3 curved awning wall bracket',[(bx+side*1.85,y+2.9,face),(bx+side*1.85,y+3.25,face+front*1.6)],.035,MAT['metal'],7)
        if index%4==1:
            tx=xx-4.5;tz=face+front*.7
            _wild_solid('shop open display bench',(tx,y+.77,tz),(2.8,.12,.7),MAT['wood'])
            for side in [-1,1]:_wild_solid('display bench thin leg',(tx+side*1.1,y+.36,tz),(.1,.72,.5),MAT['metal'])
            for j in range(6):lathe('V3 shop individually turned ceramic bottle',(tx-1+j*.4,y+.84,tz),[(.11,0),(.14,.1),(.13,.36),(.055,.43),(.055,.55)],MAT['accent'],10)
        if index%5==2:
            # Blade sign with thickness and a genuinely curved wall bracket.
            sx=xx+5.7;sy=y+4.8
            tube('V3 curved hanging sign bracket',[(sx,sy,face),(sx,sy+.4,face+front*.5),(sx,sy+.3,face+front*1.4)],.045,MAT['metal'],7)
            _wild_solid('projecting corner shop enamel sign',(sx,sy-.4,face+front*1.15),(.1,1.15,.9),paint)
            for j in range(3):tube('V3 corner sign inset metal bars',[(sx+.06,sy-.75+j*.25,face+front*.78),(sx+.06,sy-.75+j*.25,face+front*1.52)],.018,MAT['trim'],5)
        if index%7==2:
            # A curved rooftop cistern breaks the repeating flat street silhouette.
            ty=y+h['height']+1.6;tx=xx+3;tz=zz
            for side in [-1,1]:
                for dz in [-.7,.7]:tube('V3 rooftop cistern thin saddle',[(tx+side*.8,ty-1.4,tz+dz),(tx+side*.8,ty-.1,tz+dz)],.065,MAT['metal'],7)
            lathe('V3 street rooftop domed copper water cistern',(tx,ty,tz),[(.65,0),(1.2,.2),(1.25,1.4),(1.1,1.7),(.45,1.95),(.12,2.0)],MAT['metal'],18)
            _wild_box('rooftop-cistern',{'minX':tx-1.25,'maxX':tx+1.25,'minY':ty,'maxY':ty+2,'minZ':tz-1.25,'maxZ':tz+1.25})
            tube('V3 cistern attached overflow pipe',[(tx+1.2,ty+.7,tz),(tx+1.65,ty+.5,tz),(tx+1.65,ty-1.2,tz)],.055,MAT['metal'],7)
    # An authored parked cycle makes the first repair bay legible at eye height.
    bx=x-79;bz=z+53.4
    for side in [-1,1]:ring('V3 parked cycle actual open-spoke wheel',(bx+side*.72,y+.55,bz),.49,MAT['metal'],True,.045,28)
    for a,b in [((-.72,.55),(-.2,1.12)),((-.2,1.12),(.3,.58)),((.3,.58),(-.72,.55)),((-.2,1.12),(.49,1.12)),((.49,1.12),(.72,.55)),((.72,.55),(.3,.58))]:tube('V3 cycle triangulated frame',[(bx+a[0],y+a[1],bz),(bx+b[0],y+b[1],bz)],.032,paint,7)
    tube('V3 cycle bent handlebar',[(bx+.49,y+1.12,bz),(bx+.38,y+1.45,bz),(bx+.65,y+1.45,bz)],.025,MAT['metal'],7)
    _wild_box('parked-cycle',{'minX':bx-1.25,'maxX':bx+1.25,'minY':y,'maxY':y+1.5,'minZ':bz-.12,'maxZ':bz+.12})
    # Broken barrier talismans are painted/metal inlays, not a new combat barrier.
    for j in range(7):
        zz=z+60+j*.36;xx=x+13+math.sin(j*.8)*.45
        mesh('V3 narrow broken ward inlay',[(xx,y+.035,zz),(xx+.06,y+.035,zz),(xx+.4,y+.035,zz+.28),(xx+.34,y+.035,zz+.28)],[(0,1,2,3)],MAT['metal'])
    POLISH_REPORT['features']=['Sculpted fan-vault Veil Line station entrance on retained shop','Varied curved shop awnings, open product displays and projecting signs','Parked repair cycle and broken ward street inlays; no new rail route']


def _wild_keeper(part, author):
    spec=_wild_discovery_contract()['model']['parts'][part]
    q=spec['pivot'];pivot=Vector(xyz((q['x'],q['y'],q['z'])));start=len(OBJECTS)
    author()
    for obj in OBJECTS[start:]:
        if obj.type!='MESH':raise RuntimeError('Discovery pivots require authored mesh parts, not fonts')
        obj.data.transform(Matrix.Translation(-pivot));obj.location=pivot
        obj['keep_dynamic']=True;obj['mission_part']='discovery-'+part;obj['modelPart']=part


def _wild_icon(kind,x,y,z,size=.17):
    if kind=='feather':
        tube('V3 cast feather quill',[(x-size*.7,y-size,z),(x+size*.55,y+size,z)],.014,MAT['metal'],6)
        for side in [-1,1]:
            for j in range(4):
                t=j/4;cx=x-size*.5+t*size;cy=y-size*.8+t*size*1.6
                tube('V3 feather cut vane',[(cx,cy,z),(cx+side*size*.55,cy+size*.15,z)],.012,MAT['trim'],5)
    elif kind in ['moon','hoof']:
        pts=[(x+size*math.cos(.25*math.pi+j/20*1.5*math.pi),y+size*math.sin(.25*math.pi+j/20*1.5*math.pi),z)for j in range(21)]
        tube('V3 crescent or open hoof symbol',pts,.023,MAT['metal'],7)
    elif kind=='toes':
        for side in [-1,0,1]:
            tube('V3 three separate claw impression',[(x+side*size*.6,y-size*.6,z),(x+side*size*.8,y+size*.7,z)],.035,MAT['metal'],7)
    elif kind=='sun':
        ring('V3 sun punched ticket mark',(x,y,z),size*.65,MAT['metal'],True,.02,20)
        for j in range(8):
            a=j/8*TAU;tube('V3 sun ticket rays',[(x+size*.8*math.cos(a),y+size*.8*math.sin(a),z),(x+size*1.1*math.cos(a),y+size*1.1*math.sin(a),z)],.012,MAT['metal'],5)
    else:
        pts=[]
        for j in range(11):a=math.pi/2+j/10*TAU;r=size*(1 if j%2==0 else .43);pts.append((x+r*math.cos(a),y+r*math.sin(a),z))
        tube('V3 five-point inset star mark',pts,.018,MAT['metal'],6)


def _wild_discovery():
    id=ZONE['id'];site=_wild_discovery_contract()
    def author():
        # Shared mechanics remain legible, but each supporting body is different.
        if id=='sky':
            for side in [-1,1]:
                tube('V3 wind-letter curved bronze leg',[(side*.88,.04,-.35),(side*.55,.55,0),(side*.73,1.15,-.12)],.105,MAT['metal'],10)
                lathe('V3 wind-letter fluted foot',(side*.88,0,-.35),[(.21,0),(.21,.08),(.12,.17)],MAT['metal'],12)
                tube('V3 feathered brass wind vane',[(side*.75,1.12,-.12),(side*1.1,1.6,-.18),(side*1.17,2.02,-.22)],.065,MAT['metal'],8)
                _wild_icon('feather',side*.93,1.75,-.2,.21)
            tube('V3 letter instrument central spine',[(0,.2,-.2),(0,1.1,-.12),(0,2.03,-.08)],.075,MAT['metal'],10)
        elif id=='forest':
            stump=lathe('V3 hollow root observation stump',(0,0,0),[(.82,0),(.72,.15),(.64,.65),(.72,.95),(.54,1.02)],MAT['wood'],15)
            stump.data.transform(Matrix.Diagonal((1,.74,1,1)))
            for j in range(7):
                a=j/7*TAU
                tapered_branch('V3 root stand spread buttress',[(math.cos(a)*1.0,.02,math.sin(a)*.54),(math.cos(a)*.7,.28,math.sin(a)*.4),(math.cos(a)*.5,.7,math.sin(a)*.35)],[.08,.17,.18],MAT['wood'],8)
            tube('V3 crooked observation stand back support',[(0,.7,-.3),(-.12,1.5,-.23),(0,2,-.16)],.11,MAT['wood'],10)
            for j in range(3):lathe('V3 physical footprint specimen tray',(-.7+j*.7,.96,.12),[(.24,0),(.24,.07),(.19,.1)],MAT['trim'],12)
        elif id=='underground':
            for side in [-1,1]:
                block('V3 riveted mine-clock foot',(side*.75,.09,0),(.44,.18,.8),MAT['metal'],.04)
                tube('V3 mine-clock arched support',[(side*.75,.16,0),(side*.85,1.1,-.22),(side*.6,2.03,-.18)],.085,MAT['metal'],10)
            tube('V3 riveted mine-clock top beam',[(-.65,2.03,-.18),(.65,2.03,-.18)],.09,MAT['metal'],10)
            for j in range(3):
                xx=-.7+j*.7;top=[1.54,1.79,2.0][j]
                tube('V3 low middle high true tuning fork',[(xx-.11,top,-.1),(xx-.11,1.05,-.1),(xx+.11,1.05,-.1),(xx+.11,top,-.1)],.026,MAT['trim'],8)
            for side in [-1,1]:
                for yy in [.35,.65,.95]:ellipsoid('V3 mine-clock actual rivet',(side*.8,yy,.06),(.034,.034,.026),MAT['trim'],8,5)
            # A thin hollow bell, with an annular lip rather than a solid bottom.
            profile=[(.26,0),(.26,.05),(.21,.12),(.13,.27),(.05,.36),(.025,.39),(.025,.36),(.045,.33),(.11,.24),(.19,.10),(.23,.04),(.23,0)]
            vertices=[];faces=[];n=18
            for radius,hy in profile:
                for j in range(n):a=j/n*TAU;vertices.append((.87+radius*math.cos(a),1.53+hy,-.18+radius*math.sin(a)))
            for row in range(len(profile)):
                for j in range(n):a=row*n+j;b=row*n+(j+1)%n;c=((row+1)%len(profile))*n+(j+1)%n;d=((row+1)%len(profile))*n+j;faces.append((a,b,c,d))
            mesh('V3 suspended hollow riveted shift bell',vertices,faces,MAT['metal'])
            tube('V3 true bell hanging strap',[(.87,1.92,-.18),(.87,2.03,-.18),(.61,2.03,-.18)],.026,MAT['metal'],7)
        else:
            paint=MAT.get('polish-ticket-enamel')
            if not paint:paint=material('polish-ticket-enamel',(36,55,59),'metal',metal=.3);MAT['polish-ticket-enamel']=paint
            outline=[(-.88,.12),(-.88,1.64),(-.65,2.0),(.65,2.0),(.88,1.64),(.88,.12)];verts=[]
            for zz in [-.36,.30]:verts.extend((xx,yy,zz)for xx,yy in outline)
            n=len(outline);faces=[tuple(range(n-1,-1,-1)),tuple(n+j for j in range(n))]+[(j,(j+1)%n,(j+1)%n+n,j+n)for j in range(n)]
            mesh('V3 cast arched enamel lost-ticket machine',verts,faces,paint,.055)
            for side in [-1,1]:block('V3 ticket-machine cast foot',(side*.62,.08,0),(.38,.16,.85),MAT['metal'],.04)
            block('V3 actual ticket outlet hood',(0,.68,.39),(1.12,.15,.24),MAT['metal'],.035)
            for side in [-1,1]:tube('V3 station signal rear upright',[(side*.66,1,-.32),(side*.66,2.08,-.32)],.045,MAT['metal'],8)
        # Three visual samples plus real, small engraved numerals.
        symbols={'sky':['feather','moon','star'],'forest':['hoof','toes','feather'],'anime':['sun','moon','star']} .get(id)
        for j in range(3):
            xx=-.62+j*.62
            block('V3 numbered specimen inset tile',(xx,1.09,.355),(.48,.43,.055),MAT['wood']if id=='forest'else MAT['trim'],.035)
            if symbols:_wild_icon(symbols[j],xx,1.13,.397,.13)
            else:
                for k in range(j+1):tube('V3 mine bell engraved pitch bars',[(xx-.12+k*.11,1.01,.397),(xx-.12+k*.11,1.23,.397)],.017,MAT['metal'],6)
            text('V3 discovery fixed sample number',str(j+1),(xx, .82,.405),.135,MAT['metal'])
        # Needle dial and its discrete tick marks have an actual supporting back.
        ring('V3 mechanical timing dial rim',(0,1.83,.055),.27,MAT['metal'],True,.029,28)
        for j in range(13):
            a=.15*math.pi+j/12*.7*math.pi
            tube('V3 timing dial engraved tick',[(math.cos(a)*.22,1.83+math.sin(a)*.22,.085),(math.cos(a)*.255,1.83+math.sin(a)*.255,.085)],.008,MAT['trim'],5)
        _wild_keeper('reveal',lambda:[block('V3 hinged clue-cover with real thickness',(0,1.39,.04),(1.16,.52,.065),MAT['wood']if id=='forest'else MAT['metal'],.025),tube('V3 visible clue-cover top hinge',[(-.61,1.65,.04),(.61,1.65,.04)],.035,MAT['metal'],8)])
        def selector():
            ring('V3 selector knurled rim',(0,1.55,.1),.17,MAT['metal'],True,.035,24)
            tube('V3 selector physical index',[(0,1.55,.1),(0,1.74,.13)],.025,MAT['trim'],7)
            if id=='forest':lathe('V3 seedpod whistle selector bead',(0,1.48,.12),[(.06,0),(.10,.07),(.06,.16)],MAT['wood'],10)
        _wild_keeper('selector',selector)
        # Body-supported hand button: the cap is exactly at the shared contact.
        tube('V3 real projecting control housing',[(.22,1.2,.29),(.22,1.2,.91)],.09,MAT['metal'],12)
        _wild_keeper('trigger',lambda:[tube('V3 moving control spindle',[(.22,1.2,.83),(.22,1.2,1.05)],.044,MAT['metal'],10),ellipsoid('V3 actual hand-contact push cap',(.22,1.2,1.05),(.078,.078,.055),MAT['wood']if id=='forest'else MAT['trim'],14,8)])
        _wild_keeper('needle',lambda:tube('V3 moving timing needle',[(0,1.83,.1),(-.2,1.91,.115)],.016,MAT['trim'],6))
        def reward():
            if id=='forest':
                lathe('V3 earned carved seedpod',(0,1.97,0),[(.025,0),(.11,.1),(.1,.19),(.015,.25)],MAT['wood'],12)
            else:
                block('V3 delivered thank-you letter',(0,2.09,0),(.32,.22,.035),MAT['trim'],.015)
                for side in [-1,1]:tube('V3 envelope engraved fold',[(side*.15,2.18,.026),(0,2.08,.026)],.008,MAT['metal'],5)
        _wild_keeper('reward',reward)
    template(site['template'],author)
    POLISH_REPORT['discovery']={'id':id,'template':site['template'],'station':site['position'],'yaw':site['yaw'],'front':'+Z','templateOrigin':[0,0,0],'parts':site['model']['parts'],'contact':site['model']['interactionPoint'],'symbols':site['symbols'],'theme':site['theme']}


def polish_wild_zone():
    if ZONE['id']not in ['forest','sky','underground','anime']:return
    for obj in OBJECTS:obj['wild_v3_baseline']=True
    MAT['wild-rock']=material('wild-rock',(90,96,88),'ground')
    {'forest':_wild_forest,'sky':_wild_sky,'underground':_wild_underground,'anime':_wild_anime}[ZONE['id']]()
    # Discovery sculpture is defined below and shares only the pivot contract.
    if '_wild_discovery'in globals():_wild_discovery()
    POLISH_REPORT['status']='authored-v3-under-review'
    POLISH_REPORT['userApproved']=False
    POLISH_REPORT['budgetTriangles']={'forest':90000,'sky':55000,'underground':50000,'anime':70000}[ZONE['id']]
    added=[obj for obj in OBJECTS if not obj.get('wild_v3_baseline')]
    for obj in OBJECTS:
        if 'wild_v3_baseline'in obj:del obj['wild_v3_baseline']
    POLISH_REPORT['newEditableObjects']=len(added)
    POLISH_REPORT['approxAddedTriangles']=sum(sum(max(0,len(p.vertices)-2)for p in o.data.polygons)for o in added if o.type=='MESH')
    POLISH_REPORT['oldFloorAndLayoutPreserved']=True
