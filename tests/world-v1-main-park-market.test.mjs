import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';

test('main park shares pickups, charges rides once, and starts a private Boss match for two visitors',async t=>{
 let time=1.79e9;
 const app=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main',now:()=>time});
 t.after(()=>app.close());
 const api=await readWorldCatalog(app.port);
 const host=api.npcs.find(npc=>npc.id==='park-boss:host');
 const roomName='MARKET_TEST';
 async function enter(name,token){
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

 await a.send({type:'host',action:'night'});
 await refresh();
 time=room.economy.nextGhostAt+.01;
 await refresh();
 const ghost=a.latest().parkPickups.find(item=>item.kind==='ghost');
 assert.ok(ghost);
 move(ap(),ghost.position);
 assert.ok((await a.send({type:'interact',npcId:'park-pickup:'+ghost.id})).some(reply=>reply.message?.includes('+1')));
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
