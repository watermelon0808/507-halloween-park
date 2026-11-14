"""Correct only new H2 migration layouts; old floor ids are not globally unique."""
from pathlib import Path
import hashlib,json
ROOT=Path(__file__).resolve().parents[1]
read=lambda p:json.loads(p.read_text(encoding='utf-8'))
write=lambda p,d:p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
world_path=ROOT/'.runtime/world-v1-published/20261114H1/assets/world-v1/world.json'
original=hashlib.sha256(world_path.read_bytes()).hexdigest();w=read(world_path)
def old_surface(s):
    points=s.get('nativeVertices')or([s['nativeFoot']]if s.get('nativeFoot')else[])
    if not points:return False
    x,n,h=[sum(p[i]for p in points)/len(points)for i in range(3)]
    return 17.7<=x<=25.1 and 106.2<=n<=113.8 and 3.9<=h<=16.5
records=[{'sourceAsset':asset,'surface':s}for asset in ['common-interiors-g','interiors-g-common']for s in w[asset].get('walkSurfaces',[])if old_surface(s)]
assert len(records)==54,len(records)
for version in ['books-02','books-03']:
    folder=ROOT/'assets/production/world-v1/shops-h2'/version
    if not(folder/'migration-patch.json').exists():continue
    p=read(folder/'migration-patch.json');p['removeWalkSurfaceRecords']=records
    p['removeWalkSurfaceIds']=sorted({r['surface']['id']for r in records})
    p['removeWalkSurfaceIdsAreNotUnique']=True
    p['surfaceRemovalPolicy']='Match full source records/geometry; never remove globally by shared stair/floor id alone.'
    replacements=[]
    for replacement in p['legacyAssetReplacements']:
        asset=replacement['assetId'];layout=replacement['layout']
        removed=[r['surface']for r in records if r['sourceAsset']==asset]
        layout['walkSurfaces']=[s for s in w[asset].get('walkSurfaces',[])if s not in removed]
        layout_path=ROOT/replacement['source'] if 'source'in replacement else ROOT/layout['source']
        write(layout_path.parent/'layout.json',layout)
        replacement['layout']=layout;replacements.append(replacement)
        assert len(layout['walkSurfaces'])==len(w[asset]['walkSurfaces'])-len(removed)
    p['legacyAssetReplacements']=replacements;p['status']='candidate; exact surface migration repaired, legacy geometry/material conservation and native review pending'
    write(folder/'migration-patch.json',p)
assert hashlib.sha256(world_path.read_bytes()).hexdigest()==original
print(json.dumps({'records':len(records),'shellSurfacesRemoved':2,'GSurfacesRemoved':52,'oldWorldUnchanged':True}))
