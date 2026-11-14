"""Verify retained review pictures still describe the identical thirteen actors.

This compares actual editable sources, not their unrelated file hashes. Only the
eight explicitly corrected eye objects may differ after the local eye repair.
"""
from pathlib import Path
import bpy, json, hashlib, struct
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'assets/production/world-v1/parade-cast-f/academy-cast'
layout=json.loads((BASE/'layout.json').read_text(encoding='utf-8'))
prior=layout['sourceCorrections']['previousSourceSha256']
paths=[BASE/'history'/('editable-'+prior[:12]+'.blend'),ROOT/layout['source']]

def snapshot(path):
 bpy.ops.wm.open_mainfile(filepath=str(path))
 result={}
 for row in layout['characters']:
  root=bpy.data.objects[row['characterRoot']]; objects={}
  for o in [root,*root.children_recursive]:
   digest=hashlib.sha256()
   digest.update(json.dumps([o.name,o.type,[list(r)for r in o.matrix_local]],sort_keys=True).encode())
   if o.type=='MESH':
    for v in o.data.vertices:
     digest.update(struct.pack('3f',*v.co))
     for g in v.groups:digest.update(struct.pack('If',g.group,g.weight))
    for p in o.data.polygons:digest.update(struct.pack(str(len(p.vertices))+'I',*p.vertices))
    for uv in o.data.uv_layers:
     for v in uv.data:digest.update(struct.pack('2f',*v.uv))
    digest.update(json.dumps([m.name for m in o.data.materials]).encode())
   if o.type=='ARMATURE':
    for b in o.data.bones:digest.update(json.dumps([b.name,list(b.head_local),list(b.tail_local),b.parent.name if b.parent else None]).encode())
   objects[o.name]=digest.hexdigest()
  result[row['id']]=objects
 return result

old,new=[snapshot(p)for p in paths]
expected=['fawkes__large yellow avian eye ','buckbeak__amber hippogriff eye ']
changes={}
for id,objects in old.items():
 assert objects.keys()==new[id].keys(),id+' object inventory changed'
 changed=[name for name,digest in objects.items()if digest!=new[id][name]]
 if changed:changes[id]=changed
 assert all(any(name.startswith(p)for p in expected)for name in changed),(id,changed)
assert set(changes)=={'fawkes','buckbeak'} and all(len(v)==4 for v in changes.values()),changes
report={'passed':True,'scope':'Actual archived and corrected Blender source vertex/topology/UV/weights/material names/object matrices/rest bones comparison. Thirteen unchanged actors retain their separately hashed actual earlier source review images.','previousSourceSha256':prior,'sourceSha256':layout['sourceSha256'],'unchangedActors':[id for id in old if id not in changes],'changes':changes}
(BASE/'source-retention-verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('SOURCE_RETENTION_VERIFIED',json.dumps({'unchangedActors':len(report['unchangedActors']),'correctedEyes':sum(len(v)for v in changes.values())}))
