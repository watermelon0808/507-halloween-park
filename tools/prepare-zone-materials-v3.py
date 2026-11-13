"""Blender-native game texture derivation; credited 1K originals are untouched."""
import bpy,json,hashlib
from pathlib import Path
import numpy as np

root=Path(__file__).resolve().parents[1]/'assets/production/seven-zones-v3/materials'
records=[]
for asset in ['forest_ground_04','rock_boulder_dry','bark_brown_02']:
    folder=root/asset;target=folder/'game_512';target.mkdir(exist_ok=True)
    for role in ['Diffuse','nor_gl','Rough','AO']:
        source=folder/(role+'.jpg');before=hashlib.sha256(source.read_bytes()).hexdigest()
        image=bpy.data.images.load(str(source),check_existing=False);image.colorspace_settings.name='sRGB' if role=='Diffuse' else 'Non-Color';image.scale(512,512)
        if role=='nor_gl':
            pixels=np.empty(512*512*4,dtype=np.float32);image.pixels.foreach_get(pixels);rgba=pixels.reshape((-1,4));normal=rgba[:,:3]*2-1
            normal/=np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),1e-8);rgba[:,:3]=normal*.5+.5;image.pixels.foreach_set(pixels)
        output=target/(role+'.png');temporary=target/(role+'.tmp.png');image.filepath_raw=str(temporary);image.file_format='PNG';image.save();temporary.replace(output);bpy.data.images.remove(image)
        assert hashlib.sha256(source.read_bytes()).hexdigest()==before
        records.append({'asset':asset,'role':role,'source':str(source),'sourceSha256':before,'derived':str(output),'sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'size':[512,512],'normalRenormalized':role=='nor_gl','originalPreserved':True})
(root/'game-512-report.json').write_text(json.dumps(records,indent=2),encoding='utf-8')
print('GAME_TEXTURES_READY',len(records),sum(Path(r['derived']).stat().st_size for r in records),flush=True)
