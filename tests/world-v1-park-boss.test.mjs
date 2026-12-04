import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PARK_BOSS_HOST_ID, advanceParkBoss, createParkBoss, parkBossAction, publicParkBoss, removeParkBossPlayer,
} from '../src/world-v1/park-boss.js';
import {bestBossPokerRank, blackjackTotal, comparePokerRanks, createBossDeck} from '../src/world-v1/park-boss-poker.js';
import {beatsBossLandlord, classifyBossLandlord, isBossMahjongWin, makeLandlordDeck, makeMahjongDeck} from '../src/world-v1/park-boss-classics.js';

const rankCard=(rank,suit=0)=>suit*13+rank-2;

function fixture(initial=100,random=()=>.42) {
  const table=createParkBoss({random});
  const accounts=new Map([['red',initial],['blue',initial],['green',initial]]);
  let time=1,charged=0;
  const charge=(ids,amount)=>{
    assert.equal(amount,100);
    if(ids.some(id=>accounts.get(id)<amount))return false;
    for(const id of ids)accounts.set(id,accounts.get(id)-amount);
    charged++;
    return true;
  };
  return {
    table, accounts, chargeCount:()=>charged,
    view:(id='red')=>publicParkBoss(table,id,time),
    act:(id,action,details={})=>parkBossAction(table,id,{action,...details},{time,charge}),
    join:(id,gameId)=>parkBossAction(table,id,{action:'join',gameId},{time,charge}),
    next:(seconds=.8)=>{time+=seconds;advanceParkBoss(table,{time});},
    disconnect:(id)=>removeParkBossPlayer(table,id,time),
  };
}

test('Boss auto-starts with the required seats; validates all points together and charges exactly once',()=>{
  const f=fixture();f.accounts.set('blue',99);
  assert.equal(f.join('red','blackjack').ok,true);
  assert.equal(f.chargeCount(),0);
  assert.equal(f.view().table.status,'waiting');
  assert.equal(f.join('red','gomoku').ok,false);
  assert.equal(f.join('blue','blackjack').ok,false);
  assert.deepEqual([...f.accounts.values()],[100,99,100]);
  assert.equal(f.view().table.seats.length,1);
  f.accounts.set('blue',100);
  assert.equal(f.join('blue','blackjack').ok,true);
  assert.equal(f.view().table.status,'playing');
  assert.equal(f.view().table.seats.length,3);
  assert.equal(f.view('green').table,null);
  assert.equal(f.join('green','blackjack').ok,false);
  assert.equal(f.chargeCount(),1);
  assert.deepEqual([...f.accounts.values()],[0,0,100]);
});

test('announced Gomoku bonus can be cancelled from the visitors normal turn',()=>{
 const f=fixture();f.join('red','gomoku');
 for(const [row,col] of [[0,0],[0,14],[14,0]]){
  f.act('red','place',{row,col});f.next();
 }
 const before=f.view().table;
 assert.equal(before.turnId,'red');
 assert.ok(before.powerMark&&before.powerCue.includes('标记'));
 assert.equal(f.act('red','place',before.powerMark).ok,true);
 f.next();
 const after=f.view().table;
 assert.equal(after.powerUsed,true);
 assert.equal(after.powerMark,undefined);
 assert.equal(after.board.flat().filter(x=>x===2).length-before.board.flat().filter(x=>x===2).length,1);
 assert.match(after.notice,/封住/);
});

test('ordinary tables never grant a bonus, and a Boss poker redraw must keep a weaker card',()=>{
 const ordinary=fixture(100,()=>.7);
 ordinary.join('red','gomoku');
 for(const [row,col] of [[0,0],[0,14],[14,0],[14,14]]){
  ordinary.act('red','place',{row,col});ordinary.next();
 }
 assert.equal(ordinary.view().table.powerMark,undefined);
 assert.match(ordinary.view().table.powerCue,/普通局/);
 assert.equal(ordinary.view().table.board.flat().filter(x=>x===2).length,4);
 const f=fixture();f.join('red','holdem');f.join('blue','holdem');
 const table=f.table.tables.get('holdem'),boss=table.seats.at(-1);
 let guard=0;
 while(table.street<2&&++guard<20){
  if(table.turnId===boss.id)f.next();
  else f.act(table.turnId,table.raised?'call':'check');
 }
 assert.match(f.view().table.powerCue,/盲换预告/);
 boss.cards[0]=rankCard(9);table.deck[table.deck.length-1]=rankCard(2);
 while(table.turnId!==boss.id)f.act(table.turnId,table.raised?'call':'check');
 f.next();
 assert.equal(table.powerUsed,true);assert.equal(boss.cards[0],rankCard(2));
 assert.deepEqual(f.view().table.seats.at(-1).cards,['背面','背面']);
});

test('Gomoku rejects invalid positions and wrong turns, applies the Boss power, and cleans disconnected tables',()=>{
  const f=fixture();
  assert.equal(f.join('red','gomoku').ok,true);
  assert.equal(f.act('blue','place',{row:3,col:3}).ok,false);
  assert.equal(f.act('red','place',{row:16,col:3}).ok,false);
  for(const [row,col] of [[0,0],[0,14],[14,0],[14,14]]){
    const table=f.view().table;
    assert.equal(table.board[row][col],0);
    assert.equal(f.act('red','place',{row,col}).ok,true);
    assert.equal(f.act('red','place',{row,col:1}).ok,false);
    f.next();
  }
  const view=f.view();
  assert.equal(view.table.powerUsed,true);
  assert.equal(view.table.board.flat().filter(cell=>cell===2).length,5);
  view.table.board[0][0]=99;
  assert.equal(f.view().table.board[0][0],1);
  f.disconnect('red');
  assert.equal(f.view().table,null);
  assert.equal(f.join('green','gomoku').ok,true);
});

test('blackjack supports flexible aces, hides hands before settlement and completes with a dealer special',()=>{
  assert.equal(blackjackTotal([rankCard(14),rankCard(14,1),rankCard(9)]),21);
  assert.equal(blackjackTotal([rankCard(14),rankCard(14,1),rankCard(9),rankCard(9,1)]),20);
  const f=fixture();f.join('red','blackjack');f.join('blue','blackjack');
  const table=f.table.tables.get('blackjack');
  table.seats.at(-1).cards=[rankCard(5),rankCard(6,2)];
  let view=f.view();
  assert.equal(view.table.seats.find(seat=>seat.id==='red').cards.includes('背面'),false);
  assert.deepEqual(view.table.seats.find(seat=>seat.id==='blue').cards,['背面','背面']);
  assert.equal(view.table.seats.find(seat=>seat.id===PARK_BOSS_HOST_ID).cards[1],'背面');
  assert.equal(f.act('red','raise').ok,false);
  for(let index=0;index<12;index++){
    view=f.view();
    if(view.table.status==='finished')break;
    if(view.table.turnId===PARK_BOSS_HOST_ID)f.next();
    else assert.equal(f.act(view.table.turnId,'stand').ok,true);
  }
  view=f.view();
  assert.equal(view.table.status,'finished');
  assert.equal(view.table.powerUsed,true);
  assert.equal(view.table.result.outcomes.length,2);
  assert.ok(Number.isFinite(view.table.result.dealerTotal));
  assert.equal(view.table.seats.some(seat=>seat.cards.includes('背面')),false);
  f.next(20);
  assert.equal(f.view().table,null);
});

test('poker ranking handles aces low, hand categories, kickers and best five of seven',()=>{
  const rank=bestBossPokerRank;
  const simple=[rankCard(14),rankCard(2),rankCard(3,1),rankCard(4),rankCard(5,1)];
  assert.deepEqual(rank(simple),[4,5]);
  const first=[rankCard(14),rankCard(14,1),rankCard(7),rankCard(7,1),rankCard(8)];
  const second=[...first.slice(0,4),rankCard(9)];
  assert.ok(comparePokerRanks(rank(second),rank(first))>0);
  const withFlush=[rankCard(10),rankCard(11),rankCard(12),rankCard(13),rankCard(14),rankCard(2,1),rankCard(3,2)];
  assert.deepEqual(rank(withFlush),[8,14]);
  assert.equal(new Set(createBossDeck(()=>.6)).size,52);
});

for(const game of ['holdem','stud'])test(`${game} prevents hidden-card leakage, validates rounds, and resolves a real showdown`,()=>{
  const f=fixture();f.join('red',game);f.join('blue',game);
  assert.equal(f.view().table.seats[1].cards[0],'背面');
  assert.equal(f.view().table.seats[1].cards[1]==='背面',game==='holdem');
  assert.equal(f.act('blue','raise').ok,false);
  assert.equal(f.act('red','raise').ok,true);
  assert.equal(f.act('blue','check').ok,false);
  assert.equal(f.act('blue','call').ok,true);
  for(let steps=0;steps<50;steps++){
    const table=f.view().table;
    if(table.status==='finished')break;
    if(table.turnId===PARK_BOSS_HOST_ID)f.next();
    else assert.equal(f.act(table.turnId,f.view(table.turnId).table.availableActions.includes('call')?'call':'check').ok,true);
  }
  const view=f.view();
  assert.equal(view.table.status,'finished');
  assert.equal(view.table.powerUsed,true);
  assert.ok(view.table.result.hand);
  assert.equal(view.table.community.length,game==='holdem'?5:0);
  assert.ok(view.table.seats.every(seat=>seat.cards.length===(game==='holdem'?2:5)));
  assert.equal(view.table.seats.some(seat=>seat.cards.includes('背面')),false);
  assert.equal(f.chargeCount(),1);
});

test('Landlord compares same-width sequences, wings, bombs and rocket by their actual ranks',()=>{
  const classify=classifyBossLandlord;
  const cards=(rank,count)=>Array.from({length:count},(_,suit)=>rankCard(rank,suit));
  const straight=classify([3,4,5,6,7].map(rank=>rankCard(rank)));
  assert.equal(straight.type,'straight');
  assert.equal(classify([10,11,12,13,14,2].map(rank=>rankCard(rank))),null);
  assert.equal(beatsBossLandlord(classify([4,5,6,7,8].map(rank=>rankCard(rank))),straight),true);
  assert.equal(beatsBossLandlord(classify([4,5,6,7,8,9].map(rank=>rankCard(rank))),straight),false);
  const plane=classify([...cards(5,3),...cards(6,3),...cards(7,2),...cards(8,2)]);
  assert.equal(plane.type,'planePair');
  const bomb=classify(cards(3,4)),rocket=classify([52,53]);
  assert.equal(beatsBossLandlord(bomb,plane),true);
  assert.equal(beatsBossLandlord(rocket,bomb),true);
  assert.equal(beatsBossLandlord(bomb,rocket),false);
  assert.equal(new Set(makeLandlordDeck(()=>.37)).size,54);
});

test('Landlord fills two visitor seats and completes a valid deck with or without disconnected ally',()=>{
  const f=fixture();f.join('red','landlord');f.join('blue','landlord');
  let view=f.view().table;
  assert.equal(view.turnId,PARK_BOSS_HOST_ID);
  assert.equal(view.bottom.length,3);
  assert.equal(view.seats[0].count,17);
  assert.equal(view.seats[1].cards.every(card=>card==='背面'),true);
  assert.equal(view.seats[2].count,20);
  assert.equal(f.act('blue','play',{cards:[0]}).ok,false);
  f.next();
  view=f.view().table;
  assert.ok(view.lastPlay?.cards.length>0);
  assert.equal(f.act('red','play',{cards:[0,0]}).ok,false);
  assert.equal(f.act('red','pass').ok,true);
  f.disconnect('blue');
  assert.equal(f.view('blue').table,null);
  for(let step=0;step<140&&f.view().table.status==='playing';step++)f.next(30);
  view=f.view().table;
  assert.equal(view.status,'finished');
  assert.ok(view.result.winners.length);
  assert.equal(f.chargeCount(),1);
});

test('closed-hand Mahjong supports seven pairs and suited groups and never sequences honor tiles',()=>{
  const regular=[0,1,2,9,10,11,18,19,20,27,27,27,32,32];
  const sevenPairs=[0,0,10,10,5,5,22,22,25,25,28,28,29,29];
  assert.equal(isBossMahjongWin(regular),true);
  assert.equal(isBossMahjongWin(sevenPairs),true);
  assert.equal(isBossMahjongWin([...regular.slice(0,9),27,28,29,32,32]),false);
  assert.equal(isBossMahjongWin([...regular.slice(0,9),7,8,9,32,32]),false);
  assert.equal(new Set(makeMahjongDeck(()=>.37)).size,34);
});

test('the special Mahjong draw cannot take an immediate win from the second tile',()=>{
 const f=fixture();f.join('red','mahjong');f.join('blue','mahjong');f.join('green','mahjong');
 const table=f.table.tables.get('mahjong'),boss=table.seats.at(-1);
 boss.cards=[0,1,2,9,10,11,18,19,20,27,27,27,32];
 table.turnId='green';table.deck=Array(60).fill(15);table.deck.push(32,24);
 for(const seat of table.seats.slice(0,3))seat.cards=[0,1,4,5,8,10,12,15,17,19,21,23,25];
 table.seats[2].cards.push(31);
 assert.match(f.view().table.powerCue,/探牌预告/);
 assert.ok(isBossMahjongWin([...boss.cards,32]));
 assert.equal(f.act('green','discard',{index:13}).ok,true);
 assert.equal(table.turnId,boss.id);assert.ok(table.powerUsed);
 assert.equal(isBossMahjongWin(boss.cards),false);assert.ok(boss.cards.includes(24));assert.equal(table.deck[0],32);
});

test('Mahjong reserves three seats, hides other hands, validates discard and awards the right claim',()=>{
  const f=fixture();f.join('red','mahjong');f.join('blue','mahjong');
  assert.equal(f.view().table.status,'waiting');
  assert.equal(f.chargeCount(),0);
  f.join('green','mahjong');
  let view=f.view().table;
  assert.equal(view.turnId,'red');
  assert.equal(view.tilesLeft,83);
  assert.equal(view.seats[0].cards.length,14);
  assert.equal(view.seats[1].cards.every(card=>card==='背面'),true);
  assert.equal(f.act('red','discard',{index:20}).ok,false);
  assert.equal(f.act('blue','discard',{index:0}).ok,false);
  const active=f.table.tables.get('mahjong');
  const added=active.seats[0].cards[0];
  const groups=[0,1,2,9,10,11,18,19,20,27,27,27];
  active.seats[1].cards=[...groups,added];
  assert.equal(f.act('red','discard',{index:0}).ok,true);
  view=f.view('blue').table;
  assert.equal(view.turnId,'blue');
  assert.equal(view.claiming,true);
  assert.equal(view.lastTile.id,'red');
  assert.deepEqual(view.availableActions,['win','pass']);
  assert.equal(f.act('blue','win').ok,true);
  assert.deepEqual(f.view().table.result.winners,['blue']);
  assert.equal(f.view().table.result.method,'点炮');
  assert.equal(f.chargeCount(),1);
});
