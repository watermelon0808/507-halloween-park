"""Lossless runtime derivative of Blender GLBs; keeps original sources and image bytes."""
from pathlib import Path
import argparse,ctypes,hashlib,json,struct,gzip,sys,os
P=Path(__file__).resolve().parents[1]
LIB=Path('C:/Program Files/Blender Foundation/Blender 5.2/5.2/scripts/addons_core/io_scene_gltf2/bf_intern_meshopt_bridge.dll')
p=argparse.ArgumentParser();p.add_argument('--world',default='assets/world-v1/world.json');p.add_argument('--ids',nargs='+',required=True);p.add_argument('--revision',default='stream-h-01');p.add_argument('--shared-images',action='store_true');a=p.parse_args()
dll_dirs=[os.add_dll_directory(str(LIB.parents[4])),os.add_dll_directory(str(LIB.parents[4]/'blender.shared')),os.add_dll_directory(str(LIB.parents[4]/'blender.crt'))]
world=json.loads((P/a.world).read_text(encoding='utf-8'));out=P/'assets/world-v1'/a.revision;out.mkdir(exist_ok=True)
lib=ctypes.CDLL(str(LIB));lib.encodeVertexVersion.argtypes=[ctypes.c_int];lib.encodeVertexVersion(0)
for name in ['encodeVertexBufferBound','encodeIndexSequenceBound']:
 f=getattr(lib,name);f.argtypes=[ctypes.c_size_t,ctypes.c_size_t];f.restype=ctypes.c_size_t
lib.encodeVertexBuffer.argtypes=[ctypes.c_void_p,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t,ctypes.c_size_t];lib.encodeVertexBuffer.restype=ctypes.c_size_t
lib.encodeIndexSequence.argtypes=[ctypes.c_void_p,ctypes.c_size_t,ctypes.c_void_p,ctypes.c_size_t];lib.encodeIndexSequence.restype=ctypes.c_size_t
components={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};widths={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT2':4,'MAT3':9,'MAT4':16}
sha=lambda b:hashlib.sha256(b).hexdigest()
records=[];external={}
shared=P/'assets/world-v1/shared-h-01'
if a.shared_images:shared.mkdir(exist_ok=True)
for id in a.ids:
 info=next(v for v in world['assets'] if v['id']==id);source=P/info['url'].split('?')[0].lstrip('/');target=out/(id+'.glb')
 if target.exists():raise RuntimeError('Preserve existing derivative; choose a new revision: '+str(target))
 data=source.read_bytes();magic,version,total=struct.unpack_from('<III',data);assert magic==0x46546c67 and version==2 and total==len(data)
 n,typ=struct.unpack_from('<II',data,12);assert typ==0x4e4f534a
 g=json.loads(data[20:20+n]);assert len(g['buffers'])==1 and not g['buffers'][0].get('uri');assert 'EXT_meshopt_compression' not in g.get('extensionsUsed',[])
 bn,btyp=struct.unpack_from('<II',data,20+n);assert btyp==0x004e4942;binary=data[28+n:28+n+bn]
 imageViews={i['bufferView'] for i in g.get('images',[]) if 'bufferView'in i};indexViews=set();uses={}
 for m in g.get('meshes',[]):
  for primitive in m.get('primitives',[]):
   if 'indices'in primitive:indexViews.add(g['accessors'][primitive['indices']]['bufferView'])
 for acc in g.get('accessors',[]):
  if 'bufferView'in acc:uses.setdefault(acc['bufferView'],[]).append(acc)
 chunks=bytearray();virtual=0;checks=[];dedup={};externalViews=set();imageChecks=[]
 if a.shared_images:
  for image in g.get('images',[]):
   if 'bufferView' not in image:continue
   index=image['bufferView'];view=g['bufferViews'][index];raw=binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']];digest=sha(raw)
   assert index not in uses and image.get('mimeType') in ['image/png','image/jpeg']
   suffix='.png' if image['mimeType']=='image/png' else '.jpg';file=shared/(digest+suffix)
   if file.exists():assert file.read_bytes()==raw
   else:file.write_bytes(raw)
   external[digest]={'url':'/'+str(file.relative_to(P)).replace('\\','/'),'sha256':digest,'bytes':len(raw)}
   imageChecks.append({'index':g['images'].index(image),'sourceEncodedSha256':digest,'bytes':len(raw)})
   del image['bufferView'];image['uri']='../shared-h-01/'+file.name;externalViews.add(index)
 def store(payload):
  key=sha(payload)
  if key in dedup:return dedup[key]
  chunks.extend(b'\0'*((-len(chunks))%4));offset=len(chunks);chunks.extend(payload);dedup[key]=offset;return offset
 for i,v in enumerate(g.get('bufferViews',[])):
  assert v.get('buffer',0)==0
  raw=binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']];compressed=None;mode=None;stride=0;count=0
  if i in externalViews:v['buffer']=0;v['byteOffset']=store(b'\0'*4);v['byteLength']=4;continue
  if i not in imageViews and i in uses and not v.get('extensions') and not any('sparse'in x for x in uses[i]):
   access=uses[i]
   if i in indexViews and len(access)==1 and access[0]['componentType'] in [5123,5125] and access[0].get('byteOffset',0)==0:
    stride=components[access[0]['componentType']];count=access[0]['count'];mode='INDICES'
    if count*stride==len(raw):
     values=struct.unpack('<'+('H' if stride==2 else 'I')*count,raw);arr=(ctypes.c_uint32*count)(*values);bound=lib.encodeIndexSequenceBound(count,max(values,default=0)+1);dst=ctypes.create_string_buffer(bound);written=lib.encodeIndexSequence(dst,bound,arr,count);compressed=dst.raw[:written]
   else:
    stride=v.get('byteStride') or components[access[0]['componentType']]*widths[access[0]['type']]
    if stride%4==0 and 0<stride<=256 and len(raw)%stride==0:
     count=len(raw)//stride;mode='ATTRIBUTES';bound=lib.encodeVertexBufferBound(count,stride);dst=ctypes.create_string_buffer(bound);src=ctypes.create_string_buffer(raw);written=lib.encodeVertexBuffer(dst,bound,src,count,stride);compressed=dst.raw[:written]
  if compressed and len(compressed)+80<len(raw):
   off=store(compressed);v['buffer']=1;v['byteOffset']=virtual;virtual+=len(raw)
   v.setdefault('extensions',{})['EXT_meshopt_compression']={'buffer':0,'byteOffset':off,'byteLength':len(compressed),'byteStride':stride,'count':count,'mode':mode,'filter':'NONE'}
   checks.append({'view':i,'sha256':sha(raw),'bytes':len(raw),'encodedBytes':len(compressed),'mode':mode})
  else:v['buffer']=0;v['byteOffset']=store(raw)
 chunks.extend(b'\0'*((-len(chunks))%4));g['buffers']=[{'byteLength':len(chunks)},{'byteLength':virtual,'extensions':{'EXT_meshopt_compression':{'fallback':True}}}]
 for k in ['extensionsUsed','extensionsRequired']:g[k]=list(dict.fromkeys(g.get(k,[])+['EXT_meshopt_compression']))
 text=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode();text+=b' '*((-len(text))%4)
 result=struct.pack('<III',0x46546c67,2,28+len(text)+len(chunks))+struct.pack('<II',len(text),0x4e4f534a)+text+struct.pack('<II',len(chunks),0x004e4942)+chunks
 target.write_bytes(result);target.with_suffix('.glb.gz').write_bytes(gzip.compress(result,compresslevel=6,mtime=0))
 record={'id':id,'source':str(source.relative_to(P)).replace('\\','/'),'sourceSha256':sha(data),'sourceBytes':len(data),'url':'/'+str(target.relative_to(P)).replace('\\','/'),'sha256':sha(result),'bytes':len(result),'gzipBytes':target.with_suffix('.glb.gz').stat().st_size,'compressedViews':checks,'imageBytesPreserved':True,'externalImages':imageChecks,'quantization':False,'filters':'NONE','sourceUnchanged':sha(source.read_bytes())==sha(data)}
 records.append(record);print(json.dumps({k:record[k] for k in ['id','sourceBytes','bytes','gzipBytes']},ensure_ascii=False),flush=True)
report={'schemaVersion':1,'status':'lossless-derived-runtime-pending-browser-verification','encoder':'Installed Blender5.2 meshoptimizer bridge;NONE filters;no resampling or quantization','decoder':'Pinned Three.js0.186.1 MeshoptDecoder','assets':records,'externalTextures':list(external.values())}
reportPath=P/'output'/('world-v1-'+a.revision+'-compression.json');reportPath.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
