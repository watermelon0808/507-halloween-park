import {WORLD_V1_DATA as D} from './terrain-data.js';
import {getVisitorProgress} from './park-activities.js';

export const REGION_GUIDE={
 common:{name:'迎宾街与月蚀湖',color:'#d8b979',brief:'设施登乘、湖畔合奏、烟花与巡游'},
 sky:{name:'坠月天域',color:'#a6cddb',brief:'骑扫帚穿越六个高空风环'},
 ocean:{name:'沉冠海国',color:'#64bab7',brief:'空气穹顶城、潜游与潮汐遗迹'},
 underground:{name:'灰烬深城',color:'#d99362',brief:'矿站复压与熔岩节拍挑战'},
 forest:{name:'噬影密林',color:'#94b977',brief:'观察足迹、取得信任、带灵兽穿藤归巢'},
 academy:{name:'黑月学院',color:'#bba1e2',brief:'蒸汽与导电课程、实飞落地、守卫连携'},
 ancient:{name:'灯尽古都',color:'#d6a37e',brief:'水街送笺、茶庭与水上戏台'},
 anime:{name:'结界之都',color:'#dc91ba',brief:'移动瞄准试炼与无脸男递票'},
};
const point=p=>Array.isArray(p)?{x:p[0],y:p[1],z:p[2]}:p;
export function visitorDestinations(api){
 const result=[];
 for(const r of api.world.regions){const m=r.markers?.find(m=>m.role==='arrival');result.push({id:r.id,name:r.name||REGION_GUIDE[r.id].name,regionId:r.id,position:point(m?.game||[r.nativeOrigin[0],r.nativeOrigin[2],-r.nativeOrigin[1]]),brief:r.id==='common'?'抵达暮光大街，沿水岸开始游园':REGION_GUIDE[r.id].brief});}
 for(const[id,r]of Object.entries(api.rideDefs||{}))if(r.boarding?.entrance)result.push({id:'ride:'+id,name:r.name||({ferris:'月蚀摩天轮',carousel:'幻夜旋转木马',pirate:'幽灵海盗船',coaster:'暗林过山车'})[id],regionId:'common',position:point(r.boarding.entrance),brief:({ferris:'高空环湖观景 · NPC 售票登乘',carousel:'旋转木马 · 轻松游玩',pirate:'往复高摆 · 可提前结束',coaster:'爬升与俯冲 · 自动第一视角'})[id]});
 if(api.world.photoProps?.arrival)result.push({id:'photo',name:api.world.photoProps.name||'湖畔合照打卡区',regionId:'common',position:point(api.world.photoProps.arrival),brief:'和同学在湖边装置前合影'});
 for(const d of api.world.park?.destinations||[])result.push({...d,position:point(d.position),brief:d.brief||d.description||(d.id==='wardrobe'?'参观入口换装室 · 自定义角色尚未开放':d.id.startsWith('npc:')?'靠近按 E，与嘉宾实际互动':d.id==='landmark:lake'?'天象剧场、湖岸观景与大型合照':'区域标志建筑 · 前场探索与向导服务')});
 for(const d of api.world.indoorDestinations||[])result.push({...d,position:point(d.position)});
 return result;
}
export function createVisitorMap({svg,list,status,api,onTravel}){
 const doc=svg.ownerDocument,ns='http://www.w3.org/2000/svg',destinations=visitorDestinations(api),groups=new Map(),distanceNodes=[];
 const add=(tag,attrs,parent=svg)=>{const e=doc.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);parent.append(e);return e;};
 svg.replaceChildren();list.replaceChildren();
 // Broad themed areas and waterways are a park plan; vertical regions remain
 // labelled explicitly instead of implying a traversable ground connection.
 for(const r of api.world.regions){const[x,n,h]=r.nativeOrigin,id=r.id,g=REGION_GUIDE[id],z=-n;add('ellipse',{cx:x,cy:z,rx:id==='common'?130:102,ry:id==='common'?155:88,fill:g.color,'fill-opacity':.12,stroke:g.color,'stroke-opacity':.4,'stroke-width':2});const t=add('text',{x,y:z-62,'text-anchor':'middle',class:'map-area-label'});t.textContent=g.name;const small=add('text',{x,y:z-41,'text-anchor':'middle',class:'map-height-label'});small.textContent=id==='sky'?'空域 · 扫帚抵达':id==='ocean'?'水下 · 城内步行':id==='underground'?'地下 · 矿道与升降口':'地面园区';}
 for(const w of D.waters.filter(w=>w.layer==='ground'))add('ellipse',{cx:w.center.x,cy:w.center.z,rx:w.radii.x,ry:w.radii.z,fill:'#224c60',stroke:'#588c9c','stroke-width':2});
 for(const c of D.channels)add('polyline',{points:c.points.map(p=>p.x+','+p.z).join(' '),fill:'none',stroke:'#28566a','stroke-width':c.width,'stroke-linecap':'round'});
 for(const r of D.roads)add('polyline',{points:r.points.map(p=>p.x+','+p.z).join(' '),fill:'none',stroke:r.layer==='sky'?'#92abc2':r.layer==='cave'?'#bc836b':'#c3ad85','stroke-width':r.layer==='ground'?7:4,'stroke-dasharray':r.layer==='ground'?'none':'9 6','stroke-linejoin':'round'});
 for(const[id,g]of Object.entries(REGION_GUIDE)){const details=doc.createElement('details');details.dataset.region=id;details.open=id==='common';const summary=doc.createElement('summary');summary.textContent=g.name;summary.style.setProperty('--zone-color',g.color);details.append(summary);const p=doc.createElement('p');p.textContent=g.brief;details.append(p);list.append(details);groups.set(id,details);}
 for(const d of destinations){const p=d.position;if(!p)continue;const button=doc.createElement('button');button.dataset.destination=d.id;button.setAttribute('aria-label',d.name);const title=doc.createElement('strong'),desc=doc.createElement('span'),distance=doc.createElement('small');title.textContent=d.name;desc.textContent=d.brief;button.append(title,desc,distance);button.onclick=()=>onTravel(d.id);groups.get(d.regionId||'common')?.append(button);distanceNodes.push({p,node:distance});
  const marker=add(d.id==='photo'?'rect':'circle',d.id==='photo'?{id:'map-photo',x:p.x-8,y:p.z-8,width:16,height:16,rx:3}:{cx:p.x,cy:p.z,r:d.id.startsWith('landmark:')?9:6});for(const[k,v]of Object.entries({fill:REGION_GUIDE[d.regionId||'common'].color,stroke:'#f4ead8','stroke-width':1.5,class:'map-node',role:'button',tabindex:0,'aria-label':d.name,'data-destination':d.id}))marker.setAttribute(k,v);marker.onclick=()=>onTravel(d.id);marker.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onTravel(d.id);}};const t=add('title',{},marker);t.textContent=d.name+' · '+d.brief;
 }
 const player=add('g',{id:'map-player',role:'img','aria-label':'你在这里'});add('circle',{r:17,fill:'#fae9a3','fill-opacity':.18,stroke:'#fae9a3','stroke-width':2},player);add('path',{id:'map-heading',d:'M0 -14 L7 7 L0 3 L-7 7 Z',fill:'#fff6ca',stroke:'#10151d','stroke-width':2},player);const here=add('text',{x:22,y:6,class:'map-here'},player);here.textContent='你在这里';
 let lastRegion=null;
 return{update(p,region,{expand=false}={}){if(!p)return;player.setAttribute('transform',`translate(${p.position.x} ${p.position.z})`);player.querySelector('#map-heading').setAttribute('transform',`rotate(${-((p.yaw||0)*180/Math.PI)})`);for(const{p:q,node}of distanceNodes){const d=Math.hypot(q.x-p.position.x,q.y-p.position.y,q.z-p.position.z);node.textContent=`直线 ${Math.round(d)} 米${Math.abs(q.y-p.position.y)>30?' · 跨层':''} · 约 5 秒传送`;}if(expand||region!==lastRegion){for(const[id,details]of groups){details.open=id===region;details.dataset.current=String(id===region);}lastRegion=region;}status.textContent=`你在${REGION_GUIDE[region]?.name||'园区'} · ${Math.round(p.position.y)} 米高度。选择地点传送，抵达后按 E 参加项目。`;}};
}
export function renderVisitorPassport(root,player,onTravel,world={}){
 const doc=root.ownerDocument,p=getVisitorProgress(player);root.replaceChildren();
 const heading=doc.createElement('p');heading.className='passport-title';heading.textContent=`${p.title} · 七域印记 ${p.stampCount} / 7`;root.append(heading);
 const grid=doc.createElement('div');grid.className='passport-stamps';
 for(const[id,g]of Object.entries(REGION_GUIDE).filter(([id])=>id!=='common')){const b=doc.createElement('button'),done=p.stamps.includes(id);b.className=done?'stamped':'';b.textContent=(done?'✓ 已盖章 · ':'前往 · ')+g.name;b.onclick=()=>onTravel(id);grid.append(b);}root.append(grid);
 const unlocked=doc.createElement('p');unlocked.textContent=p.unlocks.includes('firefly-trail')?'已解锁萤火尾迹：移动时会在身后留下流光。':'集齐 3 区印记解锁萤火尾迹；集齐 7 区获得七域夜游大师称号。';root.append(unlocked);
 const names={'lake-duet':'湖畔合奏','parade-visit':'巡游同行','parade-photo':'巡游留影','parade-photo-group':'百鬼同框','noface-ticket':'无脸男的车票','nyanko-guide':'猫咪老师的引路铃','hagrid-care':'幼兽照料纪念','forest-mossling-friend':'苔角灵兽的信任','academy-apprentice':'黑月学徒徽章','academy-quidditch':'镜湖飞行赛记录','indoor-sky':'风向掌舵章','indoor-ocean':'贝壳回声章','indoor-underground':'阀门工匠章','indoor-forest':'草药照料章','indoor-academy':'冰晶折光章','indoor-ancient':'灯谜茶会章','indoor-anime':'结界反击章'};
 const souvenirs=doc.createElement('p');souvenirs.textContent='纪念物：'+((player?.souvenirs||[]).map(id=>names[id]).filter(Boolean).join('、')||'尚未收集。与嘉宾互动、完成双人钟或参与巡游即可获得。');root.append(souvenirs);
 const cast=world.paradeCast?.characters;if(cast?.length){const seen=new Set(player?.guestGreetings||[]);for(const[id,reward]of[['noface','noface-ticket'],['nyanko','nyanko-guide'],['hagrid','hagrid-care']])if(player?.souvenirs?.includes(reward))seen.add(id);const title=doc.createElement('p');title.className='passport-title';title.textContent=`嘉宾见闻 · ${cast.filter(c=>seen.has(c.id)).length} / ${cast.length}`;root.append(title);const found=doc.createElement('div');found.className='passport-stamps';for(const c of cast.filter(c=>seen.has(c.id))){const b=doc.createElement('button');b.className='stamped';b.textContent=c.name+' · '+(REGION_GUIDE[c.regionId||c.region]?.name||'游园嘉宾');b.onclick=()=>onTravel(c.regionId||c.region);found.append(b);}root.append(found);if(!seen.size){const hint=doc.createElement('p');hint.textContent='走近游园嘉宾按 E 打招呼，或完成三位常驻嘉宾的互动。见闻记录会保存在本次房间会话。';root.append(hint);}}
}
