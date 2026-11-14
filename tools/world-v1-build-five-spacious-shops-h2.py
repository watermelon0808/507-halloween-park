"""Five individually themed H2 shops, one editable batch and per-room exports.

CPU Blender: -- --build. GPU source review is a separate authorized invocation:
-- --render --gpu --max-seconds 45 [--ids apothecary,clockwork,...].
No original source, live world, server or client is changed.
"""
from pathlib import Path
import argparse,copy,hashlib,importlib.util,json,math,sys,time
import bpy
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/shops-h2/five-05'
P=argparse.ArgumentParser();P.add_argument('--build',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--ids',default='apothecary,clockwork,lanterns,curios,tailor');P.add_argument('--views',default='front-night,inside-day');P.add_argument('--max-seconds',type=float,default=45);P.add_argument('--samples',type=int,default=8)
args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[]);START=time.monotonic()
argv=sys.argv;sys.argv=[argv[0]]
spec=importlib.util.spec_from_file_location('h2_shared_authoring',ROOT/'tools/world-v1-build-spacious-bookshop-h2.py');M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M);sys.argv=argv
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
sha=M.sha
PLAN=read(ROOT/'output/world-v1-main-street-five-shop-footprints.json')
WORLD=read(ROOT/'.runtime/world-v1-published/20261114H1/assets/world-v1/world.json')
TITLES={'apothecary':'暮光魔药铺','clockwork':'发条修理行','lanterns':'夜灯手作工坊','curios':'奇物听音馆','tailor':'月线面具裁缝'}
BRIEFS={'apothecary':'洗叶 · 修剪 · 取苗移栽','clockwork':'转动榫片 · 装配 · 晶核试车','lanterns':'挑选纸样 · 折灯 · 挑空放飞','curios':'聆听示范 · 触贝回奏','tailor':'选面具 · 手作 · 镜前展示'}
COLORS={'apothecary':(.22,.30,.22),'clockwork':(.32,.27,.20),'lanterns':(.33,.18,.13),'curios':(.20,.25,.32),'tailor':(.30,.21,.29)}

def configure(row):
    proposal=row['proposal'];name=row['id'];center=proposal['buildingAnchorNative'];yaw=math.pi/2 if center[0]<0 else -math.pi/2
    M.ROOM=name;M.PREFIX='G_ROOM_'+name+'_';M.CENTER=tuple(center);M.YAW=yaw;M.OUT=OUT
    return center,yaw

def set_room(k,row):
    center,yaw=configure(row);k.frames=[Matrix.Translation(Vector(center))@Matrix.Rotation(yaw,4,'Z')]
    k.current=row;k.tag=row['id'].removeprefix('main-street-');k.axis=-1 if center[0]<0 else 1;k.base=len(k.objects);k.first_solid=len(k.solids);k.first_surface=len(k.surfaces);k.first_light=len(k.lights)
    k.mat['front']=M.C.pbr('H2_'+k.tag+'_mineral_plaster',COLORS[k.tag],.88)
    k.use('EXTERIOR')

def L(k,u,v,h=.08):return (k.axis*u,v-6,h)
def N(k,u,v,h=.08):return list(k.point(L(k,u,v,h)))
def G(k,u,v,h=.08):return M.g(k.point(L(k,u,v,h)))
def box(k,name,u,v,h,w,d,t,mat='wood',solid=False):return k.box(k.tag+' '+name,L(k,u,v,h),(w,d,t),mat,.025,solid)
def surface(k,name,u0,u1,v0,v1,h,mat='wood',thickness=.22):
    obj=k.deck(k.tag+' '+name,L(k,(u0+u1)/2,(v0+v1)/2,h),u1-u0,v1-v0,mat,thickness)
    k.record_solid(k.tag+' '+name+' source slab',[v.co for v in obj.data.vertices]);return obj
def table(k,name,u,v,w,d=1.0,height=1.0,level=0):
    box(k,name+' solid eased top',u,v,level+.08+height,w,d,.16,'wood',True)
    box(k,name+' returned apron',u,v,level+.08+height-.2,w-.1,d-.08,.22,'wood_dark')
    for a in [-1,1]:
        for b in [-1,1]:k.lathe(k.tag+' '+name+' turned leg',L(k,u+a*(w/2-.15),v+b*(d/2-.15),level+.08),[(.09,0),(.11,.10),(.06,height*.55),(.09,height-.05)],'wood_dark',10)
def label(k,title,brief,u,v,h,w=3):k.sign(title,brief,L(k,u,v,h),w,.32)
def safe_roof(k,name,p,w,d,h,mat='slate',style='gable'):
    x,n,z=p
    for j in range(18):
        a=-w/2+w*j/18;b=-w/2+w*(j+1)/18
        rise=lambda q:h*max(0,1-abs(q)/(w/2))**(.65 if style=='swept'else 1)
        vertices=[(x+a,n-d/2,z+rise(a)),(x+b,n-d/2,z+rise(b)),(x+b,n+d/2,z+rise(b)),(x+a,n+d/2,z+rise(a))]
        k.mesh(name+' physical slated strip',vertices+[(vx,vy,vz-.18)for vx,vy,vz in vertices],M.BOX_FACES,mat,solid=True)
    k.tube(name+' continuous ridge cap',[(x,n-d/2-.10,z+h+.06),(x,n+d/2+.10,z+h+.06)],.12,'bronze',8)
    for side in [-1,1]:k.tube(name+' returned thick verge',[(x-w/2,n+side*d/2,z),(x,n+side*d/2,z+h),(x+w/2,n+side*d/2,z)],.12,'trim',8)
def profile_gable(k,name,profile,n,mat='wood_dark'):
    # Real closed front/rear gable, following this particular roof profile.
    vertices=[(x,n,z)for x,z in profile];count=len(vertices);vertices +=[(x,n+.16,z)for x,z in profile]
    faces=[tuple(reversed(range(count))),tuple(range(count,2*count))]+[(j,(j+1)%count,(j+1)%count+count,j+count)for j in range(count)]
    k.mesh(name,vertices,faces,mat)
def bow_window(k,name,x,n,sill,w,h):
    plan=[(x-w/2,n),(x-w*.30,n-.60),(x+w*.30,n-.60),(x+w/2,n)]
    for z in [sill,sill+h]:
        vertices=[(px,pn,z)for px,pn in plan]+[(x+w/2,n+.12,z),(x-w/2,n+.12,z)]
        k.mesh(name+' thick polygonal sill',vertices+[(px,pn,zz-.16)for px,pn,zz in vertices],[tuple(range(6)),tuple(reversed(range(6,12)))]+[(i,(i+1)%6,(i+1)%6+6,i+6)for i in range(6)],'trim')
    for a,b in zip(plan,plan[1:]):
        k.mesh(name+' real canted glass',[(a[0],a[1],sill+.08),(b[0],b[1],sill+.08),(b[0],b[1],sill+h-.08),(a[0],a[1],sill+h-.08)],[(0,1,2,3)],'glass')
    for px,pn in plan:k.tube(name+' structural mullion',[(px,pn,sill),(px,pn,sill+h)],.06,'wood_dark',8)
def stained_arch(k,x,n,z,w=4.5,h=3.0):
    k.arch('Curios full-size arched stone display',(x,n,z),w-.10,h-.06,.24,'trim',.15,22,False)
    spring=(h-.06)*.56;radius=(w-.1)/2
    for j in range(24):
        a=j/24*math.pi;b=(j+1)/24*math.pi
        xl=x-radius*math.cos(a);xr=x-radius*math.cos(b);zl=z+spring+(h-.06-spring)*math.sin(a)**.8;zr=z+spring+(h-.06-spring)*math.sin(b)**.8
        vertices=[(xl,n,zl),(xr,n,zr),(xr,n,z+h),(xl,n,z+h)]
        k.mesh('Curios real curved window upper spandrel',vertices+[(px,pn+.14,zz)for px,pn,zz in vertices],M.BOX_FACES,'front')
    for key,color in [('glass_jade',(.04,.30,.27)),('glass_amber',(.46,.23,.06)),('glass_wine',(.34,.055,.11))]:
        if key not in k.mat:k.mat[key]=M.C.pbr('H2_CURIO_'+key,color,.13,alpha=.40)
    for j in range(12):
        a=-math.pi/2+j/12*math.pi;b=-math.pi/2+(j+1)/12*math.pi;center=(x,n-.045,z+1.35)
        k.mesh('Curios real colored glass fan sector',[center,(x+2.0*math.sin(a),n-.045,z+1.35+1.45*math.cos(a)),(x+2.0*math.sin(b),n-.045,z+1.35+1.45*math.cos(b))],[(0,1,2)],['glass_jade','glass_amber','glass_wine'][j%3])
        k.tube('Curios cast radial stained-glass lead',[center,(x+2.0*math.sin(a),n-.075,z+1.35+1.45*math.cos(a))],.024,'bronze',6)

def custom_glass_groups(objects,tag,room_id,opening,frame):
    """Select actual authored panes, keeping each canted bay face separate."""
    x=opening[0]
    prefix=('Lantern atelier actual clear gallery glass' if tag=='lanterns' else
            'Apothecary glazed botanical storefront real canted glass' if tag=='apothecary'and x>0 else
            'Tailor true projecting cloth showroom real canted glass' if tag=='tailor'and x>0 else
            'Curios real colored glass fan sector' if tag=='curios'and x>0 else
            tag+' front returned window wall recessed display')
    selected=[o for o in objects if o.type=='MESH'and o.get('gRoom')==room_id and o.name.startswith(prefix)and any('glass'in m.name.lower()for m in o.data.materials)]
    if tag=='lanterns':
        inverse=frame.inverted()
        selected=[o for o in selected if abs((inverse@(sum((o.matrix_world@v.co for v in o.data.vertices),Vector())/len(o.data.vertices))).x-x)<.1]
    assert selected,('Missing authored custom glass',tag,opening,prefix)
    return [selected]if tag=='curios'and x>0 else [[o]for o in selected]

def actual_glass_solid_points(objects,half_thickness=.0275):
    """World thin proxy from the visible pane; never reapply its authoring frame."""
    points=[o.matrix_world@v.co for o in objects for v in o.data.vertices]
    normal=None
    for o in objects:
        o.data.calc_loop_triangles()
        for t in o.data.loop_triangles:
            a,b,c=[o.matrix_world@o.data.vertices[i].co for i in t.vertices]
            n=(b-a).cross(c-a)
            if n.length>.00001:normal=n.normalized();break
        if normal is not None:break
    assert normal is not None,'Degenerate authored glass'
    assert max(abs((p-points[0]).dot(normal))for p in points)<.0002,'Glass grouping must be coplanar'
    return [p+normal*(side*half_thickness)for p in points for side in[-1,1]]

def finalize_custom_glass_collisions(k):
    # Bow/arch panes follow their wall openings in the authoring sequence.
    # Their actual meshes replace the temporary opening records; no new visual.
    for pending in getattr(k,'pending_custom_glass',[]):
        groups=custom_glass_groups(k.objects,k.tag,M.ROOM,pending['opening'],k.frames[-1])
        for panel,objects in enumerate(groups):
            previous=k.solids[pending['index']]
            k.record_solid(pending['name']+(' panel '+str(panel)if panel else ''),actual_glass_solid_points(objects))
            if panel==0:
                corrected=k.solids.pop();corrected['id']=previous['id'];k.solids[pending['index']]=corrected
            else:k.solids[-1]['id']=previous['id']+':actual-pane-'+str(panel)
    k.pending_custom_glass=[]

def wall(k,name,n,w,lo,hi,openings):
    old=k.mat['plaster'];k.mat['plaster']=k.mat['front']
    # Custom projecting displays and lattice windows must not have a second,
    # generic triangular window drawn over their actual authored glazing.
    custom=name=='front returned window wall'and (k.tag=='lanterns'and lo>0 or k.tag in ['apothecary','curios','tailor']and lo==0)
    if not custom:M.wall(k,k.tag+' '+name,n,w,lo,hi,openings)
    else:
        edges=sorted(set([-w/2,w/2]+[v for x,ow,sill,oh in openings for v in [x-ow/2,x+ow/2]]))
        for a,b in zip(edges,edges[1:]):
            opening=next((q for q in openings if q[0]-q[1]/2<(a+b)/2<q[0]+q[1]/2),None)
            for low,high in [(lo,hi)]if opening is None else[(lo,opening[2]),(opening[2]+opening[3],hi)]:
                if high-low>.01:k.box(k.tag+' '+name+' real masonry infill',((a+b)/2,n,(low+high)/2),(b-a,.38,high-low),'plaster',.018,True)
        for x,ow,sill,oh in openings:
            if sill<.1:continue
            useCustom=k.tag=='lanterns'or x>0
            if not useCustom:k.window(k.tag+' '+name+' recessed display',(x,n-.20,sill),ow-.06,oh-.04,False)
            elif k.tag=='lanterns':
                k.mesh('Lantern atelier actual clear gallery glass',[(x-ow/2,n-.20,sill),(x+ow/2,n-.20,sill),(x+ow/2,n-.20,sill+oh),(x-ow/2,n-.20,sill+oh)],[(0,1,2,3)],'glass')
            # record_solid expects native-world points, not wall-local corners.
            corners=[(x+sx*ow/2,n+sn*.0275,sill+hh*oh)for hh in [0,1]for sn in [-1,1]for sx in [-1,1]]
            proxy_name=k.tag+' '+name+' actual glass collision';index=len(k.solids)
            k.record_solid(proxy_name,[k.point(p)for p in corners])
            if not hasattr(k,'pending_custom_glass'):k.pending_custom_glass=[]
            k.pending_custom_glass.append({'name':proxy_name,'index':index,'opening':(x,ow,sill,oh)})
    k.mat['plaster']=old

def subtract_rectangles(a,b,c,d,holes):
    rects=[(a,b,c,d)]
    for x0,x1,y0,y1 in holes:
        next_rects=[]
        for aa,bb,cc,dd in rects:
            lx,hx,ly,hy=max(aa,x0),min(bb,x1),max(cc,y0),min(dd,y1)
            if lx>=hx or ly>=hy:next_rects.append((aa,bb,cc,dd));continue
            for q in [(aa,lx,cc,dd),(hx,bb,cc,dd),(lx,hx,cc,ly),(lx,hx,hy,dd)]:
                if q[1]-q[0]>.02 and q[3]-q[2]>.02:next_rects.append(q)
        rects=next_rects
    return rects

def shell(k,row):
    tag=k.tag;levels=row['proposal']['levels'];total=levels*3.6
    door_u=row['proposal']['door']['threshold']['z']-row['proposal']['interiorCenter']['z'];door_x=k.axis*door_u
    k.use('EXTERIOR');surface(k,'real public ground floor',-7.2,7.2,-.2,12.2,.08,'paving',.24)
    box(k,'founded stone bearing plinth',0,6,-.20,15.2,13.2,.5,'stone_dark')
    # Continuous shallow entrance apron, rather than a miniature step/ledge.
    slope_points=[(-1.2,-2.6,4.06-4.16),(1.2,-2.6,4.06-4.16),(1.2,-.4,.08),(-1.2,-.4,.08)]
    vertices=[k.point(L(k,door_u+u,v,h))for u,v,h in slope_points]
    # Explicit point list avoids applying the native basis twice.
    apron=k.mesh(k.tag+' shallow ramp entrance', [L(k,door_u+u,v,h)for u,v,h in slope_points],[(0,1,2,3)],'paving')
    k.surfaces.append({'id':k.tag+' shallow ramp entrance','kind':'walkable-polygon','nativeVertices':[list(p)for p in vertices],'gameVertices':[[p.x,p.z,-p.y]for p in vertices]})
    for level in range(levels):
        lo=3.6*level;hi=lo+3.6
        if level==0:
            openings=[(door_x,2.4,0,3.2)]+[(x,2.0,.65,2.2)for x in [-5,0,5]if abs(x-door_x)>2.4]
        else:openings=[(x,2.35,lo+.65,2.25)for x in [-4.8,0,4.8]]
        if tag=='apothecary':openings=([(door_x,2.4,0,3.2),(-6,1.6,.65,2.2),(2.7,5.0,.55,2.5)]if level==0 else[(-4.7,2.3,lo+.55,2.45),(1.6,6.1,lo+.55,2.45)])
        elif tag=='clockwork':openings=([(door_x,2.4,0,3.2),(-5.0,2.5,.55,2.45),(5.0,2.5,.55,2.45)]if level==0 else[(x,1.85,lo+.55,2.5)for x in [-4.7,4.7]])
        elif tag=='lanterns':openings=([(door_x,2.4,0,3.2)]+[(x,2.1,.55,2.4)for x in[-5,0,5]if abs(x-door_x)>2.4]if level==0 else[(-3.8,4.6,lo+.35,2.85),(3.8,4.6,lo+.35,2.85)])
        elif tag=='curios':openings=([(door_x,2.4,0,3.2),(-5.8,1.7,.55,2.4),(3.5,4.7,.30,3.0)]if level==0 else[(-3.8,3.8,lo+.55,2.45),(3.8,2.7,lo+.55,2.45)])
        elif tag=='tailor':openings=([(door_x,2.4,0,3.2),(-5.2,2.5,.55,2.45),(3.6,4.8,.50,2.65)]if level==0 else[(-3.8,3.6,lo+.55,2.45),(3.8,3.6,lo+.55,2.45)])
        wall(k,'front returned window wall',-6.2,14.8,lo,hi,openings)
        with k.frame((0,0,0),math.pi):wall(k,'garden window wall',-6.2,14.8,lo,hi,[(-3.5,2.3,lo+.65,2.25),(3.5,2.3,lo+.65,2.25)])
        for side in [-1,1]:
            with k.frame((side*7.2,0,0),-side*math.pi/2):wall(k,'side recessed window wall',0,12.8,lo,hi,[(-3.0,2.1,lo+.65,2.25),(2.9,2.1,lo+.65,2.25)])
    for level in range(levels+1):
        z=level*3.6+.15
        for n in [-6.25,6.25]:k.box(k.tag+' continuous returned cornice',(0,n,z),(15.0,.36,.22),'trim',.025)
        for x in [-7.25,7.25]:k.box(k.tag+' side cornice',(x,0,z),(.36,12.8,.22),'trim',.025)
    for x in [-7.18,7.18]:
        for n in [-6.2,6.2]:
            k.box(k.tag+' corner bearing pier',(x,n,total/2),(.46,.46,total),'stone',.03,True)
            for j in range(round(total/.5)):k.box(k.tag+' alternating stone quoins',(x,n,.25+j*.5),(.6,.6,.27),'trim',.015)
    holes=[(2.0,6.7,4.1,11.7)]
    if tag=='lanterns':holes.append((-1.5,1.5,3.5,7.5))
    for level in range(1,levels):
        for i,(a,b,c,d)in enumerate(subtract_rectangles(-7,7,0,12,holes)):surface(k,'upper public slab '+str(level)+'-'+str(i),a,b,c,d,.08+level*3.6)
    ceiling_h=total+.12
    for i,(a,b,c,d)in enumerate(subtract_rectangles(-7,7,0,12,[(-2.4,2.4,2.0,10.0)]if tag=='apothecary'else[])):
        box(k,'real roof ceiling '+str(i),(a+b)/2,(c+d)/2,ceiling_h,b-a,d-c,.16,'wood_dark',True)
    eave=total+.28
    # Different roof structures retain their own silhouettes and operating story.
    if tag=='apothecary':
        for sx in [-1,1]:
            vertices=[(sx*2.5,-7.1,eave+1.4),(sx*8.1,-7.1,eave),(sx*8.1,7.1,eave),(sx*2.5,7.1,eave+1.4)]
            k.mesh('Apothecary physical slate roof wing',vertices+[(x,n,z-.18)for x,n,z in vertices],M.BOX_FACES,'slate')
        # Actual roof opening and timber-framed glass clerestory are modelled
        # above the open ceiling zone; glazing reads through the upper gallery.
        for sx in [-1,1]:
            k.mesh('Apothecary pitched greenhouse roof light',[(sx*.1,-7.1,total+2.65),(sx*2.5,-7.1,total+1.68),(sx*2.5,7.1,total+1.68),(sx*.1,7.1,total+2.65)],[(0,1,2,3)],'glass')
        for n in [-7.1,-5,-3,-1,1,3,5,7.1]:k.tube('Apothecary greenhouse copper glazing rib',[(-2.5,n,total+1.68),(0,n,total+2.7),(2.5,n,total+1.68)],.055,'bronze',8)
        for n in [-7.0,7.0]:
            profile_gable(k,'Apothecary actual left roof gable',[(-8.1,eave),(-2.5,eave+1.4),(-2.5,eave)],n,'front')
            profile_gable(k,'Apothecary actual right roof gable',[(2.5,eave),(2.5,eave+1.4),(8.1,eave)],n,'front')
            k.mesh('Apothecary enclosed glass greenhouse gable',[(-2.5,n,eave),(2.5,n,eave),(2.5,n,total+1.68),(0,n,total+2.65),(-2.5,n,total+1.68)],[(0,1,2,3,4)],'glass')
            for x in [-2.5,-1.25,0,1.25,2.5]:k.tube('Apothecary gable greenhouse upright',[(x,n,eave),(x,n,total+2.65-.388*abs(x))],.045,'bronze',7)
        bow_window(k,'Apothecary glazed botanical storefront',2.7,-6.4,.55,5.0,2.5)
        for j in range(5):
            p=(.75+j*.9,-6.62,.73);k.lathe('Apothecary window herb pot',p,[(.13,0),(.22,.30),(.24,.34),(.18,.36)],'wood',18)
            for branch in [-1,0,1]:
                x=p[0]+branch*.08;k.tube('Apothecary visible botanical window stem',[(x,p[1],1.02),(x+.09,p[1],1.45),(x-.05,p[1],1.85)],.012,'teal',6)
                for z in [1.27,1.52,1.73]:k.lathe('Apothecary window botanical leaf cluster',(x,p[1],z),[(0,0),(.10,.09),(.07,.16),(0,.22)],'teal',8)
        for v in [3.0,8.5]:k.pendant('Apothecary greenhouse working lantern '+str(v),L(k,0,v,total+.35),180)
    elif tag=='clockwork':
        safe_roof(k,'Clockwork steep slate workshop crown',(0,0,eave),16.2,14.2,2.2,'slate',style='swept')
        for n in [-6.85,7.0]:profile_gable(k,'Clockwork actual closed slate gable',[(x,eave+2.2*max(0,1-abs(x)/8.1)**.65)for x in[-8.1+i*16.2/24 for i in range(25)]],n)
        k.box('Clockwork projecting five-metre clock tower',(0,-6.3,total+2.05),(4.6,2.0,4.1),'stone',.04,True)
        safe_roof(k,'Clockwork independent high tower crown',(0,-6.3,total+4.1),5.0,2.4,1.4,'slate')
        for n in [-7.4,-5.2]:profile_gable(k,'Clockwork actual tower cap gable',[(-2.5,total+4.1),(0,total+5.5),(2.5,total+4.1)],n)
        dial=total+2.15;k.torus('Clockwork real bronze dial bezel',(0,-7.36,dial),1.32,.12,'bronze','Y',64,9)
        k.mat['clock_dial']=M.C.pbr('H2_CLOCKWORK_WARM_BACKLIT_DIAL',(.56,.48,.32),.55,emission=.55)
        k.mesh('Clockwork inset real backlit round dial',[(0,-7.385,dial)]+[(1.2*math.sin(i/64*math.tau),-7.385,dial+1.2*math.cos(i/64*math.tau))for i in range(64)],[(0,i+1,(i+1)%64+1)for i in range(64)],'clock_dial')
        old_ivory=k.mat['ivory'];k.mat['ivory']=k.mat['iron']
        for i in range(12):
            a=i/12*math.tau;k.text('Clockwork calibrated hour',str(i or 12),(1.02*math.sin(a),-7.415,dial-.09+1.02*math.cos(a)),.22)
        k.mat['ivory']=old_ivory
        k.tube('Clockwork hour hand',[(0,-7.43,dial),(.50,-7.43,dial+.50)],.045,'iron',7);k.tube('Clockwork minute hand',[(0,-7.44,dial),(-.83,-7.44,dial+.18)],.032,'iron',7)
        for x in [-1.85,1.85]:k.fixture_light('Clockwork tower facing lamp '+str(x),(x,-7.22,total+.9),240)
        for side in [-1,1]:
            x=side*6.2;k.tube('Clockwork real returned external copper main',[(x,-6.55,.30),(x,-6.55,8.4),(side*3.0,-6.55,9.8),(side*2.5,-6.55,12.0)],.13,'bronze',12)
            for z in [.7,2.3,4.1,5.9,7.7]:k.torus('Clockwork copper pipe clamp',(x,-6.55,z),.17,.035,'iron','Z',20,6)
    elif tag=='lanterns':
        safe_roof(k,'Lantern atelier broad upturned roof',(0,0,eave),16.2,14.2,1.8,'slate',style='swept')
        for n in [-6.9,6.9]:k.tube('Lantern atelier curled verge',[(-8,n,eave-.1),(-6.7,n,eave+.35),(0,n,eave+1.9),(6.7,n,eave+.35),(8,n,eave-.1)],.15,'wood_dark',10)
        safe_roof(k,'Lantern shop lower returned canopy',(0,-5.9,3.42),14.8,1.4,.35,'slate',style='swept')
        profile=[(x,eave+1.8*max(0,1-abs(x)/8.1)**.65)for x in[-8.1+i*16.2/24 for i in range(25)]]
        for n in [-7.0,7.0]:profile_gable(k,'Lantern atelier enclosed carved gable',profile,n)
        for x in [-5.6,-3.6,-1.6,1.6,3.6,5.6]:
            prop(k,'Lantern street hanging group '+str(x),k.axis*x,-.72,2.30,'paper')
            k.tube('Lantern shop true hanging hook',[(x,-6.65,3.5),(x,-6.72,3.22)],.025,'bronze',6)
        for x in [-6.0,-4.9,-3.8,-2.7,-1.6,1.6,2.7,3.8,4.9,6.0]:k.tube('Lantern atelier full-height upper lattice upright',[(x,-6.48,4.0),(x,-6.48,6.8)],.04,'wood_dark',7)
        for z in [4.3,5.0,5.7,6.4]:k.tube('Lantern atelier long lattice transom',[(-6,-6.48,z),(6,-6.48,z)],.035,'wood_dark',7)
    elif tag=='curios':
        safe_roof(k,'Curios asymmetrical primary gable',(-1.3,0,eave),13.6,14.2,2.1,'slate')
        safe_roof(k,'Curios offset high cabinet gable',(5.2,-.8,eave+.35),5.0,12.6,1.4,'slate',style='swept')
        k.torus('Curios circular stained-glass rose',(4.7,-6.45,5.25),.7,.08,'bronze','Y',40,8)
        profile=[]
        for j in range(49):
            x=-8.1+j*15.8/48;primary=2.1*max(0,1-abs(x+1.3)/6.8);secondary=.35+1.4*max(0,1-abs(x-5.2)/2.5)**.65 if abs(x-5.2)<=2.5 else 0
            profile.append((x,eave+max(primary,secondary)))
        for n in [-7.0,7.0]:profile_gable(k,'Curios actual offset twin-gable infill',profile,n)
        stained_arch(k,3.5,-6.47,.30,4.7,3.0)
        for side in [-1,1]:k.tube('Curios bowed window cast handle',[(3.5+side*2.2,-6.70,.45),(3.5+side*2.2,-6.80,1.65),(3.5+side*1.6,-6.75,3.1)],.065,'bronze',9)
    else:
        # Curved mansard-like profile, independently returned over both ends.
        for side in [-1,1]:
            v=[(side*7.9,-7.1,eave),(side*6.6,-7.1,eave+1.4),(side*5.4,-7.1,eave+2.05),(side*5.4,7.1,eave+2.05),(side*6.6,7.1,eave+1.4),(side*7.9,7.1,eave)]
            k.mesh('Tailor curved hip roof',v,[(0,1,4,5),(1,2,3,4)],'slate')
            for n in [-7.1,7.1]:k.tube('Tailor rolled curved copper verge',[(side*7.9,n,eave),(side*6.6,n,eave+1.4),(side*5.4,n,eave+2.05)],.11,'bronze',8)
        k.box('Tailor flat returned upper roof',(0,0,eave+1.98),(10.8,14.2,.18),'slate',.025)
        profile=[(-7.9,eave),(-6.6,eave+1.4),(-5.4,eave+2.05),(5.4,eave+2.05),(6.6,eave+1.4),(7.9,eave)]
        for n in [-7.0,7.0]:profile_gable(k,'Tailor closed curved mansard end',profile,n)
        bow_window(k,'Tailor true projecting cloth showroom',3.6,-6.4,.50,4.8,2.65)
        for j in range(4):k.lathe('Tailor storefront visible rolled fabric',(2.0+j*.85,-6.65,.75),[(.16,0),(.17,1.5),(.13,1.58)],['cloth','teal','blue','ivory'][j%4],24)
        for x in [-5.2]:
            k.tube('Tailor front returned curtain rail',[(x-.7,-6.65,3.0),(x+.7,-6.65,3.0)],.035,'bronze',8)
            vertices=[]
            for j in range(17):
                u=j/16;vertices.extend([(x-.7+1.4*u,-6.6+.06*math.sin(u*math.pi*8),.65),(x-.7+1.4*u,-6.6+.06*math.sin(u*math.pi*8),2.95)])
            k.mesh('Tailor real pleated fabric display',vertices,[(2*j,2*j+2,2*j+3,2*j+1)for j in range(16)],'cloth')
    finalize_custom_glass_collisions(k)
    old_ivory=k.mat['ivory'];k.mat['ivory']=k.mat['letter_glow'];k.sign(TITLES[tag],BRIEFS[tag],L(k,0,-.45,3.34),10.8,.58);k.mat['ivory']=old_ivory
    for u in [-5.9,5.9]:k.fixture_light(tag+' outside shop lantern '+str(u),L(k,u,-.75,3.28),320)
    # Opened leaves fold outside the clear threshold rather than across the aisle.
    for side in [-1,1]:
        with k.frame((door_x+side*1.32,-6.20,0),side*math.radians(86)):
            k.box(tag+' open carved door leaf',(side*.55,0,1.56),(1.1,.1,3.12),'wood_dark',.035,True)
    return door_u

def stairs(k,row):
    k.use('STAIRS');routes=[]
    for level in range(row['proposal']['levels']-1):
        base=.08+level*3.6;rise=1.8/11;path=[N(k,3.1,6.25,base)]
        for j in range(10):
            v=6.4+(j+.5)*.3;top=base+(j+1)*rise
            surface(k,'first thin supported tread '+str(level)+'-'+str(j),2.0,4.2,v-.15,v+.15,top,'wood_dark',.18)
            box(k,'first low-glow nosing',3.1,v-.135,top+.008,2.0,.025,.012,'step_glow')
            path.append(N(k,3.1,v,top))
        surface(k,'full turning landing '+str(level),2.0,6.6,9.4,11.6,base+1.8)
        path.extend([N(k,3.1,10.45,base+1.8),N(k,5.5,10.45,base+1.8),N(k,5.5,9.45,base+1.8)])
        for j in range(10):
            v=9.4-(j+.5)*.3;top=base+1.8+(j+1)*rise
            surface(k,'return thin supported tread '+str(level)+'-'+str(j),4.4,6.6,v-.15,v+.15,top,'wood_dark',.18)
            box(k,'return low-glow nosing',5.5,v+.135,top+.008,2.0,.025,.012,'step_glow')
            path.append(N(k,5.5,v,top))
        surface(k,'wide upper exit and next-flight landing '+str(level),2.0,6.6,4.0,6.4,base+3.6);path.append(N(k,5.5,5.3,base+3.6));routes.append(path)
        for u in [2.01,4.19]:
            k.tube(k.tag+' first structural side stringer',[L(k,u,6.38,base-.04),L(k,u,9.43,base+1.70)],.07,'wood_dark',8)
            points=[L(k,u,6.35,base+1.05),L(k,u,9.4,base+2.85)]
            if u<3:points.append(L(k,u,11.5,base+2.85))
            k.tube(k.tag+' first continuous handrail',points,.04,'bronze',8,True)
        for u in [4.41,6.59]:
            k.tube(k.tag+' return structural side stringer',[L(k,u,9.43,base+1.75),L(k,u,6.37,base+3.50)],.07,'wood_dark',8)
            k.tube(k.tag+' return continuous handrail',[L(k,u,9.4,base+2.85),L(k,u,6.35,base+4.65),L(k,u,4.25,base+4.65)],.04,'bronze',8,True)
        k.tube(k.tag+' supported turning landing rear rail',[L(k,2,11.58,base+2.85),L(k,6.6,11.58,base+2.85)],.04,'bronze',8,True)
        for u in [2.01,6.69]:
            k.tube(k.tag+' real upper floor void guard',[L(k,u,6.5,base+4.65),L(k,u,11.68,base+4.65)],.04,'bronze',8,True)
        label(k,str(level+2)+'层 · 体验与观景','宽梯上行 · 原路返回',4.3,11.5,base+3.8,3.8)
    return routes

def cabinet(k,name,u,v,width=3,level=0,jars=False):
    # Shelf plane follows the depth axis, behind the independent NPC lane.
    for vv in [v-width/2,v+width/2]:box(k,name+' bearing post',u,vv,level+1.4,.14,.14,2.65,'wood_dark',True)
    for z in [.25,1.05,1.85,2.65]:
        box(k,name+' real shelf',u,v,level+z,.6,width,.1,'wood')
        if z>2.5:continue
        for j in range(max(3,int(width/.48))):
            vv=v-width/2+.25+j*.48
            if jars:
                k.lathe(name+' glazed labelled bottle',L(k,u-.02,vv,level+z+.06),[(.12,0),(.17,.08),(.15,.35),(.075,.44),(.08,.52)],'teal'if j%2 else'blue',16)
                k.lathe(name+' real cork',L(k,u-.02,vv,level+z+.57),[(.075,0),(.085,.06)],'wood',12)
            else:box(k,name+' individual stock box',u-.01,vv,level+z+.25,.42,.36,.4,['teal','blue','cloth'][j%3])

def prop(k,name,u,v,z,kind,index=0):
    p=L(k,u,v,z)
    if kind=='herb':
        if 'herb_leaf'not in k.mat:k.mat['herb_leaf']=M.C.pbr('H2_HERB_LEAF_SURFACE',(.10,.24,.075),.72)
        k.lathe(name+' real soil root plug',p,[(.14,0),(.23,.26),(.20,.34)],'wood',16)
        for j in range(7):
            a=j/7*math.tau;x=p[0]+.08*math.cos(a);n=p[1]+.08*math.sin(a)
            k.tube(name+' growing curved stem',[(x,n,p[2]+.25),(x+.10,n+.04,p[2]+.6),(x+.04,n+.06,p[2]+.85)],.012,'wood_dark',6)
            vertices=[(x,n,p[2]+.5),(x-.16,n+.015,p[2]+.67),(x+.04,n+.035,p[2]+.84),(x+.19,n+.015,p[2]+.65),(x+.015,n-.018,p[2]+.665),(x+.015,n+.036,p[2]+.665)]
            k.mesh(name+' closed curved leaf blade',vertices,[(0,1,4),(1,2,4),(2,3,4),(3,0,4),(1,0,5),(2,1,5),(3,2,5),(0,3,5)],'herb_leaf',True)
            k.tube(name+' raised leaf midrib',[(x,n-.003,p[2]+.51),(x+.015,n-.024,p[2]+.665),(x+.04,n+.032,p[2]+.83)],.004,'teal',5)
    elif kind=='repair':
        k.lathe(name+' turned locked base',p,[(.26,0),(.28,.08),(.24,.13)],'iron',20)
        if index==0:k.torus(name+' bent silver indexing key',(p[0],p[1],p[2]+.23),.24,.055,'bronze','Z',28,7)
        elif index==1:
            k.lathe(name+' toothed brass rotor',(p[0],p[1],p[2]+.16),[(.23,0),(.23,.12)],'bronze',10)
            for j in range(10):a=j/10*math.tau;k.box(name+' gear tooth',(p[0]+.25*math.cos(a),p[1]+.25*math.sin(a),p[2]+.21),(.12,.12,.1),'bronze',.01)
        else:k.lathe(name+' triangular assembly socket',(p[0],p[1],p[2]+.14),[(.28,0),(.22,.17)],'wood_dark',3)
    elif kind=='paper':
        k.lathe(name+' pleated paper lantern',p,[(.14,0),(.28,.10),(.34,.31),(.27,.56),(.14,.65)],'lamp',28)
        for j in range(10):
            a=j/10*math.tau;k.tube(name+' bamboo shell rib',[(p[0]+r*math.cos(a),p[1]+r*math.sin(a),p[2]+h)for r,h in[(.14,0),(.28,.10),(.34,.31),(.27,.56),(.14,.65)]],.012,'bronze',6)
        k.tube(name+' carrying loop',[(p[0]-.14,p[1],p[2]+.67),(p[0]-.15,p[1],p[2]+.92),(p[0]+.15,p[1],p[2]+.92),(p[0]+.14,p[1],p[2]+.67)],.018,'bronze',6)
    elif kind=='shell':
        v=[];f=[]
        for i in range(9):
            t=i/8
            for j in range(25):a=-math.pi/2+j/24*math.pi;v.append((p[0]+t*.44*math.sin(a),p[1]+t*.28,p[2]+.06+t*.48*math.cos(a)+.025*math.sin(a*16)*t))
        for i in range(8):
            for j in range(24):a=i*25+j;f.append((a,a+1,a+26,a+25))
        k.mesh(name+' curved nacre musical shell',v,f,'ivory',True)
        k.lathe(name+' reachable pearl note',(p[0],p[1]-.10,p[2]+.09),[(.12,0),(.16,.09),(.12,.17)],'bronze',18)
    else:
        v=[];f=[]
        for i in range(11):
            t=i/10
            for j in range(21):a=-1+2*j/20;v.append((p[0]+.35*a*math.sin(t*math.pi)**.5,p[1]-.11*(1-a*a)*math.sin(t*math.pi),p[2]+.10+.64*t))
        for i in range(10):
            for j in range(20):
                if i in [5,6]and j in [4,5,6,13,14,15]:continue
                a=i*21+j;f.append((a,a+1,a+22,a+21))
        color=['ivory','teal','cloth'][index%3]
        mask=k.mesh(name+' sculpted mask with real eye openings',v,f,color,True);mask.modifiers.new('Authored visible mask shell','SOLIDIFY').thickness=.02
        k.tube(name+' raised nose seam',[(p[0],p[1]-.11,p[2]+.35),(p[0],p[1]-.21,p[2]+.48),(p[0],p[1]-.11,p[2]+.58)],.024,'bronze',7)
        for side in [-1,1]:
            k.tube(name+' shaped temple binding',[(p[0]+side*.25,p[1]-.06,p[2]+.58),(p[0]+side*.38,p[1]-.03,p[2]+.77),(p[0]+side*.28,p[1],p[2]+.85)],.015,'bronze',7)
            if index%3==1:
                for j in range(3):k.lathe(name+' raised feather lobe',(p[0]+side*(.27+j*.035),p[1],p[2]+.65+j*.09),[(0,0),(.04,.10),(.025,.22),(0,.29)],color,8)
            elif index%3==2:
                for j in range(5):
                    a=j/5*math.tau;k.lathe(name+' flower petal',(p[0]+side*.28+.035*math.cos(a),p[1]-.035,p[2]+.69+.035*math.sin(a)),[(.02,0),(.045,.035),(.02,.06)],'bronze',10)

def dressing(k,row):
    tag=k.tag;kind=next(r for r in WORLD['indoorGamesG']['rooms']if r['id']==row['id'])['kind'];height=row['workflow']['worktopHeight']
    k.use('STATIC')
    table(k,'operating bench',-2.2,6.4,1.0,4.4,height)
    for level in range(row['proposal']['levels']):
        for v in [2.8,8.0]:cabinet(k,tag+' stock cabinet',-6.45,v,3.4,level*3.6,jars=tag=='apothecary')
        for v in [2.6,8.0]:k.pendant(tag+' public lantern '+str(level)+' '+str(v),L(k,0,v,3.0+level*3.6),420)
    label(k,TITLES[tag]+' · 本轮委托',BRIEFS[tag],0,11.84,2.1,3.2)
    with k.frame(L(k,-1.68,6.4,.80),k.axis*math.pi/2):k.text(tag+' near operating short label',{'apothecary':'洗叶台','clockwork':'装配台','lanterns':'折灯台','curios':'触贝台','tailor':'制面具'}[tag],(0,-.015,0),.18)
    for level in range(1,row['proposal']['levels']):
        table(k,'upper visitor demonstration table',-4.2,2.1,3.8,1.3,.95,level*3.6)
        box(k,'upper visitor bench',-4.2,3.6,level*3.6+.55,3.5,.7,.18,'wood_dark',True)
    for v in [1.5,11.2]:k.fixture_light(tag+' operating wall lamp '+str(v),L(k,-5.8,v,2.4),160)
    if tag=='apothecary':
        k.lathe('Apothecary real wet washing basin',L(k,-2.2,5.2,1.0),[(.30,0),(.46,.08),(.48,.29),(.40,.33),(.32,.10)],'ivory',28)
        k.lathe('Apothecary contained basin water',L(k,-2.2,5.2,1.22),[(.34,0),(.34,.012)],'teal',28)
        for u,v in [(-2.2,4.7),(-2.2,8.1)]:k.lathe('Apothecary separate transplant pot',L(k,u,v,.08),[(.30,0),(.43,.48),(.46,.58),(.39,.61),(.34,.14)],'wood',24)
        for j in range(4):prop(k,'Apothecary botanical demonstration '+str(j),-5.95,3.0+j*1.3,2.8,'herb')
        label(k,'湿作业与育苗分台','水留在洗叶盆内 · 栽种区在另一端',-5.8,10.2,1.9,3.6)
    elif tag=='clockwork':
        for j in range(6):
            p=L(k,-6.7,2.3+j*1.35,1.5+(j%2)*.6);k.torus('Clockwork suspended gear specimen',p,.40+.08*(j%3),.07,'bronze','X',32,8)
        k.use('PRISM',L(k,-2.2,8.25,1.55));k.lathe('Clockwork functional power crystal',L(k,-2.2,8.25,1.20),[(.14,0),(.29,.35),(.12,.70),(0,.80)],'bulb',6)
        k.use('STATIC');label(k,'接通试车晶核','保留瞄准通道 · 工作人员从侧面绕行',0,10.9,2.0,4.4)
    elif tag=='lanterns':
        # The atrium remains truly open in the upper slab, with real guards.
        for u in [-1.53,1.53]:k.tube('Lantern upper atrium guard rail',[L(k,u,3.48,4.73),L(k,u,7.53,4.73)],.045,'bronze',8,True)
        for v in [3.48,7.53]:k.tube('Lantern upper atrium end guard',[L(k,-1.53,v,4.73),L(k,1.53,v,4.73)],.045,'bronze',8,True)
        for j in range(4):prop(k,'Lantern hanging finished sample '+str(j),-5.4,2.8+j*1.75,2.3,'paper',j)
        for j,color in enumerate(['cloth','teal','ivory']):box(k,'individual prepared folded paper stack',-2.2,5.1+j*.8,height+1.0,.70,.52,.08,color)
        label(k,'挑空放飞口','头顶通高七米 · 退开等候再放飞',0,7.55,3.3,3.0)
    elif tag=='curios':
        # Listener booth is separate from the operating instrument and queue.
        box(k,'listening alcove upholstered seat',-5.4,1.9,.55,1.7,.75,.18,'teal',True)
        box(k,'listening alcove high padded back',-5.4,1.5,1.2,1.8,.16,1.3,'blue',True)
        table(k,'Coraline lower side worktop',-4.7,6.5,1.0,2.1,.75)
        for u in [-6.7,6.7]:
            for v in [1.5,4.3]:k.torus('Curios inset decorative cabinet eye',L(k,u,v,2.5),.26,.045,'bronze','X',28,7)
        with k.frame(L(k,-5.2,.2,1.8),math.pi):k.sign('先听四音 · 再触贝回奏','听音凹室 · 排队留出主路',(0,0,0),3.0,.30)
    else:
        # Full-size dressing zone is clear of the independent stair approach.
        box(k,'real returned dressing mirror frame',4.2,4.65,1.65,4.5,.18,3.15,'wood_dark',True)
        k.mat['mirror']=M.C.pbr('H2_TAILOR_POLISHED_SILVER_MIRROR',(.68,.72,.76),.07,metal=1)
        box(k,'polished full-height mirror',4.2,4.52,1.65,4.25,.035,2.90,'mirror')
        box(k,'mirror floor inlay bounded display zone',4.2,2.8,.09,4.4,3.2,.025,'teal')
        for u in [-5.9,-4.5]:
            for v in [3.2,8.5]:
                k.lathe('Tailor real fabric roll',L(k,u,v,.1),[(.23,0),(.23,1.8)],'cloth'if v<5 else'blue',24)
        for v in [5.1,6.4,7.7]:
            k.tube('Tailor garment hanger rail',[L(k,-6.6,v,2.5),L(k,-5.1,v,2.5)],.035,'bronze',8)
            k.mesh('Tailor actual draped showcase cape',[L(k,-6.4,v,2.45),L(k,-5.35,v,2.45),L(k,-5.1,v+.08,.50),L(k,-6.65,v+.08,.50)],[(0,1,2,3)],'cloth')
        label(k,'镜前完整展示区','请走到镜前举起作品 · 出口留在左侧',4.2,4.49,3.0,4.0)
    item_locations=[]
    for j in range(3):
        u,v=-2.2,5.1+j*1.3;p=L(k,u,v,height+.18);k.use('ITEM_'+str(j),p);prop(k,tag+' functional item '+str(j),u,v,height+.18,kind,j);item_locations.append((u,v))
    k.use('CARRY_TEMPLATE',(0,0,0));prop(k,tag+' full-scale held prop',0,6,0,kind,0);k.root['gTemplateOnly']=True
    for obj in k.root.children_recursive:obj.hide_render=True
    k.use('RESULT',L(k,-2.2,8.2,height+.4));k.torus(tag+' earned workshop souvenir',L(k,-2.2,8.2,height+.4),.25,.035,'bronze','Y',28,7)
    return kind,item_locations

def room_record(k,row,door_u,routes,kind,item_locations):
    old=next(r for r in WORLD['indoorGamesG']['rooms']if r['id']==row['id']);r=copy.deepcopy(old);asset='shop-'+k.tag+'-h2';levels=row['proposal']['levels'];height=levels*3.6
    r.update(name=TITLES[k.tag],roomFunction=TITLES[k.tag]+'：'+BRIEFS[k.tag],assetId='common',interiorAssetId=asset,centerNative=list(M.CENTER),width=14.8,depth=12.8,height=height,levels=levels,yawNative=M.YAW,doorOffset=k.axis*door_u,
             room=G(k,0,6),console=G(k,-.9,6.4),sourcePrefix='H2 '+k.tag,heldPropScale=1,furnitureScale=1,smallShopFloorplan=False,worktopWidthScale=1,userApproved=False,available=False)
    output=(0,6.1)if k.tag=='lanterns'else(4.1,2.8)if k.tag=='tailor'else(-2.2,8.1)
    r['fixtures']={'console':r['console'],'source':G(k,-2.2,4.7),'output':G(k,*output),'target':G(k,-2.2,8.25,1.7),**{'item-'+str(j):G(k,u,v)for j,(u,v)in enumerate(item_locations)}}
    r['npcWorkSockets']=[{'position':G(k,-3.7,v),'yaw':-M.YAW,'work':'greet'if i==0 else'prepare'}for i,v in enumerate([2.4,5.0,9.5])];r['npcSocket']=copy.deepcopy(r['npcWorkSockets'][0])
    r['routeNative']=[N(k,door_u,v)for v in [-2.6,-.4,1.3]]+[N(k,0,2.0),N(k,0,6.4)]
    r['stairsRoutes']=routes;r['stairApproachNative']=[N(k,0,6.4),N(k,0,5.35),N(k,3.1,5.35),routes[0][0]]
    r['bookCarryRouteNative']=[N(k,-.5,4.7),N(k,0,4.7),N(k,0,8.1),N(k,-.5,8.1)]
    r['entry']=G(k,door_u,-2.6);r['verifiedRoute']=[];r['samples']=[]
    r['interiorBounds']=M.gamebounds(M.bounds([k.point(L(k,u,v,h))for u in [-7,7]for v in [0,12]for h in [.08,3.46]]))
    r['stairwellLocal']={'designUV':[2,6.7,4.1,11.7],'levels':levels,'storeyHeight':3.6,'clearWidth':2.2,'thinStructuralTreads':True}
    r['artNodes']={suffix:M.PREFIX+suffix for suffix in ['STATIC','STAIRS','RESULT','CARRY_TEMPLATE']};r['artNodes']['TEMPLATE']=M.PREFIX+'CARRY_TEMPLATE';r['artNodes'].update({str(i):M.PREFIX+'ITEM_'+str(i)for i in range(3)})
    r['authoredInteriorClearDimensions']={'width':14,'depth':12,'area':168,'wallThickness':.4};r['operationRoutes']={'entry':r['routeNative'],'stairsApproach':r['stairApproachNative'],'carry':r['bookCarryRouteNative']}
    if k.tag=='lanterns':r['atrium']={'designUV':[-1.5,1.5,3.5,7.5],'clearHeight':7.0}
    return r

def build():
    assert not(OUT/'editable.blend').exists(),'Create another independent batch version';OUT.mkdir(parents=True,exist_ok=True)
    first=PLAN['rooms'][0];configure(first);k=M.Shop();k.id='five-shops-h2';records=[]
    for row in PLAN['rooms']:
        set_room(k,row);door=shell(k,row);routes=stairs(k,row);kind,items=dressing(k,row);room=room_record(k,row,door,routes,kind,items)
        objects=k.objects[k.base:];roots={n:o for n,o in k.roots.items()if n.startswith('G_ROOM_'+row['id']+'_')}
        records.append({'id':row['id'],'assetId':room['interiorAssetId'],'tag':k.tag,'room':room,'objects':objects,'roots':roots,'colliders':copy.deepcopy(k.solids[k.first_solid:]),'walkSurfaces':copy.deepcopy(k.surfaces[k.first_surface:]),'lightMarkers':copy.deepcopy(k.lights[k.first_light:]),'sourceObjects':len(objects)})
        print('H2_FIVE_ROOM_AUTHORED',k.tag,len(objects),flush=True)
    for image in bpy.data.images:
        if image.source=='FILE'and image.has_data:image.pack()
    source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));source_sha=sha(source);textures=M.runtime_textures(k.objects,OUT/'runtime-textures');layouts=[]
    for record in records:
        folder=OUT/record['tag'];folder.mkdir(exist_ok=True);target=folder/(record['assetId']+'.glb');M.export_batch(record['objects'],record['roots'],k.col,target,lambda o:o['roomRoot'])
        raw=target.read_bytes();gltf=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')]);prefix='G_ROOM_'+record['id']+'_'
        layout={'schemaVersion':1,'id':record['assetId'],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'room':record['room'],'rooms':[record['room']],
                'colliders':record['colliders'],'walkSurfaces':record['walkSurfaces'],'lightMarkers':record['lightMarkers'],'sharedNodes':[prefix+s for s in ['EXTERIOR','STATIC','STAIRS']],'dayNodes':[],'nightNodes':[],
                'animations':[{'node':n}for n in record['roots']if n not in[prefix+s for s in ['EXTERIOR','STATIC','STAIRS']]],'sourceObjects':record['sourceObjects'],'triangles':sum(gltf['accessors'][p['indices']]['count']//3 for m in gltf['meshes']for p in m['primitives']),'meshes':len(gltf['meshes']),
                'runtimeBytes':len(raw),'rendered':[],'userApproved':False,'runtimeIntegrated':False,'status':'Actual Blender-authored independent draft; source/CPU/physical/native browser reviews pending',
                'actualSourceGameBounds':M.gamebounds(M.bounds([o.matrix_world@Vector(p)for o in record['objects']for p in o.bound_box])),
                'lightingCalibration':{'candelaScale':.4,'dayCandelaScale':.4,'diffusers':{'H2_BOOKS_parchment_lamp':.65,'H2_BOOKS_real_glowing_diffuser':.75,'H2_BOOKS_backlit_ivory_letters':.5,'H2_BOOKS_low_luminance_step_nosing':.35},'reason':'Initial runtime exposure profile from the natively checked H2 bookshop; five-shop close-up acceptance pending.'},
                'sourceCredits':['Original locally authored Blender geometry; licensed shared PBR maps and source credits retained from entrance-lake-v2.','Microsoft YaHei glyph geometry, no font file distributed.'],
                'proposedSceneRelocations':PLAN['requiredSceneRelocations'],'spaceAuditSource':'output/world-v1-main-street-five-shop-footprints.json','textures':textures}
        write(folder/'layout.json',layout);layouts.append(layout)
    batch={'schemaVersion':1,'id':'five-spacious-shops-h2','source':source.relative_to(ROOT).as_posix(),'sourceSha256':source_sha,'rooms':[l['room']for l in layouts],'assets':[{'id':l['id'],'layout':(OUT/l['id'].removeprefix('shop-').removesuffix('-h2')/'layout.json').relative_to(ROOT).as_posix(),'runtime':l['runtime'],'runtimeSha256':l['runtimeSha256'],'bytes':l['runtimeBytes']}for l in layouts],
           'userApproved':False,'runtimeIntegrated':False,'rendered':[],'createdFromSpaceAuditSha256':sha(ROOT/'output/world-v1-main-street-five-shop-footprints.json'),'requiredSceneRelocations':PLAN['requiredSceneRelocations'],
           'status':'Actual source and exports complete; clearance, source image, relocation and legacy replacement review pending'}
    write(OUT/'batch.json',batch);print('H2_FIVE_EXPORTED',json.dumps({'rooms':5,'triangles':sum(l['triangles']for l in layouts),'seconds':time.monotonic()-START}),flush=True)

def render():
    batch=read(OUT/'batch.json');assert sha(ROOT/batch['source'])==batch['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/batch['source']));scene=bpy.context.scene
    scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True;scene.render.resolution_x=960;scene.render.resolution_y=640;scene.render.resolution_percentage=100;scene.render.use_persistent_data=True
    if args.gpu:
        pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
        for d in pref.devices:d.use=d.type!='CPU'
        scene.cycles.device='GPU'
    world=bpy.data.worlds.new('Five H2 authored source review');world.use_nodes=True;scene.world=world;bg=world.node_tree.nodes.get('Background');bg.inputs['Color'].default_value=(.35,.45,.58,1);bg.inputs['Strength'].default_value=.65
    data=bpy.data.cameras.new('Five H2 actual source camera');cam=bpy.data.objects.new(data.name,data);scene.collection.objects.link(cam);scene.camera=cam
    sun_data=bpy.data.lights.new('Five H2 review sun','SUN');sun=bpy.data.objects.new(sun_data.name,sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.48,-.4,-.55);sun_data.angle=.1
    for desired,row in [(view,row)for view in args.views.split(',')for row in PLAN['rooms']]:
        tag=row['id'].removeprefix('main-street-')
        if tag not in args.ids.split(','):continue
        center,yaw=configure(row);basis=Matrix.Translation(Vector(center))@Matrix.Rotation(yaw,4,'Z');folder=OUT/tag;layout=read(folder/'layout.json');records=layout['rendered']
        for view,pos,target,lens in [('front-night',(-13,-22,8.5),(0,-2,4.8),38),('inside-day',(0,-4.5,1.75),(0,2,1.9),20),('stairs-day',(0,-2,1.75),(4,2.7,2.7),22)]:
            if view!=desired:continue
            if time.monotonic()-START>args.max_seconds:print('H2_FIVE_RENDER_BUDGET_STOP',flush=True);return
            if tag=='clockwork'and view=='front-night':pos=(-17,-31,12);target=(0,-1,7.7);lens=34
            cam.location=basis@Vector(pos);focus=basis@Vector(target);cam.rotation_euler=(focus-cam.location).to_track_quat('-Z','Y').to_euler();data.lens=lens;night=view.endswith('night');bg.inputs['Color'].default_value=(.025,.04,.085,1)if night else(.35,.45,.58,1);bg.inputs['Strength'].default_value=.22 if night else .65;sun_data.energy=.15 if night else 2
            file=folder/(view+'.png');scene.render.filepath=str(file);bpy.ops.render.render(write_still=True);records=[r for r in records if r['view']!=view];records.append({'view':view,'file':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'sourceSha256':batch['sourceSha256'],'actualBlenderRender':True});layout['rendered']=records;write(folder/'layout.json',layout);print('H2_FIVE_SOURCE_VIEW',tag,view,flush=True)

if args.build:build()
if args.render:render()
