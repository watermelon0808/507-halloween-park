"""Extract the exposed hand/wrist cage, round the fingers before skinning, and unwrap the nails."""
from pathlib import Path
import math
import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE=Path(__file__).resolve().parent
NAME='H20 Hands | continuous skin'
DIGITS=('Thumb','Index','Middle','Ring','Little')

def surface_material():
    mat=bpy.data.materials.new('H20 adolescent hands and short nail plates')
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Subsurface Weight'].default_value=.070
    bs.inputs['Subsurface Scale'].default_value=.0023
    bs.inputs['Specular IOR Level'].default_value=.31
    for file,inp,data in [('hands-tissue.png','Base Color',False),('hands-surface.png','Roughness',True),('hands-relief.png','Normal',True)]:
        im=bpy.data.images.load(str(HERE/'textures'/file),check_existing=True)
        im.colorspace_settings.name='Non-Color' if data else 'sRGB'
        im.pack()
        node=nodes.new('ShaderNodeTexImage')
        node.image=im
        result=node.outputs['Color']
        if inp=='Normal':
            normal=nodes.new('ShaderNodeNormalMap')
            normal.inputs['Strength'].default_value=.43
            mat.node_tree.links.new(result,normal.inputs['Color'])
            result=normal.outputs['Normal']
        mat.node_tree.links.new(result,bs.inputs[inp])
    return mat

def unwrap_tissue(hand,rig):
    mesh=hand.data
    # The seam of each cylindrical chart follows the palm side; the nail is
    # centred over the anatomical dorsal axis of the same distal phalanx.
    if mesh.uv_layers:
        for uv in list(mesh.uv_layers):
            mesh.uv_layers.remove(uv)
    uv=mesh.uv_layers.new(name='Hand tissue')
    by_group={}
    frames={}
    for side,sg in [('L',-1),('R',1)]:
        for i,digit in enumerate(DIGITS+('Wrist',)):
            is_palm=(i==5)
            key='HARRY_Hand.'+side if is_palm else 'HARRY_'+digit+'.03.'+side
            bone=rig.data.bones[key]
            axis=(bone.tail_local-bone.head_local).normalized()
            n=Vector((sg,0,0)) if digit!='Thumb' else Vector((.36*sg,.93,.14))
            n=(n-axis*n.dot(axis)).normalized()
            tangent=axis.cross(n).normalized()
            frames[(side,i)]=(bone.head_local.copy(),axis,n,tangent,bone.length)
            if is_palm:continue
            for k in ('01','02','03'):
                by_group[hand.vertex_groups['HARRY_'+digit+'.'+k+'.'+side].index]=i
    group_votes=[]
    for vert in mesh.vertices:
        scores=[0.]*6
        for group in vert.groups:
            if group.group in by_group:scores[by_group[group.group]]+=group.weight
        scores[5]=max(0.,1-sum(scores))
        group_votes.append(scores)
    for poly in mesh.polygons:
        ids=list(poly.vertices)
        side='R' if mesh.vertices[ids[0]].co.x>0 else 'L'
        col=max(range(6),key=lambda i:sum(group_votes[k][i] for k in ids))
        origin,axis,n,tangent,length=frames[(side,col)]
        points=[]
        for k in ids:
            d=mesh.vertices[k].co-origin
            a=math.atan2(d.dot(tangent),d.dot(n))
            v=.74+.19*d.dot(axis)/length if col!=5 else .44+.3*d.dot(axis)/length
            points.append((a,v))
        # Render across the last few degrees of the palmar seam from the edge of
        # its own chart. The palmar tissue is continuous across the two borders.
        angles=[a for a,_ in points]
        if max(angles)-min(angles)>math.pi:
            angles=[a+math.tau if a<0 else a for a in angles]
            shift=max(angles)-math.pi
            angles=[a-shift for a in angles]
        result=[]
        for a,(_,v) in zip(angles,points):
            if v<.075:v=.008+.067*math.exp((v-.075)/.067)
            if v>.95:v=.995-.045*math.exp((.95-v)/.045)
            result.append(((col+.5+.993*a/math.tau)/6,v))
        area=sum(p[0]*result[(j+1)%len(result)][1]-p[1]*result[(j+1)%len(result)][0] for j,p in enumerate(result))
        if abs(area)<2e-10:
            # The axial chart has a pole at the tip. Give its small terminal faces
            # a tangent chart within the same patch of distal skin.
            centre=poly.center
            p0=mesh.vertices[ids[0]].co
            tangent=(p0-centre).normalized()
            across=poly.normal.cross(tangent).normalized()
            mid_u=sum(p[0] for p in result)/len(result)
            mid_v=sum(p[1] for p in result)/len(result)
            result=[(max((col+.001)/6,min((col+.999)/6,mid_u+(mesh.vertices[k].co-centre).dot(tangent)*.55)),
                     max(.001,min(.999,mid_v+(mesh.vertices[k].co-centre).dot(across)*.80))) for k in ids]
        for li,p in zip(poly.loop_indices,result):uv.data[li].uv=p
    mesh.update()

def blend_joint_weights(hand,rig):
    mesh=hand.data
    groups=[g for g in hand.vertex_groups if g.name in rig.data.bones and rig.data.bones[g.name].use_deform]
    used={group.group for v in mesh.vertices for group in v.groups if group.weight>1e-7}
    groups=[g for g in groups if g.index in used]
    col={g.index:j for j,g in enumerate(groups)}
    wg=np.zeros((len(mesh.vertices),len(groups)),dtype='float64')
    for v in mesh.vertices:
        for g in v.groups:
            if g.group in col:wg[v.index,col[g.group]]=g.weight
    edges=np.empty(len(mesh.edges)*2,dtype='int32')
    mesh.edges.foreach_get('vertices',edges)
    edges=edges.reshape(-1,2)
    src=np.concatenate((edges[:,0],edges[:,1]))
    dst=np.concatenate((edges[:,1],edges[:,0]))
    degree=np.bincount(dst,minlength=len(wg))[:,None]
    for _ in range(8):
        avg=np.zeros_like(wg)
        np.add.at(avg,dst,wg[src])
        wg=.42*wg+.58*avg/np.maximum(degree,1)
    # Keep exactly the same influences in Blender and the four-weight game renderer.
    strongest=np.argsort(wg,axis=1)[:,-4:]
    ids=np.arange(len(wg))[:,None]
    weights=np.where(wg[ids,strongest]>.00001,wg[ids,strongest],0)
    weights/=np.maximum(weights.sum(axis=1,keepdims=True),1e-10)
    all_ids=list(range(len(wg)))
    for g in groups:g.remove(all_ids)
    for i,(cols,ws) in enumerate(zip(strongest,weights)):
        for j,w in zip(cols,ws):
            if w>0:groups[j].add([i],float(w),'REPLACE')

def apply():
    s=bpy.context.scene
    if not s.get('H20_uniform_fit'):raise ValueError('Fit the shirt cuffs and wrist skin first.')
    if s.objects.get(NAME):raise ValueError('The subdivided hands are already present.')
    body=s.objects['Harry_Continuous_Body']
    rig=s.objects['HARRY_PLAYER_RIG']
    group=body.vertex_groups['Uniform exposed skin']
    # All skin not already exposed by the dress mask remains available on the source cage.
    chosen={v.index for v in body.data.vertices if abs(v.co.x)>.18 and v.co.z<.92 and
            any(w.group==group.index and w.weight>.5 for w in v.groups)}
    if len(chosen)<1100:raise ValueError('Unexpected hand selection')
    hand=body.copy()
    hand.data=body.data.copy()
    body.users_collection[0].objects.link(hand)
    hand.name=NAME
    hand.data.name='H20 hand and cuff skin'
    for mod in list(hand.modifiers):
        if mod.type!='ARMATURE':hand.modifiers.remove(mod)
    bm=bmesh.new()
    bm.from_mesh(hand.data)
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in chosen],context='VERTS')
    bm.to_mesh(hand.data);bm.free()
    for poly in hand.data.polygons:poly.use_smooth=True
    hand.data.update()
    # Subdivision must precede posing: it creates real vertices and smoothly
    # interpolated finger groups for both the runtime export and contact solver.
    subdiv=hand.modifiers.new('Round juvenile finger pads and joints','SUBSURF')
    subdiv.subdivision_type='CATMULL_CLARK';subdiv.levels=2;subdiv.render_levels=2
    arm=next(m for m in hand.modifiers if m.type=='ARMATURE')
    hand.modifiers.move(hand.modifiers.find(subdiv.name),0)
    bpy.context.view_layer.objects.active=hand
    bpy.ops.object.modifier_apply(modifier=subdiv.name)
    blend_joint_weights(hand,rig)
    unwrap_tissue(hand,rig)
    hand.data.materials.clear()
    hand.data.materials.append(surface_material())
    for poly in hand.data.polygons:poly.material_index=0
    group.remove(list(chosen))
    hand.data.update()
    bpy.context.view_layer.update()
    return {'object':hand.name,'handCageVertices':len(chosen),'subdividedSkinVertices':len(hand.data.vertices),
            'skinModifier':arm.name,'catmullClarkLevelsApplied':2}
