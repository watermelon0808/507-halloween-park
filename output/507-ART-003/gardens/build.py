"""Blender 5.2 background run. Input cache was populated with acquire.py."""
import bpy, json, math, sys, numpy as np
from mathutils import Matrix,Vector
from pathlib import Path
ROOT=Path(__file__).resolve().parent
CACHE=Path(sys.argv[sys.argv.index('--')+1]); MODEL=ROOT/'models'
OLD=ROOT.parents[1]/'507-ART-002/samples'
SOURCES=[
 ('tuft',OLD/'plant/grass-tuft.glb',None,.17,300),
 ('gazania',OLD/'garden/flower-gazania-1k.glb',['_d_LOD0','_e_LOD0','_h_LOD0'],.34,1260),
 ('sorrel',CACHE/'shrub_sorrel_01/source.gltf',['_b','_d','_f'],.26,560),
 ('shrub',CACHE/'shrub_02/source.gltf',['_a','_b','_c'],1.17,2400)]
def open_corollas(mesh,count):
    """Identify the actual photographed fresh ray florets on UV; keep their scanned form."""
    img=next(n.image for n in mesh.materials[0].node_tree.nodes if n.type=='TEX_IMAGE' and n.image and 'diff' in n.image.name)
    w,h=img.size;pixels=np.empty(w*h*4,dtype='f4');img.pixels.foreach_get(pixels);pixels=pixels.reshape(h,w,4)
    uv=mesh.uv_layers.active.data;points=[]
    for face in mesh.polygons:
        u=sum(uv[i].uv.x for i in face.loop_indices)/len(face.vertices)
        v=sum(uv[i].uv.y for i in face.loop_indices)/len(face.vertices)
        r,g,b,_=pixels[min(h-1,max(0,int(v*h))),min(w-1,max(0,int(u*w)))]
        if r>.18 and r>g*1.65 and g>b*1.55:points.append(tuple(face.center))
    X=np.array(points);assert len(X)>30
    centers=[X[0]]
    while len(centers)<count:centers.append(X[np.argmax(np.min(np.linalg.norm(X[:,None,:]-np.array(centers)[None,:,:],axis=2),axis=1))])
    centers=np.array(centers)
    for i in range(16):
        labels=np.argmin(np.linalg.norm(X[:,None,:]-centers[None,:,:],axis=2),axis=1)
        centers=np.array([X[labels==k].mean(axis=0) for k in range(count)])
    for vert in mesh.vertices:
        p=np.array(vert.co);j=np.argmin(np.linalg.norm(centers-p,axis=1));delta=p-centers[j]
        # Leave the supporting stem below the receptacle unchanged. Preserve the existing flower tilt.
        weight=min(1,max(0,(.052-np.linalg.norm(delta))/.017))*min(1,max(0,(delta[2]+.034)/.022))
        vert.co=p+delta*weight*1.14
    mesh.update()

model_stats=[]
for key,src,variants,width,cap in SOURCES:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src),import_pack_images=True)
    objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
    if variants: objs=[next(o for o in objs if o.name.endswith(t)) for t in variants]
    meshes=[]
    for i,o in enumerate(objs):
        # Remove the catalogue grid translation, preserving each specimen and its natural tilt.
        data=o.data.copy();matrix=o.matrix_world.copy();matrix.translation=Vector((0,0,0));data.transform(matrix)
        if key=='gazania':open_corollas(data,[1,2,4][i])
        coords=[v.co for v in data.vertices]
        xmin,ymin,zmin=[min(p[a] for p in coords) for a in range(3)];xmax,ymax,zmax=[max(p[a] for p in coords) for a in range(3)]
        roots=[p for p in coords if p.z<zmin+.06*(zmax-zmin)]
        foot=Vector((sum(p.x for p in roots)/len(roots),sum(p.y for p in roots)/len(roots),zmin))
        scale=width/max(xmax-xmin,ymax-ymin)
        data.transform(Matrix.Scale(scale,4) @ Matrix.Translation(-foot))
        for level,limit in [(0,cap),(1,max(56,round(cap*.3)))]:
            node=bpy.data.objects.new(f'{key}_{i}_L{level}',data.copy())
            bpy.context.collection.objects.link(node);bpy.context.view_layer.objects.active=node
            mesh=node.data;mesh.calc_loop_triangles();tri=len(mesh.loop_triangles)
            if tri>limit:
                modifier=node.modifiers.new('Plant silhouette budget','DECIMATE')
                modifier.ratio=limit/tri
                bpy.ops.object.modifier_apply(modifier=modifier.name)
            mesh=node.data;mesh.calc_loop_triangles()
            # Authors may provide unwelded double-sided leaf cards; preserve these and their UV seams.
            mat=mesh.materials[0];mat.use_backface_culling=False
            meshes.append(node);model_stats.append(dict(node=node.name,sourceNode=o.name,tris=len(mesh.loop_triangles),width=round(width,3),height=round((zmax-zmin)*scale,3)))
    bpy.ops.object.select_all(action='DESELECT')
    for node in meshes:node.select_set(True)
    target=MODEL/(key+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(target),use_selection=True,export_format='GLB',export_animations=False,
        export_cameras=False,export_lights=False,export_yup=True,export_tangents=False)
    print('507PLANT',key,model_stats[-1])
(ROOT/'plant-meshes.json').write_text(json.dumps(model_stats,indent=2),encoding='utf8')

