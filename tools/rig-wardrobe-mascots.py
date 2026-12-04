"""Bind the eight supplied No-Face and Minion looks. Run in background Blender."""
import hashlib
import json
import math
import subprocess
from collections import defaultdict
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / '模型/人物模型/角色模型带配饰'
DEST = ROOT / 'assets/world-v1/entrance-exhibits'
MASTER = ROOT / 'assets/production/wardrobe-mascots'
PACKER = ROOT / '.runtime/exhibit-tools/gltfpack/gltfpack.exe'
STAGE = ROOT / '.runtime/wardrobe-mascots'
LOOKS = {
    'noface': 'noface_character', 'nofaceBare': 'noface_character_nomask',
    'nofacePlain': 'noface_character_nosoot', 'nofaceCharm': 'noface_dressed',
    'nofaceFestival': 'noface_dressed_mask', 'minion': 'minion_character',
    'minionCap': 'minion_dressed', 'minionBare': 'minion_character_nogoggles',
}


def connected_islands(mesh, points):
    # Weld export seams logically, preserving original vertices, UVs and normals.
    keys = list(map(tuple, points.round(5)))
    parent = dict(zip(keys, keys))
    def root(k):
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k
    for edge in mesh.edges:
        a, b = edge.vertices
        parent[root(keys[a])] = root(keys[b])
    islands = defaultdict(list)
    for i, k in enumerate(keys):
        islands[root(k)].append(i)
    return islands.values()


def create_rig(spirit):
    data = bpy.data.armatures.new('WardrobeRig')
    rig = bpy.data.objects.new('WardrobeRig', data)
    bpy.context.collection.objects.link(rig)
    rig.show_in_front = True
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    def bone(name, start, end, parent=None):
        b = data.edit_bones.new(name)
        b.head, b.tail = start, end
        if parent:
            b.parent = data.edit_bones[parent]
    bone('Root',(0,0,0),(0,0,.08))
    levels = (.72,.90,1.07,1.23,1.48,1.90) if spirit else (.24,.38,.54,.69,.81,1.20)
    for i,name in enumerate(['Hips','Spine','Chest','Neck','Head']):
        bone(name,(0,0,levels[i]),(0,0,levels[i+1]),['Root','Hips','Spine','Chest','Neck'][i])
    for side,k in [('Left',1),('Right',-1)]:
        def p(x,y,z): return (k*x,y,z)
        if spirit:
            shoulder,elbow,wrist,tip=p(.216,-.10,1.276),p(.236,-.21,1.022),p(.132,-.287,.794),p(.065,-.31,.755)
            hip,knee,ankle,toe=p(.113,0,.71),p(.12,0,.40),p(.12,0,.09),p(.12,-.1,.055)
        else:
            shoulder,elbow,wrist,tip=p(.330,-.014,.697),p(.425,-.074,.572),p(.327,-.243,.606),p(.302,-.302,.626)
            hip,knee,ankle,toe=p(.128,0,.255),p(.128,-.008,.195),p(.128,-.008,.141),p(.128,-.17,.078)
        bone(side+'Shoulder',(0,0,levels[3]),shoulder,'Chest')
        bone(side+'UpperArm',shoulder,elbow,side+'Shoulder')
        bone(side+'LowerArm',elbow,wrist,side+'UpperArm')
        bone(side+'Hand',wrist,tip,side+'LowerArm')
        bone(side+'UpperLeg',hip,knee,'Hips')
        bone(side+'LowerLeg',knee,ankle,side+'UpperLeg')
        bone(side+'Foot',ankle,toe,side+'LowerLeg')
        bone(side+'ToeBase',toe,p(toe[0]*k,toe[1]-.03,toe[2]),side+'Foot')
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def bind(obj, rig, spirit):
    mesh = obj.data
    if mesh.users > 1:
        mesh = obj.data = mesh.copy()
    mesh.transform(obj.matrix_world)
    obj.parent = rig
    obj.matrix_world = Matrix.Identity(4)
    vs = np.array([v.co[:] for v in mesh.vertices])
    groups = {b.name:obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
    def solid(ids,name): groups[name].add(ids,1,'REPLACE')
    def blend(i,weights):
        for b,w in weights:
            if w>0: groups[b].add([i],float(w),'REPLACE')
    def band(z,lo,hi):
        t=max(0.,min(1.,(z-lo)/(hi-lo)))
        return t*t*(3-2*t)
    if obj.name == 'NoFace_Arms':
        for i,(x,y,z) in enumerate(vs):
            side='Left' if x>=0 else 'Right'
            upper=band(z,.975,1.065)
            palm=1-band(z,.793,.816)
            blend(i,[(side+'UpperArm',upper),(side+'LowerArm',1-upper-palm),(side+'Hand',palm)])
    elif obj.name == 'NoFace_Body':
        for i,(x,y,z) in enumerate(vs):
            torso=band(z,.64,.98);hood=band(z,1.04,1.24)
            blend(i,[('Hips',1-torso),('Chest',torso-hood),('Head',hood)])
    elif spirit:
        anchor='Head' if 'Mask' in obj.name else 'LeftHand' if obj.name=='NoFace_Soot' else 'Hips'
        solid(list(range(len(vs))),anchor)
    elif obj.name == 'Minion_Body':
        for ids in connected_islands(mesh,vs):
            points=vs[ids]
            # The yellow capsule and the overalls/face share one rigid driver.
            # The remaining separate islands are the two link capsules and
            # their joint balls. Weight each as a component to keep its shape.
            if np.ptp(points[:,0])>.5:
                solid(ids,'Chest'); continue
            center=points.mean(axis=0);side='Left' if center[0]>0 else 'Right'
            # Two capsules meet at a round elbow. The sphere may rotate with
            # either link without opening a gap.
            solid(ids,side+('LowerArm' if center[1]<-.095 else 'UpperArm'))
    elif obj.name == 'Minion_GlovesShoes':
        for ids in connected_islands(mesh,vs):
            center=vs[ids].mean(axis=0);side='Left' if center[0]>0 else 'Right'
            solid(ids,side+('Foot' if center[2]<.22 else 'Hand'))
    elif obj.name == 'Minion_Overalls':
        for i,(x,y,z) in enumerate(vs):
            # The leg cuffs bridge the shoe tops while the bib, stitching and
            # shoulder straps remain together on the capsule.
            cuff=(1-band(z,.141,.24))*band(abs(x),.02,.09)
            side='Left' if x>0 else 'Right'
            blend(i,[('Chest',1-cuff),(side+'UpperLeg',cuff)])
    else:
        solid(list(range(len(vs))),'Chest')
    mod=obj.modifiers.new('Wardrobe pose','ARMATURE');mod.object=rig
    for v in mesh.vertices:
        assert 1<=len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<1e-5


def author_action(rig,spirit):
    # Subtle in-place glide or mascot steps, plus an obvious articulated wave.
    scene=bpy.context.scene
    scene.render.fps=30;scene.frame_start=1;scene.frame_end=41
    for frame in [1,6,11,16,21,26,31,36,41]:
        t=(frame-1)*2*math.pi/40;wave=math.sin(t)
        p=rig.pose.bones['Hips']
        p.location.y=(.025 if spirit else .018)*(1-math.cos(t*2))
        p.keyframe_insert('location',frame=frame)
        for s,k in [('Left',1),('Right',-1)]:
            for suffix,amp in [('UpperArm',.14),('LowerArm',.08),('UpperLeg',.30),('LowerLeg',.23)]:
                bone=rig.pose.bones[s+suffix];bone.rotation_mode='XYZ'
                bone.rotation_euler.x=k*amp*wave;bone.keyframe_insert('rotation_euler',frame=frame)
    action=rig.animation_data.action
    action.name='Glide' if spirit else 'Waddle'
    # Store a loop for native editors; the game's pose driver owns live contact.
    scene.frame_set(1)


def build(key, source_id):
    spirit=key.startswith('noface');src=SOURCE/('无脸人' if spirit else '小黄人')/(source_id+'.glb')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.import_scene.gltf(filepath=str(src))
    objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
    rig=create_rig(spirit)
    for obj in objects:bind(obj,rig,spirit)
    # Keep authored socket empties in the editable scene; export only the rig
    # and genuine skinned components used in the browser.
    author_action(rig,spirit)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [rig,*objects]:obj.select_set(True)
    master=MASTER/(key+'.blend')
    bpy.ops.wm.save_as_mainfile(filepath=str(master),compress=True)
    glb=STAGE/(key+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,
                              export_skins=True,export_animation_mode='ACTIVE_ACTIONS',
                              export_nla_strips_merged_animation_name='Glide' if spirit else 'Waddle',
                              export_rest_position_armature=True)
    packed=STAGE/(key+'-packed.glb')
    subprocess.run([str(PACKER),'-i',str(glb),'-o',str(packed),'-cc','-kn','-km','-noq','-si','0.32'],check=True)
    payload=packed.read_bytes();digest=hashlib.sha256(payload).hexdigest()
    target=DEST/('guest-'+key.lower()+'-'+digest[:12]+'.glb')
    target.write_bytes(payload)
    return {'id':key,'file':target.name,'source':src.name,'sourceSha256':hashlib.sha256(src.read_bytes()).hexdigest(),
            'sourceObjects':len(objects),'triangles':sum(sum(max(0,len(p.vertices)-2) for p in o.data.polygons) for o in objects),
            'bones':len(rig.data.bones),'locomotion':'Glide' if spirit else 'Waddle','bytes':len(payload)}


for directory in [STAGE,MASTER]:directory.mkdir(parents=True,exist_ok=True)
results=[]
for id,source in LOOKS.items():
    results.append(build(id,source))
    (MASTER/'models.json').write_text(json.dumps(results,indent=2),encoding='utf8')
