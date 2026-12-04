const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const root=path.join(os.homedir(),'Desktop','507_VFX_001_REVIEW');
const read=(dir,name)=>JSON.parse(fs.readFileSync(path.join(root,dir,name),'utf8'));
const still=read('实机画面','stills-实测记录.json'),video=read('实机录屏','play-实测记录.json'),compat=read('兼容验证','compat-实测记录.json');
const diffs=read('实机画面','同机位核对.json').measurements;
for(const g of [still,video,compat]){assert.ok(g.completed);assert.deepEqual(g.errors,[]);assert.equal(g.revision.id,'507-VFX-001');}
const by=(log,name)=>log.records.find(r=>r.name===name);
const effects=by(compat,'11a-水幕烟花与湖面'),magic=by(compat,'11b-魔法与体积雾');
assert.ok(effects.effects.visibleFireworkParticles>0 && effects.lake.visible);assert.ok(magic.effects.activeCasts>0||magic.effects.activeImpacts>0);
const lines=['# 实机画面与录屏核对','','采自本机 9031 候选，Edge 浏览器，1920 × 1080，游戏画质均衡，雾质量自动。所有图片均为 Three.js 游戏实时画面。','',
'| 同机位画面 | FOV | 摄像机位移 | 开启时可见雾体 / 局部光 |','|---|---:|---:|---:|',
...diffs.map(r=>'| '+r.scene+' | '+r.fov+'° | '+r.maxCameraDriftM+' m | '+r.activeVolumes+' / '+r.activeLights+' |'),
'','相机固定在同一个房间，先关闭再开启局部雾。天气、曝光、视角和画质沿用同一组设置。烟花、人物、水面及风场持续运动，连续拍摄产生的像素差包含这些动态。','',
'04 的同机位单项对照只调节局部光在雾中的散射；两张都保留雾密度、南瓜灯的发光材质和游戏原有光晕。','',
'| 实机录屏 | 时长 | 采集的实际画面帧数 |','|---|---:|---:|',
...video.records.filter(r=>r.name.endsWith(' · 完成')).map(r=>'| '+r.name.replace(' · 完成','')+' | '+r.seconds.toFixed(1)+' 秒 | '+r.capturedFrames+' |'),
'','步行与飞行使用实际房主角色、第三/第一人称和键盘输入。昼夜演示使用房主的昼夜按钮，固定同一台镜头，录下引擎原有过渡。录像保留实际时间，不含音轨。','',
'11a 的湖面同时出现烟花、喷泉和摩天轮倒影。采集时水秀灯亮起，可用水秀粒子位有 '+effects.lake.particles+' 个，可见烟花粒子有 '+effects.effects.visibleFireworkParticles+' 个。11b 记录到 '+magic.effects.activeCasts+' 个施法效果。11c 画面中心是月蚀迎宾员，房间状态为「'+by(compat,'11c-主街巡游').parade+'」。服务人物实例为 '+by(compat,'11c-主街巡游').parkCast.serviceInstances+' 个，当时呈现的游园游客为 '+by(compat,'11c-主街巡游').parkCast.visibleGuests+' 个。','',
'换装室内墙和门洞提供开、关对照，图 11d 展示换装室橱窗，11e 展示头发边缘。11g 定位到票亭上层透明窗材 E2_glass（不透明度 0.18），11j 从下层窗口拍到里侧柜台和陈设。原有窗光较亮，上层窗内部细节在此曝光下不可辨。','',
'每组 JSON 记录实际房号、相机位置和旋转、昼夜权重、反射状态、雾档位和连接状态。录屏时有编码开销，性能数据请看独立测试。',''];
fs.writeFileSync(path.join(root,'实机画面','画面验收说明.md'),lines.join('\n'));
const stationsFile=path.join(root,'兼容验证','stations-实测记录.json');
if(fs.existsSync(stationsFile)){
 const records=JSON.parse(fs.readFileSync(stationsFile,'utf8'));
 assert.ok(records.completed);
 const parade=by(records,'巡游实景队列');
 const rides=records.records.filter(r=>r.name.startsWith('候乘位置 '));
 assert.equal(rides.length,5);assert.ok(parade.spirits.paradeVisible>0);assert.ok(parade.inFrameCenters.length>=3);
 const test=fs.readFileSync(path.join(root,'兼容验证','五设施预约与乘坐回归.tap'),'utf8');assert.match(test,/# pass 14\b/);assert.match(test,/# fail 0\b/);
 fs.appendFileSync(path.join(root,'实机画面','画面验收说明.md'),[
  '', '## 巡游队伍与五处候乘区','',
  '11h 记录房主触发的主街巡游。镜头跟到引擎当时绘制的幽灵行列。采集阶段有 '+parade.spirits.paradeVisible+' 个游行实例，'+parade.inFrameCenters.length+' 个采样中心投影在画幅内。队伍沿石板路前进，前景可见贴地雾和演员的半透明轮廓。这个人数是该时刻的游戏实例数。','',
  '| 设施 | 购票入口（x, y, z，米） | 登记座位数 |','|---|---|---:|',
  ...rides.map(r=>'| '+({carousel:'旋转木马',pirate:'海盗船',coaster:'过山车',drop:'跳楼机',ferris:'摩天轮'})[r.name.slice(5)]+' | '+[r.boarding.x,r.boarding.y,r.boarding.z].map(n=>n.toFixed(2)).join(', ')+' | '+r.seats+' |'),'',
  '五处图片取自在 9031 游戏中实际抵达的候乘区，使用固定相机核对路面、灯具和设施轮廓。另在同一候选的独立服务进程复跑 14 项预约与乘坐检查，14 项通过。由真实 WebSocket 客户端购票，测试时钟推进预约与运行阶段。五台均通过十人同班发车及在登记出口下车。',''
 ].join('\n'));
}
