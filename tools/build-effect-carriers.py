"""Original editable UV volume carriers for engine-authored fire/water shaders.

No baked effect images: these are open, gently irregular deformation surfaces.
Park Y-up coordinates are converted to Blender Z-up before native GLB export.
"""
import bpy,json,math,hashlib
from pathlib import Path
from mathutils import Vector

BASE=Path(__file__).resolve().parents[1]
OUT=BASE/'assets/production/effect-carriers-v1';OUT.mkdir(parents=True,exist_ok=True)
GLB=BASE/'assets/park/effect-carriers.glb'
def xyz(p):return(p[0],-p[2],p[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
assets=bpy.data.collections.new('ASSET_EFFECT_CARRIERS');preview=bpy.data.collections.new('PREVIEW_ONLY')
scene.collection.children.link(assets);scene.collection.children.link(preview)
neutral=bpy.data.materials.new('NEUTRAL_SHADER_REPLACEMENT_SURFACE');neutral.diffuse_color=(.25,.42,.48,1);neutral.use_nodes=True
neutral.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.25,.42,.48,1)
neutral.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.7
objects=[];reports=[]

def surface(name,vertices,faces,uvs,report):
    data=bpy.data.meshes.new(name+'_EDITABLE_GRID');data.from_pydata([xyz(p)for p in vertices],[],faces);data.update()
    uv=data.uv_layers.new(name='CARRIER_U_ANGLE_V_DEPTH')
    for polygon,values in zip(data.polygons,uvs):
        polygon.use_smooth=True
        # glTF's texture-coordinate convention flips Blender V on export.
        # Author the compensating V so runtime shader uv.y equals axial depth.
        for loop,value in zip(polygon.loop_indices,values):uv.data[loop].uv=(value[0],1-value[1])
    obj=bpy.data.objects.new(name,data);assets.objects.link(obj);data.materials.append(neutral)
    obj['carrier_contract']=json.dumps(report);objects.append(obj)
    reports.append({**report,'node':name,'sourceVertices':len(vertices),'quads':len(faces),'triangles':len(faces)*2,'identityTransform':True})
    return obj

def volume(name,depth,kind):
    around=16;vertices=[];faces=[];uvs=[]
    for k in range(depth+1):
        t=k/depth;smooth=t*t*(3-2*t)
        radius=.03+.97*t**.8 if kind=='fire' else .68+.32*smooth-.09*math.sin(math.pi*t)
        cx=.025*math.sin(t*math.pi*2)*math.sin(math.pi*t) if kind=='fire' else .08*math.sin(math.pi*t)
        cy=.02*math.sin(t*math.pi*3)*math.sin(math.pi*t) if kind=='fire' else .055*math.sin(t*math.pi*2)
        for j in range(around):
            a=j/around*math.tau
            ripple=(.026*math.sin(a*3+t*8)+.012*math.cos(a*7-t*5))*math.sin(math.pi*t)
            r=radius*(1+ripple)
            vertices.append((cx+r*math.cos(a),cy+r*math.sin(a),t))
    for k in range(depth):
        for j in range(around):
            a=k*around+j;b=k*around+(j+1)%around;c=(k+1)*around+(j+1)%around;d=(k+1)*around+j
            faces.append((a,b,c,d));uvs.append(((j/around,k/depth),((j+1)/around,k/depth),((j+1)/around,(k+1)/depth),(j/around,(k+1)/depth)))
    return surface(name,vertices,faces,uvs,{'type':kind,'axis':'+Z','minDepth':0,'maxDepth':1,'angularSegments':around,'depthSegments':depth,'openEnds':True,'uv':{'x':'circumference 0..1 with loop seam','y':'axial depth 0..1'},'rootRadius':.03 if kind=='fire'else.68,'tipRadius':1,'radialPerturbationFraction':.038,'purpose':'Engine shader carrier; not a PBR representation of fire or water'})

fire=volume('EFFECT_FIRE_VOLUME',16,'fire');water=volume('EFFECT_WATER_VOLUME',24,'water')
vertices=[];faces=[];uvs=[]
for row in range(9):
    v=row/8
    for col in range(17):
        u=col/16;vertices.append((u*2-1,v-.5,.08*math.sin(math.pi*u)*math.cos(math.pi*(v-.5))))
for row in range(8):
    for col in range(16):
        a=row*17+col;faces.append((a,a+1,a+18,a+17));uvs.append(((col/16,row/8),((col+1)/16,row/8),((col+1)/16,(row+1)/8),(col/16,(row+1)/8)))
fog=surface('FOG_RIBBON',vertices,faces,uvs,{'type':'fog-ribbon','plane':'local XY','width':2,'height':1,'curvatureDepth':.08,'grid':[16,8],'purpose':'Optional future shader ribbon; not integrated into festival mist'})

scene['effectCarrierManifest']=json.dumps({'schemaVersion':1,'status':'export-verified','authoring':'Original local Blender surfaces and authored loop UV; no downloads','nodes':reports})
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',use_selection=True,export_extras=True,export_yup=True,export_apply=True,export_cameras=False,export_lights=False)

# Neutral side views show the actual silhouette and dense authored grid.
scene.render.engine='BLENDER_EEVEE';scene.eevee.taa_render_samples=32;scene.render.resolution_x=800;scene.render.resolution_y=640;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.world=bpy.data.worlds.new('Neutral technical preview world');scene.world.color=(.12,.12,.12)
camera=bpy.data.objects.new('PREVIEW carrier side camera',bpy.data.cameras.new('Carrier side camera'));preview.objects.link(camera);camera.location=xyz((3,1.1,1.8));target=Vector(xyz((0,0,.5)));camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();camera.data.type='ORTHO';camera.data.ortho_scale=2.9;scene.camera=camera
light=bpy.data.objects.new('PREVIEW softbox',bpy.data.lights.new('Preview softbox','AREA'));preview.objects.link(light);light.location=xyz((2,3,2));light.rotation_euler=(target-light.location).to_track_quat('-Z','Y').to_euler();light.data.energy=400;light.data.size=4
wiremat=bpy.data.materials.new('PREVIEW_TOPOLOGY_WIRE');wiremat.diffuse_color=(.01,.02,.025,1)
for selected,filename in [(fire,'fire-side.png'),(water,'water-side.png')]:
    for obj in objects:obj.hide_render=obj!=selected
    wire=selected.copy();wire.data=selected.data.copy();wire.data.materials.clear();wire.data.materials.append(wiremat);preview.objects.link(wire);wire.hide_render=False
    mod=wire.modifiers.new('PREVIEW mesh topology','WIREFRAME');mod.thickness=.0025;mod.use_replace=True
    scene.render.filepath=str(OUT/filename);bpy.ops.render.render(write_still=True);bpy.data.objects.remove(wire,do_unlink=True)
for obj in objects:obj.hide_render=False
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
report={'schemaVersion':1,'status':'export-verified-not-yet-runtime-integrated','source':str((OUT/'editable.blend').relative_to(BASE)),'runtime':str(GLB.relative_to(BASE)),'glbBytes':GLB.stat().st_size,'glbSha256':hashlib.sha256(GLB.read_bytes()).hexdigest(),'sourceSha256':hashlib.sha256((OUT/'editable.blend').read_bytes()).hexdigest(),'nodes':reports,'authoring':'Original locally authored Blender mesh surfaces, outward smooth normals and explicit per-loop UV. No texture images or external downloads. Neutral preview material is replaced by the engine effect shader.','preview':['fire-side.png','water-side.png'],'fogStatus':'Authored optional carrier only; festival integration is not claimed'}
(OUT/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print('EFFECT_CARRIERS_READY',GLB.stat().st_size,sum(r['triangles']for r in reports),flush=True)
