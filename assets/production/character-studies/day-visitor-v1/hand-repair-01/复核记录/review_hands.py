"""Read-only Blender inspection of skeletal hand deformation against the actual game broom."""
from pathlib import Path
import argparse,json,math,sys
import numpy as np
import bpy
from mathutils import Quaternion, Vector, Matrix
from mathutils.bvhtree import BVHTree

p=argparse.ArgumentParser()
p.add_argument("input",type=Path); p.add_argument("output",type=Path)
p.add_argument("--stills",action="store_true"); p.add_argument("--movie",action="store_true")
p.add_argument("--scan",action="store_true"); p.add_argument("--draft",action="store_true")
p.add_argument("--gpu",action="store_true",help="Use OptiX for the preview if an NVIDIA device is available.")
p.add_argument("--fingers",action="store_true"); p.add_argument("--highrate",action="store_true")
trail=p.add_mutually_exclusive_group()
trail.add_argument("--motion-hook",type=Path,help="Explicit Python path providing the prop_matrix function.")
trail.add_argument("--legacy-broom",action="store_true",help="Use the historical baseline broom animation.")
args=p.parse_args(sys.argv[sys.argv.index("--")+1:])
out=args.output;out.mkdir(parents=True,exist_ok=True)
project=Path(r"C:/Users/ROG/Desktop/507")
bpy.ops.wm.read_factory_settings(use_empty=True)
if args.input.suffix.lower()=='.glb':
    raw=args.input.read_bytes()
    model=json.loads(raw[20:20+int.from_bytes(raw[12:16],'little')])
    expected=[n for n in model['nodes'] if 'mesh' in n and any(k in n.get('name','').lower() for k in ('arm','hand','body'))]
    missing=[n.get('name') for n in expected if 'skin' not in n or any(not {'JOINTS_0','WEIGHTS_0'}.issubset(prim.get('attributes',{})) for prim in model['meshes'][n['mesh']]['primitives'])]
    if missing:raise ValueError(f"Unbound character geometry in exported GLB: {missing}")
bpy.ops.import_scene.gltf(filepath=str(args.input))
scene=bpy.context.scene; scene.render.fps=24
rig=next(o for o in scene.objects if o.type=='ARMATURE')
char=[o for o in scene.objects if o.type=='MESH' and len(o.vertex_groups)]
for item in scene.objects:
    if item.type=='MESH' and item not in char:item.hide_render=True
ad=rig.animation_data
if ad is None:ad=rig.animation_data_create()
for track in ad.nla_tracks:track.mute=True
actions={a.name:a for a in bpy.data.actions}
bpy.ops.import_scene.gltf(filepath=str(project/"halloween-park/assets/park/broom-v1.glb"))
broom=bpy.data.objects['BROOM_MODEL']
prop_meshes=[o for o in broom.children_recursive if o.type=='MESH']
shaft=bpy.data.objects["broom-wooden-shaft"]
graph=bpy.context.evaluated_depsgraph_get()
def ease(t):
    t=max(0,min(1,t));return t*t*(3-2*t)
def prop_matrix(clip,t):
    u=t if clip=='mount' else 1-t if clip=='land' else 1.
    engage=ease((u-.35)/.45)
    delta=1.76*(1-engage)*Vector((-.205,.161,-.073))
    delta.x-=.25*(1-ease(u/.22))
    return Matrix.Translation(Vector((0,.12,.818))+delta)@Matrix.Rotation(-.22,4,'X')@Matrix.Rotation(math.pi,4,'Z')@Matrix.Scale(max(.0001,ease(u/.13)),4)
if not args.motion_hook and not args.legacy_broom:
    roots=(args.input.resolve().parent,Path(__file__).resolve().parent.parent)
    args.motion_hook=next((d/'broom_path.py' for d in roots if (d/'broom_path.py').is_file()),None)
if args.motion_hook:
    import runpy
    prop_matrix=runpy.run_path(str(args.motion_hook))["prop_matrix"]
print("REVIEW broom trajectory:",str(args.motion_hook) if args.motion_hook else "historical baseline",flush=True)
def pose(clip,f):
    a=actions[clip];ad.action=a
    if a.slots:ad.action_slot=a.slots[0]
    scene.frame_set(int(f),subframe=f-math.floor(f));lo,hi=a.frame_range
    t=(f-lo)/(hi-lo)
    active=clip in {'broom','mount','land'}
    for ob in prop_meshes:ob.hide_render=not active
    if active:broom.matrix_world=prop_matrix(clip,t)
    bpy.context.view_layer.update()
    return t
digit_names=['Thumb','Index','Middle','Ring','Pinky']
def finger_of(name):
    return next((f for f in digit_names if name.lower().startswith(f.lower())),None)
def fingerbone(which,side):
    # Match the root phalanx even when a human-readable segment suffix is used.
    avail=[b for b in rig.pose.bones if b.name.endswith('_'+side) and finger_of(b.name)==which]
    if not avail:raise ValueError((which,side,list(rig.pose.bones.keys())))
    # Exclude optional metacarpal: persistent MCP is the first phalanx.
    pref=[b for b in avail if not any(x in b.name.lower() for x in ('meta','basebone'))]
    avail=pref or avail
    return min(avail,key=lambda b:len(b.parent_recursive))
def world(b):return rig.matrix_world@b.head
hands={s:rig.pose.bones["Hand_"+s] for s in 'LR'}
def hand_frame(side):
    w=world(hands[side]);m=world(fingerbone('Middle',side));i=world(fingerbone('Index',side));k=world(fingerbone('Pinky',side))
    axis=(m-w).normalized();across=(i-k).normalized()
    pal=axis.cross(across).normalized()*(1 if side=='L' else -1)
    return w,m,axis,across,pal

# Build two cropped duplicates of the deforming skin, retaining the same vertices, skin weights,
# normals, UVs, materials, and armature. Only the uninspected body and far arm are hidden.
isolated={'L':[],'R':[]}
hand_classes={}
for ob in char:
    groups={g.index:g.name for g in ob.vertex_groups}
    picked={'L':[],'R':[]}
    classes=[]
    for v in ob.data.vertices:
        w={groups[a.group]:a.weight for a in v.groups}
        side=None;most=max(w,key=w.get,default='')
        if most[-2:] in ('_L','_R'):
            s=most[-1];fn=finger_of(most)
            if fn or most.startswith('Hand_'):side=s
            elif most.startswith(('ForeArm_','UpperArm_')):
                wrist=rig.matrix_world@rig.data.bones["Hand_"+s].head_local
                side=s
        if side:picked[side].append(v.index)
        classes.append((side,finger_of(most) if side else None,most))
    hand_classes[ob.name]=classes
    if args.stills or args.movie:
        for s,indices in picked.items():
            if not indices:continue
            cp=ob.copy();cp.data=ob.data.copy();cp.name='ReviewCrop_'+s+'_'+ob.name
            scene.collection.objects.link(cp)
            keep=cp.vertex_groups.new(name='Preview cropped at forearm')
            keep.add(indices,1,'REPLACE')
            mask=cp.modifiers.new('Framing crop only','MASK')
            mask.vertex_group=keep.name
            cp.hide_render=True
            isolated[s].append(cp)
for s in 'LR':
    for fn in digit_names:
        count=sum(1 for tags in hand_classes.values() for k,g,_ in tags if k==s and g==fn)
        if count<8:raise ValueError(f'Missing measurable finger {s} {fn}: {count} vertices')
def show(side=None):
    for ob in char:ob.hide_render=side is not None
    for s,obs in isolated.items():
        for ob in obs:ob.hide_render=s!=side

def signed_distance(tree,pt):
    hit,n,_,d=tree.find_nearest(pt)
    if hit is None:return 1e6
    # Test inside using the orientation of the nearest true surface. A 2 mm
    # threshold is used separately so a grazing fingertip is not misreported.
    if (pt-hit).dot(n)>=0:return d
    # Require ray parity along nonparallel directions to confirm an apparent interior vertex.
    votes=0
    for direction in (Vector((.997,.034,.065)),Vector((.056,.191,.977)),Vector((-.74,.234,-.594))):
        direction.normalize();at=pt;count=0
        for _ in range(22):
            pos,_,_,_=tree.ray_cast(at,direction,4.0)
            if pos is None:break
            count+=1;at=pos+direction*.000012
        votes+=count%2
    return -d if votes>=2 else d
def make_broom_bvh(ob=None):
    mesh=(ob or shaft).data
    mesh.calc_loop_triangles()
    return BVHTree.FromPolygons([v.co for v in mesh.vertices],[tuple(t.vertices) for t in mesh.loop_triangles],all_triangles=True)
def scan():
    tree=make_broom_bvh();bands=bpy.data.objects['broom-bindings'];bandTree=make_broom_bvh(bands);meta={}
    for ob in char:
        cls=hand_classes[ob.name]
        picks=[(i,s,fn or 'Palm') for i,(s,fn,name) in enumerate(cls) if s and (fn or name.startswith('Hand_'))]
        ob.data.calc_loop_triangles();tri_by={}
        for tri in ob.data.loop_triangles:
            ids=tuple(tri.vertices); labs=[cls[v] for v in ids]
            if any(i[0] is None or i[1] is None for i in labs):continue
            key=labs[0][:2]
            if all(i[:2]==key for i in labs):tri_by.setdefault(key,[]).append(ids)
        torso=[]
        for tri in ob.data.loop_triangles:
            ids=tuple(tri.vertices); gs=[cls[v][2] for v in ids]
            if all(n and (n in {'Hips','Spine','Chest','Neck','Head'} or n.startswith(('Thigh_','Shin_'))) for n in gs):torso.append(ids)
        meta[ob.name]=picks,tri_by,torso
    stats={}
    for clip,a in actions.items():
        stats[clip]=rows=[]
        base=list(range(math.ceil(a.frame_range[0]),math.floor(a.frame_range[1])+1))
        if args.highrate and clip in {'mount','land','broom'}:
            base=sorted(set(base)|{round(i*.4,2) for i in range(math.ceil(a.frame_range[0]/.4),math.floor(a.frame_range[1]/.4)+1)})
        for f in base:
            t=pose(clip,f); near=clip in {'broom','mount','land'}
            distances={}; rings={}; collisions={}; pair_list={}; torsoTrees=[]; bodyCross={}
            for ob in char:
                picks,tri_by,torso=meta[ob.name]
                eo=ob.evaluated_get(graph)
                if torso and args.fingers:
                    torsoTrees.append(BVHTree.FromPolygons([eo.matrix_world@v.co for v in eo.data.vertices],torso,all_triangles=True))
                if not picks:continue
                if near:
                    mx=shaft.matrix_world.inverted_safe()@eo.matrix_world
                    scaled=shaft.matrix_world.to_scale().x
                    bandMat=bands.matrix_world.inverted_safe()@shaft.matrix_world
                    bandScale=bands.matrix_world.to_scale().x
                    verts=eo.data.vertices
                    pts={}
                    for i,s,sub in picks:
                        pt=mx@verts[i].co
                        val=1000*signed_distance(tree,pt)*scaled
                        vv=distances.setdefault(s+'/'+sub,[]);vv.append(val);pts[i]=pt
                        if val<30:rings.setdefault(s+'/'+sub,[]).append(1000*signed_distance(bandTree,bandMat@pt)*bandScale)
                    # Also inspect the interiors of skin triangles for shaft bites between sample vertices.
                    for (s,sub),tris in tri_by.items():
                        vv=distances.setdefault(s+'/'+sub,[])
                        for x,y,z in tris:
                            if x in pts and y in pts and z in pts:
                                vv.append(1000*signed_distance(tree,(pts[x]+pts[y]+pts[z])/3)*scaled)
                if args.fingers:
                    verts=[eo.matrix_world@v.co for v in eo.data.vertices]
                    for (s,fn),tris in tri_by.items():
                        pair_list.setdefault(s,{}).setdefault(fn,[]).append(BVHTree.FromPolygons(verts,tris,all_triangles=True))
            if args.fingers:
                for s,parts in pair_list.items():
                    for digit,trees in parts.items():
                        crossed=sum(len(x.overlap(y)) for x in trees for y in torsoTrees)
                        if crossed:bodyCross[s+'/'+digit]=crossed
                    for ii,(first,ta) in enumerate(parts.items()):
                        for second,tb in list(parts.items())[ii+1:]:
                            overlap=sum(len(x.overlap(y)) for x in ta for y in tb)
                            if overlap:collisions[s+'/'+first+'-'+second]=overlap
            wrist={s:round(math.degrees((world(hands[s])-world(rig.pose.bones['ForeArm_'+s])).angle(world(fingerbone('Middle',s))-world(hands[s]))),1) for s in 'LR'}
            rows.append({'f':f,'wrist_axis_angle_deg':wrist,'digits':{k:[round(float(min(v)),2),sum(x < -2 for x in v),len(v)] for k,v in distances.items()},'crossing_triangles':collisions,'finger_body_cross':bodyCross,'bands_min_mm':{k:round(float(min(v)),2) for k,v in rings.items()}})
    (out/'surface-scan.json').write_text(json.dumps(stats,indent=1),encoding='utf-8')
    for name,rows in stats.items():
        vals=[(v[0],r['f'],k) for r in rows for k,v in r['digits'].items()]
        fp=[(n,r['f'],k) for r in rows for k,n in r['crossing_triangles'].items()]
        print('RESULT', name,'shaft deepest mm',min(vals,default=None),'intersections',max(fp,default=None),flush=True)

def setup():
    scene.render.engine='CYCLES';scene.cycles.samples=3 if args.draft else 14
    if args.gpu:
        pref=bpy.context.preferences.addons['cycles'].preferences
        try:
            pref.compute_device_type='OPTIX'
            pref.refresh_devices()
            if any(dev.type=='OPTIX' for dev in pref.devices):
                for dev in pref.devices:dev.use=dev.type=='OPTIX'
                scene.cycles.device='GPU'
                scene.render.use_persistent_data=True
        except (RuntimeError,TypeError,AttributeError):pass
    scene.cycles.use_denoising=True
    scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB'
    scene.render.film_transparent=False;scene.render.threads_mode='FIXED';scene.render.threads=8
    scene.render.resolution_x=320 if args.draft else 540;scene.render.resolution_y=300 if args.draft else 500;scene.render.resolution_percentage=100
    scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast';scene.view_settings.exposure=-.70
    world=bpy.data.worlds.new('Slate Studio');world.use_nodes=True
    sky=world.node_tree.nodes.get('Background');sky.inputs[0].default_value=(.20,.245,.27,1);sky.inputs[1].default_value=.37
    scene.world=world
    cd=bpy.data.cameras.new('Inspection camera');cd.type='ORTHO';cd.clip_start=.001;cd.clip_end=200
    c=bpy.data.objects.new('Inspection camera',cd);scene.collection.objects.link(c);scene.camera=c
    lights=[]
    for name,energy,size,rgb in [('Main',17,.52,(1,.91,.83)),('Fill',12,.65,(.76,.88,1)),('Rim',14,.45,(1,.95,.89))]:
        data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.shape='DISK';data.size=size;data.color=rgb
        ob=bpy.data.objects.new(name,data);scene.collection.objects.link(ob);lights.append(ob)
    return c,lights
def align(cam,lights,point,dir,up,span):
    z=dir.normalized();up=(up-up.dot(z)*z).normalized()
    x=up.cross(z).normalized();y=z.cross(x).normalized()
    mat=Matrix((x,y,z)).transposed()
    cam.location=point+z*1.3;cam.rotation_euler=mat.to_euler();cam.data.ortho_scale=span
    for lamp,v in zip(lights,[(-.47,.42,.65),(.5,.18,.55),(.21,.48,-.43)]):
        lamp.location=point+mat@Vector(v)
        lamp.rotation_euler=(point-lamp.location).to_track_quat('-Z','Y').to_euler()
def hand_cam(side,view):
    w,m,axis,across,pal=hand_frame(side)
    if view=='palm':direction=pal+.065*across
    elif view=='back':direction=-pal+.13*across
    elif view=='thumb':direction=.83*pal+.48*across+.10*axis
    elif view=='grip_a':direction=Vector((-.78,-.78,.22)) if side=='R' else Vector((.8,-.76,.21))
    elif view=='grip_b':direction=Vector((.61,-.7,-.54)) if side=='R' else Vector((-.61,-.7,-.54))
    else:raise ValueError(view)
    ongrip=view.startswith('grip')
    target=w+(m-w)*(.70 if ongrip else .77)
    align(cam,lights,target,direction,Vector((0,0,1)) if ongrip else axis,.285 if ongrip else .27)
def save(name):
    scene.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True)
def stills():
    shots=[('idle',6,'R','palm','idle_right_palm'),('idle',6,'R','back','idle_right_back'),('idle',6,'R','thumb','idle_right_edge'),
            ('idle',6,'L','palm','idle_left_palm'),('idle',6,'L','back','idle_left_back'),('wave',20,'R','palm','wave_right_palm'),
            ('wave',20,'R','back','wave_right_back'),('cast',15,'R','thumb','cast_release'),('cast',8,'R','palm','cast_windup'),
            ('broom',12,'R','grip_a','grip_right_outer'),('broom',12,'R','grip_b','grip_right_under'),('broom',12,'L','grip_a','grip_left_outer'),('broom',12,'L','grip_b','grip_left_under')]
    for name,f,s,view,dest in shots:
        pose(name,f);show(s);hand_cam(s,view);save(dest)
    pose('broom',12);show(None);target=(world(hands['L'])+world(hands['R']))*.50+Vector((0,-.035,-.045))
    align(cam,lights,target,Vector((-.81,-.58,.20)),Vector((0,0,1)),.54);save('grip_together')
    for clip,frame in [('broom',12),('mount',22),('land',22)]:
        pose(clip,frame);show(None)
        w,m,axis,across,pal=hand_frame('L')
        target=(w+m)*.5
        align(cam,lights,target,Vector((.72,-.90,.20)),Vector((0,0,1)),.36)
        save(clip+'_left_wrist_and_clothes')
def movie():
    scene.cycles.samples=4;scene.render.resolution_x=560;scene.render.resolution_y=430
    frames=out/'frames';frames.mkdir(exist_ok=True)
    seq=[('mount',49),('broom',18),('land',40),('wave',42),('cast',31)]
    seq_frames=[]
    i=0
    for name,n in seq:
        for j in range(n):
            lo,hi=actions[name].frame_range
            f=round(lo+j/(n-1)*(hi-lo)) if name!='broom' else round(lo+j)
            pose(name,f);s='R';show(s if name in {'wave','cast'} else None)
            if name in {'wave','cast'}:hand_cam(s,'back' if name=='wave' else 'thumb')
            else:
                l,r=world(hands['L']),world(hands['R'])
                p=(l+r)*.50+Vector((0,-.035,-.045))
                # Keep both arms and rod in view as the character takes the broom from their side.
                span=.40+min(.37,(l-r).length*.55)
                align(cam,lights,p,Vector((-.74,-.74,.21)),Vector((0,0,1)),span)
            scene.render.filepath=str(frames/f'f{i:04d}.png');bpy.ops.render.render(write_still=True);i+=1
            seq_frames.append((name,j))
    (out/'segments.json').write_text(json.dumps(seq),encoding='utf-8')
if args.scan:scan()
if args.stills or args.movie:
    cam,lights=setup()
    if args.stills:stills()
    if args.movie:movie()
