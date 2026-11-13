"""Original first complete-pass zone sets. Uses installed Blender, no downloads.

Run Blender --background --factory-startup --python this_file -- [zone-id ...].
All authored meshes use the shared pure layout JSON, real UVs and embedded PBR.
Separate editable construction / exported by-material spatial clusters / preview rig.
"""
import bpy, bmesh, json, math, random, struct, zlib, sys, hashlib, time
from pathlib import Path
from mathutils import Vector, Matrix

BASE = Path(__file__).resolve().parents[1]
OUT = BASE / 'assets/production/seven-zones-v2'
RUNTIME = BASE / 'assets/park/zones'
OUT.mkdir(parents=True, exist_ok=True); RUNTIME.mkdir(parents=True, exist_ok=True)
LAYOUT_SOURCE = OUT / 'layout.json'
LAYOUT = json.loads(LAYOUT_SOURCE.read_text(encoding='utf-8'))
ZONES = {**LAYOUT['zones'], **LAYOUT['pools']}
OLD_TEX = BASE / 'assets/production/architecture-v1/textures'
TAU = math.tau
PALETTES = {
 'sky': [(107,121,143),(171,180,186),(27,41,68),(75,66,59),(95,106,112),(42,55,71),(122,153,183)],
 'ocean': [(51,83,84),(116,143,128),(24,57,62),(65,67,51),(123,102,60),(36,67,65),(82,163,140)],
 'underground': [(49,43,42),(108,88,76),(25,25,30),(69,42,32),(126,72,44),(39,33,30),(199,84,38)],
 'forest': [(59,78,64),(116,120,92),(28,49,40),(73,56,42),(81,90,64),(37,52,37),(118,166,132)],
 'academy': [(102,95,86),(155,145,124),(32,42,67),(71,50,43),(134,103,58),(48,55,48),(201,151,72)],
 'ancient': [(69,84,86),(128,135,124),(29,41,45),(91,56,47),(133,97,59),(43,56,50),(180,91,57)],
 'anime': [(77,84,96),(142,143,146),(32,42,58),(64,56,52),(107,98,98),(44,49,55),(187,65,86)],
 'trial': [(66,61,88),(153,137,162),(32,27,49),(76,53,67),(117,95,125),(42,34,52),(146,102,185)],
 'expedition': [(100,83,67),(160,141,110),(55,55,62),(71,52,35),(128,103,56),(73,65,45),(177,134,58)],
}
ENGLISH = {'sky':'FALLEN MOON','ocean':'DROWNED CROWN','underground':'EMBER DEPTHS','forest':'SHADOWROOT','academy':'BLACK MOON ACADEMY','ancient':'LAST LANTERN','anime':'VEIL CITY','trial':'MIRROR HALLS','expedition':'ASHEN FRONTIER'}
OBJECTS=[]; LIGHT_MARKERS=[]; ZONE=None; ASSET=None; SOURCE=None; PREVIEW=None; MAT={}; ORIGIN=(0,0,0)

def xyz(p):
    return (p[0], -p[2], p[1])

def wp(x,y,z):
    return (ORIGIN[0]+x, ORIGIN[1]+y, ORIGIN[2]+z)

def uv_mesh(data, scale=3.5):
    data.update()
    uv = data.uv_layers.new(name='UV_Authored_Metres')
    for poly in data.polygons:
        n = poly.normal; axes=(0,1) if abs(n.z)>=max(abs(n.x),abs(n.y)) else ((1,2) if abs(n.x)>abs(n.y) else (0,2))
        for li in poly.loop_indices:
            v=data.vertices[data.loops[li].vertex_index].co
            uv.data[li].uv=(v[axes[0]]/scale,v[axes[1]]/scale)

def mesh(name, vertices, faces, material, bevel=0, smooth=False, keep=False):
    data=bpy.data.meshes.new(name); data.from_pydata([xyz(v) for v in vertices], [], faces); data.update()
    bm=bmesh.new(); bm.from_mesh(data); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(data); bm.free(); uv_mesh(data)
    obj=bpy.data.objects.new(name,data); SOURCE.objects.link(obj); data.materials.append(material)
    if smooth:
        for face in data.polygons:face.use_smooth=True
    if bevel:
        mod=obj.modifiers.new('Crafted edge radius','BEVEL'); mod.width=bevel; mod.segments=2
    obj['zone_id']=ZONE['id']; obj['keep_dynamic']=keep
    OBJECTS.append(obj);return obj

def block(name,p,size,material,bevel=.04):
    x,y,z=p; w,h,d=[q/2 for q in size]
    verts=[(x+a*w,y+b*h,z+c*d) for a,b,c in [(-1,-1,-1),(1,-1,-1),(1,-1,1),(-1,-1,1),(-1,1,-1),(1,1,-1),(1,1,1),(-1,1,1)]]
    return mesh(name,verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],material,bevel)

def tube(name,points,radius,material,sides=7,keep=False):
    points=[Vector(xyz(v)) for v in points];verts=[];faces=[]
    for i,p in enumerate(points):
        axis=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized();a=axis.cross(Vector((0,0,1)))
        if a.length<.01:a=axis.cross(Vector((0,1,0)))
        a.normalize();b=axis.cross(a).normalized()
        for j in range(sides):
            v=p+radius*(a*math.cos(j/sides*TAU)+b*math.sin(j/sides*TAU)); verts.append((v.x,v.z,-v.y))
    for row in range(len(points)-1):
        for j in range(sides):
            a=row*sides+j;b=row*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
    faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(points)-1)*sides+j for j in range(sides))])
    return mesh(name,verts,faces,material,smooth=True,keep=keep)

def lathe(name,p,profile,material,sides=20,keep=False):
    verts=[];faces=[]
    for radius,h in profile:
        for j in range(sides):
            a=j/sides*TAU;verts.append((p[0]+radius*math.cos(a),p[1]+h,p[2]+radius*math.sin(a)))
    for row in range(len(profile)-1):
        for j in range(sides):
            a=row*sides+j;b=row*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
    faces.extend([tuple(range(sides-1,-1,-1)),tuple((len(profile)-1)*sides+j for j in range(sides))])
    return mesh(name,verts,faces,material,smooth=True,keep=keep)

def ellipsoid(name,p,scale,material,sides=12,rings=7,keep=False):
    verts=[];faces=[]
    for i in range(rings+1):
        a=.001+(math.pi-.002)*i/rings
        for j in range(sides):
            b=j/sides*TAU;verts.append((p[0]+scale[0]*math.sin(a)*math.cos(b),p[1]+scale[1]*math.cos(a),p[2]+scale[2]*math.sin(a)*math.sin(b)))
    for i in range(rings):
        for j in range(sides):
            a=i*sides+j;b=i*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
    return mesh(name,verts,faces,material,smooth=True,keep=keep)

def arch(name,x,y,z,width,height,material,depth=.55,steps=18):
    # Actual thick pointed voussoir ring. The interior remains an open aperture.
    count=steps;verts=[];faces=[]
    def curve(t,w,h):
        return (-w/2*math.cos(math.pi*t),h*.55+h*.45*math.sin(math.pi*t)**.82)
    for i in range(count+1):
        t=i/count;ix,iy=curve(t,width,height);ox,oy=curve(t,width+1.0,height+.7)
        for zz in [-depth/2,depth/2]:verts.extend([(x+ix,y+iy,z+zz),(x+ox,y+oy,z+zz)])
    for i in range(count):
        a=i*4;b=(i+1)*4
        faces.extend([(a,b,b+1,a+1),(a+2,a+3,b+3,b+2),(a,a+2,b+2,b),(a+1,b+1,b+3,a+3)])
    mesh(name+' curved stone crown',verts,faces,material,.025)
    for side in [-1,1]:
        block(name+' carved jamb',(x+side*(width/2+.25),y+height*.275,z),(.5,height*.55,depth),material,.06)
        for h in [.15,height*.53]:block(name+' jamb capital',(x+side*(width/2+.25),y+h,z),(.8,.26,depth+.25),material)

def window(name,x,y,z,w=2.1,h=3):
    arch(name,x,y,z,w,h,MAT['trim'],.34)
    block(name+' recessed warm pane',(x,y+h*.48,z-.18),(w,.9*h,.055),MAT['glow'],0)
    for dx in [-w*.25,0,w*.25]:tube(name+' mullion',[(x+dx,y+.12,z+.02),(x+dx,y+h*.85,z+.02)],.045,MAT['metal'],5)
    tube(name+' transom',[(x-w/2,y+h*.46,z+.02),(x+w/2,y+h*.46,z+.02)],.05,MAT['metal'],5)

def roof(name,x,y,z,w,d,h,style,open_canopy=False):
    # Layered roof contours vary by district, retaining fascia depth and ridge caps.
    if style=='sunken-kingdom':
        lathe(name+' stepped circular dome',(x,y,z),[(min(w,d)*.55,0),(min(w,d)*.55,.45),(min(w,d)*.48,1),(min(w,d)*.43,h*.5),(min(w,d)*.25,h*.86),(.05,h)],MAT['roof'],32)
        block(name+' deep temple cornice',(x,y,z),(w+1.2,.6,d+1.2),MAT['trim'])
    elif style in ['old-water-town','ancient-root']:
        rows=9;verts=[];faces=[]
        for side in [-1,1]:
            start=len(verts)
            for i in range(rows):
                t=i/(rows-1);xx=side*(w/2+1.8)*t;yy=y+h*(1-t)**1.5+.9*t**5
                for zz in [-d/2-1.8,d/2+1.8]:verts.append((x+xx,yy,z+zz))
            for i in range(rows-1):a=start+i*2;faces.append((a,a+1,a+3,a+2))
        obj=mesh(name+' swept tile canopy',verts,faces,MAT['roof'])
        solid=obj.modifiers.new('Thick eave tiles','SOLIDIFY');solid.thickness=.22
        for zz in [-d/2-1.8,d/2+1.8]:
            tube(name+' curved eave',[(x+(w/2+1.8)*(i/8*2-1),y+h*(1-abs(i/8*2-1))**1.5+.9*abs(i/8*2-1)**5,z+zz) for i in range(9)],.14,MAT['trim'],7)
    elif style in ['liminal-city','mirror-sanctum']:
        block(name+' flat parapet roof',(x,y+.25,z),(w+1.2,.5,d+1.2),MAT['roof'])
        for side in [-1,1]:
            block(name+' roof rim',(x+side*w/2,y+1,z),(.4,1.3,d+1.2),MAT['trim'])
            block(name+' roof rim',(x,y+1,z+side*d/2),(w+1.2,1.3,.4),MAT['trim'])
        for dx in [-w*.28,w*.28]:block(name+' rooftop service hood',(x+dx,y+1.2,z),(2,1.7,3.5),MAT['metal'])
    else:
        verts=[(x-w/2-1,y,z-d/2-1),(x+w/2+1,y,z-d/2-1),(x+w/2+1,y,z+d/2+1),(x-w/2-1,y,z+d/2+1),(x,y+h,z-d/2-1),(x,y+h,z+d/2+1)]
        faces=[(0,4,5,3),(4,1,2,5),(0,1,4),(3,5,2),(0,3,2,1)]
        obj=mesh(name+' double pitched roof',verts,faces[:2] if open_canopy else faces,MAT['roof'],.02 if open_canopy else .06)
        if open_canopy:
            plate=obj.modifiers.new('Actual .04m canopy roof plates','SOLIDIFY');plate.thickness=.04
        tube(name+' copper ridge',[(x,y+h+.1,z-d/2-1.2),(x,y+h+.1,z+d/2+1.2)],.16,MAT['metal'],8)
    for side in [-1,1]:block(name+' deep cornice',(x+side*w/2,y-.16,z),(.62,.5,d+.7),MAT['trim'])

def hall(h):
    p=h['position'];x,y,z=p['x'],p['y'],p['z'];w,d,H=h['width'],h['depth'],h['height'];t=h['wall'];gap=h['doorWidth'];style=ZONE['style'];name=h['id']
    block(name+' flush floor',(x,y-.15,z),(w,.3,d),MAT['trim'])
    for side in [-1,1]:
        block(name+' side wall',(x+side*(w-t)/2,y+H/2,z),(t,H,d),MAT['stone'])
        block(name+' side base',(x+side*w/2,y+.35,z),(t+.35,.7,d+.1),MAT['trim'])
    block(name+' rear wall',(x,y+H/2,z-(d-t)/2),(w,H,t),MAT['stone'])
    # Front is built around the door and multiple actual window openings.
    available=(w-gap)/2
    for side in [-1,1]:
        cx=x+side*(gap/2+available/2)
        count=max(1,int(available/4));cell=available/count
        for j in range(count):
            wx=x+side*(gap/2+cell*(j+.5));ww=min(2.1,cell-1.0);wh=min(3.4,H-3);rows=max(1,int((H-1)/5));cursor=0
            for edge in [-1,1]:block(name+' thick window pier',(wx+edge*(ww/2+(cell-ww)/4),y+H/2,z+(d-t)/2),((cell-ww)/2,H,t),MAT['stone'])
            for row in range(rows):
                sill=1.5+row*5
                if sill>cursor:block(name+' horizontal window course',(wx,y+(cursor+sill)/2,z+(d-t)/2),(ww,sill-cursor,t),MAT['stone'])
                window(name+' real lancet aperture',wx,y+sill,z+d/2+.07,ww,wh);cursor=sill+wh
            if H>cursor:block(name+' upper wall cornice',(wx,y+(cursor+H)/2,z+(d-t)/2),(ww,H-cursor,t),MAT['stone'])
    block(name+' high door lintel',(x,y+h['doorHeight']+(H-h['doorHeight'])/2,z+(d-t)/2),(gap,H-h['doorHeight'],t),MAT['stone'])
    arch(name+' open portal',x,y,z+d/2+.12,gap,h['doorHeight'],MAT['trim'],.9)
    for side in [-1,1]:
        for dz in [-d*.32,d*.28]:
            block(name+' buttress plinth',(x+side*(w/2+.42),y+.45,z+dz),(1.35,.9,2),MAT['trim'])
            block(name+' stepped buttress',(x+side*(w/2+.3),y+H*.42,z+dz),(.95,H*.8,1.5),MAT['stone'])
    roof(name,x,y+H,z,w,d,5 if h['kind']!='landmark' else 8,style)
    # Interior contents stay against walls, with a generous clear aisle.
    for side in [-1,1]:
        block(name+' interior shelf',(x+side*(w/2-1.25),y+1.3,z-1),(1.2,2.6,d*.55),MAT['wood'])
        for i in range(5):
            xx=x+side*(w/2-1.2);zz=z-d*.23+i*d*.1
            block(name+' archive volume',(xx,y+2.85,zz),(.6,.65,.22),MAT['accent'])
        tube(name+' interior pendant chain',[(x+side*w*.25,y+H-.5,z),(x+side*w*.25,y+H-2,z)],.035,MAT['metal'],5)
        lathe(name+' interior lantern',(x+side*w*.25,y+H-2.5,z),[(.2,0),(.42,.2),(.32,.7),(.08,.9)],MAT['glow'],10)
    LIGHT_MARKERS.append({'id':name+'-interior','position':{'x':x,'y':y+H-2,'z':z},'color':'#e9b879','intensity':130})
    if h['kind']=='landmark' and style not in ['liminal-city','old-water-town','mirror-sanctum','sunken-kingdom']:
        for side in [-1,1]:
            tx=x+side*(w/2-2.8);tz=z-d*.23
            lathe(name+' articulated tower',(tx,y+H-.4,tz),[(2.7,0),(2.7,2),(2.2,2.5),(2.2,5),(2.7,5.3),(2.7,5.8),(2.3,6),(2.5,6.6),(.25,10.8),(0,11.3)],MAT['stone'],16)
            lathe(name+' curved tower crown',(tx,y+H+5.8,tz),[(2.9,0),(2.9,.3),(2.5,.6),(2.3,1),(1.5,3),(.9,4.3),(.3,5.3),(.05,5.6)],MAT['roof'],20)
    if style=='ancient-root':
        for side in [-1,1]:tube(name+' living root beam',[(x+side*(w/2+3),y,z+d/2+2),(x+side*(w/2+1),y+4,z+d/2+1),(x+side*w*.3,y+H+2,z+d/2),(x,y+H+3,z)],.65,MAT['wood'],9)
    elif style=='old-water-town':
        for i in range(7):
            dx=(i-3)*(w/8);lathe(name+' paper lantern',(x+dx,y+H-.8,z+d/2+1.1),[(.25,0),(.46,.15),(.52,.5),(.46,.85),(.25,1)],MAT['glow'],12)
        roof(name+' second eave',x,y+H*.65,z,w+.8,d+.4,2,style)
    elif style=='basalt-cavern':
        for side in [-1,1]:tube(name+' heavy copper conduit',[(x+side*(w/2+1),y+.2,z+d/2),(x+side*(w/2+1),y+H+1,z+d/2),(x+side*w*.3,y+H+2,z+d/2)],.25,MAT['metal'],9)
    elif style=='liminal-city':
        for side in [-1,1]:block(name+' layered balcony',(x+side*w*.3,y+H*.62,z+d/2+1.1),(w*.22,.4,2.1),MAT['trim'])
    text(name+' emblem',ENGLISH[ZONE['id']] if h['kind']=='landmark' else h['name'].replace('-',' ').upper(),(x,y+5.9,z+d/2+.64),.65 if h['kind']=='landmark' else .4,MAT['metal'])

def text(name,string,p,size,material):
    curve=bpy.data.curves.new(name,'FONT');curve.body=string;curve.align_x='CENTER';curve.size=size;curve.extrude=.025;curve.bevel_depth=.008
    obj=bpy.data.objects.new(name,curve);SOURCE.objects.link(obj);obj.location=xyz(p);obj.rotation_euler=(math.pi/2,0,0);curve.materials.append(material)
    OBJECTS.append(obj);return obj

def route(path):
    pts=path['points'];width=path['width']
    for i in range(1,len(pts)):
        a,b=pts[i-1],pts[i];dx,dz=b['x']-a['x'],b['z']-a['z'];L=math.hypot(dx,dz)
        if L<.01:continue
        nx,nz=-dz/L*width/2,dx/L*width/2;y=ZONE['floor']+.018
        verts=[(a['x']+nx,y,a['z']+nz),(a['x']-nx,y,a['z']-nz),(b['x']-nx,y,b['z']-nz),(b['x']+nx,y,b['z']+nz)]
        mesh(path['id']+' continuous paving',verts,[(0,1,2,3)],MAT['paving'])
        for side in [-1,1]:tube(path['id']+' stone edging',[(a['x']+side*nx,y+.07,a['z']+side*nz),(b['x']+side*nx,y+.07,b['z']+side*nz)],.12,MAT['trim'],5)
        if path.get('lamps',True) and i==1 and not path['id'].endswith('approach'):
            for side in [-1,1]:lamp((a['x']+side*(nx*1.25),y,a['z']+side*(nz*1.25)))

def lamp(p):
    x,y,z=p
    lathe('Public lantern crafted post',p,[(.38,0),(.38,.2),(.2,.5),(.12,3.3),(.32,3.45),(.3,3.55)],MAT['metal'],10)
    lathe('Public lantern amber glass',(x,y+3.55,z),[(.23,0),(.36,.15),(.33,.75),(.23,.9)],MAT['glow'],10)
    lathe('Public lantern curved hood',(x,y+4.4,z),[(.43,0),(.43,.12),(.27,.36),(.04,.62)],MAT['metal'],12)
    for dx in [-.25,.25]:tube('Public lantern cage',[(x+dx,y+3.6,z),(x+dx,y+4.45,z)],.035,MAT['metal'],5)
    LIGHT_MARKERS.append({'id':f'lamp-{len(LIGHT_MARKERS)}','position':{'x':x,'y':y+3.8,'z':z},'color':'#d4a86e','intensity':90})

def gate():
    p=ZONE['gate']['position'];x,y,z=p['x'],p['y'],p['z']
    for side in [-1,1]:
        lathe('Arrival articulated pillar',(x+side*5.5,y,z),[(.95,0),(.95,.4),(.7,.7),(.62,6.8),(.95,7),(.95,7.4),(.72,7.7)],MAT['stone'],12)
        lathe('Arrival cap',(x+side*5.5,y+7.7,z),[(1,0),(1,.2),(.8,.4),(.1,2.5)],MAT['roof'],12)
    arch('Arrival open vaulted portal',x,y,z,9,10,MAT['trim'],.9)
    text('Authored district identity',ENGLISH[ZONE['id']],(x,y+8.4,z+.62),.72,MAT['metal'])
    # Seven-shard common crest, no large solid billboard across the road.
    for i in range(7):
        a=(i-3)*.2;ellipsoid('Seven-domain shared crest',(x+math.sin(a)*2,y+11.0+math.cos(a)*.7,z),(.16,.45,.16),MAT['accent'],8,4)

def terrain():
    x,y,z=ORIGIN;w=ZONE['size'][0];d=ZONE['size'][1]
    if ZONE.get('radius'):
        r=ZONE['radius'];profile=[(0,-.25),(r-.2,-.25),(r,0)]
        if ZONE['id']=='sky':profile=[tuple(p) for p in LAYOUT['skyUndersideProfile']]+[(r,0)]
        lathe('Continuous walkable island' if ZONE['id']=='sky' else 'Circular city foundation',(x,y,z),profile,MAT['ground'],64)
        # Separate top disc guarantees a genuine walkable visible floor at declared Y.
        verts=[(x,y,z)]+[(x+r*math.cos(i/96*TAU),y,z+r*math.sin(i/96*TAU)) for i in range(96)]
        mesh('Continuous visible floor at shared height',verts,[(0,i+1,(i+1)%96+1) for i in range(96)],MAT['ground'])
    else:block('Continuous visible district foundation',(x,y-.6,z),(w,1.2,d),MAT['ground'],.15)
    for p in ZONE['paths']:route(p)
    if ZONE['id']=='underground':
        for side in [-1,1]:
            for i in range(10):
                zz=z-d/2+12+i*24;ellipsoid('Basalt cavern fluted boundary',(x+side*(w/2-3),y+12,zz),(8,18,16),MAT['stone'],9,6)
        # A high vaulted cavern roof, with three unblocked main approaches below it.
        for vault in LAYOUT['vaults']['underground']:
            tube(vault['id'],[(p['x'],p['y'],p['z']) for p in vault['points']],vault['radius'],MAT['stone'],vault['sides'])
        for xx in [-92,91]:
            mesh('Recessed ember fault',[(x+xx-2,y+.01,z-105),(x+xx+2,y+.01,z-105),(x+xx+5,y+.01,z+105),(x+xx-1,y+.01,z+105)],[(0,1,2,3)],MAT['glow'])
    elif ZONE['id']=='ocean':
        # Transparent shell is authored, not a fullscreen transmission material.
        dome_verts=[];faces=[];r=72
        for i in range(17):
            a=i/16*math.pi/2
            for j in range(96):
                b=j/96*TAU;dome_verts.append((x+r*math.cos(a)*math.cos(b),y+30*math.sin(a),z+r*math.cos(a)*math.sin(b)))
        for i in range(16):
            for j in range(96):
                # True west door opening at the shared airlock, low enough for the corridor.
                a=i*96+j;b=i*96+(j+1)%96;center=(dome_verts[a][2]+dome_verts[b][2])/2
                if i<4 and abs(center-z)<5.5 and dome_verts[a][0]<x-65:continue
                faces.append((a,b,b+96,a+96))
        shell=mesh('Ocean city authored preview shell retained legacy at runtime',dome_verts,faces,MAT['glass'],smooth=True);shell['runtime_overlay_exclude']=True
        for i in range(12):
            a=i/12*TAU;rib=tube('Preview dome meridian',[(x+72*math.cos(t/12*math.pi/2)*math.cos(a),y+30*math.sin(t/12*math.pi/2),z+72*math.cos(t/12*math.pi/2)*math.sin(a)) for t in range(13)],.16,MAT['metal'],6);rib['runtime_overlay_exclude']=True
        for i in range(24):
            a=i*2.39996;rr=90+(i%5)*22;coral((x+math.cos(a)*rr,-58,z+math.sin(a)*rr*.8),1.5+(i%3)*.4)
        fish_group((x+12,y+20,z+8))

def tree(p,s=1,forest=False):
    x,y,z=p;h=(11 if forest else 8)*s
    tube('Ancient swept trunk',[(x,y,z),(x+.4*s,y+h*.35,z-.3*s),(x-.6*s,y+h*.7,z+.3*s),(x+.5*s,y+h,z)],.55*s,MAT['wood'],9)
    for i in range(5):
        a=i/5*TAU;root=(x+math.cos(a)*2.7*s,y+.05,z+math.sin(a)*2.7*s)
        tube('Exposed anchoring root',[root,(x+math.cos(a)*.7*s,y+.5,z+math.sin(a)*.7*s),(x,y+1.8*s,z)],.22*s,MAT['wood'],6)
        end=(x+math.cos(a)*4*s,y+h*.8+(i%2)*s,z+math.sin(a)*4*s)
        tube('Crooked crown branch',[(x,y+h*.48,z),(x+math.cos(a)*1.8*s,y+h*.7,z+math.sin(a)*1.8*s),end],.2*s,MAT['wood'],6)
        ellipsoid('Layered foliage crown',end,(2.9*s,1.6*s,2.5*s),MAT['leaves'],10,5)
    if forest:
        for side in [-1,1]:ellipsoid('Faint living forest eyes',(x+side*.18*s,y+2.4*s,z+.54*s),(.08*s,.12*s,.04*s),MAT['glow'],7,4)

def crystal(p,s=1):
    x,y,z=p
    for i in range(3):
        a=i*2.4;xx=x+math.cos(a)*.7*s;zz=z+math.sin(a)*.7*s
        lathe('Fractured crystal pillar',(xx,y,zz),[(.75*s,0),(.7*s,2*s),(0,(3.3+i*.5)*s)],MAT['accent'],5)
    ellipsoid('Embedded mineral rock',(x,y+.25,z),(1.6*s,.6*s,1.3*s),MAT['stone'],9,5)

def coral(p,s=1):
    x,y,z=p
    for i in range(4):
        a=i*2.399
        for j in [-1,1]:tube('Branching fan coral',[(x,y,z),(x+math.cos(a)*s,y+1.1*s,z+math.sin(a)*s),(x+math.cos(a+j*.5)*1.7*s,y+(1.8+i*.2)*s,z+math.sin(a+j*.5)*1.7*s)],.10*s,MAT['accent'],5)
    lathe('Giant clam ruin shell',(x,y,z),[(1.5*s,0),(1.2*s,.4*s),(.4*s,.7*s)],MAT['trim'],14)

def fish_group(p):
    x,y,z=p
    for i in range(12):
        px=x+i%4*2.1;py=y+(i//4)*1.4;pz=z+math.sin(i)*4
        obj=ellipsoid(f'animated-fish-{i}',(px,py,pz),(.85,.3,.24),MAT['accent'],10,5,True);obj['float_amplitude']=.4;obj['float_seed']=i
        mesh('Fish forked tail',[(px+.6,py,pz),(px+1.3,py+.5,pz),(px+1.15,py,pz),(px+1.3,py-.5,pz)],[(0,1,2),(0,2,3)],MAT['accent'])

def district_landmark():
    for feature in ZONE.get('landmarkFeatures',[]):
        p=feature['position'];x,y,z=p['x'],p['y'],p['z'];kind=feature['kind'];H=feature['height'];r=feature.get('radius',1)
        if kind in ['sky-spire','academy-spire']:
            body=H*.73
            profile=[(r,0),(r,.5),(r*.9,.8),(r*.9,body*.33),(r*.98,body*.34),(r*.98,body*.36),(r*.84,body*.37),(r*.84,body*.68),(r*.96,body*.69),(r*.96,body*.72),(r*.81,body*.73),(r*.81,body),(r*1.08,body+.3),(r*1.08,body+.7)]
            lathe(kind+' full-height articulated octagonal tower',(x,y,z),profile,MAT['stone'],12)
            lathe(kind+' curved high spire',(x,y+body+.7,z),[(r*1.13,0),(r*1.13,.3),(r,.7),(r*.9,1.1),(r*.63,H*.12),(r*.28,H*.2),(.08,H-body-1)],MAT['roof'],24)
            for height in [5,12,19]:
                if height<body-2:window(kind+' tower lancet',x,y+height,z+r*.94,1.15,2.8)
            for i in range(8):
                a=i/8*TAU;lathe(kind+' carved crown pinnacle',(x+math.cos(a)*r,y+body-.8,z+math.sin(a)*r),[(.22,0),(.22,1.1),(.02,2.1)],MAT['trim'],7)
            tube(kind+' fine finial',[(x,y+H-.5,z),(x,y+H+.5,z)],.075,MAT['metal'],7)
        elif kind=='flying-buttress':
            side=-1 if x<ORIGIN[0] else 1
            block('Sky buttress tapered foot',(x,y+H/2,z),(1.25,H,2),MAT['trim'])
            tube('Sky curved flying buttress',[(x,y+H,z),(x-side*1.2,y+H+5,z),(x-side*4,y+H+8,z),(x-side*5,y+H+8.5,z)],.48,MAT['trim'],10)
        elif kind=='floating-stone':
            lathe('Sky inverted hovering rock',(x,y-5,z),[(0,0),(2.2,1.3),(4.8,5.8),(6,8),(4.8,9.5)],MAT['stone'],9)
            crystal((x,y+4.5,z),1.1)
            for i in range(3):
                a=i*2.4;ellipsoid('Satellite floating stone shard',(x+math.cos(a)*5.7,y-2-i*1.8,z+math.sin(a)*4),(1.2,1.8,1.3),MAT['stone'],7,4)
        elif kind=='broken-bridge':
            block('Sky broken bridge thick deck',(x,y+.25,z),(feature['width'],.5,feature['depth']),MAT['trim'])
            for side in [-1,1]:
                tube('Broken bridge carved underside',[(x-3,y,z+side*2.1),(x,y-1.8,z+side*2.1),(x+3,y,z+side*2.1)],.35,MAT['stone'],8)
                for dx in [-2.6,-.8,1.1,2.7]:lathe('Broken bridge balustrade',(x+dx,y+.5,z+side*2.3),[(.2,0),(.13,.5),(.22,1.1)],MAT['trim'],8)
                tube('Broken bridge old bronze rail',[(x-3,y+1.65,z+side*2.3),(x+2.4,y+1.65,z+side*2.3)],.09,MAT['metal'],6)
        elif kind=='living-tree':
            tube('Ancient mother-tree sculpted twisting bole',[(x,y,z),(x+1,y+8,z-.5),(x-1.8,y+17,z+1),(x+1,y+26,z)],3.3,MAT['wood'],14)
            for i in range(11):
                a=i/11*TAU;tx=x+math.cos(a)*16;tz=z+math.sin(a)*13;hy=y+25+math.sin(i*1.9)*3
                tube('Mother-tree reaching crown branch',[(x,y+13,z),(x+math.cos(a)*6,y+21,z+math.sin(a)*5),(tx,hy,tz)],.8,MAT['wood'],9)
                ellipsoid('Mother-tree immense layered canopy',(tx,hy,tz),(8,4.5,7),MAT['leaves'],14,7)
                tube('Mother-tree wrapping buttress root',[(x+math.cos(a)*8,y+.1,z+math.sin(a)*8),(x+math.cos(a)*4,y+1.3,z+math.sin(a)*4),(x,y+7,z)],.55,MAT['wood'],8)
            door=ZONE['buildings'][0];front=door['position']['z']+door['depth']/2
            for side in [-1,1]:tube('Great living root entrance portal',[(x+side*5,y,front+.5),(x+side*4.5,y+4,front+.4),(x+side*2.5,y+7.2,front+.3),(x,y+8.2,front)],.6,MAT['wood'],10)
    if ZONE['id']=='sky':
        x,y,z=ORIGIN
        ellipsoid('Sky observatory lunar sphere',(x,y+30.5,z-32),(2.8,2.8,2.8),MAT['accent'],20,12)
        for tilt in [0,math.pi/3]:tube('Sky observatory great astrolabe',[(x+6*math.cos(i/48*TAU),y+30.5+6*math.sin(i/48*TAU)*math.cos(tilt),z-32+6*math.sin(i/48*TAU)*math.sin(tilt)) for i in range(49)],.16,MAT['metal'],8)

def ecology():
    # A real authored tree kit is shared by every tree instance. Rebuilding the
    # same thousands of bmesh/UV objects is wasteful and obscures editability.
    tree_prefab=[]
    if ZONE['id'] in ['forest','academy','ancient']:
        start=len(OBJECTS);tree((0,0,0),1,ZONE['id']=='forest');tree_prefab=OBJECTS[start:];del OBJECTS[start:]
        source_kit=bpy.data.collections.new('SOURCE_TREE_PREFAB')
        for obj in tree_prefab:SOURCE.objects.unlink(obj);source_kit.objects.link(obj)
    for item in LAYOUT['ecology'][ZONE['id']]:
        p=item['position'];p=(p['x'],p['y'],p['z']);s=item['size'];id=ZONE['id']
        if tree_prefab:
            for source in tree_prefab:
                obj=source.copy();obj.data=source.data;SOURCE.objects.link(obj);obj.location=xyz(p);obj.scale=(s,s,s);obj.rotation_euler.z=math.sin(p[0]+p[2])*math.pi;OBJECTS.append(obj)
        elif id=='ocean':coral(p,s)
        elif id in ['sky','underground','trial']:crystal(p,s)
        else:
            ellipsoid('Weathered boundary outcrop',(p[0],p[1]+1.4*s,p[2]),(2.8*s,2.2*s,2.1*s),MAT['stone'],9,5)
            if id=='anime':block('Abandoned utility cabinet',(p[0]+2,p[1]+1.2,p[2]),(1.4,2.4,1.2),MAT['metal'])
    # Each task space is a real authored place, not a large text billboard.
    for i,spot in enumerate(ZONE['activitySpots']):
        p=spot['position'];x,y,z=p['x'],p['y'],p['z'];r=spot['radius']
        lathe(f'Activity {i} flush carved plaza',(x,y-.08,z),[(0,0),(r,0),(r,.08)],MAT['paving'],32)
        if i==3:
            block('Final authored treasure chest',(x,y+.42,z),(1.25,.8,.8),MAT['wood'],.1)
            for dx in [-.42,.42]:block('Treasure chest bronze band',(x+dx,y+.43,z),(.1,.86,.87),MAT['metal'])
            ellipsoid('Treasure chest seal',(x,y+.83,z),(.17,.13,.17),MAT['glow'],10,5)
        else:
            lathe('Interactive carved rune foot',(x,y,z),[(.7,0),(.7,.12),(.43,.2)],MAT['trim'],12)
            lathe('Interactive floating crystal at shared y1.5',(x,y+1.1,z),[(0,0),(.35,.4),(0,.8)],MAT['glow'],6)
            tube('Interactive bronze rune ring',[(x+.8*math.cos(j/24*TAU),y+1.5+.8*math.sin(j/24*TAU),z) for j in range(25)],.05,MAT['metal'],6)
        for j in range(5):
            a=math.pi+j/4*math.pi;xx=x+math.cos(a)*r;zz=z+math.sin(a)*r
            lathe('Task-space perimeter candle',(xx,y,zz),[(.3,0),(.25,1.3),(.1,1.6)],MAT['metal'],8)
            ellipsoid('Task-space muted flame',(xx,y+1.65,zz),(.12,.25,.12),MAT['glow'],7,4)
    id=ZONE['id'];x,y,z=ORIGIN
    if id=='forest':
        # Distinct recognizable antlered, winged woodland creature sculpted in source.
        px,pz=x+30,z-58
        ellipsoid('Antlered guardian torso',(px,y+2.2,pz),(2.7,1.25,1),MAT['accent'],16,9)
        ellipsoid('Antlered guardian neck',(px-1.8,y+3.2,pz),(.8,1.6,.7),MAT['accent'],12,7)
        ellipsoid('Antlered guardian head',(px-2.4,y+4.4,pz),(1,.65,.6),MAT['trim'],12,7)
        for side in [-1,1]:
            for dx in [-1.5,1.5]:tube('Guardian slender hoof',[(px+dx,y+.1,pz+side*.6),(px+dx-.3,y+1.2,pz+side*.7),(px+dx,y+2.3,pz+side*.7)],.19,MAT['wood'],7)
            for i in range(3):tube('Branched antlers',[(px-2,y+4.8,pz+side*.4),(px-1.5,y+6,pz+side*1.1),(px-1+i*.4,y+6.7+i*.25,pz+side*(1.2+i*.3))],.07,MAT['metal'],6)
    if id=='ancient':
        for side in [-1,1]:
            xx=x+side*91
            block('Shallow water street basin',(xx,y-.23,z),(9,.4,200),MAT['stone'])
            mesh('Canal water carried by authored basin',[(xx-4,y-.025,z-100),(xx+4,y-.025,z-100),(xx+4,y-.025,z+100),(xx-4,y-.025,z+100)],[(0,1,2,3)],MAT['water'])
            for zz in [-60,35]:
                block('Canal stone crossing',(xx,y+.02,z+zz),(13,.35,5),MAT['trim'])
                for edge in [-1,1]:tube('Bridge handrail',[(xx-6,y+1,z+zz+edge*2.6),(xx,y+1.3,z+zz+edge*2.6),(xx+6,y+1,z+zz+edge*2.6)],.1,MAT['metal'],7)
    if id=='academy':academy()
    if id=='anime':
        for i,pool in enumerate(LAYOUT['pools'].values()):
            px=x+(-24 if i==0 else 24);pz=z+66
            arch('Real map-pool portal',px,y,pz,6,7,MAT['trim'],.8)
            ellipsoid('Map-pool veil membrane',(px,y+3.3,pz),(2.5,3,.08),MAT['water'],16,8)
            text('Pool portal destination',ENGLISH[pool['id']],(px,y+6.2,pz+.6),.48,MAT['metal'])

def academy():
    field=LAYOUT['academyField'];x,z=field['x'],field['z'];y=ZONE['floor']
    block('96m flight pitch visible turf',(x,y+.01,z),(96,.08,60),MAT['leaves'])
    for side in [-1,1]:
        tube('Flight pitch low-glow touchline',[(x-48,y+.08,z+side*30),(x+48,y+.08,z+side*30)],.1,MAT['field-line'],5)
        for row in range(3):block('Stepped spectator gallery',(x,y+.4+row*.55,z+side*(34+row*1.5)),(82,.6,1.4),MAT['stone'])
    for i,goal in enumerate(field['goals']):
        gx,gy,gz=goal['x'],goal['y'],goal['z'];tube('Flight goal support',[(gx,y,gz),(gx,gy-3,gz)],.19,MAT['metal'],8)
        # Ring is in YZ so teams attack along +/-X.
        tube('Three-metre clear flying goal',[(gx,gy+3*math.cos(j/32*TAU),gz+3*math.sin(j/32*TAU)) for j in range(33)],.15,MAT['metal'],8)
        tube('Team amber luminous inner goal' if gx<x else 'Team violet luminous inner goal',[(gx+.015,gy+2.88*math.cos(j/32*TAU),gz+2.88*math.sin(j/32*TAU)) for j in range(33)],.032,MAT['team-amber'] if gx<x else MAT['team-violet'],7)
    # Authored transport stop. Existing train gameplay uses these platform points.
    sx,sz=430,-350
    block('Ghost train arrival platform',(sx,ZONE['floor']-.15,sz),(26,.3,10),MAT['trim'])
    for side in [-1,1]:
        for dx in [-9,0,9]:tube('Station canopy column',[(sx+dx,y,sz+side*3.7),(sx+dx,y+5,sz+side*3.7)],.2,MAT['metal'],8)
    roof('Station iron canopy',sx,y+5,sz,28,10,2,'scholastic-gothic')
    text('Station name','BLACK MOON STATION',(sx,y+4.5,sz+5.6),.65,MAT['metal'])
    for offset in [-.85,.85]:tube('Station transport rails',[(sx+offset,y+.08,sz+20),(sx+offset,y+.08,sz-23)],.07,MAT['metal'],7)
    # Separate GLB nodes retained as templates; client clones move actual authored meshes.
    ball=ellipsoid('template-quaffle',(x,y-8,z),(.38,.38,.38),MAT['upholstery'],16,10,True);ball['runtime_template']='quaffle';ball['template_origin']=[x,y-8,z];ball.hide_render=True
    for plane in range(3):
        points=[]
        for i in range(33):
            a=i/32*TAU;u,v=.383*math.cos(a),.383*math.sin(a)
            points.append((x+u,y-8+v,z) if plane==0 else (x,y-8+u,z+v) if plane==1 else (x+u,y-8,z+v))
        seam=tube('template-quaffle stitched leather seam',points,.006,MAT['wood'],5,True);seam['runtime_template']='quaffle-seam';seam['template_origin']=[x,y-8,z];seam.hide_render=True
    snitch=ellipsoid('template-snitch',(x+2,y-8,z),(.18,.18,.18),MAT['metal'],12,8,True);snitch['runtime_template']='snitch';snitch['template_origin']=[x+2,y-8,z];snitch.hide_render=True
    for side in [-1,1]:
        wing=mesh('template-snitch-wing',[(x+2,y-8,z),(x+2+side*.8,y-7.8,z),(x+2+side*.55,y-8.05,z+.2)],[(0,1,2)],MAT['metal'],keep=True);wing['runtime_template']='snitch-wing';wing['template_origin']=[x+2,y-8,z];wing.hide_render=True

def common():
    # Seven portals sit well outside the existing five-metre clear main street.
    for portal in LAYOUT['portals']:
        p=portal['position'];x,y,z=p['x'],p['y'],p['z'];id=portal['zoneId']
        arch('Hub '+id+' open stone gateway',x,y,z,portal['width'],portal['height'],MAT['trim'],portal['depth'],portal['segments'])
        for side in [-1,1]:
            lathe('Hub '+id+' bronze side lamp',(x+side*portal['sideLampOffset'],y,z),[(.4,0),(.4,.2),(.17,2.4),(.4,2.6),(.25,3.2)],MAT['metal'],10)
            ellipsoid('Hub '+id+' guide flame',(x+side*portal['sideLampOffset'],y+3,z),(.18,.32,.18),MAT['glow'],9,5)
        text('Hub '+id+' engraved name',ENGLISH[id],(x,y+6.6,z+.5),.48,MAT['metal'])
        block('Hub '+id+' flush stone apron',(x,y+.01,z),(8,.05,7),MAT['paving'])
        # Short branches meet the open south entrance forecourt, never its centreline.
        direction=-1 if x<0 else 1
        route({'id':'hub-access-'+id,'width':3.5,'lamps':False,'points':[{'x':direction*6,'y':0,'z':z+3},{'x':x,'y':0,'z':z+3},{'x':x,'y':0,'z':z}]})
    samples=LAYOUT['train']['samples'];track=LAYOUT['train']['track']
    # A continuous authored railway bed bridges the gap between the existing
    # park terrain and the new campus, instead of leaving rails in empty space.
    deck=[];faces=[]
    for sample in samples:
        p=sample['position'];a=sample['yaw']
        for side in [-1,1]:
            for height in [-.7,-.035]:deck.append((p['x']+side*2.3*math.cos(a),p['y']+height,p['z']-side*2.3*math.sin(a)))
    for i in range(len(samples)-1):
        a=i*4;b=(i+1)*4;faces.extend([(a+1,a+3,b+3,b+1),(a,a+2,b+2,b),(a,a+1,b+1,b),(a+2,b+2,b+3,a+3)])
    mesh('Continuous original railway viaduct and ballast deck',deck,faces,MAT['stone'])
    for side in [-1,1]:
        points=[]
        for sample in samples:
            p=sample['position'];a=sample['yaw'];points.append((p['x']+side*track['halfGauge']*math.cos(a),p['y']+track['railCenterY'],p['z']-side*track['halfGauge']*math.sin(a)))
        tube('Continuous exact-motion railway rail',points,track['railRadius'],MAT['metal'],track['railSides'])
    travelled=0;last_tie=-2
    for i in range(1,len(samples)):
        a=samples[i-1]['position'];b=samples[i]['position'];travelled+=math.hypot(b['x']-a['x'],b['z']-a['z'])
        if travelled-last_tie<1.15:continue
        last_tie=travelled;angle=samples[i]['yaw'];x,z=b['x'],b['z'];dx,dz=1.25*math.cos(angle),-1.25*math.sin(angle)
        tube('Railway authored hardwood sleeper',[(x-dx,.025,z-dz),(x+dx,.025,z+dz)],.13,MAT['wood'],5)
        if i%9==0:
            xx=x+4*math.cos(angle);zz=z-4*math.sin(angle)
            lathe('Railway scenic milestone',(xx,0,zz),[(.25,0),(.2,2),(.4,2.2),(.2,2.9)],MAT['stone'],8)
            if b['z'] < -220:
                lathe('Railway gap-spanning viaduct pier',(x,-8,z),[(1.7,0),(1.3,.4),(.9,6.8),(1.7,7.2)],MAT['stone'],10)
    # Boarding platform is to the side of the track; the centre remains continuous.
    station=LAYOUT['commonStation']
    block('Public ghost train platform',(station['x'],-.1,station['z']),(station['width'],.2,station['depth']),MAT['trim'])
    for xx in station['columnsX']:
        column=tube('Public station canopy column',[(xx,0,station['columnZ']),(xx,station['roofY'],station['columnZ'])],.18,MAT['metal'],8);column['structure_id']='public-station-canopy-fixtures'
    canopy_start=len(OBJECTS)
    # Rotate the long ridge along +X, parallel to the unchanged first track leg.
    roof('Public station east-west canopy',0,station['roofY'],0,station['depth']-2,station['width']-2,station['ridgeY']-station['roofY'],'scholastic-gothic',True)
    canopy_transform=Matrix.Translation(Vector(xyz((station['x'],0,station['z'])))) @ Matrix.Rotation(math.pi/2,4,'Z')
    for obj in OBJECTS[canopy_start:]:obj.matrix_world=canopy_transform @ obj.matrix_world;obj['structure_id']='public-station-canopy-roof'
    label=text('Public station district name','BLACK MOON EXPRESS',(station['x'],4.8,station['z']+station['depth']/2+.25),.5,MAT['metal']);label['structure_id']='public-station-canopy-fixtures'
    # Three articulated source assemblies. Each has its own centre pivot; all
    # original seat/cushion heights are retained in this low-floor park train.
    def mark_part(start,id,center):
        for obj in OBJECTS[start:]:obj['runtime_template']='train-'+id;obj['template_origin']=[0,0,center];obj['keep_dynamic']=True
    before=len(OBJECTS)
    tube('Train cylindrical boiler',[(0,1.55,-9.5),(0,1.55,-4)],.9,MAT['metal'],18)
    lathe('Train flared chimney',(0,2.2,-8),[(.28,0),(.25,.9),(.45,1.3),(.49,1.42)],MAT['metal'],14)
    block('Train locomotive underframe',(0,.70,-6.2),(3,.12,8),MAT['wood'])
    block('Train cab roof',(0,3.1,-2.9),(3.4,.3,2.8),MAT['roof'])
    for side in [-1,1]:
        block('Train cab halfwall',(side*1.3,1.2,-2.9),(.25,1.1,2.4),MAT['metal'])
        for zz in [-4,-1.8]:tube('Train cab window post',[(side*1.3,1.7,zz),(side*1.3,3,zz)],.08,MAT['metal'],6)
        tube('Train engine running pipe',[(side*1.1,1.1,-9.5),(side*1.1,1.1,-4)],.08,MAT['trim'],7)
    ellipsoid('Train warm headlamp',(0,1.6,-10.42),(.32,.32,.12),MAT['glow'],14,8)
    mark_part(before,'engine',-6.2)
    for coach_index,center in enumerate([2.5,10.5]):
        before=len(OBJECTS)
        # A low floor meets the unchanged y=.26 foot sockets. Wheel wells keep
        # tyres below the unchanged y=1.2 cushions, with a clear centre aisle.
        xs=[-1.7,-1.28,-.48,.48,1.28,1.7];zs=[-3.45,-2.75,-1.85,1.85,2.75,3.45]
        for ix in range(5):
            for iz in range(5):
                if ix in [1,3] and iz in [1,3]:continue
                block('Train thin plank floor around real wheel wells',((xs[ix]+xs[ix+1])/2,.2425,center+(zs[iz]+zs[iz+1])/2),(xs[ix+1]-xs[ix],.035,zs[iz+1]-zs[iz]),MAT['wood'],.006)
        for side in [-1,1]:
            for axle in [-2.3,2.3]:
                vertices=[];faces=[]
                for dx in [-.4,.4]:
                    for j in range(9):
                        a=j/8*math.pi;vertices.append((side*track['halfGauge']+dx,.26+.44*math.sin(a),center+axle+.45*math.cos(a)))
                for j in range(8):faces.append((j,j+1,j+10,j+9))
                hood=mesh('Train low-floor curved wheel-well hood',vertices,faces,MAT['paint']);solid=hood.modifiers.new('Wheelwell sheet thickness','SOLIDIFY');solid.thickness=.025
        for side in [-1,1]:
            for end in [-1,1]:
                block('Train lower side leaves real 1.4m centre door',(side*1.65,.7775,center+end*2.05),(.16,1.035,2.7),MAT['paint'])
                a,b=(-3.4,-.74) if end<0 else (.74,3.4)
                tube('Train coach brass belt avoids doorway',[(side*1.76,1.31,center+a),(side*1.76,1.31,center+b)],.06,MAT['metal'],6)
            for dz in [-3.4,-.8,.8,3.4]:tube('Train tall window and door frame',[(side*1.65,1.25,center+dz),(side*1.65,2.92,center+dz)],.075,MAT['metal'],7)
            block('Train first centre-door step',(side*2.25,.065,center),(.4,.13,1.4),MAT['metal'],.025)
            block('Train second centre-door step',(side*1.85,.195,center),(.4,.13,1.4),MAT['wood'],.025)
            # No opaque glass or sill crosses a seated first-person window eye line.
            for dz in [-1.5,1.5]:
                block('Train upholstered side-facing cushion',(side*.85,1.05,center+dz),(1.05,.3,1.15),MAT['upholstery'],.12)
                block('Train padded inner backrest',(side*.25,1.55,center+dz),(.22,1.15,1.15),MAT['upholstery'],.09)
        verts=[];faces=[]
        for end in [-3.6,3.6]:
            for j in range(13):
                xx=(j/12*2-1)*1.8;verts.append((xx,2.92+.6*math.sqrt(max(0,1-(xx/1.8)**2)),center+end))
        for j in range(12):faces.append((j,j+1,j+14,j+13))
        canopy=mesh('Train curved vaulted carriage roof',verts,faces,MAT['roof']);solid=canopy.modifiers.new('Coach canopy thickness','SOLIDIFY');solid.thickness=.12
        for dz in [-3.4,3.4]:
            for side in [-1,1]:block('Train end bulkhead leaves open gangway',(side*1.1,1.6,center+dz),(1,2.4,.15),MAT['wood'])
        mark_part(before,'coach'+str(coach_index),center)
    # Named wheel origins are preserved in the GLB, not merged into chassis.
    wheel_index=0
    for part in LAYOUT['train']['parts']:
        for axle in part['axles']:
            for side in [-1,1]:
                radius=track['wheelRadius'];verts=[];faces=[];sides=24
                for thick in [-.10,.10]:
                    for j in range(sides):
                        a=j/sides*TAU;verts.append((thick,radius*math.cos(a),radius*math.sin(a)))
                for j in range(sides):faces.append((j,(j+1)%sides,(j+1)%sides+sides,j+sides))
                faces.extend([tuple(range(sides-1,-1,-1)),tuple(range(sides,sides*2))])
                wheel=mesh('Train authored wheel pivot '+str(wheel_index),verts,faces,MAT['metal'],keep=True);wheel.location=xyz((side*track['halfGauge'],track['railTop']+radius,part['centerZ']+axle));wheel['runtime_template']='train-'+part['id']+'-wheel-'+str(wheel_index);wheel['template_origin']=[0,0,part['centerZ']];wheel['train_wheel']=True;wheel['train_axle_z']=axle;wheel['train_side']=side;wheel_index+=1
    coupler=tube('Train articulated inter-car drawbar',[(0,0,-.5),(0,0,.5)],.085,MAT['metal'],8,True);coupler['runtime_template']='train-coupler';coupler['template_origin']=[0,0,0]
    start=len(OBJECTS)
    lathe('Common authored objective rune foot',(0,0,0),[(.65,0),(.65,.1),(.4,.2)],MAT['trim'],12)
    lathe('Common authored objective floating crystal',(0,1.1,0),[(0,0),(.35,.4),(0,.8)],MAT['glow'],6)
    tube('Common authored objective orbit',[(.8*math.cos(i/24*TAU),1.5+.8*math.sin(i/24*TAU),0) for i in range(25)],.05,MAT['metal'],6)
    for obj in OBJECTS[start:]:obj['runtime_template']='objective';obj['template_origin']=[0,0,0];obj['keep_dynamic']=True
    start=len(OBJECTS)
    block('Common authored treasure body',(0,.42,0),(1.25,.8,.8),MAT['wood'],.1)
    for dx in [-.42,.42]:block('Common authored treasure bronze band',(dx,.43,0),(.1,.86,.87),MAT['metal'])
    ellipsoid('Common authored treasure seal',(0,.83,0),(.17,.13,.17),MAT['glow'],10,5)
    for obj in OBJECTS[start:]:obj['runtime_template']='chest';obj['template_origin']=[0,0,0];obj['keep_dynamic']=True

def arcade_booths():
    labels={'hoops':'SPIRIT HOOPS','memory':'RUNE MEMORY','targets':'GHOST TARGETS','rhythm':'MIDNIGHT RHYTHM','maze':'MIRROR MAZE','dash':'MOONLIGHT DASH'}
    def ring(name,p,r,material):tube(name,[(p[0]+r*math.cos(i/24*TAU),p[1]+r*math.sin(i/24*TAU),p[2]) for i in range(25)],.035,material,6)
    for definition in LAYOUT['arcadeStalls']:
        id=definition['id'];start=len(OBJECTS);p=definition['position'];side=-1 if definition['district']=='west' or id=='maze' else 1
        angle=side*-math.pi/2;center=(p['x']+side*4.2,0,p['z'])
        block(id+' crafted hardwood floor',(0,.08,0),(5.05,.16,3.85),MAT['wood'])
        for x in [-2.35,2.35]:
            for z in [-1.75,1.75]:
                lathe(id+' carved corner post',(x,.15,z),[(.25,0),(.25,.25),(.12,.4),(.12,2.9),(.26,3.1),(.26,3.3)],MAT['wood'],10)
                lathe(id+' turned bronze finial',(x,3.5,z),[(.17,0),(.22,.2),(.1,.45),(0,.7)],MAT['metal'],10)
        block(id+' real rear panel',(0,1.35,-1.75),(4.8,2.4,.18),MAT['paint'])
        for x in [-1.8,-.9,0,.9,1.8]:block(id+' raised rear panel stile',(x,1.35,-1.62),(.08,2.4,.1),MAT['metal'])
        for x in [-2.2,2.2]:block(id+' carved side halfwall',(x,.8,0),(.2,1.4,3.2),MAT['wood'])
        block(id+' counter front body',(0,.68,1.12),(4.35,1.2,.75),MAT['wood'],.08)
        block(id+' polished countertop',(0,1.32,1.1),(4.65,.17,1.05),MAT['metal'],.06)
        for x in [-1.7,-.85,0,.85,1.7]:block(id+' counter inset panel',(x,.7,1.53),(.72,.85,.045),MAT['paint'],.035)
        # Thick shaped canvas rather than a solid box roof. Alternate strips are geometry.
        for part in [-1,1]:
            for i in range(6):
                z0=-2+i*4/6;z1=z0+4/6
                canopy=mesh(id+' tailored curved canopy',[(0,4.45,z0),(part*1.3,4.18,z0),(part*2.6,3.55,z0),(part*2.6,3.55,z1),(part*1.3,4.18,z1),(0,4.45,z1)],[(0,1,4,5),(1,2,3,4)],MAT['upholstery'] if i%2 else MAT['paint'])
                solid=canopy.modifiers.new('Canvas actual thickness','SOLIDIFY');solid.thickness=.055
        tube(id+' roof ridge',[(0,4.5,-2),(0,4.5,2)],.095,MAT['metal'],8)
        for x in [-2.55,2.55]:tube(id+' canvas eave support',[(x,3.55,-2),(x,3.55,2)],.08,MAT['metal'],7)
        block(id+' narrow integrated fascia',(0,3.38,1.85),(4.75,.48,.12),MAT['wood'])
        text(id+' engraved theme name',labels[id],(0,3.22,1.94),.34,MAT['metal'])
        for x in [-1.9,1.9]:
            lathe(id+' suspended amber counter light',(x,2.55,1.55),[(.16,0),(.26,.15),(.21,.5),(.12,.65)],MAT['glow'],10)
        for side2 in [-1,1]:
            tube(id+' queue-entry floor inlay',[(side2*1.15,.025,2.1),(side2*1.15,.025,3.15)],.035,MAT['metal'],5)
            lathe(id+' entry endpost',(side2*2.15,.15,1.85),[(.25,0),(.14,.2),(.12,.8),(.21,1)],MAT['metal'],9)
        if id=='hoops':
            block('Hoops true thick painted backboard',(0,2.2,-1.1),(2.25,1.55,.16),MAT['ivory'])
            tube('Hoops open basket rim',[(.47*math.cos(j/24*TAU),1.94,-.54+.47*math.sin(j/24*TAU)) for j in range(25)],.045,MAT['metal'],6)
            for j in range(10):
                a=j/10*TAU;tube('Hoops braided net',[(.47*math.cos(a),1.94,-.54+.47*math.sin(a)),(.28*math.cos(a+.3),1.4,-.54+.28*math.sin(a+.3))],.016,MAT['trim'],5)
            for x in [-1.55,1.55]:
                ellipsoid('Displayed leather basketball',(x,1.62,1),(.27,.27,.27),MAT['upholstery'],16,9)
                ring('Basketball stitched seam',(x,1.62,1.275),.23,MAT['metal'])
        elif id=='memory':
            for index in range(8):
                x=(index%4-1.5)*.85;y=1.85+(index//4)*.85
                block('Memory thick illustrated card',(x,y,-1.25),(.64,.71,.11),[MAT['cyan'],MAT['red'],MAT['yellow'],MAT['upholstery']][index%4],.07)
                ring('Memory card engraved lunar symbol',(x,y,-1.17),.17,MAT['metal'])
            block('Memory rune card storage box',(0,1.49,.8),(1.4,.22,.7),MAT['wood'])
        elif id=='targets':
            for index,x in enumerate([-1.45,0,1.45]):
                y=2.25+(.3 if index==1 else 0)
                for rr,material in [(.6,MAT['trim']),(.43,MAT['red']),(.25,MAT['yellow']),(.08,MAT['metal'])]:
                    vertices=[(x,y,-1.35+(.61-rr)*.02)]+[(x+rr*math.cos(j/24*TAU),y+rr*math.sin(j/24*TAU),-1.35+(.61-rr)*.02) for j in range(24)]
                    mesh('Targets layered concentric wooden bullseye',vertices,[(0,j+1,(j+1)%24+1) for j in range(24)],material)
            for dx in [-.8,0,.8]:tube('Targets display dart',[(dx,1.5,.7),(dx,1.5,1.2)],.025,MAT['metal'],6)
        elif id=='rhythm':
            for index in range(7):
                x=(index-3)*.5;H=1.2+(3-abs(index-3))*.32
                lathe('Rhythm brass organ pipe',(x,1.35,-.9),[(.13,0),(.13,H),(.21,H+.08),(.21,H+.2)],MAT['metal'],12)
            for index in range(12):block('Rhythm ivory keyboard',((index-5.5)*.28,1.46,.9),(.25,.11,.65),MAT['trim'],.025)
            for x,material in [(-1.55,MAT['red']),(0,MAT['cyan']),(1.55,MAT['yellow'])]:lathe('Rhythm sculpted beat button',(x,1.42,1.1),[(.22,0),(.25,.07),(.19,.16)],material,12)
        elif id=='maze':
            block('Maze carved tabletop labyrinth board',(0,1.47,.05),(3.8,.13,2.1),MAT['trim'])
            rows=['#########','#...#...#','#.#.#.#.#','#.#...#.#','###.###.#','#.......#','#########']
            for iz,row in enumerate(rows):
                for ix,tile in enumerate(row):
                    if tile=='#':block('Maze actual miniature passage wall',((ix-4)*.4,1.65,(iz-3)*.28),(.35,.26,.24),MAT['wood'],.02)
            ellipsoid('Maze miniature red path token',(-1.2,1.67,-.56),(.11,.11,.11),MAT['red'],10,6)
        else:
            for lane in [-1,0,1]:
                block('Dash sculpted race track lane',(lane*1.1,1.47,.05),(.92,.13,2.1),MAT['paint'])
                ellipsoid('Dash runner ghost token',(lane*1.1,1.7,.65),(.16,.22,.16),MAT['cyan'],10,6)
                for j in range(4):block('Dash checkered finish inlay',(lane*1.1-.35+j*.23,1.55,-.75),(.21,.025,.18),MAT['trim'] if j%2 else MAT['upholstery'],0)
            for side2 in [-1,1]:tube('Dash pennant pole',[(side2*1.9,1.4,-1),(side2*1.9,2.8,-1)],.045,MAT['metal'],6)
            mesh('Dash cloth finish pennant',[(-1.9,2.8,-1),(1.9,2.8,-1),(1.9,2.55,-.9),(-1.9,2.55,-.9)],[(0,1,2,3)],MAT['red'])
        bpy.context.view_layer.update()
        transform=Matrix.Translation(Vector(xyz(center))) @ Matrix.Rotation(angle,4,'Z')
        for obj in OBJECTS[start:]:obj.matrix_world=transform @ obj.matrix_world;obj['arcade_id']=id


def png(path,w,h,data):
    def part(kind,payload):return struct.pack('>I',len(payload))+kind+payload+struct.pack('>I',zlib.crc32(kind+payload)&0xffffffff)
    raw=b''.join(b'\0'+bytes(data[y*w*3:(y+1)*w*3]) for y in range(h))
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+part(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+part(b'IDAT',zlib.compress(raw,7))+part(b'IEND',b''))

def material(name,color,kind='stone',metal=0,emission=False,alpha=1):
    mat=bpy.data.materials.new('Zone_'+ZONE['id']+'_'+name);mat.use_nodes=True;mat.diffuse_color=(*(v/255 for v in color),alpha)
    shader=mat.node_tree.nodes.get('Principled BSDF');shader.inputs['Base Color'].default_value=(*(v/255 for v in color),alpha);shader.inputs['Metallic'].default_value=metal;shader.inputs['Roughness'].default_value=.82 if not metal else .48
    if alpha<1:
        shader.inputs['Alpha'].default_value=alpha;mat.surface_render_method='DITHERED';shader.inputs['Roughness'].default_value=.26
    elif not emission:
        size=256;data=bytearray(size*size*3)
        for v in range(size):
            for u in range(size):
                noise=math.sin(u*127.1+v*311.7)*43758.5453;noise-=math.floor(noise)
                fx=(u/size*5+(int(v/size*8)%2)*.5)%1;fy=v/size*8%1
                seam=min(1,min(fx,1-fx,fy,1-fy)/.04) if kind in ['stone','trim','roof'] else 1
                variation=(.88+noise*.15+math.sin(u*.07)*math.sin(v*.1)*.08)*(.6+.4*seam)
                i=(v*size+u)*3
                for c in range(3):data[i+c]=max(0,min(255,round(color[c]*variation)))
        path=OUT/ZONE['id']/'textures'/f'{name}-color.png';path.parent.mkdir(parents=True,exist_ok=True);png(path,size,size,data)
        image=bpy.data.images.load(str(path),check_existing=True);image.pack()
        node=mat.node_tree.nodes.new('ShaderNodeTexImage');node.image=image;mat.node_tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
        source='wood' if kind=='wood' else 'slate' if kind=='roof' else 'copper' if metal else 'stone'
        for role in ['normal','roughness']:
            image=bpy.data.images.load(str(OLD_TEX/f'{source}-{role}.png'),check_existing=True);image.colorspace_settings.name='Non-Color';image.pack()
            n=mat.node_tree.nodes.new('ShaderNodeTexImage');n.image=image
            if role=='normal':
                normal=mat.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.23;mat.node_tree.links.new(n.outputs['Color'],normal.inputs['Color']);mat.node_tree.links.new(normal.outputs['Normal'],shader.inputs['Normal'])
            else:mat.node_tree.links.new(n.outputs['Color'],shader.inputs['Roughness'])
    if emission:
        shader.inputs['Emission Color'].default_value=(*(v/255 for v in color),1);shader.inputs['Emission Strength'].default_value=.25
        mat['night_glow']=True
    return mat

def merge_export():
    source_count=len(OBJECTS);bpy.context.view_layer.update();buckets={};kept=[]
    # Snapshot evaluated source geometry before adding any scene objects. Adding
    # objects in this first loop invalidates the depsgraph and makes a forest O(n²).
    snapshots=[]
    for obj in OBJECTS:
        if obj.get('runtime_overlay_exclude'):continue
        if obj.type=='MESH':
            data=obj.data.copy()
            if obj.modifiers:
                bm=bmesh.new();bm.from_mesh(data)
                for modifier in obj.modifiers:
                    if modifier.type=='BEVEL':bmesh.ops.bevel(bm,geom=list(bm.edges),offset=modifier.width,segments=modifier.segments,affect='EDGES',clamp_overlap=True)
                    elif modifier.type=='SOLIDIFY':bmesh.ops.solidify(bm,geom=list(bm.faces),thickness=modifier.thickness)
                bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free()
        else:
            data=obj.to_mesh().copy();obj.to_mesh_clear()
        snapshots.append((obj,data))
    SOURCE.hide_viewport=True;SOURCE.hide_render=True
    for obj,data in snapshots:
        if not data.polygons:continue
        name=obj.name;v=data.vertices;center=sum((q.co for q in v),Vector())/len(v)
        if obj.get('keep_dynamic') and (not obj.get('runtime_template') or obj.get('train_wheel') or obj.get('mission_part')):
            copy=bpy.data.objects.new(name,data);ASSET.objects.link(copy);copy.matrix_world=obj.matrix_world.copy();copy['zone_id']=ZONE['id']
            for key in obj.keys():copy[key]=obj[key]
            kept.append(copy);continue
        data.transform(obj.matrix_world);center=sum((q.co for q in data.vertices),Vector())/len(data.vertices);mat=data.materials[0];key=(mat.name,'template-'+obj['runtime_template'],0) if obj.get('runtime_template') else (mat.name,'structure-'+obj['structure_id'],0) if obj.get('structure_id') else (mat.name,math.floor(center.x/32),math.floor(center.y/32))
        props={prop:obj[prop] for prop in ['runtime_template','template_origin','structure_id'] if prop in obj}
        buckets.setdefault(key,[]).append((data,props))
    merged=[]
    for key,parts in buckets.items():
        data=bpy.data.meshes.new('Authored spatial batch');bm=bmesh.new()
        for part,props in parts:bm.from_mesh(part)
        bm.to_mesh(data);bm.free();data.materials.append(parts[0][0].materials[0])
        for poly in data.polygons:poly.material_index=0
        obj=bpy.data.objects.new(f'{ZONE["id"]}__{key[0]}__cell_{key[1]}_{key[2]}',data);ASSET.objects.link(obj)
        for prop,value in parts[0][1].items():obj[prop]=value
        obj['zone_id']=ZONE['id'];merged.append(obj)
    SOURCE.hide_viewport=True;SOURCE.hide_render=True
    triangles=sum(sum(len(p.vertices)-2 for p in obj.data.polygons) for obj in merged+kept)
    return source_count,merged,kept,triangles

def preview(zone_out):
    scene=bpy.context.scene;scene.render.engine='BLENDER_EEVEE';scene.eevee.taa_render_samples=32;scene.render.resolution_x=1280;scene.render.resolution_y=800;scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=.4
    world=bpy.data.worlds.new('Preview environment');world.use_nodes=True;scene.world=world
    x,y,z=ORIGIN
    camera_data=bpy.data.cameras.new('Preview camera');camera=bpy.data.objects.new('PREVIEW camera',camera_data);PREVIEW.objects.link(camera)
    camera.location=xyz((x+130,y+115,z+157));target=Vector(xyz((x,y+7,z-3)))
    if ZONE['id']=='arcade-booths':camera.location=xyz((-94,6.8,29));target=Vector(xyz((-109.2,2,18)))
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();camera_data.lens=34;scene.camera=camera
    sun_data=bpy.data.lights.new('Preview sun','SUN');sun=bpy.data.objects.new('PREVIEW sun',sun_data);PREVIEW.objects.link(sun);sun.rotation_euler=(.5,-.5,-.6);sun_data.energy=2.5;sun_data.angle=.12
    area_data=bpy.data.lights.new('Preview fill','AREA');area=bpy.data.objects.new('PREVIEW fill',area_data);PREVIEW.objects.link(area);area.location=xyz((x-70,y+75,z+50));area.rotation_euler=(target-area.location).to_track_quat('-Z','Y').to_euler();area_data.energy=2200;area_data.shape='DISK';area_data.size=90
    background=world.node_tree.nodes.get('Background');background.inputs['Color'].default_value=(.24,.32,.42,1);background.inputs['Strength'].default_value=.6
    scene.render.image_settings.file_format='PNG';scene.render.filepath=str(zone_out/'overview-day.png');bpy.ops.render.render(write_still=True)
    sun_data.energy=.65;sun_data.color=(.46,.59,1);area_data.energy=1100;area_data.color=(.55,.68,1);background.inputs['Color'].default_value=(.012,.019,.045,1);background.inputs['Strength'].default_value=.27
    for mat in MAT.values():
        if mat.get('night_glow'):mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value=2.4
    scene.view_settings.exposure=.9;scene.render.filepath=str(zone_out/'overview-night.png');bpy.ops.render.render(write_still=True)
    # Interior proof camera is included as a named editable view, no render-only fake wall.
    if ZONE['buildings']:
        hall=ZONE['buildings'][0];p=hall['position'];inside=bpy.data.objects.new('PREVIEW interior camera',bpy.data.cameras.new('Interior camera'));PREVIEW.objects.link(inside);inside.location=xyz((p['x'],p['y']+1.7,p['z']+hall['depth']/2-2));inside.rotation_euler=(Vector(xyz((p['x'],p['y']+2,p['z']-4)))-inside.location).to_track_quat('-Z','Y').to_euler();inside.data.lens=24

def build(id):
    global OBJECTS,LIGHT_MARKERS,ZONE,ASSET,SOURCE,PREVIEW,MAT,ORIGIN
    started=time.time();ZONE=ZONES[id] if id in ZONES else {'id':id,'name':'六项互动摊位' if id=='arcade-booths' else '七域交通','origin':{'x':0,'y':0,'z':0},'floor':0,'bounds':{'minX':-115,'maxX':455,'minZ':-370,'maxZ':104},'buildings':[],'paths':[],'activitySpots':[]};OBJECTS=[];LIGHT_MARKERS=[];o=ZONE['origin'];ORIGIN=(o['x'],o['y'],o['z']);random.seed(id)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene;ASSET=bpy.data.collections.new('ASSET_ZONE_'+id.upper());SOURCE=bpy.data.collections.new('SOURCE_EDITABLE_'+id.upper());PREVIEW=bpy.data.collections.new('PREVIEW_ONLY')
    for collection in [ASSET,SOURCE,PREVIEW]:scene.collection.children.link(collection)
    palette=PALETTES[id if id in PALETTES else 'academy'];MAT={key:material(key,palette[i],kind) for i,(key,kind) in enumerate([('stone','stone'),('trim','trim'),('roof','roof'),('wood','wood'),('metal','metal'),('ground','ground'),('accent','stone')])}
    MAT['metal'].node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.65
    MAT['paving']=material('paving',tuple(min(255,round(v*1.12)) for v in palette[0]),'stone')
    MAT['leaves']=material('leaves',palette[5],'ground')
    MAT['glow']=material('glow',(218,153,81) if id not in ['forest','ocean','sky','trial'] else palette[6],emission=True)
    MAT['glass']=material('glass',(84,143,162),alpha=.1)
    MAT['water']=material('water',palette[6],alpha=.35)
    if id in ['common','academy','arcade-booths']:
        MAT['upholstery']=material('upholstery',(68,28,36),'wood')
    if id=='academy':
        MAT['team-amber']=material('team-amber',(210,146,58),emission=True)
        MAT['team-violet']=material('team-violet',(149,113,194),emission=True)
        MAT['field-line']=material('field-line',(35,42,46),emission=True)
    if id in ['common','arcade-booths']:
        MAT['paint']=material('paint',(28,50,57),'metal',metal=.55)
    if id=='arcade-booths':
        MAT['cyan']=material('muted-jade',(52,110,112),'wood')
        MAT['red']=material('muted-crimson',(123,48,43),'wood')
        MAT['yellow']=material('aged-amber',(172,133,62),'wood')
        MAT['ivory']=material('ivory-paint',(178,175,153),'metal')
    print('AUTHORING',id,flush=True)
    if id=='common':common()
    elif id=='arcade-booths':arcade_booths()
    else:
        terrain();gate();print('TERRAIN_READY',id,round(time.time()-started,1),flush=True)
        for h in ZONE['buildings']:v2_building(h)
        print('ARCHITECTURE_READY',id,round(time.time()-started,1),flush=True)
        v2_ecology();v2_gameplay();print('ECOLOGY_READY',id,round(time.time()-started,1),flush=True)
    count,merged,kept,triangles=merge_export();zone_out=OUT/id;zone_out.mkdir(exist_ok=True)
    manifest={'schemaVersion':2,'id':id,'name':ZONE['name'],'status':'authored-v2-under-review','floor':ZONE['floor'],'bounds':ZONE['bounds'],'colliders':LAYOUT['colliders'].get(id,[]),'lightMarkers':LIGHT_MARKERS,'buildings':ZONE['buildings'],'paths':ZONE['paths'],'activitySpots':ZONE['activitySpots'],'landmarkFeatures':ZONE.get('landmarkFeatures',[]),'gameplay':LAYOUT.get('gameplay',{}).get(id),'sourceObjects':count,'triangles':triangles,'exportedMeshes':len(merged)+len(kept),'authoring':'Original Blender V2 district-specific architecture and gameplay sculpture; embedded UV/PBR; no downloads','layoutSha256':hashlib.sha256(LAYOUT_SOURCE.read_bytes()).hexdigest()}
    if id=='common':
        manifest['trainParts']=LAYOUT['train']['parts'];manifest['trainTrack']=LAYOUT['train']['track']
        manifest['trainSeats']=[{'carId':'coach'+str(index),'localPosition':{'x':side*.85,'y':.26,'z':dz},'x':side*.85,'y':.26,'z':center+dz,'yaw':-side*math.pi/2,'position':{'x':side*.85,'y':1.2,'z':center+dz},'target':{'x':side*2,'y':1.2,'z':center+dz},'up':{'x':0,'y':1,'z':0}} for index,center in enumerate([2.5,10.5]) for side in [-1,1] for dz in [-1.5,1.5]]
    if id=='common':manifest['publicStationCanopy']={'centerX':-3,'centerZ':-119,'width':26,'depth':4.5,'roofMinZ':-121.25,'roofMaxZ':-116.75,'platformAlong':'X','trainRouteUnchanged':True,'columnsX':[-14,-3,8],'columnsZ':[-120.7]}
    if id=='arcade-booths':manifest['arcadeBooths']=[{'id':d['id'],'npc':d['position'],'position':{'x':d['position']['x']+(-1 if d['district']=='west' or d['id']=='maze' else 1)*4.2,'y':0,'z':d['position']['z']},'rotation':(-1 if d['district']=='west' or d['id']=='maze' else 1)*-math.pi/2,'footprint':{'width':5.2,'depth':4}} for d in LAYOUT['arcadeStalls']]
    # Scene extras are embedded in GLB by the exporter; the runtime consumes the same collision data.
    scene['sevenZoneManifest']=json.dumps(manifest,ensure_ascii=False)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in merged+kept:obj.select_set(True)
    scene['preview_excluded']=True
    glb=RUNTIME/f'{id}.glb'
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,export_extras=True,export_apply=True,export_yup=True,export_cameras=False,export_lights=False)
    preview(zone_out)
    bpy.ops.wm.save_as_mainfile(filepath=str(zone_out/f'{id}.blend'))
    manifest.update({'glb':str(glb.relative_to(BASE)),'glbBytes':glb.stat().st_size,'glbSha256':hashlib.sha256(glb.read_bytes()).hexdigest(),'blend':str((zone_out/f'{id}.blend').relative_to(BASE)),'materials':len(MAT),'seconds':round(time.time()-started,2),'collection':ASSET.name,'preview':'overview-day.png and overview-night.png, identical camera','sourcePreserved':True})
    (zone_out/'report.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    print('ZONE_READY',id,triangles,len(merged)+len(kept),glb.stat().st_size,round(time.time()-started,1),flush=True)

exec(compile((BASE/'tools/zone-structures-v2.py').read_text(encoding='utf-8'),str(BASE/'tools/zone-structures-v2.py'),'exec'),globals())
requested=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else list(ZONES)
if any(id in ['common','arcade-booths'] for id in requested):raise RuntimeError('V2 batch cannot overwrite frozen common/train/booths. Use archived V1 builder deliberately.')
for id in requested:build(id)
