import bpy,importlib.util,math,random,json
from array import array
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree
root=Path(r'C:/Users/ROG/Desktop/507/halloween-park/assets/production/player-harry-nimbus-k/harry-01');out=root/'attempt18-portrait';s=bpy.context.scene
spec=importlib.util.spec_from_file_location('h18fibers',root/'attempt18-hair-study/portrait_hair_fibers.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
report=mod.apply(s,out/'fiber-groom-report.json')
mat=bpy.data.materials.new('Harry18_Natural_Brow_Hair');mat.use_nodes=True
bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED');bs.inputs['Base Color'].default_value=(.024,.009,.004,1);bs.inputs['Roughness'].default_value=.71
body=s.objects['Harry_Continuous_Body'];tree=BVHTree.FromObject(body,bpy.context.evaluated_depsgraph_get())
rng=random.Random(181904)
for side in [-1,1]:
    data=bpy.data.hair_curves.new('Harry18_Brow_Fibers_'+str(side));data.add_curves([4]*260)
    positions=array('f');radii=array('f')
    for k in range(260):
        t=rng.random();x=side*(.0145+t*.038)
        z=1.4858+.0018*math.sin(t*math.pi)-.0014*t+rng.gauss(0,.00062)*(1-.55*t)
        length=rng.uniform(.0014,.0035)*(1-.35*t)
        for j in range(4):
            u=j/3;xx=x+side*length*.7*u;zz=z+length*.6*u
            hit=tree.ray_cast(Vector((xx,.30,zz)),Vector((0,-1,0)),.3)[0]
            yy=(hit.y if hit else .12)+.00018+math.sin(u*math.pi)*.00012
            positions.extend((xx,yy,zz));radii.append(.000026*(1-.82*u))
    data.position_data.foreach_set('vector',positions)
    data.attributes.new('radius','FLOAT','POINT').data.foreach_set('value',radii)
    data.materials.append(mat);ob=bpy.data.objects.new('Harry18_Brow_Fibers_'+str(side),data);s.collection.objects.link(ob)
    ob.parent=s.objects['HARRY_PLAYER_RIG'];ob.parent_type='BONE';ob.parent_bone='HARRY_Head';bpy.context.view_layer.update();ob.matrix_world.identity()
    old=s.objects['Harry_Eyebrow_'+str(side)];old.hide_render=True;old.hide_set(True)
s.camera.location=(0,2.1,1.47);s.camera.rotation_euler=(Vector((0,.02,1.448))-s.camera.location).to_track_quat('-Z','Y').to_euler();s.camera.data.ortho_scale=.36
bpy.ops.wm.save_as_mainfile(filepath=str(out/'editable.blend'))
s.render.filepath=str(out/'04-fine-hair-face.png');bpy.ops.render.render(write_still=True)
result={'groom':report,'eyebrows':520,'render':s.render.filepath}
