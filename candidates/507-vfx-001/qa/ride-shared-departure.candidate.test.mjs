import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../../../.runtime/507-vfx-001-playable/world-v1-server.mjs';
import {parkRidePrice} from '../../../.runtime/507-vfx-001-playable/src/world-v1/park-economy.js';

async function fixture(t) {
  let time=1_790_000_000;
  const app=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main',walletDb:':memory:',now:()=>time});
  const sockets=[];
  t.after(async()=>{for(const socket of sockets)socket.terminate();await app.close();});
  const {rideDefs}=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(response=>response.json());
  function advance(to) {
    assert.ok(to>=time,'test clock must advance monotonically');
    time=to;
    app.tick();
  }
  async function guest(room,name,ride) {
    const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`);
    sockets.push(ws);
    await once(ws,'open');
    const messages=[];
    ws.on('message',data=>messages.push(JSON.parse(data)));
    const send=message=>ws.send(JSON.stringify(message));
    async function wait(predicate) {
      const end=Date.now()+3000;
      while(Date.now()<end){
        const message=messages.findLast(predicate);
        if(message)return message;
        await new Promise(resolve=>setTimeout(resolve,5));
      }
      assert.fail(`${name} timed out waiting for the server; last messages: ${messages.slice(-5).map(m=>m.type).join(', ')}`);
    }
    send({type:'join',room,name});
    const welcome=await wait(m=>m.type==='welcome');
    const player=()=>app.rooms.get(room).players.get(welcome.id);
    player().position={...rideDefs[ride].boarding.entrance};
    let seq=0;
    async function ticket(choice='ride-board') {
      send({type:'interact',npcId:'ride:'+ride,choice});
      const echo=++seq;
      send({type:'ping',echo});
      await wait(m=>m.type==='pong'&&m.echo===echo);
    }
    return {id:welcome.id,balance:welcome.parkBalance,player,ticket,
      state:at=>wait(m=>m.type==='state'&&m.time===at)};
  }
  return {app,rideDefs,guest,advance,now:()=>time};
}

test('the first paid ticket starts a two-minute window on every playable main-park ride',async t=>{
  const f=await fixture(t);
  for(const required of ['carousel','coaster','drop','ferris','pirate'])assert.ok(f.rideDefs[required],required);
  for(const [id,def] of Object.entries(f.rideDefs)){
    await t.test(id,async()=>{
      const room='two-minute-'+id;
      const [a,b]=await Promise.all(['First','Later'].map(name=>f.guest(room,name,id)));
      const purchased=f.now(),deadline=purchased+120;
      await a.ticket();
      const ride=f.app.rooms.get(room).rides[id];
      assert.equal(ride.admissionClosesAt,deadline);
      assert.equal(ride.startAt,deadline);
      assert.equal(a.player().ride.startAt,deadline);
      const reserved=a.player().ride.seatIndex;
      assert.ok(def.boarding.boardableSeatIndices.includes(reserved));
      f.advance(purchased+70);
      await b.ticket();
      const second=b.player().ride;
      assert.ok(second,'a second visitor must be able to board this departure');
      assert.notEqual(second.seatIndex,reserved);
      assert.equal(second.startAt,deadline);
      f.advance(deadline-1);
      const before=await a.state(f.now());
      assert.equal(before.rides[id].phase,'boarding');
      assert.equal(before.rides[id].seats[reserved],a.id);
      assert.equal(before.rides[id].seats[second.seatIndex],b.id);
      assert.equal(before.parkBalance,a.balance-parkRidePrice(id));
      assert.equal(a.player().ride.phase,'seated','an early buyer waits on the ride');
      f.advance(deadline);
      assert.equal((await a.state(deadline)).rides[id].phase,'running');
      assert.equal(a.player().ride.startAt,deadline);
    });
  }
});

test('all five rides admit ten distinct passengers, start together and unload at the registered exit',async t=>{
  const f=await fixture(t);
  for(const [id,def] of Object.entries(f.rideDefs)){
    await t.test(id,async()=>{
      const room='ten-seats-'+id,price=parkRidePrice(id);
      const guests=await Promise.all(Array.from({length:11},(_,i)=>f.guest(room,'Rider'+i,id)));
      const paid=guests.slice(0,10),overflow=guests[10],firstPurchase=f.now();
      assert.equal(def.boarding.boardableSeatIndices.length,10);
      for(const guest of paid)await guest.ticket();
      await overflow.ticket();
      const ride=f.app.rooms.get(room).rides[id];
      assert.equal(ride.admissionClosesAt,firstPurchase+120);
      assert.equal(ride.startAt,firstPurchase+120);
      assert.deepEqual(Object.keys(ride.seats).map(Number).sort((a,b)=>a-b),
        def.boarding.boardableSeatIndices.slice().sort((a,b)=>a-b));
      assert.deepEqual(ride.queue,[overflow.id]);
      assert.equal(overflow.player().ride,null);
      f.advance(ride.startAt-.05);
      for(const guest of paid){
        assert.equal(guest.player().ride.phase,'seated');
        assert.equal((await guest.state(f.now())).parkBalance,guest.balance-price);
      }
      assert.equal((await overflow.state(f.now())).parkBalance,overflow.balance);
      f.advance(ride.startAt+.01);
      assert.equal(ride.phase,'running');
      for(const guest of paid)assert.equal(guest.player().ride.phase,'running');
      const endAt=ride.startAt+def.duration;
      f.advance(endAt);
      assert.equal(ride.phase,'exiting');
      f.advance(Math.max(...paid.map(guest=>guest.player().ride.exitEndAt))+.1);
      for(const guest of paid){
        const player=guest.player(),exit=def.boarding.exit;
        assert.equal(player.ride,null);
        assert.equal(player.grounded,true);
        assert.ok(Math.hypot(player.position.x-exit.x,player.position.y-exit.y,
          player.position.z-exit.z)<.15,`${id}: passenger must disembark at the configured exit`);
      }
    });
  }
});

test('later carousel guests share distinct seats and one departure, including the last in-window purchase',async t=>{
  const f=await fixture(t),room='carousel-sale-window',id='carousel';
  const [a,b,late,closed]=await Promise.all(['First','Second','Last','Next'].map(name=>f.guest(room,name,id)));
  const start=f.now(),closes=start+120;
  await a.ticket();
  f.advance(start+70);
  await b.ticket();
  const ride=f.app.rooms.get(room).rides[id];
  assert.equal(ride.startAt,closes);
  assert.notEqual(a.player().ride.seatIndex,b.player().ride.seatIndex);
  f.advance(closes-.1);
  await late.ticket();
  const booked=[a,b,late].map(guest=>guest.player().ride);
  assert.ok(booked.every(Boolean),'a last-second buyer must receive a real seat');
  assert.equal(new Set(booked.map(r=>r.seatIndex)).size,3);
  assert.equal(ride.admissionClosesAt,closes);
  const depart=ride.startAt;
  assert.ok(depart>=closes && depart>=booked[2].readyAt,'the late passenger finishes boarding before departure');
  assert.ok(depart<=Math.max(closes,booked[2].readyAt+1.1),'only physical boarding may delay departure');
  assert.deepEqual(booked.map(r=>r.startAt),[depart,depart,depart]);
  f.advance(closes);
  await closed.ticket();
  f.advance(closes+.01);
  const snapshots=await Promise.all([a,b,late,closed].map(guest=>guest.state(f.now())));
  for(const [i,view] of snapshots.entries()){
    assert.equal(view.rides[id].admissionClosesAt,closes);
    assert.equal(view.rides[id].startAt,depart);
    assert.deepEqual(Object.values(view.rides[id].seats).sort(),[a.id,b.id,late.id].sort());
    assert.deepEqual(view.rides[id].queue,[closed.id]);
    const visitor=[a,b,late,closed][i];
    assert.equal(view.parkBalance,visitor.balance-(i<3?parkRidePrice(id):0));
  }
  assert.equal(closed.player().ride,null);
  f.advance(Math.max(f.now(),depart)+.001);
  assert.equal((await a.state(f.now())).rides[id].phase,'running');
  await a.ticket('ride-leave');
  f.advance(f.now()+1.5);
  assert.equal(a.player().ride,null);
  assert.equal((await a.state(f.now())).parkBalance,a.balance-parkRidePrice(id),'returning after departure keeps the paid fare');
  assert.equal(b.player().ride.phase,'running');
});

test('carousel sells ten seats once; overflow waits without paying and a cancelled ticket refunds its owner once',async t=>{
  const f=await fixture(t),room='carousel-capacity-refund',id='carousel',price=parkRidePrice(id);
  const guests=await Promise.all(Array.from({length:11},(_,i)=>f.guest(room,'Rider'+i,id)));
  const closes=f.now()+120,paid=guests.slice(0,10),queued=guests[10];
  for(const guest of paid)await guest.ticket();
  const ride=f.app.rooms.get(room).rides[id];
  assert.equal(Object.keys(ride.seats).length,10);
  assert.equal(new Set(paid.map(guest=>guest.player().ride.seatIndex)).size,10);
  const owner=paid[0];
  await owner.ticket();
  await queued.ticket();
  await queued.ticket();
  f.advance(f.now()+.1);
  assert.deepEqual(ride.queue,[queued.id]);
  assert.equal((await owner.state(f.now())).parkBalance,owner.balance-price);
  assert.equal((await queued.state(f.now())).parkBalance,queued.balance);
  f.advance(f.now()+20);
  await owner.ticket('ride-leave');
  f.advance(f.now()+1.5);
  assert.equal(owner.player().ride,null);
  assert.ok(!Object.values(ride.seats).includes(owner.id));
  assert.equal((await owner.state(f.now())).parkBalance,owner.balance);
  assert.equal(ride.admissionClosesAt,closes);
  assert.equal(ride.startAt,closes);
  assert.equal(queued.player().ride?.startAt,closes,'the vacated seat goes to the first waiting guest');
  assert.equal((await queued.state(f.now())).parkBalance,queued.balance-price);
  assert.equal(ride.queue.length,0);
  await owner.ticket('ride-leave');
  f.advance(f.now()+.1);
  assert.equal((await owner.state(f.now())).parkBalance,owner.balance,'repeating Q must not mint coins');
});
