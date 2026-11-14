"""Keep the unchanged curios UVs exact while preserving the first 05 source."""
from pathlib import Path
import array,hashlib,json
import bpy
ROOT=Path(__file__).resolve().parents[1];BASE=ROOT/'assets/production/world-v1/shops-h2';OLD=BASE/'five-04';OUT=BASE/'five-05'
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def meshes():return [o for o in bpy.data.objects if o.type=='MESH'and str(o.get('roomRoot','')).startswith('G_ROOM_main-street-curios_')]
bpy.ops.wm.open_mainfile(filepath=str(OLD/'editable.blend'));original={}
for obj in meshes():
    layers=[]
    for layer in obj.data.uv_layers:
        a=array.array('f',[0])*(len(layer.data)*2);layer.data.foreach_get('uv',a);layers.append((layer.name,a))
    original[obj.name]=layers
bpy.ops.wm.open_mainfile(filepath=str(OUT/'editable.blend'));bpy.context.preferences.filepaths.save_version=0;changed=[]
assert {o.name for o in meshes()}==set(original)
for obj in meshes():
    assert len(obj.data.uv_layers)==len(original[obj.name])
    for layer,(name,data)in zip(obj.data.uv_layers,original[obj.name]):
        assert layer.name==name and len(data)==len(layer.data)*2
        a=array.array('f',[0])*len(data);layer.data.foreach_get('uv',a)
        if a.tobytes()!=data.tobytes():
            changed.append({'object':obj.name,'layer':name,'changedComponents':sum(x!=y for x,y in zip(a,data))});layer.data.foreach_set('uv',data)
source=OUT/'editable-tower-uv-conserved.blend';assert not source.exists();bpy.ops.wm.save_as_mainfile(filepath=str(source))
oldglb=OLD/'curios/shop-curios-h2.glb';first=OUT/'curios/shop-curios-h2.glb';target=OUT/'curios/shop-curios-h2-uv-conserved.glb'
a=oldglb.read_bytes();b=first.read_bytes();sa=int.from_bytes(a[12:16],'little');sb=int.from_bytes(b[12:16],'little');ga=json.loads(a[20:20+sa]);gb=json.loads(b[20:20+sb]);assert ga==gb and sa==sb
start=28+sa;views=[]
for i,v in enumerate(ga['bufferViews']):
    off=start+v.get('byteOffset',0);end=off+v['byteLength']
    if a[off:end]!=b[off:end]:views.append(i)
assert views==[56];assert ga['accessors'][46]['bufferView']==56 and ga['accessors'][46]['type']=='VEC2'
v=ga['bufferViews'][56];off=start+v.get('byteOffset',0);end=off+v['byteLength'];candidate=b[:off]+a[off:end]+b[end:];assert candidate==a
assert not target.exists();target.write_bytes(candidate)
batch=read(OUT/'batch.json');batch['source']=source.relative_to(ROOT).as_posix();batch['sourceSha256']=sha(source)
for record in batch['assets']:
    layoutfile=ROOT/record['layout'];layout=read(layoutfile);layout['source']=batch['source'];layout['sourceSha256']=batch['sourceSha256']
    if layout['id']=='shop-curios-h2':
        layout['runtime']=target.relative_to(ROOT).as_posix();layout['runtimeSha256']=sha(target);record.update(runtime=layout['runtime'],runtimeSha256=layout['runtimeSha256'],bytes=target.stat().st_size)
    write(layoutfile,layout)
write(OUT/'batch.json',batch)
write(OUT/'curios-uv-conservation.json',{'schemaVersion':1,'passed':True,'source':batch['source'],'sourceSha256':batch['sourceSha256'],'first05SourcePreserved':'assets/production/world-v1/shops-h2/five-05/editable.blend','sourceUvRestoredFrom04':changed,'runtime':target.relative_to(ROOT).as_posix(),'runtimeSha256':sha(target),'runtimeByteIdenticalTo04':True,'first05RuntimePreserved':first.relative_to(ROOT).as_posix(),'scope':'Only the unchanged curios UVs restored to the exact04 data. Its first regenerated runtime differed in20 Float32 UV components by1ULP; no tolerance was introduced.'})
print(json.dumps({'changedSourceLayers':len(changed),'runtimeByteIdenticalTo04':True,'source':batch['source']}))
