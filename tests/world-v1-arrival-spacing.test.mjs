import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';

async function join(port,room,name){
 const ws=new WebSocket(`ws://127.0.0.1:${port}/ws`);
 const welcome=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Welcome timed out')),5000);ws.on('error',reject);ws.on('message',bytes=>{const message=JSON.parse(bytes.toString());if(message.type==='welcome'){clearTimeout(timeout);resolve(message);}});});
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
 ws.send(JSON.stringify({type:'join',room,name}));return{ws,message:await welcome};
}

test('twenty classroom arrivals occupy separate nearby safe positions without moving existing guests',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>1.79e9});t.after(()=>app.close());
 const initial=new Map();let anchor;
 for(let i=0;i<20;i++){
  const client=await join(app.port,'ARRIVAL_SPACING','Guest '+i);t.after(()=>client.ws.terminate());
  const own=client.message.players.find(player=>player.id===client.message.id),room=app.rooms.get('ARRIVAL_SPACING');
  anchor??={...own.position};
  for(const[id,position]of initial)assert.deepEqual(room.players.get(id).position,position,'A new arrival must not push an existing visitor');
  for(const position of initial.values())assert.ok(Math.hypot(position.x-own.position.x,position.z-own.position.z)>=1.6-1e-6,'Guests must not share or overlap the same spawn');
  assert.ok(Math.hypot(own.position.x-anchor.x,own.position.z-anchor.z)<=7.21,'The group stays near the entrance');
  assert.equal(own.grounded,true);assert.ok(Math.abs(own.position.y-anchor.y)<.7);
  initial.set(own.id,{...own.position});
  assert.equal(client.message.hostId,[...initial.keys()][0]);
  assert.equal(client.message.isHost,i===0);
 }
 assert.equal(initial.size,20);
});

test('a flyer well above the entry does not unnecessarily displace a ground arrival',async t=>{
 const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>1.79e9});t.after(()=>app.close());
 const first=await join(app.port,'VERTICAL_ARRIVAL','Flyer');t.after(()=>first.ws.terminate());
 const room=app.rooms.get('VERTICAL_ARRIVAL'),flyer=room.players.get(first.message.id),anchor={...flyer.position};
 flyer.position.y+=5;flyer.mode='fly';flyer.grounded=false;
 const second=await join(app.port,'VERTICAL_ARRIVAL','Ground guest');t.after(()=>second.ws.terminate());
 const own=second.message.players.find(player=>player.id===second.message.id);
 assert.ok(Math.hypot(own.position.x-anchor.x,own.position.z-anchor.z)<1e-6);
 assert.ok(Math.abs(own.position.y-anchor.y)<1e-6);
 assert.equal(second.message.isHost,false);
});
