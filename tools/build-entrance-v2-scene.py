"""Actual Blender entrance/lake V2 look development; no live game integration."""
import bpy,math,random,json,argparse,sys,hashlib
from pathlib import Path
from mathutils import Vector,Matrix
sys.path.insert(0,str(Path(__file__).resolve().parent))
import entrance_v2_common as C
from entrance_v2_cabin_glass import refine_cabin_glass

parser=argparse.ArgumentParser();parser.add_argument('--samples',type=int,default=96);parser.add_argument('--width',type=int,default=1920);parser.add_argument('--views',default='entrance,lakeshore,gate-close,street-close,overview');parser.add_argument('--assemble-only',action='store_true');parser.add_argument('--draft',action='store_true')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
OUT=C.OUT;R=random.Random(131107);assets=C.reset('ENTRANCE_LAKE_V2_EDITABLE')
scene=bpy.context.scene;scene.name='E2_DAY';scene.frame_set(1)
packs=[]
for part in ['architecture','landscape','rides']:
    path=OUT/'packs'/(part+'.blend');assert path.exists(),path
    name='ASSET_E2_'+part.upper()
    with bpy.data.libraries.load(str(path),link=False)as(source,dest):
        assert name in source.collections,(path,source.collections);dest.collections=[name]
    assets.children.link(dest.collections[0]);packs.append({'part':part,'path':path.relative_to(C.ROOT).as_posix(),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
botanical_path=OUT/'packs/botanicals.blend'
if botanical_path.exists():
    with bpy.data.libraries.load(str(botanical_path),link=False)as(source,dest):dest.collections=['ASSET_E2_BOTANICALS']
    assets.children.link(dest.collections[0]);packs.append({'part':'licensed-botanicals','path':botanical_path.relative_to(C.ROOT).as_posix(),'sha256':hashlib.sha256(botanical_path.read_bytes()).hexdigest()})
    for obj in list(assets.all_objects):
        if obj and obj.type=='MESH'and'Hydrangea individual curved four petal florets'in obj.data.name:
            ancestors=[];parent=obj.parent
            while parent:ancestors.append(parent.name.lower());parent=parent.parent
            if any(any(key in name for key in ['hero foreground flower urn','ticket forecourt inner','ticket forecourt outer'])for name in ancestors):obj.hide_render=True
    # Art-direct each instance at its own root; keep source meshes and packs intact.
    for obj in list(assets.all_objects):
        if not obj:continue
        if obj.get('composition_role')=='upper frame autumn canopy; roots outside ticket house':obj.location=(math.copysign(12.5,obj.location.x),-3.8,0)
        if obj.get('composition_role')=='far-shore-fir':
            obj.scale*=1.45
            if obj.name.split('.')[0].endswith(('_243','_245','_247')):obj.location.y+=3
    bpy.context.view_layer.update()
    prototype=bpy.data.objects.get('E2_BOTANICAL_FRONT_URN_LEFT')
    if prototype:
        pieces=[obj for obj in prototype.children if obj.type=='MESH'];assert pieces,'Real flower prototype must not be empty'
        urns=[obj for obj in list(assets.all_objects)if obj and obj.type=='EMPTY'and'E2 moulded limestone flower urn'in obj.name and('East lakefront flower urn'in obj.name or'West lakefront flower urn'in obj.name or'Stone bank raised flowering urn'in obj.name)]
        for urn in urns:
            for old in list(urn.children_recursive):
                if old.type=='EMPTY'and'E2 flowering hydrangea'in old.name:
                    for child in list(old.children_recursive):child.hide_render=True
            replanted=bpy.data.objects.new('Actual photographed plants in '+urn.name,None);assets.objects.link(replanted);replanted.matrix_world=urn.matrix_world@Matrix.Translation((0,0,1.07))@Matrix.Scale(1/1.08,4)
            for original in pieces:
                plant=original.copy();plant.data=original.data;assets.objects.link(plant);plant.parent=replanted;plant.matrix_parent_inverse=Matrix.Identity(4);plant.location=original.location-Vector((-7.7,-5.5,1.1556));plant.rotation_euler=original.rotation_euler.copy();plant.scale=original.scale.copy()
            replanted['licensed_plant_source']='Poly Haven periwinkle/fern/shrub; see third-party/sources.json'
wheel=bpy.data.objects.get('ride-ferris')
if wheel:wheel.location+=Vector((16,6,0))
manor=bpy.data.objects.get('E2_MANOR_ASYMMETRIC')
if manor:manor.location.x+=11;manor.rotation_euler.z-=.05
M=C.make_materials(prefer_baked=True)
for obj in list(assets.all_objects):
    if obj and obj.type=='MESH':
        for i,material in enumerate(obj.data.materials):
            key=material.get('e2_key')if material else None
            if key in M:obj.data.materials[i]=M[key]
cabin_glass=refine_cabin_glass(assets)
ground=bpy.data.collections.new('ASSET_E2_TERRAIN_WATER_PATHS');assets.children.link(ground)

def mesh(name,verts,faces,material,collection=ground,smooth=False):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update();data.materials.append(material)
    obj=bpy.data.objects.new(name,data);collection.objects.link(obj)
    for poly in data.polygons:poly.use_smooth=smooth
    C.uv_project(obj,2.4 if material==M['paving'] else 2);obj['authoring']='Blender';return obj

def box(name,center,size,material,collection=ground,bevel=0):
    x,y,z=center;a,b,c=[v/2 for v in size];v=[(x+i*a,y+j*b,z+k*c)for i,j,k in[(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
    if material==M['paving']:
        return mesh(name,[(x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)],[(0,1,2,3)],material,collection,True)
    o=mesh(name,v,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],material,collection)
    if bevel:q=o.modifiers.new('Hand softened edge','BEVEL');q.width=bevel;q.segments=2
    return o

def ring_surface(name,radii,mat,height):
    v=[];f=[];n=192
    for rx,ry in radii:
        for j in range(n):a=j/n*math.tau;v.append((rx*math.cos(a),56+ry*math.sin(a),height))
    for i in range(len(radii)-1):
        for j in range(n):a=i*n+j;b=i*n+(j+1)%n;f.append((a,a+n,b+n,b))
    return mesh(name,v,f,mat)

# A real sculpted land mesh has a lake opening. There is no blue disc on a plane.
verts=[];faces=[];segments=160
for row in range(28):
    t=row/27
    for j in range(segments):
        a=j/segments*math.tau;rx=25.55+82*t;ry=20.55+90*t;x=rx*math.cos(a);y=56+ry*math.sin(a)
        fade=max(0,min(1,(t-.55)/.4));h=-.09+fade*(2+2*math.sin(a*5)**2+.7*math.cos(a*11))
        verts.append((x,y,h))
for row in range(27):
    for j in range(segments):a=row*segments+j;b=row*segments+(j+1)%segments;faces.append((a,a+segments,b+segments,b))
mesh('Sculpted soil annulus and park edge',verts,faces,M['soil'],smooth=True)
ring_surface('Stone promenade following the lake',[(25.5,20.5),(29.3,24.3)],M['paving'],.035)
box('Spacious central entry promenade',(0,10,.015),(12,56,.10),M['paving'],bevel=.02)
box('Arrival fan before ticket gate',(0,-9,.012),(27,18,.10),M['paving'],bevel=.03)
for side in[-1,1]:
    for j in range(35):box('Individual street curb %s %s'%(side,j),(side*6.12,-16+j*1.54,.14),(.28,1.48,.28),M['trim'],bevel=.027)
    box('Connection to ride plaza',(side*22,29,.02),(32,6,.1),M['paving'],bevel=.02)
    # Continuous load-bearing slabs close the soil strip between road and shops.
    # Their solid bottom reaches below the sculpted soil; this is not a decal.
    for j in range(32):
        step=(34-5.1)/32
        slab=box('Continuous shop sidewalk %s slab %s'%(side,j),(side*7.4,5.1+(j+.5)*step,.015),(2.30,step-.006,.31),M['trim'],bevel=.009)
        slab['walking_surface_z']=.17;slab['underside_z']=-.14
    for end in ['arrival','lake']:
        y0,y1=(4.6,5.1)if end=='arrival'else(34,35)
        z0,z1=(.065,.17)if end=='arrival'else(.17,.065)
        x0,x1=side*7.4-1.15,side*7.4+1.15
        rv=[(x0,y0,-.14),(x1,y0,-.14),(x1,y1,-.14),(x0,y1,-.14),(x0,y0,z0),(x1,y0,z0),(x1,y1,z1),(x0,y1,z1)]
        ramp=mesh('Shop sidewalk solid slope %s %s'%(side,end),rv,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],M['trim'])
        ramp['walking_transition']='Continuous solid ramp to shared promenade; offline geometry only'
box('Manor approach beyond far shore',(2,87,.025),(13,19,.11),M['paving'],bevel=.02)
box('Manor forecourt',(2,85,.03),(31,11,.12),M['paving'],bevel=.02)

# Lake basin, exposed shallow margins and a physically lit reflective surface.
v=[(0,56,-5.6)];f=[];n=192
for i in range(1,13):
    t=i/12
    for j in range(n):
        a=j/n*math.tau;v.append((25.5*t*math.cos(a),56+20.5*t*math.sin(a),-5.6+5.15*t**3))
for j in range(n):f.append((0,1+j,1+(j+1)%n))
for i in range(11):
    for j in range(n):a=1+i*n+j;b=1+i*n+(j+1)%n;f.append((a,a+n,b+n,b))
mesh('Sloping actual lake basin',v,f,M['soil'],smooth=True)
water=C.pbr('E2_WATER_actual_lake',(.012,.055,.062),.12)
bs=water.node_tree.nodes.get('Principled BSDF');bs.inputs['Transmission Weight'].default_value=.78;bs.inputs['IOR'].default_value=1.333
noise=water.node_tree.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=8;noise.inputs['Detail'].default_value=3
bump=water.node_tree.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.12;bump.inputs['Distance'].default_value=.045;water.node_tree.links.new(noise.outputs['Fac'],bump.inputs['Height']);water.node_tree.links.new(bump.outputs['Normal'],bs.inputs['Normal'])
v=[(0,56,-.35)];f=[]
for i in range(1,37):
    t=i/36
    for j in range(n):
        a=j/n*math.tau;x=25.25*t*math.cos(a);y=56+20.25*t*math.sin(a);v.append((x,y,-.35+.012*math.sin(x*2.1+y*.6)+.006*math.cos(y*3.2-x*.7)))
for j in range(n):f.append((0,j+1,(j+1)%n+1))
for i in range(35):
    for j in range(n):a=1+i*n+j;b=1+i*n+(j+1)%n;f.append((a,a+n,b+n,b))
mesh('Lake water real wave geometry',v,f,water,smooth=True)

# Photo-derived cobbles retain their real irregular relief rather than a grid of boxes.
height=bpy.data.images.load(str(C.TEXDIR/'paving-height.jpg'),check_existing=True);height.colorspace_settings.name='Non-Color'
height_tex=bpy.data.textures.new('E2_CC0_cobble_actual_height','IMAGE');height_tex.image=height
for obj in list(ground.objects):
    if obj.type=='MESH'and obj.data.materials and obj.data.materials[0]==M['paving']:
        sub=obj.modifiers.new('Sufficient surface sampling for actual paving relief','SUBSURF');sub.subdivision_type='SIMPLE';sub.levels=8 if len(obj.data.polygons)==1 else 3;sub.render_levels=sub.levels
        dis=obj.modifiers.new('Real CC0 cobble displacement metres','DISPLACE');dis.texture=height_tex;dis.texture_coords='UV';dis.strength=.045;dis.mid_level=.5;obj['displacement_metres']=.045
bs_paving=M['paving'].node_tree.nodes.get('Principled BSDF');bs_paving.inputs['Coat Weight'].default_value=.2;bs_paving.inputs['Coat Roughness'].default_value=.22

# Curled fallen maple leaves are real shared geometry on the promenade.
# Scatter mostly at the edges, leaving the centre usable for gatherings.
leaf_collection=bpy.data.collections.new('E2_AUTHORED_FALLEN_LEAVES');assets.children.link(leaf_collection)
outline=[(0,-.065),(-.036,-.034),(-.09,-.024),(-.06,.012),(-.10,.045),(-.032,.041),(0,.11),(.032,.041),(.10,.045),(.06,.012),(.09,-.024),(.036,-.034)]
leaf_templates=[]
for variant,key in enumerate(['leaf_rust','leaf_gold','leaf_rust','bark']):
    lv=[(0,.015,.009)]+[(x,y,.002+.008*(abs(x)/.1)**2+.004*math.sin(j+variant))for j,(x,y)in enumerate(outline)]
    lf=[(0,1+(j+1)%len(outline),1+j)for j in range(len(outline))]
    lv.extend([(-.0015,-.09,0),(.0015,-.09,0),(.0015,.04,.01),(-.0015,.04,.01)]);lf.append((13,14,15,16))
    template=mesh('Original curled maple leaf template '+str(variant),lv,lf,M[key],leaf_collection,True)
    shell=template.modifiers.new('Leaf physical thickness','SOLIDIFY');shell.thickness=.0005
    leaf_templates.append(template)
for i in range(420):
    template=leaf_templates[i%len(leaf_templates)]
    leaf=template if i<4 else template.copy()
    if i>=4:leaf.data=template.data;leaf_collection.objects.link(leaf)
    apron=i<180
    x=R.uniform(-12.7,12.7)if apron else R.choice([-1,1])*R.uniform(4.9,5.9)
    y=R.uniform(-16,-1.5)if apron else R.uniform(.3,31.5)
    leaf.location=(x,y,.094);leaf.rotation_euler=(R.uniform(-.08,.08),R.uniform(-.08,.08),R.uniform(0,math.tau));leaf.scale=(R.uniform(.65,1.25),)*3
    leaf['authoring']='Blender original folded leaf geometry; shared instances'

# Native authored sky and terrain around the park, not composited concept art.
backdrop=bpy.data.collections.new('E2_Preview_Hills');assets.children.link(backdrop)
v=[];f=[];nx,ny=64,30
for j in range(ny):
    y=118+j*5
    for i in range(nx):
        x=-155+i*5;h=2+11*math.exp(-((x+58)/35)**2)*math.sin((y-110)/60)**2+8*math.exp(-((x-65)/52)**2)*math.sin((y-100)/70)**2
        v.append((x,y,h))
for j in range(ny-1):
    for i in range(nx-1):a=j*nx+i;f.append((a,a+1,a+1+nx,a+nx))
mesh('Distant natural ridge',v,f,M['soil'],backdrop,True)

# Reuse the existing authored test skeleton solely as a scale/occupancy reference.
actor_path=C.ROOT/'assets/production/skeleton-v1/editable.blend'
with bpy.data.libraries.load(str(actor_path),link=False)as(source,dest):dest.collections=['ASSET_SKELETON_SOLDIER']
actor_template=dest.collections[0]
charcoal_cloth=C.pbr('E2_Scale_visitor_charcoal_cloth',(.025,.029,.032),.95)
hat_cloth=C.pbr('E2_Scale_visitor_hat_felt',(.025,.019,.016),.93)
for name,pos,angle in [('Visitor walking in',(1.3,4,.10),0),('Companion entering',(-1.5,5,.10),.15),('Ticket clerk left',(-10,-.2,.26),math.pi),('Ticket clerk right',(10,-.2,.26),math.pi),('Lakeshore guest',(12,34,.10),-.5),('Manor scale guest',(14,81,.1),math.pi)]:
    obj=bpy.data.objects.new(name,None);obj.instance_type='COLLECTION';obj.instance_collection=actor_template;obj.location=pos;obj.rotation_euler.z=angle;assets.objects.link(obj);obj['scope']='existing authored skeleton test character; not a new approved character'
    cv=[];cf=[]
    for row in range(13):
        t=row/12;r=.24+.17*t;z=1.50-1.17*t
        for j in range(25):
            a=(-1.9+j/24*3.8);fold=.018*math.sin(a*9)*(t+.3);cv.append(((r+fold)*math.sin(a),-(r+fold)*math.cos(a)-.03,z+.02*math.cos(a*4)*t))
    for row in range(12):
        for j in range(24):a=row*25+j;cf.append((a,a+1,a+26,a+25))
    cape=mesh(name+' authored folded scale cloak',cv,cf,M['cloth']if'Companion'in name else charcoal_cloth,assets,True);cape.parent=obj
    solid=cape.modifiers.new('Actual cloth hem thickness','SOLIDIFY');solid.thickness=.008
    profile=[(.27,1.95),(.28,1.97),(.16,1.99),(.15,2.20),(.17,2.25),(0,2.25)];hv=[];hf=[]
    for r,z in profile:
        for j in range(40):a=j/40*math.tau;hv.append((r*math.cos(a),r*math.sin(a),z))
    for row in range(len(profile)-1):
        for j in range(40):a=row*40+j;b=row*40+(j+1)%40;hf.append((a,b,b+40,a+40))
    hat=mesh(name+' original felt top hat',hv,hf,hat_cloth,assets,True);hat.parent=obj

# A real posed test passenger is parented to the authored hip anchor, not painted in.
bpy.context.view_layer.update();passenger_heads=[];seat=bpy.data.objects.get('seat-ferris-00')
if seat:
    passenger_root=bpy.data.objects.new('E2_Ferris_actual_seated_test_passenger',None);assets.objects.link(passenger_root);passenger_root.parent=seat;passenger_root.location=(0,0,-.94);passenger_root.rotation_euler.z=0
    copies={}
    for original in actor_template.all_objects:
        obj=original.copy();obj.name='E2_PASSENGER_'+original.name
        if original.data:obj.data=original.data
        assets.objects.link(obj);copies[original]=obj
    for original,obj in copies.items():
        obj.parent=copies.get(original.parent,passenger_root)
        key=obj.get('runtime_key')
        if key=='thigh':obj.rotation_euler.x=math.pi/2
        elif key=='shin':obj.rotation_euler.x=-math.pi/2
        elif key=='upper-arm':obj.rotation_euler.x=math.pi/3
        elif key=='forearm':obj.rotation_euler.x=math.pi/6
        head_parent=original
        while head_parent:
            if head_parent.get('runtime_key')in('head','eyes'):
                passenger_heads.append(obj);break
            head_parent=head_parent.parent

def area(coll,name,pos,target,power,color,size):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.color=color;d.shape='DISK';d.size=size;o=bpy.data.objects.new(name,d);coll.objects.link(o);o.location=pos;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler();o.visible_camera=False;o.visible_transmission=False;return o
def point(coll,name,pos,power,color,radius=.25):
    d=bpy.data.lights.new(name,'POINT');d.energy=power;d.color=color;d.shadow_soft_size=radius;o=bpy.data.objects.new(name,d);coll.objects.link(o);o.location=pos;return o
def sun(coll,name,direction,power,color,angle):
    d=bpy.data.lights.new(name,'SUN');d.energy=power;d.color=color;d.angle=angle;o=bpy.data.objects.new(name,d);coll.objects.link(o);o.rotation_euler=Vector(direction).to_track_quat('-Z','Y').to_euler();return o

cams={}
for name,pos,target,lens in [('entrance',(0,-16.5,4.7),(1.5,55,4.6),24),('lakeshore',(7,31,2.5),(1,84,8),24),('gate-close',(-9.7,-6.7,1.72),(-10,-.2,1.80),32),('street-close',(-1.3,14.5,1.72),(-8.4,22,3.6),30),('overview',(-61,-35,62),(0,48,2),29),('lake-edge-close',(7,32.5,1.75),(19,43,.5),35),('ride-close',(-28,71,2.0),(-15,88,15),28)]:
    d=bpy.data.cameras.new('E2_CAM_'+name);d.lens=lens;d.clip_end=700;o=bpy.data.objects.new(d.name,d);assets.objects.link(o);o.location=pos;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler();cams[name]=o
bpy.context.view_layer.update()
suggestions=json.loads((OUT/'packs/rides-camera-suggestions.json').read_text(encoding='utf-8'))
for view in suggestions['views']:
    if view['ride']!='ferris'or view['kind']not in['seated-first-person','seated-third-person']:continue
    name=view['name'];d=bpy.data.cameras.new('E2_CAM_'+name);d.lens=view['lens'];d.clip_start=view.get('clipStart',.03);d.clip_end=500;o=bpy.data.objects.new(d.name,d);assets.objects.link(o);o.location=view['position'];o.rotation_euler=(Vector(view['target'])-o.location).to_track_quat('-Z','Y').to_euler();cams[name]=o
    if name=='ferris-tp-seat00':
        o.location=(-15.85,83.15,6.25);o.rotation_euler=(Vector((-15,86.92,4.21))-o.location).to_track_quat('-Z','Y').to_euler();d.lens=35
night=bpy.data.scenes.new('E2_NIGHT');night.collection.children.link(assets)
gpu=False
try:
    p=bpy.context.preferences.addons['cycles'].preferences;p.compute_device_type='OPTIX';p.get_devices();gpu=any(d.type=='OPTIX'for d in p.devices)
    for d in p.devices:d.use=d.type=='OPTIX'
except Exception as error:print('E2_GPU_FALLBACK',str(error),flush=True)
for sc,is_night in[(scene,False),(night,True)]:
    sc.frame_set(1);sc.render.engine='CYCLES';sc.cycles.device='GPU'if gpu else'CPU';sc.cycles.samples=args.samples;sc.cycles.use_denoising=True;sc.cycles.use_adaptive_sampling=True;sc.cycles.adaptive_threshold=.025 if args.draft else .012;sc.cycles.max_bounces=9;sc.cycles.transparent_max_bounces=8;sc.cycles.sample_clamp_indirect=8
    sc.render.resolution_x=args.width;sc.render.resolution_y=round(args.width*9/16);sc.render.resolution_percentage=100;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA';sc.render.image_settings.color_depth='8';sc.view_settings.view_transform='AgX';sc.view_settings.exposure=.45 if is_night else .15
    sc['art_stage']='actual Blender draft; direction approved; model and runtime acceptance pending';sc['game_integrated']=False
    world=bpy.data.worlds.new(sc.name+'_Sky');sc.world=world;world.use_nodes=True
    n=world.node_tree.nodes;links=world.node_tree.links;bg=n.get('Background');bg.inputs['Strength'].default_value=.18 if is_night else .8
    tex=n.new('ShaderNodeTexCoord');mapping=n.new('ShaderNodeMapping');mapping.inputs['Rotation'].default_value[2]=1.4;env=n.new('ShaderNodeTexEnvironment');env.image=bpy.data.images.load(str(C.TEXDIR/'overcast-sky-2k.hdr'),check_existing=True);links.new(tex.outputs['Generated'],mapping.inputs['Vector']);links.new(mapping.outputs['Vector'],env.inputs['Vector'])
    if is_night:
        tint=n.new('ShaderNodeMixRGB');tint.blend_type='MULTIPLY';tint.inputs[0].default_value=1;tint.inputs[2].default_value=(.27,.40,.68,1);links.new(env.outputs['Color'],tint.inputs[1]);links.new(tint.outputs['Color'],bg.inputs['Color']);bg.inputs['Strength'].default_value=.045
    else:links.new(env.outputs['Color'],bg.inputs['Color']);bg.inputs['Strength'].default_value=.62
    lights=bpy.data.collections.new(sc.name+'_LIGHTS');sc.collection.children.link(lights)
    if not is_night:
        sun(lights,'Broad autumn sun',(.6,.3,-.85),.6,(1,.90,.77),math.radians(15));area(lights,'Overcast sky softbox',(-22,8,35),(0,30,0),6500,(.80,.87,1),55)
    else:
        sun(lights,'Silver moon direction',(-.35,-.45,-.8),.42,(.52,.65,1),math.radians(5));area(lights,'Cool readable sky fill',(0,-20,19),(0,35,2),2400,(.30,.45,.75),28)
        for side in[-1,1]:area(lights,'Gate warm stone graze '+str(side),(side*7,-3,1.2),(side*6.2,0,5.2),210,(1,.59,.27),2.0)
        area(lights,'Manor warm window fill',(13,82,8),(13,94,12),380,(1,.52,.20),10);area(lights,'Manor moon edge',(-11,96,31),(13,96,15),1800,(.35,.49,.80),12)
        area(lights,'Ferris iron edge',(-24,75,16),(-15,88,15),900,(.45,.57,.87),8)
    bpy.context.view_layer.update()
    for i,obj in enumerate(list(assets.all_objects)):
        if obj and(obj.get('light_socket')or'light_socket'in obj.name.lower()):
            pos=obj.matrix_world.translation;power=float(obj.get('energy',60));point(lights,sc.name+'_actual_fixture_'+str(i),pos,power*(1 if is_night else .035),(1,.50,.18),.22)
    for side in[-1,1]:point(lights,'Ticket counter practical fill '+str(side),(side*10,-.75,2.15),35 if is_night else 14,(1,.61,.32),.28)
    volume=bpy.data.collections.new(sc.name+'_Atmosphere');sc.collection.children.link(volume)
    m=bpy.data.materials.new(sc.name+'_thin_air');m.use_nodes=True;m.node_tree.nodes.clear();v=m.node_tree.nodes.new('ShaderNodeVolumePrincipled');v.inputs['Density'].default_value=.0014 if is_night else .0005;v.inputs['Color'].default_value=(.40,.48,.61,1);v.inputs['Anisotropy'].default_value=.2;o=m.node_tree.nodes.new('ShaderNodeOutputMaterial');m.node_tree.links.new(v.outputs['Volume'],o.inputs['Volume']);box('Actual thin atmosphere',(0,50,24),(190,230,54),m,volume)
    sc.camera=cams['entrance']
    if is_night:
        g=bpy.data.node_groups.new('E2 restrained highlight bloom','CompositorNodeTree');sc.compositing_node_group=g;g.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor');r=g.nodes.new('CompositorNodeRLayers');r.scene=sc;gl=g.nodes.new('CompositorNodeGlare');gl.inputs['Type'].default_value='Fog Glow';gl.inputs['Threshold'].default_value=2;gl.inputs['Strength'].default_value=.08;gl.inputs['Size'].default_value=.3;out=g.nodes.new('NodeGroupOutput');g.links.new(r.outputs['Image'],gl.inputs['Image']);g.links.new(gl.outputs['Image'],out.inputs[0])

# The night moon is separate preview geometry and not part of a runtime export.
sky=bpy.data.collections.new('E2_NIGHT_VISIBLE_MOON');night.collection.children.link(sky)
bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=3.2,location=(32,165,64));moon=bpy.context.object
for coll in list(moon.users_collection):coll.objects.unlink(moon)
sky.objects.link(moon);moon.name='Actual night moon';moon_mat=C.pbr('E2_Moon_surface',(.56,.63,.75),1,emission=1.1);moon.data.materials.append(moon_mat)
mn=moon_mat.node_tree.nodes;ml=moon_mat.node_tree.links;noise=mn.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=7;noise.inputs['Detail'].default_value=5;ramp=mn.new('ShaderNodeValToRGB');ramp.color_ramp.elements[0].color=(.12,.16,.22,1);ramp.color_ramp.elements[1].color=(.65,.70,.80,1);ml.new(noise.outputs['Fac'],ramp.inputs['Fac']);ml.new(ramp.outputs['Color'],mn.get('Principled BSDF').inputs['Emission Color'])
for face in moon.data.polygons:face.use_smooth=True

spectres=bpy.data.collections.new('E2_NIGHT_ONLY_AUTHORED_SPECTRES');night.collection.children.link(spectres)
ghostmat=C.pbr('E2_Draped_spectre',(.27,.43,.48),.6,emission=.12,alpha=.22)
eye_mat=C.pbr('E2_Spectre_eye_recess',(.005,.009,.012),.9)
for index,(px,py,pz)in enumerate([(-4.5,79,.18),(-1.7,79.5,.32),(1.2,80,.16)]):
    gv=[];gf=[];nr,ns=24,48
    for row in range(nr):
        t=row/(nr-1);z=pz+1.95*(1-t)
        profile=[(0,.35),(.18,.36),(.65,.29),(1.15,.27),(1.43,.36),(1.57,.23),(1.66,.14),(1.77,.17),(1.88,.14),(1.95,.045)]
        height_local=1.95*(1-t);base=profile[-1][1]
        for (za,ra),(zb,rb)in zip(profile,profile[1:]):
            if za<=height_local<=zb:
                q=(height_local-za)/(zb-za);q=q*q*(3-2*q);base=ra+(rb-ra)*q;break
        for j in range(ns):
            a=j/ns*math.tau;r=base+.027*math.sin(a*8+.7)*t+.013*math.cos(a*13)*t
            gv.append((px+r*math.cos(a)+.08*t*t,py+r*math.sin(a),z+.08*math.sin(a*5)*t**6))
    for row in range(nr-1):
        for j in range(ns):a=row*ns+j;b=row*ns+(j+1)%ns;gf.append((a,b,b+ns,a+ns))
    body=mesh('Night spectre original folded shroud '+str(index),gv,gf,ghostmat,spectres,True)
    for side in[-1,1]:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,radius=1,location=(px+side*.060,py-.159,pz+1.77));eye=bpy.context.object
        for c in list(eye.users_collection):c.objects.unlink(eye)
        spectres.objects.link(eye);eye.name='Spectre dark sculpted eye';eye.scale=(.036,.014,.055);eye.data.materials.append(eye_mat)

for image in bpy.data.images:
    if image.source=='FILE':
        try:image.pack()
        except RuntimeError as error:print('E2_IMAGE_PACK_WARNING',image.name,str(error),flush=True)
bpy.context.window.scene=night;night.camera=cams['entrance'];scene.camera=cams['entrance']
source=OUT/'entrance-lake-v2.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source))
report={'stage':'actual-Blender-draft; offline review before integration','source':source.relative_to(C.ROOT).as_posix(),'directionApproved':True,'assetApproved':False,'gameIntegrated':False,'nativeCoordinates':'X across/Y into park/Z up, metres; proposed game transform (x,z,70-y) remains uncommitted','assemblyOffsets':{'ride-ferris':[16,6,0],'E2_MANOR_ASYMMETRIC':{'translation':[11,0,0],'rotationZ':-.05}},'packs':packs,'textureSources':'textures/sources.json','skySource':'textures/sky-source.json','bakedAlbedoMaterials':sum(bool(m.get('e2_baked_color'))for m in set(M.values())),'renderEngine':'Cycles OPTIX GPU'if gpu else'Cycles CPU','samples':args.samples,'width':args.width,'cameras':{name:{'position':list(obj.location),'lens':obj.data.lens}for name,obj in cams.items()},'lightingScenes':['E2_DAY','E2_NIGHT'],'views':[],'sharedGeometryAcrossDayNight':True,'runtimeMaterialParity':'Core color grades use baked image inputs where available. Actual browser lighting and material parity remain unverified before future integration.','reusedCharacter':'Existing authored Blender test skeleton with new original scale-reference cloaks/hats; not the future twenty characters.','waterSkyAtmosphere':'Actual authored models, real CC0 sky/physical lights and volumes; no generated scene picture used as a backdrop.'}
report['cabinGlazing']=cabin_glass
report['scripts']=[{'path':p.relative_to(C.ROOT).as_posix(),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}for p in[Path(__file__),Path(C.__file__),Path(__file__).with_name('entrance_v2_cabin_glass.py')]]
for name,camera in cams.items():report['cameras'][name].update({'rotationEulerXYZ':list(camera.rotation_euler),'clipStart':camera.data.clip_start,'dofEnabled':camera.data.dof.use_dof})
if not args.assemble_only:
    for view in args.views.split(','):
        assert view in cams,view
        for sc,label in[(scene,'day'),(night,'night')]:
            for obj in passenger_heads:obj.hide_render='ferris-fp'in view
            sc.camera=cams[view];sc.render.filepath=str(OUT/(view+'-'+label+('-draft'if args.draft else'')+'.png'));print('E2_RENDER_BEGIN',view,label,flush=True);bpy.ops.render.render(write_still=True,scene=sc.name);report['views'].append({'camera':view,'time':label,'file':Path(sc.render.filepath).name});print('E2_RENDER_DONE',view,label,flush=True)
    for obj in passenger_heads:obj.hide_render=False
    scene.camera=cams['entrance'];night.camera=cams['entrance'];bpy.context.window.scene=night;bpy.ops.wm.save_as_mainfile(filepath=str(source))
report['sourceSha256']=hashlib.sha256(source.read_bytes()).hexdigest()
(OUT/('report-draft.json'if args.draft else'report.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('E2_SCENE_READY',json.dumps({'source':str(source),'renders':len(report['views']),'gpu':gpu}),flush=True)
