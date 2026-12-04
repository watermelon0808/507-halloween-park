import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const candidate=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const review=path.join(os.homedir(),'Desktop/507_VFX_001_REVIEW');
const url='http://127.0.0.1:9031/?room=FOG507';
const names=dir=>fs.readdirSync(path.join(review,dir)).sort();
const escape=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const link=(file,title)=>'<a href="'+file.split('/').map(encodeURIComponent).join('/')+'">'+escape(title)+'</a>';
const figure=(dir,file)=>'<figure><a href="'+encodeURI(dir+'/'+file)+'"><img loading="lazy" src="'+encodeURI(dir+'/'+file)+'" alt="'+escape(file)+'"></a><figcaption>'+escape(file.replace(/^\d+[a-z]?-?/,'').replace(/\.jpg$/i,''))+'</figcaption></figure>';
const pictures=names('实机画面').filter(s=>/\.jpg$/i.test(s)),movies=names('实机录屏').filter(s=>/\.mp4$/i.test(s));
const stats=JSON.parse(fs.readFileSync(path.join(review,'性能/1080p实测.json')));
if(!stats.complete||stats.results.length!==3||movies.length!==4)throw Error('Incomplete performance or capture evidence.');
for(const [dir,data] of [['实机画面','stills'],['兼容验证','compat'],['实机录屏','play']]){
 const j=JSON.parse(fs.readFileSync(path.join(review,dir,data+'-实测记录.json')));
 if(!j.completed||j.errors.length)throw Error('Incomplete evidence: '+dir);
}
const pairGroups=['01','02','03'].map(prefix=>pictures.filter(f=>f.startsWith(prefix)&&/ · [开关]\.jpg$/.test(f)).sort((a,b)=>a.includes('关')?-1:1));
if(pairGroups.some(group=>group.length!==2))throw Error('Missing a matched comparison.');
const additional=pictures.filter(f=>/^(04|05|06)/.test(f));
const results=stats.results.flatMap(r=>[['原版',r.off],['B 方案',r.on]].map(([label,v])=>'<tr><th>'+escape(r.name)+'</th><td>'+label+'</td>'+[v.averageFPS,v.onePercentLowFPS,v.p95FrameMs,v.gpuMeanMs??'不可取'].map(n=>'<td>'+n+'</td>').join('')+'</tr>')).join('');
const targetMiss=stats.results.filter(r=>r.on.p95FrameMs>1000/60 || r.on.onePercentLowFPS<60).map(r=>r.name);
const files=(dir,filter=()=>true)=>names(dir).filter(filter).map(f=>link(dir+'/'+f,f)).join('　');
const doc='<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>暮光乐园 · 夜雾实机验收</title><style>body{margin:0;background:#111923;color:#efe9de;font:16px/1.7 system-ui,sans-serif}main{max-width:1080px;margin:auto;padding:6vh 4vw}header{border-bottom:1px solid #526073;padding:1rem 0 2rem}h1,h2{font-family:Georgia,serif;line-height:1.25}h1{font-size:clamp(32px,5vw,60px);margin:.3em 0}h2{margin:2.4em 0 .7em}a{color:#ecc98e}header a{display:inline-block;background:#d9b778;color:#13171d;text-decoration:none;padding:.55em 1em;margin-right:1em}header p{max-width:63ch}figure{margin:0}img,video{display:block;width:100%;height:auto;background:#111}figcaption{padding:.3em 0 1em;color:#c1cad2;font-size:14px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.metrics{overflow-x:auto}table{border-collapse:collapse;min-width:560px;width:100%;text-align:right}th,td{padding:.4em .6em;border-bottom:1px solid #37404c}th:first-child,td:nth-child(2){text-align:left}small{color:#aebdcc}p{max-width:80ch}@media(max-width:650px){.pair{grid-template-columns:1fr}h2{margin-top:1.8em}}</style><main>'+
 '<header><small>暮光乐园 507</small><h1>万圣夜的园区雾气</h1><p>从出生点沿石路走进双塔，绕花坛看灯，再到镜湖栈道看水雾。右侧「夜雾调试」可随时切换，点「恢复 B 方案」回到交付默认值。</p><a href="'+url+'">进入本机可玩候选</a>'+link('启动候选.cmd','启动器')+'</header>'+
 '<h2>同机位夜景</h2><p>每组先关后开。关闭会撤掉夜间局部雾，保留远处大气透视。点击图片可看原始分辨率。</p>'+pairGroups.map(group=>'<div class="pair">'+group.map(f=>figure('实机画面',f)).join('')+'</div>').join('')+
 '<h2>南瓜灯、建筑灯与全园</h2><div class="pair">'+additional.map(f=>figure('实机画面',f)).join('')+'</div>'+
 '<h2>游园与昼夜过渡</h2><div class="pair">'+movies.map(f=>'<figure><video controls preload="none" playsinline src="'+encodeURI('实机录屏/'+f)+'"></video><figcaption>'+escape(f.slice(3,-4))+'</figcaption></figure>').join('')+'</div>'+
 '<h2>1080p 性能</h2><p>单人实机，中档游戏画质，雾效跟随游戏。每处固定相机，按原版、B、B、原版交替采样。原版指在同一份游戏中恢复原有的渲染路径。1% Low 取最慢 1% 帧的平均耗时换算。GPU 数值为引擎绘制整帧的耗时。</p><div class="metrics"><table><thead><tr><th>位置</th><th>配置</th><th>平均 FPS</th><th>1% Low FPS</th><th>P95 毫秒</th><th>平均 GPU 毫秒</th></tr></thead><tbody>'+results+'</tbody></table></div><p>'+escape(targetMiss.length?'稳定 60 FPS 仍待解决：'+targetMiss.join('、')+'。':'本轮三个固定机位的 1% Low 均达到 60 FPS。')+' 录像采集与性能计时分别执行。'+files('性能',n=>n.endsWith('.json'))+'</p>'+
 '<h2>表演、设施、玻璃和人物轮廓</h2><p>'+files('兼容验证',n=>n.endsWith('.tap')||n.endsWith('.md'))+'</p><div class="pair">'+names('兼容验证').filter(n=>n.endsWith('.jpg')).map(f=>figure('兼容验证',f)).join('')+'</div>'+
 '<h2>建筑与人物碰撞</h2><div class="pair">'+names('碰撞').filter(n=>n.endsWith('.jpg')).map(f=>figure('碰撞',f)).join('')+'</div><p>'+files('碰撞',n=>n.endsWith('.md')||n.endsWith('.json'))+'</p>'+
 '<h2>核验记录</h2><p>'+files('渲染核验',n=>n.endsWith('.md'))+'　'+files('实机画面',n=>n.endsWith('.json')||n.endsWith('.md'))+'　'+files('入口核验',n=>n.endsWith('.json'))+'　'+link('可回退候选源码.zip','可回退候选源码')+'</p>'+
 '<p>半透明发丝和玻璃沿用游戏现有的透明混合，局部光散射采用近似计算。实墙遮挡、相机转身和夜雾选取的实测边界见渲染核验。本轮帧率采自一个玩家的客户端，50 人同时实机游园有待单独验证。</p></main></html>';
fs.writeFileSync(path.join(review,'先看这里.html'),doc);
const command='@echo off\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "'+path.join(candidate,'start.ps1')+'"\r\nif errorlevel 1 pause\r\n';
fs.writeFileSync(path.join(review,'启动候选.cmd'),command);
function list(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(d=>d.isDirectory()?list(path.join(dir,d.name)):[path.join(dir,d.name)]);}
const snapshot=Object.fromEntries([path.join(candidate,'prepare.mjs'),path.join(candidate,'start.ps1'),...list(path.join(candidate,'overlay'))].map(f=>[path.relative(candidate,f),createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
fs.writeFileSync(path.join(review,'候选版本.json'),JSON.stringify({candidate,launch:url,baseline:'.runtime/char001-10play-local-9010',sha256:snapshot},null,2));
