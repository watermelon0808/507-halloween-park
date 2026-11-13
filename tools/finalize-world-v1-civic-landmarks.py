"""Freeze the selected civic asset handoff without changing model/image bytes."""
from pathlib import Path
import datetime,hashlib,json
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'assets/production/world-v1/regional-landmarks-civic'
read=lambda p:json.loads(Path(p).read_text(encoding='utf-8'))
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
write=lambda p,v:Path(p).write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
verification=read(OUT/'verification.json');assert verification['failed']==0
models=[];gallery=[]
names={'ocean':'海底王冠神殿','academy':'黑月列车城堡','ancient':'百鬼照夜楼'}
for id in['ocean','academy','ancient']:
 r=read(OUT/id/'report.json');layout=read(OUT/id/'layout.json')
 assert sha(ROOT/r['source'])==r['sourceSha256']and sha(ROOT/r['stagedRuntime'])==r['runtimeSha256']
 assert layout['id']=='landmark-'+id and len(r['rendered'])==4
 r['visualInspection']={'reviewed':True,'method':'All four final actual Blender images viewed directly, including same-camera day/night and low visitor perspective.','userApproved':False,'reviewNotes':{'ocean':'Readable shell fan, curved vault ribs, real open portal, suspended pearl lights, bench/directory/pearl counter. Inside the original air dome.','academy':'Filled principal/cloister gables with real rose apertures, outset clock, real lower/upper windows, open hall passage and ticket court.','ancient':'Continuous grounded timber supports, real upper floors, enclosed paper-window frames, three hipped ring roofs and clear ground passage. Night lattice remains visible.'}[id]}
 for image in r['rendered']:
  assert image['actualBlenderRender']and image['captureSourceSha256']==r['sourceSha256']and sha(ROOT/image['path'])==image['sha256']
  image['reviewLighting']={'renderer':'Blender Cycles / AgX','samples':16 if id=='ocean'else 24,'supplementalPhotographicAreaFillWatts':12000 if image['mode']=='night'else 60000 if id=='ocean'else 0,'runtimePixelMatchClaim':False}
  gallery.append({**image,'regionId':id,'componentId':layout['id'],'title':names[id]+' · '+('整体'if image['view']=='hero'else'游客近景')+' · '+('日景'if image['mode']=='day'else'夜景')})
 write(OUT/id/'report.json',r)
 models.append({'id':layout['id'],'regionId':id,'name':names[id],'source':r['source'],'sourceSha256':r['sourceSha256'],'stagedRuntime':r['stagedRuntime'],'runtimeSha256':r['runtimeSha256'],'runtimeBytes':r['runtimeBytes'],'layout':(OUT/id/'layout.json').relative_to(ROOT).as_posix(),'layoutSha256':sha(OUT/id/'layout.json'),'stagedLayout':(OUT/'staging'/('civic-'+id+'-layout.json')).relative_to(ROOT).as_posix(),'arrivalYaw':layout['arrivalYaw'],'markers':layout['markers'],'triangles':r['triangles'],'runtimeBatches':r['runtimeBatches'],'boundsNative':r['nativeBounds'],'sharedNodes':layout['sharedNodes'],'nightNodes':layout['nightNodes'],'dayNodes':layout['dayNodes']})
index={'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'geometry and 12 actual review renders frozen; root integration and game verification remain separate','models':models,'images':gallery,'verification':{'file':(OUT/'verification.json').relative_to(ROOT).as_posix(),'passed':verification['passed'],'walkRoutes':len(verification['walks']),'walkSteps':sum(w['steps']for w in verification['walks']),'originalHashesPreserved':len(verification['originalSources']),'water':verification['waterClearance']},'userApproved':False,'runtimeIntegrated':False,'sourceCredits':read(OUT/'plan.json')['sourceCredits']}
write(OUT/'index.json',index)
readme='''# 三座区域地标建筑交付

这组资产包括海底王冠神殿、黑月列车城堡和百鬼照夜楼。三座建筑分别采用贝壳曲拱、铁路学院院落和木构戏楼的体量与材料，均有真实门洞、地面参观路线、主题商窗、导览牌、座椅及合照前场。模型目前保存在本目录的 staging，接入与游戏内验收由主工程另行完成，未记为用户已批准。

| 建筑 | Blender 原点 X,N,H（米） | 主要建筑尺度 | 运行网格三角形 | 材质/空间批次 |
| --- | --- | --- | ---: | ---: |
| 海底王冠神殿 | 360,49,-38 | 40米宽，扇冠离地约24.65米 | 73,390 | 38 |
| 黑月列车城堡 | -232,759,6.2 | 48米宽，钟塔离地约44.61米 | 662,772 | 106 |
| 百鬼照夜楼 | 414,392,6 | 飞檐总宽约49.4米，离地约39.51米 | 183,260 | 79 |

海国的半壳拱顶、扇形冠饰、珍珠陈列和悬吊灯具位于原空气穹顶内；导出时逐顶点核对实际72×30米椭球边界。学院有真正可穿行的前后门、铁玻璃站庭、票卡与行李柜台，以及连到原铁路预留地的步道和实体小站台。古都有三层四坡挑檐、连续柱梁、纸窗、纸卷商铺、低台阶舞台，以及跨过原古都水巷的桥。桥体没有用整箱基础填住水道。

`index.json` 是接入清单，逐项记录源文件、运行包、布局、源和运行包哈希、标准标记和全部12张图片。每个区域保留独立 `editable.blend`、`layout.json`、`report.json`。运行包为 `staging/civic-{region}.glb`，运行组件 ID 为 `landmark-{region}`。坐标仅在 glTF 导出时从 Blender X,N,H 转为游戏 X,H,-N，一律使用绝对位置。

每包按材质、昼夜层和32米空间格合批，保留 PBR 贴图、UV、法线与透光材质。`sharedNodes` 常显，`nightNodes` 控制夜间暖窗与灯芯。海底居住穹顶有全天照明，灯位提供不同的日夜亮度；夜景并非把白天整个关黑。学院包还包含南侧步道和北侧站台，古都包包含整座桥，加载与剔除应使用清单里的完整 bounds。

本轮共享物理规则实测41项通过，包含14条日夜连续步行、共4,820个50毫秒子步。测试从原区域到达点走到新建筑内部，并走到海国商窗、学院售票柜台、古都舞台和学院北站台；原区域 NPC 和到达标记未被新实体堵住。古都水巷沿真实水道中心线及左右各2米的三条线路采样423点，水域身份和深度均核对通过；新桥构件的最低保守净空约2.82米，高于本次1.8米游泳身体要求。原13份模型、地形和规则文件哈希未变。证据在 `verification.json`。

图片为实际 Blender Cycles 渲染，每座建筑各有整体/游客近景的日夜两组，共12张1280×800图片。每张记录实际源 SHA；没有用概念图替换。为看清建筑材质和深檐结构，审阅场景附加了摄影补光，另附原区域与地形上下文；没有将这些上下文写回模型源。它们用于验收建模与材质，不等同于浏览器内最终灯光截图。游戏内灯光、加载和相机仍需在接入后复验。

本包不新增可运行列车、楼层任务或20人设备性能结论。地面路线已实测，上层飞行游览与具体项目操作不在本包验收范围。建筑现有字牌采用 Blender 内置字体的实体字，游戏地图和向导名称仍由主工程提供。原贴图来源、作者与许可记录沿用入口湖畔材质库的 `sources.json` 和 `material-bake-report.json`，相对路径见各区报告。

交付前只检查本次新文件的文本隐形字符与 AI 专属元数据，保留 Blender 信息、材料来源和其余正常元数据，不做统计改写或像素水印移除。具体范围及本机检查结果见 `metadata-verification.json`。
'''
(OUT/'README.md').write_text(readme,encoding='utf-8')
print(json.dumps({'models':len(models),'images':len(gallery),'passed':verification['passed'],'walkSteps':index['verification']['walkSteps']}))
