"""Read the actual staged glTF and embedded textures, not just its manifest."""
from pathlib import Path
import datetime, hashlib, io, json, math, struct
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets/production/world-v1/spirits-v1'
layout=json.loads((OUT/'layout.json').read_text(encoding='utf-8'))
report=json.loads((OUT/'report.json').read_text(encoding='utf-8'))
def digest(data):return hashlib.sha256(data).hexdigest()
data=(ROOT/layout['stagedRuntime']).read_bytes()
assert digest(data)==layout['runtimeSha256']==report['runtimeSha256']
assert digest((ROOT/layout['source']).read_bytes())==layout['sourceSha256']==report['sourceSha256']
assert (OUT/'layout.json').read_bytes()==(OUT/'staging/layout.json').read_bytes()
assert data[:4]==b'glTF' and struct.unpack_from('<II',data,4)==(2,len(data))
length=struct.unpack_from('<I',data,12)[0];g=json.loads(data[20:20+length]);binary=data[28+length:]
assert 'Blender' in g['asset']['generator']
assert 'KHR_lights_punctual' not in g.get('extensionsUsed',[])
assert not g.get('animations') and not g.get('skins')
formats={5121:('B',1),5123:('H',2),5125:('I',4),5126:('f',4)}
widths={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def accessor(index):
 a=g['accessors'][index];v=g['bufferViews'][a['bufferView']];fmt,size=formats[a['componentType']];width=widths[a['type']];stride=v.get('byteStride',size*width);offset=v.get('byteOffset',0)+a.get('byteOffset',0)
 assert a.get('byteOffset',0)+(a['count']-1)*stride+size*width<=v['byteLength']
 return [struct.unpack_from('<'+fmt*width,binary,offset+i*stride)for i in range(a['count'])]
for index,a in enumerate(g['accessors']):
 if a['componentType']==5126:assert all(math.isfinite(v)for row in accessor(index)for v in row)
nodes={n['name']:n for n in g['nodes']};all_meshes=[];results=[];used_images=set()
for template in layout['templates']:
 root=nodes[template['root']]
 for key,identity in [('translation',[0,0,0]),('rotation',[0,0,0,1]),('scale',[1,1,1])]:assert root.get(key,identity)==identity
 assert len(template['meshes'])==3 and len(set(template['meshes']))==3
 assert len(root['children'])==6
 points=[];materials=set();triangles=0;eye_points=[];body_points=[]
 for name in template['meshes']:
  n=nodes[name];assert g['nodes'].index(n)in root['children'];assert not any(key in n for key in['matrix','translation','rotation','scale'])
  for primitive in g['meshes'][n['mesh']]['primitives']:
   assert primitive.get('mode',4)==4
   attributes=primitive['attributes'];positions=accessor(attributes['POSITION']);normals=accessor(attributes['NORMAL']);uv=accessor(attributes['TEXCOORD_0'])
   assert len(normals)==len(positions)==len(uv)
   assert all(.99<math.sqrt(sum(c*c for c in normal))<1.01 for normal in normals)
   assert all(all(math.isfinite(v)for v in pair)for pair in uv)
   count=g['accessors'][primitive['indices']]['count']if'indices'in primitive else len(positions);assert count%3==0
   if 'indices'in primitive:assert all(0<=index[0]<len(positions)for index in accessor(primitive['indices']))
   triangles+=count//3;points.extend(positions);materials.add(primitive['material'])
   if name.endswith('_EYES'):eye_points.extend(positions)
   if name==template['bodyNode']:
    body_points.extend(positions);material=g['materials'][primitive['material']];pbr=material['pbrMetallicRoughness']
    assert material['alphaMode']=='BLEND' and material['doubleSided']
    assert abs(pbr['baseColorFactor'][3]-template['effectiveBodyAlpha'])<1e-6
    assert .55<=pbr['baseColorFactor'][3]<=.7
    assert material['extras']['runtime_depth_write']is False
    assert material['extras']['runtime_cast_shadow']is False
    assert material['normalTexture']['scale']>0 and 'baseColorTexture'in pbr
    image_index=g['textures'][pbr['baseColorTexture']['index']]['source'];used_images.add(image_index);image=g['images'][image_index]
    assert 'uri'not in image
    view=g['bufferViews'][image['bufferView']];png=binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]
    im=Image.open(io.BytesIO(png)).convert('RGBA');alpha=im.getchannel('A');alpha_min,alpha_max=alpha.getextrema();assert alpha_min<alpha_max and alpha_min<30 and alpha_max>=250
    # Real opacity gradient: the lower hem is substantially more transparent than the shoulder area.
    low=alpha.crop((0,int(im.height*.8),im.width,im.height));high=alpha.crop((0,0,im.width,int(im.height*.3)))
    low_mean=sum(i*count for i,count in enumerate(low.histogram()))/(low.width*low.height);high_mean=sum(i*count for i,count in enumerate(high.histogram()))/(high.width*high.height)
    assert high_mean>low_mean*2
 assert len(materials)==3 and 1000<=triangles<=3000 and triangles==template['triangles']
 bounds={'min':[min(p[i]for p in points)for i in range(3)],'max':[max(p[i]for p in points)for i in range(3)]}
 assert abs(bounds['min'][1])<1e-5 and abs(bounds['max'][1]-template['height'])<1e-5
 assert bounds['max'][2]-bounds['min'][2]>.15,'Must be a real volumetric 3D model'
 assert sum(p[2]for p in eye_points)/len(eye_points)<-.1,'Face must point to local glTF -Z'
 assert any(p[1]<template['tailAnchorY']*.25 for p in body_points)and any(p[1]>template['tailAnchorY']*1.5 for p in body_points)
 for i,name in enumerate(template['tailAnchors']):
  anchor=nodes[name];expected=template['tailAnchorY']*i/2
  assert abs(anchor.get('translation',[0,0,0])[1]-expected)<1e-6
  assert g['nodes'].index(anchor)in root['children']
 all_meshes.extend(template['meshes']);results.append({'id':template['id'],'triangles':triangles,'materials':len(materials),'height':template['height'],'bounds':bounds,'bodyAlphaFactor':template['effectiveBodyAlpha'],'opacityTextureRange':[alpha_min,alpha_max],'hemMeanAlphaByte':round(low_mean,2),'shoulderMeanAlphaByte':round(high_mean,2),'eyeMeanLocalZ':sum(p[2]for p in eye_points)/len(eye_points)})
assert len(results)==8 and len(set(all_meshes))==24 and len(g['meshes'])==24
assert sum(row['triangles']for row in results)==report['triangles']
result={'passed':True,'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Actual Blender-exported staged GLB geometry, attributes, materials and decoded embedded PNG alpha; no browser or visual approval claim','sourceSha256':layout['sourceSha256'],'runtimeSha256':layout['runtimeSha256'],'runtimeBytes':len(data),'templates':results,'triangles':sum(row['triangles']for row in results),'bodyPaintImages':len(used_images),'glTFLocalRootsAtZero':True,'upAxis':'Y','faceForward':'-Z','extraPointLights':0,'bodyMaterialDepthWriteFalseContract':True,'geometryUVNormalsFinite':True,'leaderReplacement':False,'runtimeIntegrated':False}
(ROOT/'output/world-v1-spirits-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'passed':True,'templates':len(results),'triangles':result['triangles'],'bytes':len(data)}))
