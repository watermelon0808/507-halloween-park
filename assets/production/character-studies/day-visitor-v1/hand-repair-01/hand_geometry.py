"""Build fitted upper arms, forearms and anatomical fingers as two continuous textured meshes."""
from pathlib import Path
import gzip
import json
import math
import sys
from collections import defaultdict

import bpy
import bmesh
from mathutils import Vector

HERE=Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0,str(HERE))
from hand_landmarks import FINGER_REST, WRIST, HAND_TAIL

UPPER=.568
LOWER=.5575

def smooth(lo,hi,x):
    f=max(0.,min(1.,(x-lo)/(hi-lo)))
    return f*f*(3.-2.*f)

def skin_material():
    material=bpy.data.materials.new("VisitorHandsSkin")
    graph=material.node_tree
    shader=next(n for n in graph.nodes if n.type=='BSDF_PRINCIPLED')
    tex=graph.nodes.new('ShaderNodeTexImage')
    tex.image=bpy.data.images.load(str(HERE/'hand_source/hands-skin.png'),check_existing=True)
    tex.image.pack();tex.label='Matched hand colour and nail beds'
    tex.location=(-460,220)
    graph.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value=.57
    shader.inputs['Specular IOR Level'].default_value=.34
    roughpath=HERE/'hand_source/hands-roughness.png'
    if roughpath.exists():
        tx=graph.nodes.new('ShaderNodeTexImage')
        tx.image=bpy.data.images.load(str(roughpath),check_existing=True)
        tx.image.colorspace_settings.name='Non-Color';tx.image.pack()
        tx.location=(-460,-180)
        split=graph.nodes.new('ShaderNodeSeparateColor');split.mode='RGB'
        graph.links.new(tx.outputs['Color'],split.inputs['Color'])
        graph.links.new(split.outputs['Green'],shader.inputs['Roughness'])
    return material


def correct_sleeve_lining(body):
    # Both inner bands of the source tee inherited a ring of pixels from its old arm texture.
    # Reuse undamaged yarn on the back of this same shirt, keeping its PBR channels registered.
    mesh=body.data
    uv=mesh.uv_layers.active.data
    count=[0,0]
    for face in mesh.polygons:
        x,y,z=face.center
        side=1 if x>0 else -1
        h=.655+.65*(abs(x)-.121)
        if abs(x)<.097 or not -.003 < z-h < .016:
            continue
        nx,ny,nz=face.normal
        if (.65*side*nx-nz)/1.193 < .70:
            continue
        for loop_id in face.loop_indices:
            v=mesh.vertices[mesh.loops[loop_id].vertex_index]
            dx=abs(v.co.x)-.154
            dy=v.co.y-.026
            uv[loop_id].uv=(.436+.40*dx-.27*dy,.183+.25*dx+.46*dy)
        count[x<0]+=1
    if min(count)<42:
        raise RuntimeError('Missing original inner sleeve panels')
    print('SLEEVE_LINING',count)

def replace_hands(arms,rig):
    """Keep the upper attachment concealed by the sleeve; forearm and wrist are one skin surface."""
    from mathutils import Vector
    with gzip.open(HERE/'hand_source/hand.json.gz','rt',encoding='utf-8') as f:
        src=json.load(f)
    mat=skin_material()
    group_ids={b.name:(arms.vertex_groups[b.name].index if b.name in arms.vertex_groups else arms.vertex_groups.new(name=b.name).index) for b in rig.data.bones}
    old_uv_name=arms.data.uv_layers.active.name
    mesh=bmesh.new();deform=mesh.verts.layers.deform.verify()
    uv=mesh.loops.layers.uv.new(old_uv_name)
    arm_axis=(Vector((.182,.031,.645))-Vector(WRIST)).normalized()
    for side,sign in [('L',1),('R',-1)]:
        local=bmesh.new();dw=local.verts.layers.deform.verify();su=local.loops.layers.uv.new(old_uv_name)
        index=[]
        for coord,weights in zip(src['verts'],src['weights']):
            x,y,z=coord
            # Slightly narrow the capped part of the upper arm inside the sloped sleeve opening.
            cuff_h=.655+.65*(x-.121)
            inside=smooth(cuff_h-.023,cuff_h+.010,z)
            if z>.632 and inside:
                cx=.102+(.787-z)*.563
                x=cx+(x-cx)*(1-.40*inside)
                y=.029+(y-.029)*(1-.40*inside)
            vert=local.verts.new((sign*x,y,z));index.append(vert)
            w=dict(weights)
            other=sum(w.get(k,0) for k in ('Hand','ForeArm','UpperArm'))
            if other>0:
                proximal=(Vector(coord)-Vector(WRIST)).dot(arm_axis)
                wrist=smooth(-.011,.054,proximal)
                elbow=smooth(.618,.672,z)
                w.update(Hand=other*(1-wrist),ForeArm=other*wrist*(1-elbow),UpperArm=other*wrist*elbow)
            w={k:n for k,n in sorted(w.items(),key=lambda e:-e[1])[:4] if n>.00001}
            if not w:w={'UpperArm':1}
            total=sum(w.values())
            for nm,val in w.items():vert[dw][group_ids[nm+'_'+side]]=val/total
        for ids,coords in zip(src['faces'],src['uv']):
            if sign<0:ids=ids[::-1];coords=coords[::-1]
            face=local.faces.new([index[k] for k in ids]);face.smooth=True
            for loop,xy in zip(face.loops,coords):loop[su].uv=xy
        # Inside the sleeve the hidden cap is above the entire oblique opening.
        cut_height=.655-.65*.121+.018
        normal=Vector((-.65*sign,0,1)).normalized()
        bmesh.ops.bisect_plane(local,geom=list(local.verts)+list(local.edges)+list(local.faces),
                               dist=1e-8,plane_co=(0,0,cut_height),plane_no=normal,
                               clear_outer=True,clear_inner=False)
        loose=[v for v in local.verts if not v.link_faces]
        if loose:bmesh.ops.delete(local,geom=loose,context='VERTS')
        edges=[e for e in local.edges if e.is_boundary]
        if len(edges)<7 or any(any(abs(v.co.z-.65*sign*v.co.x-cut_height)>.0001 for v in e.verts) for e in edges):
            raise RuntimeError('The only open ring must be hidden inside the upper sleeve')
        caps=bmesh.ops.holes_fill(local,edges=edges,sides=0)['faces']
        for face in caps:
            face.smooth=False
            for loop in face.loops:
                loop[su].uv=(.36+2*loop.vert.co.x*sign,.04+2*loop.vert.co.y)
        ngons=[face for face in local.faces if len(face.verts)>4]
        if ngons:bmesh.ops.triangulate(local,faces=ngons)
        # Shape-preserving smoothing comes from the hand-authored quad loops.
        # Recompute normals after mirroring and closing the unexposed arm.
        bmesh.ops.recalc_face_normals(local,faces=list(local.faces))
        hverts={v:mesh.verts.new(v.co) for v in local.verts}
        for old,new in hverts.items():
            for gi,weight in old[dw].items():new[deform][gi]=weight
        for face in local.faces:
            new=mesh.faces.new([hverts[l.vert] for l in face.loops]);new.smooth=face.smooth
            for l,n in zip(face.loops,new.loops):n[uv].uv=l[su].uv
        print('HAND_FOREARM', side,len(local.verts),len(local.faces),'cap',len(edges))
        local.free()
    if any(e.is_boundary or not e.is_manifold for e in mesh.edges):raise RuntimeError('Open arm surface')
    # A fresh mesh deliberately has no custom split normals inherited from the Tripo wrist.
    arm_data=bpy.data.meshes.new('Continuous forearms and articulated hands')
    mesh.to_mesh(arm_data);mesh.free()
    arm_data.materials.append(mat);arm_data.update()
    names=[g.name for g in arms.vertex_groups]
    arms.data=arm_data
    if len(arms.vertex_groups)==0:
        for name in names:arms.vertex_groups.new(name=name)
    if [g.name for g in arms.vertex_groups]!=names:
        raise RuntimeError("Forearm deform group order changed when replacing the mesh")
    if any(not v.groups or abs(sum(g.weight for g in v.groups)-1)>.001 for v in arm_data.vertices):
        raise RuntimeError("Unweighted vertex on the joined arm skin")
    old_active=bpy.context.view_layer.objects.active
    bpy.context.view_layer.objects.active=arms
    subdivision=arms.modifiers.new('Fingertip and knuckle contour','SUBSURF')
    subdivision.levels=1;subdivision.render_levels=1
    arms.modifiers.move(len(arms.modifiers)-1,0)
    bpy.ops.object.modifier_apply(modifier=subdivision.name)
    bpy.context.view_layer.objects.active=old_active
    simplify=arms.modifiers.new('Web silhouette budget','DECIMATE')
    simplify.ratio=.52
    arms.modifiers.move(len(arms.modifiers)-1,0)
    bpy.context.view_layer.objects.active=arms
    bpy.ops.object.modifier_apply(modifier=simplify.name)
    bpy.context.view_layer.objects.active=old_active
    # Subdivision and collapse interpolate weights; emit exactly the same weight budget in
    # the authoring mesh and the web runtime, including at the finger webs.
    for vertex in arms.data.vertices:
        weights=sorted(((g.group,g.weight) for g in vertex.groups if g.weight>0),key=lambda pair:-pair[1])
        if len(weights)<=4 and abs(sum(value for _,value in weights)-1.)<1.e-5:
            continue
        if not weights:
            raise RuntimeError('Vertex lost all bone weights during contour refinement')
        kept=weights[:4]
        for group,unused in weights[4:]:
            arms.vertex_groups[group].remove([vertex.index])
        total=sum(value for _,value in kept)
        for group,value in kept:
            arms.vertex_groups[group].add([vertex.index],value/total,'REPLACE')
    correct_sleeve_lining(bpy.data.objects['VisitorBody'])
    return arms
