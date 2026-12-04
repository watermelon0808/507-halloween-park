"""Bind the existing wardrobe figures, preserving their material artwork.

Run in an independent Blender background process from the project directory.
Each joint is fitted to the figure's ORIGINAL, often asymmetric authored pose.
Coordinates below are (horizontal, height, forward) in units of source height.
"""
import argparse
import json
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Matrix

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'assets/world-v1/entrance-exhibits'
WORK = ROOT / 'assets/production/wardrobe-rigs'
STAGING = ROOT / '.runtime/wardrobe-rig-build'

# Shoulder, elbow, wrist, fingertip; pelvis socket, knee, ankle, toe.
def mirror(points):
    return [(-x, y, z) for x, y, z in points]


def profile(trunk, arm, leg, other_arm=None, other_leg=None, face=None):
    return dict(trunk=trunk, arms=[arm, other_arm or mirror(arm)], legs=[leg, other_leg or mirror(leg)], face=face or trunk[-1])


def trunk(x, h, chest, head, face_z=0):
    return [(x,h,0),(x,(h+chest)*.5,0),(x,chest,0),(x,head-.045,0),(x,head,face_z)]


FITS = {
 'landlady':profile(trunk(0,.37,.61,.73,-.02),[(.15,.66,-.035),(.245,.55,-.015),(.194,.522,.055),(.171,.507,.081)],[(.068,.365,0),(.073,.218,.004),(.073,.082,-.018),(.075,.047,.066)]),
 'ruhua':profile(trunk(0,.38,.64,.72,-.015),[(.128,.651,-.043),(.196,.535,-.016),(.131,.731,.073),(.073,.786,.122)],[(.068,.38,0),(.07,.215,.01),(.072,.07,-.016),(.072,.04,.062)],other_arm=[(-.13,.65,-.04),(-.191,.522,-.021),(-.19,.405,-.001),(-.191,.35,.007)]),
 'the-mask':profile(trunk(.045,.486,.735,.815,.02),[(.161,.754,-.004),(.212,.601,.015),(.147,.503,.071),(.135,.478,.082)],[(.115,.475,-.023),(.124,.268,.006),(.166,.071,-.094),(.207,.031,-.006)],other_arm=[(-.043,.752,-.024),(-.102,.614,.04),(-.136,.719,.126),(-.201,.755,.164)],other_leg=[(-.006,.475,-.006),(-.073,.258,-.025),(-.12,.065,-.105),(-.13,.032,-.032)]),
 'zorro':profile(trunk(0,.486,.725,.843),[(.10,.768,-.027),(.147,.621,-.019),(.159,.512,.032),(.165,.469,.053)],[(.053,.487,-.028),(.057,.274,.003),(.065,.08,-.02),(.08,.034,.082)]),
 'hex-gloomy':profile(trunk(0,.223,.398,.53),[(.151,.442,-.007),(.203,.331,.016),(.204,.415,.106),(.202,.428,.17)],[(.071,.219,-.017),(.073,.123,-.015),(.073,.054,-.017),(.073,.032,.04)]),
 'hex-walk':profile(trunk(0,.434,.64,.74,.016),[(.087,.656,.004),(.120,.528,.004),(.132,.45,.04),(.137,.407,.056)],[(.046,.43,-.006),(.049,.267,.016),(.05,.094,-.013),(.056,.046,.08)]),
 'hex-panty':profile(trunk(0,.468,.67,.77,.045),[(.076,.695,.043),(.095,.548,.032),(.069,.459,.104),(.062,.434,.133)],[(.047,.471,.014),(.097,.275,.028),(.14,.123,0),(.174,.082,.126)],other_arm=[(-.058,.701,.014),(-.125,.627,.105),(-.099,.697,.168),(-.102,.731,.197)],other_leg=[(-.043,.475,0),(-.07,.26,.037),(-.072,.116,.004),(-.113,.082,.111)]),
 'hex-makima':profile(trunk(.126,.496,.713,.832,.018),[(.198,.779,-.018),(.202,.648,.015),(.117,.573,.1),(.075,.538,.1)],[(.154,.484,-.015),(.146,.255,-.02),(.141,.076,0),(.144,.035,.079)],other_arm=[(.060,.774,-.018),(.062,.626,.015),(.104,.555,.093),(.086,.517,.101)],other_leg=[(.11,.484,.01),(.112,.25,.011),(.119,.079,-.018),(.116,.034,.054)]),
 'hex-albedo':profile(trunk(.006,.493,.716,.848,.028),[(.10,.754,.009),(.128,.612,-.001),(.144,.484,.025),(.148,.447,.038)],[(.057,.493,-.015),(.026,.286,.021),(-.005,.129,-.005),(-.015,.077,.099)],other_arm=[(-.082,.76,-.016),(-.111,.62,-.013),(-.141,.486,.056),(-.159,.447,.066)],other_leg=[(-.047,.495,.011),(-.076,.328,.106),(-.026,.258,.134),(-.007,.205,.186)]),
 'hex-ainz':profile(trunk(-.058,.437,.708,.832,-.008),[(.10,.792,-.039),(.112,.631,.045),(.171,.62,.13),(.192,.641,.155)],[(.061,.45,0),(.075,.269,.013),(.089,.139,-.014),(.09,.115,.08)],other_arm=[(-.19,.786,-.044),(-.256,.655,-.005),(-.249,.529,.087),(-.245,.502,.101)],other_leg=[(-.177,.45,0),(-.185,.269,.013),(-.20,.139,-.014),(-.20,.115,.08)]),
}


def landmarks(p):
    joints, parent = {}, {}
    def chain(names, points, predecessor=None):
        for name, xyz in zip(names,points):
            joints[name]=np.array(xyz);parent[name]=predecessor;predecessor=name
    chain(['Hips','Spine','Chest','Neck','Head'],p['trunk'])
    for side,arm,leg in zip(['Left','Right'],p['arms'],p['legs']):
        clavicle=np.array(p['trunk'][2])*.74+np.array(arm[0])*.26
        chain([side+s for s in ['Shoulder','UpperArm','LowerArm','Hand','PalmTip']],[clavicle,*arm],'Chest')
        chain([side+s for s in ['UpperLeg','LowerLeg','Foot','ToeBase']],leg,'Hips')
    return joints,parent


def native(p):
    return (float(p[0]),float(-p[2]),float(p[1]))


def connected_surfaces(obj, xyz):
    sites, back=np.unique(np.round(xyz,5),axis=0,return_inverse=True)
    edges=np.empty((len(obj.data.edges),2),np.int32)
    obj.data.edges.foreach_get('vertices',edges.ravel())
    return sites,back,np.unique(np.sort(back[edges],axis=1),axis=0)


def doll_parts(obj, xyz, labels, segments, family):
    sites,back,edges=connected_surfaces(obj,xyz)
    parents=list(range(len(sites)))
    def find(k):
        while k!=parents[k]:
            parents[k]=parents[parents[k]];k=parents[k]
        return k
    for a,b in edges:parents[find(a)]=find(b)
    islands=np.array([find(i) for i in back]);answer=np.zeros((len(xyz),len(labels)))
    mats=' '.join(m.name for m in obj.data.materials if m)
    for island in np.unique(islands):
        mask=islands==island;p=xyz[mask];center=p.mean(0);x,y,z=center
        extent=p.max(0)-p.min(0);side='Left' if x>0 else 'Right'
        if 'Shoes' in mats or '拖鞋' in mats or y<.115:role=side+'Foot'
        elif family=='ruhua' and z>.05 and x>.095 and y>.70 and 'Cream_Silk' in mats:role='LeftLowerArm'
        elif family=='ruhua' and z>.081 and x>.003 and y>.705 and 'Skin_Warm' in mats:role='LeftHand'
        elif y>.718:role='Head'
        elif ('肤色' in mats or 'Skin_Warm' in mats) and abs(x)>.10 and y>.31:role=side+'Hand'
        elif 'Jade' in mats or '眼白' in mats or '卷发' in mats or 'Ink_Black' in mats:role='Head'
        elif abs(x)>.116 and extent[0]<.22 and extent[1]<.30 and y>.34 and y<.755:
            candidates=[side+'UpperArm',side+'LowerArm']
            # Separate authored caps and cuffs rotate with each complete piece.
            role=min(candidates,key=lambda n:np.linalg.norm(center-(segments[n][0]+segments[n][1])*.5))
        elif y>.708:role='Head'
        elif y>.49:role='Chest'
        else:role='Hips'
        answer[mask,labels.index(role)]=1
    return answer


def authored_weights(obj,labels,family):
    if not family.startswith('hex-') or not obj.vertex_groups:return None
    lookup={'root':'Hips','base':'Hips','hips':'Hips','spine':'Spine','chest':'Chest','neck':'Neck','head':'Head'}
    for side,char in [('Left','L'),('Right','R')]:
        for key,role in [('shoulder','Shoulder'),('upper_arm','UpperArm'),('forearm','LowerArm'),('hand','Hand'),('thigh','UpperLeg'),('shin','LowerLeg'),('foot','Foot'),('toe','ToeBase')]:
            lookup[key+'.'+char]=side+role
    def role(key):
        if key in lookup:return labels.index(lookup[key])
        if 'weapon' in key or 'staff' in key:return labels.index('LeftHand' if family=='hex-ainz' else 'RightHand')
        if 'hair' in key or 'braid' in key:return labels.index('Head')
        return labels.index('Chest')
    mapped=[role(group.name) for group in obj.vertex_groups]
    weights=np.zeros((len(obj.data.vertices),len(labels)))
    for i,v in enumerate(obj.data.vertices):
        for grip in v.groups:weights[i,mapped[grip.group]]+=grip.weight
    return weights


def smooth_scan_weights(obj, xyz, probabilities):
    # Diffuse along actual triangles, including both sides of UV seams.
    # Disconnected fingers and clothing folds must not follow a nearby limb
    # solely because it passes them in the asymmetric source pose.
    sites,back,edges=connected_surfaces(obj,xyz)
    edges=edges[edges[:,0]!=edges[:,1]]
    a=np.concatenate([edges[:,0],edges[:,1]]);b=np.concatenate([edges[:,1],edges[:,0]])
    degree=np.bincount(a,minlength=len(sites)).clip(1)
    count=np.bincount(back,minlength=len(sites)).clip(1)
    start=np.array([np.bincount(back,weights=col,minlength=len(sites))/count for col in probabilities.T]).T
    # Sparse ray-sampled surface weights plus several relaxing iterations
    # keep adjoining triangles together without moving, decimating or baking
    # any of the original skin, hair or clothing geometry.
    strength=np.clip((start.max(axis=1)-.65)*.32,.002,.095)[:,None]
    result=start.copy()
    for _ in range(48):
        adjacent=np.array([np.bincount(a,weights=col[b],minlength=len(sites))/degree for col in result.T]).T
        result=result*.27+(1-strength)*adjacent*.73+strength*start*.73
    return result[back]

def build(stand, variant, idx):
    name=stand['id'];family='hex-gloomy' if name.startswith('hex-gloomy') else name
    p=FITS[family];joints,parents=landmarks(p)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ART/variant['file']))
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.data.materials]
    if not meshes:raise ValueError('No material-bearing surfaces')
    # Weighted scans are restored to their exported bind shape before rebinding.
    for obj in list(bpy.context.scene.objects):
        if obj.type=='ARMATURE':
            obj.animation_data_clear()
            for b in obj.pose.bones:b.matrix_basis=Matrix.Identity(4)
    bpy.context.view_layer.update()
    all_points=[]
    for m in meshes:
        coords=np.empty((len(m.data.vertices),3),np.float32);m.data.vertices.foreach_get('co',coords.ravel())
        matrix=np.array(m.matrix_world);world=coords@matrix[:3,:3].T+matrix[:3,3]
        all_points.append(np.stack([world[:,0],world[:,2],-world[:,1]],axis=1))
    everything=np.concatenate(all_points);lo,hi=everything.min(0),everything.max(0)
    center=(lo+hi)*.5;center[1]=lo[1];height=hi[1]-lo[1]
    form_height=variant['height']
    x_origin=joints['Hips'][0]
    # Strip only the scanned plinth on Panty; leave its shoes and both soles.
    floor=.061 if family=='hex-panty' else 0
    def place(point):
        return native((np.array(point)-[x_origin,floor,0])*form_height)
    arm_data=bpy.data.armatures.new('GameArmature');arm=bpy.data.objects.new('WardrobeRig',arm_data);bpy.context.collection.objects.link(arm)
    bpy.ops.object.select_all(action='DESELECT');arm.select_set(True);bpy.context.view_layer.objects.active=arm;bpy.ops.object.mode_set(mode='EDIT')
    root=arm_data.edit_bones.new('Root');root.head=(0,0,0);root.tail=(0,0,.1);root.use_deform=False
    segments={};labels=[]
    for key,point in joints.items():
        if key.endswith('PalmTip'):continue
        nxt=next((n for n in joints if parents[n]==key),None)
        if key in ['LeftHand','RightHand']:nxt=key.replace('Hand','PalmTip')
        if key=='Chest':nxt='Neck'
        if key=='Hips':nxt='Spine'
        tip=joints[nxt] if nxt else point+([0,.13,0] if key=='Head' else [0,0,.035])
        b=arm_data.edit_bones.new(key);b.head=place(point);b.tail=place(tip);b.parent=arm_data.edit_bones.get(parents[key] or 'Root')
        segments[key]=(point,tip);labels.append(key)
    bpy.ops.object.mode_set(mode='OBJECT')
    last=0
    for obj,raw in zip(meshes,all_points):
        xyz=(raw-center)/height
        original=authored_weights(obj,labels,family)
        obj.parent=None;obj.matrix_world=Matrix.Identity(4);obj.animation_data_clear()
        for m in list(obj.modifiers):obj.modifiers.remove(m)
        obj.vertex_groups.clear()
        normalized=(xyz-[x_origin,floor,0])*form_height
        bpos=np.stack([normalized[:,0],-normalized[:,2],normalized[:,1]],axis=1).astype(np.float32)
        obj.data.vertices.foreach_set('co',bpos.ravel());obj.data.update()
        distances=[]
        for key in labels:
            a,b=segments[key];axis=b-a
            t=np.clip(((xyz-a)*axis).sum(1)/axis.dot(axis),.07,.95)
            d=((xyz-a-t[:,None]*axis)**2).sum(1)
            # Spine and head have much larger cross-sections than a wrist.
            radius=.077 if key in ['Hips','Spine','Chest'] else .105 if key=='Head' else .043 if 'Leg' in key else .033
            distances.append(np.sqrt(d)/radius)
        dist=np.stack(distances,axis=1);x,y,z=xyz.T;cx=x-x_origin
        head=labels.index('Head');hip=labels.index('Hips');chest=labels.index('Chest')
        arms=[i for i,k in enumerate(labels) if any(v in k for v in ['Shoulder','UpperArm','LowerArm','Hand'])]
        legs=[i for i,k in enumerate(labels) if 'Leg' in k or 'Foot' in k or 'Toe' in k]
        mats=' '.join(m.name for m in obj.data.materials if m)
        # Wardrobe hats, face decoration and weapons are rigid, attached items.
        rigid=np.zeros(len(y),bool);which=np.full(len(y),head)
        if family=='landlady' and any(s in mats for s in ['发卷','烟嘴','嘴唇','卷发']):rigid[:]=True
        if family=='ruhua' and any(s in mats for s in ['EyeWhite','Jade','Hair_Collar']) and 'Gold_Thread' not in mats:rigid[:]=True
        if family=='ruhua' and np.min(y)>.71:rigid[:]=True
        if family=='hex-ainz' and 'Staff' in mats:rigid[:]=True;which[:]=labels.index('LeftHand')
        head_zone=(y>joints['Head'][1]+.035)&(abs(cx)<(.32 if family=='hex-gloomy' else .145))
        if family=='hex-ainz':head_zone &= abs(cx)<.09
        if family=='hex-panty':head_zone &= y>.81
        rigid|=head_zone
        if family in ['ruhua','landlady']:
            coat='Robe' in mats or '睡衣' in mats or '蕾丝' in mats
            if coat:
                dist[:,arms]+=(y<.48)[:,None]*7
            if ('Shoes' in mats or '拖鞋' in mats):
                rigid[:]=True;which=np.where(cx>0,labels.index('LeftFoot'),labels.index('RightFoot'))
        if family=='hex-panty':
            # Long hair falls behind the torso; do not drag it with the shoes.
            hair=(z<-.075)&(y>.215)&(y<.79)
            rigid|=hair;which[hair]=head
        if family=='hex-makima':
            wing=(x<.032)&(y>.445)
            rigid|=wing;which[wing]=chest
        if family=='hex-albedo':
            weapon=(x<-.10)&(y<.45)
            rigid|=weapon;which[weapon]=labels.index('RightHand')
            cape=(x>.135)&(y<.58)
            rigid|=cape;which[cape]=chest
        if family=='hex-walk':
            hair=(abs(cx)>.105)&(y<.415)&(z<.05)
            rigid|=hair;which[hair]=head
        if family in ['landlady','ruhua','hex-ainz','hex-gloomy']:
            # The closed garment has no hidden human legs. Its hem inherits
            # a limited gait and the visible shoes retain independent steps.
            hem=(y>.085)&(y<joints['Hips'][1])
            dist[hem,hip]*=.57
        # Compact smooth transition at joints, with a strict four-weight cap.
        best=np.argsort(dist,axis=1)[:,:4];d=np.take_along_axis(dist,best,axis=1)
        w=np.exp(np.clip(-(d-d[:,0:1])*4,-60,0));w[w<.035]=0;w/=w.sum(1)[:,None]
        best[rigid,0]=which[rigid];w[rigid]=0;w[rigid,0]=1
        if family in ['landlady','ruhua']:
            full=doll_parts(obj,xyz,labels,segments,family)
        else:
            full=np.zeros_like(dist)
            for k in range(4):np.add.at(full,(np.arange(len(w)),best[:,k]),w[:,k])
            full=smooth_scan_weights(obj,xyz,full)
            if original is not None and family in ['hex-albedo','hex-ainz']:
                # The user-supplied scans already distinguish wings, long hair,
                # staffs and gloved fingers. Retain that artwork's anatomical
                # assignments. The lower-half fit supplies independent steps
                # for figures with a plinth, a gown or heavily crossed feet.
                mix=np.clip((y-.46)/.10,0,1)[:,None]
                full=full*(1-mix)+original*mix
        best=np.argsort(full,axis=1)[:,-4:];w=np.take_along_axis(full,best,axis=1)
        w[w<.01]=0;w/=w.sum(axis=1,keepdims=True)
        if not np.isfinite(w).all() or np.max(abs(w.sum(1)-1))>1e-6:raise ValueError('Invalid joint weights')
        groups=[obj.vertex_groups.new(name=k) for k in labels]
        for i,(bones,weights) in enumerate(zip(best,w)):
            for j,wt in zip(bones,weights):
                if wt:groups[int(j)].add([i],float(wt),'REPLACE')
        if family=='hex-panty':
            bm=bmesh.new();bm.from_mesh(obj.data);bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.co.z<-.0002],context='VERTS')
            bm.to_mesh(obj.data);bm.free();obj.data.update()
        obj.parent=arm;mod=obj.modifiers.new('Character skin','ARMATURE');mod.object=arm
        last+=len(obj.data.vertices)
    bpy.ops.object.select_all(action='DESELECT');arm.select_set(True)
    for m in meshes:m.select_set(True)
    bpy.context.view_layer.objects.active=arm
    # Remove unused imported controllers only from this isolated background scene.
    for obj in list(bpy.context.scene.objects):
        if obj!=arm and obj not in meshes:bpy.data.objects.remove(obj,do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    stem=f"{name}-{idx+1}";WORK.mkdir(parents=True,exist_ok=True);STAGING.mkdir(parents=True,exist_ok=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK/(stem+'.blend')),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(STAGING/(stem+'.glb')),use_selection=True,export_animations=False,export_yup=True,export_extras=False)
    print('WARDROBE_RIG',stem,last,flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('names',nargs='*');args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    layout=json.loads((ART/'layout.json').read_text(encoding='utf8'))
    for stand in layout['stands']:
        if stand['id'] in args.names:
            for i,look in enumerate(stand['variants']):build(stand,look,i)
