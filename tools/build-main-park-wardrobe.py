"""Build the entrance tailor's enamel signs and inset mirror in an isolated Blender scene."""
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/world-v1/wardrobe-entrance'
WORK = ROOT / '.runtime/wardrobe-entrance'
SIGNS = [
    ('fascia', '月影换装室', 8.4, 1.35, -10.8, 53.62, 9.18),
    ('fingerpost', '换装室', 2.3, .76, -2.35, 54.8, 6.9),
    ('mirror-caption', '试衣镜', 1.42, .37, -8.7, 41.66, 7.06),
]

def paint_signs(font_path):
    from PIL import Image, ImageDraw, ImageFont
    for name, label, width, height, *_ in SIGNS:
        h = 256
        w = round(h * width / height)
        bg, rim, letters = '#133733', '#bf9d65', '#e1d6b9'
        image = Image.new('RGB', (w, h), bg)
        ink = ImageDraw.Draw(image)
        for inset, line in [(8, 4), (16, 2)]:
            ink.rounded_rectangle((inset,inset,w-1-inset,h-1-inset), radius=10, outline=rim, width=line)
        font = ImageFont.truetype(font_path, int(h * (.61 if name=='fingerpost' else .65)))
        if name=='fascia':
            # Brass clothes hanger, readable at the gate without an English subtitle.
            cx, cy = int(h*.77), int(h*.47)
            ink.arc((cx-16,cy-42,cx+16,cy-10), 155, 475, fill=rim, width=6)
            ink.line([(cx+2,cy-10),(cx+2,cy+1),(cx-61,cy+36),(cx+61,cy+36),(cx+2,cy+1)], fill=rim, width=7)
            ink.line((h*1.34,h*.25,h*1.34,h*.75),fill=rim,width=2)
            left = int(h*1.43)
        elif name=='fingerpost':
            ink.line([(h*.71,h*.66),(h*.39,h*.34)], fill=letters, width=17)
            ink.line([(h*.39,h*.56),(h*.39,h*.34),(h*.61,h*.34)], fill=letters, width=17)
            left = int(h*.91)
        else:
            left = 0
        ink.text(((left+w)/2,h*.49),label,font=font,fill=letters,anchor='mm',stroke_width=1)
        image.save(WORK / (name+'.png'))

def make_model():
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)

    def metal(name,color,roughness,metallic):
        material=bpy.data.materials.new(name)
        material.use_nodes=True
        node=next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        node.inputs['Base Color'].default_value=(*color,1)
        node.inputs['Roughness'].default_value=roughness
        node.inputs['Metallic'].default_value=metallic
        return material,node

    brass,_=metal('Tailor - aged brass',(.34,.20,.07),.34,.68)
    dark,_=metal('Tailor - painted standard',(.033,.075,.067),.48,.35)
    glass,node=metal('Tailor - silvered glass',(.49,.63,.65),.14,.7)
    node.inputs['Emission Color'].default_value=(.15,.23,.23,1)
    node.inputs['Emission Strength'].default_value=.18

    def prism(name,x,z,y,w,h,depth,side,face=None):
        # Eight-sided enamel casting. Front points toward the arriving player (game +Z).
        bevel=min(h*.14,w*.08)
        contour=[(-w/2+bevel,-h/2),(w/2-bevel,-h/2),(w/2,-h/2+bevel),
                 (w/2,h/2-bevel),(w/2-bevel,h/2),(-w/2+bevel,h/2),
                 (-w/2,h/2-bevel),(-w/2,-h/2+bevel)]
        verts=[(x+u,-z+v,y+t) for v in (0,depth) for u,t in contour]
        faces=[tuple(range(8)),tuple(reversed(range(8,16)))]
        faces.extend((i,i+8,(i+1)%8+8,(i+1)%8) for i in range(8))
        mesh=bpy.data.meshes.new(name); mesh.from_pydata(verts,[],faces); mesh.update()
        obj=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(obj)
        mesh.materials.append(side)
        if face:
            mesh.materials.append(face)
            mesh.polygons[0].material_index=1
        uv=mesh.uv_layers.new()
        for poly in mesh.polygons:
            for n,idx in enumerate(poly.loop_indices):
                vert=mesh.loops[idx].vertex_index
                u,t=contour[vert%8]
                if poly.index<2:
                    value=(.5+u/w,.5+t/h)
                else:
                    value=((0,0),(1,0),(1,1),(0,1))[n]
                uv.data[idx].uv=value
        return obj

    for name,_,w,h,x,z,y in SIGNS:
        painted,node=metal('Tailor - '+name+' kiln enamel',(.12,.24,.21),.53,.05)
        image=bpy.data.images.load(str(WORK/(name+'.png'))); image.pack()
        tex=painted.node_tree.nodes.new('ShaderNodeTexImage');tex.image=image
        for socket in ('Base Color','Emission Color'):
            painted.node_tree.links.new(tex.outputs['Color'],node.inputs[socket])
        node.inputs['Emission Strength'].default_value=.095
        prism('Tailor '+name,x,z,y,w,h,.14,brass,painted)
    prism('Tailor guide post',-2.35,54.69,5.43,.13,2.50,.12,dark)
    prism('Tailor guide footing',-2.35,54.74,4.12,.32,.24,.27,brass)
    prism('Tailor mirror surround',-8.7,41.59,5.65,1.65,2.5,.16,brass)
    prism('Tailor mirror silver',-8.7,41.602,5.65,1.47,2.3,.022,glass)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK/'wardrobe-signs.blend'))
    target=OUT/'atelier-signs.glb'
    result=bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',export_yup=True,export_animations=False)
    assert result=={'FINISHED'}
    data=target.read_bytes()
    pack={'asset':{'id':'wardrobe-wayfinding','kind':'architecture','url':'/assets/world-v1/wardrobe-entrance/atelier-signs.glb',
                   'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}}
    (OUT/'layout.json').write_text(json.dumps(pack,indent=2)+'\n',encoding='utf8')

if __name__=='__main__':
    WORK.mkdir(parents=True,exist_ok=True)
    OUT.mkdir(parents=True,exist_ok=True)
    if '--make-model' in sys.argv:
        make_model()
    else:
        paint_signs(sys.argv[2])
        subprocess.run([sys.argv[1],'-b','--factory-startup','--python-exit-code','1','-P',__file__,'--','--make-model'],check=True)
