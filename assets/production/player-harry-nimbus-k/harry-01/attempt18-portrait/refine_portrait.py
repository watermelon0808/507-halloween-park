"""Live Blender portrait sculpt on an appended working copy; no runtime writes."""
import bpy, math, json
from pathlib import Path
from mathutils import Vector

def apply(scene):
    body=scene.objects['Harry_Continuous_Body']
    assert not body.get('harry18_portrait_sculpt_applied')
    def g(value,center,width):return math.exp(-((value-center)/width)**2)
    def warp(co):
        x,y,z=co;ax=abs(x);front=max(0,min(1,(y-.025)/.06))
        if z<1.333:return Vector(co)
        w=g(z,1.381,.032)*front
        x*=1-.115*w
        # Shorten the adult lower third while retaining a continuous neck.
        z+=.0065*g(z,1.367,.025)*front
        # Soft malar volume, smaller nasal alae, narrow bridge and rounded tip.
        y+=.0028*g(ax,.045,.023)*g(z,1.432,.024)*front
        nasal=g(z,1.430,.014)*g(x,0,.027)*front
        x*=1-.13*nasal
        y-=.0013*nasal*g(ax,.017,.009)
        y+=.0016*g(x,0,.011)*g(z,1.441,.018)*front
        # Slightly fuller lips and a restrained, asymmetric boyish smile.
        lip=g(z,1.401,.008)*g(x,0,.037)*front
        y+=.0015*lip
        z+=.0035*g(ax,.026,.011)*g(z,1.402,.010)*front
        z+=.0005*g(x,-.025,.012)*g(z,1.402,.009)*front
        # Open the eyelids gently; keep the existing eyeball surface alignment.
        for side in [-1,1]:
            ex=side*.033
            eye=g(x,ex,.021)*g(z,1.46742,.014)*front
            x+=(x-ex)*.035*eye
            z+=(z-1.46742)*.11*eye
        return Vector((x,y,z))
    altered=[]
    for ob in scene.objects:
        is_head_part=ob.name.startswith(('Harry_Official_Eye_','Harry_Iris_','Harry_Eyebrow_','Harry_Subtle_Lightning'))
        if ob==body or is_head_part:
            count=0;maximum=0
            for v in ob.data.vertices:
                p=warp(v.co);d=(p-v.co).length
                if d>1e-8:count+=1;maximum=max(maximum,d);v.co=p
            ob.data.update();altered.append({'object':ob.name,'verticesChanged':count,'maxDisplacementMetres':maximum})
    # A production sculpt can be refined further without replacing the source.
    body['harry18_portrait_sculpt_applied']=True
    body['portrait_reference']='Existing first-film promotional reference; likeness pending visual review'
    mat=bpy.data.materials.new('Harry18_Fair_Skin_Lookdev');mat.use_nodes=True
    nodes=mat.node_tree.nodes;links=mat.node_tree.links
    bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value=(.46,.295,.225,1)
    bs.inputs['Roughness'].default_value=.49
    bs.inputs['Specular IOR Level'].default_value=.28
    bs.inputs['Subsurface Weight'].default_value=.115
    bs.inputs['Subsurface Radius'].default_value=(1,.42,.25)
    tex=nodes.new('ShaderNodeTexCoord')
    noise=nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=350;noise.inputs['Detail'].default_value=2.1
    links.new(tex.outputs['Generated'],noise.inputs['Vector'])
    bump=nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.14;bump.inputs['Distance'].default_value=.00018
    links.new(noise.outputs['Fac'],bump.inputs['Height']);links.new(bump.outputs['Normal'],bs.inputs['Normal'])
    tint=nodes.new('ShaderNodeVertexColor');tint.layer_name='SkinTint'
    mult=nodes.new('ShaderNodeMixRGB');mult.blend_type='MULTIPLY';mult.inputs[0].default_value=1;mult.inputs[1].default_value=(.46,.295,.225,1)
    links.new(tint.outputs['Color'],mult.inputs[2]);links.new(mult.outputs[0],bs.inputs['Base Color'])
    body.data.materials.clear();body.data.materials.append(mat)
    # Normalize each independent iris UV, then add a radial iris rather than
    # the previous flat atlas dot. This remains actual 3D scene shading.
    iris_mat=bpy.data.materials.new('Harry18_Blue_Grey_Iris_Lookdev');iris_mat.use_nodes=True
    n=iris_mat.node_tree.nodes;l=iris_mat.node_tree.links
    b=next(v for v in n if v.type=='BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value=.24;b.inputs['Coat Weight'].default_value=.35;b.inputs['Coat Roughness'].default_value=.09
    uv=n.new('ShaderNodeTexCoord');sub=n.new('ShaderNodeVectorMath');sub.operation='SUBTRACT';sub.inputs[1].default_value=(.5,.5,0)
    l.new(uv.outputs['UV'],sub.inputs[0]);length=n.new('ShaderNodeVectorMath');length.operation='LENGTH';l.new(sub.outputs[0],length.inputs[0])
    ramp=n.new('ShaderNodeValToRGB');r=ramp.color_ramp
    while len(r.elements)>1:r.elements.remove(r.elements[-1])
    palette=[(0,(.001,.002,.003,1)),(.19,(.001,.002,.003,1)),(.215,(.028,.055,.075,1)),(.29,(.09,.15,.18,1)),(.41,(.043,.095,.13,1)),(.47,(.009,.018,.025,1)),(.51,(.018,.025,.027,1))]
    r.elements[0].position=palette[0][0];r.elements[0].color=palette[0][1]
    for pos,color in palette[1:]:e=r.elements.new(pos);e.color=color
    l.new(length.outputs['Value'],ramp.inputs['Fac'])
    fleck=n.new('ShaderNodeTexNoise');fleck.inputs['Scale'].default_value=65;fleck.inputs['Detail'].default_value=3
    l.new(uv.outputs['UV'],fleck.inputs['Vector'])
    mix=n.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=.23
    l.new(ramp.outputs[0],mix.inputs[1]);l.new(fleck.outputs['Color'],mix.inputs[2]);l.new(mix.outputs[0],b.inputs['Base Color'])
    for ob in scene.objects:
        if ob.name.startswith('Harry_Iris_'):
            layer=ob.data.uv_layers.active
            values=[v.uv.copy() for v in layer.data];lo=[min(v[i] for v in values) for i in range(2)];hi=[max(v[i] for v in values) for i in range(2)]
            for v in layer.data:v.uv=((v.uv.x-lo[0])/(hi[0]-lo[0]),(v.uv.y-lo[1])/(hi[1]-lo[1]))
            ob.data.materials.clear();ob.data.materials.append(iris_mat)
        if ob.name.startswith('Harry_Clear_Lens_'):
            # Preserve lens geometry, improve view through thin optical glass.
            m=ob.data.materials[0].copy();m.name='Harry18_Spectacle_Optical_Glass';ob.data.materials.clear();ob.data.materials.append(m)
            p=next(v for v in m.node_tree.nodes if v.type=='BSDF_PRINCIPLED');p.inputs['Roughness'].default_value=.025;p.inputs['IOR'].default_value=1.46
        if ob.type=='MESH' and ob.name.startswith(('Harry_Round_Spectacle_','Harry_Spectacle_')):
            m=bpy.data.materials.get('Harry18_Dark_Bronze_Frame')
            if not m:
                m=bpy.data.materials.new('Harry18_Dark_Bronze_Frame');m.use_nodes=True
                p=next(v for v in m.node_tree.nodes if v.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(.055,.034,.017,1);p.inputs['Metallic'].default_value=.62;p.inputs['Roughness'].default_value=.29
            ob.data.materials.clear();ob.data.materials.append(m)
    scene['Harry18_portrait_status']='authored draft; awaiting multi-angle review and game baking'
    return {'modified':altered,'newMaterialNames':[mat.name,iris_mat.name],'notRuntimeIntegrated':True,'filmLikenessApproved':False}
