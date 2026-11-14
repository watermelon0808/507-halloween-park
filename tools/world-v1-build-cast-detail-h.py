"""Independent, character-specific H refinements. Frozen G parents are read-only.

Only low-level authored mesh/UV helpers are reused. This is not a bulk G export.
CPU builds do not render. Review commands need an allocated GPU window.
"""
from pathlib import Path
import argparse,ast,bpy,bmesh,hashlib,json,math,re,struct,sys,time
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-h'
P=argparse.ArgumentParser();P.add_argument('--character',required=True,choices=['sally','dagon','harry']);P.add_argument('--revision',default='01');P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--cpu-preview',action='store_true');P.add_argument('--views',default='front,back,profile,face,night,greet,walk');P.add_argument('--max-seconds',type=float,default=0);P.add_argument('--resume',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TARGET=BASE/(args.character+'-'+args.revision);TAU=math.tau;FPS=30;PARTS=[];M={};CTX={};DELTA=[]
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,o):Path(p).write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
names={'empty','material','mesh','orb','tube','loft','panel','box','circle','bounds','objects','vertex_ao'}
tree=ast.parse((ROOT/'tools/world-v1-build-cast-detail-g.py').read_text(encoding='utf8'))
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in names],type_ignores=[]),'G authored low-level mesh helpers','exec'))

def delete(ob):
    removed.append(ob.name);bpy.data.objects.remove(ob,do_unlink=True)

def load_parent():
    selected=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/art-index.json').read_text(encoding='utf8'))
    batch=next(b for b in selected['batches']if args.character in b['characterIds']);layout=json.loads((ROOT/batch['layout']).read_text(encoding='utf8'))
    assert sha(ROOT/layout['source'])==layout['sourceSha256']
    row=next(c for c in layout['characters']if c['id']==args.character)
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
    with bpy.data.libraries.load(str(ROOT/layout['source']),link=False)as(data,loaded):loaded.objects=list(data.objects)
    root=next(o for o in loaded.objects if o and o.name==row['characterRoot']);keep={root,*root.children_recursive}
    for ob in loaded.objects:
        if ob in keep:bpy.context.scene.collection.objects.link(ob)
    for ob in loaded.objects:
        if ob and ob not in keep:bpy.data.objects.remove(ob,do_unlink=True)
    rig=bpy.data.objects[row['rig']];rig.animation_data.action=None
    for track in rig.animation_data.nla_tracks:track.mute=True
    for pb in rig.pose.bones:pb.matrix_basis.identity()
    bpy.context.scene.frame_set(0);bpy.context.view_layer.update();CTX.update(id=args.character,root=root,rig=rig,prefix='C_'+args.character.replace('-','_')+'_',row=row)
    return layout,row

def blend_arm_weights(point,side):
    p=Vector(point);rig=CTX['rig'];pre=CTX['prefix'];a=rig.data.bones[pre+'Arm_'+side];b=rig.data.bones[pre+'ForeArm_'+side];h=a.head_local;e=a.tail_local;w=b.tail_local;u=e-h;v=w-e
    t1=max(0,min(1,(p-h).dot(u)/u.length_squared));t2=max(0,min(1,(p-e).dot(v)/v.length_squared))
    distance=u.length*t1 if(p-(h+u*t1)).length<(p-(e+v*t2)).length else u.length+v.length*t2
    shoulder=max(0,min(1,(distance+.020)/.080));elbow=max(0,min(1,(distance-u.length+.060)/.120));hand=max(0,min(1,(distance-u.length-v.length+.035)/.055))
    return {'Spine':1-shoulder,'Arm_'+side:shoulder*(1-elbow),'ForeArm_'+side:shoulder*elbow*(1-hand),'Hand_'+side:shoulder*elbow*hand}

def union_skin(parts,name,voxel):
    # Preserve native per-vertex bone weights through a real solid union. A
    # nearest-triangle barycentric transfer avoids single-vertex weight steps.
    verts=[];faces=[];weights=[];pre=CTX['prefix']
    for ob in parts:
        offset=len(verts);ob.data.calc_loop_triangles();verts.extend([ob.matrix_world@v.co for v in ob.data.vertices]);faces.extend([tuple(offset+i for i in t.vertices)for t in ob.data.loop_triangles])
        for v in ob.data.vertices:weights.append({ob.vertex_groups[g.group].name:g.weight for g in v.groups if g.weight>.00001})
    surface=BVHTree.FromPolygons(verts,faces,all_triangles=True);kd=KDTree(len(verts))
    for i,v in enumerate(verts):kd.insert(v,i)
    kd.balance();bpy.ops.object.select_all(action='DESELECT')
    for ob in parts:ob.select_set(True)
    bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();ob=bpy.context.object;ob.name=CTX['id']+'__'+name
    for mod in list(ob.modifiers):ob.modifiers.remove(mod)
    mod=ob.modifiers.new('Authored continuous skin surface','REMESH');mod.mode='VOXEL';mod.voxel_size=voxel;mod.use_smooth_shade=True;bpy.ops.object.modifier_apply(modifier=mod.name)
    smooth=ob.modifiers.new('Anatomical surface relaxation','SMOOTH');smooth.factor=.35;smooth.iterations=3;bpy.ops.object.modifier_apply(modifier=smooth.name)
    for g in list(ob.vertex_groups):ob.vertex_groups.remove(g)
    groups={}
    for vertex in ob.data.vertices:
        point=ob.matrix_world@vertex.co;hit,_,index,_=surface.find_nearest(point);ws={}
        if hit is not None:
            ids=faces[index];a,b,c=[verts[i]for i in ids];u=b-a;v=c-a;w=hit-a;den=u.dot(u)*v.dot(v)-u.dot(v)**2
            beta=(v.dot(v)*w.dot(u)-u.dot(v)*w.dot(v))/den if abs(den)>1e-15 else 0;gamma=(u.dot(u)*w.dot(v)-u.dot(v)*w.dot(u))/den if abs(den)>1e-15 else 0
            factors=[max(0,1-beta-gamma),max(0,beta),max(0,gamma)];total=sum(factors)
            for i,f in zip(ids,factors):
                for key,value in weights[i].items():ws[key]=ws.get(key,0)+value*f/total
        if not ws:ws=weights[kd.find(point)[1]]
        for key,value in ws.items():
            if value>.0001:groups.setdefault(key,ob.vertex_groups.get(key)or ob.vertex_groups.new(name=key)).add([vertex.index],value,'REPLACE')
    uv=ob.data.uv_layers.new(name='ContinuousSkinUV')
    for loop in ob.data.loops:
        p=ob.data.vertices[loop.vertex_index].co;uv.data[loop.index].uv=(p.x*.7+p.y*.27,p.z*.7+p.y*.17)
    for poly in ob.data.polygons:poly.use_smooth=True
    arm=ob.modifiers.new('Native skeletal performance','ARMATURE');arm.object=CTX['rig'];ob['hRuntimeTriangleLimit']=36000
    return ob

def sally_skirt_performance():
    """Native skirt support follows the actual leading/trailing leg each frame."""
    rig=CTX['rig'];pre=CTX['prefix'];bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
    for name in['SkirtFront','SkirtBack']:
        bone=rig.data.edit_bones.new(pre+name);bone.head=(0,0,.78);bone.tail=(0,0,.43);bone.parent=rig.data.edit_bones[pre+'Root']
    bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
    for name in['SkirtFront','SkirtBack']:rig.pose.bones[pre+name].rotation_mode='XYZ'
    count=0
    for ob in objects():
        if not any(k in ob.name.lower()for k in['cotton dress','soft fitted','cotton panel joins']):continue
        for vertex in ob.data.vertices:
            p=ob.matrix_world@vertex.co
            if p.z>=.84:continue
            f=max(0,min(1,(.84-p.z)/.18));front=max(0,min(1,(p.y+.065)/.13))
            for group in ob.vertex_groups:group.remove([vertex.index])
            for name,value in[('Spine',1-f),('SkirtFront',f*front),('SkirtBack',f*(1-front))]:
                if value>0:(ob.vertex_groups.get(pre+name)or ob.vertex_groups.new(name=pre+name)).add([vertex.index],value,'REPLACE')
            count+=1
    for track in rig.animation_data.nla_tracks:
        for strip in track.strips:
            action=strip.action;rig.animation_data.action=action
            if action.slots:
                try:rig.animation_data.action_slot=action.slots[0]
                except Exception:pass
            start,end=action.frame_range
            for frame in range(int(start),int(end)+1):
                bpy.context.scene.frame_set(frame);bpy.context.view_layer.update();legs=[rig.pose.bones[pre+'Leg_'+side]for side in['L','R']];front=max(legs,key=lambda p:p.tail.y-p.head.y);back=min(legs,key=lambda p:p.tail.y-p.head.y)
                for name,leg in[('SkirtFront',front),('SkirtBack',back)]:
                    pose=rig.pose.bones[pre+name];angle=leg.rotation_euler.x;pose.rotation_euler=(angle*1.12,0,0);pose.keyframe_insert(data_path='rotation_euler',frame=frame,group='H actual leading and trailing skirt clearance')
    rig.animation_data.action=None
    for bone in rig.pose.bones:bone.matrix_basis.identity()
    bpy.context.scene.frame_set(0);bpy.context.view_layer.update();changes.append('Observed02 native walk showed legs penetrating rigid G skirt. Added two real native skirt-support bones; dress, eight printed panels and physical seam vertices follow the actual leading/trailing leg in every frame of retained clips ('+str(count)+' reweighted vertices).')

def bake_sally_patchwork():
    """Bake the actual authored G fabric pieces onto one deforming H garment.

    The03 native-walk preview exposed up to7.4mm patch/undercloth divergence.
    One surface removes that failure instead of hiding it with thick plates.
    """
    source=next(o for o in objects()if'continuous gravity-folded cotton dress'in o.name);patches=[o for o in objects()if'soft fitted'in o.name];target=source.copy();target.data=source.data.copy();bpy.context.scene.collection.objects.link(target);target.name='sally__H single continuous UV-baked patchwork cloth';target.parent=CTX['root']
    bm=bmesh.new();bm.from_mesh(target.data);bm.normal_update();inner=[f for f in bm.faces if f.normal.dot(Vector((f.calc_center_median().x,f.calc_center_median().y,0)))<=0];bmesh.ops.delete(bm,geom=inner,context='FACES');bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS');bm.to_mesh(target.data);bm.free();target.data.update()
    uv=target.data.uv_layers.active
    for poly in target.data.polygons:
        values=[]
        for loopId in poly.loop_indices:
            point=target.data.vertices[target.data.loops[loopId].vertex_index].co;values.append(((math.atan2(point.y,point.x)%TAU)/TAU,(point.z-.42)/.96))
        wrap=max(p[0]for p in values)-min(p[0]for p in values)>.5
        for loopId,(u,v)in zip(poly.loop_indices,values):uv.data[loopId].uv=(u+1 if wrap and u<.5 else u,v)
    material=bpy.data.materials.new('H_SALLY_BAKED_CONTINUOUS_PATCHWORK');material.use_nodes=True;nodes=material.node_tree.nodes;links=material.node_tree.links;bs=nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.91;target.data.materials.clear();target.data.materials.append(material)
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=8;scene.render.threads_mode='FIXED';scene.render.threads=4;scene.render.bake.use_selected_to_active=True;scene.render.bake.cage_extrusion=.025;scene.render.bake.max_ray_distance=.06;scene.render.bake.margin=16;scene.render.bake.use_pass_direct=False;scene.render.bake.use_pass_indirect=False;scene.render.bake.use_pass_color=True
    texnodes={};bakeRecords=[]
    for channel,kind,size in[('basecolor','DIFFUSE',2048),('roughness','ROUGHNESS',1024),('normal','NORMAL',1024)]:
        image=bpy.data.images.new('H_sally_real_patchwork_'+channel,width=size,height=size,alpha=False)
        if channel!='basecolor':image.colorspace_settings.name='Non-Color'
        node=nodes.new('ShaderNodeTexImage');node.image=image
        for n in nodes:n.select=False
        node.select=True;nodes.active=node;bpy.ops.object.select_all(action='DESELECT')
        for ob in[source,*patches,target]:ob.select_set(True)
        bpy.context.view_layer.objects.active=target;bpy.ops.object.bake(type=kind);image.file_format='PNG';image.filepath_raw=str(TARGET/'textures'/('H_sally_real_patchwork_'+channel+'.png'));image.save();image.pack();texnodes[channel]=node;bakeRecords.append({'channel':channel,'width':size,'height':size,'path':Path(image.filepath_raw).relative_to(ROOT).as_posix(),'sha256':sha(image.filepath_raw),'actualSelectedToActiveBlenderBake':True,'sourcePieces':len(patches)+1,'CPUThreads':4})
    links.new(texnodes['basecolor'].outputs['Color'],bs.inputs['Base Color']);links.new(texnodes['roughness'].outputs['Color'],bs.inputs['Roughness']);normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=1;links.new(texnodes['normal'].outputs['Color'],normal.inputs['Color']);links.new(normal.outputs['Normal'],bs.inputs['Normal'])
    for ob in[source,*patches]:delete(ob)
    solid=target.modifiers.new('Real sewn cloth thickness after UV bake','SOLIDIFY');solid.thickness=.0018;solid.offset=-1;bpy.context.view_layer.objects.active=target;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
    write(TARGET/'cloth-pbr-bake.json',{'scope':'Actual Blender selected-to-active PBR bake of the existing independently authored cloth pieces onto one UV-unwrapped continuous garment; no external movie/illustration pixels used.','records':bakeRecords})
    changes.append('Observed03 walk exposed diverging printed panels despite common bones. Removed separate overlapping printed plates and genuinely baked their own existing PBR onto one cylindrical-UV continuous cloth surface (2048 color, 1024 roughness/normal); retained actual physical seam threads, native skirt bones and editable upstream pieces. This removes inter-layer cloth cracks rather than thickening them.')

def sally():
    skin=material('H_sally_cool_fabric_skin',(.30,.47,.50),.82);ink=material('H_sally_seam_thread',(.014,.035,.045),.92);lip=material('H_sally_purple_cloth_lips',(.105,.012,.080),.72);white=material('H_sally_ivory_eyes',(.86,.85,.76),.34);pupil=material('H_sally_pupils_lashes',(.011,.014,.018),.40)
    # Reference: the original puppet has a broad rounded rag-doll face, wide
    # round eyes, short upward lashes and an actual purple lip contour.
    hairImages=set()
    for ob in list(objects()):
        name=ob.name.lower()
        if any(k in name for k in['facial anatomy','nostril','eyelid','dark pupil','radial iris','ear concha','ear helix','recessed sclera','tapered brow','cheek stitch','embroidered smile','sternomastoid']):delete(ob)
        elif any(k in name for k in['scalp','hair','flowing']):
            for vertex in ob.data.vertices:vertex.co.x*=1.14
            for mat in ob.data.materials:
                if mat and mat.use_nodes:
                    for node in mat.node_tree.nodes:
                        if node.type=='TEX_IMAGE'and node.image and'basecolor'in node.image.name.lower()and node.image not in hairImages:
                            # Keep the packed G image read-only by copying data
                            # into this H source before changing the hair hue.
                            old=node.image;im=old.copy();arr=np.array(old.pixels[:],np.float32).reshape(-1,4);arr[:,:3]*=np.array((1.25,.65,1.0));im.pixels.foreach_set(np.clip(arr,0,1).ravel());node.image=im;hairImages.add(im)
    center=Vector((0,0,1.65));a=.164;b=.106;c=.184
    def fy(x,z):
        zz=(z-center.z)/c;fac=.93+.07*max(0,min(1,(zz+.65)/.9));base=b*math.sqrt(max(.00001,1-(x/(a*fac))**2-zz**2))
        gauss=lambda cx,cz,sx,sz:math.exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)
        return base+.019*gauss(0,1.653,.023,.050)+.015*gauss(0,1.625,.026,.018)+.006*(gauss(-.083,1.620,.046,.027)+gauss(.083,1.620,.046,.027))
    verts=[];faces=[];uv=[];rows=64;cols=96
    for i in range(rows+1):
        t=.0001+(math.pi-.0002)*i/rows;z=center.z+c*math.cos(t);fac=.93+.07*max(0,min(1,(math.cos(t)+.65)/.9))
        for j in range(cols):
            q=j/cols*TAU;x=a*math.sin(t)*math.cos(q)*fac;y=b*math.sin(t)*math.sin(q)
            if math.sin(q)>0:y=fy(x,z)
            verts.append((x,y,z));uv.append((j/cols,i/rows))
    for i in range(rows):
        for j in range(cols):k=i*cols+j;n=i*cols+(j+1)%cols;faces.append((k,n,n+cols,k+cols))
    head=mesh('H broad rounded puppet cranium with modeled cheek planes',verts,faces,skin,'Head',uv)
    for s in[-1,1]:
        ex=s*.075;ez=1.680;en=fy(ex,ez)-.004;er=.055
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,location=(ex,en+.005,ez));cut=bpy.context.object;cut.scale=(.058,.054,.058);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        mod=head.modifiers.new('True puppet orbital recess','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut;bpy.context.view_layer.objects.active=head;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
        head.vertex_groups[CTX['prefix']+'Head'].add(list(range(len(head.data.vertices))),1,'REPLACE')
        orb('H round ivory eyeball '+str(s),(ex,en+.014,ez),(er,.029,er),white,'Head',48,28)
        orb('H pupil '+str(s),(ex+s*.001,en+.042,ez-.001),(.0085,.003,.010),pupil,'Head',32,18)
        for upper in[-1,1]:
            points=[]
            for j in range(33):q=j/32*math.pi;x=ex+er*1.04*math.cos(q);z=ez+upper*er*1.04*math.sin(q);points.append((x,max(en+.015,fy(x,z)+.0018),z))
            tube('H sewn eyelid edge '+str(s)+str(upper),points,.0026,skin,'Head',10,1)
        for k in range(7):
            q=.23+k/6*2.60;x=ex+er*1.05*math.cos(q);z=ez+er*1.05*math.sin(q);y=max(en+.017,fy(x,z)+.003)
            length=.011+.009*abs(math.cos(q));tube('H individually curved upper eyelash '+str(s)+str(k),[(x,y,z),(x+.006*math.cos(q),y+.002,z+.007),(x+.010*math.cos(q),y+.002,z+length)],[.0014,.0010,.0002],pupil,'Head',7,4)
        ear=orb('H small folded rag-doll ear '+str(s),(s*.160,-.004,1.638),(.014,.012,.026),skin,'Head',28,18)
        # Thread crosses a continuous cheek cut, rather than a disconnected
        # dotted arc. No blood or horror damage is represented.
        points=[]
        for k in range(25):u=k/24;x=s*(.049+.096*u);z=1.582+.039*u+.007*math.sin(u*math.pi);points.append((x,fy(x,z)+.0018,z))
        tube('H curving cheek sewn seam '+str(s),points,.0010,ink,'Head',8,1)
        for k in range(9):
            u=(k+.35)/9;x=s*(.049+.096*u);z=1.582+.039*u+.007*math.sin(u*math.pi);tube('H cheek cross stitch '+str(s)+str(k),[(x-.0022,fy(x-.0022,z+.004)+.002,z+.004),(x+.0022,fy(x+.0022,z-.004)+.002,z-.004)],.0013,ink,'Head',8,2)
    # Contoured purple lip lobes and a recessed dark mouth, not a thin red line.
    mouthZ=1.578;points=[]
    for k in range(33):u=k/32*2-1;x=.047*u;z=mouthZ+.005+.009*(1-u*u)-.006*math.exp(-(u/.20)**2);points.append((x,fy(x,z)+.006,z))
    tube('H puppet upper lip cupid bow',points,[.001+.0032*math.sin(k/32*math.pi)for k in range(33)],lip,'Head',12,1)
    points=[]
    for k in range(33):u=k/32*2-1;x=.047*u;z=mouthZ-.011*(1-u*u);points.append((x,fy(x,z)+.006,z))
    tube('H puppet lower purple lip',points,[.001+.0040*math.sin(k/32*math.pi)for k in range(33)],lip,'Head',12,1)
    orb('H dark enclosed oral opening',(0,fy(0,mouthZ)+.003,mouthZ),(.043,.0015,.007),pupil,'Head',40,18)
    bpy.data.objects[CTX['row']['mouthSocket']].matrix_world=Matrix.Translation((0,fy(0,mouthZ)+.012,mouthZ))
    # Close the exposed shoulder ends and wrist cuffs with one remeshed skin
    # surface. Existing individual finger bones and clips remain unchanged.
    parts=[]
    for ob in objects():
        if any(k in ob.name.lower()for k in['shaped sleeve/arm','wrist and palm','tapered jointed palm','finger phalanx','interphalangeal joint','finger dorsal','thumb web']):
            ob.data.materials.clear();ob.data.materials.append(skin);parts.append(ob)
    parts.append(loft('H shoulder chest under the sewn neckline',[(1.235,.153,.069,0),(1.280,.183,.075,0),(1.320,.156,.063,0),(1.365,.086,.039,0),(1.410,.034,.029,0),(1.490,.030,.027,0),(1.520,.044,.034,0)],skin,'Spine',sides=64,weight=lambda p:{'Spine':max(0,min(1,(1.49-p[2])/.08)),'Head':max(0,min(1,(p[2]-1.41)/.08))}))
    for side,s in[('L',1),('R',-1)]:
        parts.append(orb('H integrated shoulder deltoid '+side,(s*.18,0,1.273),(.051,.045,.047),skin,'Arm_'+side,36,22,lambda p,side=side:blend_arm_weights(p,side)))
    union=union_skin(parts,'H continuous shoulder arm wrist palm finger skin',.0015)
    # Character-appropriate rag-doll seams follow the new actual limb surface.
    bpy.context.view_layer.update();bv=BVHTree.FromObject(union,bpy.context.evaluated_depsgraph_get())
    for side,s in[('L',1),('R',-1)]:
        for label,bone,offset,rad in[('shoulder','Arm_',.045,.047),('wrist','ForeArm_',.205,.021)]:
            bd=CTX['rig'].data.bones[CTX['prefix']+bone+side];axis=(bd.tail_local-bd.head_local).normalized();center=bd.head_local+axis*offset;t=axis.cross(Vector((0,1,0))).normalized();v=axis.cross(t);ring=[]
            for k in range(49):q=k/48*TAU;direction=t*math.cos(q)+v*math.sin(q);hit,_,_,_=bv.ray_cast(center+direction*.13,-direction,.26);ring.append(tuple(hit+direction*.0018)if hit is not None else tuple(center+direction*rad))
            tube('H fitted sewn '+label+' seam '+side,ring,.0010,ink,bone+side,7,1,lambda p,side=side:blend_arm_weights(p,side))
    # Actual01 preview exposed two remaining spherical shoulder tops and the
    # inherited cap intersected the wider forehead as saw-toothed triangles.
    # Replace that cap and add Sally's character-specific sewn short sleeves.
    for ob in list(objects()):
        if 'scalp'in ob.name.lower():delete(ob)
    hair=next(m for ob in objects()for m in ob.data.materials if m and'continuous_flowing_hair'in m.name)
    hv=[];hf=[];huv=[];cols=128;rows=36
    for i in range(rows+1):
        for j in range(cols):
            q=j/cols*TAU;front=math.sin(q)>0;limit=.65+.65*abs(math.cos(q))if front else 2.15;t=.0001+(limit-.0001)*i/rows
            hv.append((.171*math.sin(t)*math.cos(q),.114*math.sin(t)*math.sin(q),1.65+.189*math.cos(t)));huv.append((j/cols,i/rows))
    for i in range(rows):
        for j in range(cols):k=i*cols+j;n=i*cols+(j+1)%cols;hf.append((k,n,n+cols,k+cols))
    mesh('H continuous smooth centre-part scalp outside actual head',hv,hf,hair,'Head',huv)
    for side in['L','R']:
        bone=CTX['rig'].data.bones[CTX['prefix']+'Arm_'+side];axis=(bone.tail_local-bone.head_local).normalized();h=bone.head_local;mat=next(m for ob in objects()for m in ob.data.materials if m and('sage_printed'if side=='L'else'rose_printed')in m.name)
        sleeve=tube('H soft asymmetric sewn short sleeve '+side,[tuple(h-axis*.040),tuple(h+axis*.012),tuple(h+axis*.065)],[.054,.057,.048],mat,'Arm_'+side,48,7,lambda p,side=side:blend_arm_weights(p,side))
        bm=bmesh.new();bm.from_mesh(sleeve.data);bmesh.ops.delete(bm,geom=[f for f in bm.faces if len(f.verts)>20],context='FACES');bm.to_mesh(sleeve.data);bm.free();solid=sleeve.modifiers.new('Actual thin sewn cotton','SOLIDIFY');solid.thickness=.0018;solid.offset=0;bpy.context.view_layer.objects.active=sleeve;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
        center=h+axis*.065;t=axis.cross(Vector((0,1,0))).normalized();v=axis.cross(t);ring=[tuple(center+.048*(t*math.cos(k/64*TAU)+v*math.sin(k/64*TAU)))for k in range(65)];tube('H rolled sleeve hem '+side,ring,.0020,mat,'Arm_'+side,8,1,lambda p,side=side:blend_arm_weights(p,side))
    changes.extend(['Broad rounded Sally-specific cranium, true recessed round eyes, seven separate curved eyelashes per eye, purple puppet lip lobes and continuous cross-sewn cheek seams replace G narrow face/red smile.','One actual solid-union shoulder/chest/arm/wrist/palm/finger skin with graded native weights replaces open shoulder cylinders and ball-like hand joins; original finger bones and four performances retained.','Hair shell widened to match the new head; source garment patterns, shaped ankle boots and fitted striped stockings retained.','Observed01 source-preview rework: replace saw-tooth scalp intersections with a smooth head-conforming centre part, shorten curved lashes, reduce spherical deltoids and author two actual patterned short sleeves/rolled cloth hems.'])
    sally_skirt_performance()
    bake_sally_patchwork()
    return {'centerNative':[0,.04,1.66],'halfExtentsNative':[.185,.15,.210],'framingBoundsNative':{'min':[-.19,-.12,1.425],'max':[.19,.17,1.867]},'styleClass':'original-stop-motion-puppet','originalLikenessAccepted':False}

def dagon():
    red=material('H_dagon_red_marine_skin',(.47,.024,.018),.67);dark=material('H_dagon_feeler_bands',(.019,.028,.035),.80);white=material('H_dagon_eye_ivory',(.84,.85,.80),.39);ink=material('H_dagon_pupil',(.008,.012,.014),.34)
    for ob in list(objects()):
        if any(k in ob.name.lower()for k in['tentacle','feeler','bulging oblong white eye','cephalopod pupil']):delete(ob)
    # The anime larva has six lobed, irregularly tapered feelers, with different
    # curved tips and transverse dark bands, not six repeated straight rods.
    specs=[(-.218,.55,-.030),(-.133,.48,-.008),(-.044,.445,-.015),(.050,.475,.025),(.140,.535,.032),(.220,.635,.020)]
    for k,(x,end,twist)in enumerate(specs):
        bone='Feel'+str(k);tip='FeelTip'+str(k);top=1.19+.015*math.cos(k);pts=[(x,.235,top),(x+twist*.25,.330,1.10),(x+twist*.55,.400,.94),(x+twist,.437,.78),(x+twist*.7,.440,end+.07),(x-twist*.6,.445,end)]
        radii=[.058+.005*math.sin(k),.059,.051,.037,.020,.0018]
        def ws(p,k=k,end=end):t=max(0,min(1,(.98-p[2])/(.98-end)));return {'Feel'+str(k):1-t,'FeelTip'+str(k):t}
        feeler=tube('H asymmetrical living mantle feeler '+str(k),pts,radii,red,bone,28,8,ws)
        feeler['hRuntimeTriangleLimit']=4500
        # Small wrinkles are authored into the actual surface, not floating
        # parallel decorative bars. Amplitude is confined to upper flesh.
        for vertex in feeler.data.vertices:
            p=vertex.co;envelope=math.exp(-((p.z-1.035)/.16)**2);p.y+=.0025*envelope*math.sin(p.z*38+k*.6)
        # Actual01 preview showed guessed tube rings sinking into narrow tips.
        # Sample the authored feeler surface itself at both band edges. This
        # produces a fitted skin stripe, not a floating black bracelet.
        for j in range(2):
            z=end+.095+j*.065;vv=[];ff=[];count=len(feeler.data.vertices)//28
            for level in[z-.009,z,z+.009]:
                ring=[]
                for q in range(28):
                    points=sorted([feeler.data.vertices[r*28+q].co.copy()for r in range(count)],key=lambda p:p.z);zs=[p.z for p in points];px=float(np.interp(level,zs,[p.x for p in points]));py=float(np.interp(level,zs,[p.y for p in points]));ring.append(Vector((px,py,level)))
                center=sum(ring,Vector())/28
                for point in ring:
                    outward=Vector((point.x-center.x,point.y-center.y,0)).normalized();vv.append(tuple(point+outward*.0008))
            for r in range(2):
                for q in range(28):a=r*28+q;b=r*28+(q+1)%28;ff.append((a,b,b+28,a+28))
            mesh('H actual surface-fitted transverse stripe '+str(k)+str(j),vv,ff,dark,bone,weight=ws)
        feeler.data.materials.append(dark)
        for polygon in feeler.data.polygons:
            if sum(feeler.data.vertices[i].co.z for i in polygon.vertices)/len(polygon.vertices)<end+.070:polygon.material_index=1
    for s in[-1,1]:
        p=(s*.274,.217,1.286)
        # A continuous dark orbital bed anchors the protruding white eye to
        # the head. Both eyes are included in the explicit review bounds.
        orb('H integrated dark cephalopod eye socket '+str(s),(p[0],p[1]-.014,p[2]),(.098,.040,.063),dark,'Head',48,26)
        eye=orb('H slanted oblong ivory cephalopod eye '+str(s),p,(.081,.028,.046),white,'Head',48,26)
        for vertex in eye.data.vertices:vertex.co.z+=s*(vertex.co.x-p[0])*.18
        pup=orb('H offset oval marine pupil '+str(s),(p[0]+s*.008,p[1]+.027,p[2]+.001),(.044,.004,.023),ink,'Head',40,22)
        for vertex in pup.data.vertices:vertex.co.z+=s*(vertex.co.x-p[0])*.18
    # The white hood receives its own real return edge and lengthwise folds.
    hood=next(o for o in objects()if'white mantle hood'in o.name)
    for vertex in hood.data.vertices:
        p=vertex.co
        if abs(p.x)>.32 and p.z<1.1:p.y+=.008*math.sin(p.z*18+abs(p.x)*11)
    changes.extend(['Six independently weighted feelers rebuilt with separate length/curvature/width profiles, tapered dark tips, actual skin-fold relief and fitted transverse bands.','Oblong eyes reshaped with slanted pupils and integrated dark orbital beds; explicit face bounds include both lateral eyes and all feelers.','White mantle receives low-amplitude lengthwise fabric folds; original nonhuman larval trunk, swimming flippers, hood aperture and four native clips retained.','Observed01 CPU face-preview rework: replace partially buried/uneven dark tube rings with twelve actual-surface sampled stripe meshes; same full-eye camera and organic feeler lengths retained.'])
    changes.append('Observed02 formal face render showed separate dark tips intersecting red flesh. Replace all six separate tip meshes with dark material assignment on the original continuous, natively skinned feeler surface; no overlay shards.')
    return {'centerNative':[0,.28,1.02],'halfExtentsNative':[.40,.18,.40],'framingBoundsNative':{'min':[-.40,.12,.43],'max':[.40,.52,1.47]},'styleClass':'original-anime-marine-larva','originalLikenessAccepted':False}

def harry_uniform():
    """HBP school uniform, replacing the observed G shoulder armour/oval shoes."""
    rig=CTX['rig'];pre=CTX['prefix'];sockets=[(ob,ob.matrix_world.copy())for ob in CTX['root'].children_recursive if ob.type=='EMPTY']
    for ob in objects():
        for vertex in ob.data.vertices:vertex.co.x*=.86
    bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);bpy.context.view_layer.objects.active=rig;bpy.ops.object.mode_set(mode='EDIT')
    for bone in rig.data.edit_bones:bone.head.x*=.86;bone.tail.x*=.86
    bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False);bpy.context.view_layer.update()
    for ob,matrix in sockets:matrix.translation.x*=.86;ob.matrix_world=matrix
    for ob in list(objects()):
        n=ob.name.lower()
        if any(k in n for k in['continuous_parade_hp_dark','trouser or stocking','folded stand collar','robe facing','sewn fabric button','turned sleeve cuff','knitted undergarment','hanging school tie','lapel colored','tie woven diagonal','white folded collar']):delete(ob)
    wool=material('H_harry_charcoal_knit_sweater',(.050,.058,.066),.91);pant=material('H_harry_school_trouser_twill',(.020,.025,.032),.84);shirt=material('H_harry_actual_white_school_shirt',(.76,.75,.69),.85);wine=material('H_harry_garnet_woven_tie',(.19,.025,.030),.89);gold=material('H_harry_tie_ochre_thread',(.58,.36,.09),.89);leather=material('H_harry_worn_oxford_leather',(.015,.017,.020),.45);sole=material('H_harry_flat_rubber_outsole',(.010,.012,.014),.95)
    body=loft('H Harry fitted V-neck sweater torso',[(.765,.151,.075,0),(.91,.149,.076,0),(1.05,.142,.072,0),(1.19,.164,.081,0),(1.31,.192,.084,0),(1.36,.205,.076,0),(1.389,.177,.066,0),(1.416,.066,.041,0)],wool,'Spine',folds=.009,sides=72);parts=[body]
    for side in['L','R']:
        a=rig.data.bones[pre+'Arm_'+side];b=rig.data.bones[pre+'ForeArm_'+side];h=a.head_local.copy();e=a.tail_local.copy();w=b.tail_local.copy()
        parts.append(tube('H Harry fitted continuous wool sleeve '+side,[tuple(h+Vector((0,0,-.055))),tuple(h.lerp(e,.45)),tuple(e),tuple(e.lerp(w,.55)),tuple(w+Vector((0,0,.023)))],[.049,.050,.046,.042,.038],wool,'Arm_'+side,48,8,lambda p,side=side:blend_arm_weights(p,side)))
    sweater=union_skin(parts,'H Harry continuous soft-knit torso shoulder sleeves',.0015);sweater['hRuntimeTriangleLimit']=25000
    # Cut a real front V down to the white shirt/tie rather than painting it.
    points=[(-.060,.035,1.410),(.060,.035,1.410),(0,.035,1.275),(-.060,.30,1.410),(.060,.30,1.410),(0,.30,1.275)];cut=mesh('temporary V-neck cutter',points,[(0,2,1),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],shirt,'Spine');mod=sweater.modifiers.new('Actual V-neck opening','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut;bpy.context.view_layer.objects.active=sweater;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
    panel('H white shirt visible through real V-neck',[(-.059,.049,1.406),(.059,.049,1.406),(0,.049,1.271)],shirt,'Spine',.002)
    trouserParts=[loft('H real trouser hip and connected crotch',[(.695,.113,.072,0),(.755,.132,.077,0),(.84,.132,.076,0),(.895,.125,.071,0)],pant,'Spine',sides=64)]
    for s in[-1,1]:
        panel('H proper small folded pointed shirt collar '+str(s),[(s*.008,.046,1.411),(s*.046,.059,1.408),(s*.067,.079,1.369),(s*.031,.091,1.343)],shirt,'Spine',.0018)
        a=rig.data.bones[pre+'Leg_'+('L'if s==1 else'R')];b=rig.data.bones[pre+'Shin_'+('L'if s==1 else'R')];side='L'if s==1 else'R';h=a.head_local.copy();e=a.tail_local.copy();w=b.tail_local.copy()
        def legWeight(p,h=h,e=e,w=w,side=side):z=Vector(p).z;f=max(0,min(1,(e.z+.055-z)/.11));return{'Leg_'+side:1-f,'Shin_'+side:f}
        trouserParts.append(tube('H tapered school trouser with knee ease '+side,[tuple(h),tuple(h.lerp(e,.45)),tuple(e),tuple(e.lerp(w,.65)),(w.x,w.y,.065)],[.060,.057,.052,.043,.037],pant,'Leg_'+side,40,9,legWeight))
        x=w.x;profiles=[(-.047,.008,.025,.077),(-.025,.034,.022,.093),(.038,.040,.022,.087),(.106,.043,.021,.068),(.172,.034,.018,.051),(.205,.014,.017,.033),(.213,.001,.017,.020)]
        def last(name,sections,mat):
            vv=[];ff=[];cols=40
            for n,width,lo,hi in sections:
                for k in range(cols):q=k/cols*TAU;z=(lo+hi)/2+(hi-lo)/2*math.sin(q);z=max(z,lo);vv.append((x+width*math.cos(q),n,z))
            for r in range(len(sections)-1):
                for k in range(cols):a=r*cols+k;b=r*cols+(k+1)%cols;ff.append((a,b,b+cols,a+cols))
            ff.extend([tuple(range(cols-1,-1,-1)),tuple((len(sections)-1)*cols+k for k in range(cols))]);return mesh(name,vv,ff,mat,'Shin_'+side)
        last('H actual Oxford toe heel upper '+side,profiles,leather);last('H thin flat Oxford sole '+side,[(n,width+.001,max(.006,lo-.012),lo+.002)for n,width,lo,hi in profiles],sole)
        for k in range(4):
            y=.025+k*.017;z=.088-k*.004
            for sign in[-1,1]:tube('H actual Oxford crossed lace '+side+str(k)+str(sign),[(x+sign*.019,y,z),(x,y+.009,z+.004),(x-sign*.018,y+.017,z-.004)],.00085,sole,'Shin_'+side,7,3)
    trousers=union_skin(trouserParts,'H Harry actual connected waist crotch trouser legs',.0016);trousers['hRuntimeTriangleLimit']=15000
    panel('H short visible burgundy school tie',[(-.013,.070,1.368),(.013,.070,1.368),(.012,.070,1.292),(0,.070,1.280),(-.012,.070,1.292)],wine,'Spine',.002);orb('H soft tie knot',(0,.072,1.369),(.014,.009,.014),wine,'Spine',28,18)
    for k in range(3):z=1.350-k*.023;tube('H woven diagonal house tie band '+str(k),[(-.011,.073,z+.006),(.011,.073,z-.003)],.0013,gold,'Spine',7,3)
    bpy.context.view_layer.update();surface=BVHTree.FromObject(sweater,bpy.context.evaluated_depsgraph_get())
    for ob in objects():
        if not any(k in ob.name for k in['sewn house chest shield','small gold house crest']):continue
        center=sum((v.co for v in ob.data.vertices),Vector())/len(ob.data.vertices)
        for vertex in ob.data.vertices:
            vertex.co=center+(vertex.co-center)*.63;hit,_,_,_=surface.ray_cast(Vector((vertex.co.x,1,vertex.co.z)),Vector((0,-1,0)),2)
            if hit:vertex.co.y=hit.y+.0025
    changes.append('Observed01 preview showed inherited rigid shoulder armour, hanging red facings and oval block shoes. Replaced them with a reference-specific HBP charcoal V-neck uniform, genuinely continuous soft-knit shoulders/sleeves, pointed white collar, short burgundy/ochre tie, tapered trousers and shaped flat-soled laced Oxford shoes. Narrowed the body/arm bind skeleton and original hand/wand geometry together, without shrinking the actor-specific face.')

def harry():
    skin=material('H_harry_movie_skin',(.62,.40,.29),.63);earmat=material('H_harry_ear_recess',(.43,.25,.18),.75);lip=material('H_harry_natural_lips',(.40,.17,.15),.65);dark=material('H_harry_natural_hair_brow',(.024,.016,.012),.85);ink=material('H_harry_pupil_and_frames',(.009,.011,.014),.43);white=material('H_harry_sclera',(.78,.76,.69),.31);iris=material('H_harry_film_blue_grey_iris',(.09,.17,.20),.30)
    for ob in list(objects()):
        name=ob.name.lower()
        if any(k in name for k in['facial anatomy','nostril','eyelid','dark pupil','radial iris','ear concha','ear helix','recessed sclera','tapered brow','modeled vermilion','oral aperture','scalp','hair','spectacle','lightning scar']):delete(ob)
    harry_uniform()
    # Teenage Daniel Radcliffe proportions are based on the official HBP
    # Great Hall still, not the book illustration archived beside that image.
    sections=[(1.451,.006,.011),(1.458,.029,.033),(1.475,.054,.052),(1.505,.066,.062),(1.539,.076,.066),(1.573,.080,.069),(1.605,.079,.071),(1.638,.075,.068),(1.666,.050,.049),(1.685,.001,.001)]
    def shape(z):
        j=max(0,min(len(sections)-2,next((i for i in range(len(sections)-1)if sections[i][0]<=z<=sections[i+1][0]),len(sections)-2)));t=max(0,min(1,(z-sections[j][0])/(sections[j+1][0]-sections[j][0])));a,b,c,d=[sections[k]for k in[max(0,j-1),j,j+1,min(len(sections)-1,j+2)]]
        return tuple(max(.001,.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t))for k in[1,2])
    def fy(x,z):
        rx,depth=shape(z);base=depth*math.sqrt(max(.000001,1-(x/max(.001,rx))**2));gauss=lambda cx,cz,sx,sz:math.exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)
        base+=.021*gauss(0,1.576,.013,.039)+.018*gauss(0,1.551,.016,.012)+.006*gauss(0,1.482,.030,.016)
        base+=.004*(gauss(-.057,1.550,.022,.023)+gauss(.057,1.550,.022,.023))
        base-=.009*(gauss(-.032,1.587,.024,.012)+gauss(.032,1.587,.024,.012));return base
    verts=[];faces=[];uv=[];rows=84;cols=96
    for i in range(rows+1):
        z=sections[0][0]+(sections[-1][0]-sections[0][0])*i/rows;rx,depth=shape(z)
        for j in range(cols):
            q=j/cols*TAU;x=rx*math.cos(q);y=depth*math.sin(q)
            if math.sin(q)>0:y=fy(x,z)
            verts.append((x,y,z));uv.append((j/cols,i/rows))
    for i in range(rows):
        for j in range(cols):k=i*cols+j;n=i*cols+(j+1)%cols;faces.append((k,n,n+cols,k+cols))
    faces.extend([tuple(range(cols-1,-1,-1)),tuple(rows*cols+j for j in range(cols))]);head=mesh('H Harry individual young-film facial planes',verts,faces,skin,'Head',uv)
    for side in[-1,1]:
        ex=side*.032;ez=1.588;en=fy(ex,ez)-.004
        bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=28,location=(ex,en+.003,ez));cut=bpy.context.object;cut.scale=(.019,.032,.010);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);mod=head.modifiers.new('Actual almond eye aperture','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cut;bpy.context.view_layer.objects.active=head;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True);head.vertex_groups[CTX['prefix']+'Head'].add(list(range(len(head.data.vertices))),1,'REPLACE')
        orb('H natural narrow sclera '+str(side),(ex,en+.004,ez),(.018,.015,.0088),white,'Head',40,22);orb('H blue-grey film iris '+str(side),(ex,en+.0182,ez),(.0051,.0012,.0053),iris,'Head',32,18);orb('H small natural pupil '+str(side),(ex,en+.0191,ez),(.0023,.0008,.0027),ink,'Head',24,16)
        for upper in[-1,1]:
            points=[]
            for k in range(33):q=k/32*math.pi;x=ex+.019*math.cos(q);z=ez+upper*.0093*math.sin(q);points.append((x,max(fy(x,z)+.001,en+.010),z))
            tube('H anatomical attached lid margin '+str(side)+str(upper),points,.0014,skin,'Head',9,1)
        points=[(ex-.022,fy(ex-.022,1.606)+.0015,1.606),(ex-.008,fy(ex-.008,1.612)+.0015,1.612),(ex+.009,fy(ex+.009,1.613)+.0015,1.613),(ex+.023,fy(ex+.023,1.608)+.0015,1.608)];tube('H thick actor-specific brow '+str(side),points,[.001,.0028,.0024,.0007],dark,'Head',10,6)
        orb('H individually folded auricle '+str(side),(side*.079,-.002,1.564),(.012,.012,.023),skin,'Head',32,24);orb('H recessed concha '+str(side),(side*.082,.008,1.563),(.0065,.002,.012),earmat,'Head',24,16);tube('H ear attached helix '+str(side),[(side*(.079+.010*math.cos(k/48*TAU)),.006,1.564+.020*math.sin(k/48*TAU))for k in range(49)],.0023,skin,'Head',9,1)
        # Thin metal rim, bridge and actual side temple. No opaque dark lens.
        tube('H thin round movie spectacle rim '+str(side),[(ex+.025*math.cos(k/64*TAU),.092,1.589+.021*math.sin(k/64*TAU))for k in range(65)],.00095,ink,'Head',9,1);tube('H actual spectacle temple '+str(side),[(side*.057,.092,1.591),(side*.079,.030,1.588),(side*.085,-.011,1.583)],.0009,ink,'Head',8,5)
        # Subtle nostril shadow recessed in the alar wing, not a black sphere.
        orb('H inset nostril '+str(side),(side*.010,fy(side*.010,1.544)+.0004,1.544),(.0027,.0007,.0018),earmat,'Head',24,14)
    tube('H metal bridge over actual nasal root',[(-.009,.092,1.592),(0,.097,1.595),(.009,.092,1.592)],.00095,ink,'Head',9,5)
    mouthZ=1.514
    for upper in[-1,1]:
        pts=[]
        for k in range(41):u=k/40*2-1;x=.027*u;z=mouthZ+upper*.0034*(1-u*u)+(.0014*math.cos(u*math.pi*2)if upper==1 else 0);pts.append((x,fy(x,z)+.0016,z))
        tube('H natural modeled lip '+str(upper),pts,[.0003+.0013*math.sin(k/40*math.pi)for k in range(41)],lip,'Head',10,1)
    tube('H subtle oral aperture',[(x,fy(x,mouthZ)+.0020,mouthZ)for x in[-.027,-.018,-.009,0,.009,.018,.027]],.00055,earmat,'Head',7,3)
    # Scalp follows the actual head profile. Forehead/temple/back heights are
    # different, with closed connected skin under hand-shaped swept clumps.
    hv=[];hf=[];cols=96;rows=28
    for i in range(rows+1):
        t=i/rows
        for j in range(cols):
            q=j/cols*TAU;front=max(0,math.sin(q));back=max(0,-math.sin(q));boundary=1.550+.074*front-.036*back;z=1.692*(1-t)+boundary*t;rx,depth=shape(min(z,1.684));x=(rx+.003)*math.cos(q);y=(depth+.003)*math.sin(q);hv.append((x,y,z+.002*math.sin(q*5)*math.sin(t*math.pi)))
    for i in range(rows):
        for j in range(cols):k=i*cols+j;n=i*cols+(j+1)%cols;hf.append((k,n,n+cols,k+cols))
    mesh('H closed film hair cap conforming to head',hv,hf,dark,'Head')
    def lock(name,points,width):
        pp=[Vector(p)for p in points];vv=[];ff=[];rings=20;cross=10
        for i in range(rings+1):
            t=i/rings;u=t*(len(pp)-1);j=min(len(pp)-2,int(u));v=u-j;p=pp[j].lerp(pp[j+1],v);tangent=(pp[min(j+1,len(pp)-1)]-pp[max(0,j)]).normalized();side=tangent.cross(Vector((0,1,0)))
            if side.length<.01:side=Vector((1,0,0))
            side.normalize();n=tangent.cross(side).normalized();w=max(.00015,width*(.05+.95*math.sin((t*.88+.06)*math.pi))*(1-t)**.65)
            for k in range(cross):q=k/cross*TAU;vv.append(tuple(p+side*w*math.cos(q)+n*w*.17*math.sin(q)))
        for i in range(rings):
            for k in range(cross):a=i*cross+k;b=i*cross+(k+1)%cross;ff.append((a,b,b+cross,a+cross))
        ff.extend([tuple(range(cross-1,-1,-1)),tuple(rings*cross+k for k in range(cross))]);mesh(name,vv,ff,dark,'Head')
    for k in range(3):
        x=-.045+k*.035;top=1.675+.002*math.cos(k*.7);tip=1.631+.006*math.sin(k*1.1);lock('H swept layered movie fringe '+str(k),[(x-.020,-.012,top),(x-.012,.035,top-.010),(x+.004,.058,1.650),(x+.018,.067,tip)],.017)
    for side in[-1,1]:
        for k in range(2):x=side*(.064+.006*k);lock('H attached temple hair '+str(side)+str(k),[(x,-.018,1.655-k*.005),(side*.082,-.005,1.623),(side*.082,.015,1.581+k*.006)],.006)
    cap=next(ob for ob in objects()if'closed film hair cap'in ob.name);solid=cap.modifiers.new('Actual connected hair shell thickness','SOLIDIFY');solid.thickness=.004;solid.offset=-.5;bpy.context.view_layer.objects.active=cap;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
    hairParts=[ob for ob in objects()if any(k in ob.name for k in['closed film hair cap','swept layered movie fringe','attached temple hair'])];hairUnion=union_skin(hairParts,'H Harry connected short layered hair with attached fringe',.0011);hairUnion['hRuntimeTriangleLimit']=11000
    scar=material('H_harry_healed_lightning_scar',(.40,.22,.18),.85);tube('H subtle healed forehead lightning scar',[(-.022,fy(-.022,1.644)+.001,1.644),(-.016,fy(-.016,1.634)+.001,1.634),(-.023,fy(-.023,1.635)+.001,1.635),(-.016,fy(-.016,1.625)+.001,1.625)],.0007,scar,'Head',7,3)
    bpy.data.objects[CTX['row']['mouthSocket']].matrix_world=Matrix.Translation((0,fy(0,mouthZ)+.006,mouthZ))
    # Remove disconnected palm/wrist/finger caps by unioning each real hand
    # independently. Nails stay separate and retain their original bones.
    for side in['L','R']:
        parts=[o for o in objects()if any(k in o.name for k in['wrist and palm skin bridge '+side,'tapered jointed palm '+side,'finger phalanx '+side,'interphalangeal joint '+side])]
        for ob in parts:ob.data.materials.clear();ob.data.materials.append(skin)
        if parts:union=union_skin(parts,'H Harry continuous anatomical hand '+side,.00085);union['hRuntimeTriangleLimit']=6500
    changes.extend(['New teenage Harry-specific jaw/cheek/nose/eye anatomy from the official Half-Blood Prince still, blue-grey film irises, thick brows, modeled ears/natural lips and a subtle healed lightning scar; G generic face replaced.','Closed head-profile scalp and individually authored swept fringe/temple mass replace the prior cap/flow accents. Thin metal rims/temples sit in front of the eyes without opaque lenses.','Actual wrist/palm/finger skin union per hand retains native articulated digit weights and all four native clips; the G costume is replaced with the HBP uniform described above.'])
    changes.append('Observed01 face-preview rework: smooth the jaw/cheek profile interpolation, reduce repeated fringe pieces, close their ends and form one actual connected scalp/fringe/temple hair volume instead of open pointed rows.')
    changes.append('Observed02 actual source-preview rework: extend the knit torso through the hip, author a connected trouser waist/crotch and lower hems onto actual shoes, and widen the upper torso to join both shoulder skins; remove remaining torso/limb gaps. Fringe tips are thinner flattened curves, not capped bars.')
    changes.append('Observed03 preview still showed rounded shoulder caps and high protruding thigh ends. Removed separate shoulder spheres, lowered sleeve anchors into the shoulder line, brought trouser tops below the waist and widened the sweater hem. Removed repeated fringe/temple rows in favour of three sparse swept pieces and two attached side pieces per side.')
    return {'centerNative':[0,.02,1.576],'halfExtentsNative':[.102,.110,.132],'framingBoundsNative':{'min':[-.105,-.09,1.435],'max':[.105,.13,1.707]},'styleClass':'teenage-film-human-HBP-reference','originalLikenessAccepted':False}

def export(layout,row,face):
    bpy.context.view_layer.update();vertex_ao()
    for track in CTX['rig'].animation_data.nla_tracks:track.mute=False
    CTX['rig'].animation_data.action=None;bpy.context.scene.frame_set(0);bpy.context.view_layer.update();lo,hi=bounds(CTX['root'])
    row={**row,'boundsNative':{'min':lo,'max':hi},'height':hi[2]-lo[2],'radius':max(math.hypot(p[0],p[1])for o in objects()for p in[o.matrix_world@v.co for v in o.data.vertices]),'faceProfile':face,'modelChanges':row.get('modelChanges',[])+changes,'visualReviewed':False,'userApproved':False,'remaining':['Actual H front/back/profile/face/day/night and native clip review','Rework after actual source views','Original-work likeness and in-game acceptance pending']}
    used={node.image for ob in objects()for mat in ob.data.materials if mat and mat.use_nodes for node in mat.node_tree.nodes if node.type=='TEX_IMAGE'and node.image};images=[]
    for im in used:
        if im.type!='IMAGE'or not im.has_data:continue
        im.filepath_raw=str(TARGET/'textures'/(re.sub(r'[^A-Za-z0-9_.-]','_',im.name)+'.png'));im.file_format='PNG';im.save();im.pack();images.append({'path':Path(im.filepath_raw).relative_to(ROOT).as_posix(),'width':im.size[0],'height':im.size[1],'bytes':Path(im.filepath_raw).stat().st_size,'colorSpace':im.colorspace_settings.name})
    bpy.ops.outliner.orphans_purge(do_recursive=True);source=TARGET/'editable.blend';bpy.context.scene.render.fps=FPS;bpy.ops.wm.save_as_mainfile(filepath=str(source))
    # The edit source retains the union surface. Only its runtime derivative
    # removes redundant smooth samples, never face, eyelid, lip or hair meshes.
    for ob in objects():
        limit=ob.get('hRuntimeTriangleLimit')
        if limit:
            ob.data.calc_loop_triangles();tri=len(ob.data.loop_triangles)
            if tri>limit:
                mod=ob.modifiers.new('H smooth body runtime derivative','DECIMATE');mod.ratio=limit/tri;bpy.context.view_layer.objects.active=ob;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name)
    buckets={}
    for ob in objects():
        if len(ob.data.materials)==1:buckets.setdefault(ob.data.materials[0].name,[]).append(ob)
    for materialName,obs in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for ob in obs:ob.select_set(True)
        bpy.context.view_layer.objects.active=obs[0]
        if len(obs)>1:bpy.ops.object.join()
        bpy.context.object.name=CTX['root'].name+'__H_'+materialName
    stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
    raw=glb.read_bytes();size=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+size]);tri=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']);assetid='parade-cast-h-'+args.character+'-'+args.revision
    data={'schemaVersion':3,'id':assetid,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'runtimeBytes':len(raw),'characterAssetIds':{row['id']:assetid},'characters':[row],'pbrImages':images,'triangles':tri,'animations':[a['name']for a in g.get('animations',[])],'upstreamSource':layout['source'],'upstreamSourceSha256':layout['sourceSha256'],'upstreamRuntimeSha256':layout['runtimeSha256'],'available':False,'userApproved':False,'runtimeIntegrated':False,'originalLikenessAccepted':False,'reviewStatus':'Independent H character geometry authored and exported; actual source review pending.'}
    write(TARGET/'layout.json',data);write(stage/'layout.json',data);write(TARGET/'model-delta.json',{'id':row['id'],'removed':removed,'changes':changes,'notClaimed':['No original-work acceptance','No game integration','No browser or GPU performance claim']});print('H_EXPORTED',args.character,len(raw),tri,flush=True)

def render():
    started=time.monotonic();layout=json.loads((TARGET/'layout.json').read_text(encoding='utf8'));assert sha(ROOT/layout['source'])==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/layout['source']));row=layout['characters'][0];scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=24;scene.cycles.use_denoising=True;scene.render.resolution_x=840;scene.render.resolution_y=1000;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';scene.view_settings.view_transform='AgX';scene.render.use_persistent_data=True;scene.cycles.device='CPU'
    if args.cpu_preview:
        if args.gpu:raise RuntimeError('CPU previews must not use GPU')
        scene.cycles.samples=4;scene.render.resolution_x=480;scene.render.resolution_y=572;scene.render.threads_mode='FIXED';scene.render.threads=4
    if args.gpu:
        prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
        for device in prefs.devices:device.use=device.type!='CPU'
        scene.cycles.device='GPU'
    rig=bpy.data.objects[row['rig']];rig.animation_data.action=None
    for track in rig.animation_data.nla_tracks:track.mute=True
    for bone in rig.pose.bones:bone.matrix_basis.identity()
    world=bpy.data.worlds.new('H actual-source review environment');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.22,.27,.33,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.50;scene.world=world
    camera=bpy.data.cameras.new('H explicit geometry-framed camera');cam=bpy.data.objects.new(camera.name,camera);scene.collection.objects.link(cam);camera.type='ORTHO';scene.camera=cam
    lights=[]
    for name,power,pos,size,color in[('key',420,(2,3,4),3,(1,.91,.81)),('fill',220,(-2,1,2),3,(.71,.83,1)),('rim',350,(1,-3,3),2.5,(.81,.88,1))]:
        light=bpy.data.lights.new('H '+name,'AREA');ob=bpy.data.objects.new(light.name,light);scene.collection.objects.link(ob);light.energy=power;light.size=size;light.color=color;ob.location=pos;ob.rotation_euler=(Vector((0,0,1))-ob.location).to_track_quat('-Z','Y').to_euler();lights.append(light)
    floor=bpy.data.materials.new('H matte review stage');floor.diffuse_color=(.14,.16,.18,1);bpy.ops.mesh.primitive_plane_add(size=100,location=(0,0,-.012));bpy.context.object.data.materials.append(floor)
    lo,hi=Vector(row['boundsNative']['min']),Vector(row['boundsNative']['max']);center=(lo+hi)/2;span=hi-lo;full=max(span.z*1.14,span.x/0.84*1.15,span.y/0.84*1.15);distance=max(span)*3
    fb=row['faceProfile']['framingBoundsNative'];fl,fh=Vector(fb['min']),Vector(fb['max']);face=(fl+fh)/2;fs=fh-fl;faceScale=max(fs.z*1.10,fs.x/.84*1.12)
    specs={'front':(center+Vector((0,distance,.12)),center,full,'idle',0),'back':(center+Vector((0,-distance,.12)),center,full,'idle',0),'profile':(center+Vector((distance,0,.12)),center,full,'idle',0),'face':(face+Vector((0,distance,.005)),face,faceScale,'idle',0),'night':(center+Vector((distance*.32,distance,.12)),center,full,'idle',0),'greet':(center+Vector((distance*.40,distance,.12)),center,full,'greet',1.05),'walk':(center+Vector((distance*.28,distance,.12)),center,full,'walk',.33)}
    indexFile=TARGET/('cpu-preview-index.json'if args.cpu_preview else'render-index.json')
    previous=json.loads(indexFile.read_text(encoding='utf8'))['records']if indexFile.exists()else[];records=[r for r in previous if r['sourceSha256']==layout['sourceSha256']]
    for view in args.views.split(','):
        if args.max_seconds and time.monotonic()-started>=args.max_seconds:break
        if args.resume and any(r['view']==view and(ROOT/r['path']).exists()and sha(ROOT/r['path'])==r['sha256']for r in records):continue
        position,target,scale,semantic,seconds=specs[view];clipName=row['clips'][semantic];nativeAction=next((strip.action for track in rig.animation_data.nla_tracks for strip in track.strips if track.name==clipName or strip.action.name==clipName),None)
        if nativeAction is None:nativeAction=next((a for a in bpy.data.actions if a.name==clipName or a.name.startswith(clipName+'.')),None)
        if nativeAction is None:raise RuntimeError('Missing actual native source action '+clipName)
        rig.animation_data.action=nativeAction;scene.frame_set(round(seconds*30));bpy.context.view_layer.update();night=view=='night';world.node_tree.nodes['Background'].inputs['Strength'].default_value=.09 if night else .50
        for light,energy in zip(lights,[420,220,350]):light.energy=energy*(.38 if night else 1)
        if night:lights[0].color=(1,.53,.22);lights[1].color=(.22,.40,1)
        else:lights[0].color=(1,.91,.81);lights[1].color=(.71,.83,1)
        cam.location=position;cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();camera.ortho_scale=scale;out=TARGET/(args.character+('-cpu-preview-'if args.cpu_preview else'-')+view+'.png');scene.render.filepath=str(out);bpy.ops.render.render(write_still=True);record={'id':args.character,'view':view,'path':out.relative_to(ROOT).as_posix(),'sha256':sha(out),'sourceSha256':layout['sourceSha256'],'actualBlenderRender':True,'nativeClip':semantic,'nativeTimeSeconds':seconds,'width':scene.render.resolution_x,'height':scene.render.resolution_y,'samples':scene.cycles.samples,'device':'GPU'if args.gpu else'CPU','lowSampleGeometryPreview':args.cpu_preview,'visualApproval':False};records=[r for r in records if r['view']!=view]+[record];write(indexFile,{'scope':'Actual independent H source renders, not game captures or original-work acceptance','records':records})
    print('H_SOURCE_WINDOW_COMPLETE',args.character,len(records),'seconds',round(time.monotonic()-started,2),flush=True)

removed=[];changes=[];TARGET.mkdir(parents=True,exist_ok=True);(TARGET/'textures').mkdir(exist_ok=True)
if args.render_only:render()
else:
    if(TARGET/'editable.blend').exists():raise RuntimeError('Preserve H revisions; choose a new --revision.')
    parent,row=load_parent();DELTA.append({'changes':changes});face={'sally':sally,'dagon':dagon,'harry':harry}[args.character]();export(parent,row,face)
