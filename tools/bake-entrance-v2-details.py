"""Original micro-surface graphs, baked by Blender/Cycles on four CPU threads.

No photographs, base colors, metallic values, pack or master are changed.
NORMAL is a real tangent-space normal bake; roughness is a real EMIT bake.
"""
import bpy
import json
import math
import hashlib
import struct
from pathlib import Path
from datetime import datetime,timezone
import numpy as np

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/entrance-lake-v2/textures/detail'
OUT.mkdir(parents=True,exist_ok=True)
SIZE=2048
SPECS={
    'cloth':{'repeat':1.0,'roughness':[.78,.95],'bumpDistance':.00045,'bumpStrength':.40,'description':'Interlaced rounded warp/weft ridges with a small over-under modulation; no coarse cloth folds.'},
    'iron':{'repeat':2.0,'roughness':[.34,.64],'bumpDistance':.00030,'bumpStrength':.50,'description':'Shallow forged grain plus weak directional tool traces; broad wear changes roughness rather than adding dents.'},
    'bronze':{'repeat':2.0,'roughness':[.36,.70],'bumpDistance':.00024,'bumpStrength':.45,'description':'Fine pores and low broad oxidation/worn-area roughness contrast. No green base-color layer is generated.'},
}

bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene;scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=1;scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED';scene.render.threads=4;scene.render.bake.margin=0
scene.view_settings.view_transform='Standard';scene.view_settings.exposure=0;scene.view_settings.gamma=1
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_depth='8';scene.render.image_settings.color_mode='RGB'
collection=bpy.data.collections.new('E2_ORIGINAL_DETAIL_TEXTURE_GRAPHS');scene.collection.children.link(collection)


def math_node(nodes,links,operation,a,b=None):
    n=nodes.new('ShaderNodeMath');n.operation=operation
    for index,value in enumerate([a,b]):
        if value is None:continue
        if isinstance(value,(float,int)):n.inputs[index].default_value=value
        else:links.new(value,n.inputs[index])
    return n.outputs[0]


def noise(nodes,links,uv,scale,detail=2,roughness=.5):
    n=nodes.new('ShaderNodeTexNoise');n.noise_dimensions='3D';n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=detail;n.inputs['Roughness'].default_value=roughness;links.new(uv,n.inputs['Vector']);return n.outputs['Fac']


def material(key,spec):
    mat=bpy.data.materials.new('E2_ORIGINAL_DETAIL_'+key);mat.use_nodes=True;mat.use_fake_user=True
    mat['source_type']='Original Blender procedural graph, not a photograph';mat['physical_repeat_metres']=spec['repeat'];mat['maximum_effective_height_metres']=spec['bumpDistance']*spec['bumpStrength']
    nodes=mat.node_tree.nodes;nodes.clear();links=mat.node_tree.links
    bs=nodes.new('ShaderNodeBsdfPrincipled');bs.inputs['Base Color'].default_value=(.35,.35,.35,1)
    out=nodes.new('ShaderNodeOutputMaterial');links.new(bs.outputs['BSDF'],out.inputs['Surface'])
    tex=nodes.new('ShaderNodeTexCoord');uv=tex.outputs['UV']
    xyz=nodes.new('ShaderNodeSeparateXYZ');links.new(uv,xyz.inputs[0])
    x,y=xyz.outputs['X'],xyz.outputs['Y']
    M=lambda op,a,b=None:math_node(nodes,links,op,a,b)
    def wave(coord,count):return M('MULTIPLY',M('ADD',M('COSINE',M('MULTIPLY',coord,math.tau*count)),1),.5)
    if key=='cloth':
        warp=wave(x,560);weft=wave(y,560)
        checker=M('MULTIPLY',M('COSINE',M('MULTIPLY',x,math.pi*560)),M('COSINE',M('MULTIPLY',y,math.pi*560)))
        over=M('MULTIPLY',checker,.18)
        height=M('ADD',M('MULTIPLY',warp,M('ADD',.5,over)),M('MULTIPLY',weft,M('SUBTRACT',.5,over)))
        slow=noise(nodes,links,uv,18,2,.45)
        surface_rough=M('ADD',M('MULTIPLY',slow,.62),M('MULTIPLY',M('SUBTRACT',1,height),.38))
    elif key=='iron':
        grain=noise(nodes,links,uv,220,2,.48)
        small=noise(nodes,links,uv,530,1,.45)
        trace=wave(x,700)
        height=M('ADD',M('ADD',M('MULTIPLY',grain,.72),M('MULTIPLY',small,.20)),M('MULTIPLY',trace,.08))
        wear=noise(nodes,links,uv,8,2,.5)
        surface_rough=M('ADD',M('MULTIPLY',wear,.78),M('MULTIPLY',grain,.22))
    else:
        pore=noise(nodes,links,uv,440,2,.5)
        fine=noise(nodes,links,uv,780,1,.45)
        height=M('ADD',M('MULTIPLY',pore,.82),M('MULTIPLY',fine,.18))
        oxidation=noise(nodes,links,uv,7,3,.5)
        worn=noise(nodes,links,uv,28,2,.45)
        surface_rough=M('ADD',M('MULTIPLY',oxidation,.82),M('MULTIPLY',worn,.18))
    low,high=spec['roughness'];rough=M('ADD',low,M('MULTIPLY',surface_rough,high-low));links.new(rough,bs.inputs['Roughness'])
    bump=nodes.new('ShaderNodeBump');bump.inputs['Distance'].default_value=spec['bumpDistance'];bump.inputs['Strength'].default_value=spec['bumpStrength'];links.new(height,bump.inputs['Height']);links.new(bump.outputs['Normal'],bs.inputs['Normal'])
    bs.location=(550,50);out.location=(850,50);bump.location=(300,-160)
    return mat


def plane(key,spec,index,mat):
    r=spec['repeat']/2;data=bpy.data.meshes.new('UV0to1_'+key)
    data.from_pydata([(-r,-r,0),(r,-r,0),(r,r,0),(-r,r,0)],[],[(0,1,2,3)]);data.update()
    uv=data.uv_layers.new(name='UVMap')
    for loop,coord in zip(uv.data,[(0,0),(1,0),(1,1),(0,1)]):loop.uv=coord
    o=bpy.data.objects.new('Physical_repeat_plane_'+key,data);collection.objects.link(o);o.location=(index*3,0,0);data.materials.append(mat)
    return o


def graph_snapshot(mat):
    nodes=[]
    for n in mat.node_tree.nodes:
        nodes.append({'name':n.name,'type':n.bl_idname,'operation':getattr(n,'operation',None),'unlinkedInputs':{s.name:list(s.default_value)if hasattr(s.default_value,'__len__')else s.default_value for s in n.inputs if not s.is_linked and hasattr(s,'default_value')}})
    return{'nodes':nodes,'links':[{'from':l.from_node.name+'.'+l.from_socket.name,'to':l.to_node.name+'.'+l.to_socket.name}for l in mat.node_tree.links]}


def bake_channel(key,spec,original,obj,kind):
    mat=original.copy();mat.use_fake_user=False;mat.name='E2_TEMP_BAKE_'+key+'_'+kind
    nodes,links=mat.node_tree.nodes,mat.node_tree.links
    bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED');out=next(n for n in nodes if n.type=='OUTPUT_MATERIAL')
    if kind=='roughness':
        source=bs.inputs['Roughness'].links[0].from_socket
        for link in list(out.inputs['Surface'].links):links.remove(link)
        emit=nodes.new('ShaderNodeEmission');emit.inputs['Strength'].default_value=1;links.new(source,emit.inputs['Color']);links.new(emit.outputs['Emission'],out.inputs['Surface'])
    image=bpy.data.images.new('E2_DETAIL_'+key+'_'+kind,width=SIZE,height=SIZE,alpha=False,float_buffer=False)
    image.colorspace_settings.name='Non-Color';image.file_format='PNG'
    target=nodes.new('ShaderNodeTexImage');target.image=image
    for n in nodes:n.select=False
    target.select=True;nodes.active=target
    obj.data.materials.clear();obj.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
    if kind=='normal':result=bpy.ops.object.bake(type='NORMAL',normal_space='TANGENT',normal_r='POS_X',normal_g='POS_Y',normal_b='POS_Z',use_clear=True,margin=0)
    else:result=bpy.ops.object.bake(type='EMIT',use_clear=True,margin=0)
    assert'FINISHED'in result,result
    values=np.empty(SIZE*SIZE*4,dtype=np.float32);image.pixels.foreach_get(values);rgb=values.reshape((-1,4))[:,:3]
    assert np.isfinite(rgb).all(),key
    stats={'bufferRGBMin':rgb.min(axis=0).tolist(),'bufferRGBMax':rgb.max(axis=0).tolist(),'bufferChannelStandardDeviation':rgb.std(axis=0).tolist()}
    if kind=='normal':
        decoded=rgb*2-1;length=np.linalg.norm(decoded,axis=1);z=np.clip(decoded[:,2]/np.maximum(length,.00001),-1,1)
        stats.update({'decodedVectorLengthRange':[float(length.min()),float(length.max())],'meanDeviationDegrees':float(np.degrees(np.arccos(z)).mean()),'maxDeviationDegrees':float(np.degrees(np.arccos(z)).max()),'allPositiveTangentZ':bool(np.all(decoded[:,2]>0))})
        assert stats['allPositiveTangentZ']and max(stats['bufferChannelStandardDeviation'][:2])>.0001,stats
    else:
        stats['actualRoughnessRange']=[float(rgb.min()),float(rgb.max())]
        assert rgb.min()>=spec['roughness'][0]-.004 and rgb.max()<=spec['roughness'][1]+.004,stats
    p=OUT/(key+'-'+kind+'.png');image.filepath_raw=str(p);image.save();raw=p.read_bytes();w,h,bits,ctype=struct.unpack_from('>IIBB',raw,16)
    result={'path':p.relative_to(ROOT).as_posix(),'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'width':w,'height':h,'pngBitDepth':bits,'pngColorType':ctype,'colorSpace':'Non-Color','bakeType':'NORMAL/TANGENT/OpenGL +X +Y +Z'if kind=='normal'else'EMIT from original Roughness graph','stats':stats}
    obj.data.materials.clear();obj.data.materials.append(original);bpy.data.materials.remove(mat);bpy.data.images.remove(image)
    return result


report={'createdAt':datetime.now(timezone.utc).isoformat(),'authoring':'Original Blender procedural fine-surface graphs, not photographic textures.','blender':bpy.app.version_string,'engine':'CYCLES','device':'CPU','fixedThreads':4,'samples':1,'imageSize':[SIZE,SIZE],'baseColorChanged':False,'metallicChanged':False,'lightingBaked':False,'aoBaked':False,'packOrMasterReadOrWritten':False,'materials':[],'useInstructions':{'normal':'Image Texture Non-Color -> Normal Map (Tangent, strength 1.0 initially) -> Principled Normal. OpenGL/+Y, do not invert green.','roughness':'Image Texture Non-Color RGB -> Principled Roughness; grayscale channels are identical.','repeat':'1m per UV tile for cloth, 2m for iron/bronze. On existing planar mesh UVs authored at 2m per tile, scale cloth detail UV by 2 and leave metal detail UV scale at 1. Preserve material-specific UV metric checks on swept/instanced pieces.','scope':'These are subtle baked micro normals, not displacement/large dents, albedo tint, lighting or corrosion color.'},'limits':['No visible geometry, base color or metallic values were changed.','Target-engine material/near-view confirmation remains required; no GPU scene rendering or game integration was performed.']}
for index,(key,spec)in enumerate(SPECS.items()):
    print('E2_DETAIL_CPU_START',key,flush=True)
    mat=material(key,spec);obj=plane(key,spec,index,mat)
    entry={'key':key,'physicalRepeatMetres':spec['repeat'],'targetRoughnessRange':spec['roughness'],'bumpDistanceMetres':spec['bumpDistance'],'bumpStrength':spec['bumpStrength'],'maximumEffectiveHeightMetres':spec['bumpDistance']*spec['bumpStrength'],'description':spec['description'],'originalGraph':graph_snapshot(mat),'outputs':{}}
    assert entry['maximumEffectiveHeightMetres']<=.0006
    for kind in ['normal','roughness']:entry['outputs'][kind]=bake_channel(key,spec,mat,obj,kind)
    report['materials'].append(entry);print('E2_DETAIL_CPU_READY',key,flush=True)
report['complete']=len(report['materials'])==3
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'detail-materials-source.blend'))
report['editableGraphSource']='assets/production/entrance-lake-v2/textures/detail/detail-materials-source.blend'
(OUT/'detail-material-bake-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print('E2_DETAIL_CPU_COMPLETE',json.dumps({'complete':report['complete'],'normalMaps':3,'roughnessMaps':3,'output':str(OUT)}),flush=True)
