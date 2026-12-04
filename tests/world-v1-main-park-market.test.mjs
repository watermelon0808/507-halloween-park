import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';
import {ghostReachOrigin,sampleCatchableGhost} from '../src/world-v1/ghost-capture.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {traceWorldRay} from '../src/world-v1/game-rules.js';

test('two real WebSockets receive a paid win once, can play again and recover it from a reopened wallet database',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'park-wallet-test-'));
 let time=1.79e9;
 const options={host:'127.0.0.1',port:0,parkScope:'main',now:()=>time,walletDb:join(directory,'wallets.sqlite')};
 let app=await createWorldV1Server(options);
 t.after(async()=>{await app.close();await rm(directory,{recursive:true,force:true});});
 const api=await readWorldCatalog(app.port);
 const steward=api.npcs.find(n=>n.id==='park-boss:host');
 const name='BOSS_PAYOUT_TEST';
 const visitors=[await marketSocket(t,app,name,'Alice'),await marketSocket(t,app,name,'Bo')];
 const room=app.rooms.get(name);
 for(const visitor of visitors)room.players.get(visitor.welcome.id).position={...steward.position};
 async function snapshot(){app.tick();await Promise.all(visitors.map(v=>v.send({type:'ping'})));}
 async function blackjack(seed){
  let n=seed;
  room.boss.random=()=>((n=Math.imul(1664525,n)+1013904223>>>0)/2**32);
  for(const v of visitors)await v.send({type:'park-boss',action:'join',gameId:'blackjack'});
  await snapshot();
  for(let i=0;i<12;i++){
   const table=visitors[0].latest().parkBoss.table;
   if(table.status==='finished')return;
   const acting=visitors.find(v=>v.welcome.id===table.turnId);
   if(acting)await acting.send({type:'park-boss',action:'stand'});
   time+=1;await snapshot();
  }
  assert.fail('dealer did not finish its real hand');
 }
 await blackjack(3);
 for(const v of visitors){
  const state=v.latest();
  assert.equal(state.parkBalance,200);
  assert.deepEqual(state.parkBoss.lastReceipt,{gameId:'blackjack',fee:100,amount:200,outcome:'win'});
  assert.ok(!JSON.stringify(state.parkBoss).includes(v.welcome.parkWalletToken));
  await v.send({type:'park-boss',action:'stand'});
 }
 await snapshot();assert.deepEqual(visitors.map(v=>v.latest().parkBalance),[200,200]);
 time+=20;await snapshot();
 await blackjack(2); // The two separate dealer comparisons produce a push and a loss.
 assert.deepEqual(visitors.map(v=>v.latest().parkBalance),[200,100]);
 assert.deepEqual(visitors.map(v=>v.latest().parkBoss.lastReceipt.outcome),['draw','loss']);
 for(const v of visitors){const closed=once(v.socket,'close');v.socket.close();await closed;}
 for(let i=0;i<50&&app.rooms.has(name);i++)await nextTurn();
 assert.equal(app.rooms.has(name),false);
 const token=visitors[0].welcome.parkWalletToken;
 const returning=await marketSocket(t,app,name,'Returning',token);
 assert.equal(returning.welcome.parkBalance,200);
 assert.equal(returning.welcome.parkBoss.lastReceipt.amount,100);
 const closed=once(returning.socket,'close');returning.socket.close();await closed;
 await app.close();
 const storeUrl=new URL('../src/world-v1/park-wallet-store.mjs',import.meta.url).href;
 const recoveredByNewProcess=execFileSync(process.execPath,['--input-type=module','-e',`
  import {readFileSync} from 'node:fs';
  import {createParkWalletStore} from ${JSON.stringify(storeUrl)};
  const [filename,name,token]=JSON.parse(readFileSync(0,'utf8'));
  const store=createParkWalletStore(filename),room=store.room(name);
  console.log(JSON.stringify([room.balances.get(token),room.receipts.get(token).outcome]));
  store.close();`],{input:JSON.stringify([options.walletDb,name,token]),encoding:'utf8'});
 assert.deepEqual(JSON.parse(recoveredByNewProcess),[200,'draw']);
 app=await createWorldV1Server(options);
 const recovered=await marketSocket(t,app,name,'After restart',token);
 assert.equal(recovered.welcome.parkBalance,200);
 assert.equal(recovered.welcome.parkBoss.lastReceipt.outcome,'draw');
 const otherRoom=await marketSocket(t,app,'OTHER_ROOM','Independent',token);
 assert.equal(otherRoom.welcome.parkBalance,100);
 assert.notEqual(otherRoom.welcome.parkWalletToken,token);
});

async function marketSocket(t,app,roomName,name,token){
  const socket=new WebSocket(`ws://127.0.0.1:${app.port}/ws`);
  t.after(()=>socket.terminate());
  const messages=[];
  socket.on('message',data=>messages.push(JSON.parse(data.toString())));
  await once(socket,'open');
  let echo=0;
  async function send(message){
   const start=messages.length,id=++echo;
   const pong=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{socket.off('message',listener);reject(new Error('No response for '+message.type));},2000);
    function listener(data){
     const reply=JSON.parse(data.toString());
     if(reply.type!=='pong'||reply.echo!==id)return;
     clearTimeout(timer);socket.off('message',listener);resolve(messages.slice(start));
    }
    socket.on('message',listener);
   });
   socket.send(JSON.stringify(message));
   socket.send(JSON.stringify({type:'ping',echo:id}));
   return pong;
  }
  const replies=await send({type:'join',room:roomName,name,parkWalletToken:token});
  const welcome=replies.find(message=>message.type==='welcome');
  return {socket,send,welcome,latest:()=>messages.findLast(message=>message.type==='state')};
 }

test('main park shares pickups, charges rides once, and starts a private Boss match for two visitors',async t=>{
 let time=1.79e9;
 const app=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main',now:()=>time});
 t.after(()=>app.close());
 const api=await readWorldCatalog(app.port);
 const host=api.npcs.find(npc=>npc.id==='park-boss:host');
 const roomName='MARKET_TEST';
 const enter=(name,token)=>marketSocket(t,app,roomName,name,token);
 const a=await enter('Alice'),b=await enter('Bo'),room=app.rooms.get(roomName);
 const ap=()=>room.players.get(a.welcome.id),bp=()=>room.players.get(b.welcome.id);
 const refresh=async()=>{app.tick();await a.send({type:'ping'});if(b.socket.readyState===WebSocket.OPEN)await b.send({type:'ping'});};
 const move=(p,point)=>{p.position={...point};p.action=null;p.fishing=null;p.mode='walk';p.ride=null;};
 assert.equal(a.welcome.parkBalance,100);
 assert.equal(b.welcome.parkBalance,100);
 assert.notEqual(a.welcome.parkWalletToken,b.welcome.parkWalletToken);
 assert.equal(a.latest().parkWalletToken,undefined);
 await a.send({type:'host',action:'day'});
 await refresh();
 const coin=a.latest().parkPickups.find(item=>item.kind==='coin');
 assert.ok(coin);
 move(ap(),coin.position);move(bp(),coin.position);
 const collect={type:'interact',npcId:'park-pickup:'+coin.id};
 assert.ok((await a.send(collect)).some(reply=>reply.message?.includes('+1')));
 assert.ok(!(await b.send(collect)).some(reply=>reply.message?.includes('+1')));
 await refresh();
 assert.equal(a.latest().parkBalance,101);
 assert.equal(b.latest().parkBalance,100);

 const fishing=api.npcs.find(npc=>npc.id==='moon-fisher');
 move(ap(),fishing.position);
 await a.send({type:'interact',npcId:fishing.id,choice:'fish-cast'});
 assert.ok(ap().fishing?.biteAt);
 time=ap().fishing.biteAt+.1;
 await refresh();
 await a.send({type:'interact',npcId:fishing.id,choice:'fish-reel'});
 assert.equal(ap().action?.success,true);
 time=ap().action.recoverAt+.02;
 await refresh();
 assert.equal(a.latest().parkBalance,102);
 await refresh();
 assert.equal(a.latest().parkBalance,102);

 room.economy.random=()=>.37;
 await a.send({type:'host',action:'night'});
 await refresh();
 time=room.economy.nextGhostAt+.01;
 await refresh();
 const ghost=a.latest().parkPickups.find(item=>item.kind==='ghost');
 assert.ok(ghost);
 move(ap(),ghost.position);
 const origin=ghostReachOrigin(ap().position),nightEnvironment=getWorldEnvironment(api.environment,'night');
 let shot;
 for(let step=0;step<120;step++){
  const sampleAt=time+step*.15,{center}=sampleCatchableGhost(ghost,sampleAt);
  const aim={x:center.x-origin.x,y:center.y-origin.y,z:center.z-origin.z};
  if(!traceWorldRay(origin,aim,Math.hypot(aim.x,aim.y,aim.z),nightEnvironment)){
   shot={type:'interact',npcId:'park-pickup:'+ghost.id,aim,sampleAt};break;
  }
 }
 assert.ok(shot,'the real flight path must offer a visible capture window from the street');
 time=shot.sampleAt;
 assert.ok(!(await a.send({...shot,aim:{x:-shot.aim.x,y:-shot.aim.y,z:-shot.aim.z}})).some(reply=>reply.message?.includes('+1')));
 const receipts=await a.send(shot);
 assert.ok(receipts.some(reply=>reply.type==='ghost-captured'&&reply.ghost.id===ghost.id),receipts.map(reply=>reply.message||reply.type).join(', '));
 assert.ok(receipts.some(reply=>reply.message?.includes('+1')));
 assert.equal(ap().action.kind,'contact');
 move(bp(),ap().position);
 assert.ok(!(await b.send(shot)).some(reply=>reply.message?.includes('+1')));
 await a.send({type:'host',action:'day'});
 await refresh();
 assert.equal(a.latest().parkBalance,103);
 assert.ok(a.latest().parkPickups.every(item=>item.kind!=='ghost'));

 const rideNpc=api.npcs.find(npc=>npc.id==='ride:carousel');
 move(bp(),rideNpc.position);
 const board={type:'interact',npcId:rideNpc.id,choice:'ride-board'};
 assert.ok((await b.send({type:'interact',npcId:rideNpc.id})).some(reply=>reply.choices?.some(choice=>choice.label.includes('3 币'))));
 await b.send(board);
 assert.equal(bp().ride?.id,'carousel');
 await b.send(board);
 await refresh();
 assert.equal(b.latest().parkBalance,97);
 const lowWallet=b.welcome.parkWalletToken;
 b.socket.close();
 await once(b.socket,'close');
 const returning=await enter('Bo returns',lowWallet);
 assert.equal(returning.welcome.parkBalance,97);
 assert.equal(returning.welcome.parkWalletToken,lowWallet);
 returning.socket.close();
 await once(returning.socket,'close');
 const c=await enter('Chun'),cp=()=>room.players.get(c.welcome.id);
 const join={type:'park-boss',action:'join',gameId:'landlord'};
 assert.ok((await c.send(join)).some(reply=>reply.type==='park-boss-feedback'));
 move(ap(),host.position);move(cp(),host.position);
 assert.ok((await a.send({type:'interact',npcId:host.id})).some(reply=>reply.type==='park-boss-open'));
 await a.send(join);
 await refresh();
 assert.equal(a.latest().parkBalance,103);
 assert.equal(a.latest().parkBoss.table.status,'waiting');
 await c.send(join);
 await a.send(join);
 await refresh();
 await c.send({type:'ping'});
 assert.equal(a.latest().parkBalance,3);
 assert.equal(c.latest().parkBalance,0);
 for(const visitor of [a,c]){
  const table=visitor.latest().parkBoss.table;
  assert.equal(table.status,'playing');
  assert.ok(table.seats.find(seat=>seat.id===visitor.welcome.id).cards.every(card=>card!=='背面'));
  assert.ok(table.seats.find(seat=>!seat.boss&&seat.id!==visitor.welcome.id).cards.every(card=>card==='背面'));
 }
});
