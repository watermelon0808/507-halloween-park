"""Independent Sally cloth/boot authoring, preserving all frozen F/G parents."""
from pathlib import Path
import argparse,ast,bpy,bmesh,hashlib,json,math,re,sys
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'assets/production/world-v1/cast-detail-g'
P=argparse.ArgumentParser();P.add_argument('--parent',default='art-nightmare-coco-13');P.add_argument('--revision',default='01');P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--only',default='');P.add_argument('--views',default='front,back,profile,face,greet');P.add_argument('--max-seconds',type=float,default=0);P.add_argument('--resume',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TARGET=BASE/('art-sally-wardrobe-'+args.revision);TAU=math.tau;FPS=30
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')

# Reuse verified mesh/UV/skin primitives only, never execute another builder.
names={'empty','material','mesh','orb','tube','loft','panel','box','lathe','repack','circle','merge_runtime','objects','remove','vertex_ao','bounds','render'}
tree=ast.parse((ROOT/'tools/world-v1-build-cast-detail-g.py').read_text(encoding='utf8'))
scope={**globals(),'PARTS':[],'CTX':{},'M':{},'DELTA':[]}
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in names],type_ignores=[]),'verified G low level','exec'),scope)
CTX=scope['CTX'];DELTA=scope['DELTA'];mesh=scope['mesh'];tube=scope['tube'];orb=scope['orb'];loft=scope['loft'];box=scope['box'];material=scope['material'];remove=scope['remove'];objects=scope['objects'];repack=scope['repack']

def fabric(name,rgb,pattern):
    mat=material(name,rgb,.91)
    node=next(n for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and'basecolor'in n.image.name)
    im=node.image;n=im.size[0];u,v=np.meshgrid(np.arange(n)/n,np.arange(n)/n)
    if pattern=='sage':
        stripes=np.abs(np.sin((v*10+u*2.4)*TAU))<.10
        r=np.hypot(u-.46,v-.55);a=np.arctan2(v-.55,u-.46)
        curl=(np.abs(np.sin(r*TAU*5-a*1.35))<.12)&(r<.35)
        ink=stripes|curl
    elif pattern=='rose':
        du=(u*7)%1-.5;dv=(v*8)%1-.5
        ink=(du*du+dv*dv<.030)|((np.abs(du+dv*.4)<.055)&(np.abs(dv)<.20))
    elif pattern=='ochre':
        ink=(np.abs(np.sin((u*4+.23*np.sin(v*TAU*2))*TAU))<.075)&(v>.07)&(v<.94)
    else:
        ink=(np.abs(np.sin((u*6+v*1.2)*TAU))<.045)&(v>.12)&(v<.90)
    pixels=np.array(im.pixels[:],np.float32).reshape(n,n,4)
    dark=np.array((.026,.030,.027))if pattern!='charcoal'else np.array((.20,.21,.18))
    pixels[:,:,:3][ink]=dark;im.pixels.foreach_set(pixels.ravel());repack(node)
    return mat

def skin_patch(name,points,mat,body,back=False):
    tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get());triangles=tessellate_polygon([[Vector(p)for p in points]]);verts=[];faces=[];uv=[];steps=18
    xmin=min(p[0]for p in points);xmax=max(p[0]for p in points);zmin=min(p[2]for p in points);zmax=max(p[2]for p in points)
    def project(p,offset=.0018):
        x=p.x
        for _ in range(24):
            hit,_,_,_=tree.ray_cast(Vector((x,-1 if back else 1,p.z)),Vector((0,1 if back else-1,0)),2)
            if hit is not None:return(hit.x,hit.y+(-offset if back else offset),hit.z)
            x*=.98
        raise RuntimeError('Cloth panel misses dress '+name)
    for tri in triangles:
        a,b,c=[Vector(points[index])for index in tri]if isinstance(tri[0],int)else tri;indices={}
        for i in range(steps+1):
            for j in range(steps+1-i):
                p=a+(b-a)*(i/steps)+(c-a)*(j/steps);p=project(p);indices[i,j]=len(verts);verts.append(p);uv.append(((p[0]-xmin)/max(.01,xmax-xmin),(p[2]-zmin)/max(.01,zmax-zmin)))
        for i in range(steps):
            for j in range(steps-i):
                faces.append((indices[i,j],indices[i+1,j],indices[i,j+1]))
                if i+j<steps-1:faces.append((indices[i+1,j],indices[i+1,j+1],indices[i,j+1]))
    panel=mesh(name,verts,faces,mat,'Spine',uv)
    solid=panel.modifiers.new('Cotton panel edge thickness 1.2 mm','SOLIDIFY');solid.thickness=.0012;solid.offset=0;bpy.context.view_layer.objects.active=panel;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
    return panel,project

def dress():
    for ob in list(objects()):
        n=ob.name.lower()
        if any(s in n for s in['tapered patchwork dress volume','specific fitted','fitted black skirt fabric stripe','g actual fitted panel seam','g sally fitted cloth','g sally folded boat-neck'])or('__g 'not in n and'hair'in n and'crown'in n):remove(ob)
    ochre=fabric('sally_ochre_woven_whorls',(.58,.43,.15),'ochre');rose=fabric('sally_rose_printed_dots',(.48,.20,.27),'rose');sage=fabric('sally_sage_printed_curls',(.20,.34,.25),'sage');charcoal=fabric('sally_charcoal_woven_marks',(.055,.065,.065),'charcoal')
    body=loft('G Sally continuous gravity-folded cotton dress',[(.43,.25,.14,0),(.55,.24,.14,0),(.85,.19,.12,0),(1.10,.19,.12,0),(1.26,.19,.105,0),(1.34,.15,.085,0),(1.38,.058,.045,0)],ochre,'Spine',folds=.018,sides=96)
    for v in body.data.vertices:
        if v.co.z<.51:
            q=math.atan2(v.co.y/.14,v.co.x/.25);v.co.z+=(.010*math.sin(q*5)+.004*math.sin(q*11))*(.51-v.co.z)/.08
    bm=bmesh.new();bm.from_mesh(body.data);caps=[f for f in bm.faces if len(f.verts)>20];bmesh.ops.delete(bm,geom=caps,context='FACES');bm.to_mesh(body.data);bm.free();body.data.update()
    solid=body.modifiers.new('Real cotton dress thickness 1.8 mm','SOLIDIFY');solid.thickness=.0018;solid.offset=-1;bpy.context.view_layer.objects.active=body;bpy.ops.object.modifier_move_up(modifier=solid.name);bpy.ops.object.modifier_apply(modifier=solid.name)
    bpy.context.view_layer.update()
    panels=[
      ('rose chest',[(-.19,.106,1.30),(.06,.127,1.27),(-.07,.14,1.04),(-.20,.12,1.08)],rose,False),
      ('charcoal diagonal',[(.07,.126,1.28),(.20,.105,1.29),(.20,.13,.94),(-.04,.145,1.04)],charcoal,False),
      ('sage graphic skirt',[(-.20,.13,1.06),(.20,.13,.93),(.235,.14,.63),(-.245,.14,.70)],sage,False),
      ('rose irregular hem',[(-.245,.14,.69),(.23,.14,.63),(.248,.13,.445),(-.245,.13,.49)],rose,False),
      ('sage upper back',[(-.15,-.10,1.30),(.17,-.10,1.29),(.19,-.12,1.03),(-.18,-.12,1.08)],sage,True),
      ('rose back diagonal',[(-.18,-.12,1.08),(.07,-.14,1.02),(-.035,-.14,.75),(-.225,-.12,.80)],rose,True),
      ('charcoal back side',[(.07,-.13,1.02),(.19,-.11,.98),(.23,-.12,.67),(-.035,-.14,.75)],charcoal,True),
      ('ochre back hem',[(-.24,-.13,.78),(.23,-.13,.67),(.244,-.12,.46),(-.244,-.12,.455)],ochre,True)]
    stitchVerts=[];stitchFaces=[]
    for name,points,mat,back in panels:
        patch,project=skin_patch('G Sally soft fitted '+name,points,mat,body,back)
        for a,b in zip(points,points[1:]+points[:1]):
            a,b=Vector(a),Vector(b);axis=b-a;perp=Vector((-axis.z,0,axis.x)).normalized();num=max(3,int(axis.length/.013))
            for j in range(num):
                p=a.lerp(b,(j+.5)/num);v0=Vector(project(p-perp*.0035,.0030));v1=Vector(project(p+perp*.0035,.0030));direction=(v1-v0).normalized();side=direction.cross(Vector((0,1,0))).normalized();normal=direction.cross(side).normalized();offset=len(stitchVerts)
                for v in[v0,v1]:
                    for k in range(6):q=k/6*TAU;stitchVerts.append(tuple(v+.00065*(side*math.cos(q)+normal*math.sin(q))))
                for k in range(6):stitchFaces.append((offset+k,offset+(k+1)%6,offset+(k+1)%6+6,offset+k+6))
    mesh('G Sally actual cross-sewn cotton panel joins',stitchVerts,stitchFaces,material('sally_cotton_seam_thread',(.045,.035,.027),.97),'Spine')
    tube('G Sally softly rolled open neckline',[(.058*math.cos(k/80*TAU),.045*math.sin(k/80*TAU),1.38)for k in range(81)],.002,ochre,'Spine',8,1)
    DELTA[-1]['changes'].append('Open draped cotton dress with eight individually UV-authored printed panels on front and back, millimetre thickness and one batched physical cross-stitch mesh. Old 14 mm floating plates and stripe rods removed.')

def footlast(name,x,profiles,mat,bone):
    verts=[];faces=[];cols=36;sections=[]
    for i in range(len(profiles)-1):
        a,b,c,d=[profiles[k]for k in[max(0,i-1),i,i+1,min(len(profiles)-1,i+2)]]
        for j in range(6):
            t=j/6;value=[.5*(2*b[k]+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(-a[k]+3*b[k]-3*c[k]+d[k])*t*t*t)for k in range(4)];value[1]=max(.0005,value[1]);value[2]=max(.006,value[2]);value[3]=max(value[2]+.001,value[3]);sections.append(value)
    sections.append(profiles[-1])
    for n,w,lo,hi in sections:
        for j in range(cols):
            q=j/cols*TAU;z=(lo+hi)/2+(hi-lo)/2*math.sin(q)
            if math.sin(q)<-.65:z=lo
            verts.append((x+w*math.cos(q),n,z))
    for i in range(len(sections)-1):
        for j in range(cols):a=i*cols+j;b=i*cols+(j+1)%cols;faces.append((a,b,b+cols,a+cols))
    faces.extend([tuple(range(cols-1,-1,-1)),tuple((len(sections)-1)*cols+j for j in range(cols))])
    return mesh(name,verts,faces,mat,bone)

def boots():
    for ob in list(objects()):
        if any(s in ob.name.lower()for s in['small black shoe','striped sock','sewn limb seam']):remove(ob)
    leather=material('sally_worn_black_boot_leather',(.025,.023,.022),.53);sole=material('sally_matte_boot_outsole',(.016,.016,.015),.93);lace=material('sally_woven_boot_laces',(.075,.065,.050),.94);metal=material('sally_small_dark_boot_eyelets',(.19,.18,.16),.40)
    metal.node_tree.nodes.get('Principled BSDF').inputs['Metallic'].default_value=.75
    knit=material('sally_actual_striped_cotton_stocking',(.67,.69,.64),.94);node=next(n for n in knit.node_tree.nodes if n.type=='TEX_IMAGE'and'basecolor'in n.image.name);im=node.image;n=im.size[0];arr=np.array(im.pixels[:],np.float32).reshape(n,n,4);u,v=np.meshgrid(np.arange(n)/n,np.arange(n)/n);arr[:,:,:3][(v*6)%1<.24]=(.035,.037,.035);im.pixels.foreach_set(arr.ravel());repack(node)
    for sign,s in[(1,'L'),(-1,'R')]:
        x=sign*.10;bone='Shin_'+s
        leg=next((ob for ob in objects()if('continuous shaped trouser '+s).lower()in ob.name.lower()),None)
        if leg is None:raise RuntimeError('Actual Sally leg skin required for fitted boot/stocking '+s)
        # Match the continuous source skin, including its graded native weights.
        # Nearest single-vertex weights formed visible steps during a walk.
        leg.data.calc_loop_triangles();legTriangles=[tuple(t.vertices)for t in leg.data.loop_triangles]
        legTree=BVHTree.FromPolygons([v.co for v in leg.data.vertices],legTriangles,all_triangles=True)
        def legWeights(point):
            hit,_,index,_=legTree.find_nearest(Vector(point));tri=[leg.data.vertices[i]for i in legTriangles[index]];a,b,c=[v.co for v in tri];u=b-a;v=c-a;w=hit-a
            uu=u.dot(u);uv=u.dot(v);vv=v.dot(v);wu=w.dot(u);wv=w.dot(v);den=uu*vv-uv*uv
            beta=(vv*wu-uv*wv)/den if abs(den)>1e-12 else 0;gamma=(uu*wv-uv*wu)/den if abs(den)>1e-12 else 0;weights=[max(0,1-beta-gamma),max(0,beta),max(0,gamma)];total=sum(weights);out={}
            for vertex,factor in zip(tri,weights):
                for group in vertex.groups:
                    name=leg.vertex_groups[group.group].name
                    if name.startswith('C_sally_')and group.weight>.00001:out[name[len('C_sally_'):]]=out.get(name[len('C_sally_'):],0)+group.weight*factor/total
            return out or{bone:1}
        def dense_profiles(profiles):
            result=[]
            for a,b in zip(profiles,profiles[1:]):
                steps=max(1,math.ceil((b[0]-a[0])/.008))
                for i in range(steps):t=i/steps;result.append(tuple(a[k]*(1-t)+b[k]*t for k in range(4)))
            return result+[profiles[-1]]
        def fit_shell(ob,padding):
            for vtx in ob.data.vertices:
                cn=.04-(vtx.co.z-.10)*.10;direction=Vector((vtx.co.x-x,vtx.co.y-cn,0))
                if direction.length<.001:continue
                direction.normalize();hit,_,_,_=legTree.ray_cast(Vector((x,cn,vtx.co.z))+direction*.18,-direction,.35)
                if hit is not None:vtx.co.x=hit.x+direction.x*padding;vtx.co.y=hit.y+direction.y*padding
            ob.data.update()
        footlast('G Sally shaped boot last toe and heel '+s,x,[(-.045,.010,.030,.095),(-.025,.042,.030,.123),(.035,.048,.030,.115),(.11,.050,.027,.082),(.185,.043,.023,.067),(.225,.022,.021,.049),(.235,.001,.021,.025)],leather,bone)
        footlast('G Sally separate shaped outsole '+s,x,[(-.046,.011,.008,.031),(-.025,.045,.008,.031),(.035,.050,.018,.031),(.11,.052,.010,.029),(.185,.045,.008,.025),(.228,.024,.008,.023),(.239,.001,.012,.022)],sole,bone)
        box('G Sally small boot heel block '+s,(x,-.013,.021),(.064,.060,.026),sole,bone,.004)
        footParts=set(objects())
        shaft=loft('G Sally fitted leather ankle upper '+s,dense_profiles([(.075,.044,.055,.020),(.12,.040,.048,.022),(.18,.035,.041,.025),(.22,.034,.040,.028)]),leather,bone,sides=48)
        for vert in shaft.data.vertices:vert.co.x+=x
        fit_shell(shaft,.006);topCuff=[tuple(v.co)for v in shaft.data.vertices if abs(v.co.z-.22)<.0001]
        bm=bmesh.new();bm.from_mesh(shaft.data);bmesh.ops.delete(bm,geom=[f for f in bm.faces if len(f.verts)>20],context='FACES');bm.to_mesh(shaft.data);bm.free();mod=shaft.modifiers.new('Three millimetre boot upper edge','SOLIDIFY');mod.thickness=.003;mod.offset=-1;bpy.context.view_layer.objects.active=shaft;bpy.ops.object.modifier_move_up(modifier=mod.name);bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.context.view_layer.update();bootTree=BVHTree.FromObject(shaft,bpy.context.evaluated_depsgraph_get())
        def bootfront(px,pz,pad):
            hit,_,_,_=bootTree.ray_cast(Vector((px,1,pz)),Vector((0,-1,0)),2)
            if hit is None:raise RuntimeError('Lace/eyelet misses boot '+s)
            return(px,hit.y+pad,pz)
        for k in range(5):
            z=.115+k*.020
            for side in[-1,1]:scope['circle']('G Sally real metal lace eyelet '+s+str(k)+str(side),bootfront(x+side*.019,z,.0012),.0033,.0033,metal,bone,.0008)
            if k<4:
                for side in[-1,1]:tube('G Sally crossed woven boot lace '+s+str(k)+str(side),[bootfront(x+side*.019,z,.002),bootfront(x,z+.010,.005),bootfront(x-side*.019,z+.020,.002)],.0011,lace,bone,8,3)
        tube('G Sally rounded leather boot cuff '+s,topCuff+[topCuff[0]],.0018,leather,bone,8,1)
        stocking=loft('G Sally thin knitted striped lower stocking '+s,dense_profiles([(.211,.040,.036,.031),(.28,.043,.038,.025),(.37,.046,.041,.014)]),knit,bone,sides=48,weight=legWeights)
        for vert in stocking.data.vertices:vert.co.x+=x
        fit_shell(stocking,.0024);topHem=[tuple(v.co)for v in stocking.data.vertices if abs(v.co.z-.37)<.0001]
        # Re-evaluate copied leg weights at the fitted surface, including the
        # graded knee influence, so walking cannot peel the stocking off.
        for group in list(stocking.vertex_groups):stocking.vertex_groups.remove(group)
        for vtx in stocking.data.vertices:
            for group,w in legWeights(vtx.co).items():vg=stocking.vertex_groups.get('C_sally_'+group)or stocking.vertex_groups.new(name='C_sally_'+group);vg.add([vtx.index],w,'REPLACE')
        tube('G Sally narrow knitted stocking hem '+s,topHem+[topHem[0]],.0012,knit,bone,8,1,legWeights)
        for cloth in set(objects())-footParts:
            for group in list(cloth.vertex_groups):cloth.vertex_groups.remove(group)
            for vertex in cloth.data.vertices:
                for group,w in legWeights(vertex.co).items():vg=cloth.vertex_groups.get('C_sally_'+group)or cloth.vertex_groups.new(name='C_sally_'+group);vg.add([vertex.index],w,'REPLACE')
    DELTA[-1]['changes'].append('Real ankle-boot lasts, leather uppers, distinct outsole/heel, twenty eyelets and crossed woven laces; striped stockings use actual printed/knit PBR, not black tube rings. Old spherical shoes removed.')

def build():
    TARGET.mkdir(parents=True,exist_ok=True);(TARGET/'textures').mkdir(exist_ok=True)
    if(TARGET/'editable.blend').exists():raise RuntimeError('Preserve existing source; increment --revision.')
    upstream=json.loads((BASE/args.parent/'layout.json').read_text(encoding='utf8'));row=next(r for r in upstream['characters']if r['id']=='sally');assert sha(ROOT/upstream['source'])==upstream['sourceSha256']
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
    with bpy.data.libraries.load(str(ROOT/upstream['source']),link=False)as(data,loaded):loaded.objects=list(data.objects)
    root=next(o for o in loaded.objects if o and o.name==row['characterRoot']);keep={root,*root.children_recursive}
    for o in loaded.objects:
        if o in keep:bpy.context.scene.collection.objects.link(o)
    for o in loaded.objects:
        if o and o not in keep:bpy.data.objects.remove(o,do_unlink=True)
    rig=bpy.data.objects[row['rig']];rig.animation_data.action=None
    for track in rig.animation_data.nla_tracks:track.mute=True
    for pb in rig.pose.bones:pb.matrix_basis.identity()
    bpy.context.scene.frame_set(0);bpy.context.view_layer.update();CTX.update(id='sally',root=root,rig=rig,prefix='C_sally_',row=row)
    DELTA.append({'id':'sally','parentSource':upstream['source'],'parentSourceSha256':upstream['sourceSha256'],'removedParts':[],'removedVertices':0,'retargetedVertices':0,'newParts':[],'changes':[],'remaining':['Exact film fabric-pattern tracing','Final hands, boots and native walk contact review','User original-work approval']})
    before=set(o.name for o in objects());dress();boots();bpy.context.view_layer.update();scope['vertex_ao']();DELTA[-1]['newParts']=[o.name for o in objects()if o.name not in before]
    for track in rig.animation_data.nla_tracks:track.mute=False
    bpy.context.scene.render.fps=FPS;bpy.context.scene.frame_set(0);lo,hi=scope['bounds'](root)
    newrow={**row,'height':hi[2]-lo[2],'radius':max(math.hypot(p[0],p[1])for o in objects()for p in[o.matrix_world@v.co for v in o.data.vertices]),'boundsNative':{'min':lo,'max':hi},'modelChanges':row['modelChanges']+DELTA[-1]['changes'],'visualReviewed':False,'userApproved':False,'remaining':DELTA[-1]['remaining']}
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    images={n.image for o in bpy.context.scene.objects if o.type=='MESH'for m in o.data.materials if m and m.use_nodes for n in m.node_tree.nodes if n.type=='TEX_IMAGE'and n.image};files=[]
    for im in images:
        if im.type!='IMAGE'or not im.has_data:continue
        path=TARGET/'textures'/(re.sub(r'[^A-Za-z0-9_.-]','_',im.name)+'.png');im.filepath_raw=str(path);im.file_format='PNG';im.save();im.pack();files.append(path.relative_to(ROOT).as_posix())
    source=TARGET/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));scope['merge_runtime']([root]);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb'
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
    import struct
    raw=glb.read_bytes();size=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+size]);triangles=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']);id='parade-cast-g-sally-wardrobe-'+args.revision
    layout={'schemaVersion':2,'id':id,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'characterAssetIds':[id],'characters':[newrow],'pbrImages':files,'triangles':triangles,'animations':len(g.get('animations',[])),'upstreamSource':upstream['source'],'upstreamSourceSha256':upstream['sourceSha256'],'available':False,'userApproved':False,'runtimeIntegrated':False,'reviewStatus':'Actual authored cloth/boot refinement. Source review and exact film matching pending.'}
    write(TARGET/'layout.json',layout);write(stage/'layout.json',layout);write(TARGET/'model-delta.json',{'characters':DELTA});print('SALLY_WARDROBE_EXPORTED',len(raw),triangles,flush=True)

if args.render_only:scope['render']()
else:build()
