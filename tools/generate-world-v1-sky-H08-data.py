from pathlib import Path
import json,hashlib
ROOT=Path(__file__).resolve().parents[1];base=ROOT/'assets/production/world-v1/sky-world-H-08';layout=json.loads((base/'layout.json').read_text(encoding='utf8'));exact=json.loads((base/'exact-solid-meshes.json').read_text(encoding='utf8'));supports=json.loads((base/'floor-support.json').read_text(encoding='utf8'));vertices=[];faces=[];ids={}
for s in supports['walkSurfaces']:
 face=[]
 for p in s['gameVertices']:
  key=tuple(round(v,5)for v in p)
  if key not in ids:ids[key]=len(vertices);vertices.append(key)
  face.append(ids[key])
 faces.append(face)
def quantize(x):
 if isinstance(x,float):return round(x,5)
 if isinstance(x,list):return[quantize(v)for v in x]
 if isinstance(x,dict):return{k:quantize(v)for k,v in x.items()}
 return x
data={'id':'sky-world-H-08','schemaVersion':1,'replaceLegacyIsland':True,'source':layout['source'],'sourceSha256':layout['sourceSha256'],'exactSolids':quantize(exact),'supportMeshes':[{'node':'H08-clipped-plateaus-and-bridges','verticesGame':vertices,'triangles':faces}]}
text='// Generated from actual H08 Blender support/solid triangles. No Node/browser state.\nexport const SKY_SHAPE_H_DATA = Object.freeze('+json.dumps(data,separators=(',',':'),ensure_ascii=False)+');\n';(ROOT/'src/world-v1/sky-shape-h-data.js').write_text(text,encoding='utf8');print('H08_STATIC_DATA',len(text),'support vertices',len(vertices),'support triangles',len(faces),'solids',len(exact['meshes']))
