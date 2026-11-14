"""CPU-only independent reopen of the compressed K source; never saves it."""
from pathlib import Path
import bpy,bmesh,hashlib,json,math
ROOT=Path(__file__).resolve().parents[1];FOLDER=ROOT/'assets/production/world-v1/ghost-refinement-k/pearl-04';layout=json.loads((FOLDER/'layout.json').read_text(encoding='utf8'));source=ROOT/layout['source'];sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();before=sha(source)
assert before==layout['sourceSha256'];bpy.ops.wm.open_mainfile(filepath=str(source));records=[]
for definition in layout['templates']+[layout['guide']['template']]:
    body=bpy.data.objects[definition['bodyNode']];keys=body.data.shape_keys.key_blocks;assert all(key.value==0 for key in keys);assert [k.name for k in keys][1:]==definition['morphNames'];basis=keys['Basis'];head=[v.index for v in body.data.vertices if v.co.z>=definition['fixedHeadStartY']]
    bm=bmesh.new();bm.from_mesh(body.data);boundary=sum(e.is_boundary for e in bm.edges);nonmanifold=sum(not e.is_manifold for e in bm.edges);volume=bm.calc_volume(signed=True);bm.free();assert boundary==nonmanifold==0 and volume>0
    targetRecords=[]
    for key in list(keys)[1:]:
        maximum=max((key.data[i].co-basis.data[i].co).length for i in range(len(basis.data)));headMaximum=max((key.data[i].co-basis.data[i].co).length for i in head);assert headMaximum==0;assert math.isfinite(maximum)
        targetRecords.append({'name':key.name,'idleValue':key.value,'maxDisplacement':maximum,'maxHeadDisplacement':headMaximum})
    records.append({'id':definition['id'],'rootLocation':list(body.parent.location),'closedVolume':volume,'boundaryEdges':boundary,'nonmanifoldEdges':nonmanifold,'shapeKeys':targetRecords,'headVertices':len(head),'sourceBodyHeight':max(v.co.z for v in body.data.vertices)-min(v.co.z for v in body.data.vertices)})
assert sha(source)==before
report={'schemaVersion':1,'passed':True,'source':layout['source'],'sourceSha256':before,'compressedSourceMagic':source.read_bytes()[:4].hex(),'sourceReopenedInActualBlender':True,'sourceSavedOrModified':False,'sceneLights':sum(o.type=='LIGHT'for o in bpy.data.objects),'records':records}
(FOLDER/'source-reopen-proof.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8');print('K_SOURCE_REOPEN_PROOF',len(records),'all independent zero-idle morphs, closed volumes, no source write')
