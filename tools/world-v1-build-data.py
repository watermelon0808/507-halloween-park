"""Generate the isolated world-v1 shared geometry contract from approved plan."""
from pathlib import Path
import json, hashlib, math
R=Path(__file__).resolve().parents[1]
source=R/'docs/masterplan-2026-11-13/masterplan-v1.json'
raw=source.read_bytes();p=json.loads(raw)
def point(v):return {'x':v[0],'y':v[2] if len(v)>2 else 0,'z':-v[1]}
waters=[]
for w in p['waterBodies']:
    layer='sky' if w['id']=='sky-garden' else 'cave' if w['id']=='cave-pool' else 'ground'
    waters.append({'id':w['id'],'name':w['name'],'center':point(w['center']),'radii':{'x':w['radii'][0],'z':w['radii'][1]},'surface':w['level'],'depth':{'min':w['depth'][0],'max':w['depth'][1]},'layer':layer,'navigable':w['id'] in ['moon','bay','college','wetland'],'bankWidth':12})
channels=[]
for c in p['channels']:
    channels.append({'id':c['id'],'name':c['name'],'points':[point([*q,c.get('level',c.get('levels',[0]*len(c['points']))[i])])for i,q in enumerate(c['points'])],'width':c['width'],'depth':2.8 if c['navigable'] else 1.2,'navigable':c['navigable'],'bankWidth':8,'layer':'ground'})
derivedNodes={k:list(v)for k,v in p['transportNodes'].items()}
for key in ['west-shore','east-shore','north-shore']:derivedNodes[key][2]=8
roads=[]
for e in p['transportEdges']:
    if e['mode']!='walk':continue
    layer='cave' if e['a']=='lift-bottom' else 'ramp' if e['b']=='underground' else 'ground'
    pts=[point(q)for q in e['points']];pts[0]=point(derivedNodes[e['a']]);pts[-1]=point(derivedNodes[e['b']])
    roads.append({'id':f"road:{e['a']}:{e['b']}",'a':e['a'],'b':e['b'],'points':pts,'width':10 if layer in ['cave','ramp']else 8,'layer':layer,'sampleStep':2})
bridges=[]
for b in p['bridgeReservations']:
    road=b.get('road') or (['west-shore','island']if b['center'][0]<0 else ['island','east-shore'])
    bridges.append({'id':b['id'],'center':point(b['center']),'roadId':f'road:{road[0]}:{road[1]}','overWater':b['overChannel'],'span':b['reservedSpanMetres'],'width':8,'deck':8,'deckThickness':.35,'archMin':6.25,'archCrown':7.1,'parapetHeight':1.05,'approachGradeTarget':.125})
bridges.append({'id':'forest-ramp-creek-footbridge','center':point([-298.4,460.5]),'roadId':'road:forest:underground','overWater':'forest-pond-and-creek','span':124,'width':10,'deck':14.5,'deckThickness':.35,'archMin':14.05,'archCrown':14.15,'parapetHeight':1.05,'navigableCrossing':False,'structure':'timber-boardwalk','waterLevelAtCrossing':14,'derivationNote':'Boardwalk keeps the full approved forest-to-cave approach above its creek and pond. No boat passage underneath the shallow-pond walkway; original planning source preserved.'})
cp=[{'x':z['center'][0],'z':-z['center'][1],'height':z['center'][2],'radius':150 if z['id']=='academy'else 125}for z in p['zones']if z['id']in ['common','forest','academy','anime','ancient']]
cp.extend([{'x':-420,'z':-680,'height':42,'radius':110},{'x':-330,'z':-440,'height':16,'radius':85}])
d={'schemaVersion':1,'units':'metres','coordinates':'game X,H,-N; Blender native X,N,H','planningSource':source.relative_to(R).as_posix(),'planningSHA256':hashlib.sha256(raw).hexdigest(),'bounds':{'minX':-552,'maxX':552,'minZ':-952,'maxZ':120},'terrainGrid':{'step':4,'chunkSize':128,'minX':-552,'maxX':552,'minZ':-952,'maxZ':120},'groundControlPoints':cp,'waters':waters,'channels':channels,'roads':roads,'bridges':bridges,'islands':[{'id':i['id'],'center':point(i['center']),'radii':{'x':i['radii'][0],'z':i['radii'][1]},'floor':i['floorH']}for i in(p['landIslands']if isinstance(p['landIslands'],list)else[p['landIslands']])],'cave':{'id':'cavern','center':point([-260,575,-50]),'radii':{'x':180,'z':135},'floor':-50,'ceiling':-15,'wallThickness':2,'rampRoadId':'road:forest:underground','lift':{'top':point(p['transportNodes']['lift-top']),'bottom':point(p['transportNodes']['lift-bottom']),'radius':4.5}},'sky':{'id':'sky-island','center':point([100,820,100]),'radii':{'x':170,'z':102.5},'floor':100,'undersideProfile':[[0,-43],[.13,-38],[.32,-31],[.62,-18],[.87,-7],[1,-.5]]},'dryCity':{'id':'dry-city','center':point([350,90,-38]),'radius':72,'floor':-38,'height':30},'gate':{'x':278,'z':-90,'wetX':269,'dryX':288,'halfWidth':5,'floor':-38,'height':9},'flight':{'minClearance':.8,'max':140,'bodyHeight':1.8},'zones':[{'id':z['id'],'ownerRole':z['ownerRole'],'origin':point(z['center']),'footprint':[[x,-n]for x,n in z['footprint']]}for z in p['zones']],'transportNodes':{k:point(v)for k,v in derivedNodes.items()},'terrainAdjustments':['Shared shore bridgeheads raised toH8 to solve real approach grades; approved planning source preserved.','Non-navigable forest creek crossed by an additional short footbridge.'],'rail':{'points':[[x,-n]for x,n in p['railLoop']],'stations':[[x,-n]for x,n in p['railStations']]},'status':'authored-world-v1 contract; integration and art approval pending'}
out=R/'assets/production/world-v1/terrain';out.mkdir(parents=True,exist_ok=True)
(out/'shared-terrain.json').write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
target=R/'src/world-v1';target.mkdir(parents=True,exist_ok=True)
(target/'terrain-data.js').write_text('// Generated by tools/world-v1-build-data.py; shared authoring/physics data.\nconst data = '+json.dumps(d,ensure_ascii=False,separators=(',',':'))+';\nfunction freeze(value){if(value&&typeof value==="object"){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}\nexport const WORLD_V1_DATA=freeze(data);\n',encoding='utf-8')
print('WORLD_V1_SHARED_DATA_READY',len(roads),'roads',len(bridges),'bridges')
