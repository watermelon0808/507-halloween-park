"""Run authoring QA for both switch states separately and collect transport facts."""
import bpy,sys,json,struct,hashlib
from pathlib import Path
out=Path(__file__).resolve().parent
skill=Path.home()/'Desktop/GPT SKILL LIST/skills/blender-asset-qa/scripts'
sys.path.insert(0,str(skill));import qa_check
for season in ['day','night']:
    objects=[o.name for o in bpy.context.scene.objects if o.type=='MESH' and o.get('season',season)==season]
    result=qa_check.run(objects=objects,profile='game',eps=.001,tol=.004)
    (out/('qa-'+season+'.json')).write_text(json.dumps(result,indent=2),encoding='utf-8')
    print(season,len(result['errors']),len(result['warnings']))
glb=out/'eclipse-gate-art001.glb'
raw=glb.read_bytes();length=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+length])
def tris(mesh):return sum(g['accessors'][p['indices']]['count']//3 for p in mesh['primitives'])
assets={p.name:{'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in [glb,glb.with_suffix('.blend'),*sorted((out/'textures').glob('*.png'))]}
report={'files':assets,'trianglesUnique':sum(map(tris,g['meshes'])),'trianglesAllNodes':sum(tris(g['meshes'][n['mesh']]) for n in g['nodes'] if 'mesh' in n),'primitivesUnique':sum(len(m['primitives']) for m in g['meshes']),'meshNodes':sum('mesh' in n for n in g['nodes']),'materialsCount':len(g['materials']),'textures':[{k:x[k] for k in ('name','mimeType') if k in x} for x in g['images']],'meshTriangles':{m['name']:tris(m) for m in g['meshes']},'units':'metres; Three.js world-space identity; Blender north=+Y, front=-Y.','wallTextureScaleM':[4,4],'original':json.loads((out/'source-survey.json').read_text())}
(out/'model-statistics.json').write_text(json.dumps(report,indent=2),encoding='utf-8')

