"""Mechanical artist candidate using actual face corners and UVs of the Tripo asset."""
import argparse
from pathlib import Path
import sys
import hashlib
import json
import math
import struct

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/"output/main-park-v5/production-art/ferris"
RAW=ART/"tripo-raw/model.glb"
OUT=ART/"workshop"
HASH="c96efafa3bcdbe95d721a42942bc158f072eba9a9521e4a7e81360ba95d43f74"
AXLE_Z=55.34375
HINGE_R=42.96875
HINGE_Y=-3.5750084
METAL_R=43.518752823
DRIVE_X=.00815
CY=.01589
CZ=.08668
DECK=8.58


def buffer(array,name,dtype,size):
    result=np.empty(len(array)*size,dtype=dtype)
    array.foreach_get(name,result)
    return result.reshape(len(array),size) if size>1 else result


def new_empty(name,col,point=(0,0,0),parent=None):
    obj=bpy.data.objects.new(name,None)
    col.objects.link(obj)
    obj.parent=parent
    obj.location=point
    obj.empty_display_size=.3
    return obj


class Donor:
    def __init__(self,obj):
        me=obj.data
        self.p=buffer(me.vertices,"co",np.float32,3)
        assert all(poly.loop_total==3 for poly in me.polygons)
        self.f=buffer(me.loops,"vertex_index",np.int32,1).reshape(-1,3)
        self.uv=buffer(me.uv_layers.active.uv,"vector",np.float32,2).reshape(-1,3,2)
        self.mat=me.materials[0]
        self.c=self.p[self.f].mean(1)
        uniq,ids=np.unique(self.p,axis=0,return_inverse=True)
        ids=ids.reshape(-1)
        parents=list(range(len(uniq)))
        def root(i):
            while parents[i]!=i:
                parents[i]=parents[parents[i]]
                i=parents[i]
            return i
        for a,b in ids[buffer(me.edges,"vertices",np.int32,2)].tolist():
            a,b=root(a),root(b)
            if a!=b:
                parents[b]=a
        labels=np.array([root(i) for i in range(len(uniq))])[ids[self.f[:,0]]]
        keys,counts=np.unique(labels,return_counts=True)
        assert sorted(counts.tolist())==[3886,169708]
        self.cabin=labels==keys[np.argmin(counts)]

    def part(self,mask):
        indices=np.flatnonzero(mask)
        return self.p[self.f[indices]].astype(float),self.uv[indices]


def mesh(name,tri,uv,mat,parent,col,reverse=False):
    if reverse:
        tri=tri[:,[0,2,1],:]
        uv=uv[:,[0,2,1],:]
    flat=tri.reshape(-1,3)
    points,lookup=np.unique(np.round(flat,5),axis=0,return_inverse=True)
    faces=lookup.reshape(-1,3)
    valid=(faces[:,0]!=faces[:,1])&(faces[:,0]!=faces[:,2])&(faces[:,1]!=faces[:,2])
    valid &= np.linalg.norm(np.cross(points[faces[:,1]]-points[faces[:,0]],points[faces[:,2]]-points[faces[:,0]]),axis=1)>1e-9
    # UV seams are stored per loop. Weld sub-millimetre repeat boundaries and
    # discard only triangles that collapsed during the source operation.
    faces=faces[valid]
    uv=uv[valid]
    me=bpy.data.meshes.new(name)
    me.from_pydata(points.tolist(),[],faces.tolist(),shade_flat=False)
    me.materials.append(mat)
    me.uv_layers.new(name="UVMap").uv.foreach_set("vector",uv.astype(np.float32).reshape(-1))
    me.set_sharp_from_angle(angle=math.radians(52))
    obj=bpy.data.objects.new(name,me)
    col.objects.link(obj)
    obj.parent=parent
    obj["source_task_id"]="25d10f55-5320-4685-836f-467a98b1cbe7"
    return obj


def export(path,objects=None,animation=False,single_lap=False):
    if objects:
        bpy.ops.object.select_all(action="DESELECT")
        for ob in objects:
            ob.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
    mode="SCENE" if single_lap else "ACTIONS"
    bpy.ops.export_scene.gltf(filepath=str(path),use_selection=bool(objects),
        export_animations=animation,export_animation_mode=mode,export_frame_range=True,
        export_anim_scene_split_object=False,export_nla_strips_merged_animation_name="Observation lap",
        export_materials="EXPORT",export_yup=True)


def source_cabin(donor,col):
    tri,uv=donor.part(donor.cabin)
    return mesh("Isolated original gondola",tri,uv,donor.mat,None,col)


def clip_halfplane(tri,uv,ycoef,zcoef):
    """Clip the triangle soup with interpolation of original texture corners."""
    value=(tri[:,:,1]-CY)*ycoef+(tri[:,:,2]-CZ)*zcoef
    return clip_polygons(tri,uv,value)


def clip_polygons(tri,uv,value):
    inside=value>=-1e-12
    keep=inside.all(1)
    results=[tri[keep]]
    textures=[uv[keep]]
    for i in np.flatnonzero(inside.any(1)&~keep):
        polygon=[]
        for a,b in ((2,0),(0,1),(1,2)):
            if inside[i,a]!=inside[i,b]:
                t=value[i,a]/(value[i,a]-value[i,b])
                polygon.append((tri[i,a]+t*(tri[i,b]-tri[i,a]),uv[i,a]+t*(uv[i,b]-uv[i,a])))
            if inside[i,b]:
                polygon.append((tri[i,b],uv[i,b]))
        for j in range(1,len(polygon)-1):
            corner=[polygon[k] for k in (0,j,j+1)]
            results.append(np.array([[v[0] for v in corner]]))
            textures.append(np.array([[v[1] for v in corner]]))
    return np.concatenate(results),np.concatenate(textures)


def rotor_shape(donor):
    # Use the sector around the one genuinely disconnected cabin. Its true
    # support and spoke are visible without cutting through another cabin.
    x,y,z=donor.c.T
    radius=np.hypot(y-CY,z-CZ)
    center=math.radians(-96)
    end=math.radians(-81)
    angles=np.arctan2(y-CY,z-CZ)
    band=(angles>center-.18)&(angles<end+.18)&(radius>.018)&(abs(x-DRIVE_X)<.058)&~donor.cabin
    tri,uv=donor.part(band)
    tri,uv=clip_halfplane(tri,uv,math.cos(center),-math.sin(center))
    tri,uv=clip_halfplane(tri,uv,-math.cos(end),math.sin(end))
    delta=tri[:,:,1:]-[CY,CZ]
    rr=np.linalg.norm(delta,axis=2)
    theta=(np.arctan2(delta[:,:,0],delta[:,:,1])-center)*(math.pi/8)/(end-center)
    assert theta.min()>-.001 and theta.max()<math.pi/8+.001
    outer=rr.max()
    parts=[]
    tex=[]
    # Mirrored halves use the exact same cut ring sections, so every join
    # meets its neighbour without adding a synthetic tube or hiding a gap.
    for i in range(8):
        for sign in (-1,1):
            phi=i*(math.pi/4)+sign*theta
            r=rr*(METAL_R/outer)
            a=np.stack((np.sin(phi)*r, HINGE_Y-(tri[:,:,0]-DRIVE_X)*63.,np.cos(phi)*r),axis=2)
            if sign<0:
                a=a[:,[0,2,1]]
                t=uv[:,[0,2,1]]
            else:
                t=uv
            parts.append(a)
            tex.append(t)
    return np.concatenate(parts),np.concatenate(tex),outer


def continuous_steel(tri,uv,outboard=False):
    """Remove the eight source ear chips that sit outside the continuous hoop."""
    points,inverse=np.unique(np.round(tri.reshape(-1,3),5),axis=0,return_inverse=True)
    faces=inverse.reshape(-1,3)
    parents=list(range(len(points)))
    def root(i):
        while parents[i]!=i:
            parents[i]=parents[parents[i]]
            i=parents[i]
        return i
    for a,b,c in faces.tolist():
        a,b,c=root(a),root(b),root(c)
        parents[b]=a
        parents[c]=a
    labels=np.array([root(i) for i in faces[:,0]])
    groups,counts=np.unique(labels,return_counts=True)
    keep=labels==groups[np.argmax(counts)]
    clean=tri[keep].copy()
    radius=np.hypot(clean[:,:,0],clean[:,:,2])
    ratio=METAL_R/float(radius.max())
    clean[:,:,0]*=ratio
    clean[:,:,2]*=ratio
    # The old feet and hub retain their installation depth. Only the outer
    # hoops narrow toward the two ends of the original gondola through-pin.
    axial_scale=np.interp(radius*ratio,[0,5,9,35,38,41.5,42.65],
                          [.89,.89,1.0,1.0,1.24,1.24,.615])
    offset=clean[:,:,1]-HINGE_Y
    adjusted=offset*axial_scale
    if outboard:
        # The verified hinge stands 3.575 m in front of the hub. Carry its
        # outer bearing on the inboard end of the donor's original cross pin.
        # Running a hoop in front of the capsule would block the lake at
        # the top even if all the glass panels themselves were clear.
        reach=offset+2.50
        cantilever=1.49+np.maximum(reach,0)*.83+.15*np.tanh(np.minimum(reach,0))
        mix=np.interp(radius*ratio,[0,7,26,37.5],[0,0,.60,1])
        adjusted+=mix*(cantilever-adjusted)
    clean[:,:,1]=HINGE_Y+adjusted
    return clean,uv[keep],int((~keep).sum())


def fit_passenger_opening(cabinet):
    """Fit the donor's moulded bench, open front window and roof under its pin."""
    z=cabinet[:,:,2].copy()
    # The original below-roof sight opening was at -1.2..-2.65 m. Our
    # existing seated eye is -.95 m below the bearing. Shorten the upper
    # hanger and position the *source* bench and framing around the rider.
    cabinet[:,:,2]=np.interp(z,[-3.795,-2.73,-2.43,-1.80,-1.16,-.72,-.39,-.18,0],
                              [-3.795,-2.58,-1.72,-1.00,-.52,-.32,-.18,0,.16])
    x=cabinet[:,:,0].copy()
    fit=np.interp(x,[-1.72,-.38,.40,1.17],[-1.55,-.58,0,1.40])
    t=np.interp(z,[-1.18,-.65],[1.,0.])
    cabinet[:,:,0]=x+t*(fit-x)
    # Pull the moulded front mullion out of the centre of the sightline.
    # Side pillars, corner posts, roof fixing and side bench stay continuous.
    x=cabinet[:,:,0].copy()
    frame=np.interp(x,[-1.55,-.85,-.22,.65,1.40],[-1.55,-.99,-.68,.75,1.40])
    weight=np.interp(cabinet[:,:,1],[-.84,-.43],[1,0])
    weight*=np.interp(cabinet[:,:,2],[-2.55,-2.,-.55,-.25],[0,1,1,0])
    cabinet[:,:,0]=x+weight*(frame-x)


def shape_station_at_dock(fixed,tz):
    """Register the measured source walking surface and east return handrail."""
    old=fixed[:,:,2].copy()
    high=tz>CZ
    fixed[:,:,2]=np.interp(tz,[-.5,-.4205396632,CZ],[0,DECK,AXLE_Z])
    fixed[:,:,2][high]=old[high]
    x,y=fixed[:,:,0],fixed[:,:,1]
    def smooth(v):
        v=np.clip(v,0,1)
        return v*v*(3-2*v)
    near=smooth((x-11.25)/.8)*smooth((15.9-x)/.7)*smooth((y+8.2)/1.35)*smooth((1-y)/1.65)
    factor=near*(old>7.41054)
    reduced=DECK+(old-7.41054)*(1.1/(11.73-7.41054))
    fixed[:,:,2]+=factor*(reduced-fixed[:,:,2])


def material_dulling(mat):
    copy=mat.copy()
    copy.name="Natural painted observation gondola"
    shader=next(n for n in copy.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
    # Keep the source base-colour and normal sheets. Outside coatings and
    # painted panes use a weather-sealed dielectric rather than bare metal.
    for key,value in (("Metallic",.23),("Roughness",.37)):
        inp=shader.inputs[key]
        for link in list(inp.links):
            copy.node_tree.links.remove(link)
        inp.default_value=value
    return copy


def blue_enamel(paint):
    """Build the second cabin finish from the donor colour, keeping scratches and metal."""
    alt=paint.copy()
    alt.name="Maritime blue observation gondola"
    shader=next(n for n in alt.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
    src=shader.inputs["Base Color"].links[0].from_node
    atlas=src.image.copy()
    atlas.name="Maritime enamel • source patina"
    atlas.scale(1024,1024)
    pixels=np.empty(4*1024**2,dtype=np.float32)
    atlas.pixels.foreach_get(pixels)
    rgba=pixels.reshape(-1,4)
    r,g,b=rgba[:,:3].copy().T
    # Only the warm yellow paint is recoloured. The white alloy, dark
    # joints, cool window panels and differently coloured marks survive.
    weight=np.clip((r-b-.028)/.12,0,1)*np.clip((g-b-.008)/.055,0,1)
    value=.2126*r+.7152*g+.0722*b
    dest=np.stack((value*.22,value*.98,value*1.65),axis=1)
    rgba[:,:3]+=weight[:,None]*(dest-rgba[:,:3])
    atlas.pixels.foreach_set(rgba.ravel())
    atlas.pack()
    src.image=atlas
    return alt


def fan_braces(wheel_tri,wheel_uv,cabinet,cabinuv):
    """Form slender spoke lacing from the original metal pin and snap ends into source steel."""
    centered=cabinet.mean(axis=1)
    chosen=(centered[:,2]>-.19)&(abs(centered[:,0])<.28)&(abs(centered[:,1])<.7)
    pin,uv=cabinet[chosen],cabinuv[chosen]
    pin,uv=clip_polygons(pin,uv,pin[:,:,1]+.40)
    pin,uv=clip_polygons(pin,uv,.40-pin[:,:,1])
    if len(pin)<10:
        raise ValueError("source transverse pin was not found")
    profile=pin.copy()
    for axis in (0,2):
        values=profile[:,:,axis]
        values-=(values.min()+values.max())*.5
    t=(profile[:,:,1]+.4)/.8
    wheel_bvh=BVHTree.FromPolygons(wheel_tri.reshape(-1,3).tolist(),
                                  np.arange(wheel_tri.shape[0]*3).reshape(-1,3).tolist(),
                                  all_triangles=True)
    def attachment(rad,angle,depth):
        p=Vector((rad*math.sin(angle),HINGE_Y+depth,rad*math.cos(angle)))
        return wheel_bvh.find_nearest(p)[0]
    parts=[wheel_tri]
    tex=[wheel_uv]
    for i in range(8):
        angle=i*math.tau/8
        for side in (-1,1):
            a=attachment(11.75,angle,side*1.7)
            b=attachment(42.8,angle+side*math.radians(15),side*1.55)
            along=(b-a).normalized()
            across=Vector((0,1,0))
            across=(across-along*across.dot(along)).normalized()
            lateral=along.cross(across).normalized()
            a-=along*.17
            b+=along*.17
            # Interpolate the existing textured shaft. Both ends terminate
            # inside the source joint so they cannot be seen as flat cuts.
            rod=np.asarray(a)+(np.asarray(b)-np.asarray(a))*t[:,:,None]
            rod+=profile[:,:,0,None]*np.asarray(lateral)*.82
            rod+=profile[:,:,2,None]*np.asarray(across)*.82
            parts.append(rod)
            tex.append(uv)
    return np.concatenate(parts),np.concatenate(tex)


def create_assembly(donor,raw,col,out,fit_rider=False,detail=False,outboard=False):
    root=new_empty("ride-ferris",col)
    rotor=new_empty("rotor",col,(0,0,AXLE_Z),root)
    tri,uv,raw_rad=rotor_shape(donor)
    discarded=0
    if fit_rider:
        tri,uv,discarded=continuous_steel(tri,uv,outboard)
    ring_tri,ring_uv=tri,uv
    x,y,z=donor.c.T
    delta_z=np.maximum(CZ-z,0)
    # Source A-frame legs splay in both axes with decreasing height. Select
    # by depth as well as height to avoid leaving cabins stuck to the feet.
    support=(abs(x-DRIVE_X)>.031+.145*delta_z)&(abs(y-CY)<.034+.60*delta_z)&(z<CZ+.036)
    yzc=np.hypot(y-CY,z-CZ)
    bearing=(yzc<.032)&((abs(x-DRIVE_X)>.036)|(z<CZ))
    station=(z<-.374)&~((abs(x-DRIVE_X)<.055)&(abs(y-CY)<.056)&(z>-.405))
    tri,uv=donor.part((support|bearing|station)&~donor.cabin)
    tx,ty,tz=tri.transpose(2,0,1)
    fixed_z=np.interp(tz,[-.5,-.408,CZ],[0,DECK,AXLE_Z])
    above=tz>CZ
    fixed_z[above]=AXLE_Z+(tz[above]-CZ)*(AXLE_Z/(CZ+.5))
    fixed=np.stack(((ty-CY)*80.,HINGE_Y-(tx-DRIVE_X)*63.,fixed_z),axis=2)
    if fit_rider:
        shape_station_at_dock(fixed,tz)
    foundation=mesh("Tripo fixed A frame bearing and station",fixed,uv,donor.mat,root,col)
    cabintri,cabinuv=donor.part(donor.cabin)
    v=cabintri.reshape(-1,3)
    upper=v[v[:,2]>np.percentile(v[:,2],99)]
    center=(upper.max(0)+upper.min(0))*.5
    center[2]=v[:,2].max()
    lowest=float(v[:,2].min())
    cabin_scale=(AXLE_Z-HINGE_R-DECK)/(center[2]-lowest)
    tx,ty,tz=(cabintri-center).transpose(2,0,1)
    cabinet=np.stack((ty*cabin_scale,-tx*cabin_scale,tz*cabin_scale),axis=2)
    if fit_rider:
        fit_passenger_opening(cabinet)
    if detail:
        ring_tri,ring_uv=fan_braces(ring_tri,ring_uv,cabinet,cabinuv)
    wheel=mesh("Tripo metal ring and eight lattice spans",ring_tri,ring_uv,donor.mat,rotor,col)
    finish=material_dulling(donor.mat)
    blue=blue_enamel(finish) if detail else None
    if outboard:
        sys.path.insert(0,str(Path(__file__).parent))
        from ferris_gondola_door import fit_gondola_door
        import ferris_boarding_platform as boarding
        if hasattr(boarding,"fit_station_guardrails"):
            boarding.fit_station_guardrails(foundation)
        board,motion=boarding.fit_boarding_ramp(foundation,root,col)
        board.name="boarding-blade-ferris"
    for i in range(8):
        phi=i*math.pi/4
        hinge=new_empty(f"cabin_pivot-ferris-{i:02}",col,
                        (HINGE_R*math.sin(phi),HINGE_Y,-HINGE_R*math.cos(phi)),rotor)
        if i==0:
            cab=mesh("Tripo original eight-sided window gondola",cabinet,cabinuv,finish,hinge,col)
            if outboard:
                gate=fit_gondola_door(cab,hinge,col)
                gate["door"].name="door-ferris-00"
                gate["sill"].name="sill-ferris-00"
        else:
            inst=bpy.data.objects.new(f"Tripo window gondola {i:02}",cab.data)
            col.objects.link(inst)
            inst.parent=hinge
            if blue and i%2:
                inst.material_slots[0].link="OBJECT"
                inst.material_slots[0].material=blue
            if outboard:
                for typ in ("sill","door"):
                    ob=gate[typ].copy()
                    ob.name=f"{typ}-ferris-{i:02}"
                    col.objects.link(ob)
                    ob.parent=hinge
                    if typ=="door" and i%2:
                        ob.material_slots[0].link="OBJECT"
                        ob.material_slots[0].material=blue
        new_empty(f"seat-ferris-{i:02}",col,(0,.6050034,-1.6225004),hinge)
        animate_turn(hinge,-1)
    animate_turn(rotor,1)
    bpy.data.objects.remove(raw,do_unlink=True)
    s=bpy.context.scene
    s.unit_settings.system="METRIC"
    s.frame_start,s.frame_end,s.render.fps=0,1008,24
    if outboard:
        add_station_take(s,gate["door"],board,motion)
    s.frame_set(0)
    bpy.context.preferences.filepaths.save_version=0
    revision=1+int(fit_rider)+int(detail)+int(outboard)
    name=f"ferris-study-v{revision:02}"
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(name+".blend")),compress=True)
    s.frame_end=1008
    export(out/(name+".glb"),animation=True,single_lap=detail)
    if outboard:
        append_dock_take(s,out/(name+".glb"),gate["door"],board)
    report={"sourceSHA256":HASH,"sourceTask":"25d10f55-5320-4685-836f-467a98b1cbe7",
            "sourceConnectedIslands":2,"meshesBuiltFromSourceFacesOnly":not outboard,
            "mainVisualSurfaces":"Gondola shell, wheels, spans, supports, and source boarding structure retain the Tripo mesh and its UVs.",
            "workshopFittings":"Functional jambs, knuckles, door hardware, threshold and docking assembly" if outboard else None,
            "sourceDonorCabinTriangles":len(cabintri),"sourceSectorDegrees":[-96,-81],
            "sourceSectorRadius":raw_rad,"metricWheelDiameter":METAL_R*2,
            "metricGondolaLocalDimensions":(cabinet.reshape(-1,3).max(0)-cabinet.reshape(-1,3).min(0)).tolist(),
            "rawPivotYZ":[CY,CZ],"stationDeck":DECK,"axle":AXLE_Z,"cabinHingeRadius":HINGE_R,
            "wheelTriangles":len(wheel.data.polygons),"supportTriangles":len(foundation.data.polygons),
            "removedFloatingSourceFragmentTriangles":discarded,"riderOpeningFitted":fit_rider,
            "sourceHardwareFanStays":16 if detail else 0,"alternatingCabinEnamel":detail,
            "outboardGondolas":outboard,"usableSourceDoors":8 if outboard else 0,
            "boardingMotion":motion if outboard else None}
    filename=f"tripo-assembly-v{revision:02}.json" if revision>1 else "tripo-assembly-build.json"
    (out/filename).write_text(json.dumps(report,indent=2),encoding="utf8")


def add_station_take(scene,door,board,motion):
    from ferris_gondola_door import set_opening
    # The lap still takes exactly 42 seconds. The editable boarding take
    # follows the parked wheel on the Blender timeline.
    phases=[(0,0,0),(4,0,0),(20,1,0),(23,1,0),(40,1,1),(59,1,1),
            (76,1,0),(79,1,0),(95,0,0),(96,0,0)]
    for t,board_fraction,gate_fraction in phases:
        board.location.y=motion["closedY"]+board_fraction*(motion["openY"]-motion["closedY"])
        board.keyframe_insert(data_path="location",index=1,frame=t+1008)
        set_opening(door,gate_fraction)
        door.keyframe_insert(data_path="rotation_euler",index=2,frame=t+1008)
    for ob in (door,board):
        ad=ob.animation_data
        bag=ad.action.layers[0].strips[0].channelbag(ad.action_slot)
        for fc in bag.fcurves:
            for key in fc.keyframe_points:
                key.handle_left_type=key.handle_right_type="AUTO_CLAMPED"
    scene.frame_end=1104
    for t,title in ((0,"Wheel lap"),(1008,"Station • extend bridge"),(1031,"Open dock gate"),
                    (1048,"Board"),(1067,"Close gate"),(1087,"Retract bridge")):
        scene.timeline_markers.new(title,frame=t)


def append_dock_take(scene,path,door,board):
    """Attach an independently playable dock clip sampled from the .blend.

    Appending only animation accessors preserves the already exported skin,
    geometry, texture and normal payloads byte-for-byte.
    """
    blob=path.read_bytes()
    json_length=struct.unpack_from("<I",blob,12)[0]
    data=json.loads(blob[20:20+json_length])
    binary=bytearray(blob[28+json_length:])
    def accessor(values,kind,size):
        rows=np.asarray(values,dtype="<f4").reshape(-1,size)
        binary.extend(b"\0"*((-len(binary))%4))
        at=len(binary)
        binary.extend(rows.tobytes())
        view={"buffer":0,"byteOffset":at,"byteLength":rows.nbytes}
        views=data["bufferViews"]
        views.append(view)
        acc={"bufferView":len(views)-1,"componentType":5126,"type":kind,"count":len(rows)}
        if kind=="SCALAR":
            acc.update(min=rows.min(axis=0).tolist(),max=rows.max(axis=0).tolist())
        data["accessors"].append(acc)
        return len(data["accessors"])-1
    nodes={node["name"]:i for i,node in enumerate(data["nodes"]) if "name" in node}
    times,angles,slide=[],[],[]
    for t in range(97):
        scene.frame_set(1008+t)
        times.append(t/24)
        # The glTF importer/exporter converts Blender +Z to glTF +Y.
        half=door.rotation_euler.z*.5
        angles.append([0,math.sin(half),0,math.cos(half)])
        x,y,z=board.location
        slide.append([x,z,-y])
    time_acc=accessor(times,"SCALAR",1)
    samplers=[{"input":time_acc,"output":accessor(v,k,n),"interpolation":"LINEAR"}
              for v,k,n in ((angles,"VEC4",4),(slide,"VEC3",3))]
    channels=[{"sampler":index,"target":{"node":nodes[obj.name],"path":channel}}
              for index,(obj,channel) in enumerate(((door,"rotation"),(board,"translation")))]
    # Playback of the loop must leave the two independent dock channels alone.
    lap=data["animations"][0]
    lap["name"]="Observation lap"
    lap["channels"]=[c for c in lap["channels"]
                     if data["nodes"][c["target"]["node"]].get("name") not in (door.name,board.name)]
    data["animations"].append({"name":"Board at station","samplers":samplers,"channels":channels})
    data["buffers"][0]["byteLength"]=len(binary)
    js=json.dumps(data,ensure_ascii=False,separators=(",",":")).encode()
    js+=b" "*((-len(js))%4)
    binary.extend(b"\0"*((-len(binary))%4))
    parts=[struct.pack("<II",len(js),0x4E4F534A),js,
           struct.pack("<II",len(binary),0x004E4942),binary]
    path.write_bytes(struct.pack("<4sII",b"glTF",2,12+sum(map(len,parts)))+b"".join(parts))
    scene.frame_set(0)


def animate_turn(obj,sign):
    obj.rotation_mode="XYZ"
    for frame,angle in ((0,0),(1008,sign*2*math.pi)):
        obj.rotation_euler.y=angle
        obj.keyframe_insert(data_path="rotation_euler",index=1,frame=frame)
    # Euler rotation is continuous on one known axis. A two-quaternion
    # 0..360 export would by itself collapse to identical endpoints.
    action=obj.animation_data.action
    slot=obj.animation_data.action_slot
    channel=action.layers[0].strips[0].channelbag(slot)
    for curve in channel.fcurves:
        for key in curve.keyframe_points:
            key.interpolation="LINEAR"


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--donor",action="store_true")
    parser.add_argument("--assembly",action="store_true")
    parser.add_argument("--fit-rider",action="store_true")
    parser.add_argument("--detail",action="store_true")
    parser.add_argument("--outboard",action="store_true")
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    assert hashlib.sha256(RAW.read_bytes()).hexdigest()==HASH
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(RAW),import_pack_images=True)
    raw=next(obj for obj in bpy.context.scene.objects if obj.type=="MESH")
    sample=Donor(raw)
    col=bpy.data.collections.new("FERRIS • source-derived mechanical study")
    bpy.context.scene.collection.children.link(col)
    if args.donor:
        cabin=source_cabin(sample,col)
        export(OUT/"ferris-gondola-donor.glb",[cabin])
    if args.assembly:
        if args.donor:
            bpy.data.objects.remove(cabin,do_unlink=True)
        create_assembly(sample,raw,col,OUT,fit_rider=args.fit_rider or args.detail or args.outboard,
                        detail=args.detail or args.outboard,outboard=args.outboard)


if __name__=="__main__":
    main()
