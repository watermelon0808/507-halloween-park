import { PARK_BOUNDS, DISTRICTS } from './expansion-rules.js';
import { RIDE_DEFS } from './ride-state.js';
import { LAKE } from './adventure-rules.js';
import { OCEAN,OCEAN_CITY,isInOceanCityAir } from './ocean-rules.js';
import { TRAVEL_DESTINATIONS } from './travel-rules.js';
import { ZONES, ZONE_POOLS, getWorldZone, ZONE_TRAIN } from './world-zone-rules.js';
import { getVisibleWorldZone } from './world-zone-visibility.js';

const zoneAreas = {...ZONES,...ZONE_POOLS};
const areas = { center:{name:'星湖中心'}, ...DISTRICTS, ...zoneAreas };
const palette = { center:'#efc484', west:'#ef9d75', east:'#bba4e9', north:'#8bd5be',highland:'#e5c0eb',ocean:'#73d5d2',sky:'#b7c9df',underground:'#d28f72',forest:'#8eaba1',academy:'#bf9453',ancient:'#d59581',anime:'#c48aab',trial:'#c4b4e9',expedition:'#b9a698' };
const regions = { center:[-59,-57,59,59], west:[-113,-46,-62,55], east:[62,-46,113,55], north:[-53,-113,53,-61],highland:[-154,-221,154,-115],ocean:[280,-208,780,188] };
const mapViews={all:PARK_BOUNDS,park:{minX:-155,maxX:170,minZ:-222,maxZ:104},ocean:{minX:250,maxX:800,minZ:-222,maxZ:200},city:{minX:443,maxX:612,minZ:-92,maxZ:72}};
for(const [id,zone] of Object.entries(zoneAreas))if(id!=='ocean'){
  const b=zone.bounds;regions[id]=[b.minX,b.minZ,b.maxX,b.maxZ];
  mapViews[id]={minX:b.minX-10,maxX:b.maxX+10,minZ:b.minZ-10,maxZ:b.maxZ+10};
}
const catalog = TRAVEL_DESTINATIONS;

export function createParkGuide({getPlayer,release,onTravel=()=>{}}) {
  const dialog=document.getElementById('guide-dialog'), list=document.getElementById('guide-list');
  const canvas=document.getElementById('guide-map'), status=document.getElementById('guide-selection');
  const route=document.getElementById('waypoint-status'), arrow=document.getElementById('waypoint-arrow');
  const travel=document.getElementById('guide-travel'),mark=document.getElementById('guide-mark'),home=document.getElementById('guide-home'),topHome=document.getElementById('return-home'),error=document.getElementById('guide-travel-error'),clear=document.getElementById('guide-clear');
  const rows=new Map(),sections=[],view=document.getElementById('guide-area');let selected=null,waypoint=null,pending=false,pendingKey=null;
  for(const [id,zone] of Object.entries(zoneAreas))if(id!=='ocean'){
    const option=document.createElement('option');option.value=id;option.textContent=zone.name;view.append(option);
  }
  function visibleItem(item,scope=view.value){return scope==='all'||item.area===scope;}
  function filterList(){for(const item of catalog)rows.get(`${item.kind}:${item.id}`).hidden=!visibleItem(item);for(const section of sections)section.hidden=![...section.querySelectorAll('button')].some(button=>!button.hidden);}
  function bounds(compact){
    if(!compact)return mapViews[view.value]||mapViews.all;
    const p=getPlayer().position,zone=getWorldZone(p)||getVisibleWorldZone(p);
    const area=isInOceanCityAir(p)?mapViews.city:zone&&zone.id!=='ocean'?mapViews[zone.id]:p.x>245?mapViews.ocean:p.x<170?mapViews.park:mapViews.all;
    return p.x<area.minX||p.x>area.maxX||p.z<area.minZ||p.z>area.maxZ?mapViews.all:area;
  }
  function renderSelection(){
    for(const [key,button]of rows){const chosen=key===selected?.key;button.classList.toggle('chosen',chosen);button.setAttribute('aria-pressed',String(chosen));button.disabled=pending;}
    travel.disabled=pending||!selected;mark.disabled=pending||!selected;home.disabled=pending;if(topHome)topHome.disabled=pending;clear.disabled=pending||!waypoint;view.disabled=pending;
    travel.textContent=pending?'正在传送…':'传送到此处';
    status.textContent=pending?`正在传送到${catalog.find(item=>item.key===pendingKey)?.name||'目的地'}，请稍候。`:selected?`已选择：${selected.name}。${selected.description||''} ${selected.kind==='discovery'?'抵达器械正面后，E查看线索，I查看见闻册。':'传送到入口后，按 E 与 NPC 对话进入项目。'}`:'在地图或右侧列表中选一个目的地。';
  }
  view.onchange=()=>{if(selected&&!visibleItem(selected))selected=null;error.hidden=true;renderSelection();draw(canvas.getContext('2d'),getPlayer(),false);};
  function pick(item){if(pending)return;selected=item;if(item)view.value=item.area;error.hidden=true;renderSelection();draw(canvas.getContext('2d'),getPlayer(),false);}
  function clearWaypoint(){waypoint=null;route.hidden=true;renderSelection();draw(canvas.getContext('2d'),getPlayer(),false);}
  function requestTravel(key){
    if(pending||!catalog.some(item=>item.key===key))return false;
    pending=true;pendingKey=key;error.hidden=true;release();renderSelection();
    try{if(onTravel(key)===false&&pending)failTravel('暂时无法传送，请稍后重试。');}catch{failTravel('传送请求未能发出，请检查连接后重试。');}
    return true;
  }
  function finishTravel(){pending=false;pendingKey=null;selected=null;waypoint=null;route.hidden=true;error.hidden=true;renderSelection();if(dialog.open)dialog.close();}
  function failTravel(message){pending=false;pendingKey=null;error.textContent=typeof message==='string'&&message.trim()?message:'传送未完成，请稍后重试。';error.hidden=false;renderSelection();}
  for(const [district,area] of Object.entries(areas)){
    const section=document.createElement('section'),title=document.createElement('h3');title.textContent=area.name;title.style.color=palette[district];section.append(title);
    for(const item of catalog.filter(p=>p.district===district)){
      const button=document.createElement('button'),name=document.createElement('strong'),description=document.createElement('small');
      name.textContent=item.name;description.textContent=item.kind==='home'?'主园区 · 入口':item.kind==='zone'?'异域入口 · 向导任务':item.kind==='pool'?'独立地图 · 探险挑战':item.kind==='train'?'学院列车 · 实景穿行':item.kind==='quidditch'?'3 对 3 · 飞行球赛':item.kind==='transport'?`潜艇 · 单程 ${RIDE_DEFS[item.id]?.duration??42} 秒`:item.kind==='ride'?`乘坐 · ${RIDE_DEFS[item.id].duration} 秒` : item.kind==='game'?'摊位游戏':item.kind==='quest'?'园区挑战':item.district==='ocean'?(item.area==='city'?'海底 · 王城':'海面 · 港口'):'湖畔活动';
      button.type='button';button.title=item.description;button.dataset.destination=item.key;button.setAttribute('aria-pressed','false');button.append(name,description);button.onclick=()=>{if(visibleItem(item))pick(item);};section.append(button);rows.set(item.key,button);
    }
    list.append(section);sections.push(section);
  }
  function projected(ctx, x,z,compact,area=bounds(compact)){
    const w=ctx.canvas.width,h=ctx.canvas.height,pad=compact?8:22;
    return [pad+(x-area.minX)/(area.maxX-area.minX)*(w-pad*2),pad+(z-area.minZ)/(area.maxZ-area.minZ)*(h-pad*2)];
  }
  function draw(ctx, player, compact, peers=[]){
    if(!compact)filterList();
    const w=ctx.canvas.width,h=ctx.canvas.height;ctx.clearRect(0,0,w,h);ctx.fillStyle=compact?'#132e32':'#10272d';ctx.fillRect(0,0,w,h);
    const area=bounds(compact),p=(x,z)=>projected(ctx,x,z,compact,area);
    for(const [id,[x0,z0,x1,z1]] of Object.entries(regions)){
      const [a,b]=p(x0,z0),[c,d]=p(x1,z1);ctx.fillStyle=`${palette[id]}18`;ctx.fillRect(a,b,c-a,d-b);ctx.strokeStyle=`${palette[id]}6b`;ctx.lineWidth=compact?1:1.5;ctx.strokeRect(a,b,c-a,d-b);
      ctx.fillStyle=palette[id];ctx.font=compact?'9px Microsoft YaHei':'600 15px Microsoft YaHei';ctx.textAlign='center';ctx.fillText(compact?({center:'星湖',west:'南瓜',east:'魔法',north:'幽林',highland:'星雾高地',ocean:'海洋世界'}[id]||areas[id].name):areas[id].name,(a+c)/2,b+(compact?10:19));
    }
    const [lx,lz]=p(LAKE.x,LAKE.z),[ex,ez]=p(LAKE.x+LAKE.radiusX,LAKE.z+LAKE.radiusZ);
    ctx.fillStyle='#4a9caf99';ctx.beginPath();ctx.ellipse(lx,lz,ex-lx,ez-lz,0,0,Math.PI*2);ctx.fill();
    const [sx,sz]=p(OCEAN.x,OCEAN.z),[sw,sh]=p(OCEAN.x+OCEAN.radiusX,OCEAN.z+OCEAN.radiusZ);ctx.fillStyle='#226d8c88';ctx.beginPath();ctx.ellipse(sx,sz,sw-sx,sh-sz,0,0,Math.PI*2);ctx.fill();
    const [cx,cz]=p(OCEAN_CITY.x,OCEAN_CITY.z),[cw,ch]=p(OCEAN_CITY.x+OCEAN_CITY.radius,OCEAN_CITY.z+OCEAN_CITY.radius);ctx.fillStyle='#83d2c44c';ctx.strokeStyle='#b5e5d2';ctx.lineWidth=compact?1:2;ctx.beginPath();ctx.ellipse(cx,cz,cw-cx,ch-cz,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle='#c4d4b477';ctx.lineWidth=compact?2:5;ctx.lineCap='round';
    function road(points){ctx.beginPath();points.forEach(([x,z],i)=>{const q=p(x,z);if(i)ctx.lineTo(...q);else ctx.moveTo(...q);});ctx.stroke();}
    road([[-108,25],[-17,25]]);road([[17,25],[108,25]]);road([[0,57],[0,28]]);road([[0,-13],[17,-32],[17,-53],[0,-62],[0,-108]]);
    road([[0,-108],[0,-216]]);road([[-143,-124],[143,-124]]);road([[-143,-174],[143,-174]]);road([[-56,-110],[-56,-216]]);road([[56,-110],[56,-216]]);
    road([[108,25],[185,25],[292,42],[320,42]]);road([[468,-10],[530,-10],[580,-10]]);road([[530,-64],[530,44]]);
    for(const zone of Object.values(zoneAreas))for(const path of zone.paths)road(path.points.map(p=>[p.x,p.z]));
    ctx.strokeStyle='#bf945388';road(ZONE_TRAIN.path.map(p=>[p.x,p.z]));
    const [x,y]=p(player.position.x,player.position.z);
    const scope=compact?(Object.entries(mapViews).find(([,value])=>value===area)?.[0]||'all'):view.value;
    if(waypoint&&visibleItem(waypoint,scope)){ctx.strokeStyle='#ffe3a9aa';ctx.lineWidth=compact?1:2;ctx.setLineDash(compact?[2,3]:[4,5]);road([[player.position.x,player.position.z],[waypoint.position.x,waypoint.position.z]]);ctx.setLineDash([]);}
    const highlighted=compact?waypoint:selected;
    if(highlighted&&visibleItem(highlighted,scope)){const q=p(highlighted.position.x,highlighted.position.z);ctx.strokeStyle='#ffe3a9aa';ctx.lineWidth=compact?1:2;ctx.beginPath();ctx.arc(...q,compact?6:12,0,Math.PI*2);ctx.stroke();}
    for(const item of catalog){
      if(!visibleItem(item,scope))continue;
      const [xx,zz]=p(item.position.x,item.position.z),r=compact?2.6:6;ctx.fillStyle=palette[item.district];
      if(item.kind==='quest'){ctx.beginPath();ctx.moveTo(xx,zz-r*1.3);ctx.lineTo(xx+r,zz+r);ctx.lineTo(xx-r,zz+r);ctx.closePath();ctx.fill();}
      else if(item.kind==='game')ctx.fillRect(xx-r,zz-r,r*2,r*2);
      else{ctx.beginPath();ctx.arc(xx,zz,item.kind==='lake'?r*.75:r,0,Math.PI*2);ctx.fill();}
      if(!compact&&(item===selected||(view.value==='city'&&visibleItem(item)))){ctx.fillStyle='#fff4d9';ctx.font='600 12px Microsoft YaHei';ctx.fillText(item.name,xx,zz-15);}
    }
    for(const peer of peers){const q=p(peer.x,peer.z);ctx.fillStyle='#fcf0d5';ctx.beginPath();ctx.arc(...q,2.4,0,Math.PI*2);ctx.fill();}
    ctx.fillStyle='#ffad66';ctx.beginPath();ctx.arc(x,y,compact?4:6,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffad66';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-Math.sin(player.yaw)*(compact?8:13),y-Math.cos(player.yaw)*(compact?8:13));ctx.stroke();
  }
  canvas.addEventListener('click',event=>{
    const box=canvas.getBoundingClientRect(),x=(event.clientX-box.left)*canvas.width/box.width,z=(event.clientY-box.top)*canvas.height/box.height;
    let nearest=null,distance=19;
    if(pending)return;
    for(const item of catalog){if(!visibleItem(item))continue;const p=projected(canvas.getContext('2d'),item.position.x,item.position.z,false),d=Math.hypot(x-p[0],z-p[1]);if(d<distance){nearest=item;distance=d;}}
    if(nearest)pick(nearest);
  });
  function open(){if(dialog.open){dialog.close();return;}release();dialog.showModal();draw(canvas.getContext('2d'),getPlayer(),false);}
  document.getElementById('guide-close').onclick=()=>dialog.close();
  clear.onclick=clearWaypoint;
  document.getElementById('waypoint-clear').onclick=clearWaypoint;
  travel.onclick=()=>{if(selected)requestTravel(selected.key);};home.onclick=()=>requestTravel('home:home');
  mark.onclick=()=>{if(!pending&&selected){waypoint=selected;renderSelection();dialog.close();}};
  dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.code==='KeyM'&&!event.repeat&&!/INPUT|SELECT|TEXTAREA/.test(event.target.tagName)){event.preventDefault();dialog.close();}});
  renderSelection();
  function update(ctx, player, peers, yaw){
    draw(ctx,player,true,peers);if(dialog.open)draw(canvas.getContext('2d'),player,false,peers);
    route.hidden=!waypoint||player.seated;
    if(waypoint&&!player.seated){const dx=waypoint.position.x-player.position.x,dz=waypoint.position.z-player.position.z,d=Math.hypot(dx,dz);document.getElementById('waypoint-text').textContent=`${waypoint.name} · ${Math.round(d)} 米`;arrow.style.transform=`rotate(${Math.atan2(dx,-dz)+yaw}rad)`;}
  }
  return {open,update,finishTravel,failTravel,travelHome:()=>requestTravel('home:home'),get travelPending(){return pending;},get active(){return dialog.open;},get selected(){return waypoint;},get choice(){return selected;},close(){if(dialog.open)dialog.close();}};
}
