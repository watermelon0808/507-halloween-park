"""H2 full-size story bookshop; independent source, export and migration patch.

Blender --background --factory-startup --python this-file -- --build
Add --render --gpu --max-seconds 55 for bounded source image review.
--render-only resumes views. --strip-legacy derives the two old packs without
the old bookshop. It never writes world.json or any existing source/runtime.
"""
from pathlib import Path
import argparse, ast, copy, hashlib, importlib.util, json, math, sys, time
from contextlib import contextmanager
import bpy, bmesh
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'tools'))
from world_v1_common_support import runtime_textures
spec=importlib.util.spec_from_file_location('h2_existing_material_helpers',ROOT/'tools/entrance_v2_common.py')
C=importlib.util.module_from_spec(spec);spec.loader.exec_module(C)
BOX_FACES=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
TAU=math.tau
# This standalone shop uses geometry methods only, not the region constructor,
# terrain cache, generator or its unrelated cached-rule hash guard.
kit_ast=ast.parse((ROOT/'tools/world_v1_region_kit.py').read_text(encoding='utf-8'))
exec(compile(ast.Module(body=[n for n in kit_ast.body if isinstance(n,ast.ClassDef) and n.name=='RegionKit'],type_ignores=[]),'existing region geometry methods','exec'))

OUT = ROOT/'assets/production/world-v1/shops-h2/books-02'
FROZEN = ROOT/'.runtime/world-v1-published/20261114H1/assets/world-v1/world.json'
ROOM = 'main-street-books'
CENTER, YAW = (24.5,110,4.16), -math.pi/2
PREFIX = 'G_ROOM_'+ROOM+'_'
P = argparse.ArgumentParser()
for name in ['build','render','render-only','strip-legacy','gpu']:
    P.add_argument('--'+name,action='store_true')
P.add_argument('--samples',type=int,default=8)
P.add_argument('--max-seconds',type=float,default=55)
P.add_argument('--views',default='front-day,front-night,inside-day,stairs-day')
P.add_argument('--version',default='books-04')
args = P.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
assert args.version in ['books-02','books-03','books-04','books-05','books-06']
OUT = ROOT/'assets/production/world-v1/shops-h2'/args.version
START = time.monotonic()

def sha(p):
    with Path(p).open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def read(p): return json.loads(Path(p).read_text(encoding='utf-8'))
def write(p,data): Path(p).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def g(p): return {'x':float(p[0]),'y':float(p[2]),'z':float(-p[1])}
def native(x,n,h=.08): return Vector(CENTER)+Matrix.Rotation(YAW,3,'Z')@Vector((x,n,h))
def game(x,n,h=.08): return g(native(x,n,h))
def bounds(points): return {side+axis:float(fn(p[i] for p in points)) for i,axis in enumerate(['X','N','H']) for side,fn in [('min',min),('max',max)]}
def gamebounds(b): return {'minX':b['minX'],'maxX':b['maxX'],'minY':b['minH'],'maxY':b['maxH'],'minZ':-b['maxN'],'maxZ':-b['minN']}

# Reuse the established source material batching and instancing exporter only;
# importing the original generator would parse unrelated modes and rebuild G.
tree = ast.parse((ROOT/'tools/world-v1-build-interiors-g.py').read_text(encoding='utf-8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='export_batch'],type_ignores=[]),'existing G exporter','exec'))

class Shop(RegionKit):
    def __init__(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.preferences.filepaths.save_version=0
        self.id='bookshop-h2';self.out=OUT;self.origin=Vector((0,0,0))
        self.frames=[Matrix.Translation(Vector(CENTER))@Matrix.Rotation(YAW,4,'Z')]
        self.col=bpy.data.collections.new('H2_BOOKSHOP_EDITABLE');bpy.context.scene.collection.children.link(self.col)
        self.active=self.col;self.library=None;self.objects=[];self.solids=[];self.surfaces=[];self.markers=[]
        self.lights=[];self.features=[];self.reused=[];self.paths=[];self.roots={};self.root=None
        self.mat={}
        folder=ROOT/'assets/production/world-v1/regions/common/runtime-textures'
        for key,color,rough,metal,texture in [
            ('stone',(.53,.49,.41),.85,0,'stone'),('trim',(.66,.61,.51),.8,0,'stone'),
            ('stone_dark',(.26,.28,.27),.9,0,'stone'),('wood',(.20,.115,.06),.76,0,'wood'),
            ('wood_dark',(.07,.045,.025),.82,0,'wood'),('slate',(.065,.082,.092),.78,0,'slate'),
            ('paving',(.42,.42,.37),.75,0,'paving'),('plaster',(.45,.40,.32),.9,0,None),
            ('iron',(.035,.044,.042),.46,.83,None),('bronze',(.28,.17,.065),.48,.73,None),
            ('ivory',(.64,.56,.40),.58,0,None),('cloth',(.20,.035,.052),.93,0,None),
            ('teal',(.045,.13,.13),.86,0,None),('blue',(.065,.10,.18),.84,0,None)]:
            m=C.pbr('H2_BOOKS_'+key,color,rough,metal);self.mat[key]=m
            if texture:
                for suffix,socket in [('basecolor','Base Color'),('roughness','Roughness'),('normal','Normal')]:
                    candidates=[folder/(key+'-'+suffix+'_png.png'),folder/(texture+'-'+suffix+'_jpg.png'),folder/(texture+'-'+suffix+'_png.png')]
                    p=next((p for p in candidates if p.exists()),None)
                    if p is None: continue
                    image=bpy.data.images.load(str(p),check_existing=True);image.colorspace_settings.name='sRGB' if suffix=='basecolor' else 'Non-Color'
                    node=m.node_tree.nodes.new('ShaderNodeTexImage');node.image=image;bs=m.node_tree.nodes.get('Principled BSDF')
                    if suffix=='normal':
                        n=m.node_tree.nodes.new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.45;m.node_tree.links.new(node.outputs['Color'],n.inputs['Color']);m.node_tree.links.new(n.outputs['Normal'],bs.inputs['Normal'])
                    else:m.node_tree.links.new(node.outputs['Color'],bs.inputs[socket])
        self.mat['glass']=C.pbr('H2_BOOKS_clear_glass',(.8,.9,.92),.13,alpha=.16)
        self.mat['lamp']=C.pbr('H2_BOOKS_parchment_lamp',(.75,.48,.22),.45,emission=1.5)
        self.mat['bulb']=C.pbr('H2_BOOKS_real_glowing_diffuser',(.95,.72,.40),.38,emission=3.0)
        self.mat['letter_glow']=C.pbr('H2_BOOKS_backlit_ivory_letters',(.80,.67,.43),.50,emission=.85)
        self.mat['step_glow']=C.pbr('H2_BOOKS_low_luminance_step_nosing',(.48,.29,.09),.65,emission=.75)
        self.mat['window_glow']=self.mat['lamp']
        self.font=bpy.data.fonts.load('C:/Windows/Fonts/msyh.ttc')
        self.use('STATIC')

    def use(self,suffix,p=(0,0,0)):
        name=PREFIX+suffix
        if name not in self.roots:
            root=bpy.data.objects.new(name,None);self.col.objects.link(root);root.matrix_world=Matrix.Translation(self.point(p))
            root['runtime_no_batch']=True;root['gRoom']=ROOM;self.roots[name]=root
            bpy.context.view_layer.update()
        self.root=self.roots[name]

    def mesh(self,*a,**kw):
        obj=super().mesh(*a,**kw);matrix=obj.matrix_world.copy();obj.parent=self.root;obj.matrix_world=matrix
        obj['roomRoot']=self.root.name;obj['gRoom']=ROOM;obj['runtime_camera_occluder']=True
        return obj

    def text(self,name,text,p,size=.28,mat='ivory'):
        curve=bpy.data.curves.new(name,'FONT');curve.body=text;curve.font=self.font;curve.size=size
        curve.align_x='CENTER';curve.extrude=.006;curve.resolution_u=2
        obj=bpy.data.objects.new(name,curve);self.col.objects.link(obj)
        obj.matrix_world=self.frames[-1]@Matrix.Translation(Vector(p))@Matrix.Rotation(math.pi/2,4,'X')
        bpy.context.view_layer.update();data=bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        mesh=bpy.data.objects.new(name+' solid glyphs',data);self.col.objects.link(mesh);mesh.matrix_world=obj.matrix_world.copy()
        mesh.data.materials.append(self.mat[mat]);matrix=mesh.matrix_world.copy();mesh.parent=self.root;mesh.matrix_world=matrix
        mesh['roomRoot']=self.root.name;mesh['gRoom']=ROOM;mesh['runtime_camera_occluder']=False;mesh['authoring']='Local font glyphs converted in Blender; no font distributed'
        self.objects.append(mesh);C.uv_project(mesh,2);bpy.data.objects.remove(obj,do_unlink=True)

    def sign(self,title,subtitle,p,w=4,size=.38):
        x,n,z=p;self.box('Deep inset timber sign',(x,n,z),(w,.18,1.0),'wood_dark',.055)
        for dz in [-.44,.44]:self.box('Cast brass sign return',(x,n-.11,z+dz),(w-.12,.055,.055),'bronze',.012)
        self.text('Readable '+title,title,(x,n-.12,z+.02),size,'letter_glow' if title in ['主街故事书馆','二层阅读阁'] else 'ivory')
        if title=='主街故事书馆':
            self.box('Backlit shop sign real brass light channel',(x,n-.14,z+.40),(w-.3,.03,.04),'bronze',.005)
            self.box('Backlit shop sign warm lens',(x,n-.16,z+.395),(w-.4,.018,.018),'bulb',.002)
        self.text('Operation note '+subtitle,subtitle,(x,n-.12,z-.29),size*.40)

    def table(self,name,p,w,d=1.15):
        x,n,z=p;self.box(name+' eased solid worktop',(x,n,z+1.02),(w,d,.16),'wood',.04,True)
        self.box(name+' returned apron',(x,n,z+.80),(w-.1,d-.06,.24),'wood_dark',.025)
        for dx in [-1,1]:
            for dn in [-1,1]:self.lathe(name+' turned oak leg',(x+dx*(w/2-.18),n+dn*(d/2-.18),z),[(.09,0),(.12,.10),(.07,.40),(.1,.76),(.09,.95)],'wood_dark',10)

    def book(self,name,p,w=.20,h=.65,d=.34,color='cloth',flat=False):
        x,n,z=p
        if flat:
            self.box(name+' bottom bound cover',(x,n,z+.025),(.46,.67,.05),color,.014)
            self.box(name+' sewn paper signatures',(x,n,z+.135),(.41,.61,.18),'ivory',.009)
            self.box(name+' top bound cover',(x,n,z+.25),(.46,.67,.05),color,.014)
            for yy in [-.2,0,.2]:self.box(name+' raised spine band',(x-.23,n+yy,z+.13),(.025,.045,.24),'bronze',.004)
        else:
            self.box(name+' cloth-covered spine',(x,n,z+h/2),(w,d,h),color,.009)
            for zz in [.12,.72]:self.box(name+' individual embossed binding',(x,n-d/2-.008,z+h*zz),(w*.76,.016,.035),'bronze',.003)

    def shelf(self,name,p,w=4.2):
        x,n,z=p
        for dx in [-w/2,w/2]:self.box(name+' carved bearing upright',(x+dx,n,z+1.45),(.16,.58,2.9),'wood_dark',.025,True)
        self.box(name+' recessed boarded back',(x,n+.24,z+1.45),(w,.10,2.9),'wood',.015)
        for level in range(5):
            zz=.16+level*.63;self.box(name+' eased shelf plank',(x,n,z+zz),(w+.20,.62,.10),'wood_dark',.015)
            if level==4:continue
            count=int(w/.24)
            for j in range(count):
                self.book(name+f' folio {level}-{j}',(x-w/2+.18+j*(w-.24)/count,n-.025,z+zz+.055),w=.15+.025*(j%3),h=.46+.045*((j+level)%3),d=.35,color=['cloth','blue','teal','wood'][j%4])
        self.box(name+' carved crown',(x,n,z+2.9),(w+.28,.70,.18),'wood_dark',.03)

    def fixture_light(self,name,p,power=160):
        x,n,z=p;self.lathe(name+' bronze foot',(x,n,z),[(.18,0),(.22,.06),(.07,.16),(.05,.64)],'bronze',16)
        self.lathe(name+' parchment volume',(x,n,z+.60),[(.35,0),(.20,.38),(.13,.42)],'lamp',20)
        self.lathe(name+' tangible downward bulb',(x,n-.20,z+.50),[(.05,0),(.085,.04),(.04,.08)],'bulb',16)
        # Point is immediately below the real diffuser and shade, rather than
        # sealed inside opaque parchment/wood where it cannot light the room.
        point=self.point((x,n-.20,z+.485));self.lights.append({'id':'h2-books-'+name,'native':list(point),'game':[point.x,point.z,-point.y],'color':'#efc48e','candela':power/5,'dayCandela':power/10,'range':11,'mode':'shared'})
        data=bpy.data.lights.new('REVIEW '+name,'POINT');data.energy=power;data.shadow_soft_size=.32;data.color=(1,.72,.42)
        obj=bpy.data.objects.new(data.name,data);self.col.objects.link(obj);obj.location=point

    def pendant(self,name,p,power=440):
        x,n,z=p
        self.tube(name+' anchored suspension',[(x,n,z+.35),(x,n,z+.86)],.026,'bronze',8)
        self.lathe(name+' tangible ceiling rose',(x,n,z+.84),[(.16,0),(.20,.045),(.18,.10)],'bronze',20)
        self.lathe(name+' real frosted lantern volume',(x,n,z),[(.22,0),(.31,.10),(.30,.35),(.20,.46)],'lamp',24)
        self.lathe(name+' lower glowing lens',(x,n,z-.025),[(.19,0),(.23,.025)],'bulb',24)
        for dz in [0,.44]:self.torus(name+' cast lantern ring',(x,n,z+dz),.24,.035,'bronze','Z',28,7)
        point=self.point((x,n,z-.045));self.lights.append({'id':'h2-books-'+name,'native':list(point),'game':[point.x,point.z,-point.y],'color':'#f0d1a3','candela':power/5,'dayCandela':power/7,'range':12,'mode':'shared'})
        data=bpy.data.lights.new('REVIEW '+name,'POINT');data.energy=power;data.color=(1,.79,.55);data.shadow_soft_size=.36
        obj=bpy.data.objects.new(data.name,data);self.col.objects.link(obj);obj.location=point

def wall(k,name,n,w,lo,hi,openings):
    # Every opening is real: no hidden flat full-wall plane behind glazing/door.
    edges=[-w/2]+[v for x,ow,sill,oh in openings for v in [x-ow/2,x+ow/2]]+[w/2]
    edges=sorted(set(edges))
    for a,b in zip(edges,edges[1:]):
        mid=(a+b)/2;opening=next((q for q in openings if q[0]-q[1]/2<mid<q[0]+q[1]/2),None)
        spans=[(lo,hi)] if opening is None else [(lo,opening[2]),(opening[2]+opening[3],hi)]
        for low,high in spans:
            if high-low>.01:k.box(name+' real masonry infill',(mid,n,(low+high)/2),(b-a,.38,high-low),'plaster',.018,True)
    for x,ow,sill,oh in openings:
        if sill<.1:continue
        k.window(name+' recessed leaded window',(x,n-.20,sill),ow-.06,oh-.04,False)
        k.box(name+' actual glass collision',(x,n,sill+oh/2),(ow,.055,oh),'glass',0,True)
        # Pointed interior tracery supplies the regional gothic vocabulary.
        for side in [-1,1]:k.tube(name+' gothic window ogive',[(x+side*(ow/2-.12),n-.29,sill+oh*.52),(x+side*ow*.24,n-.29,sill+oh*.84),(x,n-.29,sill+oh-.08)],.026,'bronze',6)

def architecture(k):
    k.use('EXTERIOR' if args.version=='books-04' else 'STATIC')
    k.deck('H2 BOOKS broad ground floor',(0,0,.08),14,13,'paving',.24)
    k.box('H2 BOOKS dressed stone foundation',(0,0,-.20),(14.4,13.4,.50),'stone_dark',.045)
    # Sheltered porch, level threshold; the street wall stays at native X18.
    k.deck('H2 BOOKS level public entrance apron',(-2.03,-7.30,.08),4.2,1.6,'paving',.18)
    wall(k,'H2 BOOKS street ground',-6.5,14,0,4.5,[(-5.0,2.15,.65,2.65),(-2.03,2.8,0,3.25),(3.5,4.5,.65,2.65)])
    wall(k,'H2 BOOKS street upper',-6.5,14,4.5,9,[(-4.8,2.3,5.25,2.75),(-.3,2.7,5.25,2.75),(4.3,2.3,5.25,2.75)])
    with k.frame((0,0,0),math.pi):
        wall(k,'H2 BOOKS garden ground',-6.5,14,0,4.5,[(-3.7,2.4,.8,2.5),(2.7,2.4,.8,2.5)])
        wall(k,'H2 BOOKS garden upper',-6.5,14,4.5,9,[(-3.7,2.4,5.3,2.5),(2.7,2.4,5.3,2.5)])
    for side in [-1,1]:
        with k.frame((side*7,0,0),-side*math.pi/2):
            wall(k,'H2 BOOKS side ground',0,13,0,4.5,[(-3.2,2.3,.8,2.5),(2.9,2.3,.8,2.5)])
            wall(k,'H2 BOOKS side upper',0,13,4.5,9,[(-3.2,2.3,5.3,2.5),(2.9,2.3,5.3,2.5)])
    for x in [-6.9,-.1,6.9]:
        k.box('H2 BOOKS exposed oak facade post',(x,-6.73,4.5),(.22,.24,9),'wood_dark',.025)
        for level in [4.5,8.9]:
            k.tube('H2 BOOKS mortised diagonal brace',[(x-.8,-6.74,level-.15),(x,-6.74,level-1.4),(x+.8,-6.74,level-.15)],.065,'wood_dark',8)
    for z in [.25,4.5,9.0]:
        for n in [-6.6,6.6]:k.box('H2 BOOKS weathered projecting cornice',(0,n,z),(14.35,.42,.22),'trim',.025)
        for x in [-7.1,7.1]:k.box('H2 BOOKS side returned cornice',(x,0,z),(.42,13.3,.22),'trim',.025)
    for x in [-6.95,6.95]:
        for n in [-6.58,6.58]:
            k.box('H2 BOOKS corner load-bearing stone shaft',(x,n,4.45),(.48,.48,8.9),'stone',.03,True)
            for j in range(18):k.box('H2 BOOKS alternating cut stone quoin',(x,n,.25+j*.49),(.62,.58,.28),'trim',.014)
    # Physical split floor and ceiling proxies follow the real stairwell void.
    hole=(2.5,6.4,-4.1,3.4)
    for a,b,c,d in [(-6.8,hole[0],-6.3,6.3),(hole[1],6.8,-6.3,6.3),(hole[0],hole[1],-6.3,hole[2]),(hole[0],hole[1],hole[3],6.3)]:
        if b>a and d>c:
            slab=k.deck('H2 BOOKS upper gallery floor around open stairs',((a+b)/2,(c+d)/2,4.58),b-a,d-c,'wood',.22)
            k.record_solid('H2 BOOKS actual upper gallery slab',[v.co for v in slab.data.vertices])
    k.box('H2 BOOKS roof ceiling above both storeys',(0,0,9.02),(14,13,.20),'wood_dark',0,True)
    k.roof('H2 BOOKS deep slated gable',(0,0,9.16),14.8,13.9,3.2,'slate')
    for n in [-6.94,6.94]:
        v=[(-7.4,n,9.16),(7.4,n,9.16),(0,n,12.36)]
        k.mesh('H2 BOOKS real timber-fronted roof gable',v+[(x,y+.12,z) for x,y,z in v],[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],'wood_dark')
    k.torus('H2 BOOKS gable lunar clock bezel',(0,-7.03,10.35),.63,.07,'bronze','Y',40,8)
    k.lathe('H2 BOOKS gable finial',(0,-7.0,12.33),[(.15,0),(.19,.15),(.04,.7),(0,.85)],'bronze',12)
    k.sign('主街故事书馆','取书 · 归档 · 阁楼阅读',(-1.4,-6.98,3.86),9.4,.62)
    # Deep wine canvas canopy with solid scalloped edge and iron anchors.
    k.mesh('H2 BOOKS tailored wine canopy',[(-6,-6.85,3.45),(6,-6.85,3.45),(6,-8.0,3.10),(-6,-8.0,3.10)],[(0,1,2,3)],'cloth')
    for j in range(18):
        x=-5.67+j*.667;k.box('H2 BOOKS stitched scalloped valance',(x,-8.0,2.99),(.64,.06,.25),'cloth',.07)
    for x in [-5.8,5.8]:k.tube('H2 BOOKS wrought canopy bracket',[(x,-6.76,2.7),(x,-7.75,3.04),(x,-6.76,3.35)],.035,'iron',7)
    # Open timber leaves fold clear of the 2.8m route.
    for side in [-1,1]:
        with k.frame((-2.03+side*1.52,-6.35,0),side*math.radians(82)):
            k.box('H2 BOOKS opened framed door leaf',(side*.62,0,1.6),(1.24,.12,3.2),'wood_dark',.04,True)
            for z in [.65,1.55,2.45]:k.box('H2 BOOKS carved door recessed panel',(side*.62,-.075,z),(1.04,.055,.7),'wood',.025)
    for x in [-4.1,.15,5.7]:k.fixture_light('front wall lantern '+str(x),(x,-6.95,2.05),130)
    k.fixture_light('left sign and facade wash',(-5.8,-7.25,4.12),350)
    k.fixture_light('right sign and facade wash',(5.8,-7.25,4.12),350)

def stairs(k):
    k.use('STAIRS')
    k.stairs('H2 BOOKS first fourteen real stair treads',(3.5,-3,.08),1.8,4.5,2.25,14,'wood_dark')
    for j in range(14):k.box('H2 BOOKS first flight low-glow real nosing',(3.5,-3+j*4.5/14+.018,.08+(j+1)*2.25/14+.008),(1.62,.028,.012),'step_glow',.003)
    k.deck('H2 BOOKS 1.8m clear intermediate landing',(4.4,2.4,2.33),3.6,1.8,'wood',.22)
    with k.frame((5.3,1.5,2.33),math.pi):
        k.stairs('H2 BOOKS returning fourteen real stair treads',(0,0,0),1.8,4.5,2.25,14,'wood_dark')
        for j in range(14):k.box('H2 BOOKS return flight low-glow real nosing',(0,j*4.5/14+.018,(j+1)*2.25/14+.008),(1.62,.028,.012),'step_glow',.003)
    k.deck('H2 BOOKS clear second-floor exit landing',(5.3,-3.9,4.58),1.8,1.8,'wood',.22)
    for x in [2.59,6.21]:
        z0=.08 if x<4 else 4.58;z1=2.33
        k.tube('H2 BOOKS continuous graspable stair rail',[(x,-3,z0+1.05),(x,1.5,z1+1.05),(x,3.25,z1+1.05)],.045,'bronze',8,True)
        for j in range(8):
            n=-3+j*4.5/7;z=z0+(z1-z0)*j/7
            k.tube('H2 BOOKS turned stair baluster',[(x,n,z+.08),(x,n,z+1.05)],.032,'wood_dark',7)
    # No invisible slab spans the stairs or their headroom.
    k.tube('H2 BOOKS intermediate landing rear guard',[(2.59,3.25,3.38),(6.21,3.25,3.38)],.045,'bronze',8,True)
    for x in [2.52,6.38]:
        k.tube('H2 BOOKS upper void guard rail',[(x,-4.1 if x<4 else -2.9,5.63),(x,3.35,5.63)],.045,'bronze',8,True)
        for j in range(9):k.tube('H2 BOOKS upper void upright',[(x,-2.9+j*.78,4.58),(x,-2.9+j*.78,5.63)],.03,'wood_dark',7)
    k.tube('H2 BOOKS upper front guard leaves return stair opening',[(2.52,-4.12,5.63),(4.34,-4.12,5.63)],.045,'bronze',8,True)
    k.sign('二层阅读阁','沿楼梯上行 · 原路返回',(4.4,3.27,4.4),3.1,.32)

def furnish(k):
    k.use('STATIC')
    for level in [0,4.5]:
        for n in [-2.5,2.1]:k.pendant('public reading hall lantern '+str(level)+' '+str(n),(-1.5,n,3.50+level),460)
    k.pendant('stair intermediate landing lantern',(4.4,2.45,4.0),400)
    k.box('H2 BOOKS stair lantern anchored transverse beam',(4.4,2.45,4.92),(4.0,.16,.18),'wood_dark',.02,True)
    k.pendant('stair upper landing lantern',(4.7,-3.9,8.0),420)
    for level in [0,4.5]:
        for n in [-2.8,2.1]:
            with k.frame((-6.38,n,.08+level),math.pi/2):k.shelf('H2 BOOKS wall library', (0,0,0),4.1)
        k.fixture_light('reading shelf light '+str(level),(-5.8,.1,3.20+level),200)
    # Pick-up and return stations have separate standing space and a real walk.
    k.table('H2 BOOKS full-size selection table',(-4.3,-1.5,.08),2.6)
    k.table('H2 BOOKS operating archive counter',(-3.8,3.7,.08),3.4)
    k.sign('借阅归档处','选对书卷 · 沿动线送到这里',(-3.8,4.35,2.4),3.4,.34)
    k.fixture_light('archive counter lamp',(-2.6,3.7,1.17),160)
    k.sign('今日委托','潮汐卷 · 星图卷 · 森林卷',(-4.3,-.79,1.65),2.6,.29)
    k.lathe('H2 BOOKS tactile wooden hand-stamp',(-4.3,3.7,1.17),[(.20,0),(.21,.08),(.09,.14),(.09,.33),(.15,.43)],'bronze',20)
    k.box('H2 BOOKS folded archive delivery felt',(-4.3,3.7,1.15),(1.1,.9,.04),'teal',.015)
    # Tickets, handwritten operating board, parcels and return cart establish use.
    k.sign('乐园营业中','开放时间 06:00—24:00 · 借阅请排队',(3.7,-6.9,1.9),3.5,.34)
    for j in range(3):k.box('H2 BOOKS wrapped stock parcel',(-5.6+j*.62,5.6,.30),(.52,.5,.44),'ivory',.035)
    for n in [-5.2,5.25]:
        k.table('H2 BOOKS upstairs reading desk',(-2.4,n,4.58),3.4,1.3)
        k.fixture_light('upper reading lamp '+str(n),(-2.4,n,5.68),220)
        for x in [-3.45,-1.35]:
            k.box('H2 BOOKS upstairs upholstered reading seat',(x,n-.95,5.10),(.72,.66,.16),'teal',.07)
            k.box('H2 BOOKS upstairs chair back',(x,n-1.22,5.57),(.72,.12,.82),'wood_dark',.055)
            for dx in [-.25,.25]:
                for dn in [-.23,.23]:k.tube('H2 BOOKS chair real supporting leg',[(x+dx,n-.95+dn,4.58),(x+dx,n-.95+dn,5.04)],.045,'wood_dark',7)
    for j,color in enumerate(['cloth','blue','teal']):
        p=(-5.05+j*.75,-1.5,1.17);k.use('ITEM_'+str(j),p);k.book('H2 BOOKS full-scale borrowable volume '+str(j),p,color=color,flat=True)
    k.use('RESULT',(-4.3,3.7,1.4));k.torus('H2 BOOKS archive souvenir medal',(-4.3,3.7,1.4),.25,.035,'bronze','Y',32,7)
    k.use('CARRY_TEMPLATE',(0,0,0));k.book('H2 BOOKS unscaled held book',(0,0,0),flat=True)
    k.root['gTemplateOnly']=True
    for obj in k.root.children_recursive:obj.hide_render=True

def room_record(k,world):
    old=next(r for r in world['indoorGamesG']['rooms'] if r['id']==ROOM);r=copy.deepcopy(old)
    r.update(name='主街故事书馆',roomFunction='主街故事书馆：领取书卷、步行归档与阁楼阅读',assetId='common',interiorAssetId='shop-books-h2',centerNative=list(CENTER),width=14,depth=13,height=9,levels=2,yawNative=YAW,doorOffset=-2.03,
             room=game(0,0),console=game(-3.8,3.7),furnitureScale=1,heldPropScale=1,smallShopFloorplan=False,worktopWidthScale=1,worktopCenterLocalX=-3.8,sourcePrefix='H2 BOOKS',userApproved=False,available=False)
    r['fixtures']={'console':game(-3.8,3.7),'source':game(-4.3,-1.5),'output':game(-4.3,3.7),'target':game(-3.8,3.7,1.43),**{'item-'+str(i):game(-5.05+i*.75,-1.5) for i in range(3)}}
    r['npcWorkSockets']=[{'position':game(-4.3,5.1),'yaw':-YAW,'work':'greet'},{'position':game(-2.7,5.1),'yaw':-YAW,'work':'prepare'}];r['npcSocket']=copy.deepcopy(r['npcWorkSockets'][0])
    r['routeNative']=[list(native(-2.03,n)) for n in [-9,-6.5,-4.2]]+[list(native(-1.5,-2.8)),list(native(-1.5,1.9)),list(native(-4.3,2.4))]
    r['verifiedRoute']=[];r['entry']=game(-2.03,-8);r['samples']=[]
    r['stairwellLocal']={'minX':2.5,'maxX':6.4,'minN':-4.1,'maxN':3.4,'levels':2,'storeyHeight':4.5}
    first=[list(native(3.5,-3+4.5*j/14,.08+2.25*j/14)) for j in range(15)]
    landing=[list(native(x,2.4,2.33)) for x in [3.5,4.4,5.3]]+[list(native(5.3,1.5,2.33))]
    second=[list(native(5.3,1.5-4.5*j/14,2.33+2.25*j/14)) for j in range(1,15)]
    r['stairsRoutes']=[first+landing+second+[list(native(5.3,-3.9,4.58))]]
    r['stairApproachNative']=[list(native(-1.5,-2.8)),list(native(-1.5,-4.4)),list(native(3.5,-4.4)),first[0]]
    r['bookCarryRouteNative']=[list(native(-4.3,-2.8)),list(native(-1.5,-2.8)),list(native(-1.5,1.9)),list(native(-4.3,2.4))]
    b=bounds([native(x,n,z) for x in [-6.7,6.7] for n in [-6.2,6.2] for z in [.08,4.36]])
    r['interiorBounds']=gamebounds(b);r['artNodes']={suffix:k.roots[PREFIX+suffix].name for suffix in ['STATIC','RESULT','CARRY_TEMPLATE']}
    r['artNodes'].update({str(i):PREFIX+'ITEM_'+str(i) for i in range(3)});r['artNodes']['TEMPLATE']=PREFIX+'CARRY_TEMPLATE'
    return r

def build():
    assert not (OUT/'editable.blend').exists(),'Preserve existing draft; use a new numbered folder'
    OUT.mkdir(parents=True,exist_ok=True);world=read(FROZEN);k=Shop();architecture(k);stairs(k);furnish(k)
    for image in bpy.data.images:
        if image.source=='FILE' and image.has_data:image.pack()
    source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source))
    # Export excludes source lights, cameras and hidden carry-template rendering flags.
    textures=runtime_textures(k.objects,OUT/'runtime-textures')
    export=OUT/'bookshop-h2.glb';export_batch(k.objects,k.roots,k.col,export,lambda o:o['roomRoot'])
    raw=export.read_bytes();gltf=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')])
    r=room_record(k,world)
    layout={'schemaVersion':1,'id':'shop-books-h2','source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':export.relative_to(ROOT).as_posix(),'runtimeSha256':sha(export),
            'room':r,'rooms':[r],'colliders':k.solids,'walkSurfaces':k.surfaces,'lightMarkers':k.lights,
            'sharedNodes':[n for n in [PREFIX+'EXTERIOR',PREFIX+'STATIC',PREFIX+'STAIRS'] if n in k.roots],'dayNodes':[],'nightNodes':[],
            'animations':[{'node':n} for n in k.roots if n not in [PREFIX+'EXTERIOR',PREFIX+'STATIC',PREFIX+'STAIRS']],
            'triangles':sum(gltf['accessors'][p['indices']]['count']//3 for m in gltf['meshes'] for p in m['primitives']),
            'meshes':len(gltf['meshes']),'sourceObjects':len(k.objects),'textures':textures,'rendered':[],
            'userApproved':False,'runtimeIntegrated':False,'status':'Blender-authored standalone draft; physical/native browser acceptance pending',
            'credits':['Original H2 Blender geometry. Existing licensed entrance-lake-v2 PBR maps reused with original credits retained.','Microsoft YaHei glyph geometry; font files not distributed. Ordinary Blender exporter metadata retained.'],
            'oldFrozenWorldSha256':sha(FROZEN)}
    write(OUT/'layout.json',layout);print('H2_BOOKSHOP_BUILT',json.dumps({'objects':len(k.objects),'triangles':layout['triangles'],'meshes':layout['meshes'],'seconds':time.monotonic()-START}),flush=True)
    migration_patch(layout,world)

def migration_patch(layout,world):
    old=next(r for r in world['indoorGamesG']['rooms'] if r['id']==ROOM)
    def within_old(p):
        return 17.7<=p[0]<=25.1 and 106.2<=p[1]<=113.8 and 3.9<=p[2]<=16.5
    def collider_old(c):
        b=c.get('nativeBounds')
        if not b:
            a=c['gameBounds'];b={'minX':a['minX'],'maxX':a['maxX'],'minN':-a['maxZ'],'maxN':-a['minZ'],'minH':a['minY'],'maxH':a['maxY']}
        mid=[(b['min'+a]+b['max'+a])/2 for a in ['X','N','H']]
        return c.get('roomId')==ROOM or 'E2_shop_BOOKS' in c['id'] or 'main-street-books' in c['id'] or ('w1:interiors-g:' in c['id'] and within_old(mid))
    def surface_old(s):
        points=s.get('nativeVertices')or([s['nativeFoot']]if s.get('nativeFoot')else[])
        return bool(points) and within_old([sum(p[i] for p in points)/len(points) for i in range(3)])
    old_shell=world['common-interiors-g'];old_props=world['interiors-g-common']
    source_inv=read(ROOT/'assets/production/world-v1/interiors-g/source-inventory.json')
    names=[o['name'] for record in source_inv['records'] if 'regions/common/' in record['source'] for o in record['semanticMeshes'] if 'E2_shop_BOOKS' in o['name']]
    resident=copy.deepcopy(next(n for n in world['indoorResidents'] if n['roomId']==ROOM))
    resident['route']=[s['position'] for s in layout['room']['npcWorkSockets']];resident['change']='H2 full-scale shop counter work zone; original complete model and measured radius retained'
    patch={'schemaVersion':1,'id':'spacious-bookshop-h2-01','status':'unapplied; legacy derivative exports, CPU route and actual browser acceptance required',
           'baseWorldSha256':sha(FROZEN),'frozenBuild':world['build'],'worldWritten':False,'newAsset':layout,'roomReplacement':layout['room'],'residentReplacement':resident,
           'removeLegacySourceObjects':{'shellContains':'E2_shop_BOOKS','knownShellSourceNames':names,'furnitureRootPrefix':PREFIX},
           'removeColliderIds':sorted({c['id'] for source in [old_shell,old_props] for c in source.get('colliders',[]) if collider_old(c)}),
           'removeWalkSurfaceIds':sorted({s['id'] for source in [old_shell,old_props] for s in source.get('walkSurfaces',[]) if surface_old(s)}),
           'removeWalkSurfaceRecords':[{'sourceAsset':asset,'surface':s} for asset,source in [('common-interiors-g',old_shell),('interiors-g-common',old_props)] for s in source.get('walkSurfaces',[]) if surface_old(s)],
           'removeWalkSurfaceIdsAreNotUnique':True,
           'surfaceRemovalPolicy':'Match full records or the exact old-books native envelope; never delete other rooms by shared stair/floor id alone.',
           'oldRoom':old,'legacyAssetReplacements':[],
           'synchronize':['whole old common shell asset derivative','old common furnishing asset derivative','room/fixtures/heldPropScale/artNodes','indoorResident route full model','interior destination entry and building marker','old BOOKS wall/floor/ceiling and six unlabelled cabinet colliders','old three-storey stair surfaces and real new void'],
           'originalSources':[{'role':'shell','source':'assets/production/world-v1/interiors-g/shell-derivatives/common/editable.blend','sha256':'0bbd4eb40e9cbc2709d29da1b5b07855bc3bb94ecd7c563568ab1e466c5d8dd8'},
                              {'role':'furnishings','source':'assets/production/world-v1/interiors-g/editable-interiors-g-reviewed.blend','sha256':'8582536cb8c3fb4b70669a5e3cb6332f7f012a93374a7deb2563460645643219'}]}
    prior=ROOT/'assets/production/world-v1/shops-h2/books-02/migration-patch.json'
    if args.version in ['books-03','books-04'] and prior.exists():
        previous=read(prior)
        if previous.get('legacyAssetReplacements'):
            assert all(sha(ROOT/r['runtime'])==r['runtimeSha256'] for r in previous['legacyAssetReplacements'])
            patch['legacyAssetReplacements']=previous['legacyAssetReplacements']
            patch['status']='complete source/export migration candidate; CPU and native browser review pending'
    write(OUT/'migration-patch.json',patch)

def strip_legacy():
    patch=read(OUT/'migration-patch.json');world=read(FROZEN);results=[]
    for old in patch['originalSources']:
        source=ROOT/old['source'];assert sha(source)==old['sha256'];folder=OUT/('legacy-'+old['role']);assert not folder.exists();folder.mkdir()
        bpy.ops.wm.open_mainfile(filepath=str(source));bpy.context.preferences.filepaths.save_version=0
        if old['role']=='shell':
            remove=[o for o in bpy.data.objects if 'E2_shop_BOOKS' in o.name]
        else:
            remove=[o for o in bpy.data.objects if o.name.startswith(PREFIX) or o.get('roomRoot','').startswith(PREFIX)]
        removed=[o.name for o in remove]
        assert len(removed)>20,(old['role'],len(removed))
        for obj in remove:bpy.data.objects.remove(obj,do_unlink=True)
        derived=folder/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(derived))
        if old['role']=='shell':
            objs=[o for o in bpy.data.objects if o.type=='MESH' and o.get('w1_region') and not o.get('w1_library') and not o.get('runtimeBatch')]
            roots={};col=bpy.data.collections.new('H2_OLD_COMMON_WITHOUT_BOOKS');bpy.context.scene.collection.children.link(col)
            for phase in ['shared','day','night']:
                obj=bpy.data.objects.new('G_SHELL_common_'+phase.upper(),None);col.objects.link(obj);roots[phase]=obj
            key=lambda o:next((o.get(k) for k in ['arrivalMode','wildPhase','civicMode','lifePhase'] if o.get(k)),'shared')
            asset='common-interiors-g'
        else:
            selected={r['id'] for r in world['indoorGamesG']['rooms'] if r['regionId']=='common' and r['id']!=ROOM}
            objs=[o for o in bpy.data.objects if o.type=='MESH' and not o.get('gRuntimeExclude') and any(o.get('roomRoot','').startswith('G_ROOM_'+id+'_') for id in selected)]
            roots={o.name:o for o in bpy.data.objects if o.type=='EMPTY' and any(o.name.startswith('G_ROOM_'+id+'_') for id in selected)}
            col=bpy.data.collections.new('H2_OLD_FURNISHINGS_WITHOUT_BOOKS');bpy.context.scene.collection.children.link(col);key=lambda o:o['roomRoot'];asset='interiors-g-common'
        textures=runtime_textures(objs,folder/'runtime-textures');target=folder/(asset+'-without-books.glb');export_batch(objs,roots,col,target,key)
        old_layout=copy.deepcopy(world[asset]);old_layout['source']=derived.relative_to(ROOT).as_posix();old_layout['sourceSha256']=sha(derived)
        old_layout['runtime']=target.relative_to(ROOT).as_posix();old_layout['runtimeSha256']=sha(target)
        remove_colliders=set(patch['removeColliderIds'])
        old_layout['colliders']=[c for c in old_layout.get('colliders',[]) if c['id'] not in remove_colliders]
        removed_surfaces=[r['surface'] for r in patch['removeWalkSurfaceRecords'] if r['sourceAsset']==asset]
        old_layout['walkSurfaces']=[s for s in old_layout.get('walkSurfaces',[]) if s not in removed_surfaces]
        if 'rooms' in old_layout:old_layout['rooms']=[r for r in old_layout['rooms'] if r['id']!=ROOM]
        write(folder/'layout.json',old_layout)
        results.append({'assetId':asset,'layout':old_layout,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'bytes':target.stat().st_size,'removedSourceObjects':removed,'originalSourceSha256':old['sha256'],'sourceUnchanged':sha(source)==old['sha256']})
        print('H2_LEGACY_DERIVED',asset,len(removed),flush=True)
    patch['legacyAssetReplacements']=results;patch['status']='complete source/export migration candidate; CPU routes and native browser review pending';write(OUT/'migration-patch.json',patch)

def render():
    layout=read(OUT/'layout.json');assert sha(ROOT/layout['source'])==layout['sourceSha256']
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));scene=bpy.context.scene
    scene.render.engine='CYCLES';scene.cycles.samples=args.samples;scene.cycles.use_denoising=True
    scene.render.resolution_x=960;scene.render.resolution_y=640;scene.render.resolution_percentage=100
    scene.render.use_persistent_data=True;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX'
    if args.gpu:
        pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
        for d in pref.devices:d.use=d.type!='CPU'
        scene.cycles.device='GPU'
    scene.world=bpy.data.worlds.new('H2_BOOKS_ACTUAL_SOURCE_REVIEW');scene.world.use_nodes=True;bg=scene.world.node_tree.nodes.get('Background')
    sun_data=bpy.data.lights.new('H2_BOOKS_REVIEW_SUN','SUN');sun=bpy.data.objects.new(sun_data.name,sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.48,-.4,-.55);sun_data.angle=.1
    data=bpy.data.cameras.new('H2_BOOKS_SOURCE_CAMERA');camera=bpy.data.objects.new(data.name,data);scene.collection.objects.link(camera);scene.camera=camera
    views={'front':((-13,-22,9),(0,-3,4.9),40),'inside':((-1.5,-5.8,1.72),(-1.5,2.2,1.9),20),'stairs':((.0,-5.8,1.72),(4.4,.6,3.0),22),'upper':((-1.8,-2.8,6.3),(-3,4,6.1),22)}
    for label in args.views.split(','):
        if time.monotonic()-START>args.max_seconds:
            print('H2_RENDER_BUDGET_STOP',label,flush=True);break
        view,mode=label.rsplit('-',1);cam,target,lens=views[view];camera.location=native(*cam);focus=native(*target)
        camera.rotation_euler=(focus-camera.location).to_track_quat('-Z','Y').to_euler();data.lens=lens
        night=mode=='night';bg.inputs['Color'].default_value=(.025,.04,.085,1) if night else(.42,.52,.65,1);bg.inputs['Strength'].default_value=.22 if night else .65
        sun_data.energy=.15 if night else 2.0;sun_data.color=(.38,.52,1) if night else(1,.88,.72)
        destination=OUT/(label+'.png');scene.render.filepath=str(destination);bpy.ops.render.render(write_still=True)
        layout['rendered']=[r for r in layout['rendered'] if r['view']!=label]
        layout['rendered'].append({'view':label,'file':destination.relative_to(ROOT).as_posix(),'sha256':sha(destination),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True,'scope':'Actual isolated building source; not runtime capture or user approval'})
        write(OUT/'layout.json',layout);print('H2_SOURCE_VIEW',label,time.monotonic()-START,flush=True)

if args.build:build()
if args.strip_legacy:strip_legacy()
if args.render or args.render_only:render()
