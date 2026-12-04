"""Original V5 west coaster, from the selected S10 look and the S13 model coordinates."""
from dataclasses import dataclass
from pathlib import Path
import hashlib,json,math

import bpy
import bmesh
from mathutils import Matrix, Vector
import numpy as np

REPO=Path.cwd()
SOURCE_FOLDER=REPO/"assets/production/main-park-v5/attractions/coaster"
ARTIFACTS=REPO/"output/main-park-v5/new-coaster-workshop/v04"
GLB=REPO/"assets/world-v1/main-park-v5/attractions/coaster-v04.glb"
ANCHOR=(-171,4.064,-183)
UP=Vector((0,0,1))
TAU=math.tau
STEP=.56

@dataclass
class Point:
    position:Vector
    up:Vector
    speed:float
    section:str

def vector(rows):
    return [Vector(row) for row in rows]

def loop(code,start,heading,move,tilt,approach_speed):
    radius, drift, across=move
    origin=Vector(start)
    length=TAU*radius
    count=math.ceil(length/STEP)
    along=Vector((0,heading,0))
    up=Vector((math.sin(math.radians(tilt)),0,math.cos(math.radians(tilt))))
    derivative=(along*(radius+drift/TAU)+Vector((across/TAU,0,0))).normalized()
    rows=[]
    for index in range(count+1):
        fraction=index/count
        angle=TAU*fraction
        pos=origin+along*(radius*math.sin(angle)+drift*fraction)+up*(radius*(1-math.cos(angle)))+Vector((across*fraction,0,0))
        hint=up*math.cos(angle)-along*math.sin(angle)
        speed=approach_speed-8*(math.sin(angle*.5)**2)
        rows.append(Point(pos,hint,speed,code))
    return rows,derivative,up

def smooth_segment(code,points,speeds,first_dir,last_dir,first_up=UP,last_up=UP,bank=0):
    points=vector(points)
    directions=[Vector(first_dir).normalized()]
    directions.extend((points[i+1]-points[i-1]).normalized() for i in range(1,len(points)-1))
    directions.append(Vector(last_dir).normalized())
    rows=[]
    for i,(start,end) in enumerate(zip(points,points[1:])):
        span=(end-start).length
        count=max(2,math.ceil(span/STEP))
        a=directions[i]*span; b=directions[i+1]*span
        for index in range(count):
            u=index/count
            u2,u3=u*u,u*u*u
            p=(2*u3-3*u2+1)*start+(u3-2*u2+u)*a+(-2*u3+3*u2)*end+(u3-u2)*b
            f=(i+u)/(len(points)-1)
            mix=f*f*(3-2*f)
            hint=Vector(first_up).lerp(Vector(last_up),mix)
            if bank:
                hint.rotate(Matrix.Rotation(bank*math.sin(math.pi*f)**2,3,'Y'))
            rows.append(Point(p,hint,speeds[i]+(speeds[i+1]-speeds[i])*u,code))
    return rows

def route():
    first,fwd1,up1=loop("loop-1",(0,120,4.8),1,(17.5,12,8),0,29)
    second,fwd2,up2=loop("loop-2",(-37,126,5.2),-1,(14.5,18,-7),0,26)
    third,fwd3,up3=loop("inclined-loop",(-40,54,6.8),-1,(14,15,6),42,23)
    def p(i):return tuple(i.position)
    stage=smooth_segment("station-and-lift",
        [(0,-12,2.7),(0,12,2.7),(0,25,4),(0,51,22),(0,73,43),(0,82,48),
         (0,91,45),(0,98,35),(0,106,20),(0,113,8),p(first[0])],
        [3,3,5,8,8,9,13,19,26,29,29],(0,1,0),fwd1)
    north=smooth_segment("north-banked-turn",
        [p(first[-1]),(9.5,145,6.5),(6,158,10.5),(-4,165,14),(-19,165,13.5),(-31,155,10),(-37,140,6.1),p(second[0])],
        [29,22,18,16,17,19,24,26], fwd1,fwd2,bank=-math.radians(34))
    bridge=smooth_segment("low-speed-transfer",
        [p(second[-1]),(-44,92,5.8),(-43,76,8),(-40,62,7.2),p(third[0])],
        [26,22,19,22,23],fwd2,fwd3,up2,up3)
    brake=smooth_segment("return-and-brakes",
        [p(third[-1]),(-30,22,9),(-29,3,8),(-32,-15,5),(-34,-30,3.4),(-26,-42,3.2),
         (-14,-46,3),(-4,-41,2.8),(1,-34,2.7),(0,-24,2.7),(0,-12,2.7)],
        [23,19,17,14,12,10,9,8,5,4,3],fwd3,(0,1,0),up3,UP,math.radians(30))
    return stage+first[:-1]+north+second[:-1]+bridge+third[:-1]+brake

def frames(points):
    rows=[]
    for index, point in enumerate(points):
        tangent=(points[(index+1)%len(points)].position-points[index-1].position).normalized()
        right=tangent.cross(point.up).normalized()
        up=right.cross(tangent).normalized()
        if right.length<.99:raise RuntimeError("Degenerate track frame")
        rows.append((point.position,right,tangent,up))
    return rows

class MeshParts:
    def __init__(self):
        self.vertices=[]
        self.polygons=[]

    def add(self,vertices,faces):
        index=len(self.vertices)
        self.vertices.extend(vertices)
        self.polygons.extend(tuple(index+i for i in face) for face in faces)

    def sweep(self,rings,closed=False):
        rings=list(rings)
        sides=len(rings[0])
        coords=[tuple(vertex) for ring in rings for vertex in ring]
        band=len(rings) if closed else len(rings)-1
        faces=[]
        for i in range(band):
            a,b=i*sides,((i+1)%len(rings))*sides
            for j in range(sides):
                k=(j+1)%sides
                faces.append((a+j,a+k,b+k,b+j))
        if not closed:
            faces.append(tuple(reversed(range(sides))))
            faces.append(tuple((len(rings)-1)*sides+i for i in range(sides)))
        self.add(coords,faces)

    def pipe(self,a,b,radius,sides=8):
        a,b=Vector(a),Vector(b)
        direction=(b-a).normalized()
        if direction.length_squared<.5:return
        ref=Vector((0,1,0)) if abs(direction.dot(UP))>.92 else UP
        x=direction.cross(ref).normalized()
        y=direction.cross(x).normalized()
        self.sweep([[p+radius*(x*math.cos(TAU*j/sides)+y*math.sin(TAU*j/sides)) for j in range(sides)] for p in (a,b)])

    def box(self,center,extent):
        x,y,z=extent
        offset=Vector(center)
        verts=[tuple(offset+Vector((sx*x/2,sy*y/2,sz*z/2))) for sz in (-1,1) for sx,sy in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        self.add(verts,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])

    def object(self,name,material,collection,parent=None,smooth=False):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices,[],self.polygons)
        mesh.validate(verbose=False)
        # Each tube, rail and bracket is a closed solid with outward-facing surfaces.
        topology=bmesh.new()
        try:
            topology.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(topology,faces=list(topology.faces))
            topology.to_mesh(mesh)
        finally:
            topology.free()
        mesh.update()
        mesh.materials.append(material)
        for polygon in mesh.polygons:
            polygon.use_smooth=smooth
        obj=bpy.data.objects.new(name,mesh)
        collection.objects.link(obj)
        obj.parent=parent
        return obj

def material(name,hex_value,metal,rough,emission=0):
    s=[int(hex_value[i:i+2],16)/255 for i in (0,2,4)]
    rgba=tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in s)+(1,)
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=rgba
    mat.use_nodes=True
    p=next(node for node in mat.node_tree.nodes if node.type=='BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value=rgba
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    p.inputs['Emission Color'].default_value=rgba
    p.inputs['Emission Strength'].default_value=emission
    if emission:mat['night_emissive_strength']=emission
    return mat

def rails(fr,track,material_rail,material_spine,material_lamp):
    rail=MeshParts(); spine=MeshParts(); tape=MeshParts(); ties=MeshParts()
    lamp_centers=[]
    for side in (-1,1):
        rail.sweep(([pos+right*side*.74+.132*(math.cos(TAU*j/7)*right+math.sin(TAU*j/7)*up)
                         for j in range(7)] for pos,right,tangent,up in fr),closed=True)
    spine.sweep(([pos-up*.58+right*x+up*y for x,y in ((-.21,-.24),(.21,-.24),(.21,.19),(-.21,.19))]
                 for pos,right,tangent,up in fr),closed=True)
    for index,(p,r,f,u) in enumerate(fr[::3]):
        ties.pipe(p-r*.88-u*.15,p+r*.88-u*.15,.075,6)
        ties.pipe(p-r*.7-u*.15,p-u*.58,.064,6)
        ties.pipe(p+r*.7-u*.15,p-u*.58,.064,6)
        if index%2==0:
            c=p+r*.86-u*.11
            # Closely spaced curve samples at the station join otherwise overlap.
            if all((c-center).length_squared>.81 for center in lamp_centers):
                tape.pipe(c-f*.45,c+f*.45,.036,5)
                lamp_centers.append(c)
    rail.object("New twin polished running rails",material_rail,track,smooth=True)
    spine.object("Welded maroon rectangular spine",material_spine,track)
    ties.object("Three-point welded rail saddles",material_spine,track,smooth=True)
    tape.object("Night LED nodes on running rail brackets",material_lamp,track,smooth=True)

def supports(points,fr,collection,steel,cement):
    legs=MeshParts(); piers=MeshParts()
    foundations=[]
    samples=np.array([tuple(row[0]) for row in fr])
    ids=np.arange(len(fr))
    used=0
    special={}
    for section in ("loop-1","loop-2","inclined-loop"):
        arc=[i for i,p in enumerate(points) if p.section==section]
        for fraction in (.21,.39,.60,.79):
            special[arc[int((len(arc)-1)*fraction)]]=section
    for index in sorted(set(range(9,len(fr),17))|set(special)):
        p,r,f,u=fr[index]
        h=p.z
        if h<2.3 or (abs(p.x)<5 and abs(p.y)<16):continue
        lateral=Vector((r.x,r.y,0))
        if lateral.length<.53:continue
        lateral.normalize()
        top=p-u*.78
        is_inversion=index in special
        if (abs(f.z)>.62 or u.z<.65) and not is_inversion:continue
        offset=(4.2 if is_inversion else 2.2)+max(0,h-10)*.022
        diameter=.15+min(h/130,.31)
        spread=3.37 if is_inversion else max(.23,diameter+.03)
        a=top+lateral*spread; b=top-lateral*spread
        la=Vector((top.x,top.y,.16))+lateral*offset
        lb=Vector((top.x,top.y,.16))-lateral*offset
        relative=np.abs(ids-index)
        distant=samples[np.minimum(relative,len(fr)-relative)>7]
        def clears(start,end):
            for frac in np.linspace(.02,.98,23):
                spot=start.lerp(end,float(frac))
                distance=np.linalg.norm(distant-np.array(spot),axis=1)
                if float(distance.min())<1.14:return False
            return True
        if not (clears(la,a) and clears(lb,b)):continue
        legs.pipe(la,a,diameter,9); legs.pipe(lb,b,diameter,9)
        for foot in (la,lb):
            left,right=foot.x-.66,foot.x+.66
            front,back=foot.y-.66,foot.y+.66
            # Two closely spaced frame feet can share one continuous concrete plinth.
            for index,(x0,x1,y0,y1) in reversed(list(enumerate(foundations))):
                if left<x1 and x0<right and front<y1 and y0<back:
                    left,right=min(left,x0),max(right,x1)
                    front,back=min(front,y0),max(back,y1)
                    foundations.pop(index)
            foundations.append((left,right,front,back))
        if is_inversion:
            legs.pipe(a,top,diameter*.82)
            legs.pipe(b,top,diameter*.82)
            for tip,foot in ((a,la),(b,lb)):
                brace=foot.lerp(tip,.64)
                if clears(brace,top):legs.pipe(brace,top,diameter*.55,7)
        else:
            legs.pipe(a,b,diameter*.60,8)
        if h>9 and not is_inversion:
            legs.pipe(la.lerp(a,.22),lb.lerp(b,.64),diameter*.45,6)
            legs.pipe(lb.lerp(b,.22),la.lerp(a,.64),diameter*.45,6)
            legs.pipe(la.lerp(a,.70),lb.lerp(b,.70),diameter*.50,6)
        used+=1
    for x0,x1,y0,y1 in foundations:
        piers.box(((x0+x1)/2,(y0+y1)/2,.16),(x1-x0,y1-y0,.32))
    legs.object("A-frame steel towers with cross-bracing",steel,collection,smooth=True)
    piers.object("Concrete pedestals under steel legs",cement,collection)
    return used

def station(collection,steel,deck_paint,trim):
    pylons=MeshParts(); decks=MeshParts(); trims=MeshParts()
    for side in (-1,1):
        x=side*2.68
        decks.box((x,0,2.53),(3.35,19,.34))
        for y in (-8.5,-3,3,8.5):
            pylons.pipe((side*4.07,y,.04),(side*4.07,y,6.12),.105)
            pylons.pipe((side*4.07,y,6.12),(side*.10,y,6.82),.123)
            pylons.pipe((side*1.40,y,.07),(side*1.40,y,2.47),.116)
            pylons.pipe((side*1.40,y,.14),(side*4.07,y,2.38),.067)
            decks.box((side*4.07,y,.12),(.48,.48,.24))
        for y in (-8.9,-6,-3,0,3,6,8.9):
            pylons.pipe((side*4.25,y,2.69),(side*4.25,y,3.78),.045)
        pylons.pipe((side*4.25,-9,3.74),(side*4.25,9,3.74),.047)
        trims.box((side*1.09,0,2.704),(.14,18.6,.019))
    roof_section=[(-4.34,6.10),(0,6.88),(4.34,6.10),(4.34,6.25),(0,7.03),(-4.34,6.25)]
    trims.sweep([[(x,y,z) for x,z in roof_section] for y in (-10,10)])
    for step in range(15):
        run=.31*step
        elevation=.18*(15-step)
        decks.box((2.7,-9.63-run,elevation/2),(2.55,.32,elevation))
    for x in (1.4,4.02):
        pylons.pipe((x,-9.48,3.7),(x,-14.28,1.09),.041)
        for step in (0,4,8,12,14):
            y=-9.62-.31*step
            h=.18*(15-step)
            pylons.pipe((x,y,h),(x,y,h+1),.04)
    pylons.object("Boarding stair rails and canopy frame",steel,collection,smooth=True)
    decks.object("Solid station decks and approach stairs",deck_paint,collection)
    trims.object("Canopy with warm amber edge guides",trim,collection)

def car_template(collection,steel,red,black,brass,boss):
    under=MeshParts(); body=MeshParts(); seats=MeshParts(); lining=MeshParts()
    hull=[(-1.02,-1.5),(.99,-1.5),(1.04,.87),(.76,1.38),(.24,1.54),(-.24,1.54),(-.76,1.38),(-1.05,.87)]
    body.sweep([[(x*s,y*s,z) for x,y in hull] for s,z in ((.83,.34),(1,.55),(.96,.88))])
    under.box((0,0,.48),(1.80,2.67,.21))
    for axle in (-1,1):
        under.pipe((-.95,axle,.355),(.95,axle,.355),.103)
        for side in (-1,1):
            x=side*.74
            seats.pipe((x-.115,axle,.355),(x+.115,axle,.355),.225,14)
            under.pipe((x-.14,axle,.355),(x+.14,axle,.355),.126,13)
            for z in (.02,.355):
                lining.pipe((x+side*.115,axle-.325,z),(x+side*.115,axle+.325,z),.071,8)
    for seat_rail in (-.55,.47):
        for x in (-.44,.44):
            seats.box((x,seat_rail,.95),(.66,.66,.17))
            seats.box((x,seat_rail-.26,1.30),(.70,.18,.83))
            lining.pipe((x-.27,seat_rail-.21,1.06),(x-.27,seat_rail+.37,1.16),.039)
            lining.pipe((x+.27,seat_rail-.21,1.06),(x+.27,seat_rail+.37,1.16),.039)
            lining.pipe((x-.27,seat_rail+.37,1.16),(x+.27,seat_rail+.37,1.16),.048)
    under.object("Train: service chassis and captured axles",steel,collection,parent=boss)
    body.object("Train: double chamfer painted shell",red,collection,parent=boss)
    seats.object("Train: rubber wheels and padded seats",black,collection,parent=boss)
    lining.object("Train: bronze shoulder restraints and guide brackets",brass,collection,parent=boss)

def end_frame_data(points,rail):
    lengths=[0.]; times=[0.]
    for i,p in enumerate(points):
        following=points[(i+1)%len(points)]
        dx=(following.position-p.position).length
        lengths.append(lengths[-1]+dx)
        times.append(times[-1]+dx/((p.speed+following.speed)*.5))
    rotations=[Matrix((tuple(r),tuple(f),tuple(u))).transposed().to_quaternion() for p,r,f,u in rail]
    for u,v in zip(rotations,rotations[1:]):
        if u.dot(v)<0:v.negate()
    return lengths,times,rotations

def animate(cars,rail,lengths,times,quaternions,scene):
    fps=24
    duration=times[-1]
    scene.render.fps=fps
    scene.frame_start=1
    scene.frame_end=math.ceil(duration*fps)+1
    time_at=np.array(times)
    lengths_array=np.array(lengths)
    for i,car in enumerate(cars):
        car.rotation_mode='QUATERNION'
        previous=None
        for frame in range(scene.frame_start,scene.frame_end+1):
            t=(frame-1)/(scene.frame_end-1)*duration
            distance=(float(np.interp(t,time_at,lengths_array))-i*3.72)%lengths[-1]
            index=int(np.searchsorted(lengths_array,distance,side='right')-1)
            ratio=(distance-lengths[index])/(lengths[index+1]-lengths[index])
            nxt=(index+1)%len(rail)
            car.location=rail[index][0].lerp(rail[nxt][0],ratio)
            quat=quaternions[index].slerp(quaternions[nxt],ratio)
            if previous and previous.dot(quat)<0:quat.negate()
            previous=quat.copy()
            car.rotation_quaternion=quat
            car.keyframe_insert(data_path="location",frame=frame)
            car.keyframe_insert(data_path="rotation_quaternion",frame=frame)
        action=car.animation_data.action
        action.name=f"Coaster tour / car {i+1}"
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        for key in fc.keyframe_points:
                            key.interpolation='LINEAR'
    scene.frame_set(1)

def distance_checks(points,fr):
    heights=[p.position.z for p in points]
    spans=[]
    for code,bank in (("loop-1",0),("loop-2",0),("inclined-loop",42)):
        picked=[i for i,p in enumerate(points) if p.section==code]
        track_up=[fr[i][3].z for i in picked]
        height=[heights[i] for i in picked]
        spans.append({"segment":code,"trackPlaneInclinationDeg":bank,"radiusM":({"loop-1":17.5,"loop-2":14.5,"inclined-loop":14})[code],
                      "invertedCentrelineSampleCount":sum(up<-.5 for up in track_up),
                      "minLocalY":min(height),"maxLocalY":max(height),"mostDownwardUpZ":min(track_up)})
    spots=np.asarray([tuple(row[0]) for row in fr])
    lowest=100
    min_pair=None
    for i,here in enumerate(spots):
        if len(spots)-i<82:break
        farther=spots[i+40:(len(spots)-40 if i<40 else len(spots))]
        if not len(farther):continue
        separation=np.linalg.norm(farther-here,axis=1)
        j=int(np.argmin(separation))
        if separation[j]<lowest:
            lowest=float(separation[j])
            min_pair=(i,i+40+j)
    if lowest<3.5:
        raise ValueError(f"Self intersection risk: {lowest:.3f} m between {min_pair}, {spots[min_pair[0]]} and {spots[min_pair[1]]}")
    if min(row["invertedCentrelineSampleCount"] for row in spans)<15:
        raise ValueError("One design loop fails to invert")
    return spans,lowest

def show(scene,points):
    scene.render.engine="BLENDER_WORKBENCH"
    scene.render.resolution_x,scene.render.resolution_y=1600,900
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.view_settings.view_transform='Standard'
    scene.world=bpy.data.worlds.new("Workshop dusk slate")
    scene.world.color=(.15,.205,.27)
    shade=scene.display.shading
    shade.light='STUDIO'
    shade.color_type='MATERIAL'
    shade.background_type='WORLD'
    shade.show_cavity=True
    cam=bpy.data.objects.new("S10 approval geometry inspection",bpy.data.cameras.new("S10 track camera"))
    scene.collection.objects.link(cam); scene.camera=cam
    cam.data.type='ORTHO'
    cam.data.clip_end=1000
    for file,eye,target,scale in [
        ('new-coaster-s10-structure.png',(220,-105,117),(-18,62,18),231),
        ('new-coaster-route-overhead.png',(-24,60,270),(-24,62,0),266),
        ('new-coaster-loop-and-lift.png',(145,59,86),(-9,111,22),111),
        ('new-coaster-boarding-detail.png',(31,-30,23),(0,-3,3),42),
    ]:
        cam.location=eye
        cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.ortho_scale=scale
        scene.render.filepath=str(ARTIFACTS/file)
        bpy.ops.render.render(write_still=True)

def hash_file(file):
    with file.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()

def main():
    if not bpy.app.background:raise RuntimeError("Run only in independent background Blender.")
    if GLB.exists():raise FileExistsError(GLB)
    ARTIFACTS.mkdir(parents=True,exist_ok=True); SOURCE_FOLDER.mkdir(parents=True,exist_ok=True)
    points=route()
    fr=frames(points)
    spans,clearance=distance_checks(points,fr)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.name="V5 original western coaster"
    track=bpy.data.collections.new("Independent model, S10 west coaster")
    scene.collection.children.link(track)
    deck=material("Smoked oak and textured charcoal composite","333745",.14,.75)
    steel=material("Midnight galvanised steel","3C526B",.62,.40)
    polished=material("Machined silver steel running rail","96A7BF",.90,.29)
    spine=material("Eclipse oxide red structural paint","5D2331",.48,.42)
    cement=material("Fine-aggregate anchor block","69646B",.05,.90)
    amber=material("S10 amber lighting strip","D47E27",.12,.42,2.75)
    fire=material("Oxblood painted train enamel","90342D",.36,.37)
    black=material("Weathered graphite and dense seat leather","27242A",.13,.67)
    brass=material("Restraining hardware alloy","BE975A",.78,.32)
    rails(fr,track,polished,spine,amber)
    footings=supports(points,fr,track,steel,cement)
    station(track,steel,deck,brass)
    lead=bpy.data.objects.new("WestCoasterCar01",None); track.objects.link(lead)
    car_template(track,steel,fire,black,brass,lead)
    rear=bpy.data.objects.new("WestCoasterCar02",None); track.objects.link(rear)
    for child in lead.children:
        new=child.copy()
        new.data=child.data
        track.objects.link(new); new.parent=rear
    lengths,times,quaternions=end_frame_data(points,fr)
    animate([lead,rear],fr,lengths,times,quaternions,scene)
    for obj in track.objects:
        obj.select_set(True)
    if bpy.ops.export_scene.gltf(filepath=str(GLB),export_format="GLB",use_selection=True,export_extras=True,
         export_animation_mode='SCENE',export_animations=True,export_cameras=False,export_lights=False,
         export_meshopt_compression_enable=True)!={"FINISHED"}:
        raise RuntimeError("GLB export failed")
    show(scene,points)
    editable=SOURCE_FOLDER/"coaster-editable-v04.blend"
    scene['asset_lineage']='New curve recipe, original steel/track/train CAD. S10 visual reference only.'
    scene['s13_location_gameXYZ']=ANCHOR
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(editable),compress=True)
    source=REPO/"output/main-park-v5/concepts/s10-night.png"
    report={"status":"new-independent-visual-and-playback","s13AnchorGameXYZ":ANCHOR,
       "referenceFile":str(source.relative_to(REPO)),"referenceSha256":hash_file(source),
       "curve":"closed Hermite transfers to analytic offset loop segments", "loopGeometry":spans,
       "revision":"Outward face winding, seated platform guides, clean steel brace joints, and non-overlapping lamps and concrete foundations. Curve, stand placements and playback match V02.",
       "routeLengthM":lengths[-1],"lapSeconds":times[-1],"railGaugeM":1.48,"railDiameterM":.264,
       "minimumNonAdjacentCentrelineSeparationM":clearance,"supportFrames":footings,
       "pivotSamples":len(points),
       "localCurveBounds":{label:fun(np.asarray([tuple(p.position) for p in points]),axis=0).tolist()
           for label,fun in (('min',np.min),('max',np.max))},
       "glb":{"file":str(GLB.relative_to(REPO)),"bytes":GLB.stat().st_size,"sha256":hash_file(GLB)},
       "blend":{"file":str(editable.relative_to(REPO)),"bytes":editable.stat().st_size,"sha256":hash_file(editable)},
       "limitations":"Art and independent visual playback. Boarding/seat collision and ride server rules require game-side acceptance."}
    (ARTIFACTS/"coaster-audit.json").write_text(json.dumps(report,indent=2)+"\n")
    print("NEW_COASTER",json.dumps({k:report[k] for k in ("routeLengthM","lapSeconds","supportFrames","minimumNonAdjacentCentrelineSeparationM","glb")}),flush=True)

main()
