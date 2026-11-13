"""Shared material library for the concept-approved entrance/lake V2 draft.

Native metres: X across, Y into the park, Z up. No runtime files are modified.
"""
from pathlib import Path
import bpy, json, math

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/entrance-lake-v2'
TEXDIR=OUT/'textures'
OUT.mkdir(parents=True,exist_ok=True)
TEXDIR.mkdir(parents=True,exist_ok=True)

def reset(name):
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    for c in list(bpy.data.collections):
        if c.users==0:bpy.data.collections.remove(c)
    bpy.context.preferences.filepaths.save_version=0
    s=bpy.context.scene;s.unit_settings.system='METRIC';s.unit_settings.scale_length=1
    c=bpy.data.collections.new(name);s.collection.children.link(c)
    return c

def pbr(name,color,rough=.7,metal=0,emission=0,alpha=1):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name);m.use_nodes=True
    m.node_tree.nodes.clear();n=m.node_tree.nodes.new('ShaderNodeBsdfPrincipled');o=m.node_tree.nodes.new('ShaderNodeOutputMaterial');m.node_tree.links.new(n.outputs['BSDF'],o.inputs['Surface'])
    n.inputs['Base Color'].default_value=(*color,alpha);n.inputs['Roughness'].default_value=rough;n.inputs['Metallic'].default_value=metal;n.inputs['Alpha'].default_value=alpha
    if emission:n.inputs['Emission Color'].default_value=(*color,1);n.inputs['Emission Strength'].default_value=emission
    m.diffuse_color=(*color,alpha)
    if alpha<1:m.surface_render_method='DITHERED'
    return m

def texture_material(key,color,rough=.8,metal=0,texture=None,prefer_baked=False):
    m=pbr('E2_'+key,color,rough,metal);m['e2_key']=key;m['texture_set']=texture or '';m['e2_baked_color']=False
    n=m.node_tree.nodes.get('Principled BSDF');links=m.node_tree.links
    if texture:
        missing=[]
        for suffix,socket,space in [('color','Base Color','sRGB'),('roughness','Roughness','Non-Color'),('normal','Normal','Non-Color')]:
            p=TEXDIR/(texture+'-'+suffix+'.jpg');baked=prefer_baked and suffix=='color'and(TEXDIR/'baked'/(key+'-basecolor.png')).exists()
            if baked:p=TEXDIR/'baked'/(key+'-basecolor.png');m['e2_baked_color']=True
            if not p.exists():missing.append(str(p));continue
            image=bpy.data.images.load(str(p),check_existing=True);image.colorspace_settings.name=space
            tex=m.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image;tex.label=texture+' '+suffix
            if suffix=='normal':
                normal=m.node_tree.nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.6;links.new(tex.outputs['Color'],normal.inputs['Color']);links.new(normal.outputs['Normal'],n.inputs['Normal'])
            elif suffix=='color'and not baked:
                hue=m.node_tree.nodes.new('ShaderNodeHueSaturation');hue.inputs['Saturation'].default_value=.25 if texture in ('stone','slate')else .75
                links.new(tex.outputs['Color'],hue.inputs['Color'])
                tint=m.node_tree.nodes.new('ShaderNodeMixRGB');tint.blend_type='MULTIPLY';tint.use_clamp=True;tint.inputs[0].default_value=1
                tint.inputs[2].default_value=(*(min(2.2,c/.42)for c in color),1)
                links.new(hue.outputs['Color'],tint.inputs[1]);links.new(tint.outputs['Color'],n.inputs[socket])
            else:links.new(tex.outputs['Color'],n.inputs[socket])
        m['missing_texture_files']=json.dumps(missing)
    return m

def make_materials(prefer_baked=False):
    spec={
      'stone':((.53,.49,.41),.85,0,'stone'),
      'stone_dark':((.26,.28,.27),.9,0,'stone'),
      'trim':((.66,.61,.51),.8,0,'stone'),
      'wood':((.20,.115,.06),.76,0,'wood'),
      'wood_dark':((.07,.045,.025),.82,0,'wood'),
      'slate':((.065,.082,.092),.78,0,'slate'),
      'plaster':((.45,.40,.32),.9,0,None),
      'iron':((.035,.044,.042),.46,.83,None),
      'bronze':((.28,.17,.065),.48,.73,None),
      'cloth':((.20,.035,.052),.95,0,None),
      'ivory':((.64,.56,.40),.58,0,None),
      'soil':((.075,.055,.035),.98,0,'soil'),
      'bark':((.10,.072,.041),.96,0,'bark'),
      'leaf_green':((.10,.16,.055),.92,0,None),
      'leaf_rust':((.30,.082,.025),.91,0,None),
      'leaf_gold':((.48,.26,.055),.9,0,None),
      'flower':((.36,.12,.19),.89,0,None),
      'paving':((.42,.42,.37),.75,0,'paving'),
    }
    result={key:texture_material(key,*values,prefer_baked=prefer_baked)for key,values in spec.items()}
    for key in ['cloth','iron','bronze']:
        material=result[key];nodes=material.node_tree.nodes;links=material.node_tree.links;bs=nodes.get('Principled BSDF')
        for suffix in ['normal','roughness']:
            path=TEXDIR/'detail'/(key+'-'+suffix+'.png')
            if not path.exists():continue
            image=bpy.data.images.load(str(path),check_existing=True);image.colorspace_settings.name='Non-Color';tex=nodes.new('ShaderNodeTexImage');tex.image=image
            if key=='cloth':
                coordinates=nodes.get('E2_Fabric_UV')or nodes.new('ShaderNodeTexCoord');coordinates.name='E2_Fabric_UV'
                mapping=nodes.get('E2_Fabric_repeat_1m')or nodes.new('ShaderNodeMapping');mapping.name='E2_Fabric_repeat_1m';mapping.inputs['Scale'].default_value=(2,2,2);links.new(coordinates.outputs['UV'],mapping.inputs['Vector']);links.new(mapping.outputs['Vector'],tex.inputs['Vector'])
            if suffix=='normal':
                normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=1;links.new(tex.outputs['Color'],normal.inputs['Color']);links.new(normal.outputs['Normal'],bs.inputs['Normal'])
            else:links.new(tex.outputs['Color'],bs.inputs['Roughness'])
        material['e2_detail_maps']='original Blender CPU-baked tangent normal and roughness'
    glass=pbr('E2_glass',(.98,.99,1),.01);glass['e2_key']='glass';bs=glass.node_tree.nodes.get('Principled BSDF');bs.inputs['Transmission Weight'].default_value=1;bs.inputs['IOR'].default_value=1.45;result['glass']=glass
    for key,color,strength in [('window_glow',(.45,.19,.05),.9),('glow',(1,.38,.07),4.5),('ghost_glow',(.19,.39,.43),.65)]:
        m=pbr('E2_LIGHT_'+key,color,.4,emission=strength);m['e2_key']=key;m['e2_emission']=True;result[key]=m
    result['copper']=result['bronze'];result['wine']=result['cloth'];result['gold']=result['bronze']
    return result

def uv_project(obj,metres=2.0):
    if obj.type!='MESH':return
    data=obj.data;uv=data.uv_layers.active or data.uv_layers.new(name='UVMap')
    for face in data.polygons:
        axis=max(range(3),key=lambda i:abs(face.normal[i]));pair=(1,2)if axis==0 else(0,2)if axis==1 else(0,1)
        for li in face.loop_indices:
            co=data.vertices[data.loops[li].vertex_index].co;uv.data[li].uv=(co[pair[0]]/metres,co[pair[1]]/metres)
    obj['uv_metres_per_repeat']=metres

def finish_pack(collection,path,extra=None):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    objects=list(collection.all_objects);meshes=[o for o in objects if o.type=='MESH']
    for o in meshes:
        if not o.data.uv_layers:uv_project(o)
        o['authoring']='Blender';o['generation']='entrance-lake-v2';o['visual_approval']='pending'
    for image in bpy.data.images:
        if image.source=='FILE':
            try:image.pack()
            except RuntimeError:pass
    bpy.ops.wm.save_as_mainfile(filepath=str(path))
    deps=bpy.context.evaluated_depsgraph_get();triangles=0
    for o in meshes:
        e=o.evaluated_get(deps);data=e.to_mesh();data.calc_loop_triangles();triangles+=len(data.loop_triangles);e.to_mesh_clear()
    report={'collection':collection.name,'source':path.relative_to(ROOT).as_posix(),'blender':bpy.app.version_string,'mesh_objects':len(meshes),'curve_objects':sum(o.type=='CURVE'for o in objects),'triangles_evaluated':triangles,'mesh_uv_count':sum(bool(o.data.uv_layers)for o in meshes),'unique_meshes':len({o.data.as_pointer()for o in meshes}),'materials':len({m.as_pointer()for o in meshes for m in o.data.materials if m}),'coordinate_system':'Blender-native metres, X across/Y into park/Z up','stage':'authored-draft; offline review; not integrated','styleDirectionApproved':True,'userApprovedAsset':False,**(extra or{})}
    path.with_suffix('.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print('E2_PACK_READY',json.dumps(report,ensure_ascii=False),flush=True)
    return report
