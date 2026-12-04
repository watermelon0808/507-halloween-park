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
const mainRideBrief={
 carousel:'入园左侧 · 迎宾广场的第一站',pirate:'西侧步道 · 往复高摆的幽灵船',
 drop:'西侧步道 · 多轮升降与失重俯冲',coaster:'西侧步道 · 高速俯冲与翻环',ferris:'东北岸 · 高空环湖观景',
};
const mainParkStops={
 arrival:{name:'入园广场',color:'#d8b979',brief:'迎宾城堡、换装室与旋转木马'},
 avenue:{name:'暮光大街',color:'#edaa82',brief:'西侧游乐步道、沿街店铺与中央 BOSS 擂台'},
 lake:{name:'月蚀湖',color:'#9fc2d3',brief:'码头、垂钓、湖岸演出与东北岸摩天轮'},
};
function mainParkMapStop(position){
 if(position.z>=-10)return 'arrival';
 return position.z>=-175?'avenue':'lake';
}
export function visitorDestinations(api){
 const result=[],scope=api.world.parkScope,ridePrices=api.world.parkMarket?.ridePrices??api.parkMarket?.ridePrices;
 for(const r of api.world.regions){const m=r.markers?.find(m=>m.role==='arrival');result.push({id:r.id,name:r.name||REGION_GUIDE[r.id].name,regionId:r.id,position:point(m?.game||[r.nativeOrigin[0],r.nativeOrigin[2],-r.nativeOrigin[1]]),brief:r.id==='common'?'抵达暮光大街，沿水岸开始游园':REGION_GUIDE[r.id].brief});}
 for(const[id,r]of Object.entries(api.rideDefs||{}))if(r.boarding?.entrance){
  const brief=(scope?.id==='main'?mainRideBrief[id]:undefined)??r.description??({ferris:'高空环湖观景',carousel:'旋转木马 · 轻松游玩',pirate:'往复高摆 · 可提前结束',coaster:'爬升与俯冲 · 自动第一视角'})[id]??'抵达后向售票员购票';
  const price=ridePrices?.[id];
  result.push({id:'ride:'+id,name:r.name||({ferris:'月蚀摩天轮',carousel:'幻夜旋转木马',pirate:'幽灵海盗船',coaster:'暗林过山车'})[id],regionId:'common',position:point(r.boarding.entrance),brief:(scope?.id==='main'?'可乘坐 · ':'')+brief+(Number.isSafeInteger(price)?` · ${price} 乐园币/次`:'')});
 }
 if(api.world.photoProps?.arrival)result.push({id:'photo',name:api.world.photoProps.name||'湖畔合照打卡区',regionId:'common',position:point(api.world.photoProps.arrival),brief:'和同学在湖边装置前合影'});
 for(const d of api.world.park?.destinations||[])result.push({...d,position:point(d.position),brief:d.brief||d.description||(d.id==='wardrobe'?'入口左侧室内更换人物、套装和配饰':d.id.startsWith('npc:')?'靠近按 E，与嘉宾实际互动':d.id==='landmark:lake'?'天象剧场、湖岸观景与大型合照':'区域标志建筑 · 前场探索与向导服务')});
 for(const d of api.world.indoorDestinations||[])result.push({...d,position:point(d.position)});
 return scope?.id==='main'?result.filter(d=>scope.openRegionIds.includes(d.regionId??'common')):result;
}
// Floors share a ground-plan position. Group overlapping screen-sized hit
// areas instead of letting the last SVG circle hide every destination below.
export function groupMapDestinations(destinations,{unitsPerPixel=1,hitRadiusPx=20,gapPx=3}={}){
 const minimum=(hitRadiusPx*2+gapPx)*unitsPerPixel,groups=destinations.filter(d=>Number.isFinite(d.position?.x)&&Number.isFinite(d.position?.z)).map(d=>({x:d.position.x,z:d.position.z,destinations:[d]}));
 let changed=true;
 while(changed){changed=false;for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;j++){
  const a=groups[i],b=groups[j];if(Math.hypot(a.x-b.x,a.z-b.z)>minimum)continue;
  const count=a.destinations.length+b.destinations.length;a.x=(a.x*a.destinations.length+b.x*b.destinations.length)/count;a.z=(a.z*a.destinations.length+b.z*b.destinations.length)/count;a.destinations.push(...b.destinations);groups.splice(j--,1);changed=true;
 }}
 return groups;
}
export function createVisitorMap({svg,list,status,api,onTravel}){
 const doc=svg.ownerDocument,ns='http://www.w3.org/2000/svg',destinations=visitorDestinations(api),groups=new Map(),distanceNodes=[],placeDistanceNodes=[];
 const scope=api.world.parkScope?.id==='main'?api.world.parkScope:null;
 const add=(tag,attrs={},parent=svg)=>{const e=doc.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);parent.append(e);return e;};
 svg.replaceChildren();list.replaceChildren();
 svg.setAttribute('role','group');svg.setAttribute('tabindex','-1');
 let topography=svg;
 if(scope){
  const {bounds,bands}=scope,margin=29;
  svg.setAttribute('viewBox',`${bounds.minX-margin} ${bounds.minZ-margin} ${bounds.maxX-bounds.minX+2*margin} ${bounds.maxZ-bounds.minZ+2*margin}`);
  svg.setAttribute('aria-label','主院区游园地图');
  const westernEdge=bands.map(b=>`${b.minX},${b.minZ} ${b.minX},${b.maxZ}`);
  const easternEdge=[...bands].reverse().map(b=>`${b.maxX},${b.maxZ} ${b.maxX},${b.minZ}`);
  const points=[...westernEdge,...easternEdge].join(' '),clipId=(svg.id||'world-map')+'-open-area';
  const definitions=add('defs',{}),clip=add('clipPath',{id:clipId},definitions);
  add('polygon',{points},clip);
  add('polygon',{points,fill:'#26343b',stroke:'#d8b979','stroke-width':2,'stroke-opacity':.75,'stroke-linejoin':'round'});
  topography=add('g',{'clip-path':`url(#${clipId})`});
 }else{
  for(const r of api.world.regions){const[x,n]=r.nativeOrigin,id=r.id,g=REGION_GUIDE[id],z=-n;add('ellipse',{cx:x,cy:z,rx:id==='common'?130:102,ry:id==='common'?155:88,fill:g.color,'fill-opacity':.12,stroke:g.color,'stroke-opacity':.4,'stroke-width':2});const t=add('text',{x,y:z-62,'text-anchor':'middle',class:'map-area-label'});t.textContent=g.name;const small=add('text',{x,y:z-41,'text-anchor':'middle',class:'map-height-label'});small.textContent=id==='sky'?'空域 · 扫帚抵达':id==='ocean'?'水下 · 城内步行':id==='underground'?'地下 · 矿道与升降口':'地面园区';}
 }
 for(const w of D.waters.filter(w=>w.layer==='ground'))add('ellipse',{cx:w.center.x,cy:w.center.z,rx:w.radii.x,ry:w.radii.z,fill:'#224c60',stroke:'#588c9c','stroke-width':2},topography);
 for(const c of D.channels)add('polyline',{points:c.points.map(p=>p.x+','+p.z).join(' '),fill:'none',stroke:'#28566a','stroke-width':c.width,'stroke-linecap':'round'},topography);
 for(const r of D.roads){
  if(scope&&r.layer!=='ground')continue;
  add('polyline',{points:r.points.map(p=>p.x+','+p.z).join(' '),fill:'none',stroke:r.layer==='sky'?'#92abc2':r.layer==='cave'?'#bc836b':'#c3ad85','stroke-width':r.layer==='ground'?7:4,'stroke-dasharray':r.layer==='ground'?'none':'9 6','stroke-linejoin':'round'},topography);
 }
 if(scope){
  add('polyline',{points:'0,68 0,-185',fill:'none',stroke:'#dfc592','stroke-width':8,'stroke-linecap':'round'},topography);
  const promenade=api.world.mainParkPaths?.lakePromenade;
  if(promenade?.length){
   const points=['0,-178','8,-178','8,-205','22,-212',...promenade.map(([x,,z])=>x+','+z)].join(' ');
   const bridge=add('polyline',{id:'map-lake-promenade',points,fill:'none',stroke:'#e2c399','stroke-width':4,'stroke-linecap':'round','stroke-linejoin':'round'},topography);
   add('title',{},bridge).textContent='月湖栈桥 · 步行往湖心剧场';
  }
  const wheelWalk=api.world.mainParkPaths?.wheelPromenade;
  if(wheelWalk?.length){
   const ticket=api.rideDefs?.ferris?.boarding?.entrance;
   const points=[...wheelWalk.map(([x,,z])=>x+','+z),...(ticket?[ticket.x+','+ticket.z]:[])].join(' ');
   const bridge=add('polyline',{id:'map-wheel-promenade',points,fill:'none',stroke:'#e2c399','stroke-width':4,'stroke-linecap':'round','stroke-linejoin':'round'},topography);
   add('title',{},bridge).textContent='北岸星轮栈桥 · 步行往摩天轮';
  }
  for(const [label,walk] of Object.entries(api.world.mainParkPaths?.westWalks??{})){
   const road=add('polyline',{id:'map-west-walk-'+label,points:walk.map(([x,,z])=>x+','+z).join(' '),fill:'none',stroke:'#d4a06e','stroke-width':3.7,'stroke-linecap':'round','stroke-linejoin':'round'},topography);
   add('title',{},road).textContent='迎宾木马广场与西侧游乐步道';
  }
  for(const [name,x,z] of [['木马广场',-29,-14],['西侧游乐区',-90,-70],['月蚀湖',0,-370]]){
   add('text',{x,y:z,'text-anchor':'middle',class:'map-area-label'},topography).textContent=name;
  }
 }
 const picker=doc.createElement('section');picker.className='map-place-picker';picker.id=(svg.id||'world-map')+'-places';picker.hidden=true;picker.setAttribute('role','region');picker.setAttribute('aria-labelledby',picker.id+'-title');
 const pickerHeader=doc.createElement('div');pickerHeader.className='map-place-heading';const pickerTitle=doc.createElement('h3');pickerTitle.id=picker.id+'-title';const collapse=doc.createElement('button');collapse.type='button';collapse.textContent='收起';collapse.setAttribute('aria-label','收起此处地点');pickerHeader.append(pickerTitle,collapse);const options=doc.createElement('div');picker.append(pickerHeader,options);list.append(picker);
 let lastPlayer=null,openedMarker=null,openedIds=[],markerScale=null;
 function closePlace(){if(picker.hidden)return false;picker.hidden=true;openedMarker?.setAttribute('aria-expanded','false');(openedMarker?.isConnected?openedMarker:svg).focus();openedMarker=null;openedIds=[];return true;}
 function distances(){if(!lastPlayer)return;for(const{p:q,node,height}of[...distanceNodes,...placeDistanceNodes]){const d=Math.hypot(q.x-lastPlayer.position.x,q.y-lastPlayer.position.y,q.z-lastPlayer.position.z);node.textContent=`${height?`${Math.round(q.y)} 米高度 · `:''}直线 ${Math.round(d)} 米${Math.abs(q.y-lastPlayer.position.y)>30?' · 跨层':''} · 约 ${scope?2:5} 秒传送`;}}
 function destinationButton(d,parent,nodes,{height=false}={}){const button=doc.createElement('button');button.type='button';button.dataset.destination=d.id;button.setAttribute('aria-label',d.name+(height?`，高度 ${Math.round(d.position.y)} 米`:''));const title=doc.createElement('strong'),desc=doc.createElement('span'),distance=doc.createElement('small');title.textContent=d.name;desc.textContent=(height?REGION_GUIDE[d.regionId||'common'].name+' · ':'')+(d.brief||'抵达后寻找工作人员');button.append(title,desc,distance);button.onclick=()=>onTravel(d.id);parent.append(button);nodes.push({p:d.position,node:distance,height});return button;}
 function openPlace(group,marker,{focus=true}={}){const focusedId=doc.activeElement?.dataset?.destination;openedMarker?.setAttribute('aria-expanded','false');openedMarker=marker;openedIds=group.destinations.map(d=>d.id);marker.setAttribute('aria-controls',picker.id);marker.setAttribute('aria-expanded','true');pickerTitle.textContent=`此处地点 · ${group.destinations.length}`;options.replaceChildren();placeDistanceNodes.length=0;let first,previous;
  for(const d of [...group.destinations].sort((a,b)=>(b.position.y-a.position.y)||a.name.localeCompare(b.name,'zh-Hans'))){const button=destinationButton(d,options,placeDistanceNodes,{height:true});first??=button;if(d.id===focusedId)previous=button;}
  picker.hidden=false;distances();if(focus)first?.focus();else previous?.focus();
 }
 collapse.onclick=closePlace;const escape=e=>{if(e.key==='Escape'&&closePlace()){e.preventDefault();e.stopPropagation();}};svg.addEventListener('keydown',escape);list.addEventListener('keydown',escape);
 const boss=scope&&destinations.find(d=>d.id==='park:boss-court'&&d.position);
 if(boss)destinationButton(boss,list,distanceNodes).className='map-featured-destination';
 for(const[id,g]of Object.entries(scope?mainParkStops:REGION_GUIDE)){const details=doc.createElement('details');details.dataset.region=id;details.open=id===(scope?'arrival':'common');const summary=doc.createElement('summary');summary.textContent=g.name;summary.style.setProperty('--zone-color',g.color);details.append(summary);const p=doc.createElement('p');p.textContent=g.brief;details.append(p);list.append(details);groups.set(id,details);}
 for(const d of destinations)if(d.position&&d!==boss){
  const group=scope?mainParkMapStop(d.position):(d.regionId||'common');
  destinationButton(d,groups.get(group)||groups.get('common'),distanceNodes);
 }
 const markers=add('g',{class:'map-destination-markers'});
 function rebuildMarkers(){const rect=svg.getBoundingClientRect(),box=svg.viewBox?.baseVal,raw=(svg.getAttribute('viewBox')||'-560 -970 1120 1100').split(/[\s,]+/).map(Number),units=rect.width>0&&rect.height>0?Math.max((box?.width||raw[2])/rect.width,(box?.height||raw[3])/rect.height):2;if(markerScale!==null&&Math.abs(units-markerScale)<.02)return;markerScale=units;const oldIds=[...openedIds],focusId=doc.activeElement?.dataset?.destination;let reopened=false;markers.replaceChildren();
  for(const group of groupMapDestinations(destinations,{unitsPerPixel:units})){const multi=group.destinations.length>1,d=group.destinations[0],label=multi?`此处有 ${group.destinations.length} 个地点：${group.destinations.map(d=>d.name).join('、')}，展开选择`:d.name,marker=add('g',{transform:`translate(${group.x} ${group.z})`,class:'map-node',role:'button',tabindex:0,'aria-label':label},markers);add('circle',{r:20*units,fill:'transparent',class:'map-marker-hit'},marker);
   add(d.id==='photo'&&!multi?'rect':'circle',d.id==='photo'&&!multi?{id:'map-photo',x:-8*units,y:-8*units,width:16*units,height:16*units,rx:3*units,fill:REGION_GUIDE[d.regionId||'common'].color,stroke:'#f4ead8','stroke-width':1.5,class:'map-marker-disc','vector-effect':'non-scaling-stroke'}:{r:(multi?12:d.id.startsWith('landmark:')?9:7)*units,fill:REGION_GUIDE[d.regionId||'common'].color,stroke:'#f4ead8','stroke-width':1.5,class:'map-marker-disc','vector-effect':'non-scaling-stroke'},marker);
   if(multi){marker.setAttribute('data-destinations',group.destinations.map(d=>d.id).join(' '));marker.setAttribute('aria-controls',picker.id);marker.setAttribute('aria-expanded','false');const count=add('text',{x:0,y:0,class:'map-cluster-count'},marker);count.style.fontSize=12*units+'px';count.textContent=group.destinations.length;marker.onclick=()=>openPlace(group,marker);}else{marker.setAttribute('data-destination',d.id);marker.onclick=()=>onTravel(d.id);}
   marker.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();marker.onclick();}};const title=add('title',{},marker);title.textContent=label+(multi?'':' · '+d.brief);
   if(!picker.hidden&&!reopened&&group.destinations.some(d=>d.id===(focusId||oldIds[0]))){openPlace(group,marker,{focus:false});reopened=true;}
  }
 }
 rebuildMarkers();
 const player=add('g',{id:'map-player',role:'img','aria-label':'你在这里','pointer-events':'none'});add('circle',{r:17,fill:'#fae9a3','fill-opacity':.18,stroke:'#fae9a3','stroke-width':2},player);add('path',{id:'map-heading',d:'M0 -14 L7 7 L0 3 L-7 7 Z',fill:'#fff6ca',stroke:'#10151d','stroke-width':2},player);const here=add('text',{x:22,y:6,class:'map-here'},player);here.textContent='你在这里';
 let lastRegion=null;
 return{update(p,region,{expand=false}={}){if(!p)return;lastPlayer=p;rebuildMarkers();if(scope)region=mainParkMapStop(p.position);const {x,y,z}=p.position;
  const onMap=!scope||scope.bands.some(b=>x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ);
  player.setAttribute('visibility',onMap?'visible':'hidden');player.setAttribute('transform',`translate(${x} ${z})`);player.querySelector('#map-heading').setAttribute('transform',`rotate(${-((p.yaw||0)*180/Math.PI)})`);distances();if(expand||region!==lastRegion){for(const[id,details]of groups){details.open=id===region;details.dataset.current=String(id===region);}lastRegion=region;}
  const guide=scope?mainParkStops:REGION_GUIDE;
  status.textContent=onMap?`你在${guide[region]?.name||'园区'} · ${Math.round(y)} 米高度。选择地点传送，抵达后按 E 参加项目。`:'正在经过园区外围轨道，回站后会恢复位置标记。';
 }};
}
const passportVersions=new WeakMap();
export function passportEntries(player,world={}){
 const p=getVisitorProgress(player),visited=new Set(player?.visitedRegions||[]),active=player?.quest?.active?.regionId,main=world.parkScope?.id==='main';
 const stamps=main?[]:Object.entries(REGION_GUIDE).filter(([id])=>id!=='common').map(([id,g])=>({...g,id,state:p.stamps.includes(id)?'complete':active===id?'active':visited.has(id)?'visited':'unvisited'}));
 const seen=new Set(player?.guestGreetings||[]);for(const[id,reward]of[['noface','noface-ticket'],['nyanko','nyanko-guide'],['hagrid','hagrid-care']])if(player?.souvenirs?.includes(reward))seen.add(id);
 const guests=(world.paradeCast?.characters||[]).map(c=>({...c,...(main?{regionId:'common'}:{}),seen:seen.has(c.id)}));
 const thresholds=[3,8,15].filter(n=>!main||n<=guests.length);
 const rewards=[['lake-duet','湖畔合奏','和另一位同学完成双人共鸣钟'],['parade-visit','巡游同行','跟随巡游走过两段路线'],['parade-photo','巡游留影','参加巡游终点合照'],['parade-photo-group','百鬼同框','和同学一起完成终场合照']];
 if(!main)rewards.push(['noface-ticket','无脸男的车票','结界之都 · 接过并使用无脸男的车票'],['nyanko-guide','引路铃','噬影密林 · 完成猫咪老师的引路'],['hagrid-care','幼兽照料纪念','黑月学院 · 给海格的幼兽喂食'],['forest-mossling-friend','灵兽的信任','森林 · 带苔角灵兽安全归巢'],['academy-apprentice','黑月学徒徽章','学院 · 完成元素连携课程'],['academy-quidditch','镜湖飞行赛记录','学院 · 完成一场三对三飞行赛']);
 rewards.push(...thresholds.map(n=>['guest-journal-'+n,n+'位嘉宾见闻章','和'+n+'位不同嘉宾打招呼']));
 for(const r of world.indoorGames?.rooms||[])rewards.push(['indoor-'+r.id,(r.name||REGION_GUIDE[r.id]?.name)+'纪念章','走进'+r.name+'，完成室内挑战']);
 for(const r of world.indoorGamesG?.rooms||[])rewards.push(['indoor-g-'+r.id,r.name+'纪念章',r.roomFunction||'完成本室体验']);
 return{...p,stamps,guests,thresholds,rewards:rewards.map(([id,name,hint])=>({id,name,hint,collected:player?.souvenirs?.includes(id)||false}))};
}
export function renderVisitorPassport(root,player,_onTravel,world={}){
 const main=world.parkScope?.id==='main';
 const signature=JSON.stringify([player?.visitedRegions,player?.quest?.completed,player?.quest?.active?.regionId,player?.souvenirs,player?.guestGreetings,world.build,main]);
 if(passportVersions.get(root)===signature)return;passportVersions.set(root,signature);
 const open=new Set([...root.querySelectorAll('details[open]')].map(n=>n.dataset.journal)),doc=root.ownerDocument,p=passportEntries(player,world),seen=p.guests.filter(c=>c.seen).length;
 root.replaceChildren();
 const element=(tag,text,cls,parent=root)=>{const e=doc.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;parent.append(e);return e;};
 element('p',main?'主院区游园记录':p.title+' · 七域印记 '+p.stampCount+' / 7','passport-title');
 if(!main){
  const grid=element('div',null,'passport-stamps');
  const stateNames={complete:'已盖章',active:'任务进行中',visited:'已到访',unvisited:'尚未到访'},symbols={sky:'风',ocean:'潮',underground:'岩',forest:'森',academy:'咒',ancient:'灯',anime:'界'};
  for(const r of p.stamps){const card=element('article',null,'passport-stamp '+r.state,grid);card.style.setProperty('--stamp-color',r.color);element('span',symbols[r.id],'stamp-symbol',card);const copy=element('div',null,null,card);element('strong',r.name,null,copy);element('small',stateNames[r.state],null,copy);element('p',r.state==='complete'?'区域代表挑战已完成':r.brief,null,card);}
  element('p',p.unlocks.includes('firefly-trail')?'已解锁萤火尾迹。':'集齐3区印记解锁萤火尾迹；7区获得七域夜游大师称号。','hint');
 }
 element('h3','纪念物 · '+p.rewards.filter(r=>r.collected).length+' / '+p.rewards.length);
 const rewards=element('div',null,'passport-rewards');for(const r of p.rewards){const row=element('div',null,'journal-row'+(r.collected?' collected':''),rewards);element('span',r.collected?'✓':'○','journal-check',row);const text=element('div',null,null,row);element('strong',r.name,null,text);element('small',r.collected?'已收入护照':r.hint,null,text);}
 element('h3','嘉宾见闻 · '+seen+' / '+p.guests.length);
 const next=p.thresholds.find(n=>n>seen);if(next)element('p',`再认识 ${next-seen} 位嘉宾，可获得 ${next} 位嘉宾见闻章。`,'hint');else if(p.thresholds.length)element('p',`已取得 ${p.thresholds.at(-1)} 位嘉宾见闻章。`,'hint');
 for(const[id,g]of Object.entries(REGION_GUIDE)){const guests=p.guests.filter(c=>(c.regionId||c.region)===id);if(!guests.length)continue;const details=element('details',null,'passport-guests');details.dataset.journal=id;details.open=open.has(id);element('summary',g.name+' · '+guests.filter(c=>c.seen).length+' / '+guests.length,null,details);for(const c of guests){const row=element('div',null,'journal-row'+(c.seen?' collected':''),details);element('span',c.seen?'✓':'○','journal-check',row);const text=element('div',null,null,row);element('strong',c.name,null,text);element('small',c.seen?'已打过招呼':(c.source?'《'+c.source+'》 · ':'')+'尚未遇见',null,text);}}
 element('p','护照记录到访、挑战与收藏；需要找路线时，请打开上方地图。','hint');
}
