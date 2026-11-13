import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createParkServer} from '../server.mjs';
import {createAction,isActionMovementLocked} from '../src/action-rules.js';

test('all elemental phases permit movement while physical interactions retain their locks',()=>{
  for(const kind of ['element-fire','element-water','element-lightning']){
    const a=createAction(kind,10,{lockMovementUntil:99});
    for(const t of [10.01,a.effectAt-.01,a.effectAt+.1,a.recoverAt+.1])assert.equal(isActionMovementLocked(a,t),false,kind);
  }
  for(const kind of ['giant','contact','fishing-cast','minecart-ride'])assert.equal(isActionMovementLocked(createAction(kind,10),10.1),true,kind);
});
function connect(app,name){
  const ws=new WebSocket(app.url.replace('http:','ws:')+'/ws?room=MOBILE&name='+name),queue=[],pending=[];
  ws.on('message',raw=>{const m=JSON.parse(raw),i=pending.findIndex(w=>w.p(m));if(i<0)queue.push(m);else{const[w]=pending.splice(i,1);clearTimeout(w.timer);w.resolve(m);}});
  return {ws,send:m=>ws.send(JSON.stringify(m)),next(p){const i=queue.findIndex(p);if(i>=0)return Promise.resolve(queue.splice(i,1)[0]);return new Promise((resolve,reject)=>{const w={p,resolve,timer:setTimeout(()=>reject(Error('Mobile casting response timeout')),2500)};pending.push(w);});}};
}
test('real movement and aim messages remain accepted during fire, water and lightning windup, release and recovery',async t=>{
  let now=Date.parse('2026-11-12T21:00:00+08:00');const app=await createParkServer({port:0,now:()=>now});t.after(()=>app.close());
  const a=connect(app,'Caster');const welcome=await a.next(m=>m.type==='welcome'),b=connect(app,'Peer');await b.next(m=>m.type==='welcome');t.after(()=>{a.ws.terminate();b.ws.terminate();});
  const player=app.rooms.get('MOBILE').players.get(welcome.id),flush=async()=>{a.send({type:'ping'});await a.next(m=>m.type==='pong'&&m.time===now/1000);};
  for(const element of ['fire','water','lightning']){
    now+=15000;await flush();a.send({type:'move',x:player.x,y:player.y,z:player.z-.1,yaw:0,mode:'walk',moving:true});await flush();
    a.send({type:'element',element,direction:{x:0,y:0,z:-1}});
    const action=(await a.next(m=>m.type==='action'&&m.action?.kind==='element-'+element)).action;
    assert.equal(player.moving,true,'starting a spell must not reset an existing run');
    let seq=0;
    for(const phaseTime of [action.startAt+.1,action.effectAt+.15,action.recoverAt+.1]){
      now=phaseTime*1000;const previous={x:player.x,z:player.z};
      a.send({type:'move',x:player.x+.2,y:player.y,z:player.z-.2,yaw:.5+seq*.3,mode:'walk',moving:true,travelEpoch:player.travelEpoch});await flush();
      assert.ok(player.x>previous.x&&player.z<previous.z,element+' continues moving');
      if(phaseTime<action.recoverAt){
        const direction=seq?{x:0,y:1,z:0}:{x:1,y:0,z:0};a.send({type:'aim',actionId:action.id,seq:++seq,direction});
        const changed=await b.next(m=>m.type==='aim'&&m.actionId===action.id&&m.seq===seq);assert.deepEqual(changed.direction,direction);
      }
    }
    assert.equal(player.action.id,action.id,'moving and steering cannot restart the cast clock');assert.equal(player.action.endAt,action.endAt);
  }
});
