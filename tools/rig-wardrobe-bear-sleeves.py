"""Rebind the continuous blue and pink scanned coats with smooth cuff weights."""
import hashlib
import json
from pathlib import Path
import subprocess

import bpy
import numpy as np


ROOT=Path(__file__).resolve().parents[1]
WORK=ROOT/'assets/production/wardrobe-mascots'
PACKER=ROOT/'.runtime/exhibit-tools/gltfpack/gltfpack.exe'
STAGE=ROOT/'.runtime/wardrobe-mascots'


def smooth(lo,hi,value):
    t=np.clip((value-lo)/(hi-lo),0,1)
    return t*t*(3-2*t)


def bind(color):
    name='hex-gloomy-'+color+'-1'
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'assets/production/wardrobe-rigs'/(name+'.blend')))
    bpy.context.preferences.filepaths.save_version=0
    obj=next(o for o in bpy.context.scene.objects if o.type=='MESH')
    p=np.array([v.co[:] for v in obj.data.vertices])/1.52
    x,z,y=p.T;z=-z;extent=np.abs(x)
    # The paws, drooping sleeves and coat are one continuous scanned surface.
    # Mix across a broad sewn shoulder and keep the back of the coat on the
    # torso. Distance to a bent humanoid bone cuts the same sleeve twice.
    lateral=np.maximum(smooth(.143,.233,extent),
                       smooth(.077,.179,extent)*smooth(-.045,.103,z))
    arm=lateral*smooth(.202,.302,y)*(1-smooth(.450,.551,y))
    cuff=smooth(.012,.149,z)
    paw=smooth(.113,.204,z)
    leg=(1-smooth(.035,.105,y))*(1-smooth(.117,.176,extent))
    head=smooth(.452,.582,y)
    core=(1-arm-leg)
    shirt=smooth(.18,.40,y)
    weights={'Head':core*head,'Hips':core*(1-head)*(1-shirt),'Chest':core*(1-head)*shirt}
    for positive,side in [(True,'Left'),(False,'Right')]:
        mask=(x>=0) if positive else (x<0)
        weights[side+'UpperArm']=mask*arm*(1-cuff)
        weights[side+'LowerArm']=mask*arm*cuff*(1-paw)
        weights[side+'Hand']=mask*arm*cuff*paw
        weights[side+'Foot']=mask*leg
    obj.vertex_groups.clear()
    labels=list(weights);w=np.stack(list(weights.values()),axis=1)
    assert np.allclose(w.sum(1),1) and np.min(w)>=-1e-8
    best=np.argsort(-w,axis=1)[:,:4];w=np.take_along_axis(w,best,axis=1)
    w[w<.002]=0
    assert (w.sum(1)>.75).all()
    w/=w.sum(1)[:,None]
    groups=[obj.vertex_groups.new(name=key) for key in labels]
    for i,(indices,values) in enumerate(zip(best,w)):
        for j,value in zip(indices,values):
            if value:groups[j].add([i],float(value),'REPLACE')
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK/(name+'-sleeves.blend')),compress=True)
    raw=STAGE/(name+'-sleeves.glb');packed=STAGE/(name+'-sleeves-packed.glb')
    bpy.ops.export_scene.gltf(filepath=str(raw),export_animations=False,export_skins=True)
    subprocess.run([str(PACKER),'-i',str(raw),'-o',str(packed),'-cc','-kn','-km','-noq'],check=True)
    payload=packed.read_bytes();digest=hashlib.sha256(payload).hexdigest()[:12]
    # These continuous scans still need their inner sleeves rebuilt. Keep
    # the review GLBs beside their Blender masters, outside served assets.
    target=WORK/('guest-'+name+'-sleeves-'+digest+'.glb');target.write_bytes(payload)
    return dict(id=name,file=target.name,bytes=len(payload))


results=[bind(c) for c in ['blue','pink']]
(WORK/'bears.json').write_text(json.dumps(results,indent=2),encoding='utf8')
