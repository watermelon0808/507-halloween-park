"""Open the R1 master with Blender to verify both season sets and the published GLB."""
from pathlib import Path
import hashlib
import json
import struct
import sys
import bpy

HERE=Path(__file__).resolve().parent
OLD=HERE.parents[1]/'507-ART-001/model'
SOURCE=HERE.parents[1]/'507-ART-001-material-study/source/white_sandstone_blocks_02'
def persist(name,data):
    (HERE/name).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
def fingerprint(path):
    return dict(bytes=path.stat().st_size,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
def load_glb(path):
    b=path.read_bytes()
    n=struct.unpack_from('<I',b,12)[0]
    return json.loads(b[20:20+n]),b[28+n:]
def geometry(path):
    g,b=load_glb(path)
    def counts(node):
        mesh=g['meshes'][node['mesh']]
        return len(mesh['primitives']),sum(g['accessors'][pr['indices']]['count']//3 for pr in mesh['primitives'])
    nodes=[n for n in g['nodes'] if 'mesh' in n]
    phases={}
    for phase in ('day','night','all'):
        subset=[n for n in nodes if phase=='all' or n.get('extras',{}).get('season',phase)==phase]
        counts_phase=[counts(n) for n in subset]
        phases[phase]=dict(meshNodes=len(subset),primitives=sum(c[0] for c in counts_phase),
                           trianglesInstanced=sum(c[1] for c in counts_phase))
    return dict(**fingerprint(path),meshNodes=len(nodes),materials=len(g['materials']),
        geometryMeshes=len(g['meshes']),uniqueMeshPrimitives=sum(len(m['primitives']) for m in g['meshes']),
        trianglesUnique=sum(g['accessors'][p['indices']]['count']//3 for m in g['meshes'] for p in m['primitives']),
        phases=phases,embeddedImages=[dict(name=i['name'],mime=i['mimeType'],
            bytes=g['bufferViews'][i['bufferView']]['byteLength']) for i in g['images']])
sys.path.insert(0,str(Path.home()/'Desktop/GPT SKILL LIST/skills/blender-asset-qa/scripts'))
import qa_check
master=HERE/'eclipse-gate-art001-r1.blend'
assert Path(bpy.data.filepath).resolve()==master.resolve()
g=HERE/'eclipse-gate-art001-r1.glb'
stats=dict(baseline=geometry(OLD/'eclipse-gate-art001.glb'),candidate=geometry(g),
           editableMaster=fingerprint(master),blender=bpy.app.version_string,
           packedImages=[dict(name=i.name,dimensions=list(i.size),colorspace=i.colorspace_settings.name,
                              packed=bool(i.packed_file)) for i in bpy.data.images if i.type=='IMAGE'],
           thirdParty=json.loads((SOURCE/'source.json').read_text(encoding='utf8')),
           channelDerivation='R1 stone uses cropped intact faces of the CC0 scan, original courses, mortar, abrasions and conditional height. Blue roofs use project-authored tapered UVs, staggered slate and local lap weathering. Original vault map remains in place.',
           scaleMetres={'ashlarRepeat':[8,8],'ashlarCourseHeightAverage':.667,'cutTrimProjection':2.36,
                       'slateHorizontalProjection':3.18,'slateSlopeProjection':2.93},
           productionTextures={f.name:fingerprint(f) for f in sorted((HERE/'textures').glob('*'))},
           immutableSourcePhases='Existing shutter, banners, opal panes, lamp meshes and all emission controls retained. Day-only bevel material is intended for gate-specific environment reflection in the isolated viewer.')
persist('model-statistics.json',stats)
for season in ('day','night'):
    names=[o.name for o in bpy.context.scene.objects if o.type=='MESH' and o.get('season',season)==season]
    result=qa_check.run(objects=names,profile='game',eps=.001,tol=.004)
    persist('qa-'+season+'.json',result)
    print(season,result['pass'],result['errors'])

