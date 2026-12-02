"""Blender 5.2 isolated paving fabrication. Requires Shapely 2.1.2 for authoring only."""
from pathlib import Path
import sys, os, tempfile, math, random, json
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon
sys.path.insert(0,str(Path(tempfile.gettempdir())/'507-Art002-ShapelyAuthor'))
from shapely import constrained_delaunay_triangles
from shapely.geometry import Point, box, Polygon
from shapely.geometry.polygon import orient

OUT=Path(__file__).resolve().parent
MAP=OUT/'maps'
H=4.064
FLOOR=-.034
rng=random.Random(50702)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system='METRIC'
bpy.context.preferences.filepaths.save_version=0
hole=Point(0,0).buffer(6,quad_segs=64)
collar=Point(0,0).buffer(9,quad_segs=64)
court=box(-20,-15,20,15)
samples={}
stats={}
scheme_a='granite_tile_03'
scheme_b='slab_tiles'

def surf(role,asset):
    m=bpy.data.materials.new('Pave_'+role)
    m.use_nodes=True; m.use_backface_culling=True
    nt=m.node_tree; bs=nt.nodes.get('Principled BSDF')
    def tex(channel,extension,space):
        img=bpy.data.images.load(str(MAP/(asset+'-'+channel+'.'+extension)),check_existing=True)
        img.colorspace_settings.name=space
        img.pack()
        node=nt.nodes.new('ShaderNodeTexImage')
        node.image=img;node.label=channel;node.name=channel
        return node
    al=tex('base','jpg','sRGB')
    nt.links.new(al.outputs['Color'],bs.inputs['Base Color'])
    normal=tex('normal','png','Non-Color')
    n=nt.nodes.new('ShaderNodeNormalMap');n.inputs['Strength'].default_value=.42
    nt.links.new(normal.outputs['Color'],n.inputs['Color'])
    nt.links.new(n.outputs['Normal'],bs.inputs['Normal'])
    orm=tex('orm','png','Non-Color')
    sep=nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(orm.outputs['Color'],sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'],bs.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'],bs.inputs['Metallic'])
    # Using the glTF-recognized COLOR x image multiply keeps Blender and the renderer consistent.
    vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='StoneGrade'
    mix=nt.nodes.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1
    nt.links.new(al.outputs[0],mix.inputs[1]);nt.links.new(vc.outputs[0],mix.inputs[2])
    nt.links.new(mix.outputs[0],bs.inputs['Base Color'])
    return m

roles=['Field','Trim','Curb','Step','Transition','Joint']
mats={role:surf(role,scheme_a) for role in roles if role!='Joint'}
joint=bpy.data.materials.new('Pave_Joint');joint.use_nodes=True
joint.use_backface_culling=True
bs=joint.node_tree.nodes.get('Principled BSDF')
bs.inputs['Base Color'].default_value=(.11,.092,.074,1)
bs.inputs['Roughness'].default_value=.93
mats['Joint']=joint

class Batch:
    def __init__(self): self.v=[];self.f=[];self.uv=[];self.col=[];self.count=0
    def add(self,points,faces,uvfunc,color):
        start=len(self.v); self.v.extend((x,y-49,H+z) for x,y,z in points)
        for f,axis,side in faces:
            self.f.append(tuple(start+i for i in f))
            self.uv.extend(uvfunc(points[i],axis,side) for i in f)
        self.col.extend([color]*len(points));self.count+=1

def batch(name):
    if name not in samples:samples[name]=Batch()
    return samples[name]

def tess(points):
    # Local xy, independent of the world-space translation.
    if len(points)==3:return [(0,1,2)]
    if len(points)==4 and Polygon(points).equals(Polygon(points).convex_hull):return [(0,1,2),(0,2,3)]
    return tessellate_polygon([[Vector((x,y,0)) for x,y in points]])

def prism(poly,name,top=0,bottom=FLOOR,bevel=.004,tone=(1,1,1),space=1.802):
    if poly.is_empty or poly.area<.0009:return
    if poly.geom_type!='Polygon':
        for part in poly.geoms:
            if part.geom_type=='Polygon':prism(part,name,top,bottom,bevel,tone,space)
        return
    poly=orient(poly.simplify(.0003,preserve_topology=True),sign=1)
    a=list(poly.exterior.coords)[:-1]; cnt=len(a)
    if cnt<3:return
    if top<bottom+.004:raise RuntimeError(name)
    b=[]
    for i,(x,y) in enumerate(a):
        prev=a[(i-1)%cnt];nex=a[(i+1)%cnt]
        dx=x-prev[0];dy=y-prev[1];l1=math.hypot(dx,dy)
        ex=nex[0]-x;ey=nex[1]-y;l2=math.hypot(ex,ey)
        n1=(-dy/l1,dx/l1);n2=(-ey/l2,ex/l2)
        den=max(.15,1+n1[0]*n2[0]+n1[1]*n2[1])
        dd=min(bevel,.13*min(l1,l2))
        b.append((x+dd*(n1[0]+n2[0])/den,y+dd*(n1[1]+n2[1])/den))
    if not Polygon(b).is_valid or Polygon(b).area<.0002:
        return
    pts=[(x,y,bottom) for x,y in a]+[(x,y,top-bevel) for x,y in a]+[(x,y,top) for x,y in b]
    faces=[]
    for tri in tess(a):faces.append((tuple(reversed(tri)),'top',None))
    for tri in tess(b):faces.append((tuple(2*cnt+i for i in tri),'top',None))
    for i in range(cnt):
        j=(i+1)%cnt
        dx=a[j][0]-a[i][0];dy=a[j][1]-a[i][1];length=math.hypot(dx,dy)
        side=(dx/length,dy/length)
        faces.append(((i,j,j+cnt,i+cnt),'side',side))
        faces.append(((cnt+i,cnt+j,2*cnt+j,2*cnt+i),'bevel',side))
    off=(rng.random()*17,rng.random()*17);ang=rng.randrange(4)*math.pi*.5
    co,si=math.cos(ang),math.sin(ang)
    def uv(p,axis,side):
        x,y,z=p
        if axis=='side': return (off[0]+(x*side[0]+y*side[1])/space,off[1]+z/space)
        return (off[0]+(x*co-y*si)/space,off[1]+(x*si+y*co)/space)
    # Individual quarry blocks vary subtly in value and temperature, independent of each source atlas.
    warmth=rng.uniform(-.025,.025);v=rng.uniform(.84,1.0)
    col=tuple(min(1,max(.035,t*(v+warmth*(1-k)))) for k,t in enumerate(tone))+(1,)
    batch(name).add(pts,faces,uv,col)
def shaped(p,name,**opts):
    footprint=p.buffer(-.0032,join_style='mitre')
    prism(footprint,name,**opts)
def rows(region,name,width,depth,tone=(1,1,1),rotated=False):
    a=min(region.bounds)-2*width;b=max(region.bounds)+2*width
    y=math.floor(a/depth)*depth
    while y<b:
        x=a-rng.uniform(.2,.85)*width
        while x<b:
            length=width*rng.choice([.78,.94,1.0,1.12,1.23])
            cell=box(y,x,y+depth,x+length) if rotated else box(x,y,x+length,y+depth)
            shape=region.intersection(cell)
            if not shape.is_empty:
                shaped(shape,name,top=rng.uniform(-.0015,.0015),tone=tone)
            x+=length
        y+=depth

# Lower landing and two small rises form a lateral junction mock-up on the west. The axial route is flush.
west=box(-20,-1.9,-18.55,1.9)
region=box(-19.48,-14.65,19.48,14.65).difference(collar).difference(west)
for left,right,role,color in [(-20,-6.36,'Field',(.97,.98,1)),(-6.36,-6.04,'Trim',(.80,.73,.62)),
                              (-6.04,-5.91,'Trim',(.31,.32,.34)),(-5.91,5.91,'Field',(1,.98,.96)),
                              (5.91,6.04,'Trim',(.31,.32,.34)),(6.04,6.36,'Trim',(.80,.73,.62)),(6.36,20,'Field',(.97,.98,1))]:
    sub=region.intersection(box(left,-16,right,16))
    rows(sub,role,1.00 if role=='Field' else .77,.59 if role=='Field' else .68,color,rotated=(left>=6.36 or right<=-6.36))

def arcband(inside,outside,count,offset,tone,role,top,bevel=.004):
    ring=Point(0,0).buffer(outside,quad_segs=64).difference(Point(0,0).buffer(inside,quad_segs=64))
    for i in range(count):
        a=(i+offset)*math.tau/count;b=(i+1+offset)*math.tau/count
        sector=Polygon([(0,0),(30*math.cos(a),30*math.sin(a)),(30*math.cos(b),30*math.sin(b))])
        shaped(ring.intersection(sector),role,top=top+rng.uniform(-.0006,.0006),bevel=bevel,tone=tone)
for inside,outside,n,off,colour,role,height in [
 (6,6.15,64,0,(1,.98,.91),'Curb',.06),(6.15,6.41,70,.5,(.40,.42,.45),'Trim',.001),
 (6.41,7.04,58,.4,(.92,.93,.93),'Trim',.001),(7.04,7.71,66,0,(.97,.94,.86),'Trim',.001),
 (7.71,8.40,74,.5,(.94,.95,.95),'Trim',.001),(8.40,8.55,78,.25,(.39,.41,.44),'Trim',.001),
 (8.55,9.0,84,.5,(1,.96,.88),'Trim',.001)]:
    arcband(inside,outside,n,off,colour,role,height)
# Perimeter transition strip and raised 15 cm edging, with openings by the axial and lateral routes.
perimeter=court.difference(box(-19.48,-14.65,19.48,14.65)).difference(west)
border=court.difference(box(-19.85,-14.85,19.85,14.85))
openings=box(-7.0,-16,7.0,16).union(box(-21,-1.9,21,1.9))
raised=border.difference(openings)
rows(perimeter.difference(raised),'Transition',.32,.24,(.58,.55,.49))
for y0 in (-15,14.85):
    for x0 in range(-20,20):
        s=raised.intersection(box(x0,y0,x0+1,y0+.15))
        shaped(s,'Curb',top=.06,tone=(.96,.94,.89))
for x0 in (-20,19.85):
    for k in range(30):
        y=-14.85+k
        s=raised.intersection(box(x0,y,x0+.15,min(y+1,14.85)))
        shaped(s,'Curb',top=.06,tone=(.96,.94,.89))
for k,(x0,x1,h) in enumerate([(-20,-19.50,-.24),(-19.50,-19.03,-.12),(-19.03,-18.55,0)]):
    for i in range(4):
        shaped(box(x0,-1.9+i*.95,x1,-1.9+(i+1)*.95),'Step',top=h,bottom=-.30,bevel=.008,tone=(.96,.92,.85))

# One closed bed, with an actual opening for the flowerbed and a lowered extension below the stairs.
def bed():
    bottom=-.41
    low=-.30015
    high=FLOOR-.00015
    outside=court.difference(hole).difference(west)
    index={};pts=[];faces=[]
    def at(x,y,z):
        key=(x,y,z)
        if key not in index:
            index[key]=len(pts);pts.append(key)
        return index[key]
    for poly,top in [(outside,high),(west,low)]:
        for tri in constrained_delaunay_triangles(poly).geoms:
            c=list(orient(tri,sign=1).exterior.coords)[:-1]
            faces.append((tuple(at(x,y,top) for x,y in c),'top',None))
            faces.append((tuple(at(x,y,bottom) for x,y in reversed(c)),'top',None))
        pp=orient(poly,sign=1)
        for ring in [pp.exterior,*pp.interiors]:
            for (x,y),(u,v) in zip(ring.coords,list(ring.coords)[1:]):
                mid=Point((x+u)*.5,(y+v)*.5)
                shared=outside.boundary.distance(mid)<.000001 and west.boundary.distance(mid)<.000001
                levels=([low,high] if top==high else []) if shared else ([bottom,low,high] if top==high else [bottom,low])
                d=math.hypot(u-x,v-y)
                for lo,hi in zip(levels,levels[1:]):
                    faces.append(((at(x,y,lo),at(u,v,lo),at(u,v,hi),at(x,y,hi)),'side',((u-x)/d,(v-y)/d)))
    batch('Joint').add(pts,faces,lambda pt,axis,side: (pt[0],pt[1]) if axis=='top' else (pt[0]*side[0]+pt[1]*side[1],pt[2]),(1,1,1,1))
bed()

for role in roles:
    s=samples[role];mesh=bpy.data.meshes.new('Joined '+role);mesh.from_pydata(s.v,[],s.f);mesh.update()
    ob=bpy.data.objects.new('Court '+role,mesh);bpy.context.collection.objects.link(ob)
    mesh.materials.append(mats[role]);uv=mesh.uv_layers.new(name='Metric quarry')
    uv.uv.foreach_set('vector',[e for pair in s.uv for e in pair])
    ca=mesh.color_attributes.new(name='StoneGrade',type='BYTE_COLOR',domain='POINT')
    ca.data.foreach_set('color',[e for rgba in s.col for e in rgba]);mesh.color_attributes.active_color=ca
    mesh.calc_loop_triangles();stats[role]={'modules':s.count,'triangles':len(mesh.loop_triangles),'vertices':len(mesh.vertices)}
    ob['usage']='isolated material sample'; ob['course_count']=s.count
    if role=='Field':mainob=ob

def export(name):
    bpy.ops.export_scene.gltf(filepath=str(OUT/name),export_format='GLB',export_vertex_color='ACTIVE',
            export_meshopt_compression_enable=True,export_meshopt_extension='EXT_meshopt_compression',
            export_yup=True,export_image_format='AUTO',export_cameras=False,export_lights=False,
            export_animations=False,export_tangents=False,export_extras=True)
# Store B as editable alternative in the packed master while leaving A selected on actual geometry.
alt=surf('Field_Slate',scheme_b);alt.use_fake_user=True
bpy.context.scene['footprint']='Three.js X -20..20 ; Z 34..64 ; Y 4.064. Flowerbed void at 0,49 ; R=6 metres.'
bpy.context.scene['comparison']='A uses granite. For B assign Pave_Field_Slate to Court Field and scale its UV by 1.802/2.37.'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'paving.blend'),compress=True)
export('paving.glb')
mainob.data.materials[0]=alt
uv=mainob.data.uv_layers.active
for el in uv.uv: el.vector*=1.802/2.370
export('paving-b.glb')
(OUT/'geometry.json').write_text(json.dumps({'metres':True,'courtBoundsXZ':[-20,34,20,64],'floorY':H,'voidR':6,'ringOuterR':9,
    'axialThroughGapsM':14,'jointNominalM':.0064,'curbWidthM':.15,'curbHeightM':.06,
    'stepJunctionXZ':[-20,47.1,-18.55,50.9],'stepFinishY':[H-.24,H-.12,H],
    'dailyDryYVariationM':.0015,'geometry':stats},indent=2),encoding='utf8')
