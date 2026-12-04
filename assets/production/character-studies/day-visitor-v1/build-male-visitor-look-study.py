"""Author a review-only male mesh without writing to the runtime directory."""
import argparse
import hashlib
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector


ROOT=Path(__file__).resolve().parents[4]
SOURCE=ROOT/'assets/world-v1/day-visitor/action-reference-03.glb'


def smooth(a,b,x):
    t=max(0,min(1,(x-a)/(b-a)))
    return t*t*(3-2*t)


def band(x,center,width):
    return 1-smooth(0,width,abs(x-center))


def components(mesh):
    joined={}
    remap=[joined.setdefault(tuple(round(c,4) for c in v.co),len(joined)) for v in mesh.vertices]
    parent=list(range(len(joined)))
    def find(index):
        while parent[index]!=index:
            parent[index]=parent[parent[index]]
            index=parent[index]
        return index
    for p in mesh.polygons:
        ids=[remap[i] for i in p.vertices]
        for i in ids[1:]: parent[find(i)]=find(ids[0])
    groups={}
    for p in mesh.polygons:
        groups.setdefault(find(remap[p.vertices[0]]),[]).append(p)
    return list(groups.values())


def revise_head(mesh):
    fragments=set()
    for group in components(mesh):
        if len(group)<45 and min(mesh.vertices[i].co.z for p in group for i in p.vertices)>1.69:
            fragments.update(p.index for p in group)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.index in fragments],context='FACES')
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    bm.to_mesh(mesh)
    bm.free()

    for v in mesh.vertices:
        x,y,z=v.co
        front=smooth(.037,.087,-y)
        if z>1.475:
            outer=abs(x)
            eyes=band(outer,.033,.024)*front
            brow=band(z,1.631,.026)*band(outer,.033,.038)*front
            eye_open=band(z,1.611,.019)*eyes
            upper_lid=smooth(1.605,1.622,z)*eye_open
            lower_lid=band(z,1.600,.018)*eyes
            glabella=band(outer,.011,.030)*band(z,1.633,.032)*front
            upper_nose=band(outer,.010,.032)*band(z,1.596,.039)*smooth(.075,.113,-y)
            nose_tip=band(outer,.017,.033)*band(z,1.577,.024)*smooth(.080,.112,-y)
            lip=band(outer,.006,.028)*band(z,1.538,.020)*smooth(.070,.107,-y)
            smile=band(outer,.034,.017)*band(z,1.540,.022)*front
            chin=band(outer,.01,.065)*band(z,1.505,.032)*front
            jaw=band(z,1.523,.061)*smooth(.024,.066,outer)*front
            cheek=band(z,1.578,.048)*band(outer,.058,.042)*front
            v.co.x=x*(1-.079*jaw-.053*chin-.123*nose_tip)+math.copysign(.0027*cheek,x)
            v.co.y=y+.0068*brow+.0049*glabella+.0034*upper_nose+.0043*nose_tip+.0056*lip+.0024*lower_lid-.0027*cheek
            v.co.z=z+.0038*brow+.0047*upper_lid-.0012*lower_lid+.0065*chin+.0019*smile
        if z>1.675:
            # Smooth the residual sharp crown without thinning the front bang.
            v.co.z -= .0056*smooth(1.675,1.751,z)
            v.co.x*=1-.016*smooth(1.71,1.75,z)
    mesh.update()
    # Keep continuous lighting where the texture UV islands split the scalp
    # and face. The skinning vertices keep their authored UVs and weights.
    weights={}
    corner_ids={}
    for polygon in mesh.polygons:
        ids=list(polygon.vertices)
        for k,loop in enumerate(polygon.loop_indices):
            point=mesh.vertices[ids[k]].co
            if point.z<1.476: continue
            before=mesh.vertices[ids[k-1]].co-point
            after=mesh.vertices[ids[(k+1)%len(ids)]].co-point
            key=tuple(round(value,5) for value in point)
            corner_ids[loop]=key
            angle=before.angle(after,0.0)
            if key not in weights: weights[key]=Vector()
            weights[key]+=polygon.normal*angle
    normals=[corner.vector.copy() for corner in mesh.corner_normals]
    for loop,key in corner_ids.items():
        if weights[key].length_squared>1e-12:
            normals[loop]=weights[key].normalized()
    mesh.normals_split_custom_set(normals)
    return len(fragments)


def run():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=Path,required=True)
    opts=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    opts.output.mkdir(parents=True,exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SOURCE))
    body=bpy.data.objects['VisitorBody']
    rig=bpy.data.objects['VisitorRig']
    for obj in list(bpy.context.scene.objects):
        if obj.type=='MESH' and obj.name not in ('VisitorBody','VisitorArms'):
            bpy.data.objects.remove(obj,do_unlink=True)
    fragments=revise_head(body.data)
    rig.data.pose_position='REST'
    bpy.context.scene['visitorVisualRevision']='507-006 male visual study'
    bpy.context.scene.frame_set(1)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(opts.output/'male-editable.blend'),compress=True)
    derivative=opts.output/'male-player.glb'
    bpy.ops.export_scene.gltf(filepath=str(derivative),export_format='GLB',export_yup=True,
        export_skins=True,export_all_influences=False,export_animations=False,export_extras=True)
    payload=derivative.read_bytes()
    (opts.output/'male-model.json').write_text(json.dumps({
        'status':'visual review only','source':str(SOURCE.relative_to(ROOT)).replace('\\','/'),
        'rigCompatibility':'Original reference-03 visitor bones and neutral hand placements.',
        'file':derivative.name,'sizeBytes':len(payload),'detachedHairFacesRemoved':fragments,
        'sha256':hashlib.sha256(payload).hexdigest()},indent=2)+'\n',encoding='utf-8')


if __name__=='__main__':
    run()
