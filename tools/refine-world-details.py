"""Source-preserving, review-driven refinement of this batch's own generated .blend."""
import ast, bpy, bmesh, json, hashlib, math, re, struct
from pathlib import Path
from mathutils import Vector, Matrix
BASE=Path(__file__).resolve().parents[1];OUT=BASE/'assets/production/world-details-v1';SOURCE_FILE=OUT/'editable.blend';REPORT_FILE=OUT/'report.json'
report=json.loads(REPORT_FILE.read_text(encoding='utf-8'))
if hashlib.sha256(SOURCE_FILE.read_bytes()).hexdigest()!=report['sourceSha256']:raise RuntimeError('Manual source changes detected; do not overwrite')
bpy.ops.wm.open_mainfile(filepath=str(SOURCE_FILE));scene=bpy.context.scene;collection=bpy.data.collections['ASSET_WORLD_DETAILS'];cache={};parts=[o for o in collection.all_objects if o.type=='MESH'];P=lambda p:Vector((p[0],-p[2],p[1]))
helper=(BASE/'tools/build-production-submarine.py').read_text(encoding='utf-8').split('# Complete new vehicle, authored here')[0]
for node in ast.parse(helper).body:
    if isinstance(node,ast.FunctionDef):exec(compile(ast.Module(body=[node],type_ignores=[]),str(BASE/'tools/build-production-submarine.py'),'exec'),globals())
iron=bpy.data.materials['WorldDetail_Blackened_Iron'];copper=bpy.data.materials['WorldDetail_Dark_Aged_Copper'];wood=bpy.data.materials['WorldDetail_Old_Walnut'];stone=bpy.data.materials['WorldDetail_Grey_Limestone'];wine=bpy.data.materials['WorldDetail_Oxblood_Leather_Enamel']
groups={o['assetKey']:o for o in collection.objects if o.get('assetKey')}
if not scene.get('world_details_refinement_v1'):
    planks=sorted([o for o in parts if o.name.startswith('diving_plank')],key=lambda o:-o.location.y)
    for i,obj in enumerate(planks):
        obj.location=P((312,.185,45+(i+.5)*7/len(planks)));obj.data.transform(Matrix.Diagonal((1,(7/len(planks)-.02)/.605,1,1)))
    for obj in parts:
        if obj.name.startswith('hat_ribbon'):
            obj.data.transform(Matrix.Translation(P((0,-1.85,0))));obj.location=P((0,1.85,0))
        if obj.name.startswith(('ghost_hollow_eye','ghost_mouth')):obj.data.transform(Matrix.Translation(P((0,0,.07))))
        if obj.name.startswith('copper_barrel_canopy'):
            bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj;mod=obj.modifiers.new('Actual_copper_roof_thickness','SOLIDIFY');mod.thickness=.035;bpy.ops.object.modifier_apply(modifier=mod.name)
    groups['shark-tail'].location=P((0,0,1.5))
    kelp=empty('kelp');kelp['assetKey']='kelp';groups['kelp']=kelp
    # Two curved, double-surfaced ribbon leaves, modeled in Blender at the root.
    for leaf in[-1,1]:
        vs=[];fs=[]
        for row in range(10):
            t=row/9;w=.10*math.sin(t*math.pi)*(.6 if leaf<0 else 1)
            for side in[-1,1]:vs.append((leaf*.08*t+side*w,t*(.9 if leaf<0 else 1.18),math.sin(t*4+leaf)*.06))
        for row in range(9):a=row*2;fs.append((a,a+1,a+3,a+2));fs.append((a+2,a+3,a+1,a))
        mesh('Authored_waving_kelp_leaf',vs,fs,wine,kelp)
    platform=lathe('Photo_set_carved_stone_dais',[(0,0),(0,3.55),(.04,3.75),(.12,3.75),(.16,3.60),(.16,0)],stone,groups['photo-set'],64)
    scene['world_details_refinement_v1']=True
    for obj in [o for o in parts if not o.data.uv_layers]:
        obj.data.uv_layers.new(name='UV_Authored_Metres');index=obj.active_material.get('atlas_tile',0)
        for face in obj.data.polygons:
            axes=[k for k in range(3)if k!=max(range(3),key=lambda k:abs(face.normal[k]))]
            for li in face.loop_indices:
                v=obj.data.vertices[obj.data.loops[li].vertex_index].co
                obj.data.uv_layers.active.data[li].uv=((index%3+.035+(v[axes[0]]%1)*.93)/3,(index//3+.035+(v[axes[1]]%1)*.93)/2)
    bpy.context.view_layer.update();bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE_FILE))
if not scene.get('world_details_memorial_v2'):
    for obj in list(groups['cemetery'].children):
        if obj.name.startswith('memorial_stone'):bpy.data.objects.remove(obj,do_unlink=True)
    for i in range(8):
        x=(i%4-1.5)*2.1;z=(i//4)*3-.9
        profile=[(-.46,0),(.46,0),(.46,.68)]+[(math.cos(a)*.46,.68+math.sin(a)*.46)for a in[j/20*math.pi for j in range(1,21)]]
        n=len(profile);vs=[(x+xx,.12+y,z+dz)for dz in[-.12,.12]for xx,y in profile];fs=[tuple(range(n-1,-1,-1)),tuple(range(n,n*2))]+[(j,(j+1)%n,(j+1)%n+n,j+n)for j in range(n)]
        obj=mesh('Carved_round_arch_headstone',vs,fs,stone,groups['cemetery'],.027,False)
        bpy.ops.object.select_all(action='DESELECT');obj.select_set(True);bpy.context.view_layer.objects.active=obj
        for mod in list(obj.modifiers):bpy.ops.object.modifier_apply(modifier=mod.name)
        for row in range(3):beam('Memorial_incised_mark',(x-.18,.62-row*.10,z+.132),(x+.18,.62-row*.10,z+.132),.008,iron,groups['cemetery'],6)
    parts=[o for o in collection.all_objects if o.type=='MESH']
    for obj in parts:
        if not obj.data.uv_layers:
            obj.data.uv_layers.new(name='UV_Authored_Metres');idx=int(obj.active_material.get('atlas_tile',0))
            for face in obj.data.polygons:
                for li in face.loop_indices:
                    v=obj.data.vertices[obj.data.loops[li].vertex_index].co;obj.data.uv_layers.active.data[li].uv=((idx%3+.03+(v.x%1)*.94)/3,(idx//3+.03+(v.z%1)*.94)/2)
    scene['world_details_memorial_v2']=True;bpy.context.view_layer.update();bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE_FILE))
if 'ocean-water-carrier' not in groups:
    water=empty('ocean-water-carrier');water['assetKey']='ocean-water-carrier';groups['ocean-water-carrier']=water
    vs=[(530,-.15,-10)];uvs=[(.5,.5)];fs=[];rings=64;sides=160
    for r in range(1,rings+1):
        rr=r/rings
        for i in range(sides):
            a=i/sides*math.tau;vs.append((530+math.cos(a)*230*rr,-.15,-10+math.sin(a)*190*rr));uvs.append((.5+math.cos(a)*rr*.5,.5-math.sin(a)*rr*.5))
    for i in range(sides):fs.append((0,1+(i+1)%sides,1+i))
    for r in range(rings-1):
        for i in range(sides):a=1+r*sides+i;b=1+r*sides+(i+1)%sides;fs.append((a,b,b+sides,a+sides))
    obj=mesh('Dense_authored_ocean_wave_surface',vs,fs,bpy.data.materials['WorldDetail_Thin_Glass'],water)
    obj.data.uv_layers.new(name='UV_Ocean_Planar_Exact')
    for face in obj.data.polygons:
        for li in face.loop_indices:obj.data.uv_layers.active.data[li].uv=uvs[obj.data.loops[li].vertex_index]
    # A narrow authored wet-stone edge surrounds the basin, with the harbor
    # entrance sector deliberately open. Existing water foam remains shader work.
    edge_v=[];edge_f=[]
    for r in[.9975,1.001]:
        for i in range(320):a=i/320*math.tau;edge_v.append((530+math.cos(a)*230*r,-.175,-10+math.sin(a)*190*r))
    for i in range(320):
        j=(i+1)%320;cx=(edge_v[i][0]+edge_v[j][0])/2;cz=(edge_v[i][2]+edge_v[j][2])/2
        if cx<323 and 34<cz<57:continue
        edge_f.append((i,j,j+320,i+320))
    obj=mesh('Wet_stone_ocean_waterline',edge_v,edge_f,stone,groups['ocean-environment']);obj.data.uv_layers.new(name='UV_Wet_Shore')
    for face in obj.data.polygons:
        for li in face.loop_indices:
            v=obj.data.vertices[obj.data.loops[li].vertex_index].co;obj.data.uv_layers.active.data[li].uv=((1+.03+(v.x%1)*.94)/3,(1+.03+(v.y%1)*.94)/2)
    parts=[o for o in collection.all_objects if o.type=='MESH'];bpy.context.view_layer.update();bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE_FILE))
if not scene.get('ocean_wave_glTF_uv_v2'):
    # Blender's exporter writes 1-V. Preserve Three's former CircleGeometry vUv
    # after export, including the original -worldZ planar orientation.
    for obj in groups['ocean-water-carrier'].children:
        if obj.type=='MESH':
            for uv in obj.data.uv_layers.active.data:uv.uv.y=1-uv.uv.y
    scene['ocean_wave_glTF_uv_v2']=True;bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE_FILE))
script=(BASE/'tools/build-world-details.py').read_text(encoding='utf-8')
tail=script[script.index("runtime=bpy.data.collections.new('RUNTIME_WORLD_DETAILS')"):]
if '--no-review' in __import__('sys').argv:tail=tail.split('# Same authored data')[0]
tail=tail.replace("group.hide_render=k0!=key","group.hide_render=k0!=key and not(key=='shark-body' and k0=='shark-tail')")
tail=tail.replace("('ghost','ghost-land',(4,3,-5)","('ghost','ghost-land',(4,3,5)")
exec(compile(tail,str(BASE/'tools/build-world-details.py'),'exec'),globals())
