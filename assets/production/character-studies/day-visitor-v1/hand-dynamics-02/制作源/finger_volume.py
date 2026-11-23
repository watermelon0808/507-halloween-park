"""Anatomical knuckle support bones, evaluated by Blender and sampled on glTF export."""
import bpy

def support_knuckles(arm, skin, strength=.87):
    pairs={}
    for side in ('L','R'):
        for digit in ('Index','Middle','Ring','Pinky'):
            # Stress tests found volume loss at these four proximal interphalangeal joints.
            # The thumb and tips are already protected by their local skin weights.
            suffixes=('Mid',)
            for suffix in suffixes:
                name=digit+suffix+'_'+side
                pairs[name]=arm.data.bones[name].parent.name
    if any('Knu_'+key in arm.data.bones for key in pairs):raise ValueError('Supports already present')
    active=bpy.context.view_layer.objects.active
    arm.select_set(True);bpy.context.view_layer.objects.active=arm
    bpy.ops.object.mode_set(mode='EDIT')
    for name,parent in pairs.items():
        bones=arm.data.edit_bones
        child=bones[name]
        h=bones.new('Knu_'+name);h.head=child.head.copy();h.tail=child.tail.copy();h.roll=child.roll;h.parent=bones[parent];h.use_connect=False;h.use_deform=True
    bpy.ops.object.mode_set(mode='OBJECT')
    for name in pairs:
        k=arm.pose.bones['Knu_'+name];k.rotation_mode='QUATERNION'
        k.bone.hide=True
        c=k.constraints.new('COPY_ROTATION');c.name='Half of the finger bend at the anatomical pivot';c.target=arm;c.subtarget=name;c.owner_space='LOCAL';c.target_space='LOCAL';c.influence=.5
        skin.vertex_groups.new(name=k.name)
    for vertex in skin.data.vertices:
        before={skin.vertex_groups[g.group].name:g.weight for g in vertex.groups}
        weights=before.copy()
        cand=[]
        for child,parent in pairs.items():
            if weights.get(child,0)>.001 and weights.get(parent,0)>.001:
                cand.append((min(weights[child],weights[parent]),child,parent))
        if not cand:continue
        budget={n:w for n,w in weights.items() if w>.000001}
        for score,child,parent in sorted(cand,reverse=True):
            amount=(1. if len(before)>=4 else strength)*min(budget[child],budget[parent])
            budget[parent]-=amount; budget[child]-=amount
            budget['Knu_'+child]=2*amount
        keep=sorted(budget.items(),key=lambda kv:-kv[1])[:4]
        total=sum(w for _,w in keep)
        for n in before:skin.vertex_groups[n].remove([vertex.index])
        for n,w in keep:
            if w>1.e-8:skin.vertex_groups[n].add([vertex.index],w/total,'REPLACE')
    bpy.context.view_layer.objects.active=active
    bpy.context.view_layer.update()
    return len(pairs)
