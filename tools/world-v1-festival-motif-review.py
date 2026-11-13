"""Render a real Blender studio board of the authored festival mesh templates."""
from pathlib import Path
import bpy,sys,json,hashlib,math
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/festival'
source=OUT/'editable.blend';bpy.ops.wm.open_mainfile(filepath=str(source));scene=bpy.context.scene
for c in scene.collection.children:c.hide_render=True
col=bpy.data.collections.new('REVIEW_ONLY_FESTIVAL_MOTIFS');scene.collection.children.link(col)
items=['pumpkin-0','pumpkin-1','pumpkin-2','ghost-shroud','ghost-raised','bat-body','skull-mask','witch-hat','paper-lantern','harvest-barrel','straw-bale','candle']
for i,name in enumerate(items):
 x=(i%3)*3.3;n=(i//3)*3.0;o=bpy.data.objects.new('Review '+name,bpy.data.objects[name].data);col.objects.link(o);o.location=(x,n,0)
 if name=='bat-body':
  for part in['bat-left-wing','bat-right-wing']:
   wing=bpy.data.objects.new('Review '+part,bpy.data.objects[part].data);col.objects.link(wing);wing.location=(x,n,.5)
  o.location.z=.5
 if name.startswith('pumpkin'):o.scale=(1.3,1.3,1.3)
 text=bpy.data.curves.new('Studio caption '+name,'FONT');text.body=name.upper();text.size=.21;text.align_x='CENTER';text.extrude=.002;ob=bpy.data.objects.new(text.name,text);col.objects.link(ob);ob.location=(x,n-.95,.03);text.materials.append(bpy.data.materials['E2_ivory'])
floor=bpy.data.meshes.new('Studio floor');floor.from_pydata([(-3,-3,-.05),(10,-3,-.05),(10,12,-.05),(-3,12,-.05)],[],[(0,1,2,3)]);ob=bpy.data.objects.new('Studio floor',floor);col.objects.link(ob)
mat=bpy.data.materials.new('Studio dark slate');mat.diffuse_color=(.06,.08,.095,1);floor.materials.append(mat)
world=bpy.data.worlds.new('Studio world');world.use_nodes=True;scene.world=world;world.node_tree.nodes.get('Background').inputs['Color'].default_value=(.22,.28,.4,1);world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.45
for name,p,energy,color,size in[('Warm key',(-5,-5,13),1600,(1,.70,.43),8),('Cold rim',(9,9,12),1900,(.32,.62,1),7),('Front soft',(4,-3,8),700,(1,.88,.72),5)]:
 d=bpy.data.lights.new(name,'AREA');d.energy=energy;d.shape='DISK';d.size=size;d.color=color;o=bpy.data.objects.new(name,d);col.objects.link(o);o.location=p;o.rotation_euler=(Vector((3,4,0))-o.location).to_track_quat('-Z','Y').to_euler()
cd=bpy.data.cameras.new('Motif camera');cam=bpy.data.objects.new('Motif camera',cd);col.objects.link(cam);cam.location=(9,-15,21);cam.rotation_euler=(Vector((3.1,4.0,.55))-cam.location).to_track_quat('-Z','Y').to_euler();cd.type='ORTHO';cd.ortho_scale=16.4;scene.camera=cam
scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=True;pref=bpy.context.preferences.addons['cycles'].preferences;pref.compute_device_type='OPTIX';pref.get_devices()
for device in pref.devices:device.use=device.type=='OPTIX'
scene.cycles.device='GPU';scene.render.resolution_x=1500;scene.render.resolution_y=1500;scene.render.resolution_percentage=100;scene.render.image_settings.file_format='PNG';target=OUT/'authored-motif-board.png';scene.render.filepath=str(target);bpy.ops.render.render(write_still=True)
report=json.loads((OUT/'report.json').read_text(encoding='utf-8'));report['motifBoard']={'path':target.relative_to(ROOT).as_posix(),'sha256':hashlib.file_digest(target.open('rb'),'sha256').hexdigest(),'actualBlenderRender':True,'templates':items,'context':'Studio inspection of original authored templates, no game-world additions or source mutation'};(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('FESTIVAL_MOTIF_BOARD_READY',flush=True)
