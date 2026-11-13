"""CPU-only common/ride export contracts, derived from actual authored meshes."""
from pathlib import Path
import bpy,math,json,hashlib,struct
from mathutils import Vector,Quaternion

def game(v):return {'x':round(v.x,7),'y':round(v.z,7),'z':round(-v.y,7)}

def runtime_textures(objects,directory):
    directory=Path(directory);directory.mkdir(parents=True,exist_ok=True)
    images={n.image for obj in objects if obj.type=='MESH' for m in obj.data.materials if m and m.use_nodes for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.image};report=[]
    for image in images:
        before=list(image.size);normal='normal' in image.name.lower() or 'nor_gl' in image.name.lower();limit=512 if normal or image.colorspace_settings.name=='Non-Color' else 1024
        if max(before)>limit:
            ratio=limit/max(before);image.scale(max(1,round(before[0]*ratio)),max(1,round(before[1]*ratio)))
            if normal:
                import numpy as np
                a=np.empty(len(image.pixels),dtype=np.float32);image.pixels.foreach_get(a);a=a.reshape((-1,4));n=a[:,:3]*2-1;n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-8);a[:,:3]=(n+1)/2;image.pixels.foreach_set(a.ravel())
        file=directory/(bpy.path.clean_name(image.name)+'.png');image.filepath_raw=str(file);image.file_format='PNG';image.save();copy=bpy.data.images.load(str(file),check_existing=False);copy.colorspace_settings.name=image.colorspace_settings.name;copy.pack()
        for m in bpy.data.materials:
            if m.use_nodes:
                for n in m.node_tree.nodes:
                    if n.type=='TEX_IMAGE' and n.image==image:n.image=copy
        report.append({'image':image.name,'sourceSize':before,'runtimeSize':list(copy.size),'renormalized':normal and max(before)>limit})
    return report

def architecture_physics(k,collection):
    """Solid source pieces, with arch/roof segmentation preserving real holes."""
    structural=['solid pier','outer pier','beneath reveal','spandrel','load-bearing shaft','base and capital','slate courses','rear gable','gable side','gable sill wall','gable above arch','chimney','footing','counter slab','counter front','room back','oak leaf','opened carved leaf','inset glass','side glazing','sliding hatch jamb','glazed pointed upper light','carved stone surround','recessed timber lining','vertical mullion','transom','engaged corner carved reed']
    skip=['ledger','ticket stack','sign','lantern','quatrefoil','bargeboard','scroll','stitched','light','shadowed room']
    count=0
    for obj in collection.all_objects:
        if obj.type!='MESH':continue
        name=obj.name.lower()
        if not any(s in name for s in structural):continue
        if any(s in name for s in skip) and 'upper light'not in name:continue
        points=[obj.matrix_world@v.co for v in obj.data.vertices]
        if 'raised stone footing'in name:
            maxz=max(v.co.z for v in obj.data.vertices);corners=[obj.matrix_world@v.co for v in obj.data.vertices if abs(v.co.z-maxz)<1e-5]
            if len(corners)==4:
                cx=sum(p.x for p in corners)/4;cn=sum(p.y for p in corners)/4;corners.sort(key=lambda p:math.atan2(p.y-cn,p.x-cx));k.surfaces.append({'id':obj.name+' actual interior floor','kind':'walkable-polygon','nativeVertices':[list(p)for p in corners],'gameVertices':[[p.x,p.z,-p.y]for p in corners]})
        if 'overlapping thick slate courses'in name:
            rows={};vertices=list(obj.data.vertices)
            for i in range(0,len(vertices),8):
                part=vertices[i:i+8];key=(round(min(v.co.x for v in part),5),round(max(v.co.x for v in part),5));rows.setdefault(key,[]).extend(obj.matrix_world@v.co for v in part)
            for i,values in enumerate(rows.values()):k.record_solid('authored roof strip '+obj.name+' '+str(i),values);count+=1
        elif any(s in name for s in ['surround','lining','spandrel','above arch','gable side','rear gable']):
            seen=set()
            obj.data.calc_loop_triangles()
            for face in obj.data.loop_triangles:
                values=[points[i]for i in face.vertices];bounds=tuple(round(f(values),5)for axis in range(3)for f in[lambda vv,a=axis:min(v[a]for v in vv),lambda vv,a=axis:max(v[a]for v in vv)])
                if bounds in seen:continue
                seen.add(bounds);k.record_solid('actual arch-wall segment '+obj.name+' '+str(face.index),values);count+=1
        else:k.record_solid('authored structural piece '+obj.name,points);count+=1
    return {'solidPieceBoxes':count,'method':'Source wall/piers/glass pieces; curved reveals by face, slate by real narrow rows. No whole-building boxes.'}

def ride_contract(roots,step=.125):
    scene=bpy.context.scene;basis=Quaternion((1,0,0),-math.pi/2);result={}
    for id,root in roots.items():
        duration=90 if id=='coaster'else 42
        seats=sorted((o for o in root.children_recursive if o.get('role')=='seat_hip_anchor'),key=lambda o:int(o.get('seat_index',0)))
        rows=[{'id':o.name,'index':int(o.get('seat_index',i)),'samples':[]}for i,o in enumerate(seats)]
        sample_frames={round(1+n*step*24,9)for n in range(round(duration/step)+1)};motion_keys=set()
        if id=='coaster':
            for obj in [root]+list(root.children_recursive):
                if not obj.animation_data or not obj.animation_data.action:continue
                for layer in obj.animation_data.action.layers:
                    for strip in layer.strips:
                        for bag in strip.channelbags:
                            for curve in bag.fcurves:
                                if curve.data_path in ['location','rotation_quaternion']:
                                    motion_keys.update(float(k.co.x)for k in curve.keyframe_points if 1<=k.co.x<=1+24*duration)
            if not motion_keys:raise RuntimeError('Coaster source motion keys are missing; do not fall back to a uniform-only pose table')
            sample_frames.update(motion_keys)
        for frame in sorted(sample_frames):
            t=(frame-1)/24;scene.frame_set(math.floor(frame),subframe=frame%1);bpy.context.view_layer.update()
            for obj,row in zip(seats,rows):
                p=obj.matrix_world.translation;q=obj.matrix_world.to_quaternion().normalized();up=q@Vector((0,0,1));forward=q@Vector((0,1,0));rotation=(basis@q@basis.conjugated()).normalized();eye=next((o for o in obj.children if o.get('role')=='eye_anchor'),None)
                row['samples'].append({'time':round(t,9),'position':game(p),'rotation':[round(v,8)for v in[rotation.x,rotation.y,rotation.z,rotation.w]],'eye':game(eye.matrix_world.translation if eye else p+up*.67),'foot':game(p-up*.94),'forward':game(forward),'up':game(up)})
        scene.frame_set(1);bpy.context.view_layer.update();markers=[]
        for obj in root.children_recursive:
            if obj.get('role') in ['entrance','exit']:markers.append({'name':obj.name,'role':obj.get('role'),'position':game(obj.matrix_world.translation)})
        result[id]={'duration':duration,'period':duration,'sampleStep':step,'startFrame':1,'endFrame':1+24*duration,'fps':24,'positionMeaning':'Actual seat hip anchor; foot is avatar root offset .94m along actual up; eye is actual authored eye anchor','seats':rows,'markers':markers,'sourceInterpolation':'Blender evaluated world transform at every .125 second; runtime table interpolation must use quaternion slerp.'}
        if id=='coaster':
            result[id]['sampling']={'kind':'base-grid-plus-source-motion-keys','baseStepSeconds':step,'maximumStepSeconds':step,'sampleCount':len(sample_frames),'nativeMotionKeyTimes':[round((f-1)/24,9)for f in sorted(motion_keys)]}
            result[id]['sourceInterpolation']='Blender evaluated on the .125-second base grid plus every original motion key; nonuniform times preserve speed-curve knots; runtime quaternion slerp.'
    return {'schemaVersion':1,'coordinates':'Game X,H,-N; positions absolute metres; quaternions XYZW; local forward -Z and up +Y','nativeBasis':'C=rotationX(-PI/2); qGame=C*qNative*inverse(C)','rides':result,'status':'authored-derived; authority pose table; browser/visual approval pending'}

def prepare_doors(roots):
    seen=set();count=0
    for obj in roots['ferris'].children_recursive:
        if obj.get('role')!='door_hinge':continue
        for child in obj.children_recursive:
            if child.type=='MESH'and child.data.as_pointer()not in seen:
                from mathutils import Matrix
                child.data.transform(Matrix.Diagonal((.45/.34,1,1,1)));seen.add(child.data.as_pointer())
        before={child:child.matrix_world.copy()for child in obj.children};obj.location.x-=.45;bpy.context.view_layer.update()
        for child,matrix in before.items():child.matrix_world=matrix
        obj['boarding_clear_width']=.83;obj['open_angle']=-1.8;count+=1
    return {'ferrisSideHinges':count,'clearDoorWidth':.83,'method':'Same closed leaf geometry except widened opening; pivot moved to actual left stile without moving closed leaf.'}

def attach_boarding(contract,roots):
    def v(p):return game(Vector(p))
    for id,root in roots.items():
        ride=contract['rides'][id];markers=ride['markers'];entrance=next(m['position']for m in markers if m['role']=='entrance');exit=next(m['position']for m in markers if m['role']=='exit');paths={}
        if id=='ferris':
            p=root.matrix_world.translation;points=[(p.x-1,p.y-11.4,p.z),(p.x,p.y-11.4,p.z)]+[(p.x,p.y-10.72+i*.36,p.z+(i+1)*.24)for i in range(13)]+[(p.x,p.y-3.2,p.z+3.12),(p.x,p.y-2.02,p.z+3.12),(p.x,p.y-1.55,p.z+3.12)]
            paths['0']=[v(q)for q in points];boardable=[0]
        elif id=='carousel':
            p=root.matrix_world.translation;start=[(p.x,p.y-8.6,p.z)]+[(p.x,p.y-8.15+i*.37,p.z+(i+1)*1.03/4)for i in range(4)]+[(p.x,p.y-5.6,p.z+1.03)]
            for row in ride['seats']:
                foot=row['samples'][0]['foot'];fx,fn=foot['x']-p.x,-foot['z']-p.y;angle=math.atan2(fn,fx);delta=(angle+math.pi/2+math.pi)%math.tau-math.pi;arc=[(p.x+5.6*math.cos(-math.pi/2+delta*i/12),p.y+5.6*math.sin(-math.pi/2+delta*i/12),p.z+1.03)for i in range(1,13)];end=(p.x+fx,p.y+fn,p.z+1.03);paths[str(row['index'])]=[v(q)for q in start+arc+[end]]
            boardable=list(range(8))
        elif id=='pirate':
            p=root.matrix_world.translation;start=[(p.x-1.4,p.y-8.3,p.z)]+[(p.x-1.4,p.y-7.48+i*.34,p.z+(i+1)*.235)for i in range(12)]
            for row in ride['seats']:
                foot=row['samples'][0]['foot'];x=foot['x'];paths[str(row['index'])]=[v(q)for q in start+[(x,p.y-2.15,p.z+2.83),(x,p.y-1.40,p.z+3.48),(x,p.y-.88,p.z+3.1),(x,p.y-.75,p.z+2.82)]]
            boardable=list(range(8))
        else:
            start=[(-206.5,227,5),(-200,235,4.95),(-194,239.4,4.95)]+[(-194,239.75+i*7.5/24,4.95+(i+1)*(9.145-4.95)/24)for i in range(24)]+[(-194,247.6,9.145),(-185.8,247.6,9.145)]
            scene=bpy.context.scene;scene.frame_set(1);bpy.context.view_layer.update()
            for index in[0,1]:
                seat=next(o for o in root.children_recursive if o.get('role')=='seat_hip_anchor'and o.get('seat_index')==index);car=seat.parent;entry=car.matrix_world@Vector((-1.18,-.10,.145));aisle=car.matrix_world@Vector((-.45,-.10,.145));paths[str(index)]=[v(q)for q in start]+[game(entry),game(aisle)]
            boardable=[0,1]
        ride['boarding']={'entrance':entrance,'exit':exit,'path':paths[str(boardable[0])],'paths':paths,'exitPath':list(reversed(paths[str(boardable[0])])),'boardableSeatIndices':boardable,'mountSeconds':.8,'pathEndsBeforeSeatedBlend':True,'seatedTargets':'Each seat.samples[0].foot; do not fly to unlisted high/remote seats.'}

def ride_static_surfaces(roots):
    result={}
    for id,root in roots.items():
        surfaces=[];boxes=[]
        for obj in root.children_recursive:
            if obj.type!='MESH':continue
            p=obj.parent;dynamic=False
            while p and p!=root:
                if p.animation_data:dynamic=True;break
                p=p.parent
            if dynamic:continue
            name=obj.name.lower();points=[obj.matrix_world@v.co for v in obj.data.vertices]
            is_floor=any(s in name for s in ['loading_platform','boarding_landing','entry_steps','boarding_steps','covered station platform','true station access tread','connecting gangway'])
            if is_floor:
                top=max(v.co.z for v in obj.data.vertices);corners=[obj.matrix_world@v.co for v in obj.data.vertices if abs(v.co.z-top)<1e-5]
                if len(corners)==4:
                    cx=sum(v.x for v in corners)/4;cn=sum(v.y for v in corners)/4;corners.sort(key=lambda v:math.atan2(v.y-cn,v.x-cx));surfaces.append({'id':obj.name,'kind':'walkable-polygon','gameVertices':[[v.x,v.z,-v.y]for v in corners]})
            if is_floor or any(s in name for s in ['concrete pier footing','anchor','station canopy column']):
                boxes.append({'id':'ride:'+id+':'+obj.name,'minX':min(v.x for v in points),'maxX':max(v.x for v in points),'minY':min(v.z for v in points),'maxY':max(v.z for v in points),'minZ':-max(v.y for v in points),'maxZ':-min(v.y for v in points)})
        result[id]={'walkSurfaces':surfaces,'staticColliders':boxes,'scope':'Platforms, real treads, foundations and station columns. Dynamic vehicle geometry excluded from walking blockers.'}
    return result

def gltf_animation_timing(path):
    data=Path(path).read_bytes();size=struct.unpack_from('<I',data,12)[0];g=json.loads(data[20:20+size]);clips=[]
    for clip in g.get('animations',[]):
        accessors=[g['accessors'][s['input']]for s in clip['samplers']];clips.append({'name':clip['name'],'channels':len(clip['channels']),'start':min(a['min'][0]for a in accessors),'end':max(a['max'][0]for a in accessors)})
    hinges=[];axes={'X':[1,0,0],'Y':[0,0,-1],'Z':[0,1,0]}
    for node in g.get('nodes',[]):
        extra=node.get('extras',{});role=extra.get('role')
        if role not in['door_hinge','safety_bar_hinge']:continue
        axis=extra.get('hinge_axis',extra.get('axis','Z'));kind='door'if role=='door_hinge'else'bar';angle=-1.8 if kind=='door'else(1.15 if axis=='Y'else -1.25)
        hinges.append({'name':node['name'],'kind':kind,'axis':axes[axis],'closedRotation':node.get('rotation',[0,0,0,1]),'closedTranslation':node.get('translation',[0,0,0]),'openAngle':angle,'nativeAxis':axis,'verifiedFromActualGltfNode':True})
    return {'clips':clips,'start':min((c['start']for c in clips),default=0),'end':max((c['end']for c in clips),default=0),'slideToZero':True,'hinges':hinges}
