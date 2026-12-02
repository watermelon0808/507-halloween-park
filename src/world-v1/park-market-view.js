import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PARK_PICKUP_RADIUS} from './park-economy.js';

export async function loadParkMarketView(scene,{court,pickups},stage){
 const loader=new GLTFLoader();
 const [courtModel,pickupModel]=await Promise.all([loader.loadAsync(court.url),loader.loadAsync(pickups)]);
 const coin=pickupModel.scene.getObjectByName('COLLECTIBLE_COIN');
 if(!coin)throw new Error('游园收益模型缺少金币部件');
 courtModel.scene.name='main-park-boss-court';
 courtModel.scene.position.set(court.position.x,court.position.y,court.position.z);
 courtModel.scene.traverse(object=>{if(object.isMesh){object.castShadow=true;object.receiveShadow=true;}});
 scene.add(courtModel.scene);
 const statuePoint=new THREE.Vector3().copy(court.statueSocket);
 let statueState=court.statueUrl?'waiting':'unavailable',retryAt=0,failures=0;
 async function loadStatue(){
  statueState='loading';
  let model;
  try{
   model=(await loader.loadAsync(court.statueUrl)).scene;
   // The approved 6 m hero, not the retired 13 m memorial statue. Keeping the
   // distinct name makes the scene audit unambiguous.
   model.name='main-park-boss-hero';
   // Do not rescale the hero from a measured box. A skinned mesh reports its
   // real height only after the skeleton has been evaluated; measuring it here
   // gives a stale bind-pose box and turned the 6 m hero into a 42 m giant in
   // this batch's first attempt. The approved derivative is authored at exactly
   // 6.000 m with the soles bound at local 0 (see hero-court-6m-qa.json), so
   // placing it at the socket puts the feet on the deck. `statueHeight` in the
   // layout records the staged height for people and for the audit, not as a
   // runtime scale factor.
   model.position.copy(statuePoint);
   model.rotation.y=court.statueYaw??0;
   model.traverse(n=>{
    if(!n.isMesh)return;
    n.receiveShadow=true;
    n.castShadow=true;
    for(const m of [n.material].flat()){
     m.normalScale?.multiplyScalar(.68);
     if(Number.isFinite(m.metalness))m.metalness*=.70;
    }
   });
   await stage?.compileAsync?.(model,stage.camera,scene);
   scene.add(model);
   statueState='ready';
  }catch(error){
   model?.removeFromParent();
   if(model)model.traverse(n=>{
    if(!n.isMesh)return;
    n.geometry.dispose();
    for(const m of [n.material].flat()){
     for(const value of Object.values(m))if(value?.isTexture)value.dispose();
     m.dispose();
    }
   });
   statueState=++failures>=2?'unavailable':'waiting';
   retryAt=performance.now()+3000;
   console.warn('中央擂台人物加载失败',error);
  }
 }

 const objects=new Map();
 return{
  update(items,time,position){
   if(statueState==='waiting'&&position&&performance.now()>=retryAt&&statuePoint.distanceToSquared(position)<170**2)void loadStatue();
   const active=new Set();
   for(const item of items){
    if(item.kind!=='coin')continue;
    active.add(item.id);
    let object=objects.get(item.id);
    if(!object){object=coin.clone(true);object.name=item.id;objects.set(item.id,object);scene.add(object);}
    const phase=time*1.6+item.position.x*.31;
    object.position.set(item.position.x,item.position.y+Math.sin(phase)*.055+.1,item.position.z);
    object.rotation.y=time*1.65;
   }
   for(const [id,object]of objects)if(!active.has(id)){object.removeFromParent();objects.delete(id);}
  },
  interactions(items){
   return items.filter(item=>objects.has(item.id)).map(item=>({
    id:`park-pickup:${item.id}`,position:item.position,interactionRadius:PARK_PICKUP_RADIUS[item.kind],
    prompt:'捡拾金币 · +1 游园币',
   }));
  },
 };
}

const actionText={hit:'要牌',stand:'停牌',fold:'弃牌',check:'过牌',call:'跟注',raise:'加注',pass:'不出',play:'出牌',discard:'打出',win:'胡牌'};
const blackjackResults={win:'你胜过了 Boss',draw:'你与 Boss 平局',loss:'你输给了 Boss'};
function receiptText(receipt){
 if(receipt.outcome==='win')return `挑战获胜，已到账 +${receipt.amount} 游园币（退回报名费 ${receipt.fee}，奖励 ${receipt.amount-receipt.fee}）。`;
 if(receipt.outcome==='draw')return `平局，已退回报名费 +${receipt.amount} 游园币。`;
 if(receipt.outcome==='forfeit')return `中途离桌，报名费 ${receipt.fee} 游园币已扣除。`;
 return `本局落败，报名费 ${receipt.fee} 游园币已扣除。`;
}
const pokerStreets=['发牌','翻牌','转牌','河牌'];

export function createBossTableView({dialog,send}){
 const document=dialog.ownerDocument;
 const games=dialog.querySelector('#boss-games'),notice=dialog.querySelector('#boss-notice');
 const tableBody=dialog.querySelector('#boss-table-body'),actions=dialog.querySelector('#boss-actions');
 const balanceText=dialog.querySelector('#boss-wallet');
 const selection=new Set();
 let previous='',selectionKey='',message='',clock=null,handButtons=[],submitCard=null;
 const make=(tag,text)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;return element;};
 const write=(node,text)=>{if(node&&node.textContent!==text)node.textContent=text;};
 const issue=command=>{message='';send(command);};
 function button(label,action,attributes={}){
  const result=make('button',label);result.type='button';Object.assign(result.dataset,attributes);
  result.onclick=action;return result;
 }
 function cardFace(card,interactive,index,single){
  const hidden=card==='背面';
  const face=interactive?button(card,()=>{
   if(selection.has(index))selection.delete(index);
   else{
    if(single)selection.clear();
    selection.add(index);
   }
   updateSelection();
  },{bossCard:String(index),label:card}):make('span',hidden?'◆':card);
  face.className='boss-card';
  if(hidden){face.dataset.back='true';face.setAttribute('aria-label','背面');}
  else if(/[♥♦]/.test(card))face.dataset.color='red';
  if(interactive)handButtons.push(face);
  return face;
 }
 function cards(items,{interactive=false,single=false}={}){
  const row=make('div');row.className='boss-cards';
  items.forEach((item,index)=>row.append(cardFace(item,interactive&&item!=='背面',index,single)));
  return row;
 }
 function showCards(label,items){
  const section=make('section');section.className='boss-shown';
  section.append(make('strong',label),cards(items));tableBody.append(section);
 }
 function updateSelection(){
  for(const card of handButtons){
   const selected=selection.has(Number(card.dataset.bossCard));
   card.setAttribute('aria-pressed',String(selected));
   write(card,selected?`✓ ${card.dataset.label}`:card.dataset.label);
  }
  if(submitCard){
   submitCard.disabled=!selection.size;
   const label=actionText[submitCard.dataset.bossAction];
   write(submitCard,selection.size?`${label}（${selection.size}）`:label);
  }
 }
 function error(text){
  if(!dialog.open||!text)return;
  message=text;notice.dataset.tone='error';write(notice,message);
 }
 function reset(){
  previous=selectionKey=message='';selection.clear();clock=null;handButtons=[];submitCard=null;
 }
 dialog.addEventListener('close',reset);

 function update(boss,balance,players,selfId){
  if(!boss||!dialog.open){if(previous)reset();return;}
  const {table}=boss;
  const remaining=table?Math.ceil(table.remaining):0;
  write(balanceText,`余额 ${balance??0} 游园币 · 开桌每人 ${boss.entryFee} 币`);
  const {remaining:_,...stableTable}=table??{};
  const key=JSON.stringify([boss.games,table?stableTable:null,boss.lastReceipt,balance,players.map(({id,name})=>[id,name]),selfId]);
  if(key===previous){if(clock)write(clock,`${remaining} 秒`);return;}
  const ownCards=table?.seats.find(seat=>seat.id===selfId)?.cards;
  const incomingSelectionKey=JSON.stringify([table?.id,table?.status,table?.turnId,ownCards]);
  if(incomingSelectionKey!==selectionKey){selectionKey=incomingSelectionKey;selection.clear();message='';}
  previous=key;
  const focused={...document.activeElement?.dataset};
  const discardsExpanded=tableBody.querySelector('.boss-discards')?.open??false;
  games.hidden=!!table;
  games.replaceChildren();
  tableBody.replaceChildren();actions.replaceChildren();
  clock=null;handButtons=[];submitCard=null;
  notice.dataset.tone=message?'error':'';
  if(!table){
   const rules=make('p',`每人实付 ${boss.entryFee} 币开局。获胜到账 ${boss.entryFee*2} 币，包含报名费和等额奖励。平局退报名费，落败或中途离桌扣报名费。`);
   rules.style.gridColumn='1 / -1';games.append(rules);
   if(boss.lastReceipt){
    const game=boss.games.find(item=>item.id===boss.lastReceipt.gameId);
    const last=make('p',`上次${game?.name??'挑战'} · ${receiptText(boss.lastReceipt)}`);
    last.style.gridColumn='1 / -1';games.append(last);
   }
   write(notice,message||((balance??0)>=boss.entryFee?'满员扣费开桌。每桌有一半机会抽到技能局，Boss 至多发动一次。':`需要 ${boss.entryFee} 游园币才能报名。`));
   for(const game of boss.games){
    const entry=make('article');entry.className='boss-game';
    const blocked=game.status==='playing'?'对局中':game.status==='finished'?'结算中':null;
    const join=button(!game.available?'准备中':blocked??'报名',()=>issue({action:'join',gameId:game.id}),{bossGame:game.id});
    join.disabled=!game.available||!!blocked||(balance??0)<boss.entryFee;
    entry.append(make('strong',game.name),make('small',`${game.players} 位游客和 Boss${game.seated&&game.status==='waiting'?` · 已到 ${game.seated}/${game.players}`:''}`),make('p',game.description),join);
    games.append(entry);
   }
  }else{
   renderTable(boss,table,players,selfId,remaining,discardsExpanded);
  }
  const focusType=['bossAction','bossGame','bossCell','bossCard'].find(name=>Object.hasOwn(focused,name));
  if(focusType)[...dialog.querySelectorAll('button')].find(b=>!b.disabled&&b.dataset[focusType]===focused[focusType])?.focus();
 }

 function renderTable(boss,table,players,selfId,remaining,discardsExpanded){
  const game=boss.games.find(item=>item.id===table.id);
  const label=id=>table.seats.find(seat=>seat.id===id)?.boss?'Boss':players.find(player=>player.id===id)?.name??'游客';
  const waiting=table.status==='waiting',finished=table.status==='finished';
  const count=table.seats.filter(seat=>!seat.boss).length;
  const yourTurn=table.turnId===selfId;
  const turn=yourTurn?'轮到你':table.turnId?`轮到 ${label(table.turnId)}`:'结算中';
  const status=waiting?`已到 ${count}/${game.players} 人`:finished?'对局结束':turn;
  const heading=make('h3',`${game.name} · ${status}`);
  if(!finished){clock=make('small',`${remaining} 秒`);heading.append(' · ',clock);}
  tableBody.append(heading);
  if(table.powerCue)tableBody.append(make('p',table.powerCue));
  const tip=table.claiming?(yourTurn?'你可以胡上一张弃牌。':`${label(table.turnId)} 正在确认胡牌。`):table.notice;
  const payout=table.result?.payouts?.find(row=>row.id===selfId);
  write(notice,message||(payout?receiptText(payout):tip)||'');

  if(table.board?.length){
   const size=table.board.length,grid=make('div');grid.className='boss-board';grid.style.setProperty('--board-size',String(size));
   grid.setAttribute('aria-label','五子棋棋盘');
   const cells=[];
   table.board.forEach((line,row)=>line.forEach((value,col)=>{
    const cell=button('',()=>issue({action:'place',row,col}),{bossCell:String(row*size+col)});
    const stone=value===1?'，黑子':value===2?'，白子':'';
    const marked=table.powerMark?.row===row&&table.powerMark.col===col;
    if(marked&&!value)cell.dataset.powerMark='true';
    cell.setAttribute('aria-label',`第 ${row+1} 行，第 ${col+1} 列${stone}${marked&&!value?'，Boss 预告落点，可抢占':''}`);
    if(value)cell.dataset.stone=String(value);
    if(table.lastMove?.row===row&&table.lastMove.col===col)cell.dataset.latest='true';
    cell.disabled=!!value||!table.availableActions.includes('place');cell.tabIndex=-1;
    cells.push(cell);grid.append(cell);
   }));
   const first=cells[(Math.floor(size/2))*(size+1)];
   const starter=first.disabled?cells.find(cell=>!cell.disabled):first;
   if(starter)starter.tabIndex=0;
   grid.addEventListener('keydown',event=>{
    const step={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[event.key];
    if(!step||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey||!Object.hasOwn(event.target.dataset,'bossCell'))return;
    const index=Number(event.target.dataset.bossCell);
    let row=Math.floor(index/size)+step[0],col=index%size+step[1];
    event.preventDefault();
    while(row>=0&&col>=0&&row<size&&col<size){
     const target=cells[row*size+col];
     if(!target.disabled){
      for(const cell of cells)if(cell.tabIndex===0)cell.tabIndex=-1;
      target.tabIndex=0;target.focus();return;
     }
     row+=step[0];col+=step[1];
    }
   });
   tableBody.append(grid);
  }
  if(table.community?.length)showCards(pokerStreets[table.street]??'公共牌',table.community);
  if(table.bottom?.length)showCards('地主底牌',table.bottom);
  if(table.lastPlay)showCards(`${label(table.lastPlay.id)} · ${table.lastPlay.type}`,table.lastPlay.cards);
  if(table.lastTile)showCards(`${label(table.lastTile.id)} 的上一张弃牌`,[table.lastTile.card]);
  if(table.tilesLeft!==undefined)tableBody.append(make('small',`牌墙剩 ${table.tilesLeft} 张`));
  if(table.total!==undefined)tableBody.append(make('p',`你的点数 ${table.total}`));
  const seats=make('ul');seats.className='boss-seats';
  for(const seat of table.seats){
   const item=make('li');
   const status=seat.id===selfId?'（你）':seat.left?'（已离席）':seat.folded?'（已弃牌）':seat.done&&!finished?'（已停牌）':'';
   item.append(make('strong',label(seat.id)+status));
   if(seat.cards?.length){
    const discard=table.availableActions.includes('discard');
    item.append(cards(seat.cards,{interactive:seat.id===selfId&&(discard||table.availableActions.includes('play')),single:discard}));
   }else if(seat.count)item.append(make('small',`${seat.count} 张牌`));
   seats.append(item);
  }
  tableBody.append(seats);
  if(table.discards?.some(row=>row.cards.length)){
   const pile=make('details');pile.className='boss-discards';pile.open=discardsExpanded;pile.append(make('summary','查看弃牌'));
   for(const row of table.discards)if(row.cards.length){
    const section=make('div');section.append(make('strong',label(row.id)),cards(row.cards));pile.append(section);
   }
   tableBody.append(pile);
  }
  if(table.result){
   const outcome=table.result.outcomes?.find(row=>row.id===selfId);
   const result=make('p',outcome?`${blackjackResults[outcome.outcome]} · ${table.result.message}`:table.result.message);
   result.className='boss-result';tableBody.append(result);
  }
  for(const action of table.availableActions){
   if(action==='place')continue;
   const display=action==='pass'&&table.id==='mahjong'?'过胡':actionText[action];
   const submit=button(display,()=>{
    const indexes=[...selection];
    if(action==='play')issue({action,cards:indexes});
    else if(action==='discard')issue({action,index:indexes[0]});
    else issue({action});
   },{bossAction:action});
   if(action==='play'||action==='discard')submitCard=submit;
   actions.append(submit);
  }
  actions.append(button(waiting?'取消报名':finished?'返回挑战列表':'离开本局',()=>issue({action:'leave'}),{bossAction:'leave'}));
  updateSelection();
 }
 return{update,error};
}
