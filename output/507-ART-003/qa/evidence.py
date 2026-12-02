from pathlib import Path
from hashlib import sha256
from html import escape
import json

root=Path(__file__).resolve().parents[1]
out=root/'evidence'
def read(p):return json.loads(Path(p).read_text(encoding='utf-8-sig'))
def write(name,data):(out/name).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
def digest(p):return sha256(p.read_bytes()).hexdigest()
def p95fmt(x):return '未获得' if x is None else f'{x:.2f} ms'
stills={v:read(out/(v+'-stills.json')) for v in ('before','after')}
bench={v:read(out/(v+'-bench.json')) for v in ('before','after')}
profile=read(out/'after-profile.json')
for r in [*stills.values(),*bench.values(),profile]:assert not r['errors']
matches=[]
for phase in ('day','night'):
    for view in ('entrance','parterre'):
        x=stills['before']['phases'][phase][view];y=stills['after']['phases'][phase][view]
        assert x['camera']==y['camera'] and x['lens']==y['lens'] and x['time']==y['time']
        for k in ('canvas','exposure','bloom','shadowMapSize','dpr'):assert x['conditions'][k]==y['conditions'][k],k
        matches.append([phase,view,x['lens'],x['camera']['position'],x['conditions']['exposure']])
    b=bench['before']['phases'][phase]['walk'];a=bench['after']['phases'][phase]['walk']
    for k in ('routeControls','aimControls','canvas','dpr','renderer','bloom','exposure'):assert b['conditions'][k]==a['conditions'][k]
write('camera-match.json',{'matched':matches,'sameWalkControls':True,'sourceFiles':['before-stills.json','after-stills.json','before-bench.json','after-bench.json']})
pins=[('001-R1 门楼',root.parent/'507-ART-001-R1/model/eclipse-gate-art001-r1.glb','afb9cd9c740b5fd99a21132d2833dace85c5a6725015e7ae576ae660bf080b0d'),
      ('002-A 铺装',root.parent/'507-ART-002-paving/model/paving.glb','b645bf25b530039e5b65f919baed9e5fb68972c427e922c19af973246f8f33f9')]
for _,p,h in pins:assert digest(p)==h
assets=[]
for p in sorted(list((root/'trees').glob('*.glb'))+list((root/'gardens/models').glob('*.glb'))+list((root/'gardens/models').glob('*.jpg'))+list((root/'gardens/models').glob('*.webp'))):
    assets.append(dict(path=p.relative_to(root).as_posix(),bytes=p.stat().st_size,sha256=digest(p)))
size=sum(i['bytes'] for i in assets)
write('run-assets.json',dict(newVegetationRuntimeAssets=assets,newFileBytes=size,lockedInputs=[{'asset':r,'sha256':h,'bytes':p.stat().st_size} for r,p,h in pins]))
layout={
    'candidate':'507-ART-003', 'coordinates':'Three.js x/y/z, metres, Y up',
    'runtimeAssets':assets,'lockedGateAndA':read(out/'run-assets.json')['lockedInputs'],
    'flowerbed':{'centreXZ':[0,49],'diameterM':12,'dayRingRadiiM':[5,3.38,1.72],'flowerTroughsXZ':[[-7.8,51.5],[7.8,51.5],[23.25,42.22],[23.25,49.68]]},
    'trees':[{'model':key,'xz':[x,z],'yawRadians':yaw,'scale':s} for key,x,z,yaw,s in [
        ('tree_small_02',-22.7,54,-.34,1),('jacaranda_tree',-21.2,36.6,.82,1),
        ('island_tree_02',21,67,2.15,.93),('island_tree_02',21.5,35.5,.12,1.05)]],
    'lawnEdges':[{'side':'west','zRange':[34.8,45.8],'maxWidth':3},{'side':'west','zRange':[52,63.5],'maxWidth':4},{'side':'east','zRange':[53.8,63.5],'maxWidth':3.5}],
    'placementSeed':507003,'placementSources':{f:digest(root/f) for f in ['gardens/entry.js','trees/entry.js','entry/assemble.js','entry/ground-fit.js']}
}
(root/'layout.json').write_text(json.dumps(layout,ensure_ascii=False,indent=2),encoding='utf-8')
metrics={}
for v in bench:
    metrics[v]={ph:bench[v]['phases'][ph]['walk']['summary'] for ph in ('day','night')}
resources=profile['phases']['day']['entrance']['resources']
large=profile['phases']['day']['parterre']['mask']; shadow=profile['phases']['day']['parterre']['shadow']
def meanOn(key):return (shadow['onA'][key]+shadow['onB'][key])/2
cost=meanOn('gpuMedianMs')-shadow['off']['gpuMedianMs'] if shadow.get('supported') and all(shadow[k].get('gpuMedianMs') is not None for k in ('onA','off','onB')) else None
write('performance-summary.json',dict(traversal=metrics,summerParterreMask=large,dayParterreForcedShadowRefreshIncrementMs=cost,
    allocatedTextureEstimateBytes=resources['textureEstimateBytes'],geometryBytes=resources['geometryBytes'],instanceBytes=resources['instanceBytes'],
    notes='单机独立场景，性能来自自由镜头穿行；遮罩估算忽略不透明物体遮挡与叶片微风，饱和像素只计至32层。显存按驻留资源估算，不包含驱动开销。'))
for k in ('day','night'):
    c=profile['phases'][k]['corridor'];print('sight/route',k,c['sightToPortal'],len(c['blocked']))
print('metrics',metrics,'vegetation',size,resources['textureEstimateBytes'],resources['geometryBytes'],'layers',large,'shadow',cost)

