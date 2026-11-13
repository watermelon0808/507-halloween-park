"""Derived outer scenery from original authored park plant/lantern libraries.

Preserves original placement anchors and road openings. Does not load or edit
the frozen seven-zone files, rides or the entrance/lakeshore runtime package.
"""
import bpy,bmesh,json,math,hashlib,random
from pathlib import Path
from mathutils import Vector,Matrix
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'assets/production/outer-park-environment-v1';OUT.mkdir(parents=True,exist_ok=True)
LAYOUT=json.loads((OUT/'layout.json').read_text(encoding='utf-8'));GLB=BASE/'assets/park/outer-park-environment.glb';R=random.Random(507141)
sources=[BASE/'assets/production/landscape-v1/landscape-v1.blend',BASE/'assets/production/lantern-v1/lantern-v1.blend'];source_hash={str(p.relative_to(BASE)):hashlib.sha256(p.read_bytes()).hexdigest()for p in sources}
bpy.ops.wm.read_factory_settings(use_empty=True);scene=bpy.context.scene
assets=bpy.data.collections.new('ASSET_OUTER_PARK_ENVIRONMENT');library=bpy.data.collections.new('EDITABLE_AUTHORED_LIBRARY');preview=bpy.data.collections.new('PREVIEW_ONLY')
for c in [assets,library,preview]:scene.collection.children.link(c)
library.hide_render=True;library.hide_viewport=False
def append(path,name):
    with bpy.data.libraries.load(str(path),link=False)as(a,b):b.collections=[name]
    return b.collections[0]
original=append(sources[0],'ASSET_LANDSCAPE');templates={}
for o in original.all_objects:
    kind=o.get('asset_kind')
    if kind and kind not in templates:templates[kind]=o.data
land_materials={m.name:m for d in templates.values()for m in d.materials}
stone=next(m for n,m in land_materials.items()if'limestone'in n.lower());iron=next(m for n,m in land_materials.items()if'iron'in n.lower());leaf=next(m for n,m in land_materials.items()if'foliage'in n.lower())
lamp_source=append(sources[1],'LANTERN_V1_EDITABLE');lamp_meshes={}
for obj in lamp_source.all_objects:
    if obj.type!='MESH':continue
    mat=obj.data.materials[0];lamp_meshes.setdefault(mat,[]).append(obj)
for mat,parts in lamp_meshes.items():
    mesh=bpy.data.meshes.new('AUTHORED_LANTERN_'+mat.name);bm=bmesh.new()
    for part in parts:
        d=part.data.copy();d.transform(part.matrix_world);bm.from_mesh(d);bpy.data.meshes.remove(d)
    bm.to_mesh(mesh);bm.free();mesh.materials.append(mat)
    # A derived scenery LOD retains the curved authoring; original 70-part
    # source remains untouched and included in the external library file.
    obj=bpy.data.objects.new('SCENERY_LANTERN_LOD_'+mat.name,mesh);library.objects.link(obj);bpy.context.view_layer.objects.active=obj;obj.select_set(True)
    dec=obj.modifiers.new('Outer scenery detail LOD','DECIMATE');dec.ratio=.5;dec.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=dec.name);obj.select_set(False)
    templates['lamp:'+mat.name]=obj.data

def xyz(p):return(p[0],-p[2],p[1])
def uv_tile(data,tile=5):
    uv=data.uv_layers.new(name='Authored_atlas_projection');data.update()
    for f in data.polygons:
        n=f.normal;axes=(0,1)if abs(n.z)>=max(abs(n.x),abs(n.y))else((1,2)if abs(n.x)>abs(n.y)else(0,2))
        for li in f.loop_indices:
            v=data.vertices[data.loops[li].vertex_index].co;u=(v[axes[0]]*.3)%1;t=(v[axes[1]]*.3)%1
            uv.data[li].uv=((tile%4+.04+.92*u)/4,(tile//4+.04+.92*t)/2)
def made_mesh(name,vertices,faces,mat,tile=5):
    d=bpy.data.meshes.new(name);d.from_pydata([xyz(p)for p in vertices],[],faces);d.update();bm=bmesh.new();bm.from_mesh(d);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(d);bm.free();uv_tile(d,tile);d.materials.append(mat);return d
def lathe(name,profile,mat,sides=12,tile=3):
    verts=[];faces=[]
    for radius,h in profile:
        for j in range(sides):a=j/sides*math.tau;verts.append((radius*math.cos(a),h,radius*math.sin(a)))
    for k in range(len(profile)-1):
        for j in range(sides):a=k*sides+j;b=k*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
    return made_mesh(name,verts,faces,mat,tile)
def plain(name,color,emission=0):
    m=bpy.data.materials.new(name);m.use_nodes=True;n=m.node_tree.nodes.get('Principled BSDF');n.inputs['Base Color'].default_value=(*color,1);n.inputs['Roughness'].default_value=.86
    if emission:n.inputs['Emission Color'].default_value=(*color,1);n.inputs['Emission Strength'].default_value=emission;m['night_glow']=True
    return m
warm=plain('Outer_small_amber_practicals',(.7,.31,.065),.15);soil=plain('Outer_dark_planting_soil',(.055,.065,.045));paving=plain('Outer_weathered_paving',(.29,.27,.24))
for role,socket in [('color','Base Color'),('roughness','Roughness'),('normal','Normal')]:
    path=BASE/'assets/production/architecture-v1/textures'/('stone-'+role+'.png')
    if not path.exists():continue
    image=bpy.data.images.load(str(path),check_existing=True);image.pack();node=paving.node_tree.nodes.new('ShaderNodeTexImage');node.image=image
    shader=paving.node_tree.nodes.get('Principled BSDF')
    if role=='normal':image.colorspace_settings.name='Non-Color';normal=paving.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.13;paving.node_tree.links.new(node.outputs['Color'],normal.inputs['Color']);paving.node_tree.links.new(normal.outputs['Normal'],shader.inputs['Normal'])
    else:
        if role!='color':image.colorspace_settings.name='Non-Color'
        paving.node_tree.links.new(node.outputs['Color'],shader.inputs[socket])
templates['pole']=lathe('Fluted_iron_festoon_pole',[(.17,0),(.18,.05),(.12,.13),(.085,.23),(.06,.9),(.11,.94),(.05,1)],iron)
templates['bulb']=lathe('Authored_small_pear_glass_bulb',[(.02,-.09),(.055,-.07),(.067,-.02),(.053,.035),(.024,.065),(.02,.09)],warm,12)
templates['flag']=made_mesh('Curved_cloth_pennant',[(0,1,0),(.7,.6,.08),(.15,.1,.16),(0,.25,0)],[(0,1,2,3)],leaf,7)
templates['crystal']=lathe('Mineral_ridge_cluster',[(.01,-1),(.5,-.2),(.4,.4),(.01,1)],warm,6)
templates['soil-disc']=made_mesh('Authored_planting_soil_surface',[(0,.16,0)]+[(math.cos(i/32*math.tau),.16,math.sin(i/32*math.tau))for i in range(32)],[(0,i+1,(i+1)%32+1)for i in range(32)],soil)
templates['arcade-medallion']=made_mesh('Authored_arcade_entrance_medallion',[(0,.112,0)]+[(1.1*math.cos(i/32*math.tau),.112,1.1*math.sin(i/32*math.tau))for i in range(32)],[(0,i+1,(i+1)%32+1)for i in range(32)],leaf,2)
for variant in range(3):
    verts=[];faces=[];n=13;rows=7
    for k in range(rows):
        h=-1+2*k/(rows-1);r=(1-.48*max(0,h))*(.82+.12*math.sin(k*2+variant))
        for j in range(n):a=j/n*math.tau;rad=r*(1+.19*math.sin(j*3.1+variant)+.09*math.cos(j*1.7+k));verts.append((rad*math.cos(a),h+.08*math.sin(j*1.8+k),rad*math.sin(a)))
    for k in range(rows-1):
        for j in range(n):a=k*n+j;b=k*n+(j+1)%n;faces.append((a,b,b+n,a+n))
    faces.extend([tuple(range(n-1,-1,-1)),tuple((rows-1)*n+j for j in range(n))]);templates['rock'+str(variant)]=made_mesh('Authored_stratified_fracture_'+str(variant),verts,faces,stone)

objects=[];markers=[];records=[];omitted=[]
def train_distance(x,z):return min(math.hypot(p['x']-x,p['z']-z)for p in LAYOUT['trainSamples'])
def place(kind,x,y,z,scale=1,yaw=0,role=None):
    data=templates[kind];o=bpy.data.objects.new('Outer_'+kind+'_'+str(len(objects)),data);assets.objects.link(o);o.location=xyz((x,y,z));o.rotation_euler.z=yaw;o.scale=(scale,scale,scale)if isinstance(scale,(float,int))else(scale[0],scale[2],scale[1]);o['outer_role']=role or kind;o['source_template']=kind;objects.append(o);return o
def batch(name):return next((b['transforms']for b in LAYOUT['batches']if b['name']==name),[])
def lamp(x,z,height=4.2):
    for kind in templates:
        if kind.startswith('lamp:'):place(kind,x,0,z,height/4.2,role='fixture')
    markers.append({'id':'outer-lamp-'+str(len(markers)),'position':{'x':x,'y':height*.9,'z':z},'color':'#d5aa74','intensity':100})

for i,p in enumerate(LAYOUT['placements']):
    kind=p['kind'];x,z=p['x'],p['z']
    if kind in ['mixed-tree','twisted-tree']:
        if train_distance(x,z)<p['radius']+2.7:omitted.append({'kind':kind,'x':x,'z':z,'reason':'Existing authoritative train swept corridor'});continue
        template='bare_oak'if kind=='twisted-tree'else['copper_beech','silver_birch','drooping_cedar'][i%3];scale=p['radius']/(2.8 if kind=='twisted-tree'else 3.6);place(template,x,-.08,z,scale,math.sin(x+z)*3,role='tree');records.append({'kind':template,'x':x,'z':z,'sourceRadius':p['radius']})
    elif kind=='cast-iron-lamp':lamp(x,z)
    elif kind=='ground-cover':place('fern',x,-.08,z,.28,math.sin(x*2+z),role='understory')
    elif kind=='flower-garden':
        for j in range(4):a=j*2.4;place('autumn_flowers',x+math.cos(a)*p['radius']*.4,.02,z+math.sin(a)*p['radius']*.4,.8,role='garden')
for p in LAYOUT['worldLamps']:lamp(p['x'],p['z'],p['height'])
for entry in LAYOUT.get('arcadeMarkers',[]):p=entry['position'];place('arcade-medallion',p['x'],0,p['z'],role='interaction-marker')
for group in ['festival-paper-lanterns-0','festival-paper-lanterns-1']:
    for p in batch(group):lamp(p['position']['x'],p['position']['z'],3.5)
for p in batch('festival-lantern-poles'):
    if p['scale']['y']>4:place('pole',p['position']['x'],0,p['position']['z'],(1,p['scale']['y'],1),role='pole')
for p in batch('festival-parade-flagpoles'):place('pole',p['position']['x'],0,p['position']['z'],(1,4,1),role='pole')
for p in batch('festival-parade-pennants'):place('flag',p['position']['x'],p['position']['y']-.75,p['position']['z'],1,role='cloth')
bulbs=[]
for i in range(4):bulbs.extend(batch('festival-string-bulbs-'+str(i)))
for p in bulbs:q=p['position'];place('bulb',q['x'],q['y'],q['z'],1,role='practical')
strings={}
for p in bulbs:
    q=p['position'];key=(round(q['z'],2),round(q['x']/56));strings.setdefault(key,[]).append(q)
for key,points in strings.items():
    points.sort(key=lambda q:q['x']);verts=[];faces=[]
    for q in points:
        for j in range(5):a=j/5*math.tau;verts.append((q['x'],q['y']+.11+.018*math.cos(a),q['z']+.018*math.sin(a)))
    for row in range(len(points)-1):
        for j in range(5):a=row*5+j;b=row*5+(j+1)%5;faces.append((a,b,b+5,a+5))
    name='Authored_festoon_catenary_'+str(key);templates[name]=made_mesh(name,verts,faces,iron,3);place(name,0,0,0,role='cable')
for i,p in enumerate(batch('distant-crag-mountains')+batch('festival-rock-ridges')):
    q=p['position'];s=p['scale'];place('rock'+str(i%3),q['x'],q['y'],q['z'],(s['x'],s['y'],s['z']),role='rock')
for p in batch('festival-ridge-crystals'):
    q=p['position'];s=p['scale'];place('crystal',q['x'],q['y'],q['z'],(.8*s['x'],.8*s['y'],.8*s['z']),role='mineral')

for i,p in enumerate(batch('festival-flowerbed-stone')):
    q=p['position'];s=p['scale'];rx,rz=s['x'],s['z'];n=28;verts=[];faces=[]
    for yy,r in [(0,1),(.23,1),(.23,.88),(.12,.88)]:
        for j in range(n):a=j/n*math.tau;verts.append((math.cos(a)*rx*r,yy,math.sin(a)*rz*r))
    for row in range(3):
        for j in range(n):a=row*n+j;b=row*n+(j+1)%n;faces.append((a,b,b+n,a+n))
    key='garden-rim-'+str(i);templates[key]=made_mesh(key,verts,faces,stone);place(key,q['x'],0,q['z'],role='garden')
    place('soil-disc',q['x'],0,q['z'],(.88*rx,1,.88*rz),role='garden')
    for j in range(9):a=j*2.399;r=.72*math.sqrt(j/9);place('autumn_flowers',q['x']+math.cos(a)*rx*r,.18,q['z']+math.sin(a)*rz*r,.75+(j%3)*.12,a,role='garden')

# The old world instance pools supply anchors, never their old geometry.
for group in LAYOUT['globalPools']:
    if group['geometry']=='ribbed-pumpkin-body':
        for i,p in enumerate(group['transforms']):q=p['position'];s=p['scale'];place('carved_pumpkin'if i%4==0 else'pumpkin',q['x'],-.12,q['z'],(s['x']*1.65,s['y']*1.65,s['z']*1.65),role='pumpkin')
    if group['type']=='BoxGeometry'and group.get('parameters',{}).get('height')==1.8:
        poses=group['transforms']
        for a,b in zip(poses,poses[1:]):
            p,q=a['position'],b['position'];dx,dz=q['x']-p['x'],q['z']-p['z'];L=math.hypot(dx,dz)
            if L>3.15 or L<.05:continue
            x,z=(p['x']+q['x'])/2,(p['z']+q['z'])/2
            if train_distance(x,z)<3+L/2:continue # actual curved authority rail, not a guessed straight segment
            width=max(v.co.x for v in templates['rail'].vertices)-min(v.co.x for v in templates['rail'].vertices)
            place('rail',x,0,z,(L/width,1.15,1),-math.atan2(dz,dx),role='rail')
    if group['type']=='OctahedronGeometry':
        for p in group['transforms']:q=p['position'];s=p['scale'];place('crystal',q['x'],q['y'],q['z'],(.67*s['x'],.67*s['y'],.67*s['z']),role='mineral')

for p in LAYOUT['worldRoads']+LAYOUT['festivalRoads']:
    x,z,w,d=p['x'],p['z'],p['width'],p['depth'];y=p['y']
    # A real grid of metre-scale authored paving cells, not exported JS boxes.
    nx=max(1,math.ceil(w/4));nz=max(1,math.ceil(d/4));verts=[];faces=[]
    for iz in range(nz+1):
        for ix in range(nx+1):verts.append((x-w/2+w*ix/nx,y,z-d/2+d*iz/nz))
    for iz in range(nz):
        for ix in range(nx):a=iz*(nx+1)+ix;faces.append((a,a+nx+1,a+nx+2,a+1))
    key='paving:'+p['id'];templates[key]=made_mesh(key,verts,faces,paving);o=place(key,0,0,0,role='paving')
    # Paving uses metre UVs rather than the plant library's compact atlas.
    uv=o.data.uv_layers.active
    for f in o.data.polygons:
        for li in f.loop_indices:v=o.data.vertices[o.data.loops[li].vertex_index].co;uv.data[li].uv=(v.x/3.5,v.y/3.5)

scene['outerEnvironmentManifest']=json.dumps({'schemaVersion':1,'status':'integrated-under-review','replacementRegion':LAYOUT['region'],'lightMarkers':markers,'colliders':[],'sourcePlacements':records,'omittedForExistingRailway':omitted,'scope':'Original authored library derivatives at legacy outer park anchors; no new district/ride or gameplay changes','preserveDynamicNames':['festival-mist-bank'],'sourceHashes':source_hash},ensure_ascii=False)
bpy.ops.object.select_all(action='DESELECT')
for o in objects:o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',use_selection=True,export_extras=True,export_yup=True,export_apply=True,export_lights=False,export_cameras=False)
for image in bpy.data.images:
    if image.source=='FILE'and image.has_data:image.pack()
library.hide_viewport=True
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
triangles=0
for o in objects:o.data.calc_loop_triangles();triangles+=len(o.data.loop_triangles)
report={'status':'integrated-under-review','source':str((OUT/'editable.blend').relative_to(BASE)),'runtime':str(GLB.relative_to(BASE)),'bytes':GLB.stat().st_size,'sha256':hashlib.sha256(GLB.read_bytes()).hexdigest(),'authoredObjects':len(objects),'trianglesInstancedScene':triangles,'uniqueMeshes':len({o.data.as_pointer()for o in objects}),'placements':records,'omittedForExistingRailway':omitted,'lightMarkers':markers,'sources':source_hash,'sourcesUnmodified':all(hashlib.sha256((BASE/p).read_bytes()).hexdigest()==h for p,h in source_hash.items()),'geometryPolicy':'Reused authored branching tree/curved botanical/stone-and-iron lantern libraries. New original fractured stone and paving/cloth meshes made in Blender. No JS geometry imported. Lamp detail LOD retains curved source silhouettes.','colliderPolicy':'Existing world collision anchors retained; this visual replacement does not remove or move them.','trainFenceOpening':'Derived outer boundary rail and two conflicting old tree anchors leave the actually sampled authority railway swept corridor clear.'}
(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('OUTER_ENVIRONMENT_READY',GLB.stat().st_size,len(objects),triangles,flush=True)
