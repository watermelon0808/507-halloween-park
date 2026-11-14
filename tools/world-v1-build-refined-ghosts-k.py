"""Original closed-volume white ghost family; independent K source and morphs.

CPU authoring: -- --build. Source review rendering needs a separate root GPU
window: -- --render --gpu --max-seconds 35. Never writes the frozen J assets.
"""
from pathlib import Path
import argparse,bpy,bmesh,hashlib,json,math,struct,sys,time
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/ghost-refinement-k/pearl-01'
P=argparse.ArgumentParser();P.add_argument('--build',action='store_true');P.add_argument('--render',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--revision',default='pearl-04');P.add_argument('--max-seconds',type=float,default=35);P.add_argument('--views',default='hero-idle-front,hero-rush-side,hero-turn-threequarter,family-day');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[]);assert args.revision.startswith('pearl-');OUT=OUT.parent/args.revision;START=time.monotonic()
read=lambda p:json.loads(Path(p).read_text(encoding='utf8'));sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest();write=lambda p,v:Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
MORPHS=['RushTail','TurnLeft','TurnRight','BrakeBounce','BreathAndHands']
SPECS=[
 {'id':'veil','height':2.65,'width':.93,'depth':.94,'curl':1,'arms':.22,'crown':0,'expression':'quiet small smile'},
 {'id':'lantern-warden','height':2.44,'width':1.06,'depth':1.03,'curl':-.8,'arms':.26,'crown':0,'expression':'gentle round gaze'},
 {'id':'paper-mask','height':2.50,'width':.96,'depth':.92,'curl':-.5,'arms':.20,'crown':0,'expression':'narrow soft eyes'},
 {'id':'antler','height':2.78,'width':.91,'depth':.95,'curl':.8,'arms':.21,'crown':.06,'expression':'tall shy gaze'},
 {'id':'tide','height':2.42,'width':1.07,'depth':1.01,'curl':-1,'arms':.29,'crown':0,'expression':'wide calm smile'},
 {'id':'ash','height':2.34,'width':.96,'depth':.96,'curl':.65,'arms':.19,'crown':0,'expression':'small reserved smile'},
 {'id':'bell','height':2.58,'width':1.02,'depth':1.00,'curl':-.85,'arms':.24,'crown':.025,'expression':'rounded friendly gaze'},
 {'id':'wisp','height':2.12,'width':.88,'depth':.90,'curl':1,'arms':.18,'crown':0,'expression':'small lively smile'},
 {'id':'pearl-guide','height':2.44,'width':1,'depth':1,'curl':.85,'arms':.25,'crown':0,'expression':'calm guide smile'},
]
PROFILE=[(0,0,0,.34,-.05),(.12,.045,.03,.29,-.06),(.30,.095,.065,.20,-.04),(.58,.16,.11,.10,-.025),(.88,.23,.165,.02,0),(1.15,.30,.22,0,0),(1.36,.34,.245,0,0),(1.52,.30,.245,0,0),(1.72,.43,.35,0,0),(1.98,.50,.405,0,0),(2.25,.45,.37,0,0),(2.45,.28,.235,0,0),(2.55,0,0,0,0)]

def smooth(x):x=max(0,min(1,x));return x*x*(3-2*x)
def profile(z):
    i=next((i for i in range(len(PROFILE)-1)if z<=PROFILE[i+1][0]),len(PROFILE)-2);a,b=PROFILE[i:i+2];h=b[0]-a[0];t=max(0,min(1,(z-a[0])/h));result=[]
    for q in range(1,5):
        def slope(j):
            if j==0:return (PROFILE[1][q]-PROFILE[0][q])/(PROFILE[1][0]-PROFILE[0][0])
            if j==len(PROFILE)-1:return (PROFILE[j][q]-PROFILE[j-1][q])/(PROFILE[j][0]-PROFILE[j-1][0])
            left=(PROFILE[j][q]-PROFILE[j-1][q])/(PROFILE[j][0]-PROFILE[j-1][0]);right=(PROFILE[j+1][q]-PROFILE[j][q])/(PROFILE[j+1][0]-PROFILE[j][0]);return 2*left*right/(left+right)if left*right>0 else 0
        result.append((2*t**3-3*t*t+1)*a[q]+(t**3-2*t*t+t)*h*slope(i)+(-2*t**3+3*t*t)*b[q]+(t**3-t*t)*h*slope(i+1))
    return result

def material(name,color,alpha,rough,emission=0):
    m=bpy.data.materials.new(name);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Alpha'].default_value=alpha;bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=0;bs.inputs['IOR'].default_value=1.18;bs.inputs['Specular IOR Level'].default_value=.16;bs.inputs['Emission Color'].default_value=(*color,1);bs.inputs['Emission Strength'].default_value=emission;m.diffuse_color=(*color,alpha);m.surface_render_method='DITHERED';m.use_transparent_shadow=False;return m

def unlit_material(name,color,alpha,vertex=False):
    # Blender's native glTF unlit/light-path pattern. Only camera rays receive
    # this low-contrast color; this surface never illuminates its neighbours.
    m=bpy.data.materials.new(name);m.use_nodes=True;m.node_tree.nodes.clear();nodes=m.node_tree.nodes;links=m.node_tree.links
    output=nodes.new('ShaderNodeOutputMaterial');transparent=nodes.new('ShaderNodeBsdfTransparent');emission=nodes.new('ShaderNodeEmission');emission.inputs['Strength'].default_value=1
    if vertex:
        colorNode=nodes.new('ShaderNodeVertexColor');colorNode.layer_name='GhostVeil';links.new(colorNode.outputs['Color'],emission.inputs['Color']);multiply=nodes.new('ShaderNodeMath');multiply.operation='MULTIPLY';multiply.inputs[1].default_value=alpha;links.new(colorNode.outputs['Alpha'],multiply.inputs[0]);alphaSocket=multiply.outputs[0]
    else:
        emission.inputs['Color'].default_value=(*color,1);value=nodes.new('ShaderNodeValue');value.outputs[0].default_value=alpha;alphaSocket=value.outputs[0]
    lightpath=nodes.new('ShaderNodeLightPath');cameraOnly=nodes.new('ShaderNodeMixShader');links.new(lightpath.outputs['Is Camera Ray'],cameraOnly.inputs[0]);links.new(transparent.outputs[0],cameraOnly.inputs[1]);links.new(emission.outputs[0],cameraOnly.inputs[2]);veil=nodes.new('ShaderNodeMixShader');links.new(alphaSocket,veil.inputs[0]);links.new(transparent.outputs[0],veil.inputs[1]);links.new(cameraOnly.outputs[0],veil.inputs[2]);links.new(veil.outputs[0],output.inputs['Surface']);m.diffuse_color=(*color,alpha);m.surface_render_method='DITHERED';m.use_transparent_shadow=False;m['ghostUnlitVolume']=True;return m

def make_body(spec,mat,name):
    vertices=[];faces=[];rows=64;sides=80;scale=spec['height']/2.55
    for row in range(rows):
        z=.025+(2.55-.05)*row/(rows-1);rx,rn,cx,cn=profile(z)
        for j in range(sides):
            a=j/sides*math.tau;cs=math.cos(a);arm=spec['arms']*math.exp(-((z-1.36)/.17)**2)*abs(cs)**16
            crown=spec['crown']*math.exp(-((z-2.37)/.10)**2)*abs(cs)**12
            vertices.append(((cx*spec['curl']+rx*cs+math.copysign(arm+crown,cs))*spec['width'],(cn+rn*math.sin(a))*spec['depth'],z*scale))
    for row in range(rows-1):
        for j in range(sides):a=row*sides+j;b=row*sides+(j+1)%sides;faces.append((a,b,b+sides,a+sides))
    bottom=len(vertices);vertices.append((PROFILE[0][3]*spec['curl']*spec['width'],PROFILE[0][4]*spec['depth'],0));top=len(vertices);vertices.append((0,0,spec['height']))
    for j in range(sides):faces.append((bottom,(j+1)%sides,j));faces.append((top,(rows-1)*sides+j,(rows-1)*sides+(j+1)%sides))
    mesh=bpy.data.meshes.new(name+' closed smooth surface');mesh.from_pydata(vertices,[],faces);mesh.update();bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);bm.free();obj=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(obj);mesh.materials.append(mat)
    for p in mesh.polygons:p.use_smooth=True
    colors=mesh.color_attributes.new(name='GhostVeil',type='FLOAT_COLOR',domain='POINT')
    for v,c in zip(mesh.vertices,colors.data):c.color=(.70,.75,.81,.10+.90*smooth(v.co.z/(spec['height']*.48)))
    mesh.color_attributes.active_color=colors
    basis=obj.shape_key_add(name='Basis',from_mix=False);basis.value=0;headStart=1.60*scale;tailAnchor=1.36*scale
    for name in MORPHS:
        key=obj.shape_key_add(name=name,from_mix=False);key.value=0
        for i,v in enumerate(key.data):
            p=mesh.vertices[i].co;u=max(0,1-p.z/tailAnchor);w=smooth(u)**1.35
            if name=='RushTail':v.co.y-=1.65*scale*w;v.co.z+=.18*scale*w;v.co.x-=PROFILE[0][3]*spec['curl']*spec['width']*.35*w
            elif name=='TurnLeft':v.co.x-=.72*scale*w;v.co.y-=.16*scale*w
            elif name=='TurnRight':v.co.x+=.72*scale*w;v.co.y-=.16*scale*w
            elif name=='BrakeBounce':v.co.y+=.40*scale*w;v.co.z-=.05*scale*w;v.co.x+=.08*scale*w
            elif name=='BreathAndHands':
                band=math.exp(-((p.z/scale-1.32)/.20)**2);v.co.x*=1+.018*band;v.co.y*=1+.022*band;v.co.z+=.055*scale*band*smooth((abs(p.x)-.25)/.3)
            if p.z>=headStart:v.co=p
        assert key.value==0
    obj['runtime_cast_shadow']=False;obj['runtime_camera_occluder']=False;obj['ghost_tail_anchor_y']=tailAnchor;obj['ghost_fixed_head_start_y']=headStart
    return obj

def sphere(name,location,scale,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,location=location);o=bpy.context.object;o.name=name;o.scale=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(mat)
    for p in o.data.polygons:p.use_smooth=True
    return o

def make_face(spec,mat,name):
    scale=spec['height']/2.55;objects=[];faceZ=1.99;rx,rn,cx,cn=profile(faceZ);wide=.145*spec['width']
    for side in[-1,1]:
        x=side*wide;depth=(cn+rn*math.sqrt(max(0,1-(x/(rx*spec['width']))**2)))*spec['depth'];objects.append(sphere(name+' actual dark eye '+str(side),(x,depth+.009,faceZ*scale),(.065*spec['width'],.022,.102*scale),mat))
    curve=bpy.data.curves.new(name+' rounded small smile','CURVE');curve.dimensions='3D';curve.bevel_depth=.011;curve.bevel_resolution=2;spline=curve.splines.new('POLY');spline.points.add(16)
    for i,p in enumerate(spline.points):
        x=-.105+.21*i/16;z=1.79-.045*(1-(x/.105)**2);rr,nn,xx,yy=profile(z);depth=(yy+nn*math.sqrt(max(0,1-(x/(rr*spec['width']))**2)))*spec['depth'];p.co=(x*spec['width'],depth+.012,z*scale,1)
    smile=bpy.data.objects.new(name+' physical smile',curve);bpy.context.scene.collection.objects.link(smile);curve.materials.append(mat);bpy.ops.object.select_all(action='DESELECT');smile.select_set(True);bpy.context.view_layer.objects.active=smile;bpy.ops.object.convert(target='MESH');objects.append(bpy.context.object)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0];bpy.ops.object.join();obj=bpy.context.object;obj.name=name;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True);obj['runtime_cast_shadow']=False;obj['runtime_camera_occluder']=False;return obj

def export(roots,target):
    bpy.ops.object.select_all(action='DESELECT');positions={r:r.location.copy()for r in roots}
    for root in roots:
        root.location=(0,0,0);root.select_set(True)
        for child in root.children:child.select_set(True)
    bpy.context.view_layer.update();bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,export_animations=False,export_morph=True,export_morph_normal=True,export_vertex_color='ACTIVE',export_cameras=False,export_lights=False)
    for root,p in positions.items():root.location=p
    raw=target.read_bytes();n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);return{'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'bytes':len(raw),'triangles':sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']),'meshCount':len(g['meshes']),'morphMeshCount':sum(any(p.get('targets')for p in m['primitives'])for m in g['meshes'])}

def build():
    OUT.mkdir(parents=True,exist_ok=True);assert not(OUT/'editable.blend').exists(),'Independent version only; never overwrite a candidate source';bpy.ops.wm.read_factory_settings(use_empty=True);bpy.context.preferences.filepaths.save_version=0
    white=unlit_material('GHOST_K_soft_milk_white_unlit',(.70,.75,.81),.46,True);face=unlit_material('GHOST_K_dark_matte_features_unlit',(.018,.026,.040),.82)
    roots=[];defs=[];audit=[]
    for index,spec in enumerate(SPECS):
        prefix='WHITE_SPIRIT_K'if spec['id']=='pearl-guide'else'SPIRIT_'+spec['id'];root=bpy.data.objects.new(prefix+'_ROOT',None);bpy.context.scene.collection.objects.link(root);root['runtime_no_batch']=True;root['original_design']='Original friendly white park apparition, actual closed volume, no copied franchise model.'
        body=make_body(spec,white,prefix+'_BODY');features=make_face(spec,face,prefix+'_EYES')
        for o in[body,features]:o.parent=root;o['runtime_no_batch']=True;o['ghost_refinement_k']=True
        root.location=((index%3)*3.5,(index//3)*3.5,0);roots.append(root)
        defs.append({'id':spec['id'],'root':root.name,'bodyNode':body.name,'faceNode':features.name,'meshes':[body.name,features.name],'height':spec['height'],'tailAnchorY':spec['height']/2.55*1.36,'fixedHeadStartY':spec['height']/2.55*1.60,'morphNames':MORPHS,'forwardAxis':'-Z','morphMode':'authored-white-tail-v2','silhouette':spec,'materialPolicy':{'bodyAlpha':.46,'bodyEmission':0,'faceEmission':0,'nativeUnlit':True,'noPointLights':True}})
        bm=bmesh.new();bm.from_mesh(body.data);boundary=sum(e.is_boundary for e in bm.edges);volume=bm.calc_volume(signed=True);bm.free();head=[v.index for v in body.data.vertices if v.co.z>=defs[-1]['fixedHeadStartY']];maxHead=max((abs(k.data[i].co[j]-body.data.vertices[i].co[j])for k in body.data.shape_keys.key_blocks[1:]for i in head for j in range(3)),default=0);assert boundary==0 and volume>0 and maxHead==0
        maxima={k.name:max((k.data[i].co-body.data.vertices[i].co).length for i in range(len(body.data.vertices)))for k in body.data.shape_keys.key_blocks[1:]};limits={'RushTail':1.85,'TurnLeft':.85,'TurnRight':.85,'BrakeBounce':.50,'BreathAndHands':.08}
        for name,value in maxima.items():assert value<=limits[name]*spec['height']/2.55,(spec['id'],name,value)
        assert all(k.value==0 for k in body.data.shape_keys.key_blocks)
        audit.append({'id':spec['id'],'bodyVertices':len(body.data.vertices),'bodyPolygons':len(body.data.polygons),'boundaryEdges':boundary,'signedVolume':volume,'rigidHeadVertices':len(head),'maxRigidHeadMorphDelta':maxHead,'independentBasisMorphs':True,'idleWeightsAllZero':True,'maxTargetDisplacement':maxima,'morphTargets':MORPHS,'faceFollowsRigidRoot':True})
    source=OUT/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True);sourceSHA=sha(source)
    eight=export(roots[:8],OUT/'spirits-refined-k.glb');guide=export(roots[8:],OUT/'white-guide-refined-k.glb')
    layout={'schemaVersion':1,'id':'ghost-refinement-k-'+args.revision,'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sourceSHA,'compressedBlend':True,'compressedSourceMagic':source.read_bytes()[:4].hex(),'sourceEditorRootsArrangedInGrid':True,'exportedRootsAtOrigin':True,'forwardAxis':'-Z','templates':defs[:8],'guide':{'template':defs[8],**guide},**eight,'drawBatches':18,'sourceAudit':audit,'materialPolicy':{'sourceBodyAlpha':.46,'bodyEmission':0,'faceEmission':0,'nativeUnlit':True,'vertexAlphaTailFade':True,'runtimeTransparency':'BLEND; FrontSide; depthWrite false; no alphaHash; view-normal soft rim in candidate shader','runtimeFacePolicy':'dark matte 3D features; hide back-facing features in candidate shader'},'colliders':[],'lightMarkers':[],'runtimeIntegrated':False,'userApproved':False,'rendered':[],'credits':['Original Blender-authored closed 3D white ghost family and five native shape keys; no external model, image, font, or generated bitmap.'],'status':'CPU authored independent source and native GLB morphs; GPU source views and local runtime validation pending'}
    write(OUT/'layout.json',layout);print('GHOST_K_CPU_AUTHORED',json.dumps({'sourceBytes':source.stat().st_size,'bodyAndFaceMeshes':eight['meshCount']+guide['meshCount'],'triangles':eight['triangles']+guide['triangles'],'morphMeshCount':eight['morphMeshCount']+guide['morphMeshCount'],'seconds':time.monotonic()-START}),flush=True)

def render():
    l=read(OUT/'layout.json');assert sha(ROOT/l['source'])==l['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=16;scene.cycles.use_denoising=True;scene.render.resolution_x=960;scene.render.resolution_y=760;scene.render.resolution_percentage=100;scene.render.use_persistent_data=True
    if args.gpu:
        prefs=bpy.context.preferences.addons['cycles'].preferences;prefs.compute_device_type='OPTIX';prefs.get_devices()
        for device in prefs.devices:device.use=device.type!='CPU'
        scene.cycles.device='GPU'
    world=bpy.data.worlds.new('K geometry-only source review');world.use_nodes=True;world.node_tree.nodes['Background'].inputs['Color'].default_value=(.08,.12,.20,1);world.node_tree.nodes['Background'].inputs['Strength'].default_value=.45;scene.world=world
    for name,p,energy,size in [('large soft key',(2.5,4,5),260,5),('quiet side fill',(-3,-1,3),140,4)]:
        data=bpy.data.lights.new(name,'AREA');data.energy=energy;data.shape='DISK';data.size=size;o=bpy.data.objects.new(name,data);scene.collection.objects.link(o);o.location=p;o.rotation_euler=(Vector((0,0,1.4))-o.location).to_track_quat('-Z','Y').to_euler()
    data=bpy.data.cameras.new('K body and trailing-tail review');camera=bpy.data.objects.new(data.name,data);scene.collection.objects.link(camera);scene.camera=camera;data.type='ORTHO';data.ortho_scale=3.9
    hero=bpy.data.objects['WHITE_SPIRIT_K_ROOT'];hero.location=(0,0,0)
    def visibility(root,visible):
        root.hide_render=not visible
        for child in root.children_recursive:child.hide_render=not visible
    for spec in l['templates']:visibility(bpy.data.objects[spec['root']],False)
    hero.hide_render=False;body=bpy.data.objects[l['guide']['template']['bodyNode']]
    # Review-only node equivalent of the candidate's view-normal alpha/color.
    # Native GLB remains KHR_materials_unlit + COLOR_0; the runtime helper owns
    # this normal-dependent softening. No review node is saved to editable.blend.
    m=body.data.materials[0];nodes=m.node_tree.nodes;links=m.node_tree.links
    geometry=nodes.new('ShaderNodeNewGeometry');dot=nodes.new('ShaderNodeVectorMath');dot.operation='DOT_PRODUCT';links.new(geometry.outputs['Normal'],dot.inputs[0]);links.new(geometry.outputs['Incoming'],dot.inputs[1]);absolute=nodes.new('ShaderNodeMath');absolute.operation='ABSOLUTE';links.new(dot.outputs['Value'],absolute.inputs[0]);power=nodes.new('ShaderNodeMath');power.operation='POWER';power.inputs[1].default_value=.38;links.new(absolute.outputs[0],power.inputs[0]);front=nodes.new('ShaderNodeMath');front.operation='SUBTRACT';front.inputs[0].default_value=1;links.new(geometry.outputs['Backfacing'],front.inputs[1]);fade=nodes.new('ShaderNodeMath');fade.operation='MULTIPLY';links.new(power.outputs[0],fade.inputs[0]);links.new(front.outputs[0],fade.inputs[1]);veil=next(n for n in nodes if n.type=='MIX_SHADER' and n.outputs[0].is_linked and any(x.to_node.type=='OUTPUT_MATERIAL' for x in n.outputs[0].links));oldAlpha=veil.inputs[0].links[0].from_socket;final=nodes.new('ShaderNodeMath');final.operation='MULTIPLY';links.new(oldAlpha,final.inputs[0]);links.new(fade.outputs[0],final.inputs[1]);links.new(final.outputs[0],veil.inputs[0]);emission=next(n for n in nodes if n.type=='EMISSION');oldColor=emission.inputs['Color'].links[0].from_socket;shade=nodes.new('ShaderNodeMath');shade.operation='MULTIPLY_ADD';shade.inputs[1].default_value=.18;shade.inputs[2].default_value=.82;links.new(absolute.outputs[0],shade.inputs[0]);multiply=nodes.new('ShaderNodeMixRGB');multiply.blend_type='MULTIPLY';multiply.inputs[0].default_value=1;links.new(oldColor,multiply.inputs[1]);links.new(shade.outputs[0],multiply.inputs[2]);links.new(multiply.outputs[0],emission.inputs['Color'])
    # Real geometry behind the subject makes authored transparency inspectable.
    backdrop=material('K_REVIEW_ONLY_muted_grid',(.12,.22,.30),1,.8)
    for x in[-1.5,-.75,0,.75,1.5]:
        bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-1.35,1.4));o=bpy.context.object;o.name='K_REVIEW_ONLY_background_column';o.scale=(.025,.05,1.8);o.data.materials.append(backdrop)
    for view,pos,target,morphs in [('hero-idle-front',(3,6,2.8),(0,0,1.25),{}),('hero-rush-side',(5,1.5,2.8),(0,-.5,1.35),{'RushTail':1}),('hero-turn-threequarter',(3,6,2.8),(-.15,-.3,1.25),{'RushTail':.7,'TurnLeft':.9}),('family-day',(3.5,15,10),(3.5,3.5,1.2),{}),('hero-street-context',(10,83,7.5),(-2,78,7.3),{})]:
        if view not in args.views.split(','):continue
        if time.monotonic()-START>args.max_seconds:break
        for key in body.data.shape_keys.key_blocks:key.value=morphs.get(key.name,0)
        if view=='family-day':
            for spec in l['templates']:visibility(bpy.data.objects[spec['root']],True)
            hero.location=(7,7,0);data.ortho_scale=13
        if view=='hero-street-context':
            # Exact authored J street geometry, appended read-only. This is a
            # source context composition, never a native runtime screenshot.
            contextSources=[('assets/production/world-v1/shops-h2/five-05/editable-tower-uv-conserved.blend',None),('assets/production/world-v1/shops-h2/five-03/legacy-common/editable.blend',['Entry promenade'])]
            before=set(bpy.data.objects)
            for path,names in contextSources:
                with bpy.data.libraries.load(str(ROOT/path),link=False)as(src,dst):dst.objects=list(names) if names else list(src.objects)
                for o in dst.objects:
                    if o and not o.users_collection:scene.collection.objects.link(o)
            appended=[o for o in bpy.data.objects if o not in before]
            for o in appended:
                if o.type=='LIGHT':o.hide_render=True
            for o in scene.objects:
                if o.name.startswith('K_REVIEW_ONLY_background_column'):o.hide_render=True
            hero.location=(-1.5,78,6.2);hero.rotation_euler.z=-math.pi/2;data.type='PERSP';data.lens=46;scene.render.resolution_x=1280;scene.render.resolution_y=900
            for o in scene.objects:
                if o.type=='LIGHT'and o not in appended:o.location+=Vector((-1.5,78,5));o.rotation_euler=(Vector((-5,78,7))-o.location).to_track_quat('-Z','Y').to_euler();o.data.energy*=4
            l['contextReviewSources']=[{'file':p,'sha256':sha(ROOT/p),'objects':n or 'all authored five-shop source objects'}for p,n in contextSources]
        camera.location=pos;camera.rotation_euler=(Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler();file=OUT/(view+'.png');scene.render.filepath=str(file);bpy.ops.render.render(write_still=True);l['rendered']=[r for r in l['rendered']if r['view']!=view]+[{'view':view,'file':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'sourceSha256':l['sourceSha256'],'morphWeights':morphs,'sourceReviewOnly':True,'runtimeAccepted':False}];write(OUT/'layout.json',l)
    assert sha(ROOT/l['source'])==l['sourceSha256']
if args.build:build()
if args.render:render()
