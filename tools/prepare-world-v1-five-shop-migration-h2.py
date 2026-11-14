"""Prepare a reviewable five-shop migration; never write the live world."""
from pathlib import Path
from collections import Counter
import copy,hashlib,json
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/shops-h2/five-05';LEGACY=OUT.parent/'five-03'
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
write=lambda p,d:Path(p).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
canonical=lambda o:json.dumps(o,sort_keys=True,separators=(',',':'),ensure_ascii=False)
worldfile=ROOT/'assets/world-v1/world.json';world=read(worldfile);beforeSha=sha(worldfile)
selectors=read(ROOT/'output/world-v1-five-shop-migration-selectors.json');batch=read(OUT/'batch.json');proof=read(LEGACY/'legacy-conservation.json');assert proof['passed']
sourceOperations=[read(LEGACY/('legacy-'+r)/'source-conservation.json')for r in ['common','furnishings','seasonal']]
removedSourceLights={n:(LEGACY/'legacy-common/source-conservation.json').relative_to(ROOT).as_posix()for n in sourceOperations[0]['removedObjects']if 'light_socket'in n}
bookProof=read(OUT.parent/'books-02/migration-patch.json')
removedSourceLights.update({n:'assets/production/world-v1/shops-h2/books-02/migration-patch.json'for entry in bookProof['legacyAssetReplacements']for n in entry.get('removedSourceObjects',[])if 'E2_shop_BOOKS'in n and 'light_socket'in n})
assert read(OUT/'cpu-route-verification.json')['passed']
newAssets=[read(ROOT/a['layout'])for a in batch['assets']];ids={l['room']['id']for l in newAssets}

def arrays(obj,path=()):
    if isinstance(obj,dict):
        for key,value in obj.items():
            if isinstance(value,list):yield path,key,value
            if isinstance(value,(dict,list)):yield from arrays(value,path+(key,))
    elif isinstance(obj,list):
        for i,value in enumerate(obj):
            if isinstance(value,(dict,list)):yield from arrays(value,path+(i,))

def translated(record,delta):
    result=copy.deepcopy(record);dx,dz=delta['x'],delta['z']
    for key in ['gameBounds']:
        if key in result:
            for side in ['min','max']:result[key][side+'X']+=dx;result[key][side+'Z']+=dz
    if 'nativeBounds'in result:
        for side in ['min','max']:result['nativeBounds'][side+'X']+=dx;result['nativeBounds'][side+'N']-=dz
    for key in ['game','position']:
        if key in result:
            if isinstance(result[key],list):result[key][0]+=dx;result[key][2]+=dz
            elif isinstance(result[key],dict):result[key]['x']+=dx;result[key]['z']+=dz
    for key in ['native','nativeFoot','positionNative']:
        if key in result:result[key][0]+=dx;result[key][1]-=dz
    for key in ['gameVertices','nativeVertices']:
        for p in result.get(key,[]):p[0]+=dx;p[2 if key=='gameVertices'else 1]+=dz if key=='gameVertices'else -dz
    return result

remove=[];physicalByAsset={};removeLights=['E2 E2_shop_BOOKS wall lantern light_socket']
for row in selectors['roomReplacementSelectors']:
    for context in row['physicsContexts']:
        asset=context['sourceAsset'];store=physicalByAsset.setdefault(asset,{'colliders':set(),'walkSurfaces':set()})
        for c in context['colliderMatches']:store['colliders'].add(canonical({'id':c['id'],'gameBounds':c['gameBounds']}))
        for s in context['walkSurfaceRecords']:store['walkSurfaces'].add(canonical(s['record']))
    oldToken=row['shellSource']['nameContains'];lightId='E2 '+oldToken+' wall lantern light_socket'
    removeLights.append(lightId)
for path,key,items in arrays(world):
    if key not in ['colliders','dayColliders','nightColliders','walkSurfaces','dayWalkSurfaces','nightWalkSurfaces','lightMarkers']:continue
    for record in items:
        if not isinstance(record,dict):continue
        matched=False
        if key in ['colliders','dayColliders','nightColliders']:
            token=canonical({k:record[k]for k in ['id','gameBounds']if k in record})
            matched=any(token in v['colliders']for v in physicalByAsset.values())
        elif key in ['walkSurfaces','dayWalkSurfaces','nightWalkSurfaces']:matched=any(canonical(record)in v['walkSurfaces']for v in physicalByAsset.values())
        else:matched=record.get('id')in removeLights
        if matched:
            operation={'path':list(path),'field':key,'record':record}
            if key=='lightMarkers':
                assert record['id']in removedSourceLights,('Missing real Blender source-object removal evidence',record['id'])
                operation.update(sourceObjectName=record['id'],sourceRemovalProof=removedSourceLights[record['id']])
            remove.append(operation)
relocations=[]
for group in selectors['visualRelocations']:
    found=Counter();collisionIds=set(group['currentColliderIds']);markerIds=set(group.get('markerIds',[]));lightIds=set(group.get('lightMarkerIds',[]))
    for path,key,items in arrays(world):
        for record in items:
            if not isinstance(record,dict):continue
            include=key in ['colliders','dayColliders','nightColliders']and (record.get('id')in collisionIds or record.get('nightCounterpartId')in collisionIds)
            include|=key=='markers'and record.get('id')in markerIds
            include|=key=='lightMarkers'and record.get('id')in lightIds
            if include:
                relocations.append({'group':group['id'],'path':list(path),'field':key,'before':record,'after':translated(record,group['translationGame'])});found[key]+=1
    assert sum(found.values())>0,(group['id'],'no world record')

def prune(layout,asset):
    r=copy.deepcopy(layout);store=physicalByAsset.get(asset,{'colliders':set(),'walkSurfaces':set()})
    for key in ['colliders','dayColliders','nightColliders']:
        if key in r:r[key]=[c for c in r[key]if canonical({k:c[k]for k in ['id','gameBounds']if k in c})not in store['colliders']]
    for key in ['walkSurfaces','dayWalkSurfaces','nightWalkSurfaces']:
        if key in r:r[key]=[s for s in r[key]if canonical(s)not in store['walkSurfaces']]
    if 'rooms'in r:r['rooms']=[room for room in r['rooms']if room['id']not in ids]
    for key in ['sharedNodes','dayNodes','nightNodes','animations']:
        if key in r:r[key]=[item for item in r[key]if not any((item.get('node','')if isinstance(item,dict)else item).startswith('G_ROOM_'+room+'_')for room in ids)]
    if 'lightMarkers'in r:r['lightMarkers']=[l for l in r['lightMarkers']if l.get('id')not in removeLights]
    for operation in relocations:
        if operation['field']not in r:continue
        key=operation['field'];token=canonical(operation['before'])
        r[key]=[copy.deepcopy(operation['after'])if canonical(item)==token else item for item in r[key]]
    return r

replacements=[]
for record in proof['records']:
    role=record['role'];asset={'common':'common-interiors-g','furnishings':'interiors-g-common','seasonal':'seasonal'}[role];layout=prune(world[asset],asset)
    layout.update(source=record['source'],sourceSha256=record['sourceSha256'],runtime=record['runtime'],runtimeSha256=record['runtimeSha256'],status='Derived five-shop removal and whole street-object translations; all other source/runtime content conserved',runtimeIntegrated=False)
    folder=ROOT/record['runtime'];layoutfile=folder.parent/'layout.json';write(layoutfile,layout)
    replacements.append({'assetId':asset,'aliasAssetIds':['common']if role=='common'else[],'layout':layout,'layoutPath':layoutfile.relative_to(ROOT).as_posix(),'runtime':record['runtime'],'runtimeSha256':record['runtimeSha256'],'bytes':record['bytes'],'sourceConservation':(folder.parent/'source-conservation.json').relative_to(ROOT).as_posix(),'runtimeConservation':(folder.parent/'runtime-conservation.json').relative_to(ROOT).as_posix()})
residents=[];destinations=[]
for layout in newAssets:
    room=layout['room'];old=next(r for r in world['indoorResidents']if r['roomId']==room['id']);resident=copy.deepcopy(old)
    resident.update(route=[s['position']for s in room['npcWorkSockets']],change='Full-scale H2 independent NPC work lane, using the unchanged complete cast and measured envelope',routeVerification={'source':(OUT/'cpu-route-verification.json').relative_to(ROOT).as_posix(),'fullEnvelopePassedBothPhases':True})
    residents.append({'before':old,'after':resident})
    destination=next(d for d in world['indoorDestinations']if d['id']=='room-g:'+room['id']);new=copy.deepcopy(destination)
    new.update(name=room['name'],assetId=layout['id'],position=[room['entry'][axis]for axis in ['x','y','z']],brief=room['roomFunction'])
    destinations.append({'before':destination,'after':new})
patch={'schemaVersion':1,'id':'five-spacious-shops-h2','worldWritten':False,'status':'Exact source/runtime/physics migration candidate; actual native gameplay and user art approval remain separate',
       'baseWorldSha256ForProvenanceOnly':beforeSha,'preconditionPolicy':'Check exact input source hashes, all before records and conservation reports; unrelated bookshop metadata changes do not invalidate the five-room input.',
       'selectorSource':'output/world-v1-five-shop-migration-selectors.json','selectorSha256':sha(ROOT/'output/world-v1-five-shop-migration-selectors.json'),
       'legacyConservationReport':(LEGACY/'legacy-conservation.json').relative_to(ROOT).as_posix(),'legacyAssetReplacements':replacements,'newAssets':newAssets,'roomReplacements':[l['room']for l in newAssets],
       'roomBeforeRecords':[{'id':l['room']['id'],'room':next(r for r in world['indoorGamesG']['rooms']if r['id']==l['room']['id']),'artRoom':next(r for r in world['indoorGamesG']['art']['rooms']if r['id']==l['room']['id'])}for l in newAssets],
       'residentReplacements':residents,'destinationReplacements':destinations,'removeRecords':remove,'relocateRecords':relocations,
       'removeColliderPolicy':'Full id plus exact gameBounds; never use reused ids alone','removeWalkSurfacePolicy':'Complete canonical record; shared walkSurface ids remain in other rooms',
       'sourceOperations':sourceOperations,
       'synchronize':['common region source/layoutSource and both common asset aliases','old room collision and walkSurface records, including generic porch surfaces','whole visual street objects plus phase counterparts and original source markers','five G room/art records and explicit interiorAssetId','resident full model routes and indoor destinations','park.components for real runtime lightMarkers'],
       'recommendedLightingCalibration':{**copy.deepcopy(world['shop-books-h2']['lightingCalibration']),'reason':'Initial runtime profile reused from the natively tested bookshop; five-shop close-up exposure remains to be checked. Source fixtures and markers are retained.'},
       'nativeBrowserAcceptancePending':True,'userApproved':False}
assert sha(worldfile)==beforeSha,'Concurrent world edit; repeat CPU preparation with the new read-only snapshot'
write(OUT/'migration-patch.json',patch)
print(json.dumps({'newAssets':len(newAssets),'legacyReplacements':len(replacements),'removedRecordsIncludingMirrors':len(remove),'translatedRecordsIncludingMirrors':len(relocations),'worldWritten':False}))
