"""Original entrance/lake V2 architecture; native X/Y ground, Z-up metres.

Builds only an editable source pack. No old asset, live GLB, camera or light is used.
Run with Blender --background --factory-startup --python this_file.py.
"""
import bpy, bmesh, math, random, json, sys
from pathlib import Path
from contextlib import contextmanager
from mathutils import Vector

sys.path.insert(0,str(Path(__file__).resolve().parent))
import entrance_v2_common as C

OUT=C.OUT/'packs'/'architecture.blend'
COL=C.reset('ASSET_E2_ARCHITECTURE')
MAT=C.make_materials()
PARENT=None
COUNTS={'real_window_openings':0,'door_openings':0,'roof_tiles':0,'light_sockets':0}
RNG=random.Random(171103)

def link(obj):
    COL.objects.link(obj)
    obj.parent=PARENT
    return obj

@contextmanager
def frame(name,position=(0,0,0),angle=0):
    global PARENT
    previous=PARENT
    obj=link(bpy.data.objects.new(name,None));obj.location=position;obj.rotation_euler.z=angle
    PARENT=obj
    try:yield obj
    finally:PARENT=previous

def mesh(name,vertices,faces,material,smooth=False,bevel=0):
    data=bpy.data.meshes.new(name+' geometry');data.from_pydata(vertices,[],faces);data.update()
    bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free()
    obj=link(bpy.data.objects.new(name,data));data.materials.append(material)
    for polygon in data.polygons:polygon.use_smooth=smooth
    C.uv_project(obj,metres=2)
    if bevel:
        modifier=obj.modifiers.new('Rounded worn edges','BEVEL');modifier.width=bevel;modifier.segments=2
    return obj

def box(name,center,size,material,bevel=.018):
    x,y,z=center;a,b,c=(v/2 for v in size)
    verts=[(x+dx*a,y+dy*b,z+dz*c)for dx,dy,dz in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
    return mesh(name,verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],material,bevel=bevel)

def tube(name,points,radius,material,sides=8,closed=False):
    points=[Vector(p)for p in points];vertices=[];faces=[]
    for i,p in enumerate(points):
        tangent=points[(i+1)%len(points)]-points[(i-1)%len(points)] if closed else points[min(i+1,len(points)-1)]-points[max(0,i-1)]
        tangent.normalize();reference=Vector((0,0,1))if abs(tangent.z)<.9 else Vector((1,0,0))
        axis=tangent.cross(reference).normalized();other=tangent.cross(axis).normalized();r=radius[i]if isinstance(radius,(tuple,list))else radius
        vertices.extend(tuple(p+r*(axis*math.cos(j*math.tau/sides)+other*math.sin(j*math.tau/sides)))for j in range(sides))
    count=len(points)if closed else len(points)-1
    for i in range(count):
        for j in range(sides):faces.append((i*sides+j,i*sides+(j+1)%sides,((i+1)%len(points))*sides+(j+1)%sides,((i+1)%len(points))*sides+j))
    if not closed:faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(points)-1)*sides+j for j in range(sides))])
    return mesh(name,vertices,faces,material,True)

def ellipsoid(name,center,size,material,segments=20,rings=12):
    x,y,z=center;vertices=[];faces=[]
    for i in range(rings+1):
        phi=math.pi*i/rings
        for j in range(segments):
            theta=math.tau*j/segments;vertices.append((x+size[0]*math.sin(phi)*math.cos(theta),y+size[1]*math.sin(phi)*math.sin(theta),z+size[2]*math.cos(phi)))
    for i in range(rings):
        for j in range(segments):a=i*segments+j;b=i*segments+(j+1)%segments;faces.append((a,b,b+segments,a+segments))
    return mesh(name,vertices,faces,material,True)

def circle(name,center,radius,material,tube_radius=.025,plane='XZ',segments=40):
    x,y,z=center
    points=[(x+radius*math.cos(i*math.tau/segments),y,z+radius*math.sin(i*math.tau/segments))if plane=='XZ'else(x+radius*math.cos(i*math.tau/segments),y+radius*math.sin(i*math.tau/segments),z)for i in range(segments)]
    return tube(name,points,tube_radius,material,closed=True)

def prism(name,outline,front,depth,material,bevel=0):
    n=len(outline);verts=[(u,front,z)for u,z in outline]+[(u,front+depth,z)for u,z in outline]
    faces=[tuple(range(n-1,-1,-1)),tuple(n+i for i in range(n))]+[(i,(i+1)%n,(i+1)%n+n,i+n)for i in range(n)]
    return mesh(name,verts,faces,material,bevel=bevel)

def arch_top(u,width,height):
    rise=min(width*.75,height*.43);spring=height-rise
    return spring+rise*math.sqrt(max(0,1-(abs(u)/width+.5)**2))/math.sqrt(.75)

def arch_outline(width,height,sill=0,center=0,n=24):
    return [(center-width/2,sill)]+[(center-width/2+width*i/n,sill+arch_top(-width/2+width*i/n,width,height))for i in range(n+1)]+[(center+width/2,sill)]

def arch_frame(name,u,sill,width,height,depth=.2,border=.14,material=None,front=-.16):
    outer=arch_outline(width+2*border,height+border*1.5,sill-border,u)
    inner=arch_outline(width,height,sill,u);n=len(inner);vertices=[]
    for y in [front,front+depth]:vertices.extend((x,y,z)for x,z in outer);vertices.extend((x,y,z)for x,z in inner)
    faces=[]
    for i in range(n):
        j=(i+1)%n;faces.extend([(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),(i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)])
    return mesh(name,vertices,faces,material or MAT['trim'],bevel=.01)

def window(name,u,sill,width,height,door=False,open_door=False,service=False):
    COUNTS['door_openings'if door else'real_window_openings']+=1
    arch_frame(name+' carved stone surround',u,sill,width,height,border=.16,depth=.27)
    arch_frame(name+' recessed timber lining',u,sill,width-.1,height-.07,border=.055,depth=.16,material=MAT['wood_dark'],front=.08)
    if door:
        if not open_door:
            prism(name+' deep oak leaf',arch_outline(width-.16,height-.13,sill+.03,u),.18,.12,MAT['wood'],.012)
            for i in range(7):
                xx=u+(i-3)*(width-.22)/7;top=sill+arch_top(xx-u,width-.18,height-.16)
                box(name+' plank seam',(xx,.16,(sill+top)/2),(.012,.025,top-sill-.06),MAT['wood_dark'],0)
            for z in [sill+.5,sill+height*.6]:
                box(name+' strap hinge',(u,.08,z),(width*.83,.04,.07),MAT['iron'],.012)
            circle(name+' bronze knocker',(u+width*.19,.06,sill+1.25),.10,MAT['bronze'],.022)
        else:
            for sign in [-1,1]:
                with frame(name+' open door hinge',(u+sign*width/2,.22,sill),sign*math.radians(48)):
                    box(name+' opened carved leaf',(-sign*width*.235,.035,height*.45),(width*.47,.14,height*.9),MAT['wood'],.025)
                    box(name+' leaf raised panel',(-sign*width*.235,-.05,height*.46),(width*.34,.05,height*.63),MAT['wood_dark'],.018)
        return
    spring=sill+height-min(width*.75,height*.43)
    if service:
        # The jambs' inner faces leave 2.20m clear; only narrow sidelights and the arch are glazed.
        hatch_half=1.13
        cap=[(u-width/2+.09,spring),(u+width/2-.09,spring)]+[(u+width/2-.09-(width-.18)*i/24,sill+arch_top(width/2-.09-(width-.18)*i/24,width,height)-.04)for i in range(25)]
        prism(name+' glazed pointed upper light',cap,.19,.025,MAT['glass'])
        for side in [-1,1]:
            left,right=(u-width/2+.09,u-hatch_half)if side<0 else(u+hatch_half,u+width/2-.09)
            box(name+' side glazing',((left+right)/2,.20,(sill+spring)/2),(right-left,.025,spring-sill-.08),MAT['glass'],0)
            box(name+' sliding hatch jamb',(u+side*hatch_half,.11,(sill+spring)/2),(.06,.10,spring-sill),MAT['wood_dark'],.008)
        box(name+' deep timber room back',(u,2.5,sill+1.10),(width+.2,.18,3.1),MAT['wood_dark'],.02)
        box(name+' interior desk',(u,1.95,.86),(2.15,.90,.17),MAT['wood'],.025)
        for x in [u-.9,u+.9]:box(name+' desk leg',(x,1.95,.42),(.10,.12,.84),MAT['wood_dark'],.015)
        box(name+' open ledger leather cover',(u-.62,-.13,sill+.14),(.48,.38,.05),MAT['cloth'],.018)
        box(name+' open ledger paper',(u-.62,-.13,sill+.18),(.43,.34,.035),MAT['ivory'],.005)
        tube(name+' ledger centre crease',[(u-.62,-.29,sill+.20),(u-.62,.03,sill+.20)],.006,MAT['wood_dark'],6)
        for i in range(4):box(name+' ticket stack',(u+.68,-.10,sill+.10+i*.018),(.26,.18,.015),MAT['ivory'],.003)
        tube(name+' interior pendant chain',[(u+.70,.85,3.45),(u+.70,.85,2.75)],.012,MAT['iron'],6)
        ellipsoid(name+' small interior pendant',(u+.70,.85,2.65),(.09,.09,.16),MAT['glow'],12,8)
        circle(name+' pendant shade rim',(u+.70,.85,2.8),.19,MAT['bronze'],.025,'XY',24)
        socket=link(bpy.data.objects.new(name+' interior light_socket',None));socket.location=(u+.70,.85,2.65);socket['light_socket']=True;socket['e2_light']='ticket-interior';COUNTS['light_sockets']+=1
    else:
        prism(name+' inset glass',arch_outline(width-.18,height-.12,sill+.04,u),.19,.025,MAT['glass'])
        prism(name+' shadowed room behind reveal',arch_outline(width-.23,height-.17,sill+.07,u),1.12,.06,MAT['wood_dark'])
        seed=sum(map(ord,name))+round(u*100)+round(sill*100)
        if seed%5 in [0,1]:
            # A set-back local room light, not a full-window emissive mask.
            box(name+' partial room candlelight',(u+width*.12,.96,sill+height*.47),(width*.43,.025,height*.57),MAT['window_glow'],.008)
    for i in range(1,4):
        if service:continue
        xx=u-width/2+width*i/4;top=sill+arch_top(xx-u,width,height)-.08
        box(name+' vertical mullion',(xx,.10,(sill+top)/2),(.045,.075,top-sill),MAT['wood_dark'],.008)
    for z in ([spring]if service else[sill+height*.32,spring]):box(name+' transom',(u,.085,z),(width-.05,.085,.045),MAT['wood_dark'],.008)
    if width>1.2:
        for offset in [-.24,.24]:
            points=[(u+offset+width*.16*math.cos(t),.055,spring+width*.16*math.sin(t))for t in [math.pi*i/20 for i in range(21)]]
            tube(name+' arch tracery',points,.021,MAT['iron'])
    box(name+' projecting sill',(u,-.12,sill-.075),(width+.34,.55,.16),MAT['trim'],.035)

def wall_band(name,width,z0,z1,openings,material):
    ordered=sorted(openings,key=lambda o:o['u']);edge=-width/2
    for opening in ordered:
        u,w,h,s=opening['u'],opening['w'],opening['h'],opening['sill'];left=u-w/2;right=u+w/2
        if left>edge:box(name+' solid pier',((edge+left)/2,.18,(z0+z1)/2),(left-edge,.36,z1-z0),material)
        if s>z0+.001:box(name+' beneath reveal',(u,.18,(z0+s)/2),(w,.36,s-z0),material)
        n=24
        outline=[(left,z1),(right,z1)]+[(u+w/2-w*i/n,s+arch_top(w/2-w*i/n,w,h))for i in range(n+1)]
        prism(name+' shaped arch spandrel',outline,0,.36,material)
        window(name+' opening',u,s,w,h,opening.get('door',False),opening.get('open',False),opening.get('service',False));edge=right
    if edge<width/2:box(name+' outer pier',((edge+width/2)/2,.18,(z0+z1)/2),(width/2-edge,.36,z1-z0),material)

def cornice(name,width,depth,z,material= None):
    for level,over,h in [(0,.04,.12),(.12,.15,.11),(.23,.22,.09)]:
        box(name,(0,0,z+level),(width+2*over,depth+2*over,h),material or MAT['trim'],.018)

def roof(name,width,depth,eave,height,kind='gable'):
    half=width/2+.32;length=depth+.72
    def top(x):
        q=abs(x)/half
        return eave+height*((1-q)**(.82 if kind=='curved'else 1))
    verts=[];faces=[];row_count=max(9,int(height/.27));cols=max(10,int(length/.40))
    for side in [-1,1]:
        for row in range(row_count):
            xa=side*half*(1-row/row_count);xb=side*half*(1-(row+1)/row_count)
            for j in range(cols):
                stagger=.19 if row%2 else 0;ya=-length/2+j*length/cols+stagger;yb=min(length/2,ya+length/cols+.035)
                if ya>=length/2:continue
                za=top(xa)+.02+.012*math.sin(row*7+j*11);zb=top(xb)+.04
                cell=[(xa,ya,za),(xa,yb,za),(xb,yb,zb),(xb,ya,zb)];start=len(verts);verts.extend(cell+[(x,y,z-.045)for x,y,z in cell]);faces.extend(tuple(start+k for k in f)for f in [(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)])
                COUNTS['roof_tiles']+=1
    mesh(name+' overlapping thick slate courses',verts,faces,MAT['slate'],bevel=.004)
    for front in [-length/2,length/2]:
        points=[(-half+2*half*i/32,front,top(-half+2*half*i/32)+.10)for i in range(33)]
        tube(name+' carved verge',points,.065,MAT['wood_dark'])
        tube(name+' bronze verge bead',[(x,y-.035,z+.025)for x,y,z in points],.018,MAT['bronze'])
    tube(name+' rounded ridge cap',[(0,-length/2,eave+height+.12),(0,length/2,eave+height+.12)],.12,MAT['slate'],12)
    for y in [-length/2+.1,length/2-.1]:
        tube(name+' ridge finial',[(0,y,eave+height),(0,y,eave+height+.65)], [.065,.012],MAT['iron'])
    # Closed gables, with a real small arch cut through the front gable.
    w=min(1.2,width*.24);s=eave+.25;h=min(height*.60,1.6)
    for front in [-depth/2,depth/2]:
        if front>0:
            prism(name+' rear gable',[(-width/2,eave),(width/2,eave),(0,eave+height-.03)],front,.20,MAT['plaster']);continue
        for side in [-1,1]:
            a=side*w/2;b=side*width/2
            prism(name+' gable side',[(a,eave),(b,eave),(b,top(b)-.04),(a,top(a)-.04)],front,.22,MAT['plaster'])
        box(name+' gable sill wall',(0,front+.11,(eave+s)/2),(w,.22,s-eave),MAT['plaster'])
        outline=[(-w/2+w*i/24,top(-w/2+w*i/24)-.06)for i in range(25)]+[(w/2-w*i/24,s+arch_top(w/2-w*i/24,w,h))for i in range(25)]
        prism(name+' gable above arch',outline,front,.22,MAT['plaster'])
        with frame(name+' attic reveal',(0,front,0)):window(name+' pointed attic',0,s,w,h)

def awning(name,u,z,width,projection=1.25):
    verts=[];faces=[];across=32;along=12
    for i in range(across+1):
        x=u-width/2+width*i/across
        for j in range(along+1):
            t=j/along;y=-projection*t;zz=z-.6*math.sin(t*math.pi/2)+.025*math.cos(i*math.pi/2)*math.sin(t*math.pi/2)
            verts.append((x,y,zz))
    for i in range(across):
        for j in range(along):a=i*(along+1)+j;faces.append((a,a+1,a+along+2,a+along+1))
    obj=mesh(name+' tailored curved cloth',verts,faces,MAT['cloth'],True);mod=obj.modifiers.new('Woven fabric thickness','SOLIDIFY');mod.thickness=.018
    for i in range(9):
        left=u-width/2+width*i/9;right=u-width/2+width*(i+1)/9
        outline=[(left,z-.58),(right,z-.58)]+[(right-(right-left)*j/12,z-.70-.14*math.sin(j*math.pi/12))for j in range(13)]
        prism(name+' scalloped cloth valance',outline,-projection,.025,MAT['cloth'])
    tube(name+' front support',[(u-width/2,-projection,z-.59),(u+width/2,-projection,z-.59)],.035,MAT['iron'])
    for side in [-1,1]:tube(name+' curled support',[(u+side*width/2,0,z-.95),(u+side*width/2,-projection*.65,z-1.0),(u+side*width/2,-projection,z-.62)],.035,MAT['bronze'])

def text_mesh(name,words,position,size,material):
    data=bpy.data.curves.new(name+' lettering','FONT');data.body=words;data.align_x='CENTER';data.align_y='CENTER';data.size=size;data.extrude=.008;data.bevel_depth=.002
    obj=link(bpy.data.objects.new(name,data));obj.location=position;obj.rotation_euler.x=math.pi/2;data.materials.append(material)
    bpy.context.view_layer.update();converted=bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    result=link(bpy.data.objects.new(name+' cast mesh',converted));result.matrix_basis=obj.matrix_basis.copy();bpy.data.objects.remove(obj,do_unlink=True);bpy.data.curves.remove(data);C.uv_project(result)
    return result

def lamp(name,position):
    with frame(name,position):
        tube(name+' scroll bracket',[(0,0,-.45),(0,-.18,-.35),(0,-.5,.05),(0,-.48,.4)],.035,MAT['iron'])
        box(name+' wall plate',(0,.02,-.15),(.18,.10,.72),MAT['iron'],.04)
        with frame(name+' lantern body',(0,-.48,-.1)):
            radius=.19
            for i in range(6):
                a=i*math.tau/6;x=radius*math.cos(a);y=radius*math.sin(a)
                tube(name+' cage rib',[(x*.8,y*.8,-.35),(x,y,.25),(x*.7,y*.7,.40)],.017,MAT['iron'])
            ellipsoid(name+' amber glass',(0,0,.01),(.15,.15,.32),MAT['glow'],12,8)
            for z,r in [(-.36,.15),(.27,.22),(.41,.14)]:circle(name+' cage band',(0,0,z),r,MAT['bronze'],.022,'XY',24)
            verts=[(0,0,.60)]+[(.24*math.cos(i*math.tau/6),.24*math.sin(i*math.tau/6),.32)for i in range(6)]
            mesh(name+' copper rain cap',verts,[(0,i+1,(i+1)%6+1)for i in range(6)],MAT['bronze'])
            socket=link(bpy.data.objects.new(name+' light_socket',None));socket['light_socket']=True;socket['e2_light']='warm-wall';socket.location=(0,0,0);COUNTS['light_sockets']+=1

def gargoyle(name,position,mirror=1):
    with frame(name,position,mirror*.12):
        ellipsoid(name+' haunched torso',(0,.12,.66),(.29,.30,.45),MAT['stone_dark'])
        ellipsoid(name+' sloping neck',(0,-.10,1.03),(.19,.23,.26),MAT['stone_dark'])
        ellipsoid(name+' elongated muzzle',(0,-.29,1.18),(.22,.30,.20),MAT['stone'])
        for side in [-1,1]:
            ellipsoid(name+' hind haunch',(side*.24,.17,.30),(.20,.23,.27),MAT['stone_dark'])
            tube(name+' foreleg',[(side*.23,-.12,.83),(side*.30,-.32,.47),(side*.27,-.47,.14)],[.11,.08,.065],MAT['stone_dark'],10)
            ellipsoid(name+' stone paw',(side*.27,-.52,.10),(.13,.20,.08),MAT['stone'])
            for claw in [-1,0,1]:tube(name+' hooked talon',[(side*.27+claw*.07,-.57,.13),(side*.27+claw*.07,-.70,.09),(side*.27+claw*.07,-.73,.025)],[.025,.02,.004],MAT['stone'],6)
            tube(name+' swept horn',[(side*.15,-.12,1.30),(side*.25,-.02,1.55),(side*.17,.07,1.67)],[.08,.048,.004],MAT['stone_dark'],10)
            ellipsoid(name+' deep-set eye',(side*.13,-.47,1.25),(.055,.018,.038),MAT['iron'],12,6)
            tube(name+' brow ridge',[(side*.04,-.47,1.31),(side*.15,-.48,1.34),(side*.23,-.40,1.29)],.038,MAT['stone'],8)
            origin=Vector((side*.14,.18,.80))
            def wing_point(r,t):
                edge=Vector((side*(.98-.43*t),.22+.08*math.sin(math.pi*t),1.68-.86*t-.10*math.sin(3*math.pi*t)**2))
                point=origin.lerp(edge,r);point.y-=.13*math.sin(math.pi*r)*math.sin(math.pi*t+.15);return tuple(point)
            nr,nu=10,24;vertices=[tuple(origin)]+[wing_point(i/nr,j/nu)for i in range(1,nr+1)for j in range(nu+1)]
            faces=[(0,1+j,2+j)for j in range(nu)]
            for i in range(nr-1):
                for j in range(nu):a=1+i*(nu+1)+j;faces.append((a,a+nu+1,a+nu+2,a+1))
            wing=mesh(name+' rounded carved curved batwing',vertices,faces,MAT['stone_dark'],True)
            sub=wing.modifiers.new('Carved continuous wing curvature','SUBSURF');sub.levels=1;sub.render_levels=1
            thick=wing.modifiers.new('Solid sculpted wing edge','SOLIDIFY');thick.thickness=.065
            bevel=wing.modifiers.new('Rounded worn wing rim','BEVEL');bevel.width=.018;bevel.segments=3
            for t in [0,.33,.66,1]:tube(name+' curved carved wing finger',[wing_point(i/16,t)for i in range(17)],[.055-.04*i/16 for i in range(17)],MAT['stone'],10)
        tube(name+' carved muzzle seam',[(-.13,-.52,1.13),(0,-.59,1.10),(.13,-.52,1.13)],.014,MAT['stone_dark'],8)
        tube(name+' curling tail',[(0,.32,.38),(.28,.52,.20),(.47,.55,.12),(.56,.39,.17),(.45,.29,.24)],[.09,.065,.045,.025,.008],MAT['stone_dark'],10)

def rosette(name,center,radius,material):
    x,y,z=center
    points=[]
    for i in range(72):
        a=i*math.tau/72;r=radius*(.86+.14*math.cos(4*a));points.append((x+r*math.cos(a),y,z+r*math.sin(a)))
    tube(name+' pierced quatrefoil rim',points,.021,material,8,True)
    circle(name+' carved outer bead',(x,y+.012,z),radius*1.08,MAT['bronze'],.012,'XZ',48)
    for i in range(4):
        a=i*math.pi/2;tube(name+' carved radial stem',[(x,y,z),(x+radius*.72*math.cos(a),y-.01,z+radius*.72*math.sin(a))],.012,material,6)
    ellipsoid(name+' raised centre bud',(x,y-.025,z),(.042,.033,.042),MAT['bronze'],12,8)

def gate_banner(side):
    with frame('E2 sewn wine banner '+str(side),(side*6.78,-.98,0)):
        top,bottom,width=6.62,3.98,.60;nx,nz=16,32;vertices=[];faces=[]
        def surface(x,t):return -.035*math.sin(x/width*math.pi*3+t*2.1)-.035*t
        for j in range(nz+1):
            t=j/nz
            for i in range(nx+1):
                x=-width/2+width*i/nx;z=top-(top-bottom)*t-.13*t**8*(1-abs(x)/(width/2));vertices.append((x,surface(x,t),z))
        for j in range(nz):
            for i in range(nx):a=j*(nx+1)+i;faces.append((a,a+1,a+nx+2,a+nx+1))
        cloth=mesh('Original thick tailored gate banner',vertices,faces,MAT['cloth'],True)
        solid=cloth.modifiers.new('Physical banner weave thickness','SOLIDIFY');solid.thickness=.018
        for x in [-width*.43,width*.43]:
            tube('Sewn narrow gilt banner border',[(x,surface(x,t)-.018,top-(top-bottom)*t)for t in [j/48 for j in range(49)]],.006,MAT['bronze'],6)
        tube('Banner connected iron bracket',[(-side*.30,.10,6.84),(-side*.30,-.08,6.84),(side*.35,-.08,6.84)],.035,MAT['iron'],10)
        for x in [-.24,.24]:circle('Banner sewn suspension ring',(x,-.08,6.69),.058,MAT['bronze'],.012,'XZ',24)
        rosette('Banner embroidered park seal',(0,-.09,5.62),.17,MAT['bronze'])
        for side_tip in [-1,1]:
            tube('Banner raised bat-wing stitch',[(0,-.09,5.62),(side_tip*.10,-.10,5.71),(side_tip*.20,-.09,5.70)],.012,MAT['bronze'],6)

def ticket_gable_carving(name,width,depth,eave,height,curved):
    half=width/2+.32
    def top(x):return eave+height*(1-abs(x)/half)**(.82 if curved else 1)
    with frame(name+' connected carved gable lace',(0,-(depth+.72)/2-.085,0)):
        for side in [-1,1]:
            for offset,radius,material in [(.18,.045,MAT['wood_dark']),(.33,.020,MAT['bronze'])]:
                points=[(side*(.30+2.22*t),0,top(side*(.30+2.22*t))-offset)for t in [j/48 for j in range(49)]]
                tube('Continuous carved gable verge',points,radius,material,8)
            for i in range(7):
                x=side*(.82+i*.25);z=top(x)-.26
                stem=[(x,0,z+.04),(x-side*.055,-.015,z-.09),(x+side*.09,-.012,z-.22),(x+side*.13,0,z-.15)]
                tube('Attached leaf scroll under bargeboard',stem,.025,MAT['wood_dark'],8)
                ellipsoid('Rounded carved verge leaf',(x+side*.05,-.012,z-.14),(.045,.027,.082),MAT['bronze'],12,8)
        for x in [-1.12,1.12]:rosette('Sunken-looking gable quatrefoil',(x,-.008,eave+.95),.24,MAT['wood_dark'])
        rosette('Gable apex carved blossom',(0,-.01,eave+height-.28),.17,MAT['wood_dark'])

def gate():
    with frame('E2_GATE_HANDWROUGHT'):
        for side in [-1,1]:
            with frame('E2_GATE_CARVED_PIER_'+str(side),(side*6.2,0,0)):
                for z,w,d,h in [(.13,1.6,1.8,.26),(.38,1.48,1.66,.24),(.65,1.36,1.54,.30),(6.70,1.36,1.54,.18),(6.89,1.53,1.72,.16),(7.10,1.60,1.80,.25)]:box('Layered limestone pier base and capital',(0,0,z),(w,d,h),MAT['trim'],.035)
                box('Pier load-bearing shaft',(0,0,3.75),(1.22,1.40,5.9),MAT['stone'],.035)
                for course in range(11):
                    z=.92+course*.51
                    for face in [-1,1]:
                        box('Stone course with restrained bevel',(0,face*.713,z),(1.20,.035,.475),MAT['stone']if course%3 else MAT['trim'],.014)
                for x in [-.45,.45]:box('Engaged corner carved reed',(x,-.75,3.65),(.12,.12,5.50),MAT['trim'],.03)
                for z in [1.23,5.92]:box('Recessed carved field',(0,-.755,z),(.74,.065,.24),MAT['stone_dark'],.04)
                lamp('E2 gate lantern',(0,-.78,4.65))
                gargoyle('E2 watchful stone gargoyle',(0,0,7.25),side)
            gate_banner(side)
        def bow(x,lower=False):return (6.55 if lower else 6.88)+(2.08 if lower else 2.54)*(1-(x/6.2)**2)
        for lower in [False,True]:tube('Wrought iron structural arch',[(x,-.02,bow(x,lower))for x in [-6.2+12.4*i/96 for i in range(97)]],.065,MAT['iron'],10)
        for i in range(15):
            x=-6.0+12*i/14;lo=bow(x,True);hi=bow(x)
            tube('Arch riveted vertical tie',[(x,-.02,lo),(x,-.02,hi)],.025,MAT['iron'])
        for side in [-1,1]:
            for i,(distance,spread)in enumerate([(5.25,.50),(3.85,.68),(2.35,.58)]):
                x=side*distance;lo,hi=bow(x,True),bow(x);mid=(lo+hi)/2
                points=[]
                for j in range(65):
                    t=j/64;xx=x+side*spread*math.sin((t-.5)*math.pi);zz=lo+.05+(hi-lo-.10)*math.sin(t*math.pi)
                    points.append((xx,-.075,zz))
                tube('Unequal forged S-scroll panel',points,.025,MAT['iron'],8)
                for direction in [-1,1]:
                    radius=.12+.045*i;cx=x+side*direction*spread*.55
                    curl=[(cx+radius*(1-t*.78)*math.cos(t*math.tau*1.25),-.09,mid+radius*(1-t*.78)*math.sin(t*math.tau*1.25))for t in [j/40 for j in range(41)]]
                    tube('Tapered acanthus curl',curl,.019,MAT['iron'],8)
                for offset in [-.24,.24]:
                    cx=x+offset;zz=mid+.10
                    leaf=[(cx,-.09,zz),(cx+side*.13,-.12,zz+.07),(cx+side*.23,-.08,zz+.19),(cx+side*.06,-.05,zz+.14)]
                    obj=mesh('Small carved bronze acanthus leaf',leaf,[(0,1,2,3)],MAT['bronze'],True);sol=obj.modifiers.new('Forged leaf thickness','SOLIDIFY');sol.thickness=.018
            stem=[(side*(5.9-4.95*t),-.10,bow(side*(5.9-4.95*t),True)+.13+.06*math.sin(t*math.tau))for t in [j/80 for j in range(81)]]
            tube('Continuous climbing wrought vine',stem,.027,MAT['iron'],8)
            for i,(distance,span)in enumerate([(4.60,.52),(3.05,.56),(1.50,.43)]):
                for layer in [0,1]:
                    points=[]
                    for j in range(81):
                        t=j/80;a=t*math.tau*1.30+layer*math.pi;r=1-.84*t;xx=side*(distance+span*r*math.cos(a));lo,hi=bow(xx,True),bow(xx)
                        zz=lo+(hi-lo)*(.50+.35*r*math.sin(a));points.append((xx,-.145+layer*.17,zz))
                    tube('Layered pierced acanthus scroll',points,.020 if layer else .024,MAT['iron'],8)
                    start=points[0]
                    tube('Acanthus stem joined to lower arch',[(start[0],start[1],bow(start[0],True)+.02),(start[0]-side*.09,start[1],start[2]-.10),start],.023,MAT['iron'],8)
                    ellipsoid('Forged arch joining rivet',(start[0],start[1]-.025,bow(start[0],True)+.02),(.045,.022,.045),MAT['bronze'],12,8)
        # Small open-work heraldry: the negative space is retained instead of a solid signboard.
        shield=[(-.70,9.04),(-.62,8.45),(0,8.12),(.62,8.45),(.70,9.04)]
        tube('Central heraldic shield outline',[(x,-.10,z)for x,z in shield],.045,MAT['bronze'],closed=True)
        for x,h in [(-.27,.48),(0,.74),(.27,.48)]:
            box('Openwork castle tower',(x,-.1,8.45+h/2),(.13,.09,h),MAT['iron'],.01)
            prism('Openwork castle pointed crown',[(x-.12,8.45+h),(x,8.64+h),(x+.12,8.45+h)],-.15,.1,MAT['iron'])
        tube('Heraldic castle footing',[(-.54,-.13,8.43),(.54,-.13,8.43)],.038,MAT['iron'])
        rosette('Central open heraldic rose',(0,.015,8.68),.47,MAT['iron'])
        arch_frame('Heraldic castle pierced entrance',0,8.43,.14,.27,.075,.035,MAT['iron'],-.20)
        for side in [-1,1]:
            box('Heraldic castle connected curtain wall',(side*.31,-.15,8.53),(.36,.08,.18),MAT['iron'],.008)
            for x in [.21,.40]:box('Heraldic castle small crenellation',(side*x,-.15,8.68),(.085,.08,.13),MAT['iron'],.006)
        for side in [-1,1]:
            branch=[(side*(.62+.32*math.sin(t*math.pi)),-.12,8.35+.78*t)for t in [i/24 for i in range(25)]]
            tube('Crest curled laurel branch',branch,.027,MAT['bronze'])
            for i in range(4):
                z=8.45+i*.15;x=side*(.67+.24*math.sin((i+.5)/4*math.pi))
                tube('Crest engraved paired leaf',[(x,-.12,z),(x+side*.12,-.16,z+.09),(x,-.12,z+.15)],.026,MAT['bronze'],8)
        text_mesh('Small cast park name','TWILIGHT PARK',(0,-.14,7.95),.22,MAT['bronze'])

def house(name,center,width,depth,eave,roof_height,angle=0,stories=2,style=0,ticket=False):
    with frame(name,center,angle):
        box(name+' raised stone footing',(0,0,.12),(width+.22,depth+.22,.24),MAT['stone_dark'],.035)
        step=eave/stories;levels=[i*step for i in range(stories+1)]
        front_openings=[]
        for i in range(stories):
            low,high=levels[i],levels[i+1];sill=low+(.85 if i==0 else .55);h=high-sill-.35
            if ticket:opens=[{'u':0,'w':2.7,'h':2.45,'sill':.82,'service':True}]
            elif i==0:
                opens=[{'u':-width*.29,'w':1.05,'h':min(2.75,high-.3),'sill':.17,'door':True},{'u':width*.17,'w':width*.39,'h':min(2.25,h),'sill':.75}]
            else:
                n=3 if width>6.8 else 2;opens=[{'u':-width*.30+j*width*.60/(n-1),'w':1.05 if style%2 else 1.25,'h':h,'sill':sill}for j in range(n)]
            front_openings.append(opens)
            with frame(name+' front storey '+str(i),(0,-depth/2,0)):wall_band(name+' front',width,low,high,opens,MAT['stone']if ticket or style==2 else MAT['plaster'])
            with frame(name+' back storey '+str(i),(0,depth/2,0),math.pi):wall_band(name+' back',width,low,high,[{'u':0,'w':1.1,'h':h,'sill':sill}],MAT['stone'])
            for side in [-1,1]:
                with frame(name+' side '+str(side)+' storey '+str(i),(side*width/2,0,0),-side*math.pi/2):
                    opens=[{'u':0,'w':1.15,'h':2.55,'sill':.17,'door':True}]if ticket and i==0 else[{'u':0,'w':1.05,'h':h,'sill':sill}]
                    wall_band(name+' side',depth,low,high,opens,MAT['stone']if ticket else MAT['plaster'])
            if i:cornice(name+' floor string course',width,depth,low,MAT['wood_dark']if style==1 else MAT['trim'])
        cornice(name+' carved eaves',width,depth,eave)
        roof(name,width,depth,eave+.15,roof_height,'curved'if style%2 else'gable')
        if ticket:ticket_gable_carving(name,width,depth,eave+.15,roof_height,bool(style%2))
        for x in [-width/2+.10,width/2-.10]:
            box(name+' quoin buttress',(x,-depth/2-.05,eave/2),(.25,.24,eave),MAT['trim'],.025)
            for i in range(int(eave/.5)):box(name+' corner quoin',(x,-depth/2-.14,.3+i*.5),(.4 if i%2 else .28,.12,.24),MAT['trim'],.014)
        if style==1:
            for z in levels[1:-1]:
                for x in [-width*.35,0,width*.35]:tube(name+' exposed timber brace',[(x-width*.12,-depth/2-.12,z+.15),(x+width*.12,-depth/2-.12,z+step-.25)],.06,MAT['wood_dark'])
        if not ticket and style in [0,2]:
            balcony_z=levels[1]+.05;box(name+' shallow projecting balcony',(width*.16,-depth/2-.45,balcony_z),(width*.54,.9,.16),MAT['trim'],.025)
            for j in range(12):
                x=-width*.11+j*width*.54/11;tube(name+' wrought balcony spindle',[(x,-depth/2-.83,balcony_z+.12),(x,-depth/2-.83,balcony_z+1.0)],.016,MAT['iron'],6)
            tube(name+' balcony handrail',[(-width*.11,-depth/2-.83,balcony_z+1.02),(width*.43,-depth/2-.83,balcony_z+1.02)],.034,MAT['iron'])
        with frame(name+' front furnishings',(0,-depth/2,0)):
            awning(name+' wine canvas',0 if ticket else width*.17,3.60 if ticket else min(step+.1,3.6),width*.78 if ticket else width*.54,1.15)
            if ticket:
                box(name+' counter slab',(0,-.40,.82),(3.06,.83,.20),MAT['wood'],.04)
                box(name+' counter front carved field',(0,-.71,.55),(2.72,.06,.28),MAT['wood_dark'],.025)
                prism(name+' modest sign',[(-1.25,3.82),(-1.35,4.10),(-.85,4.31),(.85,4.31),(1.35,4.10),(1.25,3.82)],-.23,.13,MAT['wood_dark'],.025)
                text_mesh(name+' cast tickets','TICKETS',(0,-.38,4.08),.26,MAT['ivory'])
            else:
                box(name+' narrow shop sign',(0,-.18,step-.20),(width*.62,.12,.34),MAT['wood_dark'],.02)
                text_mesh(name+' raised lettering',name.split('_')[-1].upper(),(0,-.27,step-.20),.17,MAT['bronze'])
            lamp('E2 '+name+' wall lantern',(-width*.40,-.15,2.7))
        # Chimney with separate flue pots is part of the roof silhouette.
        box(name+' chimney stack',(width*.27,depth*.22,eave+roof_height*.70),(.58,.64,1.8),MAT['stone'],.03)
        box(name+' chimney collar',(width*.27,depth*.22,eave+roof_height*.70+.8),(.74,.78,.13),MAT['trim'],.02)
        for delta in [-.16,.16]:tube(name+' terracotta flue',[(width*.27+delta,depth*.22,eave+roof_height*.70+.82),(width*.27+delta,depth*.22,eave+roof_height*.70+1.15)],.10,MAT['stone_dark'],10)

def spire(name,radius,z0,height):
    profile=[(0,1),(.09,1.06),(.20,.87),(.43,.57),(.68,.30),(.86,.12),(1,.01)];vertices=[];faces=[];segments=32
    for t,r in profile:
        for j in range(segments):a=j*math.tau/segments;vertices.append((radius*r*math.cos(a),radius*r*math.sin(a),z0+height*t))
    for i in range(len(profile)-1):
        for j in range(segments):faces.append((i*segments+j,i*segments+(j+1)%segments,(i+1)*segments+(j+1)%segments,(i+1)*segments+j))
    mesh(name+' curved slated spire',vertices,faces,MAT['slate'])
    for j in range(8):
        a=j*math.tau/8;tube(name+' raised roof seam',[(radius*r*math.cos(a),radius*r*math.sin(a),z0+height*t)for t,r in profile],.027,MAT['bronze'])

def oriel(name,center,width,projection,height):
    with frame(name,center):
        plan=[(-width/2,0),(-width*.32,-projection),(width*.32,-projection),(width/2,0)]
        # The tapered stone seat grows out of the wall, rather than hanging as a box.
        vertices=[(x*.58,y*.25,-.88)for x,y in plan]+[(x,y,0)for x,y in plan]
        mesh(name+' load-bearing corbel bowl',vertices,[(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],MAT['trim'],bevel=.025)
        for i in range(3):
            a,b=plan[i],plan[i+1];span=math.hypot(b[0]-a[0],b[1]-a[1]);angle=math.atan2(b[1]-a[1],b[0]-a[0])
            with frame(name+' canted window face '+str(i),((a[0]+b[0])/2,(a[1]+b[1])/2,0),angle):
                wall_band(name+' deep canted reveal',span,0,height,[{'u':0,'w':span-.30,'h':height-.58,'sill':.22}],MAT['stone'])
                for z in [0,height]:box(name+' shaped sill and head',(0,-.08,z),(span+.16,.42,.19),MAT['trim'],.03)
        top=[(x,y,height+.12)for x,y in plan]+[(0,.14,height+.95)]
        roof_mesh=mesh(name+' faceted slated half-hip hood',top,[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],MAT['slate'])
        thick=roof_mesh.modifiers.new('Oriel hood thickness','SOLIDIFY');thick.thickness=.09
        for x,y in plan:tube(name+' curved copper hood seam',[(x,y,height+.15),(x*.6,y*.5,height+.55),(0,.14,height+.97)],.025,MAT['bronze'])

def manor():
    with frame('E2_MANOR_ASYMMETRIC',(2,95,0))as assembly:
        assembly['assembly_pivot']='native manor centre (2,95,0)';assembly['root_transform_safe']=True
        # Lower western wing preserves the left-side Ferris wheel silhouette.
        house('E2_manor_west_library',(-8.5,1,0),7,10,10.25,4.8,stories=3,style=1)
        with frame('E2_manor_great_hall',(0,0,0)):
            w,d=14,12;box('Manor hall stone ground plinth',(0,0,.22),(w+.4,d+.4,.44),MAT['stone_dark'],.04)
            rows=[(0,4.7,[{'u':-1.1,'w':2.6,'h':4.05,'sill':.2,'door':True,'open':True},{'u':-4.6,'w':1.6,'h':3.2,'sill':.7},{'u':4.6,'w':1.6,'h':3.2,'sill':.7}]),(4.7,9.2,[{'u':-4.65,'w':1.55,'h':3.25,'sill':5.25},{'u':0,'w':2.6,'h':3.6,'sill':5.10},{'u':4.65,'w':1.55,'h':3.25,'sill':5.25}]),(9.2,14.6,[{'u':-4.6,'w':1.35,'h':3.5,'sill':10.0},{'u':0,'w':2.5,'h':4.2,'sill':9.65},{'u':4.6,'w':1.35,'h':3.5,'sill':10.0}])]
            for i,(lo,hi,opens)in enumerate(rows):
                with frame('Manor primary sculpted facade',(0,-d/2,0)):wall_band('Great hall tier '+str(i),w,lo,hi,opens,MAT['stone'])
                for side in [-1,1]:
                    with frame('Manor returned side',(side*w/2,0,0),-side*math.pi/2):wall_band('Manor side tier',d,lo,hi,[{'u':-2.5,'w':1.3,'h':hi-lo-1.2,'sill':lo+.7},{'u':2.5,'w':1.3,'h':hi-lo-1.2,'sill':lo+.7}],MAT['stone'])
                with frame('Manor rear tier',(0,d/2,0),math.pi):wall_band('Manor rear',w,lo,hi,[{'u':-3,'w':1.4,'h':hi-lo-1.2,'sill':lo+.65},{'u':3,'w':1.4,'h':hi-lo-1.2,'sill':lo+.65}],MAT['stone'])
                if i:cornice('Manor string and drip mould',w,d,lo)
            cornice('Manor deep upper cornice',w,d,14.6);roof('Manor great steep gable',w,d,14.8,5.8,'curved')
            for x in [-6.6,-3.2,2.2,6.6]:
                with frame('Manor stepped flying buttress',(x,-6.45,0)):
                    for z,a,b,h in [(1.8,.60,1.0,3.6),(5.1,.45,.8,3),(8.1,.30,.55,2.9)]:box('Carved buttress stage',(0,0,z),(a,b,h),MAT['trim'],.025)
                    prism('Buttress sloped weather cap',[(-.30,10.2),(.3,10.2),(0,10.75)],-.35,.7,MAT['stone_dark'])
            for x in [-2.2,2.2]:lamp('E2 manor porch wall lamp',(x,-6.4,3.4))
            box('Manor enterable hall floor',(0,0,.12),(13.5,11.5,.24),MAT['stone_dark'])
            for x in [-5,5]:box('Interior oak gallery support',(x,-1.5,2.4),(.35,.35,4.8),MAT['wood_dark'],.035)
            oriel('Manor west suspended canted oriel',(-4.75,-6.13,5.05),2.55,1.25,3.55)
            oriel('Manor east tall suspended canted oriel',(4.60,-6.13,5.85),2.65,1.40,3.9)
        # A forward, offset gabled volume changes the silhouette and creates real facade depth.
        with frame('E2_MANOR_OFFSET_FRONT_GABLE',(-1.1,-7.1,0)):
            tiers=[(0,5.0,{'u':0,'w':2.6,'h':4.15,'sill':.2,'door':True,'open':True}),(5.0,9.8,{'u':0,'w':2.65,'h':3.65,'sill':5.55}),(9.8,14.2,{'u':0,'w':1.9,'h':3.2,'sill':10.3})]
            for lo,hi,opening in tiers:
                with frame('Offset gable main front',(0,-1.35,0)):wall_band('Projected gable sculpted facade',5.0,lo,hi,[opening],MAT['stone'])
                for side in [-1,1]:
                    with frame('Offset gable returned cheek',(side*2.5,0,0),-side*math.pi/2):wall_band('Projected gable returned window',2.7,lo,hi,[{'u':0,'w':.90,'h':hi-lo-1.2,'sill':lo+.6}],MAT['stone'])
                cornice('Projected gable deep horizontal ledge',5.0,2.7,hi)
            roof('Forward gable steep carved roof',5.0,2.7,14.4,4.0,'curved')
            for x in [-2.35,2.35]:
                for z,w,d,h in [(2.0,.46,.65,4.0),(6.5,.34,.50,4.6),(11,.24,.36,3.8)]:box('Front gable stepped buttress',(x,-1.48,z),(w,d,h),MAT['trim'],.025)
        with frame('E2_MANOR_NORTHEAST_TOWER',(8.8,3,0)):
            radius=2.6;side_width=2*radius*math.tan(math.pi/8)
            for i in range(8):
                a=i*math.tau/8;cx=radius*math.sin(a);cy=-radius*math.cos(a)
                with frame('Tower octagonal face',(cx,cy,0),a):
                    for tier,(lo,hi)in enumerate([(0,6.3),(6.3,12.4),(12.4,18.2),(18.2,21.0)]):
                        opens=[{'u':0,'w':.95,'h':min(3.45,hi-lo-.65),'sill':lo+.45}]if tier<3 else[{'u':0,'w':.75,'h':1.7,'sill':lo+.45}]
                        wall_band('Tower thick pointed window bay',side_width,lo,hi,opens,MAT['stone'])
                    for z in [6.3,12.4,18.2,21.0]:box('Tower octagonal moulding',(0,-.07,z),(side_width+.10,.50,.23),MAT['trim'],.025)
            spire('Manor northeast crown',2.95,21.15,5.85)
        with frame('E2_MANOR_OPEN_PORCH',(-1.1,-10.4,0)):
            wall_band('Porch true pointed portal',4.6,0,5.8,[{'u':0,'w':3.3,'h':4.6,'sill':.18}],MAT['stone'])
            for x in [-2.2,2.2]:box('Porch deep side reveal',(x,1.1,2.6),(.35,2.2,5.2),MAT['trim'],.035)
            roof('Porch layered slate canopy',4.9,3.3,5.4,2.7,'curved')
            for index in range(3):box('Porch deep worn stair tread',(0,-1.35+index*.42,.08+index*.10),(5.2-index*.16,2.2-index*.55,.16+index*.20),MAT['stone_dark'],.035)
            box('Porch landing',(0,.9,.30),(4.65,2.30,.20),MAT['stone_dark'],.035)
            circle('Porch rose tracery',(0,-.23,5.2),.37,MAT['bronze'],.035)

def main():
    gate()
    house('E2_ticket_house_west',(-10,2,0),5.5,6,4.35,2.65,ticket=True,style=1,stories=1)
    house('E2_ticket_house_east',(10,2,0),5.5,6,4.35,2.65,ticket=True,style=0,stories=1)
    shops=[('E2_shop_APOTHECARY',-1,11.5,6.5,5.8,6.6,3.0,2,1),('E2_shop_CLOCKWORK',-1,19,7.2,6.4,8.6,2.8,3,0),('E2_shop_LANTERNS',-1,27,6.4,5.5,6.5,3.3,2,2),('E2_shop_CURIOS',1,12,7.3,6.0,7.0,3.1,2,2),('E2_shop_BOOKS',1,20,7.0,6.8,9.0,3.0,3,1),('E2_shop_TAILOR',1,28,5.8,5.4,6.4,3.5,2,0)]
    footprints=[]
    for name,side,y,w,d,h,r,stories,style in shops:
        x=side*(8.4+d/2)
        house(name,(x,y,0),w,d,h,r,-side*math.pi/2,stories,style)
        footprints.append({'id':name,'minX':min(side*8.4,side*(8.4+d)),'maxX':max(side*8.4,side*(8.4+d)),'minY':y-w/2,'maxY':y+w/2,'facadeX':side*8.4})
    manor();bpy.context.view_layer.update()
    bounds=[];violations=[]
    for obj in COL.all_objects:
        if obj.type!='MESH':continue
        coords=[obj.matrix_world@Vector(v)for v in obj.bound_box]
        lo=[min(p[i]for p in coords)for i in range(3)];hi=[max(p[i]for p in coords)for i in range(3)]
        if not all(math.isfinite(v)for v in lo+hi):raise RuntimeError('Non-finite mesh '+obj.name)
        bounds.append((lo,hi))
        if lo[0]<5.4-1e-5 and hi[0]>-5.4+1e-5 and lo[1]<.8 and hi[1]>-.8 and lo[2]<3 and hi[2]>0:violations.append(obj.name)
    if violations:raise RuntimeError('Gate human clearance occupied '+json.dumps(violations))
    scene=bpy.context.scene;scene['e2_architecture_original']=True;scene['e2_no_live_integration']=True
    # Load and pack lazy image datablocks as well; a headless build never renders them first.
    for image in bpy.data.images:
        if image.source=='FILE':image.pack()
    C.finish_pack(COL,OUT,{'originalConstruction':True,'reusedOldAssets':False,'revision':'actual-render-pass-4-connected-ornament','limitedGeometryAdditions':['Twelve joined front/rear acanthus curls and pierced central castle rose','Two sewn curved wine banners outside pillar lamps and walking clearance','Connected carved bargeboard lace and quatrefoil flowers on both ticket gables'],'serviceWindowNative':{'frontWallY':-1.0,'outerTrimFrontY':-1.16,'jambClearWidth':2.20,'openFaceZ':[.93,2.20],'counterOuterFrontY':-1.815,'counterInnerRearY':-.985,'counterTopZ':.92,'interiorDeskY':[.50,1.40],'darkBackWallFrontY':1.41,'npcCentreX':[-10,10],'npcFootYRange':[-.30,.15],'recommendedNpcFootY':-.20,'interiorStandingSurfaceZ':.24,'npcFacing':'native -Y','closeReviewCameraNative':[-9.7,-6.7,1.72]},'retainedPreviousSources':['packs/history/architecture-r2.blend','packs/history/architecture-r3-pre-ornament.blend'],'manorAssemblyRoot':'E2_MANOR_ASYMMETRIC','manorRootPivotNative':[2,95,0],'actualRenderCorrections':['Removed brace generation above eave instead of deleting legitimate rafters','Open ticket hatch with side and upper glass, dark interior, ledger, tickets and practical pendant','Set-back partial room lighting replaces full emissive window masks','Offset forward manor gable with two canted oriels, deep porch and three worn treads','Varied connected acanthus ironwork and carved laurel crest','Continuously curved gargoyle wings with solid rounded rims'],'rendered':False,'modelFeatures':['Layered carved limestone gate piers and original stone gargoyles','Open wrought-iron arch with tapered scrolls and open castle heraldry','Two deep-reveal ticket houses with thick overlapping slate and scalloped wine canvas','Six different-height street houses with returned facades, balconies, half timber and real pointed reveals','Asymmetric 24m-wide manor with open porch, hall floor, lower library and northeast curved-spire tower'],'featureCounts':COUNTS,'streetFootprints':footprints,'walkClearance':{'gateWidth':10.8,'streetClearX':[-6,6],'gateBlockingObjects':violations},'boundsNative':{'min':[min(b[0][i]for b in bounds)for i in range(3)],'max':[max(b[1][i]for b in bounds)for i in range(3)]},'materialsPendingRootPhotoRefresh':any(json.loads(m.get('missing_texture_files','[]'))for m in set(MAT.values()))})

if __name__=='__main__':main()
