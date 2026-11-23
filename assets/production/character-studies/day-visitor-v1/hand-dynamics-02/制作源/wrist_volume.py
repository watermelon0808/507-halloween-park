"""Live wrist/elbow volume supports; regular glTF force-sampling bakes their motion."""
import math
import bpy

# Entries are the child bone, its parent, and the prefix for exported support joints.
TRANSITIONS=(('Hand','ForeArm','WristSupport'), ('ForeArm','UpperArm','ElbowSupport'))
FRACTIONS=(1/3, 2/3)

def support_names(label, side):
    return [f'{label}{index}_{side}' for index in range(1,len(FRACTIONS)+1)]

def install(armature, meshes):
    """Apply once, in object mode, after the ordinary finger/arm animations are baked."""
    if 'WristSupport1_L' in armature.data.bones:
        raise ValueError('Volume supports already installed')
    scene=bpy.context.scene
    layer=bpy.context.view_layer
    original_frame=scene.frame_current
    original_obj=layer.objects.active
    layer.objects.active=armature
    armature.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bones=armature.data.edit_bones
    for side in ('L','R'):
        for child,parent,label in TRANSITIONS:
            source=bones[f'{child}_{side}']
            for name in support_names(label,side):
                helper=bones.new(name)
                helper.head=source.head.copy()
                helper.tail=source.tail.copy()
                helper.roll=source.roll
                helper.parent=bones[f'{parent}_{side}']
                helper.use_connect=False
                helper.use_deform=True
    bpy.ops.object.mode_set(mode='OBJECT')
    automatic=armature.data.collections.new('Volume supports (automatic)')
    for side in ('L','R'):
        for child,parent,label in TRANSITIONS:
            for name in support_names(label,side):
                joint=armature.data.bones[name]
                for previous in list(joint.collections):
                    previous.unassign(joint)
                automatic.assign(joint)
    automatic.is_visible=False
    for obj in meshes:
        for side in ('L','R'):
            for child,parent,label in TRANSITIONS:
                names=[f'{parent}_{side}',*support_names(label,side),f'{child}_{side}']
                original=[obj.vertex_groups.get(name) for name in (names[0],names[-1])]
                if not all(original):continue
                groups=[obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name) for name in names]
                pivot=armature.data.bones[f'{child}_{side}'].head_local
                source=armature.data.bones[f'{child}_{side}']
                long_axis=(source.head_local-source.tail_local).normalized()
                forearm_len=armature.data.bones[f'ForeArm_{side}'].length
                for v in obj.data.vertices:
                    active={g.group:g.weight for g in v.groups if g.weight>0.000001}
                    a=active.get(original[0].index,0.0); b=active.get(original[1].index,0.0)
                    pair=a+b
                    if pair<.00001:continue
                    alpha_child=b/pair
                    if label=='ElbowSupport':
                        # Assign an anatomical transverse skin ring to one common bend.
                        # A horizontal Z falloff twists one side of a ring sooner than the other.
                        dist=(v.co-pivot).dot(long_axis)/forearm_len
                        near=abs(dist)
                        if near<.53:
                            u=min(1.,max(0.,(dist+.35)/.70))
                            ring_weight=1.-u*u*(3.-2.*u)
                            mix=min(1.,max(0.,(.53-near)/.12))
                            alpha_child+=(ring_weight-alpha_child)*mix
                    if alpha_child<=.000001 and b<=.000001 or alpha_child>=.999999 and a<=.000001:continue
                    t=alpha_child*(len(names)-1)
                    seg=min(math.floor(t),len(names)-2)
                    alpha=t-seg
                    original[0].remove([v.index]); original[1].remove([v.index])
                    if 1-alpha>1e-6: groups[seg].add([v.index],(a+b)*(1-alpha),'REPLACE')
                    if alpha>1e-6: groups[seg+1].add([v.index],(a+b)*alpha,'REPLACE')
        # A sleeve vertex sharing chest/shoulder influences can gain a fifth slot.
        # Bake the same four slots for the editing file and the GLB runtime.
        for v in obj.data.vertices:
            influences=sorted(((g.group,g.weight) for g in v.groups if g.weight>0),key=lambda v:-v[1])
            if len(influences)<=4:continue
            kept=influences[:4]; total=sum(w for i,w in kept)
            for i,w in influences[4:]:obj.vertex_groups[i].remove([v.index])
            for i,w in kept:obj.vertex_groups[i].add([v.index],w/total,'REPLACE')
    # Real-time authoring in Blender, evaluated and baked into ordinary joint tracks by glTF.
    # The support has the same rest axes and pivot as the source; its own pose is identity.
    for side in ('L','R'):
        for child,parent,label in TRANSITIONS:
            for name,fraction in zip(support_names(label,side),FRACTIONS):
                helper=armature.pose.bones[name]
                link=helper.constraints.new('COPY_ROTATION')
                link.name='Follow joint, preserve cross-section'
                link.target=armature
                link.subtarget=f'{child}_{side}'
                link.owner_space=link.target_space='LOCAL'
                link.mix_mode='REPLACE'
                link.influence=fraction
    scene.frame_set(original_frame)
    layer.objects.active=original_obj
