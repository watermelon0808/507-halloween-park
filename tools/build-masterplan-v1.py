"""Planning data only: continuous Halloween park, without changing live geometry."""
from pathlib import Path
import json,math,heapq

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/masterplan-2026-11-13';OUT.mkdir(exist_ok=True)

def zone(id,name,short,center,footprint,theme,play,day,night,links):
    return dict(id=id,name=name,short=short,center=center,footprint=footprint,theme=theme,corePlay=play,day=day,night=night,neighbors=links)

zones=[
zone('common','共享入口与月蚀嘉年华','入口嘉年华',[0,90,4],[[-170,-60],[170,-60],[180,190],[100,235],[-100,235],[-180,190]],'开放的怪诞嘉年华：有营业的售票、糖果摊、旋转设施、巡游前场与交通总站；庄园让出入口主视觉。','木马与摩天轮一入园可见；七人集合、变装室预留、短设施与巡游。','暖石、彩棚、花园喷泉、正在营业的摊位。','琥珀灯光与少量幽绿、怪诞演员、巡游；主路清楚可绕行。',['forest','ocean','ancient']),
zone('forest','噬影密林','幻兽森林',[-280,350,8],[[-480,190],[-150,190],[-150,520],[-410,560],[-500,420]],'扭根大树、溪谷、湿地栈道；建筑退成树屋和营地，避免又是一排古堡。','幻兽追踪、诱饵与追逐，另有平静观察路线。','上游溪流、林潭、林冠与幻兽生态。','怪影、发光孢子、可预判追逐；不强迫路人战斗。',['common','academy','underground']),
zone('academy','黑月学院','魔法学院',[-130,675,10],[[-400,540],[60,540],[60,860],[-400,860]],'北岸台地学院、车站、温室与庭院；学院湖在低处，城堡退到高处。','火车入学、学魔法、全园扫帚与3V3投球加找球比赛。','学院生活、湖岸课堂与飞行教学。','烛金彩窗、异动楼梯与禁区；比赛不占升空航路。',['forest','anime','sky','underground']),
zone('anime','结界之都','动漫主城',[230,690,4],[[70,530],[480,530],[480,860],[70,860]],'滨水现代街区、立体站台、结界街谷；与中式古都、石造学院一眼有别。','常驻主城＋镜廊、荒垣等可扩充地图池，瞄准施法、闪避和元素配合。','车站广场、街头社交、雨庭与公共滨水路。','空间折叠、警戒红与结界事件；公共过路走廊保持可用。',['academy','ancient','sky']),
zone('ancient','灯尽古都','百鬼古都',[300,380,4],[[170,235],[500,225],[520,520],[180,530],[145,420]],'水巷、戏台、廊桥、纸灯市场；井和祠堂有任务用途。','百鬼巡游、身份推理与驱鬼，白天经营水街。','有生活的水乡集市，桥头茶摊、投币许愿井。','灯尽巷、影戏和百鬼水上巡游；留安静回程路。',['anime','ocean','common']),
zone('ocean','沉冠海国','海洋世界',[350,90,-38],[[120,-65],[540,-65],[545,220],[270,235],[170,175]],'入口东侧直接进入海港，再下潜到空气穹顶王城；珊瑚、石殿与沉船分层。','自由潜水与城内步行；1–4人遗迹解谜、游泳、躲避与元素战斗，各队独立进度。','港口、可自由呼吸的海域与古老王城。','深靛海水、穹顶外巨影、幽光遗迹；氧气/鲨鱼危险只在自愿挑战。',['common','ancient']),
zone('underground','灰烬深城','地心迷城',[-260,575,-50],[[-440,440],[-100,440],[-100,700],[-440,700]],'密林与学院下方的断层城市；矿井、熔岩、地下水池，不再平地摆黑房子。','矿车、机关与熔岩躲避；至少两个真实地表出口。','探矿灯、岩层与矿工营地。','余烬脉动和断层巨影；地下保留自身环境光。',['forest','academy']),
zone('sky','坠月天域','天空城',[100,820,100],[[-60,720],[280,720],[280,925],[-60,925]],'学院与动漫城北侧上空的浮岛群，能看见下方世界；短桥、空港与浮石水庭。','立体飞行障碍与空港；连续扫帚上升航路，另设空艇和升降交通。','云海、银白旧石、空中观景与水庭。','冷月、断桥、浮岛巨影与坠落星光。',['academy','anime'])]

water=[
dict(id='moon',name='月蚀大湖',kind='lake',center=[0,330],radii=[130,95],level=0,depth=[2,12],purpose='公共观景、中央岛舞台、钓鱼岸、整点烟花合照与游船；保留横向桥捷径。'),
dict(id='bay',name='沉冠海湾',kind='bay',center=[320,80],radii=[200,130],level=0,depth=[2,60],purpose='港口、潜艇、自由潜水、海底穹顶王城；深海挑战在外侧下层。'),
dict(id='college',name='学院镜湖',kind='lake',center=[-80,590],radii=[85,50],level=0,depth=[2,6],purpose='入学到达、课堂和安静湖岸，主水系同高相连。'),
dict(id='forest-pond',name='林间月潭',kind='lake',center=[-330,440],radii=[55,32],level=14,depth=[1,5],purpose='上游钓鱼与幻兽饮水地；经瀑布下接湿地，船不能直接越瀑布。'),
dict(id='wetland',name='根影湿地',kind='lake',center=[-175,350],radii=[50,30],level=0,depth=[.5,3],purpose='主湖西支水面，低水栈桥、追踪与生态。'),
dict(id='entry-court',name='入口倒影水庭',kind='lake',center=[0,32],radii=[24,12],level=4,depth=[.15,.4],purpose='入口近景喷泉与倒影；独立循环，不冒充通航水路。'),
dict(id='cave-pool',name='地下萤湖',kind='lake',center=[-300,590],radii=[45,23],level=-55,depth=[1,8],purpose='地心地下水与机关，不与熔岩直接混流。'),
dict(id='sky-garden',name='浮岛水庭',kind='lake',center=[160,840],radii=[30,18],level=98,depth=[.2,1],purpose='天空水景、短瀑与雾化消散，不把全园淹成一条直瀑。')]
channels=[
dict(id='moon-bay',name='潮门水道',points=[[100,270],[135,235],[165,200],[210,160]],width=28,level=0,navigable=True),
dict(id='moon-college',name='学院河',points=[[0,420],[-15,455],[-40,495],[-50,550]],width=20,level=0,navigable=True),
dict(id='moon-wetland',name='湿地支溪',points=[[-120,350],[-150,350],[-175,350]],width=16,level=0,navigable=True),
dict(id='moon-ancient',name='纸灯河',points=[[120,350],[175,375],[210,415],[270,440]],width=20,level=0,navigable=True),
dict(id='north-canal',name='北岸运河',points=[[-40,495],[20,510],[130,515],[220,500],[270,440]],width=18,level=0,navigable=True),
dict(id='ancient-loop',name='古都水巷',points=[[210,415],[300,430],[350,390],[330,300],[270,285],[220,330],[210,415]],width=12,level=0,navigable=True),
dict(id='forest-fall',name='林潭瀑溪',points=[[-330,440],[-300,410],[-250,395],[-205,370],[-175,350]],width=9,levels=[14,12,7,1,0],navigable=False),
dict(id='upper-creek',name='高地源溪',points=[[-420,680],[-390,600],[-360,530],[-330,440]],width=7,levels=[42,31,23,14],navigable=False)]

nodes={'entry':[0,80,4],'west-gate':[-145,210,4],'forest':[-280,350,8],'academy':[-130,675,10],'anime':[230,690,4],'ancient':[300,380,4],'port':[165,160,3],'east-gate':[125,210,4],'west-shore':[-150,330,3],'island':[0,330,8],'east-shore':[150,330,3],'north-shore':[0,460,4],'sky':[100,820,100],'underground':[-260,575,-50],'dome':[350,90,-38]}
edges=[]
def edge(a,b,mode,via=(),**kw):
    pts=[nodes[a]]+list(via)+[nodes[b]];length=sum(math.dist(p,q)for p,q in zip(pts,pts[1:]));edges.append(dict(a=a,b=b,mode=mode,points=pts,lengthMetres=round(length,2),**kw))
edge('entry','west-gate','walk',[[-60,130,4],[-100,180,4]])
edge('west-gate','forest','walk',[[-210,250,5]])
edge('forest','academy','walk',[[-230,470,14],[-230,565,12]])
edge('academy','anime','walk',[[-30,695,10],[70,700,6]])
edge('anime','ancient','walk',[[230,560,4],[290,480,6]],bridge='Canal bridge at 295/430, preserve boat clearance.')
edge('ancient','port','walk',[[300,260,4],[220,220,8],[180,185,8]],bridge='Harbor arch bridge near185/190, deckH8, targetclearance6m.')
edge('port','east-gate','walk',[[145,180,4]])
edge('east-gate','entry','walk',[[100,150,4],[40,110,4]])
edge('west-gate','west-shore','walk',[[-160,270,4]])
edge('forest','west-shore','walk',[[-220,330,6]])
edge('west-shore','island','walk',[[-110,330,3],[-30,330,8]],bridge='Westmoonbridge: raised open span; physically reserve ascent/boat clearance.')
edge('island','east-shore','walk',[[30,330,8],[110,330,3]],bridge='Eastmoonbridge: raised open span; show navigable opening.')
edge('east-shore','ancient','walk',[[215,350,4]])
edge('west-shore','north-shore','walk',[[-150,410,4],[-80,455,4]])
edge('north-shore','east-shore','walk',[[85,450,4],[150,410,4]])
edge('north-shore','academy','walk',[[-120,485,4],[-155,530,6]])
edge('academy','sky','broom',[[-90,710,18],[-90,760,30],[-90,780,115],[-40,800,115]],continuous=True,approach='Climb outside west rock envelope, then cross above deck. No travel through island underside.')
edge('anime','sky','broom',[[320,715,25],[320,810,115],[260,820,115]],continuous=True,approach='Climb outside east rock envelope, then cross above deck.')
edge('academy','sky','airship',[[-100,735,30],[-100,850,115],[-30,850,115]],continuous=True)
edge('forest','underground','walk',[[-300,470,14],[-420,490,-4],[-300,540,-22],[-410,620,-36],[-330,660,-43]],continuous=True,terrain='Concept switchbacks keep straight-segment grade below18%; actual terrain, turns, steps and handrails still require whitebox validation.')
nodes['lift-top']=[-200,590,10];nodes['lift-bottom']=[-200,590,-50]
edge('academy','lift-top','walk')
edge('lift-top','lift-bottom','lift',continuous=True)
edge('lift-bottom','underground','walk',continuous=True)
edge('port','dome','swim',[[205,145,0],[250,125,-12],[300,100,-35]],continuous=True,airlock=True)
edge('port','dome','submarine',[[205,145,-2],[260,130,-18],[330,100,-35]],continuous=True,airlock=True)

water_graph=[['moon','bay'],['moon','college'],['moon','wetland'],['moon','ancient-canals'],['college','ancient-canals']]
for z in zones:z['ownerRole']='shared-infrastructure'if z['id']=='common'else'group-member-'+str(['sky','ocean','underground','forest','academy','ancient','anime'].index(z['id'])+1)
nodes['trial']=[285,780,4];nodes['expedition']=[390,720,4]
edge('anime','trial','walk',[[280,730,4]],entryOnly=True)
edge('anime','expedition','walk',[[330,690,4]],entryOnly=True)
rail=[[-15,-15],[-270,180],[-405,350],[-450,630],[-450,865],[-190,850],[180,890],[430,700],[480,420],[340,160],[110,-10],[-15,-15]]
rides=[
dict(id='carousel',name='怪诞木马',position=[-50,170,4],role='Entrance reveal, canopy visible from gate; side NPC and independent queue/exit.'),
dict(id='ferris',name='月轮摩天轮',position=[100,220,4],role='Lake and bay hinge; visual landmark, wheel and real seats move together.'),
dict(id='pirate',name='幽灵海盗船',position=[270,225,4],role='On north-shore land, facing harbor; full boarding apron and isolated motion envelope away from the navigable channel and swimmers.'),
dict(id='coaster',name='逐影过山车',position=[-180,250,5],role='Station on嘉年华北西缘; forest ridge, short tunnel, academy water edge and return. Not public transport.'),
dict(id='drop',name='钟楼坠落塔',position=[-160,130,4],role='Visible but off the gate axis; group with thrill apron, not quiet water street.')]
coaster=[[-180,250],[-290,280],[-405,380],[-390,500],[-250,530],[-170,490],[-190,390],[-150,290],[-180,250]]

data={'schemaVersion':1,'status':'planning-proposal; not game coordinates or installed scenery','dateLocal':'2026-11-13','coordinateContract':{'horizontal':'X east / N north, metres','vertical':'H absolute elevation, metres','futureGameMapping':'{x:X, y:H, z:-N}; not applied to the existing game','waterDatum':0},'mainEnvelope':{'x':[-550,550],'north':[-120,950],'note':'Working envelope, about1.1km by1.07km; zone footprints are design reservations, not filled construction. No empty land added just to meet area.'},'zones':zones,'waterBodies':water,'channels':channels,'waterConnectivitySameLevel':water_graph,'transportNodes':nodes,'transportEdges':edges,'railLoop':rail,'railStations':[[-15,-15],[-405,350],[-190,820],[430,700],[340,160]],'railNote':'Five conceptual stations. Academy station must connect the actual入学journey. Vehicles travel along the visible route; M fast travel remains optional.','coasterReservedCorridor':coaster,'coasterNote':'Reserve800–1000m effective track; length and speed verified during rig design. Prefer varied double-run cycle around90–120sec rather than scaling old42sec over new distance. This is a pacing proposal.','rides':rides,'flightArena':{'center':[-300,745,12],'size':[160,105],'flightAboveLocalFloor':[6,32],'publicRouteBuffer':30,'note':'3V3 fixed1seeker+2offense/defense,5min,10ring/50snitch ends,tie drawn. Public升空routes east of arena.'},'independentPools':{'parent':'anime','physicalAccess':'镜廊入口在结界主城站下，荒垣入口在该区东北旧城；副本任务队伍独立，公共地理不必分裂。','approvedRelicTeamRules':'Ocean relic remains1–4 per team, independent progress, checkpoints retained, spells enabled even during daytime.'},'principles':['Seven people own seven mainzones; shared water, ground and transport are continuous common infrastructure.','Each ground zone has two public connections; sky, underground and sea each have two arrival options.','Walking, swimming and flying are actual traversals; optional map teleport is not the only connection.','Buildings frame visible activities; entry reveals carousel, ferris and moving ride silhouettes.','Main paths remain quiet-safe; optional challenges and queues branch aside.','No battle/chase automatically blocks the only cross-zone route.','No runtime cutover or loss of approved art quality is authorized by this planning artifact.'],'research':'sources.json','currentGameRetained':'0.17.0'}
data['railStations'][2]=[-190,850]
data['waterGroups']={'ancient-canals':{'channels':['moon-ancient','north-canal','ancient-loop'],'level':0}}
data['landIslands']=[{'id':'moon-island','center':[0,330],'radii':[30,18],'floorH':8,'purpose':'Small public lighthouse/stage; exclude its footprint from lake water/riverbed queries.'}]
data['independentPools']['children']=[{'id':id,'entryNode':id,'parent':'anime','publicEntry':nodes[id],'progress':'Separate match/team instance state; physical entry remains inside the public anime district.'}for id in['trial','expedition']]

def intersect(a,b,c,d):
    x,y=b[0]-a[0],b[1]-a[1];u,v=d[0]-c[0],d[1]-c[1];den=x*v-y*u
    if abs(den)<1e-8:return None
    t=((c[0]-a[0])*v-(c[1]-a[1])*u)/den;s=((c[0]-a[0])*y-(c[1]-a[1])*x)/den
    return(a[0]+t*x,a[1]+t*y,t)if 0<=t<=1 and 0<=s<=1 else None

bridges=[]
for e in edges:
    if e['mode']!='walk':continue
    for a,b in zip(e['points'],e['points'][1:]):
        for channel in channels:
            if not channel.get('navigable'):continue
            for c,d in zip(channel['points'],channel['points'][1:]):
                hit=intersect(a,b,c,d)
                if hit and a[2]+(b[2]-a[2])*hit[2]>-5:
                    center=[round(hit[0],2),round(hit[1],2)]
                    if not any(math.dist(center,k['center'])<2 for k in bridges):bridges.append({'id':'river-bridge-'+str(len(bridges)+1),'center':center,'overChannel':channel['id'],'road':[e['a'],e['b']],'reservedSpanMetres':channel['width']+10,'targetDeckH':8,'targetBoatClearance':6,'approachesAndStructureValidated':False})
for side in[-1,1]:bridges.append({'id':'moon-bridge-'+str(side),'center':[side*75,330],'overChannel':'moon','reservedSpanMetres':90,'targetDeckH':8,'targetBoatClearance':6,'approachesAndStructureValidated':False})
data['bridgeReservations']=bridges
data['bridgeContract']='Every paper road/water crossing is explicitly reserved. Target deckH8/clearance6 are design inputs, not completed bridge meshes. Raise approaches and verify actual slopes/keels in the shared whitebox before migration.'
(OUT/'masterplan-v1.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

allowed={'walk','lift','broom','airship','swim','submarine'}
graph={n:[]for n in nodes}
for e in edges:
    assert e['mode']in allowed
    graph[e['a']].append(e['b']);graph[e['b']].append(e['a'])
seen={'entry'};pending=['entry']
while pending:
    for n in graph[pending.pop()]:
        if n not in seen:seen.add(n);pending.append(n)
assert seen==set(nodes),'Disconnected conceptual transport node'
loop=edges[:8];length=sum(e['lengthMetres']for e in loop)
descent=next(e for e in edges if e['a']=='forest'and e['b']=='underground')
grade=max(abs(b[2]-a[2])/math.dist(a[:2],b[:2])for a,b in zip(descent['points'],descent['points'][1:]));assert grade<=.18
report={'passed':True,'scope':'Design-data topology only, not terrain/collision/runtime verification.','reachableNodes':len(seen),'totalNodes':len(nodes),'publicGroundLoopMetres':round(length,1),'walkingAt5_5MetresPerSecondMinutes':round(length/5.5/60,2),'broomBoostAt12MetresPerSecondMinutes':round(length/12/60,2),'cavernConceptSegmentsMaxGrade':round(grade,4),'explicitBridgeReservations':len(bridges),'waterDatum':0,'sameLevelSurfaceWaterConnected':['moon','bay','college','wetland','ancient-canals'],'elevatedWaterConnections':'Forestpond cascades14→0; cave/sky/entry basins separate managed water systems.','pendingGeometryChecks':['Boat underbridge clearance and real quay/tide geometry','Cavern ramp maximum grade and all actual walkable surfaces','Flight continuous authority including sky underside obstacles','Ride motion envelopes and queue/exit paths','World streaming without making neighboring terrain disappear']}
(OUT/'planning-topology-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))

if __name__=='__main__':pass
