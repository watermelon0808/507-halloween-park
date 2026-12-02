"""Reimport final GLB files independently. Check single visible variants to exclude intentional
catalogue overlap among LODs/alternatives. Supply installed blender-asset-qa scripts as argv."""
from pathlib import Path
import sys,bpy,json,hashlib
root=Path(__file__).resolve().parent
sys.path.insert(0,sys.argv[sys.argv.index('--')+1])
import qa_check
out={}
for path in sorted((root/'models').glob('*.glb')):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path),import_pack_images=True)
    members={}
    for o in bpy.context.scene.objects:
        if o.type!='MESH': continue
        o.data.calc_loop_triangles()
        report=qa_check.run(objects=[o.name],profile='game')
        precision=qa_check.run(objects=[o.name],profile='game',eps=.00001)
        members[o.name]={'tris':len(o.data.loop_triangles),'minZ':min(v.co.z for v in o.data.vertices),'errors':report['errors'],'warnings':report['warnings'],
            'coplanarPairsAt1mm':report.get('z_fighting',[]),'errorsAt10MicronPlaneDistance':precision['errors']}
    out[path.name]={'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'bytes':path.stat().st_size,'members':members}
(root/'blender-check.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')

