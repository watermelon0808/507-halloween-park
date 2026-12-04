import test from 'node:test';
import assert from 'node:assert/strict';
import {createMainParkRoom,openMainParkWallet,handleMainParkBoss,privateMainParkState} from '../src/world-v1/main-park-service.js';
import {advanceParkBoss,PARK_BOSS_GAMES,PARK_BOSS_HOST_ID} from '../src/world-v1/park-boss.js';

function paidTable(gameId){
 const room=createMainParkRoom(),host={position:{x:0,y:4,z:0}};
 room.players=new Map();
 let time=100;
 const action=(id,action,extra={})=>handleMainParkBoss(room,room.players.get(id),host,{action,...extra},time);
 const players=['alice','bo','chun'].slice(0,PARK_BOSS_GAMES.find(game=>game.id===gameId).players);
 for(const id of players){
  const p={id,mode:'walk',position:{...host.position}};
  room.players.set(id,p);
  openMainParkWallet(room,id,null,()=>id+'-test-wallet');
  assert.ok(action(id,'join',{gameId}).ok);
 }
 const table=room.boss.tables.get(gameId);
 assert.equal(table.status,'playing');
 const view=id=>privateMainParkState(room,id,time);
 assert.ok(players.every(id=>view(id).parkBalance===0));
 const tick=()=>{time++;advanceParkBoss(room.boss,{time});};
 return {table,players,view,action,tick};
}

function showdown(f){
 for(let turn=0;turn<8&&f.table.status==='playing';turn++){
  const actor=f.table.turnId;
  if(actor===PARK_BOSS_HOST_ID)f.tick();
  else assert.ok(f.action(actor,f.table.raised?'call':'check').ok);
 }
}

const rank=(r,suit)=>suit*13+r-2;
for(const game of PARK_BOSS_GAMES)test(game.id+' makes a single wallet settlement from the six-game service',()=>{
 const f=paidTable(game.id),t=f.table;
 let expected;
 if(game.id==='gomoku'){
  t.board[7].fill(1,2,6);
  assert.ok(f.action('alice','place',{row:7,col:6}).ok);
  expected=[200];
 }else if(game.id==='landlord'){
  t.turnId='alice';t.seats[0].cards=[3];t.lastPlay=null;
  assert.ok(f.action('alice','play',{cards:[0]}).ok);
  expected=[200,200];
 }else if(game.id==='mahjong'){
  t.seats[0].cards=[0,0,1,1,5,5,12,12,16,16,22,22,28,28];
  assert.ok(f.action('alice','win').ok);
  expected=[200,0,0];
 }else if(game.id==='blackjack'){
  for(const [i,cards] of [[0,[rank(10,0),rank(10,1)]],[1,[rank(9,0),rank(9,1)]],[2,[rank(10,2),rank(8,2)]]]){
   t.seats[i].cards=cards;t.seats[i].done=false;
  }
  t.turnId='alice';
  assert.ok(f.action('alice','stand').ok);assert.ok(f.action('bo','stand').ok);f.tick();
  expected=[200,100];
 }else{
  t.street=3;t.powerEnabled=false;
  if(game.id==='holdem'){
   // The royal flush is on the board, shared with the Boss. A folded hand forfeits.
   t.community=[10,11,12,13,14].map(r=>rank(r,3));
   assert.ok(f.action('alice','fold').ok);
   expected=[0,100];
  }else{
   t.seats[0].cards=[rank(4,0),rank(4,1),rank(4,2),rank(5,1),rank(5,2)];
   t.seats[1].cards=[rank(6,0),rank(6,1),rank(8,0),rank(9,1),rank(13,2)];
   t.seats[2].cards=[rank(7,2),rank(7,3),rank(9,0),rank(11,1),rank(13,0)];
   expected=[200,0];
  }
  showdown(f);
 }
 assert.equal(t.status,'finished');
 assert.deepEqual(f.players.map(id=>f.view(id).parkBalance),expected);
 const payouts=t.result.payouts;
 assert.deepEqual(payouts.map(row=>row.amount),expected);
 for(const id of f.players){
  assert.equal(f.view(id).parkBoss.lastReceipt.fee,100);
  assert.equal(f.action(id,'win').ok,false);
  f.tick();
 }
 assert.deepEqual(f.players.map(id=>f.view(id).parkBalance),expected);
});

test('a teammate who quits during a paid cooperative match cannot collect the winner reward',()=>{
 const f=paidTable('landlord');
 assert.ok(f.action('bo','leave').ok);
 f.table.turnId='alice';f.table.seats[0].cards=[3];f.table.lastPlay=null;
 assert.ok(f.action('alice','play',{cards:[0]}).ok);
 assert.deepEqual(f.table.result.payouts.map(row=>row.id),['alice']);
 assert.equal(f.view('bo').parkBalance,0);
 assert.equal(f.view('bo').parkBoss.lastReceipt.outcome,'forfeit');
 assert.equal(f.view('alice').parkBalance,200);
});
