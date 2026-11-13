"""Lower only the new train's front hood after real FP review; preserve seats."""
import bpy,bmesh,json,struct,hashlib
from pathlib import Path
from mathutils import Matrix
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'assets/production/expanded-rides-v1'
bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'))
engine=bpy.data.objects['expanded-train-engine'];boiler=bpy.data.objects['Locomotive_riveted_boiler']
already_refined=abs(boiler.location.z-.85)<1e-6 and abs(boiler.scale.x-.75)<1e-6
boiler.scale.x=.75;boiler.scale.y=.65;boiler.location.z=.85
for obj in engine.children_recursive:
    if obj.type!='MESH' or already_refined:continue
    if obj.name.startswith('Boiler_copper_band'):
        for vertex in obj.data.vertices:vertex.co.x*=.75;vertex.co.z=.85+(vertex.co.z-1.02)*.65
    elif obj.name.startswith('Flared_locomotive_stack'):
        for vertex in obj.data.vertices:vertex.co.x*=.85;vertex.co.y*=.85;vertex.co.z=1.1+(vertex.co.z-1.37)*.3
    else:continue
    bm=bmesh.new();bm.from_mesh(obj.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(obj.data);bm.free();obj.data.update()
bpy.context.view_layer.update();bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'editable.blend'))
scene=bpy.context.scene;collection=bpy.data.collections['ASSET_EXPANDED_RIDES']
runtime_parts=[obj for obj in collection.all_objects if obj is not None and obj.get('runtime_key') and obj.name=='expanded-'+obj['runtime_key']]
old=json.loads((OUT/'report.json').read_text(encoding='utf-8'));seats_manifest=old['seat_templates'];titles={id:id for id in old['rides']}
builder=(BASE/'tools/build-expanded-rides.py').read_text(encoding='utf-8-sig')
section=builder.split('# A material-batched runtime derivative:',1)[1].split('# The source scene has all fourteen full assemblies.',1)[0]
section=section.split('\n',1)[1]
exec(compile(section,'expanded-runtime-export','exec'))
