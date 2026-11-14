"""Read selected G character sources without altering them; H modeling inventory."""
from pathlib import Path
import argparse,bpy,hashlib,json,sys
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
P=argparse.ArgumentParser();P.add_argument('--characters',default='sally,dagon,harry');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
OUT=ROOT/'assets/production/world-v1/cast-detail-h';OUT.mkdir(exist_ok=True)
index=json.loads((ROOT/'assets/production/world-v1/cast-detail-g/art-index.json').read_text(encoding='utf8'))
records=[]
for batch in index['batches']:
    selected=set(batch['characterIds'])if args.characters=='all'else set(batch['characterIds'])&set(args.characters.split(','))
    if not selected:continue
    layout=json.loads((ROOT/batch['layout']).read_text(encoding='utf8'));source=ROOT/layout['source']
    digest=hashlib.sha256(source.read_bytes()).hexdigest();assert digest==layout['sourceSha256']
    bpy.ops.wm.open_mainfile(filepath=str(source))
    for row in layout['characters']:
        if row['id']not in selected:continue
        root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']]
        if rig.animation_data:
            rig.animation_data.action=None
            for t in rig.animation_data.nla_tracks:t.mute=True
        for bone in rig.pose.bones:bone.matrix_basis.identity()
        bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
        objects=[]
        for ob in root.children_recursive:
            if ob.type!='MESH':continue
            points=[ob.matrix_world@v.co for v in ob.data.vertices];ob.data.calc_loop_triangles()
            objects.append({'name':ob.name,'vertices':len(points),'triangles':len(ob.data.loop_triangles),'min':[min(p[k]for p in points)for k in range(3)],'max':[max(p[k]for p in points)for k in range(3)],'materials':[m.name for m in ob.data.materials if m],'groups':[g.name for g in ob.vertex_groups]})
        records.append({'id':row['id'],'source':layout['source'],'sourceSha256':digest,'metadata':row,'objects':objects,'bones':[{'name':b.name,'head':list(b.head_local),'tail':list(b.tail_local),'parent':b.parent.name if b.parent else None}for b in rig.data.bones],'actions':[{'name':a.name,'frames':list(a.frame_range)}for a in bpy.data.actions if a.name.startswith(row['id']+'__')]})
        print('H_SOURCE_INVENTORY',row['id'],len(objects),sum(q['triangles']for q in objects),flush=True)
target=OUT/'selected-G-source-inventory.json';target.write_text(json.dumps({'scope':'Read-only selected G source inventory, no visual approval','characters':records},ensure_ascii=False,indent=2)+'\n',encoding='utf8')
