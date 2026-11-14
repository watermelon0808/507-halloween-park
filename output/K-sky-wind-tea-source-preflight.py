import bpy,json,pathlib,hashlib
from mathutils import Vector
p=pathlib.Path('assets/production/world-v1/sky-world-H-08/editable-ramp01.blend');bpy.ops.wm.open_mainfile(filepath=str(p));names=['H08 western harbor link continuous open rail -1','H08 western harbor link railing post -13','H08 real western harbor link deck'];records=[]
for n in names:
 o=bpy.data.objects[n];records.append({'name':n,'type':o.type,'parent':o.parent.name if o.parent else None,'matrix':[float(x)for rr in o.matrix_world for x in rr],'materials':[m.name for m in o.data.materials],'properties':{k:str(o[k])for k in o.keys()},'vertices':len(o.data.vertices),'polygons':len(o.data.polygons)})
pathlib.Path('output/K-sky-wind-tea-source-preflight.json').write_text(json.dumps({'source':str(p).replace('\\','/'),'sha':hashlib.sha256(p.read_bytes()).hexdigest(),'objects':records},ensure_ascii=False,indent=2),encoding='utf8');print(records)
