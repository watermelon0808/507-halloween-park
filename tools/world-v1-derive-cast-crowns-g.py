"""Remove legacy F hair caps from independent G sources, retaining all real props."""
from pathlib import Path
import argparse,ast,bpy,bmesh,hashlib,json,math,re,sys
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/cast-detail-g'
P=argparse.ArgumentParser();P.add_argument('--parent',required=True);P.add_argument('--revision',required=True);P.add_argument('--render-only',action='store_true');P.add_argument('--gpu',action='store_true');P.add_argument('--only',default='');P.add_argument('--views',default='front,back,profile,face');P.add_argument('--max-seconds',type=float,default=0);P.add_argument('--resume',action='store_true');args=P.parse_args(sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else[])
TARGET=BASE/(args.parent.rsplit('-',1)[0]+'-'+args.revision);FPS=30;TAU=math.tau
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,x):Path(p).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
tree=ast.parse((ROOT/'tools/world-v1-build-cast-detail-g.py').read_text(encoding='utf8'));names={'objects','remove','vertex_ao','bounds','merge_runtime','render'};env={**globals(),'CTX':{},'DELTA':[]};exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in names],type_ignores=[]),'G derivative helpers','exec'),env)
def build():
    parent=json.loads((BASE/args.parent/'layout.json').read_text(encoding='utf8'));assert sha(ROOT/parent['source'])==parent['sourceSha256'];TARGET.mkdir(parents=True,exist_ok=True);(TARGET/'textures').mkdir(exist_ok=True)
    if(TARGET/'editable.blend').exists():raise RuntimeError('Preserve source and increment revision.')
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/parent['source']));bpy.context.preferences.filepaths.save_version=0
    changes=json.loads((BASE/args.parent/'model-delta.json').read_text(encoding='utf8'))['characters'];roots=[]
    for row in parent['characters']:
        root=bpy.data.objects[row['characterRoot']];rig=bpy.data.objects[row['rig']];roots.append(root);rig.animation_data.action=None
        for track in rig.animation_data.nla_tracks:track.mute=True
        for pb in rig.pose.bones:pb.matrix_basis.identity()
    bpy.context.scene.frame_set(0);bpy.context.view_layer.update()
    for row in parent['characters']:
        root=bpy.data.objects[row['characterRoot']];delta=next(r for r in changes if r['id']==row['id']);env['CTX'].clear();env['CTX'].update(id=row['id'],root=root,rig=bpy.data.objects[row['rig']],prefix='C_'+row['id'].replace('-','_')+'_');env['DELTA'].append(delta);deleted=[]
        for ob in list(env['objects']()):
            name=ob.name.lower()
            if'__g 'not in name and'hair'in name and'crown'in name and not any(k in name for k in['pin','bow','band','ornament']):deleted.append(ob.name);env['remove'](ob)
        if deleted:
            env['vertex_ao']();message='Removed '+str(len(deleted))+' retained legacy hair-crown shells/strands; continuous G scalp remains the single main cap, actual hats/updos retained.';row['modelChanges'].append(message);delta['changes'].append(message)
        row['visualReviewed']=False;row['userApproved']=False;lo,hi=env['bounds'](root);row['boundsNative']={'min':lo,'max':hi};row['height']=hi[2]-lo[2];row['radius']=max(math.hypot(p.x,p.y)for ob in env['objects']()for p in[ob.matrix_world@v.co for v in ob.data.vertices])
        for track in bpy.data.objects[row['rig']].animation_data.nla_tracks:track.mute=False
    bpy.context.scene.frame_set(0);bpy.ops.outliner.orphans_purge(do_recursive=True);files=[]
    images={n.image for ob in bpy.context.scene.objects if ob.type=='MESH'for mat in ob.data.materials if mat and mat.use_nodes for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'and n.image}
    for im in images:
        if im.type!='IMAGE'or not im.has_data:continue
        p=TARGET/'textures'/(re.sub(r'[^A-Za-z0-9_.-]','_',im.name)+'.png');im.filepath_raw=str(p);im.file_format='PNG';im.save();im.pack();files.append(p.relative_to(ROOT).as_posix())
    source=TARGET/'editable.blend';bpy.ops.wm.save_as_mainfile(filepath=str(source));env['merge_runtime'](roots);stage=TARGET/'staging';stage.mkdir(exist_ok=True);glb=stage/'characters.glb';bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',export_yup=True,export_extras=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_cameras=False,export_lights=False)
    import struct
    data=glb.read_bytes();g=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]]);id=parent['id'].rsplit('-',1)[0]+'-'+args.revision;layout={**parent,'id':id,'asset':{'id':id,'runtime':glb.relative_to(ROOT).as_posix()},'characterAssetIds':[id],'source':source.relative_to(ROOT).as_posix(),'sourceSha256':sha(source),'runtime':glb.relative_to(ROOT).as_posix(),'runtimeSha256':sha(glb),'pbrImages':files,'triangles':sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes']for p in m['primitives']),'upstreamSource':parent['source'],'upstreamSourceSha256':parent['sourceSha256'],'available':False,'userApproved':False,'reviewStatus':'Independent structural candidate with old duplicate crowns removed. Original-work refinement remains unaccepted.'}
    write(TARGET/'layout.json',layout);write(stage/'layout.json',layout);write(TARGET/'model-delta.json',{'characters':changes});print('DERIVED_G_CROWNS',id,len(data),flush=True)
if args.render_only:env['render']()
else:build()
