import bpy,bmesh,math,json
from pathlib import Path
from mathutils import Vector
s=bpy.context.scene;report={'iris':{},'shoulder':{}}
for ob in s.objects:
    if ob.name.startswith('Harry_Iris_'):
        old=(len(ob.data.vertices),len(ob.data.polygons));bm=bmesh.new();bm.from_mesh(ob.data)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.000001)
        bmesh.ops.dissolve_degenerate(bm,edges=list(bm.edges),dist=.0000002)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(ob.data);bm.free();ob.data.update()
        report['iris'][ob.name]={'before':old,'after':[len(ob.data.vertices),len(ob.data.polygons)]}
robe=s.objects['Harry_Connected_Tailored_Robe']
if not robe.get('h18_shoulder_final_drape'):
    count=0;maxd=0
    for v in robe.data.vertices:
        p=v.co;ax=abs(p.x)
        lateral=math.exp(-((ax-.155)/.048)**4)
        vertical=math.exp(-((p.z-1.305)/.050)**4)
        dz=.022*lateral*vertical
        if dz>1e-6:p.z-=dz;count+=1;maxd=max(maxd,dz)
    robe.data.update();robe['h18_shoulder_final_drape']=True
    report['shoulder']={'moved':count,'maxDownMetres':maxd}
for name in ['H18_Charcoal_WovenWool','H18_DarkWine_WovenLining']:
    mat=bpy.data.materials.get(name)
    if mat:
        bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        bs.inputs['Sheen Weight'].default_value=.045;bs.inputs['Specular IOR Level'].default_value=.12
for ob in s.objects:
    if ob.name.startswith('Harry18_Brow_Fibers_'):
        # Correct explicit bone-relative transform and retain soft eyebrow taper.
        from mathutils import Matrix
        ob.matrix_world=Matrix.Identity(4)
        rad=ob.data.attributes.get('radius')
        for item in rad.data:item.value*=1.35
Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01/attempt18-portrait/detail-cleanup-report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
result=report
