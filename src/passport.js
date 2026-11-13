import { RIDE_DEFS } from './ride-state.js';
import { ARCADE_STALLS } from './expansion-rules.js';
import { QUESTS } from './quest-rules.js';
import { WORLD_ZONE_MISSIONS } from './world-zone-rules.js';

const KEY='twilight-park-passport-v1';
export const PASSPORT_ENTRIES=Object.freeze([
  ...Object.entries(RIDE_DEFS).filter(([,d])=>!d.transport).map(([id,d])=>({id,kind:'ride',name:d.name})),
  ...ARCADE_STALLS.map(d=>({id:d.id,kind:'arcade',name:d.name})),
  ...QUESTS.map(d=>({id:d.id,kind:'quest',name:d.name})),
  {id:'relic',kind:'quest',name:'遗迹合作探险'},
  ...Object.values(WORLD_ZONE_MISSIONS).map(mission=>({id:mission.id,kind:'zone',name:mission.name})),
  {id:'quidditch',kind:'match',name:'学院魁地奇完整比赛'},
]);
const entries=PASSPORT_ENTRIES;
export function createPassport({release}){
  const dialog=document.createElement('dialog');dialog.className='panel passport-dialog';dialog.id='passport-dialog';
  const title=document.createElement('h2');title.textContent='我的游园手册';
  const summary=document.createElement('p');summary.id='passport-summary';
  const hint=document.createElement('p');hint.className='small';hint.textContent='完整乘坐、完成挑战或区域任务、参加完一场魁地奇后盖章。进度保存在这台浏览器。';
  const body=document.createElement('div');body.className='passport-pages';
  const close=document.createElement('button');close.textContent='继续游园';close.onclick=()=>dialog.close();
  const heading=document.createElement('div');heading.className='passport-heading';heading.append(title,close);
  dialog.append(heading,summary,hint,body);document.body.append(dialog);
  let saved={};try{const data=JSON.parse(localStorage.getItem(KEY)||'{}');if(data&&typeof data==='object'&&!Array.isArray(data))saved=data;}catch{}
  const rows=new Map();
  for(const [kind,label] of [['ride','乘坐设施'],['arcade','摊位游戏'],['quest','园区挑战'],['zone','七域与地图池任务'],['match','学院比赛']]){
    const section=document.createElement('section'),heading=document.createElement('h3');heading.textContent=label;section.append(heading);
    for(const item of entries.filter(e=>e.kind===kind)){
      const row=document.createElement('div');row.className='passport-entry';
      const stamp=document.createElement('span'),name=document.createElement('span'),score=document.createElement('small');
      name.textContent=item.name;row.append(stamp,name,score);section.append(row);rows.set(`${kind}:${item.id}`,{row,stamp,score});
    }body.append(section);
  }
  function update(){
    let count=0;
    for(const [id,{row,stamp,score}] of rows){const record=saved[id],done=!!record&&Number.isFinite(record.at);if(done)count++;row.classList.toggle('stamped',done);stamp.textContent=done?'✦':'○';score.textContent=done?(Number.isFinite(record.score)?`${record.score} 分`:'已体验'):'未盖章';}
    summary.textContent=`已完成 ${count} / ${entries.length} 个项目`;
    const button=document.getElementById('passport-open');button.textContent=`手册 ${count}/${entries.length}`;
  }
  function stamp(kind,id,score){
    const key=`${kind}:${id}`;if(!rows.has(key))return;
    const previous=saved[key],first=!previous;
    saved[key]={at:Date.now(),...(Number.isFinite(score)?{score:Math.max(0,Math.round(Math.max(score,previous?.score||0)))}:{})};
    try{localStorage.setItem(KEY,JSON.stringify(saved));}catch{}
    update();return first;
  }
  document.getElementById('passport-open').onclick=()=>{release();dialog.showModal();dialog.scrollTop=0;update();};
  update();return{stamp,get active(){return dialog.open;},close(){if(dialog.open)dialog.close();}};
}
