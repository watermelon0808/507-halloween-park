"""Review studio, editable in the saved working file. All dimensions are metres."""
from pathlib import Path
import math
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent


def face(obj, point):
    obj.rotation_euler = (Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()


def setup():
    s=bpy.context.scene
    s.objects['Harry18_Studio_Floor'].hide_render=True
    s.objects['Harry18_Studio_Floor'].hide_set(True)
    # Continuous floor-to-wall sweep from every azimuth around the model.
    points=[(0,0,-.002)]
    faces=[]
    rings=[(2.3,-.002)]
    for j in range(1,17):
        a=math.pi*.5*j/16
        rings.append((2.3+.85*math.sin(a),.848-.85*math.cos(a)))
    rings.append((3.15,4.5))
    count=96
    for j,(radius,z) in enumerate(rings):
        for i in range(count):
            a=math.tau*i/count
            points.append((radius*math.cos(a),radius*math.sin(a),z))
            now=1+j*count+i
            nxt=1+j*count+(i+1)%count
            faces.append((0,now,nxt) if not j else (now-count,now,nxt,nxt-count))
    m=bpy.data.meshes.new('Continuous grey sweep')
    m.from_pydata(points,[],faces); m.update()
    bg=bpy.data.objects.new('Review • cyclorama',m)
    s.collection.objects.link(bg)
    for f in m.polygons: f.use_smooth=True
    mat=bpy.data.materials.new('Review • neutral slate')
    mat.use_nodes=True
    sh=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    sh.inputs['Base Color'].default_value=(.112,.132,.145,1)
    sh.inputs['Roughness'].default_value=.95
    m.materials.append(mat)
    for name,loc,energy,size,color,look in [
        ('Key',(-1.10,1.40,2.40),116,1.05,(1,.91,.84),(0,.035,1.1)),
        ('Fill',(1.34,1.15,1.65),53,1.25,(.83,.91,1),(0,.0,1.05)),
        ('Rim',(.60,-1.10,2.15),98,.83,(.88,.92,1),(0,0,1.14))]:
        o=s.objects['Harry18_'+name]
        o.data.shape='DISK'; o.data.size=size; o.data.energy=energy; o.data.color=color
        o.location=loc; face(o,look)
    s.camera.data.clip_start=.01
    s.cycles.samples=48
    s.cycles.use_denoising=True
    s.render.image_settings.file_format='PNG'
    s.render.image_settings.color_mode='RGB'
    s.render.resolution_percentage=100
    s.render.film_transparent=False
    s.render.image_settings.color_depth='8'
    s.view_settings.view_transform='AgX'
    s.view_settings.look='AgX - Medium High Contrast'
    s.render.use_stamp=False
    cam=s.camera
    cam.data.type='ORTHO'; cam.data.ortho_scale=1.82
    cam.location=(1.22,3.33,1.05); face(cam,(0,.01,.80))
    s.render.resolution_x,s.render.resolution_y=720,900


# Frame, view direction (from subject), focus, vertical span, output size.
SHOTS={
 'front':('idle',1,(0,1,.13),(0,.012,.80),1.77,700,930),
 'profile':('idle',1,(1,0,.13),(0,.012,.80),1.77,700,930),
 'back':('idle',1,(0,-1,.13),(0,0,.80),1.77,700,930),
 'three-quarter':('idle',1,(-.60,1,.15),(0,.012,.80),1.77,700,930),
 'portrait':('idle',1,(-.21,1,.026),(0,.057,1.432),.405,900,990),
 'face-front':('idle',1,(0,1,.023),(0,.061,1.445),.326,860,860),
 'hair-profile':('idle',1,(1,.28,.035),(0,.035,1.447),.345,760,760),
 'tailoring':('idle',1,(.20,1,.07),(0,.068,1.165),.455,840,800),
 'cast':('cast',28,(.66,.80,.13),(0,.13,.86),1.9,800,900),
 'grip-wand':('cast',28,(.76,.68,.29),(.16,.39,1.26),.445,820,600),
 'ride':('ride',43,(1.0,.38,.15),(0,.00,.87),1.62,1000,750),
 'ride-grips':('ride',43,(.75,.4,.42),(0,.36,.824),.535,850,650),
 'ride-hem':('ride',43,(-.87,-.35,.12),(0,.06,.64),.87,820,670)
}


def render(names, dest, quick=False):
    dest=Path(dest); dest.mkdir(parents=True,exist_ok=True)
    s=bpy.context.scene; rig=s.objects['HARRY_PLAYER_RIG']; cam=s.camera
    prefs=bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type='OPTIX'; prefs.get_devices()
        for dev in prefs.devices: dev.use=(dev.type=='OPTIX')
        s.cycles.device='GPU'
    except Exception:
        s.cycles.device='CPU'
    for name in names:
        clip,frame,direction,focus,span,w,h=SHOTS[name]
        rig.animation_data.action=bpy.data.actions[clip]; s.frame_set(frame)
        for obj in s.objects:
            if obj.name=='BROOM_MODEL' or obj.name.startswith('broom-'):
                obj.hide_render=clip!='ride'
        # An orthographic format has its scale measured along the larger axis.
        cam.data.type='ORTHO'; cam.data.ortho_scale=span*max(w/h,1)
        cam.location=Vector(focus)+Vector(direction).normalized()*2.35
        face(cam,focus)
        s.render.resolution_x=w; s.render.resolution_y=h
        s.render.resolution_percentage=45 if quick else 100
        s.cycles.samples=8 if quick else 48
        s.render.filepath=str(dest/(name+'.png'))
        bpy.ops.render.render(write_still=True)
