"""Blender-native V2 landscape source; build/save only, never render or edit game art.

Metres, X across / Y into park / Z up. Shared foliage clusters, furniture and
balusters use linked mesh data. The approved concept is a direction, not asset approval.
"""
import bpy, json, math, random, sys
from pathlib import Path
from mathutils import Matrix, Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
import entrance_v2_common as C

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/entrance-lake-v2/packs/landscape.blend'
COL=C.reset('ASSET_E2_LANDSCAPE')
M=C.make_materials()
R=random.Random(50720261113)
FAMILIES=set();COUNTS={};SOCKETS=[]
TAU=math.tau
PANEL_TEMPLATE=None

def mesh(name,verts,faces,material,smooth=False,bevel=0,uv=None,indices=None,parent=None):
    data=bpy.data.meshes.new(name+' geometry');data.from_pydata(verts,[],faces);data.update()
    obj=bpy.data.objects.new(name,data);COL.objects.link(obj)
    for mat in material if isinstance(material,list) else [material]:data.materials.append(mat)
    for face in data.polygons:
        face.use_smooth=smooth
        if indices:face.material_index=indices[face.index]
    if uv:
        layer=data.uv_layers.new(name='UVMap')
        for face in data.polygons:
            values=[uv[data.loops[i].vertex_index] for i in face.loop_indices]
            for li,value in zip(face.loop_indices,values):layer.data[li].uv=value
    else:C.uv_project(obj,2)
    if bevel:
        modifier=obj.modifiers.new('Rounded manufactured edges','BEVEL');modifier.width=bevel;modifier.segments=2
    if parent:obj.parent=parent
    return obj

def empty(name,loc=(0,0,0),parent=None):
    obj=bpy.data.objects.new(name,None);COL.objects.link(obj);obj.location=loc
    if parent:obj.parent=parent
    return obj

def box(name,loc,size,mat,bevel=.018,parent=None):
    x,y,z=[d/2 for d in size]
    verts=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    obj=mesh(name,verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,bevel=bevel,parent=parent);obj.location=loc
    return obj

def lathe(name,profile,mat,sides=20,parent=None):
    verts=[(r*math.cos(j*TAU/sides),r*math.sin(j*TAU/sides),z) for r,z in profile for j in range(sides)]
    faces=[(i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j) for i in range(len(profile)-1) for j in range(sides)]
    faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(profile)-1)*sides+j for j in range(sides))])
    return mesh(name,verts,faces,mat,True,parent=parent)

def tube(name,points,radii,mat,sides=9,parent=None):
    points=[Vector(p) for p in points]
    if 2<len(points)<=6:
        control=points;control_radii=radii if isinstance(radii,(list,tuple)) else [radii]*len(control);points=[];smooth_radii=[]
        for i in range(len(control)-1):
            a,b,c,d=control[max(0,i-1)],control[i],control[i+1],control[min(len(control)-1,i+2)]
            for t in (0,.5):
                points.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t))
                smooth_radii.append(control_radii[i]*(1-t)+control_radii[i+1]*t)
        points.append(control[-1]);smooth_radii.append(control_radii[-1]);radii=smooth_radii
    verts=[];uv=[];dist=0
    for i,p in enumerate(points):
        tangent=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        reference=Vector((0,0,1)) if abs(tangent.z)<.92 else Vector((0,1,0))
        u=tangent.cross(reference).normalized();v=tangent.cross(u).normalized()
        if i:dist+=(p-points[i-1]).length
        radius=radii[i] if isinstance(radii,(list,tuple)) else radii
        for j in range(sides):
            verts.append(tuple(p+radius*(u*math.cos(j*TAU/sides)+v*math.sin(j*TAU/sides))))
            uv.append((j/sides,dist/2))
    faces=[(i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j) for i in range(len(points)-1) for j in range(sides)]
    faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(points)-1)*sides+j for j in range(sides))])
    return mesh(name,verts,faces,mat,True,uv=uv,parent=parent)

def beam(name,a,b,radius,mat,parent=None,sides=8):return tube(name,[a,b],[radius,radius],mat,sides,parent)
def ring(name,loc,radius,thickness,mat,parent=None,segments=32):
    obj=tube(name,[(radius*math.cos(i*TAU/segments),radius*math.sin(i*TAU/segments),0) for i in range(segments+1)],thickness,mat,6,parent);obj.location=loc;return obj
def sphere(name,loc,scale,mat,parent=None,sides=12,rings=7):
    verts=[(scale[0]*math.sin(i*math.pi/rings)*math.cos(j*TAU/sides),scale[1]*math.sin(i*math.pi/rings)*math.sin(j*TAU/sides),scale[2]*math.cos(i*math.pi/rings)) for i in range(rings+1) for j in range(sides)]
    faces=[(i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j) for i in range(rings) for j in range(sides)]
    obj=mesh(name,verts,faces,mat,True,parent=parent);obj.location=loc;return obj

def duplicate(source,name,loc=None,rotation=0,scale=1):
    mapping={}
    def copy(old,parent=None):
        new=old.copy();new.name=name+' '+old.name;COL.objects.link(new)
        if old.data:new.data=old.data
        new.parent=parent;mapping[old]=new
        for child in old.children:copy(child,new)
        return new
    result=copy(source);result.location=loc if loc is not None else source.location
    result.rotation_euler.z=rotation;result.scale=(scale,)*3
    return result

def ellipse_point(theta,rx,ry,z=0):return (rx*math.cos(theta),56+ry*math.sin(theta),z)

def wedge(name,t0,t1,outer,inner,z0,z1,mat,segments=3):
    verts=[]
    for z in (z0,z1):
        for rx,ry in (outer,inner):
            verts.extend(ellipse_point(t0+(t1-t0)*i/segments,rx,ry,z) for i in range(segments+1))
    n=segments+1;faces=[]
    for i in range(segments):
        faces.extend([(i,i+1,n+i+1,n+i),(2*n+i,3*n+i,3*n+i+1,2*n+i+1),(i,2*n+i,2*n+i+1,i+1),(n+i,n+i+1,3*n+i+1,3*n+i)])
    faces.extend([(0,n,3*n,2*n),(segments,2*n+segments,3*n+segments,n+segments)])
    return mesh(name,verts,faces,mat,bevel=.012)

def pierced_panel(name,loc,rotation=0,parent=None):
    global PANEL_TEMPLATE
    if PANEL_TEMPLATE is None:
        p=empty(name,loc,parent);p.rotation_euler.z=rotation
        points=[]
        for i in range(41):
            t=i*TAU/40;r=.27+.054*math.cos(t*4)
            points.append((r*math.cos(t),0,.74+r*math.sin(t)))
        tube('Stone quatrefoil with actual open centre',points,.031,M['stone'],7,p)
        for x in (-.50,.50):beam('Pierced panel slender edge mullion',(x,0,.35),(x,0,1.13),.04,M['trim'],p,8)
        PANEL_TEMPLATE=p
        return p
    p=duplicate(PANEL_TEMPLATE,name,loc,rotation)
    if parent:p.parent=parent;p.location=loc
    return p

def bank_and_balustrade():
    baluster=lathe('E2 rail first turned stone baluster',[(.105,0),(.12,.06),(.105,.13),(.065,.21),(.12,.36),(.115,.49),(.073,.59),(.065,.67),(.11,.74),(.11,.8)],M['trim'],16)
    first=True
    for i in range(112):
        t0=i*TAU/112;t1=(i+1)*TAU/112
        middle=(t0+t1)/2;wrapped=math.atan2(math.sin(middle),math.cos(middle))
        # East outlet remains open for the stone arch bridge and water channel.
        if abs(wrapped)<.37:continue
        for level,(z0,z1,rx,ry) in enumerate([(-1.25,-.76,25.08,20.08),(-.76,-.30,25.28,20.28),(-.30,.10,25.5,20.5)]):
            wedge(f'E2 bank course {level} block {i}',t0+.003,t1-.003,(rx,ry),(24.88,19.88),z0,z1,M['stone_dark'] if level==0 else M['stone'])
        wedge(f'E2 coping rounded overhang {i}',t0+.002,t1-.002,(25.82,20.82),(25.04,20.04),.10,.22,M['trim'])
        # The high bank railing turns into the bridge's west parapet. It must not
        # end as a waist-high post in the middle of a bridge approach.
        if abs(wrapped)<.52:continue
        wedge(f'E2 continuous rail plinth {i}',t0,t1,(25.76,20.76),(25.36,20.36),.22,.36,M['stone'])
        wedge(f'E2 chamfered handrail {i}',t0,t1,(25.8,20.8),(25.32,20.32),1.12,1.24,M['trim'])
        if i%4==1:pierced_panel(f'E2 carved open bank panel {i}',ellipse_point(middle,25.56,20.56),middle+math.pi/2)
        else:
            for j in (0,1):
                t=t0+(j+.5)*(t1-t0)/2;position=ellipse_point(t,25.56,20.56,.34)
                if first:baluster.location=position;first=False
                else:duplicate(baluster,f'E2 linked stone baluster {i}-{j}',position)
        if i%7==0:
            x,y,_=ellipse_point(middle,25.56,20.56);p=empty(f'E2 coffered rail pier {i}',(x,y,0));p.rotation_euler.z=middle
            box('Rail pier moulded base',(0,0,.33),(.54,.54,.22),M['trim'],.035,p)
            box('Rail pier body',(0,0,.78),(.42,.42,.78),M['stone'],.025,p)
            for side in (-1,1):
                box('Pier recessed coffer',(side*.214,0,.79),(.025,.27,.49),M['stone_dark'],.008,p)
                for z in (.51,1.07):box('Coffer horizontal bead',(side*.235,0,z),(.028,.31,.035),M['trim'],.008,p)
                for y in (-.154,.154):box('Coffer vertical bead',(side*.235,y,.79),(.028,.03,.56),M['trim'],.006,p)
            box('Rail pier cornice',(0,0,1.18),(.57,.57,.13),M['trim'],.035,p)
            cap=lathe('Rail pier turned cap',[(.21,1.24),(.20,1.30),(.15,1.34),(.14,1.39),(0,1.44)],M['stone'],16,p)
    for angle in (-.52,.52):
        p=empty('E2 outlet balustrade terminal',ellipse_point(angle,25.56,20.56))
        box('Terminal stone plinth',(0,0,.32),(.7,.7,.22),M['trim'],.04,p)
        box('Terminal fluted shaft',(0,0,.83),(.49,.49,.9),M['stone'],.025,p)
        box('Terminal cap',(0,0,1.31),(.72,.72,.14),M['trim'],.035,p)
        sphere('Terminal weathered finial',(0,0,1.51),(.16,.16,.19),M['stone'],p)
        start=Vector(ellipse_point(angle,25.56,20.56,1.24));end=Vector((22.35,48.3 if angle<0 else 65.7,1.13))
        tube('Bank handrail turning into bridge parapet',[tuple(start.lerp(end,t/12)+Vector((-.10*math.sin(t/12*math.pi),0,0))) for t in range(13)],.09,M['trim'],8)

def bridge():
    parent=empty('E2 EAST OUTLET STONE ARCH BRIDGE',(24,57,0));parent['arch_span']=10.8;parent['deck_width']=3.6
    # A real segmented barrel vault, not an arched decal on a solid bridge box.
    for i in range(28):
        a=i*math.pi/28+.003;b=(i+1)*math.pi/28-.003;verts=[]
        for x in (-1.8,1.8):
            for radius,height in ((5.4,1.63),(5.92,2.09)):
                for t in (a,b):verts.append((x,radius*math.cos(t),-.38+height*math.sin(t)))
        mesh(f'Bridge radial voussoir {i:02}',verts,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],M['trim'] if i==13 else M['stone'],bevel=.018,parent=parent)
    def deck_height(y):return 1.90*max(0,1-(abs(y)/8.8)**2)
    # Individually coursed, curved paving slabs form the real walkable bridge crown.
    for i in range(44):
        y0=-8.8+i*.4;y1=y0+.389
        z0=deck_height(y0);z1=deck_height(y1)
        verts=[(-1.78,y0,z0-.18),(1.78,y0,z0-.18),(1.78,y1,z1-.18),(-1.78,y1,z1-.18),(-1.78,y0,z0),(1.78,y0,z0),(1.78,y1,z1),(-1.78,y1,z1)]
        mesh(f'Bridge curved pavement stone {i}',verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],M['paving'],bevel=.012,parent=parent)
    for side in (-1,1):
        for y in (-8.0,-6,-4,-2,0,2,4,6,8.0):
            z=deck_height(y);post=box('Bridge stone balustrade pier',(side*1.65,y,z+.58),(.38,.46,1.16),M['stone'],.025,parent)
            box('Bridge pier coping',(side*1.65,y,z+1.18),(.52,.58,.14),M['trim'],.025,parent)
        for i in range(42):
            y=-8.4+i*.4;z=deck_height(y)
            if min(abs(y-mid) for mid in (-7,-5,-3,-1,1,3,5,7))<.40:continue
            stem=lathe('Bridge slender linked baluster',[(.07,0),(.09,.06),(.055,.2),(.09,.39),(.055,.58),(.08,.78)],M['trim'],12,parent);stem.location=(side*1.65,y,z+.25)
        for y in (-7,-5,-3,-1,1,3,5,7):pierced_panel('Bridge pierced quatrefoil bay',(side*1.65,y,deck_height(y)),math.pi/2,parent)
        for zoffset,thick in ((.20,.10),(1.13,.10)):
            tube('Bridge smoothly rising stone rail',[(side*1.65,-8.7+j*.29,deck_height(-8.7+j*.29)+zoffset) for j in range(61)],thick,M['trim'],8,parent)
        for y in (-6.18,6.18):
            box('Bridge buttressed abutment',(side*1.25,y,-.1),(1.12,1.35,1.8),M['stone_dark'],.04,parent)
    for sign in (-1,1):
        for i in range(7):
            y=sign*(6.1+i*.4);top=deck_height(y)-.19
            box('Bridge coursed solid shore ramp',(0,y,(top-.3)/2),(3.5,.39,top+.3),M['stone'],.018,parent)
    parent['opening_clearance_centre']=1.25;parent['real_opening']=True

def dock():
    p=empty('E2 timber dock with actual boards',(18,41,0));p['footprint_metres']='3 x 8';p['deck_z']=.12
    for x in (-1.16,1.16):
        beam('Dock oak longitudinal stringer',(x,-4,-.16),(x,4,-.16),.115,M['wood_dark'],p,8)
        for y in (-3.4,0,3.4):
            pile=lathe('Dock tapered deep driven pile',[(.16,-9.4),(.19,-.6),(.18,.75),(.21,.81),(.21,.89)],M['wood'],12,p);pile.location=(x,y,0)
            for z in (.45,.67):ring('Forged pile collar',(x,y,z),.188,.022,M['iron'],p,16)
    for i in range(38):
        y=-3.9+i*.208
        box('Dock individual oak plank',(.02*math.sin(i*1.7),y,.036),(2.82,.194,.16),M['wood'],.018,p)
        for x in (-1.12,1.12):sphere('Dock countersunk bronze bolt',(x,y,.121),(.025,.025,.008),M['bronze'],p,8,4)
    for y in (-3.2,3.2):
        beam('Dock diagonal underbrace',(-1.16,y,-1.75),(1.16,y,-.20),.075,M['wood_dark'],p)
        beam('Dock crossed underbrace',(1.16,y,-1.75),(-1.16,y,-.20),.075,M['wood_dark'],p)
    for x in (-1.35,1.35):
        for y in (-3.4,0):
            tube('Dock curved safety rope',[(x,y+t*.28,.71-.16*math.sin(t*math.pi/12)) for t in range(13)],.028,M['wood_dark'],7,p)
    for x in (-.82,.82):
        bollard=lathe('Dock cast mooring bollard',[(.18,0),(.18,.05),(.085,.08),(.085,.24),(.13,.29),(.13,.34)],M['iron'],14,p);bollard.location=(x,3.63,.12)
    for y in (-.8,0,.8):box('Dock shore approach sleeper',(0,-4.45+y*.42,.015),(3.1,.30,.16),M['wood'],.02,p)

def leaf_cluster(name,kind,seed,radius=1.15,count=65,leaf_scale=1):
    rng=random.Random(seed);verts=[];faces=[];uv=[];indices=[]
    mats=[M['leaf_green'],M['leaf_rust'],M['leaf_gold']]
    for i in range(count):
        theta=rng.random()*TAU;rr=radius*rng.random()**.5
        center=Vector((math.cos(theta)*rr,math.sin(theta)*rr,rng.uniform(-.48,.56)*radius))
        length=rng.uniform(.18,.34)*(1.3 if kind=='willow' else 1)*leaf_scale
        normal=Vector((rng.uniform(-.65,.65),rng.uniform(-.65,.65),rng.uniform(.35,1))).normalized()
        u=normal.cross(Vector((0,1,0))).normalized();v=normal.cross(u)
        if kind=='maple':
            outline=[(-.05,0),(-.18,.2),(-.5,.22),(-.31,.42),(-.59,.59),(-.22,.56),(-.17,.96),(0,.77),(.17,.96),(.22,.56),(.59,.59),(.31,.42),(.5,.22),(.18,.2),(.05,0)]
        elif kind=='ginkgo':
            outline=[(0,0)]+[(math.sin(t)*.64,.25+math.cos(t)*.62) for t in [(-1.15+j*2.3/18) for j in range(19)]]
        else:
            width=.10 if kind=='willow' else .31
            outline=[(width*math.sin(j*TAU/20)*(1+.06*math.cos(j*3)),.5-.5*math.cos(j*TAU/20)) for j in range(20)]
        start=len(verts);verts.append(tuple(center+v*length*.44+normal*.035));uv.append((.5,.45))
        for x,y in outline:
            curl=.025*math.sin(y*math.pi)+.012*x*x
            verts.append(tuple(center+(u*x+v*y)*length+normal*curl));uv.append((x+.5,y))
        material=2 if kind=='ginkgo' else 0 if kind in ('willow','boxwood') else rng.choices([0,1,2],[.15,.5,.35])[0]
        for j in range(len(outline)):faces.append((start,start+1+j,start+1+(j+1)%len(outline)));indices.append(material)
    return mesh(name,verts,faces,mats,True,uv=uv,indices=indices)

def tree(kind,location,seed,height=10.8,width=1,crown_base=.32,crown_step=.037,leaf_count=65):
    rng=random.Random(seed);p=empty('E2 '+kind+' branched botanical tree',location);p['plant_family']=kind;FAMILIES.add(kind)
    points=[(.10*math.sin(t*5),.13*math.sin(t*4),height*t) for t in [i/10 for i in range(11)]]
    trunk=tube('Tree naturally tapered curved trunk',points,[.30*(1-i/11)**1.35+.022 for i in range(11)],M['bark'],12,p)
    for i in range(5):
        angle=i*TAU/5+.3
        tube('Tree root flare',[(math.cos(angle)*.9,math.sin(angle)*.9,.02),(math.cos(angle)*.36,math.sin(angle)*.36,.18),(0,0,.64)],[.05,.11,.18],M['bark'],8,p)
    cluster=leaf_cluster(kind+' shared naturally curved leaves',kind,seed,.90*(.7+.3*width),leaf_count);cluster.parent=p
    for i in range(13):
        angle=i*2.39996+rng.uniform(-.2,.2);base=height*(crown_base+i*crown_step);reach=(1.75-.055*i)*rng.uniform(.9,1.1)*width
        tip=Vector((math.cos(angle)*reach,math.sin(angle)*reach,base+height*.19-(.7 if kind=='willow' else 0)))
        branch=[(0,0,base),(math.cos(angle)*reach*.32,math.sin(angle)*reach*.32,base+.6),tuple(tip*.78+Vector((0,0,base*.22+.35))),tuple(tip)]
        tube('Tree curved primary bough',branch,[.12-.004*i,.085-.002*i,.039,.009],M['bark'],8,p)
        for side in (-1,1):
            turn=angle+side*.38;tip2=Vector((tip.x+math.cos(turn)*.55*width,tip.y+math.sin(turn)*.55*width,tip.z+rng.uniform(-.9,-.35) if kind=='willow' else tip.z+rng.uniform(.2,.7)))
            tube('Tree fine forked twig',[tuple(tip*.8+Vector((0,0,base*.2))),tuple(tip),tuple(tip2)],[.029,.018,.004],M['bark'],6,p)
            pos=tuple(tip2+Vector((0,0,.18)))
            if i==0 and side==-1:cluster.location=pos
            else:
                copy=cluster.copy();copy.data=cluster.data;COL.objects.link(copy);copy.parent=p;copy.location=pos;copy.rotation_euler=(rng.uniform(-.28,.28),rng.uniform(-.2,.2),rng.random()*TAU);copy.scale=(rng.uniform(.75,1.05),rng.uniform(.8,1.12),1)
    return p

def fern(location,seed=1):
    p=empty('E2 lady fern with pinnate curved fronds',location);p['plant_family']='lady fern';FAMILIES.add('lady fern');rng=random.Random(seed)
    verts=[];faces=[]
    for frond in range(9):
        angle=frond*TAU/9+rng.uniform(-.2,.2);length=rng.uniform(.64,.95)
        axis=[Vector((math.cos(angle)*length*t,math.sin(angle)*length*t,.12+.77*math.sin(t*2.0))) for t in [j/20 for j in range(21)]]
        tube('Fern thin arching rachis',[tuple(v) for v in axis],[.009*(1-j/24) for j in range(21)],M['leaf_green'],5,p)
        side=Vector((-math.sin(angle),math.cos(angle),0))
        for j in range(2,19):
            width=.19*math.sin(j/20*math.pi)*(1-j/32)
            for sign in (-1,1):
                base=axis[j];tip=base+side*sign*width+Vector((math.cos(angle),math.sin(angle),.13))*width*.45
                n=len(verts);spread=Vector((math.cos(angle),math.sin(angle),.03))
                for k in range(4):
                    t=k/3;c=base.lerp(tip,t)+Vector((0,0,.025*math.sin(t*math.pi)));half=.028*math.sin(t*math.pi)
                    verts.extend([tuple(c+spread*half),tuple(c-spread*half)])
                faces.extend((n+k*2,n+k*2+1,n+k*2+3,n+k*2+2) for k in range(3))
    obj=mesh('Fern actual paired tapering pinnae',verts,faces,M['leaf_green'],True,parent=p)
    return p

def sedge(location,seed=1):
    p=empty('E2 arching shoreline sedge',location);p['plant_family']='shore sedge';FAMILIES.add('shore sedge');rng=random.Random(seed);verts=[];faces=[]
    for blade in range(32):
        angle=rng.random()*TAU;length=rng.uniform(.35,.95);width=rng.uniform(.012,.025);start=len(verts)
        side=Vector((-math.sin(angle),math.cos(angle),0))
        for j in range(9):
            t=j/8;c=Vector((math.cos(angle)*length*t*t*.6,math.sin(angle)*length*t*t*.6,length*(1.3*t-.54*t*t)))
            verts.extend([tuple(c+side*width*(1-t)),tuple(c-side*width*(1-t))])
        faces.extend((start+j*2,start+j*2+1,start+j*2+3,start+j*2+2) for j in range(8))
    mesh('Sedge smoothly curved tapering blades',verts,faces,M['leaf_green'],True,parent=p);return p

def hydrangea(location,seed=1):
    p=empty('E2 flowering hydrangea',location);p['plant_family']='hydrangea';FAMILIES.add('hydrangea');rng=random.Random(seed)
    leaves=leaf_cluster('Hydrangea realistically sized ovate leaves','boxwood',seed,.36,55,.45);leaves.parent=p;leaves.location.z=.34
    verts=[];faces=[];indices=[]
    for head in range(5):
        a=head*TAU/5;center=Vector((math.cos(a)*.24,math.sin(a)*.24,.68+rng.uniform(-.1,.12)))
        tube('Hydrangea branching flower stem',[(0,0,.05),(.12*math.cos(a),.12*math.sin(a),.4),tuple(center)],[.018,.012,.006],M['wood'],6,p)
        for flower in range(23):
            theta=flower*2.39996;z=.23*(1-flower/23);r=math.sqrt(max(0,.23**2-z*z));c=center+Vector((r*math.cos(theta),r*math.sin(theta),z))
            normal=(c-center).normalized();u=normal.cross(Vector((0,0,1)))
            if u.length<.05:u=Vector((1,0,0))
            u.normalize();v=normal.cross(u).normalized()
            for petal in range(4):
                pa=petal*TAU/4;n=len(verts);verts.append(tuple(c+normal*.007));
                for j in range(9):
                    t=j*TAU/8;rad=.033*(.72+.28*math.cos(t));q=c+(u*math.cos(pa)+v*math.sin(pa))*.025
                    verts.append(tuple(q+u*(rad*math.cos(t+pa))+v*(rad*math.sin(t+pa))+normal*(.009*math.sin(t)**2+.005*math.cos(t))))
                for j in range(8):faces.append((n,n+j+1,n+j+2));indices.append(head%2)
    mesh('Hydrangea individual curved four petal florets',verts,faces,[M['flower'],M['ivory']],True,indices=indices,parent=p);return p

def urn(location,scale=1):
    p=empty('E2 moulded limestone flower urn',location);p.scale=(scale,)*3
    box('Urn octagonal-effect stepped foot',(0,0,.10),(.88,.88,.2),M['stone'],.05,p)
    lathe('Urn turned bowl and hollow rolled lip',[(.34,.19),(.35,.25),(.21,.34),(.20,.46),(.31,.51),(.45,.66),(.54,.94),(.56,1.08),(.61,1.10),(.61,1.19),(.54,1.23),(.49,1.16),(.45,1.04),(0,1.01)],M['trim'],32,p)
    lathe('Urn inset planting soil',[(0,1.04),(.46,1.04),(.45,1.07),(0,1.07)],M['soil'],24,p)
    for i in range(12):
        angle=i*TAU/12
        tube('Urn shallow acanthus relief',[(math.cos(angle)*(.32+t*.21),math.sin(angle)*(.32+t*.21),.54+t*.46) for t in [j/8 for j in range(9)]],.018,M['stone'],5,p)
    flowers=hydrangea((0,0,1.05),17);flowers.parent=p;flowers.scale=(1.35,)*3
    return p

def bench(location,rotation=0):
    p=empty('E2 scroll iron and individual oak slat bench',location);p.rotation_euler.z=rotation
    for i in range(6):box('Bench rounded individual seat board',(0,-.22+i*.087,.52),(2.05,.075,.075),M['wood'],.018,p)
    for i in range(5):box('Bench individually spaced curved back board',(0,-.31-.018*i,.77+i*.115),(2.08,.075,.085),M['wood'],.018,p)
    for side in (-1,1):
        x=side*.82
        tube('Bench swept cast iron leg',[(x,-.32,.05),(x,-.22,.18),(x,-.08,.39),(x,.15,.50),(x,.29,.29),(x,.34,.05)],.043,M['iron'],8,p)
        tube('Bench scrolling arm',[(x,-.36,.57),(x,-.4,.85),(x,-.20,.93),(x,.14,.86),(x,.25,.69)],.035,M['iron'],8,p)
        tube('Bench iron back upright',[(x,-.12,.18),(x,-.30,.64),(x,-.40,1.31)],.033,M['iron'],8,p)
        for y in (-.27,.21):sphere('Bench bronze slat fastener',(x,y,.562),(.02,.02,.009),M['bronze'],p,8,4)
    beam('Bench bottom cross stretcher',(-.84,-.12,.22),(.84,-.12,.22),.027,M['iron'],p)
    return p

def lantern(location,style='street',rotation=0):
    p=empty('E2 glazed '+style+' lantern',location);p.rotation_euler.z=rotation
    if style=='street':
        lathe('Lantern moulded cast base',[(.32,0),(.34,.08),(.26,.15),(.23,.31),(.15,.4),(.12,.6),(.075,3.15),(.13,3.23),(.12,3.38)],M['iron'],20,p);base=3.42
    elif style=='hanging':
        post=lathe('Hanging lantern shore support',[(.12,-.3),(.14,-.22),(.08,1.9),(.10,2.10)],M['wood'],12,p);post.location.x=-.65
        tube('Hanging lamp scroll bracket',[(-.65,0,1.78),(-.4,0,2.02),(-.12,0,2.05),(.05,0,1.9),(.05,0,1.78)],.03,M['iron'],8,p);base=.10
        for z in (1.62,1.69,1.76):
            link=ring('Actual hanging lantern chain',(.05,0,z),.045,.009,M['iron'],p,12);link.rotation_euler.x=math.pi/2
    else:
        lathe('Low garden lantern grounded pedestal',[(.32,0),(.34,.08),(.26,.15),(.22,.18)],M['iron'],16,p);base=.18
    lower=lathe('Lantern bronze bottom frame',[(.20,base),(.27,base+.06),(.30,base+.12),(.28,base+.19)],M['bronze'],8,p)
    for i in range(8):
        a=i*TAU/8;b=(i+1)*TAU/8
        beam('Lantern actual vertical metal mullion',(.28*math.cos(a),.28*math.sin(a),base+.18),(.37*math.cos(a),.37*math.sin(a),base+.92),.021,M['iron'],p,6)
        pane=mesh('Lantern separate thick glass pane',[(.278*math.cos(a),.278*math.sin(a),base+.20),(.278*math.cos(b),.278*math.sin(b),base+.20),(.366*math.cos(b),.366*math.sin(b),base+.90),(.366*math.cos(a),.366*math.sin(a),base+.90)],[(0,1,2,3)],M['glass'],parent=p)
        solid=pane.modifiers.new('Real thin lantern glazing','SOLIDIFY');solid.thickness=.008;solid.offset=0
    lathe('Lantern curved octagonal copper roof',[(.37,base+.91),(.40,base+.97),(.35,base+1.04),(.28,base+1.12),(.13,base+1.25),(.05,base+1.29)],M['bronze'],8,p)
    lathe('Lantern crown finial',[(.065,base+1.26),(.07,base+1.34),(.025,base+1.43),(0,base+1.48)],M['iron'],12,p)
    flame=lathe('Lantern emissive enclosed flame',[(.035,base+.27),(.075,base+.39),(.055,base+.49),(.025,base+.58),(0,base+.68)],M['window_glow'],14,p)
    socket=empty('light_socket',(0,0,base+.49),p);socket['energy']=55.0 if style=='garden' else 135.0;socket['color']=[1.0,.53,.24];socket['radius']=.24;socket['light_type']='POINT';socket['emission_material']=M['window_glow'].name;SOCKETS.append(socket.name)
    return p

def bin_and_sign(location,rotation=0):
    p=empty('E2 park waste basket and framed guide',location);p.rotation_euler.z=rotation
    lathe('Waste bin bronze bead base',[(.28,0),(.31,.06),(.29,.13)],M['iron'],20,p)
    for i in range(18):
        angle=i*TAU/18;obj=box('Waste bin individual vertical oak stave',(.28*math.cos(angle),.28*math.sin(angle),.49),(.075,.04,.75),M['wood'],.01,p);obj.rotation_euler.z=angle+math.pi/2
    for z in (.18,.73):ring('Waste bin forged band',(0,0,z),.297,.022,M['iron'],p,24)
    lathe('Waste bin rain hood with actual top aperture',[(.32,.84),(.35,.9),(.27,.98),(.16,1.01),(.15,.95)],M['iron'],24,p)
    for x in (-.44,.44):beam('Sign twin metal upright',(x,1.02,0),(x,1.02,1.88),.035,M['iron'],p)
    box('Sign framed oak display',(0,1.02,1.42),(1.03,.10,.75),M['wood_dark'],.035,p)
    box('Sign recessed ivory display',(0,.96,1.42),(.85,.025,.56),M['ivory'],.012,p)
    for z in (1.0,1.84):box('Guide bronze horizontal moulding',(0,.94,z),(1.08,.055,.05),M['bronze'],.012,p)
    for z in (1.18,1.25):tube('Guide inset raised lake wave',[(x,.936,z+.018*math.sin(x*15)) for x in [j*.045-.32 for j in range(15)]],.008,M['bronze'],5,p)
    mesh('Guide embossed forward arrow',[(-.035,.93,1.33),(.035,.93,1.33),(.035,.93,1.56),(.12,.93,1.56),(0,.93,1.72),(-.12,.93,1.56),(-.035,.93,1.56)],[(0,1,2,6),(6,2,3,4,5)],M['bronze'],parent=p)
    return p

def ivy(name,points,parent=None,seed=1,leaf_size=.11):
    rng=random.Random(seed);path=[Vector(point) for point in points];FAMILIES.add('trailing ivy')
    tube(name+' fine curved living stem',[tuple(p) for p in path],[.009*(1-i/(len(path)+2)) for i in range(len(path))],M['wood'],6,parent)
    verts=[];faces=[];outline=[(0,0),(-.22,.12),(-.48,.38),(-.38,.67),(-.12,.72),(0,.5),(.12,.72),(.38,.67),(.48,.38),(.22,.12)]
    for i in range(len(path)-1):
        for j in range(3):
            t=(j+.3)/3;c=path[i].lerp(path[i+1],t);sign=(-1)**(i+j);angle=sign*.7+rng.uniform(-.2,.2)
            u=Vector((math.cos(angle),.12,math.sin(angle)));v=Vector((-.15,-.35,-.92)).normalized();normal=u.cross(v).normalized();length=leaf_size*rng.uniform(.75,1.25)
            c+=u*sign*.025;n=len(verts);verts.append(tuple(c+v*length*.4+normal*.012))
            for x,y in outline:verts.append(tuple(c+u*x*length+v*y*length+normal*(.012*math.sin(y*math.pi))))
            faces.extend((n,n+1+k,n+1+(k+1)%len(outline)) for k in range(len(outline)))
    return mesh(name+' individual small curved heart leaves',verts,faces,M['leaf_green'],True,parent=parent)

def spilling_urn_leaves(parent,seed):
    for stem in range(4):
        angle=-math.pi/2+(stem-1.5)*.35
        points=[((.43+.14*math.sin(t*math.pi))*math.cos(angle)+.035*math.sin(t*8),(.43+.14*math.sin(t*math.pi))*math.sin(angle),1.18-.88*t) for t in [i/12 for i in range(13)]]
        ivy('Urn cascading ivy '+str(stem),points,parent,seed+stem,.12)

def moss_stone(name,position,scale,seed):
    stone=sphere(name,position,scale,M['stone_dark'],sides=12,rings=7)
    for vertex in stone.data.vertices:
        vertex.co*=1+.085*math.sin(vertex.index*2.19+seed)+.035*math.cos(vertex.index*4.3)
    moss=M.get('moss')
    if moss is None:
        moss=C.pbr('E2_LANDSCAPE_MOSS',(.055,.082,.025),.98);moss['e2_key']='moss';M['moss']=moss
    # Small cushioned moss growth, with thickness and uneven edge, rather than a giant leaf card.
    rng=random.Random(seed);verts=[(0,0,scale[2]+.018)]
    for i in range(21):
        a=i*TAU/20;r=.62+.15*math.sin(a*3+seed)+rng.uniform(-.08,.08)
        verts.append((scale[0]*r*math.cos(a),scale[1]*r*math.sin(a),scale[2]*(.7+.1*math.cos(a*2))+.018))
    patch=mesh(name+' padded irregular moss',verts,[(0,i+1,i+2) for i in range(20)],moss,True);patch.location=position
    return stone

def layered_bed(name,center,rx,ry,seed,flower_source,fern_source,shrub_source):
    rng=random.Random(seed);x,y=center;verts=[(x,y,.16)];count=32
    for i in range(count):
        a=i*TAU/count;factor=1+.04*math.sin(a*5+seed)
        verts.append((x+rx*math.cos(a)*factor,y+ry*math.sin(a)*factor,.13))
    mesh(name+' real inset planting soil',verts,[(0,i+1,(i+1)%count+1) for i in range(count)],M['soil'])
    for i in range(18):
        a=i*TAU/18;b=(i+1)*TAU/18;mid=(a+b)/2
        stone=box(name+' individual worn border stone',(x+rx*math.cos(mid),y+ry*math.sin(mid),.13),(.34,.24,.24),M['stone'],.035)
        stone.rotation_euler.z=math.atan2(ry*math.cos(mid),-rx*math.sin(mid))
    for i in range(3):
        dx=(i-1)*rx*.43;dy=(-.55,.55,-.15)[i]*ry
        duplicate(flower_source,name+' layered flowering plant',(x+dx,y+dy,.16),rng.random()*TAU,rng.uniform(.60,.82))
    for i in range(3):
        a=(i+.3)*TAU/3;xx=x+rx*.52*math.cos(a);yy=y+ry*.62*math.sin(a)
        duplicate(fern_source,name+' arching fern',(xx,yy,.13),a,rng.uniform(.48,.65))
        duplicate(shrub_source,name+' low evergreen layer',(x+rx*.33*math.cos(a+.7),y+ry*.42*math.sin(a+.7),.33),a,.63)
    for i in range(4):
        a=(i+.2)*TAU/4
        moss_stone(name+' rooted mossy stone',(x+rx*.72*math.cos(a),y+ry*.72*math.sin(a),.12),(.21,.16,.12),seed+i)

bank_and_balustrade();bridge();dock()

# First instances are the editable master objects; copies retain the same mesh data.
maple=tree('maple',(-20.2,8,0),315,11.0);duplicate(maple,'Maple street paired',(20.4,8.5,0),.8,1.05)
ginkgo=tree('ginkgo',(-20.1,20,0),971,11.7);duplicate(ginkgo,'Ginkgo street paired',(20.5,20.5,0),1.5,.95)
birch=tree('birch',(-18.0,35.8,0),817,12.0);duplicate(birch,'Birch street paired',(19.0,35.8,0),2.4,1.05)
willow=tree('willow',(34.4,64,0),591,9.0)
for index,angle in enumerate((-2.70,-2.35,-.77,-.18,.45,.78,2.36,2.75)):
    x,y,_=ellipse_point(angle,34.0,29.0);source=[maple,ginkgo,birch][index%3]
    if index==6:x,y=-50.5,73.0  # Outside the complete Ferris wheel/cabin envelope.
    duplicate(source,'Lake layered tree '+str(index),(x,y,0),index*.91,R.uniform(.85,1.04))

fern_template=fern((-16.1,-1.5,.16),507)
sedge_template=sedge((-17.1,-1.1,.18),806)
shrub=leaf_cluster('E2 boxwood shared small elliptical leaves','boxwood',998,.62,115);shrub.location=(-16.1,.1,.48);FAMILIES.add('boxwood');shrub['plant_family']='boxwood'
urn_template=urn((-15.3,-4.4,0),.9)
foreground_flower=hydrangea((13.35,-3.35,.16),169)
for side in (-1,1):
    foreground_urn=duplicate(urn_template,'Hero foreground flower urn',(side*7.7,-5.5,0),rotation=side*.10,scale=1.08)
    foreground_urn['composition_role']='near foreground; visible urn and cascading flowers'
    spilling_urn_leaves(foreground_urn,216+(side+1)*10)
    layered_bed('Ticket forecourt inner layered bed',(side*7.55,-3.1),.66,1.12,900+side,foreground_flower,fern_template,shrub)
    layered_bed('Ticket forecourt outer layered bed',(side*13.35,-3.1),1.10,1.55,970+side,foreground_flower,fern_template,shrub)
    # The approach directly in front of each ticket counter stays clear.
    ivy('Gate pier climbing ivy',[(side*(6.72+.07*math.sin(i*.6)),-.93-.015*math.cos(i),.4+i*.22) for i in range(22)],seed=507+side,leaf_size=.115)
    small_lamp=lantern((side*8.65,-5.75,0),'garden');small_lamp.scale=(.55,)*3
hero_tree=tree('maple',(-16,-2,0),1207,14.0,width=1.8,crown_base=.44,crown_step=.028,leaf_count=72)
hero_tree['composition_role']='upper frame autumn canopy; roots outside ticket house'
other=duplicate(hero_tree,'Hero right framing autumn tree',(16,-2,0),rotation=1.7,scale=1.02);other['composition_role']='upper frame autumn canopy; roots outside ticket house'
for side in (-1,1):
    # Low flower beds remain outside ticket booths and the 12-metre central route.
    for i in range(12):
        x=side*(15.0+(i%3)*.7);y=-3+(i//3)*1.6
        duplicate(shrub,'Entrance clipped boxwood',(x,y,.36),R.random()*TAU,R.uniform(.8,1.2))
        if i%3==0:duplicate(fern_template,'Entrance linked fern',(x+.2,y+.5,.13),R.random()*TAU,.8)
        if i%4==0:duplicate(sedge_template,'Entrance linked sedge',(x-.3,y,.08),R.random()*TAU,.8)
    for xoffset in (-.5,.5):
        loc=(side*(15.8+xoffset),-4.4,0)
        if loc!=(-15.3,-4.4,0):duplicate(urn_template,'Entrance linked flower urn',loc,scale=.9)
    # Separate stone edging blocks, soil below the plants, never an unplanted flower-box solid.
    box('Entrance planting soil',(side*16,-.55,-.015),(3.5,7.4,.12),M['soil'],.04)
    for j in range(15):
        for x in (side*14.15,side*17.85):box('Flower bed cut stone edging',(x,-4+j*.49,.10),(.19,.47,.20),M['stone'],.03)

for i in range(34):
    angle=-2.9+i*5.8/33
    if abs(angle)<.5:continue
    x,y,_=ellipse_point(angle,27.0,22.0)
    if abs(x)<7 and y<36:continue
    duplicate(sedge_template,'Lake shoreline sedge '+str(i),(x,y,.04),R.random()*TAU,R.uniform(.7,1.3))
    if i%3==0:duplicate(fern_template,'Lake shaded fern '+str(i),(x*1.035,56+(y-56)*1.045,.05),angle,R.uniform(.8,1.15))
    if i%4==0:duplicate(shrub,'Lake evergreen boxwood '+str(i),(x*1.05,56+(y-56)*1.06,.5),angle,1.2)

bench_template=bench((-11,32.8,0))
duplicate(bench_template,'East front viewing bench',(11,32.8,0))
for i,angle in enumerate((-.9,.7,2.2,-2.2)):
    x,y,_=ellipse_point(angle,29.2,24.2)
    duplicate(bench_template,'Lakeside viewing bench '+str(i),(x,y,0),angle+math.pi/2)
duplicate(urn_template,'West lakefront flower urn',(-7.3,34.5,0),scale=.78);duplicate(urn_template,'East lakefront flower urn',(7.3,34.5,0),scale=.78)
for i,angle in enumerate((-2.35,-1.97,-1.17,-.79)):
    planter=duplicate(urn_template,'Stone bank raised flowering urn '+str(i),ellipse_point(angle,25.56,20.56,1.24),angle+math.pi/2,.43)
    spilling_urn_leaves(planter,810+i)
lamp_template=lantern((-7.05,5,0))
for side in (-1,1):
    for y in (5,16,27):
        if side==-1 and y==5:continue
        duplicate(lamp_template,'Main street bronze glass lamp',(side*7.05,y,0))
for angle in (-2.5,-2.10,-1.1,-.65,.55,1.0,2.1,2.65):
    x,y,_=ellipse_point(angle,29.0,24.0);new=duplicate(lamp_template,'Ring path bronze glass lamp',(x,y,0))
    for child in new.children:
        if child.type=='EMPTY' and child.name.endswith('light_socket'):SOCKETS.append(child.name)
bin_and_sign((-13.3,31.5,0),-.18);bin_and_sign((13.3,31.5,0),.18)
lantern((16.35,38.9,.3),'hanging',.4)

for obj in COL.all_objects:
    if obj.type=='MESH':
        assert all(math.isfinite(value) for vertex in obj.data.vertices for value in vertex.co),'Non-finite geometry'
        assert obj.data.uv_layers,'Missing UVs'
    if obj.name.startswith('light_socket') or obj.get('light_type')=='POINT':
        assert obj.type=='EMPTY' and obj.get('energy',0)>0
for i,obj in enumerate(o for o in COL.all_objects if o.get('light_type')=='POINT'):
    obj.name=f'light_socket_landscape_{i:02d}'

COL['direction_reference']='output/art-review-2026-11-13/delivery/proposals/A-entrance-lake-day-night.png'
COL['water_z']=-.35;COL['lake_rx']=25.0;COL['lake_ry']=20.0;COL['lake_centre_y']=56.0
COL['main_street_clear_width']=12.0
COL['geometry_only_no_real_lights']=True
COL['composition_revision']='Actual first day/night and lakeshore renders reviewed; foreground urns, layered beds, wide autumn crowns and pierced bank panels added; lake-camera blocking lamp relocated.'
bpy.context.view_layer.update()
report=C.finish_pack(COL,OUT,{'reference':COL['direction_reference'],'water_z':-.35,'coping_top_z':.22,'plant_families':sorted(FAMILIES),'tree_roots':sum(bool(o.get('plant_family') in ['maple','ginkgo','birch','willow']) for o in COL.all_objects),'light_sockets':sum(o.get('light_type')=='POINT' for o in COL.all_objects),'bridge':{'centre':[24,57,0],'deck_length_including_shore_ramps':17.6,'arch_span':10.8,'barrel_width':3.6,'opening_centre_z':1.25,'real_opening':True},'dock':{'centre':[18,41,0],'planked_deck':[2.82,8],'top_z':.12,'piles_bottom_z':-9.4},'main_street':{'min_x':-6,'max_x':6,'min_y':0,'max_y':34,'rule':'No trunk, planter, bench, sign or pole placed within the route; low lakefront urns are beyond Y34 except requested side overlook details.'},'visible_authoring':'Entirely new Blender-native curved geometry; linked mesh repeats, shared material library, UVs on every visible mesh. No runtime-generated visible art or old asset overwrite.','review_status':'Build/save only. Combined day/night and close-view review is performed by the master-scene owner. No game integration or final visual approval claimed.'})
print('LANDSCAPE_GEOMETRY_COMPLETE',report['triangles_evaluated'],flush=True)
