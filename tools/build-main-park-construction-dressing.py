"""Build versioned, editable main-park v5 decoration assets in Blender."""
import hashlib
import json
import math
import sys
from collections import Counter
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets/world-v1'
OUT = ASSETS / 'main-park-construction/dressing'
SOURCES = ROOT / 'assets/production/main-park-construction/dressing/v1'
BODY = ROOT.parent / '模型/人物模型/Hero_rigged.glb'
KIT = ASSETS / 'npc-kit/glb'
KIT_ORIGIN = Path('C:/Users/ROG/Documents/deepseek-harness/default-workspace/npc-kit/glb')
H = 4.064
TAU = math.tau
bpy.context.preferences.filepaths.save_version = 0


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf8')


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def glb(name, animations=False, instancing=False):
    path = OUT / (name + '.glb')
    result = bpy.ops.export_scene.gltf(
        filepath=str(path), export_format='GLB', export_extras=True,
        export_animations=animations, export_current_frame=False,
        export_yup=True, export_gpu_instances=instancing,
    )
    if 'FINISHED' not in result:
        raise RuntimeError(f'glTF export failed for {path}')
    return path


def editable(name):
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCES / (name + '.blend')))


def clear():
    for obj in tuple(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for c in tuple(bpy.data.collections):
        bpy.data.collections.remove(c)
    for data in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for value in tuple(data):
            if not value.users:
                data.remove(value)


def srgb(color):
    values = [int(color[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v/12.92 if v <= .04045 else ((v + .055)/1.055)**2.4 for v in values) + (1.0,)


def material(name, tone, rough=.68, metal=0, glow=0, glow_tone=None, cloth=False):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = srgb(tone)
    b = next(node for node in m.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = m.diffuse_color
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if glow:
        b.inputs['Emission Color'].default_value = srgb(glow_tone or tone)
        b.inputs['Emission Strength'].default_value = glow
    if cloth:
        b.inputs['Sheen Weight'].default_value = .24
    return m


class Surfaces:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.materials = []
        self.smooth = []

    def add(self, points, faces, paint, smooth=False):
        offset = len(self.vertices)
        self.vertices.extend(points)
        self.faces.extend(tuple(offset+i for i in face) for face in faces)
        self.materials.extend([paint]*len(faces))
        self.smooth.extend([smooth]*len(faces))

    def box(self, center, dims, paint, yaw=0):
        a,b,c=(n/2 for n in dims)
        x,y,z=center
        sn,cs=math.sin(yaw),math.cos(yaw)
        v=[(x+u*cs-v*sn,y+u*sn+v*cs,z+w) for w in (-c,c) for u,v in [(-a,-b),(a,-b),(a,b),(-a,b)]]
        self.add(v,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],paint)

    def rod(self, line, widths, paint, n=10):
        p=[Vector(x) for x in line]
        if isinstance(widths,(int,float)):
            widths=[widths]*len(p)
        coords=[]
        for j,c in enumerate(p):
            forward=(p[min(j+1,len(p)-1)]-p[max(j-1,0)]).normalized()
            side=forward.cross(Vector((0,0,1)))
            if side.length_squared<1e-8:
                side=forward.cross(Vector((0,1,0)))
            side.normalize()
            up=forward.cross(side)
            r=widths[j]
            w,h=(r,r) if isinstance(r,(float,int)) else r
            coords.extend(tuple(c+side*(w*math.cos(TAU*i/n))+up*(h*math.sin(TAU*i/n))) for i in range(n))
        f=[tuple(reversed(range(n)))]
        for j in range(len(p)-1):
            a,b=j*n,(j+1)*n
            f.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
        f.append(tuple(range((len(p)-1)*n,len(p)*n)))
        self.add(coords,f,paint,True)

    def round(self, center, dims, paint, n=16, ribs=0, rings=8):
        x,y,z=center
        w,d,h=(v/2 for v in dims)
        coords=[]
        for j in range(rings+1):
            a=math.radians(-88+176*j/rings)
            for i in range(n):
                t=TAU*i/n
                r=1-.06*(1-math.cos(t*ribs)) if ribs else 1
                coords.append((x+w*r*math.cos(a)*math.cos(t),y+d*r*math.cos(a)*math.sin(t),z+h*math.sin(a)))
        faces=[tuple(reversed(range(n)))]
        for j in range(rings):
            a,b=j*n,(j+1)*n
            faces.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
        faces.append(tuple(range(rings*n,(rings+1)*n)))
        self.add(coords,faces,paint,True)

    def mesh(self,name,collection=None,parent=None):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices,[],self.faces)
        names=list(dict.fromkeys(self.materials))
        for mat in names:
            mesh.materials.append(mat)
        slots={mat:i for i,mat in enumerate(names)}
        for f,m,s in zip(mesh.polygons,self.materials,self.smooth):
            f.material_index=slots[m]
            f.use_smooth=s
        model=bmesh.new()
        model.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(model,faces=list(model.faces))
        model.to_mesh(mesh)
        model.free()
        mesh.update()
        o=bpy.data.objects.new(name,mesh)
        (collection or bpy.context.scene.collection).objects.link(o)
        o.parent=parent
        return o


def empty(name, xyz=(0,0,0), parent=None, mode='both'):
    obj=bpy.data.objects.new(name,None)
    bpy.context.scene.collection.objects.link(obj)
    obj.location=xyz
    obj.parent=parent
    obj['mode']=mode
    return obj


def evaluate(obj):
    bpy.context.view_layer.update()
    evaluated=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    points=[evaluated.matrix_world@v.co for v in evaluated.data.vertices]
    return tuple(min(p[i] for p in points) for i in range(3)),tuple(max(p[i] for p in points) for i in range(3))


def skin_part(obj, rig, bone):
    obj.parent=rig
    group=obj.vertex_groups.new(name=bone)
    group.add(list(range(len(obj.data.vertices))),1,'REPLACE')
    modifier=obj.modifiers.new('Preserved skeleton attachment','ARMATURE')
    modifier.object=rig


def triangle_count(obj):
    return sum(len(poly.vertices)-2 for poly in obj.data.polygons)


def build_boss():
    clear()
    bpy.ops.import_scene.gltf(filepath=str(BODY))
    rig=bpy.data.objects['Hero_Rig']
    body=bpy.data.objects['Hero_Body']
    # Blender imports the first clip as an active action. Author the plaza pose from bind.
    animation=rig.animation_data
    if animation:
        animation.action=None
        for track in animation.nla_tracks:
            track.mute=True
    for bone in rig.pose.bones:
        bone.matrix_basis=Matrix.Identity(4)
    rig.data.pose_position='REST'
    lo,hi=evaluate(body)
    original_triangles=triangle_count(body)
    reduction=body.modifiers.new('Protected silhouette 38k','DECIMATE')
    reduction.ratio=.161
    reduction.use_collapse_triangulate=True
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active=body
    bpy.ops.object.modifier_move_up(modifier=reduction.name)
    bpy.ops.object.modifier_apply(modifier=reduction.name)

    images=set()
    for mat in body.data.materials:
        for node in mat.node_tree.nodes:
            if node.type=='TEX_IMAGE' and node.image:
                images.add(node.image)
    texture_sizes={}
    for image in images:
        w,h=image.size
        scale=min(1,1024/max(w,h,1))
        if scale<1:
            image.scale(round(w*scale),round(h*scale))
            image.pack()
        texture_sizes[image.name]=list(image.size)

    # Put the two iris lenses and badge on the rest mesh's actual front surface.
    eye_mat=material('eyes','BF9B6F',.38,glow=1.3,glow_tone='FFE0B0')
    badge_mat=material('emblem','B78B67',.41,glow=1,glow_tone='FFB879')
    dark_mat=material('Badge edge steel','ADA4A1',.37,metal=1)
    cloak=material('cape','6D574A',.88,cloth=True)
    for kind,anchors,mat,group in [
        ('Eyes',((-.046,1.568),(.046,1.568)),eye_mat,'head'),
        ('Emblem',((0,1.324),),badge_mat,'chest'),
    ]:
        shapes=Surfaces()
        for x,z in anchors:
            hit,p,_,_=body.ray_cast(Vector((x,-2,z)),Vector((0,1,0)))
            if not hit:
                raise RuntimeError(f'Could not fit {kind} to source body')
            y=p.y
            if kind=='Eyes':
                shapes.round((x,y-.0028,z),(.018,.009,.009),mat,12,rings=4)
            else:
                shapes.box((x,y-.009,z),(.105,.012,.106),dark_mat)
                shapes.rod([(x-.031,y-.019,z-.018),(x,y-.022,z+.027),(x+.031,y-.019,z-.018)],.007,mat,10)
        model=shapes.mesh('Boss'+kind)
        skin_part(model,rig,group)
        model['role']=kind.lower()
    # Short split rear coat panels leave the inherited machine arms and pack uncovered.
    shapes=Surfaces()
    for sign in (-1,1):
        panel=[]
        for side in (-1,1):
            for j in range(11):
                t=j/10
                for i in range(9):
                    u=i/8
                    x=sign*(.072 + .133*u + .026*t)
                    y=.185+.104*t+.013*math.sin(u*TAU*1.1)+side*.005
                    z=.91-.29*t-.025*t*u+.012*math.cos(u*math.pi)
                    panel.append((x,y,z))
        n=99
        faces=[]
        for j in range(10):
            for i in range(8):
                a=j*9+i
                faces.extend([(a,a+1,a+10,a+9),(a+n,a+9+n,a+10+n,a+1+n)])
        edge=list(range(9))+[j*9+8 for j in range(1,11)]+list(range(97,89,-1))+[j*9 for j in range(9,0,-1)]
        faces.extend((a,b,b+n,a+n) for a,b in zip(edge,edge[1:]+edge[:1]))
        shapes.add(panel,faces,cloak,True)
    cape=shapes.mesh('BossCape')
    skin_part(cape,rig,'hips')
    cape['role']='cape'
    cape.shape_key_add(name='Basis')
    key=cape.shape_key_add(name='capeBreeze')
    for v in key.data:
        t=max(0,min(1,(.91-v.co.z)/.31))
        v.co.y+=.033*t*t
        v.co.x+=.011*t*t*math.sin(v.co.x*16)

    # The source rig joins keep their names and vertex weights; only the visual size changes.
    rig.data.pose_position='POSE'
    lo2,hi2=evaluate(body)
    scale=6/(hi2[2]-lo2[2])
    rig.scale=(scale,)*3
    rig.location.z=-lo2[2]*scale
    rig['role']='boss-rig'
    rig['heightMeters']=6.0
    bpy.context.view_layer.update()
    meshes=[obj for obj in rig.children if obj.type=='MESH']
    triangles=sum(triangle_count(obj) for obj in meshes)
    if triangles>40000:
        raise ValueError(f'Character exceeds 40,000 triangles: {triangles}')
    bounds=evaluate(body)
    if abs(bounds[0][2])>.0001 or abs(bounds[1][2]-6)>.0001:
        raise ValueError(f'Character is not normalized to six metres: {bounds}')
    editable('boss-6m')
    path=glb('boss-6m')
    write(SOURCES/'boss-qa.json',{
        'source':str(BODY),'sourceSha256':sha(BODY),'runtimeSha256':sha(path),
        'originalTriangles':original_triangles,'runtimeTriangles':triangles,'sourceBindBounds':(lo,hi),
        'optimizedBindBounds':bounds,'modelScale':scale,'boneCount':len(rig.data.bones),
        'boneNames':[bone.name for bone in rig.data.bones],
        'retainedTextureSizes':texture_sizes,'materialChannels':['emblem','eyes','cape'],
        'capeMotion':'authored geometry shape key; oscillation supplied by dressing runtime',
    })
    print('BOSS_6_M',triangles,len(rig.data.bones),bounds,texture_sizes,flush=True)


def mesh_polygon(s, outline, depth, mat):
    # Outline in local X/Z, front points toward the park arrival.
    n=len(outline)
    coords=[(x,y,z) for y in (-depth/2,depth/2) for x,z in outline]
    faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    s.add(coords,faces,mat)


def fit_import(path, name, target, axis='height', yaw=0):
    original=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    loaded=set(bpy.context.scene.objects)-original
    mesh=next((o for o in loaded if o.type=='MESH'),None)
    if mesh is None or len([o for o in loaded if o.type=='MESH'])!=1:
        raise ValueError(f'A single mesh is required for instanced source {path}')
    data=mesh.data.copy()
    data.name=name
    data.transform(Matrix.Rotation(yaw,4,'Z')@mesh.matrix_world)
    lo=Vector([min(v.co[i] for v in data.vertices) for i in range(3)])
    hi=Vector([max(v.co[i] for v in data.vertices) for i in range(3)])
    center=(lo+hi)/2
    center.z=lo.z
    size=hi-lo
    scale=target/(size.z if axis=='height' else max(size.x,size.y))
    data.transform(Matrix.Scale(scale,4)@Matrix.Translation(-center))
    for obj in loaded:
        bpy.data.objects.remove(obj,do_unlink=True)
    return data


class Dressing:
    def __init__(self):
        self.roots={mode:empty('Dressing'+mode.title(),mode=mode) for mode in ('both','day','night')}
        self.sectors={}
        self.catalog={}
        self.counts=Counter()
        self.lights=[]
        self.tint={
            'wood':material('Fête oak grain tones','604B3C',.78),
            'iron':material('Painted festival bracket','353347',.67),
            'brass':material('Lamp brass','BD9A6B',.43,1),
            'red':material('Canvas muted rose','B85862',.83,cloth=True),
            'blue':material('Canvas morning teal','60A6AE',.78,cloth=True),
            'yellow':material('Canvas warm saffron','E7B76D',.78,cloth=True),
            'ivory':material('Warm ivory linen','E7DBC2',.88,cloth=True),
            'leaf':material('Leaf green','578056',.68),
            'darkLeaf':material('Shaded foliage','416442',.80),
            'glass':material('Lamp frosted amber', 'D7874E', .40,glow=2.1,glow_tone='FFB46A'),
            'flame':material('Wick flame 2400 K','FFAD62',.45,glow=3.8),
            'violet':material('Purple hand-dyed lantern','934EAE',.63,glow=1.45),
            'ghost':material('Unbleached ghost linen','DAD7D3',.89,cloth=True),
            'eye':material('Cloth cutout shadow','302B40',.82),
            'spider':material('Silk thread','C2B4AB',.75,glow=.22),
            'bat':material('Bat cutout eggplant','39293D',.84),
            'soil':material('Planter loam','4E3B30',.86),
        }
        self.day_colors=[self.tint[n] for n in ('red','blue','yellow','ivory')]
        self.schemas()

    def templates(self,name,s):
        o=s.mesh(name)
        self.catalog[name]=o.data
        bpy.data.objects.remove(o,do_unlink=True)

    def spawn(self,name,xyz,mode,angle=0,scale=1):
        zone=(mode,math.floor(xyz[0]/55),math.floor(xyz[1]/70))
        if zone not in self.sectors:
            self.sectors[zone]=empty(f'Fete_{mode}_{zone[1]}_{zone[2]}',parent=self.roots[mode],mode=mode)
        o=bpy.data.objects.new(name,self.catalog[name])
        bpy.context.scene.collection.objects.link(o)
        o.parent=self.sectors[zone]
        o.location=xyz
        o.rotation_euler.z=angle
        o.scale=(scale,)*3
        o['mode']=mode
        if name in ('ClothGhost','BatOrnament','NightCandle','PaperLantern','FloatingLantern'):
            o['noCastShadow']=True
        self.counts[(mode,name)]+=1
        return o

    def light(self,label,x,y,z,candela=15,spread=8,tone='#ffb46a'):
        self.lights.append({'id':'v5-'+label,'position':[x,z,-y],'mode':'night',
                            'candela':candela,'range':spread,'color':tone})

    def schemas(self):
        t=self.tint
        s=Surfaces()
        for i,paint in enumerate(self.day_colors):
            x=[-.33,.30,-.035,.19][i]
            y=[.03,-.06,.23,.31][i]
            z=[.89,1.03,1.34,1.51][i]
            s.round((x,y,z),(.58,.53,.69),paint,16,rings=10)
            s.rod([(0,0,0),(x*.6,y*.45,z*.55),(x,y,z-.31)],.012,t['ivory'],6)
            s.rod([(x,y,z-.36),(x,y,z-.29)],.047,paint,8)
        self.templates('BalloonBundle',s)

        s=Surfaces()
        s.box((0,0,.18),(1.68,.58,.36),t['wood'])
        s.box((0,0,.36),(1.58,.49,.045),t['soil'])
        for z in (.077,.30):
            s.box((0,0,z),(1.72,.61,.055),t['iron'])
        for i in range(9):
            x=-.69+i*.172
            for sign in (-1,1):
                y=sign*(.085+.073*(i%3))
                s.round((x,y,.47),(.19,.20,.24),t['leaf' if i%2 else 'darkLeaf'],12,rings=4)
                stem=.57+.08*math.sin(i)
                s.rod([(x,y,.39),(x,y,stem)],.014,t['leaf'],6)
                for q in range(5):
                    angle=TAU*q/5
                    s.round((x+.073*math.cos(angle),y+.073*math.sin(angle),stem),
                            (.13,.12,.055),self.day_colors[(i+1)%4],10,rings=4)
                s.round((x,y,stem+.025),(.065,.063,.033),t['yellow'],10,rings=4)
        self.templates('FlowerBox',s)

        s=Surfaces()
        s.rod([(0,0,.065),(0,0,.8)],.064,t['iron'])
        s.rod([(0,0,.81),(0,0,.88)],.86,t['wood'],28)
        for x in (-.98,.98):
            s.box((x,0,.48),(.36,1.26,.105),t['wood'])
            for y in (-.47,.47):
                s.box((x,y,.23),(.073,.075,.47),t['iron'])
        self.templates('PicnicSeatSet',s)

        s=Surfaces()
        s.rod([(0,0,.08),(0,0,.69)],[.31,.16],t['iron'],20)
        s.rod([(0,0,.69),(0,0,.75)],1.2,t['wood'],48)
        s.rod([(0,0,.744),(0,0,.763)],1.06,t['darkLeaf'],48)
        for i in range(8):
            a=TAU*i/8
            s.round((1.132*math.cos(a),1.132*math.sin(a),.754),(.062,.062,.035),t['brass'],10,rings=3)
        self.templates('BossGameTable',s)

        s=Surfaces()
        s.rod([(0,0,.06),(0,0,2.34)],.049,t['iron'])
        s.rod([(0,0,2.12),(0,0,2.34)],[(1.48,1.48),(.027,.027)],t['ivory'],24)
        for i in range(8):
            a=TAU*i/8
            p=(1.48*math.cos(a),1.48*math.sin(a),2.12)
            s.rod([(0,0,2.32),p],.016,t['wood'],6)
        self.templates('DayParasol',s)

        for i,paint in enumerate(self.day_colors[:3]):
            s=Surfaces()
            for x in (-.94,.94):
                for y in (-.69,.69):
                    s.rod([(x,y,0),(x,y,2.48)],.04,t['wood'],8)
            for sec in range(10):
                y=-.72+.144*sec
                rise=.23*(1-(y/.73)**2)
                s.box((0,y,2.36+rise),(2.03,.152,.036),paint if sec%2==0 else t['ivory'])
            self.templates('Awning'+str(i+1),s)

        s=Surfaces()
        s.rod([(0,0,.0),(0,0,.46),(0,0,.97),(.08,0,1.10)],.036,t['iron'],8)
        s.box((0,0,.35),(.52,.42,.41),t['yellow'])
        for r in (.077,.12):
            s.round((.055,-.24,.39),(r,.08,r),t['blue'],16,rings=4)
        self.templates('BubbleBlower',s)

        s=Surfaces()
        s.round((0,0,.26),(.30,.48,.32),t['iron'],16)
        s.round((0,-.18,.38),(.17,.17,.18),t['ivory'],12)
        for x in (-.047,.047):
            s.rod([(x,0,.21),(x,-.015,.065)],.015,t['red'],7)
        s.rod([(0,-.23,.38),(0,-.31,.36)],[.042,.009],t['yellow'],8)
        self.templates('Pigeon',s)

        for name,paint in [('IceCreamCart',t['blue']),('PopcornCart',t['red'])]:
            s=Surfaces()
            s.box((0,0,.63),(1.48,.86,.83),paint)
            s.box((0,0,1.07),(1.57,.94,.067),t['ivory'])
            for x in (-.56,.56):
                s.rod([(x,-.50,.31),(x,-.42,.31)],.265,t['iron'],20)
                for y in (-.32,.32):
                    s.rod([(x,y,1.1),(x,y,1.87)],.029,t['iron'],8)
            s.box((0,0,1.89),(1.72,.96,.065),paint)
            for x in (-.44,-.22,0,.22,.44):
                s.round((x,-.21,1.15),(.16,.17,.21),t['ivory'],12,rings=4)
            self.templates(name,s)

        s=Surfaces()
        # Scalloped fabric, a subtle folded silhouette, and two recessed eye shapes.
        p=[]
        rows=12
        n=36
        for j in range(rows+1):
            q=j/rows
            for i in range(n):
                u=TAU*i/n
                radius=(.31*(1-q)**.65+.002)*(1+.16*(1-q)*math.cos(u*8))
                p.append((radius*math.cos(u),radius*.67*math.sin(u),q*.74+.057*(1-q)**4*math.cos(u*8)))
        f=[tuple(reversed(range(n)))]
        for j in range(rows):
            a,b=j*n,(j+1)*n
            f.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
        f.append(tuple(range(rows*n,(rows+1)*n)))
        s.add(p,f,t['ghost'],True)
        for x in (-.073,.073):
            s.round((x,-.12,.51),(.057,.042,.088),t['eye'],12)
        s.rod([(0,0,.72),(0,0,.88)],.017,t['iron'],7)
        self.templates('ClothGhost',s)

        s=Surfaces()
        mesh_polygon(s,[(-.54,.12),(-.35,.25),(-.20,.135),(-.08,.036),(-.08,.215),(0,.15),(.08,.215),
                       (.08,.036),(.20,.135),(.35,.25),(.54,.12),(.41,.078),(.29,-.085),
                       (.18,-.031),(.10,-.14),(0,-.10),(-.1,-.14),(-.18,-.031),(-.29,-.085),(-.41,.078)],.028,t['bat'])
        s.round((0,-.022,.02),(.19,.137,.29),t['eye'],14)
        self.templates('BatOrnament',s)

        s=Surfaces()
        for i in range(9):
            a=math.pi*i/8
            s.rod([(0,0,0),(.96*math.cos(a),0,-.92*math.sin(a))],.010,t['spider'],7)
        for j in (.29,.54,.77,.96):
            s.rod([(j*math.cos(math.pi*i/8),0,-j*.94*math.sin(math.pi*i/8)) for i in range(9)],.009,t['spider'],7)
        self.templates('SpiderWeb',s)

        for name,paint in [('PaperLantern',t['glass']),('PurpleLantern',t['violet'])]:
            s=Surfaces()
            s.round((0,0,-.125),(.42,.39,.49),paint,24,8,10)
            s.rod([(0,0,.105),(0,0,.16)],.104,t['brass'],16)
            s.rod([(0,0,-.39),(0,0,-.35)],.085,t['brass'],16)
            s.rod([(0,0,.16),(0,0,.29)],.017,t['iron'],8)
            self.templates(name,s)

        s=Surfaces()
        s.rod([(0,0,0),(0,0,.07)],.185,t['brass'],16)
        s.rod([(0,0,.067),(0,0,.36)],.092,t['ivory'],16)
        s.round((0,-.005,.407),(.10,.094,.157),t['flame'],14,rings=7)
        for x in (-.145,.145):
            for y in (-.145,.145):
                s.rod([(x,y,.063),(x,y,.57)],.017,t['iron'],8)
        s.box((0,0,.575),(.32,.32,.042),t['iron'])
        self.templates('NightCandle',s)

        s=Surfaces()
        for a in (0,TAU/3,TAU*2/3):
            x,y=math.cos(a),math.sin(a)
            s.rod([(.41*x,.41*y,.02),(.19*x,.19*y,.51),(.33*x,.33*y,.68)],.055,t['iron'])
        s.rod([(0,0,.59),(0,0,.68),(0,0,.78)],[.25,.42,.426],t['iron'],28)
        for i in range(5):
            a=TAU*i/5
            s.round((.17*math.cos(a),.17*math.sin(a),.83),(.15,.14,.24+.058*i),t['flame'],12,rings=5)
        self.templates('Brazier',s)

        s=Surfaces()
        s.rod([(0,0,.015),(0,0,.08)],.33,t['wood'],24)
        s.round((0,0,.25),(.55,.45,.39),t['glass'],24,10)
        s.rod([(0,0,.42),(.03,0,.50)],.046,t['leaf'],8)
        self.templates('FloatingLantern',s)

        scare=(KIT/'npc_scarecrow_final.glb')
        if not scare.is_file(): scare=KIT_ORIGIN/scare.name
        self.catalog['KitScarecrow']=fit_import(scare,'NPC kit scarecrow 1.90 m',1.9,yaw=-math.pi/2)
        pumpkin_paths=sorted((KIT_ORIGIN.parent/'tripo/pumpkin_prop').glob('**/model.glb'))
        self.catalog['KitPumpkin']=fit_import(pumpkin_paths[0],'NPC kit pumpkin .58 m',.58,'width',-math.pi/2)

    def swag(self,start,end,mode,lanterns=8,sag=.7,with_posts=False):
        t=self.tint
        s=Surfaces()
        def point(q):
            p=Vector(start).lerp(Vector(end),q)
            p.z-=sag*4*q*(1-q)
            return p
        s.rod([point(i/24) for i in range(25)],.027,t['iron'],7)
        if with_posts:
            for x,y,z in (start,end):
                s.rod([(x,y,H+.02),(x,y,z)],.058,t['iron'],12)
                s.rod([(x,y,H+.02),(x,y,H+.17)],.105,t['brass'],12)
        for i in range(1,lanterns+1):
            p=point(i/(lanterns+1))
            if mode=='night':
                self.spawn('PaperLantern' if i%4 else 'PurpleLantern',p,mode,scale=.91)
            else:
                mesh_polygon(s,[(-.19,0),(.19,0),(0,-.38)],.018,self.day_colors[i%len(self.day_colors)])
                for j in range(len(s.vertices)-6,len(s.vertices)):
                    s.vertices[j]=tuple(Vector(s.vertices[j])+p)
        o=s.mesh(f'{mode.title()} festoon',parent=self.roots[mode])
        o['mode']=mode
        self.counts[(mode,'Festoon')]+=1


def build_dressing():
    clear()
    d=Dressing()
    # The production gate front is N=-25; its flowerbed remains exactly 20m south.
    entry_shift=4
    for side in (-1,1):
        d.spawn('FlowerBox',(side*7.8,-55.5+entry_shift,H+.02),'day',.28*side)
        d.spawn('BalloonBundle',(side*8.8,-48.8+entry_shift,H+.79),'day',.21*side)
        d.spawn('Awning1' if side>0 else 'Awning2',(side*13.0,-35.7+entry_shift,H+.02),'day')
        d.spawn('ClothGhost',(side*8.47,-49+entry_shift,7.66),'night')
        d.spawn('ClothGhost',(side*8.7,-33+entry_shift,10.164),'night')
        d.spawn('SpiderWeb',(side*9.2,-32.67+entry_shift,11.544),'night')
        for i in range(4):
            d.spawn('BatOrnament',(side*(9.8+i*.85),-32.64+entry_shift,12.164+.5*math.sin(i)),'night',scale=.76)
        for i in range(3):
            d.spawn('KitPumpkin',(side*8.6+(i-1)*.48,-49.16+entry_shift+.28*i,H+.02),'night',i*.32,.70+.15*i)
        d.swag((side*15.3,-40+entry_shift,10.5),(side*4.0,-40+entry_shift,10.5),'night',9,with_posts=True)
        d.swag((side*15.3,-40+entry_shift,10.5),(side*4.0,-40+entry_shift,10.5),'day',10,with_posts=True)
        d.light('entrance-wash-'+str(side),side*8.65,-46+entry_shift,6.0,42,14)
    d.spawn('KitScarecrow',(12.0,-46.3+entry_shift,H+.02),'night',-.15)
    d.spawn('IceCreamCart',(-9.4,-46.2+entry_shift,H+.02),'day')
    d.spawn('PopcornCart',(9.4,-45.5+entry_shift,H+.02),'day')
    for i in range(8):
        d.spawn('Pigeon',(-4.2+1.15*i,-55.86+entry_shift+.2*math.sin(i),H+.03),'day',i*.55,.8)
    for x,y in [(-4.75,-51.8),(-3.3,-53.35),(-1.3,-54.42),(1.4,-54.39),(3.38,-53.2),(4.71,-51.9)]:
        d.spawn('NightCandle',(x,y+entry_shift,H+.44),'night',.12*x)

    for i,y in enumerate((110,122,134,146,158)):
        d.swag((-6.55,y,9.6),(6.55,y+.37,9.6),'day',10,.58,with_posts=True)
        side=(-1)**i
        d.swag((side*9.15,y-3,7.5),(side*9.15,y+4.3,7.5),'night',5,.44,with_posts=True)
        d.light('avenue-lamp-'+str(i),side*5.92,y,7.8,36,13)
    for i,y in enumerate((91,102,115,128,141)):
        for side in (-1,1):
            d.spawn('Awning'+str(1+(i%3)),(side*11.6,y,H+.025),'day',math.pi/2)
            d.spawn('FlowerBox',(side*7.45,y+1.6,H+.025),'day',math.pi/2)
            d.spawn('BatOrnament',(side*8.2,y,8.25+.3*math.sin(i)),'night',.2*side,.54)
            if i<4:
                d.spawn('PicnicSeatSet',(side*9.8,y-2.3,H+.025),'day',math.pi/2)
                d.spawn('DayParasol',(side*9.8,y-2.3,H+.025),'day')
            if i<3:
                d.spawn('SpiderWeb',(side*10.65,y+.95,7.52),'night',side*math.pi/2,1.04)
                d.spawn('ClothGhost',(side*9.12,y+1.1,6.89),'night',.4*side,.78)
            if i%2==0:
                d.spawn('KitPumpkin',(side*7.8,y-2.6,H+.02),'night',.32*i,.68)
    d.spawn('BubbleBlower',(-7.45,130.65,H+.02),'day',math.pi/2)
    d.spawn('BubbleBlower',(7.45,149.4,H+.02),'day',-math.pi/2)
    d.spawn('IceCreamCart',(9.2,161.8,H+.02),'day',-math.pi/2)
    for i,side in enumerate((-1,1)):
        d.spawn('BalloonBundle',(side*9.55,122.5+9*i,H+.84),'day',math.pi/2)
        d.spawn('Brazier',(side*8.5,130+7*i,H+.02),'night')

    center=read(ASSETS/'main-park-boss/layout.json')['statueSocket']
    games=['mahjong','showhand','doudizhu','holdem','blackjack','gomoku']
    tables=[]
    for i,game in enumerate(games):
        angle=TAU*i/len(games)
        x,y=center[0]+8*math.cos(angle),-center[2]+8*math.sin(angle)
        table=d.spawn('BossGameTable',(x,y,H+.023),'both',angle)
        table['gameDisplayRole']=game
        tables.append({'id':game,'position':[x,H+.023,-y],'diameter':2.4,'radiusToBoss':8})
    for i in range(8):
        a=math.radians(22.5+45*i)
        x,y=center[0]+12*math.cos(a),-center[2]+12*math.sin(a)
        d.spawn('Brazier',(x,y,H+.023),'night',a)
        d.spawn('FlowerBox',(x,y,H+.023),'day',a+math.pi/2,.71)
        d.light('court-brazier-'+str(i),x,y,H+1.03,22,6)
    for x,y in [(-17.2,189),(17.2,189),(-19.0,200),(19.0,200),(-15.9,212),(15.9,212)]:
        d.spawn('PicnicSeatSet',(x,y,H+.03),'day',-.22)
        d.spawn('DayParasol',(x,y,H+.03),'day')
    for x,y in [(-17.8,192),(17.8,192),(-17.1,210),(17.1,210)]:
        d.spawn('BalloonBundle',(x,y,H+.84),'day')
    for i,(x,y) in enumerate([(-21,244),(-14.5,247),(-7.4,242.3),(1.5,244.1),(7.7,250.1),(15.5,242.6),
                             (23,247),(31.5,244.3),(39.5,249.1),(-38,253),(-31.5,264.5),(-13,260.4)]):
        d.spawn('FloatingLantern',(x,y,.02),'night',math.sin(i))
    for x,y in [(-51,64),(-70,115)]:
        d.spawn('KitScarecrow',(x,y,H+.03),'night',math.pi/2)
        d.spawn('FlowerBox',(x+2,y+3,H+.03),'day')
        d.spawn('BalloonBundle',(x-2,y-3,H+.9),'day')

    for sign in (-1,1):
        for i in range(3):
            d.spawn('BatOrnament',(sign*(6.8+i*.84),57+i*.65,10.7+i*.37),'night',.27*sign,.59)
        for i in range(2):
            x,y=sign*(9.8+i*.7),51+i*11
            d.spawn('Awning'+str(i+1),(x,y,H+.02),'day',sign*.15)
            d.spawn('BalloonBundle',(x+sign*.64,y+.7,H+.44),'day')
            for j in range(2):
                d.spawn('KitPumpkin',(x+sign*.61,y+(.7*j),H+.02),'night',i+j*.6,.67+.12*j)
        d.swag((sign*4.4,50.5,8.8),(sign*12.6,50.5,8.35),'night',8,.56,with_posts=True)
        d.swag((sign*4.4,50.5,8.8),(sign*12.6,50.5,8.35),'day',10,.56,with_posts=True)

    counts={mode:{name:n for (m,name),n in sorted(d.counts.items()) if m==mode} for mode in ('both','day','night')}
    if sum(v for k,v in counts['night'].items() if 'Pumpkin' in k)+12 > sum(counts['night'].values())*.25:
        raise ValueError('Pumpkin placement ratio exceeds one quarter')
    editable('park-dressing')
    path=glb('park-dressing',instancing=True)
    write(SOURCES/'park-dressing-qa.json',{'runtimeSha256':sha(path),'placementCounts':counts,'displayTables':tables,
          'lightingInExistingPool':d.lights,'coordinateSystem':'Blender X east, Y north, Z height',
          'originAnchors':'approved v5 entrance and street shots; lake at runtime Y 0; court loaded from main-park-boss/layout.json'})
    print('DRESSING_COUNTS',counts,flush=True)


def catenary_link(s, center, forward, cross, half_length, side_radius, width, mat):
    n,m=16,7
    along,across=Vector(forward),Vector(cross)
    outside=along.cross(across).normalized()
    coords=[]
    for i in range(n):
        a=TAU*i/n
        direction=(along*math.cos(a)+across*math.sin(a)).normalized()
        pivot=Vector(center)+along*(half_length*math.cos(a))+across*(side_radius*math.sin(a))
        for j in range(m):
            b=TAU*j/m
            coords.append(tuple(pivot+width*(direction*math.cos(b)+outside*math.sin(b))))
    faces=[]
    for i in range(n):
        for j in range(m):
            a,b=i*m,((i+1)%n)*m
            k=(j+1)%m
            faces.append((a+j,a+k,b+k,b+j))
    s.add(coords,faces,mat,True)


def landscape_island(number, xyz, radii, depth, mats):
    rock,edge,green,tree,water=mats
    w,d=radii
    n=42
    levels=[(-depth,.10),(-depth*.80,.25),(-depth*.59,.41),(-depth*.34,.66),(-depth*.13,.96),
            (-depth*.035,1),(0,.922),(.75,.84)]
    points=[]
    for row,(z,r) in enumerate(levels):
        for i in range(n):
            a=TAU*i/n
            rough=1+.11*math.sin(3*a+number)+.049*math.cos(7*a-.5*row)+.024*math.sin(13*a)
            points.append((math.cos(a)*w*r*rough+row*.14, math.sin(a)*d*r*rough,
                           z+(1.27*math.sin(a*5+row*.41) if row>0 else .42*math.cos(a*6))))
    s=Surfaces()
    nverts=len(points)
    faces=[tuple(reversed(range(n)))]
    for row in range(len(levels)-1):
        a,b=row*n,(row+1)*n
        faces.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
    faces.append(tuple(range(nverts-n,nverts)))
    s.add(points,faces,rock)
    for j in range(1,len(faces)-1):
        if j>(len(levels)-3)*n:
            s.materials[j]=green
        elif (j//n) in (2,4) and ((j*11)%13)<7:
            s.materials[j]=edge
    s.materials[-1]=green
    for j in range(11):
        a=TAU*j/11+number*.32
        x,y=w*.62*math.cos(a),d*.57*math.sin(a)
        height=3.5+2.20*(.5+.5*math.sin(j*2.2+number))
        s.rod([(x,y,.1),(x,y,height)],[.25,.15],edge,8)
        for k in range(3):
            z=.9+k*height*.21
            grow=1.5-.27*k
            s.rod([(x,y,z),(x,y,z+2.5)],[(grow,grow),(.12,.12)],tree,10)
    for a in (.28+number*.11,2.35-number*.25,3.85+number*.15):
        x,y=w*.92*math.cos(a),d*.92*math.sin(a)
        h=depth*(.6+(math.sin(a+number)+1)*.16)
        s.rod([(x*.90,y*.90,.20),(x*.99,y*.99,-1.1),(x*1.02,y*1.02,-h*.25),(x*.96,y*.96,-h*.58),
               (x*.93,y*.93,-h)],[(.58,.10),(.68,.14),(.54,.13),(.30,.09),(.10,.055)],water,8)
    o=s.mesh('SkyIsland'+str(number))
    o.location=xyz
    o['noCameraOcclusion']=True
    return o


def dragon_geometry(ink,membrane,ridge,eye):
    anchor=empty('DressingDragon',(250,213,216))
    s=Surfaces()
    def path(count,fn):
        return [fn(i/(count-1)) for i in range(count)]
    # Long tapered back and tail, jointed neck, separate jaw and bone-like spines.
    s.rod(path(42,lambda t:(0,-3.2+7*t,.09+.62*math.sin(math.pi*t))),
          [(1.0+.38*math.sin(math.pi*t),.56+.34*math.sin(math.pi*t)) for t in path(42,lambda t:t)],ink,24)
    s.rod(path(39,lambda t:(2.35*math.sin(t*math.pi*1.38)*t,3.45+12*t,.33-1.85*t+.72*math.sin(t*TAU))),
          [(max(.055,.99*(1-t)**.82),max(.045,.51*(1-t)**.81)) for t in path(39,lambda t:t)],ink,20)
    s.rod(path(31,lambda t:(0,-1.9-6.4*t,.42+1.42*t+.85*math.sin(t*math.pi))),
          [(.91-.49*t,.77-.46*t) for t in path(31,lambda t:t)],ink,24)
    s.round((0,-8.35,1.91),(1.36,2.34,1.05),ink,24,rings=12)
    s.round((0,-9.43,1.69),(.89,1.49,.61),ink,22,rings=9)
    s.round((0,-8.95,1.48),(1.05,1.88,.23),ridge,20,rings=7)
    for side in (-1,1):
        s.rod([(side*.49,-8.18,2.17),(side*.73,-7.73,2.89),(side*.92,-6.87,3.21)],[.194,.13,.025],ridge,12)
        s.round((side*.423,-9.02,2.01),(.165,.26,.125),eye,12,rings=5)
        for k,y in enumerate((-.85,2.15)):
            s.rod([(side*.77,y,.08),(side*1.77,y+.84,-.78),(side*2.36,y+1.84,-1.03),(side*2.13,y+3.17,-1.25)],
                  [.41,.34,.28,.12],ink,13)
            for j in range(3):
                x=side*(2.00+.14*j)
                s.rod([(x,y+2.89,-1.19),(x+side*.29,y+3.52,-1.18),(x+side*.51,y+3.67,-1.3)],
                      [.107,.075,.019],ridge,8)
    for j in range(12):
        y=-5+j*1.18
        z=2.16 if y< -2 else max(-.12,.94-y*.095)
        s.rod([(0,y,z-.13),(0,y+.16,z+.52),(0,y+.55,z+.33)],[.14,.08,.023],ridge,9)
    s.mesh('Dragon torso, neck, claws and tail',parent=anchor)

    for side,key in [(-1,'L'),(1,'R')]:
        wing=empty('DressingDragonWing'+key,(side*.86,-.50,.64),anchor)
        s=Surfaces()
        outline=[(.06,0,.03),(2.4,-2.15,.62),(6.4,-3.55,1.02),(11.95,-3.43,.86),
                 (11.12,-1.0,-.02),(10.2,1.85,-.43),(8.63,1.14,-.28),(7.95,4.12,-.49),
                 (6.19,2.61,-.25),(5.23,5.22,-.67),(4.30,3.53,-.25),(2.78,4.25,-.29),(1.38,2.65,.24)]
        outline=[Vector((side*x,y,z)) for x,y,z in outline]
        periphery=[]
        for a,b in zip(outline,outline[1:]+outline[:1]):
            periphery.extend(a.lerp(b,j/3) for j in range(3))
        n=len(periphery)
        middle=Vector((side*4.25,.28,.25))
        verts=[]
        rows=5
        for sign in (-1,1):
            for j in range(rows):
                r=.19+(1-.19)*j/(rows-1)
                for i,end in enumerate(periphery):
                    p=middle.lerp(end,r)
                    p.z+=sign*.045+math.sin(TAU*i/n*4)*.14*(1-r)*math.sin(r*math.pi)
                    verts.append(tuple(p))
        faces=[]
        slab=rows*n
        for shift in (0,slab):
            for j in range(rows-1):
                a,b=shift+j*n,shift+(j+1)*n
                faces.extend((a+i,a+(i+1)%n,b+(i+1)%n,b+i) for i in range(n))
            faces.append(tuple(range(shift,shift+n)))
        o, q=slab-n,2*slab-n
        faces.extend((o+i,o+(i+1)%n,q+(i+1)%n,q+i) for i in range(n))
        s.add(verts,faces,membrane,True)
        for j in (2,3,5,7,9,11):
            p=outline[j]
            s.rod([(0,0,.036),tuple(middle.lerp(p,.45)+Vector((0,0,.13))),tuple(p)],
                  [.16,.11,.029],ridge,11)
        s.mesh('Dragon shaped membrane and spars '+key,parent=wing)
    return anchor


def build_background():
    clear()
    rock=material('Sky basalt plum','526277',.82)
    edge=material('Sky leading stratum','6A7481',.79)
    green=material('Sky moss surface','577354',.84)
    leaf=material('Sky far trees','435964',.89)
    water=material('Sky luminous waterfall','789DAE',.49,glow=.69)
    metal=material('Sky oxidized iron','5E656D',.69)
    bulb=material('Sky chain-lantern','C89C6F',.49,glow=1.58)
    body=material('Sky dragon basalt scales','5E6789',.68)
    sail=material('Sky dragon wine membranes','66546C',.80)
    ridge=material('Sky dragon structural ridges','556478',.74)
    eye=material('Sky dragon-eye','C9A27E',.51,glow=.88)
    islands=[(-147,243,120),(148,275,160),(-200,349,210),(91,470,260)]
    widths=[(31,23),(37,22),(32,24),(29,20)]
    depths=[42,55,51,44]
    for i,(p,s,d) in enumerate(zip(islands,widths,depths),1):
        landscape_island(i,p,s,d,(rock,edge,green,leaf,water))
    chain=Surfaces()
    lights=Surfaces()
    for i,(a,b) in enumerate(zip(islands,islands[1:])):
        first=Vector(a)
        last=Vector(b)
        heading=(last-first).normalized()
        first+=heading*widths[i][0]*.70
        last-=heading*widths[i+1][0]*.70
        first.z=a[2]-2.5
        last.z=b[2]-3.8
        sag=35+i*7
        count=math.ceil((last-first).length/3.0)
        def point(t):
            return first.lerp(last,t)+Vector((0,0,-sag*4*t*(1-t)))
        for j in range(count+1):
            p=point(j/count)
            forward=(point(min(1,(j+1)/count))-point(max(0,(j-1)/count))).normalized()
            horizontal=forward.cross(Vector((0,0,1))).normalized()
            cross=horizontal if j%2 else forward.cross(horizontal).normalized()
            catenary_link(chain,p,forward,cross,1.81,.83,.145,metal)
        p=point(.37+.12*i)
        lights.rod([tuple(p),tuple(p-Vector((0,0,3.4)))],.116,metal,8)
        lights.round(tuple(p-Vector((0,0,3.55))),(1.75,1.75,2.25),bulb,18,rings=8)
    for o in (chain.mesh('Suspended iron chain links'),lights.mesh('Three chain lanterns')):
        o['noCameraOcclusion']=True
    dragon=dragon_geometry(body,sail,ridge,eye)
    tri=sum(triangle_count(obj) for obj in dragon.children_recursive if obj.type=='MESH')
    if not 10000<=tri<=15000:
        raise ValueError('Dragon topology outside 10k–15k: '+str(tri))
    editable('isles-and-dragon')
    path=glb('isles-and-dragon')
    write(SOURCES/'isles-and-dragon-qa.json',{'sha256':sha(path),'dragonTriangles':tri,
        'islands':[[x,z,-y] for x,y,z in islands],'chainLanterns':3,'periodSeconds':90,'flapHz':.8,
        'collision':False,'shadows':False})
    print('DRAGON_SKY',tri,flush=True)


def ring_band(s, center, inside, outside, zdepth, material, n=128):
    x,y,z=center
    profile=[(inside,-zdepth/2),(outside,-zdepth/2),(outside,zdepth/2),(inside,zdepth/2)]
    verts=[(x+r*math.cos(TAU*i/n),y+d,z+r*math.sin(TAU*i/n)) for i in range(n) for r,d in profile]
    faces=[]
    for j in range(n):
        a,b=j*4,((j+1)%n)*4
        faces.extend((a+i,a+(i+1)%4,b+(i+1)%4,b+i) for i in range(4))
    s.add(verts,faces,material,True)


def build_flight():
    clear()
    stone=material('Aviation ring dressed granite','B8AF9D',.73)
    iron=material('Aviation wings steel','9B9DA3',.39,1)
    gold=material('Aviation ring tracer brass','D1AD76',.42,1)
    glow=material('Aviation ring amber 2400K','E7B073',.43,glow=2.55,glow_tone='FFB46A')
    spark=material('Aviation ring particle trail','F4C98C',.59,glow=2.1)
    center=(0,56,H+12)
    s=Surfaces()
    ring_band(s,center,4.6,5.00,.42,stone)
    ring_band(s,(center[0],center[1]-.219,center[2]),4.775,4.83,.036,gold)
    ring_band(s,(center[0],center[1]+.219,center[2]),4.775,4.83,.036,gold)
    for sign in (-1,1):
        x=6*sign
        s.rod([(x,56,H),(x,56,H+.14)],.426,stone,24)
        s.rod([(x,56,H+.075),(x*.83,56,H+4.0),(sign*3.67,56,H+8.75)],
              [(.29,.24),(.218,.206),(.158,.17)],iron,14)
        for y in (55.60,56.40):
            s.rod([(x,y,H+.1),(x* .72,56,H+5.3)],.056,iron,10)
    o=s.mesh('Dressing flight ring Ø10 / Ø9.2 with 12m foundations')
    o['mode']='both'
    night=empty('FlightNight',mode='night')
    s=Surfaces()
    for y in (55.782,56.218):
        ring_band(s,(0,y,H+12),4.718,4.772,.029,glow)
    o=s.mesh('Night amber rim',parent=night)
    o['mode']='night'
    holder=empty('FlightParticles',center,night,'night')
    particles=Surfaces()
    for i in range(20):
        a=TAU*i/20
        r=4.35+.12*math.sin(i*1.9)
        particles.round((r*math.cos(a),.21*math.sin(i*.48),r*math.sin(a)),(.095,.12,.10),spark,10,rings=4)
    o=particles.mesh('Ring orbit accents',parent=holder)
    o['noCastShadow']=True
    editable('flight-ring')
    path=glb('flight-ring')
    write(SOURCES/'flight-ring-qa.json',{
        'sha256':sha(path),'center':[0,H+12,-56],'outerDiameter':10,'innerDiameter':9.2,
        'centerAboveGround':12,'supportSpacing':12})
    print('FLIGHT_RING_READY',flush=True)


def register_pack():
    contents={}
    for role,stem in [('dressing','park-dressing'),('background','isles-and-dragon'),('flight','flight-ring'),('boss','boss-6m')]:
        path=OUT/(stem+'.glb')
        editable_path=SOURCES/(stem+'.blend')
        contents[role]={
            'url':'/'+path.relative_to(ROOT).as_posix(),'sha256':sha(path),'bytes':path.stat().st_size,
            'source':editable_path.relative_to(ROOT).as_posix(),'sourceSha256':sha(editable_path),
        }
    court=read(ASSETS/'main-park-boss/layout.json')
    dressing=read(SOURCES/'park-dressing-qa.json')
    flight=read(SOURCES/'flight-ring-qa.json')
    background=read(SOURCES/'isles-and-dragon-qa.json')
    data={
        'schemaVersion':1,'status':'dimension-validation-prototypes','assets':contents,'coordinates':'Three.js X east, Y up, Z south',
        'dayNodes':['DressingDay'],'nightNodes':['DressingNight','FlightNight'],'modeTransition':'exclusive',
        'lightMarkers':dressing['lightingInExistingPool'],'placementCounts':dressing['placementCounts'],
        'boss':{'anchor':court['statueSocket'],'yaw':0,'heightMeters':6,'displayTables':dressing['displayTables']},
        'flight':flight,
        'sky':{'islands':background['islands'],'chainLanterns':3,'orbit':{
            'center':[0,215,-258],'radii':[203,152],'periodSeconds':90,'flapHz':.8}},
    }
    write(OUT/'layout.json',data)
    print('DRESSING_MANIFEST_READY',flush=True)


if __name__ == '__main__':
    OUT.mkdir(parents=True,exist_ok=True)
    SOURCES.mkdir(parents=True,exist_ok=True)
    action=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else 'all'
    if action in ('all','boss'):
        build_boss()
    if action in ('all','dressing'):
        build_dressing()
    if action in ('all','background'):
        build_background()
    if action in ('all','flight'):
        build_flight()
    if action in ('all','register'):
        register_pack()
