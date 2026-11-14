"""Four independently authored H source revisions; F/G inputs stay read-only.

CPU construction only.  No render is started by this tool.  Official Ghibli
stills and licensed Donguri views are modelling references, never texture data.
"""
from pathlib import Path
import argparse, bpy, bmesh, importlib.util, json, math, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--character', choices=['oshira', 'kamaji', 'turnip-head', 'boh'], required=True)
parser.add_argument('--batch', required=True)
parser.add_argument('--derive-runtime-from', default='')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
saved = sys.argv
sys.argv = [sys.argv[0]]
spec = importlib.util.spec_from_file_location('_h_helper_g', ROOT / 'tools/world-v1-build-cast-detail-g-forest-human.py')
G = importlib.util.module_from_spec(spec)
spec.loader.exec_module(G)
sys.argv = saved
A = G.A
TAU = math.tau
OUT = ROOT / 'assets/production/world-v1/cast-detail-h' / args.batch
A.TARGET = OUT


def write(path, data):
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def meshes():
    return [o for o in A.CTX['root'].children_recursive if o.type == 'MESH']


def discard(obj):
    if obj in A.PARTS:
        A.PARTS.remove(obj)
    bpy.data.objects.remove(obj, do_unlink=True)


def hmat(name, color, rough=.74, kind='solid', metallic=0):
    m = G.mat('H_helper_' + name, color, rough, kind)
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Emission Strength'].default_value = 0
    bs.inputs['Metallic'].default_value = metallic
    m['H_referencePixelsUsed'] = False
    return m


def reset_rig():
    rig = A.CTX['rig']
    rig.animation_data.action = None
    for t in rig.animation_data.nla_tracks:
        t.mute = True
    for b in rig.pose.bones:
        b.rotation_mode = 'XYZ'
        b.rotation_euler = (0, 0, 0)
        b.location = (0, 0, 0)
        b.scale = (1, 1, 1)
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()


def bone_edit(name, head, tail, parent=None):
    rig = A.CTX['rig']
    bpy.ops.object.select_all(action='DESELECT')
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    p = A.CTX['prefix']
    b = rig.data.edit_bones.get(p + name) or rig.data.edit_bones.new(p + name)
    b.head, b.tail = head, tail
    if parent:
        b.parent = rig.data.edit_bones[p + parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.select_set(False)
    rig.pose.bones[p + name].rotation_mode = 'XYZ'


def reweight(obj, func):
    obj.vertex_groups.clear()
    groups = {}
    for v in obj.data.vertices:
        ws = {k: max(0, float(w)) for k, w in func(v.co).items()}
        total = sum(ws.values())
        if not total:
            raise RuntimeError('No positive skin weight')
        for name, w in ws.items():
            if w <= 0:
                continue
            g = groups.setdefault(name, obj.vertex_groups.get(A.CTX['prefix'] + name) or obj.vertex_groups.new(name=A.CTX['prefix'] + name))
            g.add([v.index], w / total, 'REPLACE')


def skin_blend(p, lo, hi):
    u = max(0, min(1, (p[2] - lo) / (hi - lo)))
    u = u * u * (3 - 2 * u)
    return {'Spine': 1 - u, 'Head': u}


def real_surface(obj, x, z, start=3):
    hit, p, normal, index = obj.ray_cast(Vector((x, start, z)), Vector((0, -1, 0)))
    if not hit:
        raise RuntimeError('Face detail outside actual sculpted surface: ' + str((x, z)))
    return p.y


def curve_surface(name, points, obj, offset, radius, mat, bone='Head'):
    return A.tube(name, [(x, real_surface(obj, x, z) + offset, z) for x, z in points], radius, mat, bone, 10, 5)


def rounded_strip(name, points, widths, depths, mat, bone='Head', steps=48):
    """Closed transported ribbon, not a flat hair board or circular rope."""
    ps = [Vector(p) for p in points]
    verts, faces, uv = [], [], []
    previous = None
    sides = 12
    def evaluate(q):
        at = min(len(ps) - 2, int(q * (len(ps) - 1)))
        t = q * (len(ps) - 1) - at
        a, b, c, d = [ps[k] for k in [max(0, at - 1), at, at + 1, min(len(ps) - 1, at + 2)]]
        return .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t)
    for i in range(steps + 1):
        u = i / steps
        p = evaluate(u)
        axis = (evaluate(min(1, u + .001)) - evaluate(max(0, u - .001))).normalized()
        ref = Vector((0, 0, 1)) if abs(axis.z) < .94 else Vector((0, 1, 0))
        side = (previous - axis * previous.dot(axis)).normalized() if previous is not None else axis.cross(ref).normalized()
        normal = axis.cross(side).normalized()
        previous = side
        w = float(G.np.interp(u, G.np.linspace(0, 1, len(widths)), widths))
        d = float(G.np.interp(u, G.np.linspace(0, 1, len(depths)), depths))
        for j in range(sides):
            a = j / sides * TAU
            verts.append(tuple(p + side * w * math.cos(a) + normal * d * math.sin(a)))
            uv.append((j / sides, u))
    for i in range(steps):
        for j in range(sides):
            a = i * sides + j
            b = i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces.extend([tuple(range(sides - 1, -1, -1)), tuple(steps * sides + j for j in range(sides))])
    return A.mesh(name, verts, faces, mat, bone, uv)


def shell(name, profiles, material, bone='Head', sides=96):
    """Lathed vessel with authored outer, rim and inner profile, genuinely open."""
    verts, faces, uv = [], [], []
    for k, (z, rx, ry, cy) in enumerate(profiles):
        for j in range(sides):
            a = j / sides * TAU
            verts.append((rx * math.cos(a), cy + ry * math.sin(a), z))
            uv.append((j / sides, k / (len(profiles) - 1)))
    for k in range(len(profiles) - 1):
        for j in range(sides):
            a = k * sides + j
            b = k * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    return A.mesh(name, verts, faces, material, bone, uv)


def surface_disk(name, obj, cx, cz, rx, rz, material, offset=.002, depth=.002, bone='Head'):
    verts, faces, uv = [], [], []
    sides, rings = 64, 10
    for i in range(rings + 1):
        r = max(.0001, i / rings)
        for j in range(sides):
            a = j / sides * TAU
            x, z = cx + rx * r * math.cos(a), cz + rz * r * math.sin(a)
            verts.append((x, real_surface(obj, x, z) + offset + depth * (1 - r * r), z))
            uv.append((.5 + .5 * r * math.cos(a), .5 + .5 * r * math.sin(a)))
    for i in range(rings):
        for j in range(sides):
            a = i * sides + j
            b = i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    return A.mesh(name, verts, faces, material, bone, uv)


def native_additions(row, additions):
    """Add real newly weighted joints to every existing semantic performance."""
    rig = A.CTX['rig']
    for label, name in row['clips'].items():
        action = bpy.data.actions[name]
        rig.animation_data.action = action
        lo, hi = action.frame_range
        for f in range(round(lo), round(hi) + 1, 2):
            u = (f - lo) / max(1, hi - lo)
            for bone, rot, phase in additions:
                wave = math.sin(u * TAU + phase) if label != 'greet' else math.sin(u * math.pi) ** 2
                amount = .22 if label == 'idle' else 1
                b = rig.pose.bones[A.CTX['prefix'] + bone]
                b.rotation_euler = tuple(v * wave * amount for v in rot)
                b.keyframe_insert('rotation_euler', frame=f, group=b.name)
    rig.animation_data.action = None


def sculpt_oshira(row):
    # chihiro048: one continuous radish deity, red vessel and broad hanging
    # white moustache. Licensed front/back product views additionally reveal
    # the red loincloth and small feet; they are recorded as secondary refs.
    for obj in list(meshes()):
        discard(obj)
    white = hmat('oshira_radish_porcelain_skin', (.81, .805, .725), .77, 'skin')
    crease = hmat('oshira_restrained_natural_crease', (.32, .32, .25), .88)
    ink = hmat('oshira_tiny_relaxed_eyes', (.035, .040, .027), .70)
    red = hmat('oshira_lacquer_sake_vessel', (.54, .025, .019), .29)
    inner = hmat('oshira_bowl_inner_warm_wood', (.36, .13, .045), .64)
    cloth = hmat('oshira_actual_red_loincloth', (.57, .027, .022), .88, 'cloth')
    prof = [(.30,.30,.28,0),(.40,.48,.34,-.01),(.60,.61,.43,0),(.88,.65,.46,.005),(1.12,.60,.42,.005),(1.38,.55,.37,0),(1.63,.49,.33,-.008),(1.83,.445,.30,-.012),(1.98,.36,.27,-.012),(2.025,.18,.15,-.01),(2.03,.004,.004,0)]
    A.loft('H continuous tapering radish belly neck and head', prof, white, sides=112, weight=lambda p:skin_blend(p,1.37,1.76))
    for sign, side in [(1,'L'),(-1,'R')]:
        bone_edit('Arm_' + side, (sign*.51,0,1.37), (sign*.77,.04,.83), 'Spine')
        bone_edit('Leg_' + side, (sign*.23,0,.42), (sign*.22,.07,.10), 'Root')
        arm = A.tube('H soft tapering radish arm ' + side, [(sign*.49,0,1.42),(sign*.69,.01,1.19),(sign*.77,.08,.94),(sign*.81,.16,.86)], [.17,.16,.115,.075], white, 'Arm_'+side, 32, 12)
        reweight(arm, lambda p,s=side: {'Spine':1-max(0,min(1,(abs(p.x)-.43)/.18)), 'Arm_'+s:max(0,min(1,(abs(p.x)-.43)/.18))})
        A.tube('H short haunch and planted heel '+side,[(sign*.24,0,.44),(sign*.245,.025,.25),(sign*.21,.07,.10)],[.21,.155,.09],white,'Leg_'+side,32,12)
        A.orb('H radish broad little foot '+side,(sign*.21,.12,.071),(.12,.17,.072),white,'Leg_'+side,40,22)
        for j in range(4):
            A.orb('H actual soft radish toe '+side+str(j),(sign*.21+(j-1.5)*.046,.245-.006*abs(j-1.5),.055),(.026,.046,.039),white,'Leg_'+side,20,12)
        # Large drooping white root-like whiskers, not six black pen strokes.
        A.tube('H characteristic hanging white moustache '+side,[(sign*.075,.324,1.52),(sign*.245,.405,1.47),(sign*.39,.455,1.32),(sign*.46,.443,1.16),(sign*.39,.423,1.105)],[.045,.115,.134,.084,.006],white,'Head',40,12)
    skin = A.fuse_parts(white,.0085)
    # Whisker/face remain attached to the native Head; the torso has gradual
    # Head/Spine weights, and the arm roots blend into the actual shoulders.
    for sign,side in[(1,'L'),(-1,'R')]:
        curve_surface('H barely open calm radish eye '+side,[(sign*(.15+u*.047),1.77+.009*math.sin(u*math.pi)) for u in[-1,-.75,-.5,-.25,0,.25,.5,.75,1]],skin,.0024,.0030,ink)
        curve_surface('H physical eyelid brow relief '+side,[(sign*(.16+u*.061),1.80+.016*math.sin((u+1)*math.pi/2))for u in[-1,-.5,0,.5,1]],skin,.002,.005,white)
        for j in range(2):
            curve_surface('H short radish cheek fold '+side+str(j),[(sign*.235,1.66-j*.035),(sign*.295,1.665-j*.038),(sign*.32,1.69-j*.04)],skin,.0018,.0012,crease)
    curve_surface('H tiny pursed radish mouth',[(-.032,1.482),(-.017,1.472),(0,1.476),(.017,1.472),(.032,1.482)],skin,.0025,.0023,crease)
    # True upside-down sake cup silhouette, a thin turned foot ring and inner
    # warm bowl bottom, distinct from the old solid red capsule/circle.
    shell('H red sake bowl broad curved outer surface',[(1.994,.47,.343,-.01),(2.005,.525,.376,-.01),(2.020,.538,.38,-.01),(2.036,.515,.36,-.01),(2.072,.37,.264,-.01),(2.102,.155,.112,-.01),(2.128,.143,.105,-.01),(2.141,.144,.105,-.01),(2.141,.122,.085,-.01),(2.125,.12,.083,-.01)],red)
    shell('H actually recessed sake cup foot interior',[(2.125,.120,.083,-.01),(2.111,.080,.055,-.01),(2.106,.003,.003,-.01)],inner)
    # F did not have the character's red loincloth. A true curved thickness
    # panel follows the lower belly and closes with a tied rear cord.
    vv=[];ff=[];uv=[]
    for i in range(25):
        u=i/24;z=.25+.39*u;width=.17+.075*u
        for j in range(25):
            x=(j/24-.5)*width*2;y=.335+.030*math.sin(u*math.pi)-.025*(x/width)**2
            vv.append((x,y,z+.012*math.cos(j/24*math.pi*4)*math.sin(u*math.pi)));uv.append((j/24,u))
    for i in range(24):
        for j in range(24):a=i*25+j;ff.append((a,a+1,a+26,a+25))
    apron=A.mesh('H actual red fabric loincloth panel',vv,ff,cloth,'Spine',uv)
    sol=apron.modifiers.new('H red cloth real hem thickness','SOLIDIFY');sol.thickness=.006;bpy.context.view_layer.objects.active=apron;bpy.ops.object.modifier_apply(modifier=sol.name)
    A.tube('H red loincloth waistband',[(.51*math.cos(a),.33*math.sin(a),.63)for a in[k/96*TAU for k in range(97)]],.010,cloth,'Spine',12,1)
    A.tube('H tied loincloth bow at rear',[(-.035,-.335,.63),(-.085,-.352,.58),(-.07,-.352,.65),(0,-.34,.63),(.07,-.352,.65),(.085,-.352,.58),(.035,-.335,.63)],.010,cloth,'Spine',12,7)
    row['specificRevision']='H completely reauthored continuous radish body/head, broad white drooping root moustache, tiny inset calm eyes/eyelid relief, actual curved open sake vessel and recessed ring, separate soft toes/haunches, red sewn loincloth/back tie. No second generic head exists in this source. Original four native performances and named sockets retained.'
    row['referenceImages']=['https://www.ghibli.jp/gallery/chihiro048.jpg']
    row['secondaryReferenceSources']=['https://www.donguri-sora.com/item/48080.html']
    row['remaining']=['Source front/back/side/face and native greet images not yet rendered; no visual acceptance claimed.','Exact film silhouette remains under review; licensed figure was used only to clarify three-dimensional costume/vessel construction.','Runtime floating extra head was excluded from original source and is a separate instance/render investigation, not claimed fixed by this art.']


def sculpt_kamaji(row):
    # The viewed chihiro013 close-up has a long drooping nose, almost wire-thin
    # spectacle rims and a broad bristled moustache, not a ball nose/rope fan.
    skin=next(m for o in meshes()for m in o.data.materials if 'kamaji_aged_skin' in m.name)
    coat=next(m for o in meshes()for m in o.data.materials if 'kamaji_charcoal_workwear' in m.name)
    for obj in list(meshes()):
        names=[m.name.lower()for m in obj.data.materials]
        if skin in list(obj.data.materials)and 'continuous_' in obj.name:
            ids={v.index for v in obj.data.vertices if v.co.z>.88 and any(obj.vertex_groups[g.group].name==A.CTX['prefix']+'Head'and g.weight>.5 for g in v.groups)}
            bm=bmesh.new();bm.from_mesh(obj.data);bm.verts.ensure_lookup_table();bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index in ids],context='VERTS');bm.to_mesh(obj.data);bm.free()
        elif any(k in obj.name.lower()for k in['spectacle','moustache','wrinkle','lens','bristle']):
            discard(obj)
    face=hmat('kamaji_sculpted_mature_skin',(.60,.41,.265),.76,'skin')
    dark=hmat('kamaji_fine_age_fold',(.22,.13,.082),.88)
    beard=hmat('kamaji_matte_wiry_moustache',(.40,.37,.30),.94,'hair')
    lens=hmat('kamaji_opaque_smoked_glass',(.017,.024,.027),.21)
    wire=hmat('kamaji_very_thin_old_metal_frames',(.27,.25,.21),.33,'solid',.55)
    A.loft('H old tilted cranium with hollow temples cheek and chin',[(.915,.065,.075,.105),(.95,.105,.085,.115),(1.02,.155,.11,.13),(1.12,.185,.145,.125),(1.23,.188,.145,.12),(1.33,.155,.126,.10),(1.385,.095,.079,.085),(1.399,.012,.012,.08)],face,'Head',sides=112)
    # True bridge, alae and downward hanging nasal tip form one sculpt.
    A.tube('H Kamaji long hanging nose bridge',[(0,.247,1.275),(0,.287,1.235),(0,.365,1.16),(0,.411,1.092),(0,.390,1.055)],[.035,.046,.059,.063,.026],face,'Head',40,12)
    for sign,side in[(1,'L'),(-1,'R')]:
        A.orb('H flat nose wing '+side,(sign*.053,.360,1.091),(.043,.034,.030),face,'Head',36,22)
        A.tube('H pointed long elder ear '+side,[(sign*.163,.11,1.20),(sign*.220,.095,1.265),(sign*.235,.095,1.14),(sign*.185,.12,1.096)],[.028,.022,.026,.018],face,'Head',28,8)
        A.orb('H sagging temple cheek '+side,(sign*.135,.220,1.112),(.064,.027,.089),face,'Head',36,22)
    skull=A.fuse_parts(face,.0040)
    for sign,side in[(1,'L'),(-1,'R')]:
        # The lenses are dark reflective solids, with no luminous white eye.
        cx=sign*.115;cz=1.253
        A.orb('H restrained actual round smoked lens '+side,(cx,.291,cz),(.102,.006,.105),lens,'Head',64,32)
        A.tube('H fine circular spectacle metal rim '+side,[(cx+.106*math.cos(a),.299,cz+.109*math.sin(a))for a in[k/96*TAU for k in range(97)]],.0028,wire,'Head',10,1)
        A.tube('H folded spectacle temple arm '+side,[(sign*.217,.292,1.26),(sign*.22,.19,1.272),(sign*.205,.11,1.23)],.0024,wire,'Head',10,8)
        A.orb('H shadowed nasal underside '+side,(sign*.035,.391,1.066),(.014,.004,.007),dark,'Head',24,16)
        for j in range(3):
            curve_surface('H shallow forehead age line '+side+str(j),[(sign*.03,1.330+j*.014),(sign*.075,1.335+j*.014),(sign*.115,1.330+j*.014)],skull,.001,.0011,dark)
        curve_surface('H temple to cheek actual old fold '+side,[(sign*.166,1.19),(sign*.17,1.14),(sign*.145,1.08)],skull,.0015,.0014,dark)
        bone_edit('H_Bristle_'+side,(sign*.055,.34,1.09),(sign*.31,.34,1.09),'Head')
        # Overlapping flattened swept bristle clusters, with irregular fine
        # forks, replace six identical circular spaghetti curves each side.
        for j in range(16):
            u=j/15;start=(sign*(.025+.05*u),.342,1.095-.016*u)
            middle=(sign*(.16+.10*u),.376,1.040+.038*math.sin(u*math.pi))
            end=(sign*(.39+.050*math.sin(j*1.7)),.342-.015*u,1.075+.105*(u-.5))
            strip=rounded_strip('H individual coarse swept moustache cluster '+side+str(j),[start,middle,end],[.004,.018,.009,.0004],[.003,.007,.004,.0002],beard,'H_Bristle_'+side,32)
            for k in range(2):
                p1=Vector(middle).lerp(Vector(end),.65);p1.z+=(k-.5)*.007
                p2=Vector(end)+Vector((sign*.022,0,(k-.5)*.012))
                A.tube('H fine moustache split tip '+side+str(j)+'-'+str(k),[tuple(p1),tuple(p2)],[.0019,.00025],beard,'H_Bristle_'+side,6,4)
        # Cloth identity: overlapping work collar, seam/rolled six cuffs, and
        # actual material differences between coarse coat and worn edging.
        facing=hmat('kamaji_worn_workwear_facing',(.12,.102,.13),.91,'cloth')
        rounded_strip('H working tunic turned collar '+side,[(sign*.09,.12,.94),(sign*.16,.18,.85),(sign*.23,.15,.72)],[.025,.029,.024],[.008,.009,.007],facing,'Spine',32)
        for index in range(3):
            parent='Arm_'+side if index==0 else'Arm_'+str(index)+side
            p=Vector((sign*(.84+index*.16),.12,.70-index*.14))
            end=Vector((sign*(.79+index*.16),.10,.71-index*.14))
            A.tube('H rolled thick work sleeve cuff '+str(index)+side,[tuple(end),tuple(p-Vector((sign*.008,0,0)))],[.035,.037],facing,'G_Fore_'+str(index)+side,24,8)
            for j in range(4):
                # Existing G six palms/four two-joint fingers stay weighted to
                # their actual G_WorkFinger bones; add fine dorsal knuckles.
                base=p+Vector(((j-1.5)*.018,.014,-.028));joint=base+Vector((0,.013,-.030))
                A.orb('H worker small dorsal finger knuckle '+str(index)+side+str(j),tuple(joint+Vector((0,.007,0))),(.009,.0045,.010),skin,'G_WorkFinger_'+str(index)+side+str(j),20,12)
    A.tube('H delicate spectacle arched bridge',[(-.011,.301,1.255),(0,.307,1.269),(.011,.301,1.255)],.0028,wire,'Head',10,8)
    native_additions(row,[('H_Bristle_L',(.018,0,.022),0),('H_Bristle_R',(-.012,0,-.019),.6)])
    row['specificRevision']='H reconstructed mature tapered cranium and cheek planes, long drooping nose/alae/nostrils, shallow forehead/temple age folds and pointed ears. Thin opaque smoked-lens spectacles replace thick rims; 32 flattened forked moustache clusters have two new actual weighted native joints. All six long arms, six palms and 24 existing two-joint working fingers retained; added work-collar layers, six thick rolled cuffs and dorsal finger knuckles.'
    row['referenceImages']=['https://www.ghibli.jp/gallery/chihiro013.jpg','https://www.ghibli.jp/gallery/chihiro048.jpg']
    row['remaining']=['Source multi-angle, face and native six-arm greet images pending; actual visual review and rework are required.','Film moustache density, shoulder transitions, hand contact and aged facial proportions remain under review; not final original likeness.']


def sculpt_turnip_head(row):
    # howl010 is an actual full-body still: pink-banded tall hat, blue vest,
    # violet tie, wide toothy root grin and a real small pipe at one corner.
    coat=next(m for o in meshes()for m in o.data.materials if'turnip_black_wool'in m.name)
    purple=next(m for o in meshes()for m in o.data.materials if'turnip_purple_bow'in m.name)
    for obj in list(meshes()):
        if any(k in obj.name for k in ['sculpted radish head','simple eye','wide curved smile','actual tall hat','actual very tall hat','pink fabric hat','single top shoot','distinct long glove','white cuff','long separate flapping coat tail']):
            discard(obj)
    ivory=hmat('turnip_dry_root_cream',(.79,.77,.63),.84,'skin')
    ink=hmat('turnip_eye_and_mouth_hollow',(.025,.024,.021),.88)
    tooth=hmat('turnip_natural_dry_tooth_ivory',(.81,.80,.67),.74)
    hat=hmat('turnip_dense_black_felt_hat',(.041,.027,.040),.93,'cloth')
    band=hmat('turnip_muted_rose_silk_band',(.43,.14,.24),.69,'cloth')
    glove=hmat('turnip_worn_warm_gloves',(.78,.76,.64),.92,'cloth')
    wood=hmat('turnip_actual_pipe_and_shoot',(.19,.084,.031),.80)
    skull=A.loft('H continuous elongated irregular turnip root skull',[(1.53,.035,.035,-.006),(1.57,.092,.070,-.001),(1.63,.158,.114,.002),(1.72,.191,.143,.005),(1.79,.185,.140,.004),(1.855,.15,.123,-.003),(1.88,.095,.09,-.01),(1.885,.002,.002,-.01)],ivory,'Head',sides=112)
    for sign,side in[(1,'L'),(-1,'R')]:
        surface_disk('H tiny quiet root eye '+side,skull,sign*.075,1.773,.010,.016,ink,.0017,.001)
        curve_surface('H subtle root cheek crease '+side,[(sign*.13,1.728),(sign*.153,1.712),(sign*.14,1.687)],skull,.001,.0012,wood)
    # Wide curved aperture, authored to the skull rather than a separate
    # protruding smile capsule. Ten individual teeth fit inside the dark rim.
    v=[];f=[];uv=[]
    for i in range(41):
        u=i/40;x=(u-.5)*.286;upper=1.705-.029*math.sin(u*math.pi);lower=1.697-.068*math.sin(u*math.pi)
        for j in range(5):
            z=lower+(upper-lower)*j/4;v.append((x,real_surface(skull,x,z)+.002,z));uv.append((u,j/4))
    for i in range(40):
        for j in range(4):a=i*5+j;f.append((a,a+5,a+6,a+1))
    A.mesh('H real wide curved turnip mouth aperture',v,f,ink,'Head',uv)
    for i in range(10):
        u=(i+.5)/10;x=(u-.5)*.270;w=.0118;top=1.703-.029*math.sin(u*math.pi)-.003;bottom=1.697-.068*math.sin(u*math.pi)+.006
        vv=[];ff=[]
        for k in range(9):
            xx=x+(k/8-.5)*w*2
            for j in range(5):
                z=bottom+(top-bottom)*j/4+.001*math.sin(k/8*math.pi);vv.append((xx,real_surface(skull,xx,z)+.0037+.0013*math.sin(k/8*math.pi),z))
        for k in range(8):
            for j in range(4):a=k*5+j;ff.append((a,a+5,a+6,a+1))
        A.mesh('H separate dry ivory tooth '+str(i),vv,ff,tooth,'Head')
    # Actually hollow pipe bowl and narrow bent stem, as visible in howl010.
    A.tube('H narrow pipe stem held at grin corner',[(.129,real_surface(skull,.129,1.690)+.004,1.690),(.202,.214,1.675),(.273,.227,1.70)],[.006,.005,.005],wood,'Head',12,9)
    bowl=shell('H small actual hollow pipe bowl',[(1.681,.008,.008,.227),(1.695,.022,.020,.227),(1.735,.026,.023,.227),(1.740,.025,.022,.227),(1.740,.019,.016,.227),(1.711,.014,.011,.227)],wood)
    for vert in bowl.data.vertices:vert.co.x+=.279
    # Felt brim is curved and has genuine rolled thickness. The tall crown
    # gently flares, while its woven rose band has a separate seam and edge.
    shell('H upturned oval felt hat brim',[(1.868,.142,.125,-.01),(1.870,.24,.194,-.01),(1.881,.309,.235,-.01),(1.887,.313,.237,-.01),(1.893,.308,.232,-.01),(1.884,.239,.186,-.01),(1.882,.141,.124,-.01)],hat)
    shell('H actual flared high felt hat crown',[(1.88,.139,.124,-.01),(1.96,.137,.122,-.01),(2.10,.141,.128,-.01),(2.22,.162,.143,-.01),(2.230,.160,.141,-.01),(2.233,.002,.002,-.01)],hat)
    shell('H sewn rose fabric hat band',[(1.892,.142,.127,-.01),(1.915,.140,.126,-.01),(1.956,.141,.126,-.01)],band)
    A.tube('H hat band turned seam',[(.143*math.cos(a),-.01+.128*math.sin(a),1.950+.001*math.sin(a*3))for a in[k/96*TAU for k in range(97)]],.0015,band,'Head',8,1)
    A.tube('H original single broken turnip shoot',[(.01,0,2.233),(.032,.01,2.29),(.018,.027,2.369)],[.012,.008,.0015],wood,'Head',14,8)
    additions=[]
    for sign,side in[(1,'L'),(-1,'R')]:
        # Jointed long gloves have independent thumb and four two-stage
        # fingers; retain the original T-arm gesture/hopping contract.
        fore='H_Fore_'+side;hand='H_Hand_'+side
        bone_edit(fore,(sign*.47,.01,1.48),(sign*.735,.025,1.50),'Arm_'+side)
        bone_edit(hand,(sign*.735,.025,1.50),(sign*.84,.032,1.511),fore)
        A.tube('H thick glove cuff '+side,[(sign*.70,.025,1.50),(sign*.766,.026,1.507)],[.045,.050],glove,fore,28,8)
        A.orb('H narrow full glove palm '+side,(sign*.803,.032,1.511),(.064,.040,.048),glove,hand,40,24)
        for j in range(4):
            base=Vector((sign*.835,.032+(j-1.5)*.024,1.515+(j-1.5)*.012));joint=base+Vector((sign*.070,.007,0));tip=joint+Vector((sign*(.055-.006*abs(j-1.5)),.015,.005))
            digit='H_GloveFinger_'+side+str(j);distal=digit+'_tip'
            bone_edit(digit,tuple(base),tuple(joint),hand);bone_edit(distal,tuple(joint),tuple(tip),digit)
            finger=A.tube('H real two-joint long glove finger '+side+str(j),[tuple(base),tuple(joint),tuple(tip)],[.012,.012,.005],glove,digit,16,10)
            reweight(finger,lambda p,joint=joint,a=digit,b=distal: {a:1-max(0,min(1,(abs(p.x)-abs(joint.x)+.010)/.030)),b:max(0,min(1,(abs(p.x)-abs(joint.x)+.010)/.030))})
            additions.extend([(digit,(.024,.025,.012),j*.3),(distal,(.06,0,0),j*.3)])
        A.tube('H long opposing glove thumb '+side,[(sign*.795,.041,1.48),(sign*.825,.068,1.445),(sign*.865,.076,1.45)],[.018,.016,.006],glove,hand,20,10)
        tail='H_CoatTail_'+side;bone_edit(tail,(sign*.12,-.08,1.12),(sign*.255,-.13,.68),'Spine');vv=[];ff=[];uv=[]
        for i in range(41):
            u=i/40;z=1.12-.47*u;cx=sign*(.12+.12*u);half=.075+.044*u
            for j in range(17):
                q=j/16-.5;xx=cx+q*half*2;yy=-.095-.06*math.sin(u*math.pi)+.016*math.cos(q*math.pi*2)*math.sin(u*math.pi);zz=z+.026*abs(q)*u
                vv.append((xx,yy,zz));uv.append((j/16,u))
        for i in range(40):
            for j in range(16):a=i*17+j;ff.append((a,a+1,a+18,a+17))
        panel=A.mesh('H long genuinely curved split tailcoat skirt '+side,vv,ff,coat,tail,uv,weight=lambda p,n=tail:{'Spine':1-max(0,min(1,(1.10-p[2])/.18)),n:max(0,min(1,(1.10-p[2])/.18))})
        sol=panel.modifiers.new('H sewn wool coat real hem thickness','SOLIDIFY');sol.thickness=.009;bpy.context.view_layer.objects.active=panel;bpy.ops.object.modifier_apply(modifier=sol.name)
        additions.extend([(fore,(.008,.015,0),0),(hand,(.008,0,.02),.4),(tail,(.055,0,sign*.035),sign*.4)])
    native_additions(row,additions)
    row['specificRevision']='H reauthored asymmetric elongated turnip-root skull, tiny actual eyes and a curved ten-tooth grin inset into the head; added original-still pipe with hollow bowl. Flared high felt crown, physically curved rolled brim, woven rose band/seam and broken shoot replace basic hat primitives. Native hop/arm rig retained with new two-stage glove digits, thumbs, forearms, two weighted thick curved split coat-tails and clip-specific secondary motion.'
    row['referenceImages']=['https://www.ghibli.jp/gallery/howl010.jpg']
    row['remaining']=['Actual H front/back/side/face and native hopping/greet images pending, so tooth/pipe contacts and hand/tail overlap are unapproved.','Precise film silhouette and felt/cloth expression remain under review; this CPU export is not final original fidelity.']


def sculpt_boh(row):
    # chihiro048 clearly shows the broad infant forehead, tiny slitted eyes,
    # rounded limbs and very large triangular red 坊 bib, not marble eyes.
    glyph=next((o for o in meshes()if 'actual_bib_character' in o.name),None)
    for obj in list(meshes()):
        if obj!=glyph:discard(obj)
    skin=hmat('boh_soft_infant_skin',(.76,.565,.355),.75,'skin')
    dark=hmat('boh_fine_warm_face_lines',(.19,.105,.056),.86)
    cavity=hmat('boh_warm_smile_inner',(.27,.065,.045),.86)
    lip=hmat('boh_lower_inner_lip',(.57,.19,.15),.74,'skin')
    cloth=hmat('boh_true_red_cloth_bib',(.66,.065,.039),.88,'cloth')
    A.loft('H actual pear infant belly waist and narrow chest',[(.20,.13,.14,0),(.28,.29,.24,0),(.47,.40,.28,.005),(.67,.41,.27,0),(.85,.32,.23,-.015),(.99,.22,.18,-.015),(1.02,.13,.12,-.01)],skin,sides=112,weight=lambda p:skin_blend(p,.86,1.04))
    A.loft('H high rounded infant forehead full cheeks and tucked chin',[(.785,.065,.075,.015),(.817,.23,.16,.045),(.88,.33,.242,.033),(.98,.393,.288,.017),(1.11,.401,.296,.003),(1.28,.376,.275,-.008),(1.42,.29,.222,-.02),(1.49,.15,.12,-.025),(1.507,.01,.01,-.025)],skin,'Head',sides=128)
    A.orb('H natural low infant nose bridge',(0,.302,1.018),(.039,.029,.036),skin,'Head',40,24)
    additions=[]
    for sign,side in[(1,'L'),(-1,'R')]:
        A.tube('H actual continuous rounded baby arm '+side,[(sign*.285,0,.81),(sign*.43,.005,.65),(sign*.475,.085,.47)],[.125,.134,.092],skin,'Arm_'+side,36,14)
        A.orb('H full soft infant palm '+side,(sign*.477,.13,.421),(.088,.093,.078),skin,'Arm_'+side,40,24)
        A.orb('H low close infant ear '+side,(sign*.390,.018,1.035),(.053,.047,.086),skin,'Head',40,24)
        A.tube('H two segment baby leg '+side,[(sign*.20,0,.34),(sign*.235,.035,.20),(sign*.23,.10,.09)],[.135,.121,.087],skin,'Leg_'+side,36,14)
        lower='Leg_'+side+'_G_lower'
        footbone=lower if A.CTX['prefix']+lower in A.CTX['rig'].data.bones else 'Leg_'+side
        A.orb('H actual infant heel and sole '+side,(sign*.23,.14,.073),(.112,.165,.074),skin,footbone,40,24)
        for j in range(5):A.orb('H rounded separate baby toe '+side+str(j),(sign*.23+(j-2)*.037,.275-.012*abs(j-2),.060),(.022,.037,.030),skin,footbone,24,16)
        for j in range(4):
            base=Vector((sign*.477+(j-1.5)*.033,.165,.391));joint=base+Vector((0,.027,-.036));tip=joint+Vector((0,.009,-.027+.003*abs(j-1.5)))
            name='H_InfantFinger_'+side+str(j);bone_edit(name,tuple(base),tuple(joint),'Arm_'+side);bone_edit(name+'_tip',tuple(joint),tuple(tip),name)
            finger=A.tube('H soft two-stage infant finger '+side+str(j),[tuple(base),tuple(joint),tuple(tip)],[.016,.016,.008],skin,name,20,12)
            reweight(finger,lambda p,n=name,zz=joint.z:{n:1-max(0,min(1,(zz+.008-p.z)/.020)),n+'_tip':max(0,min(1,(zz+.008-p.z)/.020))})
            additions.extend([(name,(.07,0,.018),j*.3),(name+'_tip',(.09,0,0),j*.3)])
        A.tube('H opposing soft baby thumb '+side,[(sign*.42,.13,.43),(sign*.397,.18,.403),(sign*.402,.20,.377)],[.023,.022,.010],skin,'Arm_'+side,24,10)
    body=A.fuse_parts(skin,.0065)
    for sign,side in[(1,'L'),(-1,'R')]:
        curve_surface('H tiny happy halfclosed infant eye '+side,[(sign*(.168+u*.043),1.121+.006*math.sin((u+1)*math.pi/2))for u in[-1,-.75,-.5,-.25,0,.25,.5,.75,1]],body,.002,.0032,dark)
        curve_surface('H sparse natural infant brow '+side,[(sign*.125,1.241),(sign*.17,1.262),(sign*.211,1.251)],body,.0015,.002,dark)
        curve_surface('H soft nasolabial baby cheek fold '+side,[(sign*.27,1.043),(sign*.258,1.005),(sign*.235,.988)],body,.001,.0012,dark)
        A.orb('H tiny infant nostril '+side,(sign*.017,.330,1.006),(.006,.0025,.0038),dark,'Head',20,12)
    # Real narrow warm smile conforms to the skull, with an inner lower lip,
    # rather than big detached spherical mouth/eyes.
    vv=[];ff=[]
    for i in range(41):
        u=i/40;x=(u-.5)*.19;top=.951+.004*math.sin(u*math.pi);bottom=.951-.041*math.sin(u*math.pi)
        for j in range(7):z=bottom+(top-bottom)*j/6;vv.append((x,real_surface(body,x,z)+.002,z))
    for i in range(40):
        for j in range(6):a=i*7+j;ff.append((a,a+7,a+8,a+1))
    A.mesh('H small warm actual infant open smile',vv,ff,cavity,'Head')
    curve_surface('H restrained infant lower lip',[(-.05,.922),(0,.914),(.05,.922)],body,.003,.003,lip)
    # Large cloth bib, cut to the reference's rounded triangular apron form.
    # Mesh glyph is the existing actual 坊 geometry, never a floating label.
    vv=[];ff=[];uv=[]
    for i in range(49):
        u=i/48;z=.23+.65*u;width=.035+.265*math.sin(u*math.pi/2)**.62
        for j in range(41):
            q=j/40-.5;x=q*width*2;y=real_surface(body,x,z)+.013
            vv.append((x,y+.003*math.cos(q*math.pi*6)*math.sin(u*math.pi),z));uv.append((j/40,u))
    for i in range(48):
        for j in range(40):a=i*41+j;ff.append((a,a+1,a+42,a+41))
    bib=A.mesh('H actual wide triangular red infant bib',vv,ff,cloth,'Spine',uv)
    sol=bib.modifiers.new('H real cloth bib hem thickness','SOLIDIFY');sol.thickness=.006;bpy.context.view_layer.objects.active=bib;bpy.ops.object.modifier_apply(modifier=sol.name)
    for sign,side in[(1,'L'),(-1,'R')]:
        A.tube('H bib thick shoulder tie '+side,[(sign*.30,.155,.81),(sign*.25,.224,.88),(sign*.19,.22,.90)],[.017,.020,.016],cloth,'Spine',20,10)
        hem=[]
        for i in range(41):u=i/40;z=.23+.65*u;x=sign*(.035+.265*math.sin(u*math.pi/2)**.62);hem.append((x,real_surface(body,x,z)+.018,z))
        A.tube('H bib sewn edge binding '+side,hem,.003,cloth,'Spine',10,1)
    if glyph:
        for v in glyph.data.vertices:
            # Keep authored character outline but follow the real cloth surface.
            x,z=v.co.x,v.co.z
            v.co.y=real_surface(body,x,z)+.024
        glyph['H_referenceGlyph']='Original actual 坊 mesh preserved, conformed to new cloth.'
    native_additions(row,additions)
    row['specificRevision']='H rebuilt full infant anatomy: dominant smoothly continuous forehead, broad low cheeks/tucked chin, small subtle nose/nostrils, original-reference tiny slitted eyes and restrained brows/smile. Rounded actual palms, opposing thumbs, two-bone separate fingers and soft toes replace fused mitten/ball-eye geometry; original leg/foot and four semantic clips retained. Large rounded triangular red cloth bib with edge binding/shoulder ties follows real belly and preserves the actual 坊 glyph mesh.'
    row['referenceImages']=['https://www.ghibli.jp/gallery/chihiro048.jpg']
    row['remaining']=['Actual front/back/side/face and native greet images pending; infant anatomy, glyph orientation, shoulder/bib contact and native fingers require image review and rework.','This actual CPU revision is not accepted original-film fidelity and is not integrated.']


def attach_selected():
    assert not (OUT/'editable.blend').exists(), 'Choose a new independent H source revision'
    (OUT/'textures').mkdir(parents=True,exist_ok=True)
    parent_path = ROOT/'assets/production/world-v1/cast-detail-g'/('forest-creature-repairs-02' if args.character in ['kamaji','boh'] else 'forest-creatures-a-01')/'layout.json'
    parent=json.loads(parent_path.read_text(encoding='utf-8'))
    assert A.sha(ROOT/parent['source']) == parent['sourceSha256'], 'Read-only G parent hash changed'
    row=next(r for r in parent['characters'] if r['id']==args.character)
    previous={}
    for key in list(row):
        low=key.lower()
        if 'review' in low or 'render' in low or key in ['userApproved','runtimeIntegrated','originalFidelityAccepted']:
            previous[key]=row.pop(key)
    row['previousReferenceEvidence']={'scope':'Read-only parent history, never an H source-image review','source':parent['source'],'sourceSha256':parent['sourceSha256'],'values':previous}
    row.update(latestSourceImagesActuallyViewed=False,sourceReviewedByAgent=False,sourceRenderReview='pending actual latest-source images',sourceVisualReviewNote='H current source has not been rendered or visually approved',visualReviewed=False,userApproved=False,runtimeIntegrated=False,originalFidelityAccepted=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(str(ROOT/parent['source']),link=False) as(src,dst):
        dst.objects=[n for n in src.objects if n.startswith(args.character+'__') or n.startswith(row['characterRoot'])]
    for o in dst.objects:
        if o and o.name not in bpy.context.scene.objects:
            bpy.context.scene.collection.objects.link(o)
    A.CTX.clear();A.CTX.update(id=args.character,root=bpy.data.objects[row['characterRoot']],rig=bpy.data.objects[row['rig']],prefix='C_'+args.character.replace('-','_')+'_',defs=[])
    A.PARTS[:]=meshes();A.M.clear()
    for o in meshes():
        for m in o.data.materials:A.M[m.name]=m
    reset_rig()
    # Absolutely redirect all packed images before any helper can save them.
    for image in bpy.data.images:
        if image.type == 'RENDER_RESULT':continue
        dest=OUT/'textures'/(image.name+'.png')
        if image.packed_file:dest.write_bytes(image.packed_file.data)
        image.filepath_raw=str(dest)
    return parent,row


def source_report(row):
    points=[o.matrix_world@v.co for o in meshes() for v in o.data.vertices]
    lo=[min(p[i]for p in points)for i in range(3)];hi=[max(p[i]for p in points)for i in range(3)]
    row.update(height=hi[2]-lo[2],radius=max(abs(lo[0]),abs(hi[0])),boundsNative={'min':lo,'max':hi},latestSourceImagesActuallyViewed=False,sourceReviewedByAgent=False,visualReviewed=False,userApproved=False,runtimeIntegrated=False,originalFidelityAccepted=False,actualSourceModeled=True)
    rig=A.CTX['rig'];valid={b.name for b in rig.data.bones};fail=[]
    for o in meshes():
        if not o.data.uv_layers:fail.append(o.name+':missing UV')
        for v in o.data.vertices:
            ws=[g.weight for g in v.groups if g.weight>0 and o.vertex_groups[g.group].name in valid]
            if not ws or abs(sum(ws)-1)>.001:fail.append(o.name+':unnormalized weighted vertex '+str(v.index));break
        o.data.validate(verbose=True,clean_customdata=False);o.data.update()
    if fail:raise RuntimeError(str(fail))
    return {'meshes':len(meshes()),'vertices':sum(len(o.data.vertices)for o in meshes()),'triangles':sum(sum(len(p.vertices)-2 for p in o.data.polygons)for o in meshes()),'bones':len(rig.data.bones),'boundsNative':row['boundsNative'],'animations':row['clips'],'normalizedWeights':True,'authoredUVs':True}


def export_runtime(root):
    # Save editable sculpt first. Keep small facial/glove details intact; only
    # the high-density remeshed organic surface receives a controlled 24k-face
    # derivative. Avoid F helper's universal 4k-face collapse on every body.
    derivative=[]
    for o in list(meshes()):
        target=24000;tolerance=.0012
        if args.character=='kamaji':
            if 'sculpted_mature_skin' in o.name:target=11500;tolerance=.0007
            elif 'continuous_' in o.name and 'charcoal_workwear' in o.name:target=6500;tolerance=.0015
            elif 'actually sculpted wrist palm' in o.name:target=430;tolerance=.0008
            elif 'small dorsal finger knuckle' in o.name:target=100;tolerance=.0004
            elif 'coarse swept moustache cluster' in o.name:target=200;tolerance=.0004
            elif 'fine moustache split tip' in o.name:target=30;tolerance=.00025
        if len(o.data.polygons)<=target:continue
        # The runtime can remove redundant smooth samples, not change the
        # visible surface. Measure actual nearest-surface error against 2,048
        # original samples and retain the original if the bound is exceeded.
        old=o.data.copy();count=len(old.polygons)
        step=max(1,len(old.vertices)//2048)
        points=[old.vertices[i].co.copy()for i in range(0,len(old.vertices),step)]
        bpy.context.view_layer.objects.active=o
        d=o.modifiers.new('H bounded runtime surface derivative','DECIMATE');d.ratio=target/count;bpy.ops.object.modifier_apply(modifier=d.name)
        o.data.validate(verbose=True,clean_customdata=False);o.data.update()
        tree=BVHTree.FromPolygons([v.co for v in o.data.vertices],[list(p.vertices)for p in o.data.polygons],all_triangles=False)
        errors=[tree.find_nearest(p)[3]for p in points];maximum=max(errors,default=0)
        accepted=maximum<=tolerance
        if not accepted:
            damaged=o.data;o.data=old;bpy.data.meshes.remove(damaged)
        else:bpy.data.meshes.remove(old)
        derivative.append({'object':o.name,'sourcePolygons':count,'runtimePolygons':len(o.data.polygons),'sampledOriginalSurfacePoints':len(points),'maximumMeasuredSurfaceErrorMeters':maximum,'errorLimitMeters':tolerance,'accepted':accepted})
    buckets={}
    for o in meshes():buckets.setdefault(tuple(m.name for m in o.data.materials),[]).append(o)
    for key,objects in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects:o.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:bpy.ops.object.join()
        bpy.context.object.name=root.name+'__H_'+key[0]
        bpy.context.object.data.validate(verbose=True,clean_customdata=False)
        bpy.context.object.data.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in[root,*root.children_recursive]:o.select_set(True)
    runtime=OUT/'character.glb'
    bpy.ops.export_scene.gltf(filepath=str(runtime),use_selection=True,export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_frame_range=False,export_cameras=False,export_lights=False)
    return runtime,derivative


def build():
    if args.derive_runtime_from:
        return derive_runtime()
    parent,row=attach_selected()
    recipe=globals().get('sculpt_'+args.character.replace('-','_'))
    if not recipe:raise RuntimeError('Character-specific construction is not implemented; no generic fallback')
    recipe(row);reset_rig()
    for image in bpy.data.images:
        if image.type!='RENDER_RESULT':
            dest=OUT/'textures'/(image.name+'.png')
            if image.packed_file:dest.write_bytes(image.packed_file.data)
            image.filepath_raw=str(dest)
    G.share_identical_images()
    stats=source_report(row)
    scene=bpy.context.scene;scene.render.fps=30;scene.frame_set(0)
    source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source))
    runtime,derivative=export_runtime(A.CTX['root'])
    layout={'schemaVersion':1,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(runtime),'characterAssetIds':['parade-cast-h-'+args.batch],'characters':[row],'modelOnly':True,'requiresOriginalServiceDefinition':True,'reviewStatus':'CPU-authored original-reference H source; actual multi-angle review/rework pending','userApproved':False,'originalFidelityAccepted':False,'runtimeIntegrated':False,'readOnlyParent':{'source':parent['source'],'sourceSha256':parent['sourceSha256']},'sourceCredits':['Independent Blender fan model refinement and originally authored PBR texture pixels. Original Studio Ghibli stills/official licensed product views used only as proportion/identity references; no reference image, downloaded mesh, movie footage or projected reference pixels included.']}
    write(OUT/'layout.json',layout);write(OUT/'report.json',{**stats,'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':runtime.stat().st_size,'runtimeSurfaceDerivative':derivative,'visualReviewPending':True,'userApproved':False})
    print('H_HELPER_AUTHORED',args.character,layout['sourceSha256'],layout['runtimeSha256'],runtime.stat().st_size,flush=True)


def derive_runtime():
    assert not(OUT/'editable.blend').exists(),'Choose a new independent derivative folder'
    parent_folder=ROOT/'assets/production/world-v1/cast-detail-h'/args.derive_runtime_from
    parent=json.loads((parent_folder/'layout.json').read_text(encoding='utf-8'))
    assert A.sha(ROOT/parent['source'])==parent['sourceSha256']
    row=parent['characters'][0];assert row['id']==args.character
    OUT.mkdir(parents=True,exist_ok=True)
    source=OUT/'editable.blend';source.write_bytes((ROOT/parent['source']).read_bytes())
    assert A.sha(source)==parent['sourceSha256'],'Runtime derivative must preserve exact source SHA'
    bpy.ops.wm.open_mainfile(filepath=str(source))
    A.CTX.clear();A.CTX.update(id=args.character,root=bpy.data.objects[row['characterRoot']],rig=bpy.data.objects[row['rig']],prefix='C_'+args.character.replace('-','_')+'_',defs=[])
    A.PARTS[:]=meshes();A.M.clear();reset_rig()
    stats=source_report(row);runtime,derivative=export_runtime(A.CTX['root'])
    layout={**parent,'id':'parade-cast-h-'+args.batch,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':A.sha(source),'runtime':runtime.relative_to(ROOT).as_posix(),'runtimeSha256':A.sha(runtime),'characterAssetIds':['parade-cast-h-'+args.batch],'runtimeDerivativeParent':{'layout':(parent_folder/'layout.json').relative_to(ROOT).as_posix(),'sourceSha256':parent['sourceSha256'],'runtimeSha256':parent['runtimeSha256']},'sourcePreservedByteForByte':True,'sourcePackedImagePathsReadOnly':True}
    write(OUT/'layout.json',layout);write(OUT/'report.json',{**stats,'sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':runtime.stat().st_size,'sourcePreservedByteForByte':True,'runtimeSurfaceDerivative':derivative,'visualReviewPending':True,'userApproved':False})
    print('H_HELPER_DERIVATIVE',args.character,layout['sourceSha256'],layout['runtimeSha256'],runtime.stat().st_size,flush=True)


if __name__=='__main__':build()
