"""Compose low planting from credited existing CC0 models in native Blender.

No collision or terrain edits. Runtime meshes are GPU-instanced per256m cell.
"""
from pathlib import Path
import bpy,json,math,hashlib,sys,subprocess
import numpy as np
from mathutils import Vector

R=Path(__file__).resolve().parents[1];P=R/'assets/production/world-v1/landscape'
node=r'C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/remotion/node-v24.22.1-win-x64/node.exe'
subprocess.run([node,str(R/'tools/world-v1-landscape-plan.mjs')],check=True)
plan=json.loads((P/'landscape-plan.json').read_text(encoding='utf-8'))
donor=R/'assets/production/entrance-lake-v2/packs/botanicals.blend'
donor_report=json.loads(donor.with_suffix('.json').read_text(encoding='utf-8'))
license_data=json.loads((R/'assets/production/entrance-lake-v2/third-party/sources.json').read_text(encoding='utf-8'))
sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()
protected={str(p.relative_to(R)):sha(p)for p in [donor,R/'assets/production/world-v1/terrain/shared-terrain.json',R/'src/world-v1/terrain-rules.js',R/'assets/world-v1/terrain-base.glb',R/'assets/world-v1/terrain-structures.glb',R/'assets/world-v1/terrain-water.glb']}
bpy.ops.wm.read_factory_settings(use_empty=True)
col=bpy.data.collections.new('WORLD_V1_PUBLIC_LANDSCAPE');bpy.context.scene.collection.children.link(col)
root=bpy.data.objects.new('WORLD_V1_PUBLIC_PLANTING_ROOT',None);col.objects.link(root)
scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
texdir=P/'textures';texdir.mkdir(exist_ok=True)
materials={};images=[]

def load_image(path,noncolor=False):
    image=bpy.data.images.load(str(path),check_existing=True)
    if noncolor:image.colorspace_settings.name='Non-Color'
    _=image.pixels[0];image.pack();images.append(image)
    return image

for asset in ['periwinkle_plant','shrub_03','fern_02']:
    record=next(a for a in license_data['assets']if a['id']==asset)
    assert record['license']=='CC0'
    folder=R/Path(record['editableSource']).parent/'textures'
    files={p.name:p for p in folder.iterdir()}
    color=load_image(files[asset+'_diff_2k.jpg'])
    alpha=load_image(next(p for n,p in files.items()if 'opacity'in n or 'alpha'in n),True)
    normal=load_image(next(p for n,p in files.items()if '_nor_gl_'in n),True)
    rough=load_image(next(p for n,p in files.items()if '_rough_'in n),True)
    w,h=color.size[:];rgba=np.empty(w*h*4,dtype=np.float32);color.pixels.foreach_get(rgba)
    opacity=np.empty(w*h*4,dtype=np.float32);alpha.pixels.foreach_get(opacity)
    rgba=rgba.reshape(-1,4);rgba[:,3]=opacity.reshape(-1,4)[:,0]
    combined=bpy.data.images.new('W1_landscape_'+asset+'_basecolor_alpha',width=w,height=h,alpha=True)
    combined.colorspace_settings.name='sRGB';combined.pixels.foreach_set(rgba.ravel());combined.filepath_raw=str(texdir/(asset+'-basecolor-alpha.png'));combined.file_format='PNG';combined.save();combined.pack();images.append(combined)
    mat=bpy.data.materials.new('W1_PUBLIC_PLANT_'+asset);mat.use_nodes=True;mat.surface_render_method='DITHERED';mat.use_backface_culling=False
    mat['source_asset']=asset;mat['license']='CC0';mat['source_author']=json.dumps(record['authors']);mat['source_page']=record['page'];mat['vegetation_alpha_cutoff']=.45
    bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Roughness'].default_value=.9
    for image,socket in [(combined,'Base Color'),(normal,'Normal'),(rough,'Roughness')]:
        tex=mat.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image
        if socket=='Normal':
            nm=mat.node_tree.nodes.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.7;mat.node_tree.links.new(tex.outputs['Color'],nm.inputs['Color']);mat.node_tree.links.new(nm.outputs['Normal'],bs.inputs['Normal'])
        else:mat.node_tree.links.new(tex.outputs['Color'],bs.inputs[socket])
        if socket=='Base Color':
            clip=mat.node_tree.nodes.new('ShaderNodeMath');clip.operation='GREATER_THAN';clip.inputs[1].default_value=.45
            mat.node_tree.links.new(tex.outputs['Alpha'],clip.inputs[0]);mat.node_tree.links.new(clip.outputs[0],bs.inputs['Alpha'])
    materials[asset]=mat

templates={};lods=[]
needed=sorted({p['template']for p in plan['plants']})
for template in needed:
    item=next(p for p in donor_report['instances']if p['template']==template)
    with bpy.data.libraries.load(str(donor),link=False)as(available,loaded):loaded.objects=[item['name']]
    source=loaded.objects[0];assert source and source.type=='MESH'
    mesh=source.data.copy();mesh.name='W1_public_plant_LOD_'+template
    # Donor meshes are already centered/rooted and nativeZup; never inherit the
    # donor urn/root transform or an entire asset-library display row.
    obj=bpy.data.objects.new(mesh.name,mesh);col.objects.link(obj)
    before=sum(len(p.vertices)-2 for p in mesh.polygons);target=1100
    if before>target:
        mod=obj.modifiers.new('Blender authored low planting LOD','DECIMATE');mod.ratio=max(.10,target/before)
        bpy.context.view_layer.objects.active=obj;obj.select_set(True);bpy.ops.object.modifier_apply(modifier=mod.name);obj.select_set(False)
    asset=item['template'].split('_plant')[0]+'_plant'if template.startswith('periwinkle')else'shrub_03'if template.startswith('shrub')else'fern_02'
    mesh=obj.data;mesh.materials.clear();mesh.materials.append(materials[asset])
    for face in mesh.polygons:face.material_index=0
    assert mesh.uv_layers,template
    minimum=min(v.co.z for v in mesh.vertices)
    for v in mesh.vertices:v.co.z-=minimum
    bounds=[min(v.co[i]for v in mesh.vertices)for i in range(3)]+[max(v.co[i]for v in mesh.vertices)for i in range(3)]
    templates[template]=(mesh,bounds,asset)
    lods.append({'template':template,'originalTriangles':before,'runtimeTriangles':sum(len(p.vertices)-2 for p in mesh.polygons),'sourceObject':item['name'],'donorSource':str(donor.relative_to(R))})
    bpy.data.objects.remove(obj,do_unlink=True);bpy.data.objects.remove(source,do_unlink=True)

placements=[]
for p in plan['plants']:
    mesh,b,asset=templates[p['template']];scale=p['height']/(b[5]-b[2]);obj=bpy.data.objects.new('public-plant-%04d'%p['id'],mesh);col.objects.link(obj)
    obj.parent=root;obj.location=(p['position']['x'],-p['position']['z'],p['position']['y']);obj.scale=(scale,scale,scale);obj.rotation_euler.z=p['angle']
    obj['authoring']='Blender composition of licensed source geometry';obj['source_asset']=asset;obj['planting_ecology']=p['kind'];obj['planting_cluster']=p['cluster'];obj['passable_low_plant']=True;obj['floor_triangle_exact']=True
    placements.append({'name':obj.name,'position':p['position'],'height':p['height'],'template':p['template'],'cluster':p['cluster']})
scene['coordinate_contract']='native X,N,H; glTF exports game X,H,-N'
scene['terrain_sha256']=plan['sourceDataSHA256'];scene['physical_contract']='No new colliders: all low planting passable; all roots on exact terrain triangles.'
scene['source_credits']='Poly Haven CC0 authors retained in materials and report; existing source meshes composed, not claimed original botanical modeling.'
source=P/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source))

# Real sharing is spatially bounded: keep source8 meshes; derive per256m-cell
# copies only to avoid a single all-world instancing bounding box.
cache={}
for obj in col.all_objects:
    if obj.type!='MESH':continue
    key=(obj.data.name,math.floor(obj.location.x/256),math.floor(obj.location.y/256))
    if key not in cache:cache[key]=obj.data.copy();cache[key].name='cell-plant-'+str(key)
    obj.data=cache[key]
runtime_images={}
for mat in materials.values():
    for n in mat.node_tree.nodes:
        if n.type!='TEX_IMAGE'or not n.image:continue
        old=n.image
        if old not in runtime_images:
            im=old.copy();im.name='W1_PUBLIC_1K_'+old.name
            if im.packed_file:im.unpack(method='REMOVE')
            limit=1024 if 'basecolor' in old.name.lower() else 512
            if max(im.size)>limit:
                factor=limit/max(im.size);im.scale(max(1,round(im.size[0]*factor)),max(1,round(im.size[1]*factor)))
            if im.is_float:
                values=np.empty(im.size[0]*im.size[1]*4,dtype=np.float32);im.pixels.foreach_get(values)
                eight=bpy.data.images.new(im.name+'_8bit',width=im.size[0],height=im.size[1],alpha=True,float_buffer=False);eight.colorspace_settings.name=im.colorspace_settings.name;eight.pixels.foreach_set(values)
                bpy.data.images.remove(im);im=eight
            im.filepath_raw=str(texdir/(im.name.replace('/','_')+'.png'));im.file_format='PNG';im.save();im.pack();runtime_images[old]=im
        n.image=runtime_images[old]
bpy.ops.object.select_all(action='DESELECT')
for obj in col.all_objects:obj.select_set(True)
export=R/'assets/world-v1/landscape.glb'
bpy.ops.export_scene.gltf(filepath=str(export),export_format='GLB',use_selection=True,export_apply=True,export_extras=True,export_materials='EXPORT',export_yup=True,export_gpu_instances=True)
assert all(sha(R/p)==value for p,value in protected.items())
result={'status':'authored planting draft; real runtime view pending','source':str(source.relative_to(R)),'sourceSHA256':sha(source),'runtime':str(export.relative_to(R)),'runtimeSHA256':sha(export),'runtimeBytes':export.stat().st_size,'clusters':len(plan['clusters']),'plants':len(placements),'fourEcologies':sorted({c['kind']for c in plan['clusters']}),'sourceUniqueMeshes':len(templates),'runtimeSpatialMeshGroups':len(cache),'sourceLODs':lods,'placements':placements,'noTerrainPhysicsOrWaterChanges':True,'newColliders':[],'credits':[a for a in license_data['assets']if a['id']in materials],'protectedSHA256':protected,'requestedGPUInstancing':True,'gpuInstancingVerified':False,'browserPerformanceVerified':False,'userVisualApproved':False}
(P/'report.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('WORLD_V1_PUBLIC_LANDSCAPE_READY',json.dumps({k:result[k]for k in ['source','runtime','runtimeBytes','clusters','plants','sourceUniqueMeshes','runtimeSpatialMeshGroups','runtimeSHA256']}),flush=True)
