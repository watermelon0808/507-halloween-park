"""Bake CURRENT common Base Color graphs with Blender/Cycles EMIT on four CPU threads.

Run with Blender --background --factory-startup --python this-file.py.
No pack/master is opened or saved; no lighting, normals, roughness or AO is baked.
"""
import bpy
import sys
import json
import math
import types
import inspect
import hashlib
import struct
from pathlib import Path
from datetime import datetime,timezone
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
COMMON=ROOT/'tools/entrance_v2_common.py'
OUT=ROOT/'assets/production/entrance-lake-v2/textures/baked'
KEYS=['stone','stone_dark','trim','wood','wood_dark','slate','paving','bark','soil']
SIZE=2048


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def serial(value):
    if isinstance(value,(str,bool,int,float))or value is None:return value
    try:return list(value)
    except TypeError:return str(value)


def upstream(node,seen=None):
    seen=set()if seen is None else seen
    if node.name in seen:return[]
    seen.add(node.name)
    return[node]+[n for inp in node.inputs for link in inp.links for n in upstream(link.from_node,seen)]


def graph_record(material):
    bs=next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    linked=bs.inputs['Base Color'].links
    if len(linked)!=1:raise RuntimeError(material.name+': expected an original linked Base Color graph.')
    nodes=upstream(linked[0].from_node)
    types_=[n.bl_idname for n in nodes]
    if'ShaderNodeHueSaturation'not in types_ or'ShaderNodeMixRGB'not in types_:
        raise RuntimeError(material.name+': original Hue/Saturation+Tint graph absent; refusing to double-bake a preprocessed image. Supply common.make_materials(prefer_baked=False).')
    multipliers=[n for n in nodes if n.type=='MIX_RGB'and n.blend_type=='MULTIPLY']
    if not multipliers or not all(n.use_clamp for n in multipliers):
        raise RuntimeError(material.name+': shared MULTIPLY use_clamp must already be True; baker does not alter common.')
    images=[]
    for node in nodes:
        if node.type=='TEX_IMAGE'and node.image:
            image=node.image;p=Path(bpy.path.abspath(image.filepath))
            if not p.is_file():raise RuntimeError('Missing source color map: '+str(p))
            images.append({'node':node.name,'name':image.name,'path':p.relative_to(ROOT).as_posix()if p.is_relative_to(ROOT)else str(p),'sha256':sha(p),'width':image.size[0],'height':image.size[1],'colorSpace':image.colorspace_settings.name})
    return{'material':material.name,'nodeTypes':types_,'nodes':[{'name':n.name,'type':n.bl_idname,'blendType':getattr(n,'blend_type',None),'useClamp':getattr(n,'use_clamp',None),'unlinkedInputs':{s.name:serial(s.default_value)for s in n.inputs if not s.is_linked and hasattr(s,'default_value')}}for n in nodes],'links':[{'from':link.from_node.name+'.'+link.from_socket.name,'to':link.to_node.name+'.'+link.to_socket.name}for link in material.node_tree.links if link.from_node in nodes or link.to_node in nodes],'sourceColorMaps':images,'clamp':{'explicitTintMultiplyClamp':True,'scope':'The shared shader clamps each MULTIPLY result to [0,1] before EMIT; no exposure, tone mapping or lighting is baked.','tintFactorsWithPotentialOverOne':[list(n.inputs[2].default_value[:3])for n in multipliers if max(n.inputs[2].default_value[:3])>1],'unclampedInputRangeMeasured':False,'note':'Potential over-one factors do not prove that source texels exceed one. The bake measures only the already-clamped output; 8-bit PNG also quantizes its encoded sRGB representation.'}}


common_bytes=COMMON.read_bytes()
common=types.ModuleType('entrance_v2_common_bake_snapshot');common.__file__=str(COMMON)
exec(compile(common_bytes,str(COMMON),'exec'),common.__dict__)
common.reset('E2_ALBEDO_CPU_BAKE_TEMP')
if'prefer_baked'in inspect.signature(common.make_materials).parameters:materials=common.make_materials(prefer_baked=False)
else:materials=common.make_materials()
records={key:graph_record(materials[key])for key in KEYS}
if '--verify-only'in sys.argv:
    report_path=OUT/'material-bake-report.json'
    report=json.loads(report_path.read_text(encoding='utf-8'))
    previous={item['key']:item['originalGraph']for item in report['materials']}
    equal={key:previous[key]==records[key]for key in KEYS}
    report['latestCommonGraphParity']={'commonSourceSha256':hashlib.sha256(common_bytes).hexdigest(),'exactGraphAndSourceMapEquality':equal,'allEqual':all(equal.values()),'pixelsRewritten':False,'note':'A metadata/control-flag-only common source change may alter the file SHA without changing the recorded source node graphs or map hashes.'}
    report_path.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    if not all(equal.values()):raise RuntimeError('Original graphs or source maps changed: '+str(equal))
    print('E2_ALBEDO_ORIGINAL_GRAPH_PARITY',json.dumps(equal),flush=True)
    raise SystemExit(0)

scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU'
scene.render.threads_mode='FIXED';scene.render.threads=4
scene.cycles.samples=1;scene.cycles.use_denoising=False
scene.render.bake.use_clear=True;scene.render.bake.margin=0
scene.view_settings.view_transform='Standard';scene.view_settings.exposure=0;scene.view_settings.gamma=1
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB';scene.render.image_settings.color_depth='8'
data=bpy.data.meshes.new('Albedo_bake_single_UV_plane')
data.from_pydata([(-1,-1,0),(1,-1,0),(1,1,0),(-1,1,0)],[],[(0,1,2,3)]);data.update()
uv=data.uv_layers.new(name='UVMap')
for loop,coord in zip(uv.data,[(0,0),(1,0),(1,1),(0,1)]):loop.uv=coord
plane=bpy.data.objects.new('Albedo_bake_plane',data);scene.collection.objects.link(plane)
plane.select_set(True);bpy.context.view_layer.objects.active=plane
OUT.mkdir(parents=True,exist_ok=True)
report={'createdAt':datetime.now(timezone.utc).isoformat(),'tool':'Blender Cycles EMIT bake','blender':bpy.app.version_string,'commonSource':'tools/entrance_v2_common.py','commonSourceSha256':hashlib.sha256(common_bytes).hexdigest(),'dimensions':[SIZE,SIZE],'engine':'CYCLES','device':'CPU','fixedThreads':4,'samples':1,'bakeType':'EMIT','planeUVRange':[[0,0],[1,1]],'marginPixels':0,'lightingBaked':False,'aoBaked':False,'packOrMasterOpened':False,'packOrMasterWritten':False,'sourceGraphPreserved':True,'materials':[],'limits':['The original graph is retained in common and copied into this report; only a temporary material copy is routed to an Emission shader.','This bake preserves Base Color only. Original normal and roughness maps must remain connected independently.','No GPU rendering, runtime integration or visual approval is claimed.']}

for key in KEYS:
    print('E2_ALBEDO_CPU_BAKE_START',key,flush=True)
    material=materials[key].copy();material.name='E2_TEMP_EMIT_'+key
    nodes,links=material.node_tree.nodes,material.node_tree.links
    bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    source_socket=bs.inputs['Base Color'].links[0].from_socket
    output=next(n for n in nodes if n.type=='OUTPUT_MATERIAL'and n.is_active_output)
    for link in list(output.inputs['Surface'].links):links.remove(link)
    emit=nodes.new('ShaderNodeEmission');emit.inputs['Strength'].default_value=1
    links.new(source_socket,emit.inputs['Color']);links.new(emit.outputs['Emission'],output.inputs['Surface'])
    image=bpy.data.images.new('E2_BAKED_'+key,width=SIZE,height=SIZE,alpha=False,float_buffer=False)
    image.colorspace_settings.name='sRGB';image.file_format='PNG'
    target=nodes.new('ShaderNodeTexImage');target.image=image;target.label='CPU EMIT bake output'
    for node in nodes:node.select=False
    target.select=True;nodes.active=target
    plane.data.materials.clear();plane.data.materials.append(material)
    bpy.context.view_layer.objects.active=plane
    result=bpy.ops.object.bake(type='EMIT',use_clear=True,margin=0)
    if'FINISHED'not in result:raise RuntimeError(key+': EMIT bake did not finish.')
    pixels=np.empty(SIZE*SIZE*4,dtype=np.float32);image.pixels.foreach_get(pixels);rgb=pixels.reshape((-1,4))[:,:3]
    if not np.isfinite(rgb).all():raise RuntimeError(key+': non-finite baked pixels.')
    p=OUT/(key+'-basecolor.png');image.filepath_raw=str(p);image.save()
    png=p.read_bytes();w,h,bitdepth,color_type=struct.unpack_from('>IIBB',png,16)
    if (w,h)!=(SIZE,SIZE):raise RuntimeError(key+': wrong PNG dimensions.')
    item={'key':key,'originalGraph':records[key],'output':{'path':p.relative_to(ROOT).as_posix(),'sha256':sha(p),'bytes':len(png),'width':w,'height':h,'pngBitDepth':bitdepth,'pngColorType':color_type,'blenderColorSpace':image.colorspace_settings.name,'saveMethod':'Image.save, not save_render; avoids baking the display view transform.','bufferRGBRangeAfterSharedClamp':[float(rgb.min()),float(rgb.max())],'bufferSamplesAtUpperBound':int(np.count_nonzero(rgb>=1.0)),'finitePixels':True}}
    report['materials'].append(item)
    print('E2_ALBEDO_CPU_BAKE_READY',key,item['output']['sha256'],flush=True)
    plane.data.materials.clear();bpy.data.materials.remove(material);bpy.data.images.remove(image)
    del pixels,rgb

report['complete']=len(report['materials'])==9
report['outputsUnique']=len({item['output']['sha256']for item in report['materials']})==9
report['commonSourceChangedDuringBake']=hashlib.sha256(COMMON.read_bytes()).hexdigest()!=report['commonSourceSha256']
(OUT/'material-bake-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('E2_ALBEDO_CPU_BAKE_COMPLETE',json.dumps({'complete':report['complete'],'materials':len(report['materials']),'outputsUnique':report['outputsUnique'],'output':str(OUT)}),flush=True)
