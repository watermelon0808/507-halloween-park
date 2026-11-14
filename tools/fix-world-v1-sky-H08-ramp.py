from pathlib import Path
import bpy,bmesh,ast,json,hashlib,re,math
from mathutils import Vector
ROOT=Path.cwd();OUT=ROOT/'assets/production/world-v1/sky-world-H-08';l=json.loads((OUT/'layout.json').read_text(encoding='utf8'));sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest();bpy.ops.wm.open_mainfile(filepath=str(ROOT/l['source']));o=bpy.data.objects['H08 real ascending front gate link deck'];material=o.data.materials[0];verts=[tuple(o.data.vertices[i].co)for i in range(4)];data=bpy.data.meshes.new('H08 corrected uphill deck physical top');data.from_pydata(verts,[],[(0,1,2,3)]);data.update();data.materials.append(material);uv=data.uv_layers.new(name='H_metre_scaled_PBR')
for loop in data.loops:p=data.vertices[loop.vertex_index].co;uv.data[loop.index].uv=(p.x/5,p.y/5)
o.data=data;o.data.calc_loop_triangles();assert o.data.polygons[0].normal.z>0
supports=json.loads((OUT/'floor-support.json').read_text(encoding='utf8'));supports['walkSurfaces']=[s for s in supports['walkSurfaces']if s['sourceNode']!=o.name]
for i,t in enumerate(o.data.loop_triangles):supports['walkSurfaces'].append({'id':'H08:floor:'+o.name+':'+str(i),'sourceNode':o.name,'gameVertices':[[o.data.vertices[k].co.x,o.data.vertices[k].co.z,-o.data.vertices[k].co.y]for k in t.vertices]})
mod=o.modifiers.new('Correct downward bridge slab thickness','SOLIDIFY');mod.thickness=.65;mod.offset=-1;bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name);o.data.calc_loop_triangles();exact=json.loads((OUT/'exact-solid-meshes.json').read_text(encoding='utf8'));row=next(r for r in exact['meshes']if r['node']==o.name);row['verticesNative']=[list(v.co)for v in o.data.vertices];row['triangles']=[list(t.vertices)for t in o.data.loop_triangles]
def write(p,v):Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
write(OUT/'floor-support.json',supports);write(OUT/'exact-solid-meshes.json',exact);source=OUT/'editable-ramp01.blend';assert not source.exists();bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(source));l['source']=source.relative_to(ROOT).as_posix();l['sourceSha256']=sha(source);l['sourceFix']='Ramp open-face normal corrected; actual support plane preserved, physical slab extrudes down. Original first CPU blend retained.'
tree=ast.parse((ROOT/'tools/world-v1-build-sky-world-H.py').read_text(encoding='utf8'));env=dict(globals());exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in['merge','select_root','export']],type_ignores=[]),'H export helper','exec'),env)
for a in l['assets']:
 root=bpy.data.objects[a['rootNode']];env['merge'](root);a.update(env['export'](root,OUT/'staging'/(a['id']+'-ramp01.glb')))
write(OUT/'layout.json',l);print('H08_RAMP_SOURCE_FIXED',l['sourceSha256'])
